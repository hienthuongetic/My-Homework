'use strict';
const byId = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const params = new URLSearchParams(location.search);
const examId = params.get('de');
const examLinkToken = params.get('k');
const receiptKey = 'submitted-exam-' + examId;
const stampForStudent = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
});
const storageKey = 'active-exam-' + examId;
const status = byId('status');
const rules = byId('rules');
const quiz = byId('quiz');
const start = byId('start');
let attempt;
let pendingToken;
let timer;
let elapsedEnd;
let queuedSubmission;
let sending = false;
let currentReceipt;
let feedbackTimer;
let feedbackCheckAt;
let refreshingFeedback = false;

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}
async function api(action = '', body) {
  const headers = {};
  if (examLinkToken) headers['X-Exam-Link'] = examLinkToken;
  const payload = body ? JSON.stringify(body) : undefined;
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/' + examId + (action ? '/' + action : ''), {
    method: payload ? 'POST' : 'GET', headers, body: payload,
    keepalive: action === 'submit' && payload.length < 48000
  });
  const data = await response.json();
  if (!response.ok) {
    const error = Error(data.error || 'Không thể kết nối phòng thi.');
    error.status = response.status;
    throw error;
  }
  return data;
}
function remember(value) {
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch { /* The active attempt is also held in memory. */ }
}
const reviewLabels = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống' };
function renderQuiz(sections) {
  let index = 0;
  function item(q) {
    if (q.kind === 'group') return '<div class="group"><h3>' + esc(q.title || 'Cụm câu hỏi') +
      '</h3><p class="passage">' + esc(q.passage) + '</p>' + q.questions.map(item).join('') + '</div>';
    const id = index++;
    const review = q.review;
    const prompt = '<span class="prompt">' + (id + 1) + '. ' + esc(q.prompt) + '</span>';
    const legend = '<legend>' + prompt + '</legend>';
    const labels = reviewLabels;
    const suffix = review ? '<div class="answer-feedback"><span class="review-state ' + esc(review.status) + '">' +
      labels[review.status] + '</span>' + (q.kind === 'fill' || q.kind === 'order' ?
        '<p><strong>Đáp án đúng:</strong> ' + esc(review.correctAnswer) + '</p>' : '') +
      (review.explanation ? '<p class="prompt"><strong>Giải thích:</strong> ' + esc(review.explanation) + '</p>' : '') + '</div>' : '';
    const fieldset = review ? '<fieldset id="review-q-' + (id + 1) + '" tabindex="-1" class="submitted-question ' +
      esc(review.status) + '">' : '<fieldset>';
    if (q.kind === 'fill') return fieldset +
      (review ? legend + '<input aria-label="Câu trả lời của học sinh" readonly value="' +
        esc(review.response) + '" placeholder="Bỏ trống">' :
        '<label>' + prompt + '<input name="' + id + '" maxlength="2000" autocomplete="off"></label>') + suffix + '</fieldset>';
    if (q.kind === 'order') return fieldset + legend +
      (review ? '<output class="submitted-order">' + esc(review.response || 'Bỏ trống') + '</output>' :
        '<div class="words" data-order>' + q.options.map(word => '<button type="button" data-word>' +
        esc(word) + '</button>').join('') + '<button type="button" data-reset>Đặt lại</button></div>' +
        '<output></output><input type="hidden" name="' + id + '">') + suffix + '</fieldset>';
    const multiple = q.kind === 'multi';
    return fieldset + legend + (review ? '<div class="submitted-options">' : '') + q.options.map((option, i) => {
      const selected = review?.selected.includes(i);
      const correct = review?.correctIndices.includes(i);
      const label = review ? '<label class="' + (correct ? 'answer-correct' : selected ? 'answer-wrong' : '') + '">' : '<label>';
      return label + '<input type="' + (multiple ? 'checkbox' : 'radio') + '" name="' + id +
        (multiple ? '[]' : '') + '" value="' + i + '"' + (review ? ' disabled' : '') + (selected ? ' checked' : '') + '> ' +
        (review && q.kind !== 'boolean' ? '<strong>' + String.fromCharCode(65 + i) + '.</strong> ' : '') + esc(option) +
        (review && (selected || correct) ? '<small>' + (selected ? 'Học sinh đã chọn' : '') +
          (selected && correct ? ' · ' : '') + (correct ? 'Đáp án đúng' : '') + '</small>' : '') + '</label>';
    }).join('') + (review ? '</div>' : '') + suffix + '</fieldset>';

  }
  return sections.map((section, index) => '<section class="part"><h2>' + esc(section.title || 'Phần ' + (index + 1)) +
    '</h2>' + (section.passage ? '<p class="passage">' + esc(section.passage) + '</p>' : '') +
    section.questions.map(item).join('') + '</section>').join('');
}
function collect() {
  const answers = {};
  const data = new FormData(quiz);
  for (const node of quiz.querySelectorAll('[name]')) {
    const field = node.name;
    if (node.type === 'checkbox') answers[field.slice(0, -2)] = data.getAll(field).map(Number);
    else if (data.has(field)) answers[field] = node.type === 'radio' ? Number(data.get(field)) : data.get(field);
  }
  return answers;
}
function updateDraft() {
  if (attempt && !queuedSubmission) remember({ token: attempt.token, answers: collect(), reason: 'left' });
}
quiz.addEventListener('input', updateDraft);
quiz.addEventListener('click', event => {
  const word = event.target.closest('[data-word], [data-reset]');
  if (!word) return;
  const group = word.parentElement;
  const output = group.parentElement.querySelector('output');
  const input = group.parentElement.querySelector('input');
  if (word.hasAttribute('data-reset')) {
    group.querySelectorAll('[data-word]').forEach(option => { option.disabled = false; });
    input.value = '';
  } else {
    word.disabled = true;
    input.value = [input.value, word.textContent].filter(Boolean).join(' ');
  }
  output.textContent = input.value;
  updateDraft();
});
function lastReceipt() {
  try { return localStorage.getItem(receiptKey); }
  catch { return null; }
}
function renderFeedback(data) {
  const reason = data.reason === 'left' ? 'Đã nộp tự động khi rời tab.' :
    data.reason === 'timeout' ? 'Đã hết thời gian.' : 'Bài làm đã được lưu.';
  byId('resultText').textContent = reason + (Number.isFinite(data.score)
    ? ' Số câu đúng: ' + data.score + ' / ' + data.total + '.' : '');
  byId('feedbackNote').textContent = data.nextChange
    ? 'Kết quả có thể đổi cách hiển thị sau ' + stampForStudent.format(data.nextChange) + ' (giờ Việt Nam).' : '';
  byId('studentFeedback').innerHTML = (data.questions ?? []).map((question, index) =>
    '<article class="feedback-question"><h3>Câu ' + (index + 1) + '</h3><p class="prompt">' + esc(question.prompt) +
    '</p><span class="review-state ' + esc(question.status) + '">' + reviewLabels[question.status] + '</span>' +
    ('response' in question ? '<p><strong>Bạn trả lời:</strong> ' + esc(question.response || 'Bỏ trống') + '</p>' : '') +
    ('correctAnswer' in question ? '<p><strong>Đáp án đúng:</strong> ' + esc(question.correctAnswer) + '</p>' : '') +
    (question.explanation ? '<p class="prompt"><strong>Giải thích:</strong> ' + esc(question.explanation) + '</p>' : '') +
    '</article>').join('');
  scheduleFeedbackCheck(data.nextChange ? Math.max(1000, data.nextChange - data.now + 250) : null);
}
function scheduleFeedbackCheck(delay) {
  clearTimeout(feedbackTimer);
  feedbackCheckAt = delay === null ? undefined : Date.now() + delay;
  if (delay !== null) feedbackTimer = setTimeout(refreshFeedback, Math.min(delay, 2147483647));
}
function showFeedback(data) {
  quiz.hidden = true;
  byId('ready').hidden = true;
  byId('examAvailability').hidden = true;
  byId('clockbox').hidden = true;
  byId('result').hidden = false;
  renderFeedback(data);
  message('');
}
async function refreshFeedback() {
  if (!currentReceipt || refreshingFeedback) return;
  const token = currentReceipt;
  refreshingFeedback = true;
  try {
    const data = await api('feedback', { token });
    if (token === currentReceipt) showFeedback(data);
  } catch (error) {
    if (token !== currentReceipt) return;
    message(error.message, true);
    scheduleFeedbackCheck(!error.status || error.status >= 500 ? 10000 : null);
  } finally { refreshingFeedback = false; }
}
function finishInfo(data, token) {
  remember(null);
  pendingToken = null;
  attempt = null;
  queuedSubmission = null;
  clearInterval(timer);
  currentReceipt = token;
  try { localStorage.setItem(receiptKey, token); } catch { /* The current page can still refresh the result. */ }
  showFeedback(data);
}
async function submit(reason) {
  if (!attempt && !queuedSubmission) return;
  if (!queuedSubmission) {
    queuedSubmission = { token: attempt.token, reason, answers: collect() };
    clearInterval(timer);
    byId('questions').inert = true;
    remember(queuedSubmission);
  }
  if (sending) return;
  sending = true;
  byId('submit').disabled = true;
  try { finishInfo(await api('submit', queuedSubmission), queuedSubmission.token); }
  catch (error) {
    message(error.message + ' Hãy thử nộp lại.', true);
    quiz.hidden = false;
    byId('submit').textContent = 'Thử nộp lại';
  } finally {
    sending = false;
    byId('submit').disabled = false;
  }
}
function tick() {
  const remaining = Math.max(0, Math.ceil((elapsedEnd - performance.now()) / 1000));
  byId('clock').textContent = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  if (!remaining) submit('timeout');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && attempt) submit('left');
  if (!document.hidden && feedbackCheckAt && Date.now() >= feedbackCheckAt) refreshFeedback();
});
window.addEventListener('pagehide', () => {
  if (attempt) submit('left');
});
quiz.onsubmit = event => { event.preventDefault(); submit('submitted'); };
start.onsubmit = async event => {
  event.preventDefault();
  const button = start.querySelector('button');
  button.disabled = true;
  const name = new FormData(start).get('name');
  currentReceipt = null;
  scheduleFeedbackCheck(null);
  try {
    pendingToken ??= crypto.randomUUID();
    const data = await api('start', { name, token: pendingToken });
    attempt = { token: pendingToken };
    elapsedEnd = performance.now() + Math.max(0, data.deadline - data.now);
    byId('ready').hidden = true;
    byId('examAvailability').hidden = true;
    byId('questions').inert = false;
    byId('questions').innerHTML = renderQuiz(data.sections);
    byId('submit').textContent = 'Nộp bài';
    byId('attempt').textContent = 'Lượt làm ' + data.used;
    quiz.hidden = false;
    byId('clocklabel').textContent = 'Thời gian còn lại';
    message('');
    updateDraft();
    timer = setInterval(tick, 250);
    tick();
    if (document.hidden) submit('left');
  } catch (error) { message(error.message, true); }
  finally { button.disabled = false; }
};
rules.addEventListener('cancel', event => event.preventDefault());
rules.addEventListener('close', () => {
  if (rules.returnValue === 'accepted') byId('ready').hidden = false;
});
byId('again').onclick = () => location.reload();
byId('openLatestResult').onclick = () => {
  currentReceipt = lastReceipt();
  refreshFeedback();
};
async function initialize() {
  if (!/^[a-f0-9-]{36}$/.test(examId ?? '')) return;
  try {
    const info = await api();
    byId('title').textContent = info.title;
    byId('clock').textContent = info.minutes + ' phút';
    byId('clockbox').hidden = false;
    byId('total').textContent = info.total;
    byId('limit').textContent = info.attemptLimit;
    message('');
    try { queuedSubmission = JSON.parse(sessionStorage.getItem(storageKey)); } catch { /* No saved attempt. */ }
    if (queuedSubmission) { await submit(queuedSubmission.reason); return; }
    const expired = info.deadline != null && info.now >= info.deadline;
    const receipt = lastReceipt();
    byId('examAvailability').hidden = !receipt && info.deadline == null;
    byId('openLatestResult').hidden = !receipt;
    if (info.deadline != null) {
      byId('deadlineNote').textContent = (expired ? 'Đã hết hạn nộp lúc ' : 'Hạn nộp: ') +
        stampForStudent.format(info.deadline) + ' (giờ Việt Nam).';
    }
    if (!expired) rules.showModal();
  } catch (error) { message(error.message, true); }
}
function showSubmittedReview(review) {
  document.body.classList.add('review-page');
  byId('reviewBack').onclick = event => {
    if (history.length > 1) {
      event.preventDefault();
      history.back();
    } else window.close();
  };
  if (review.error) {
    byId('title').textContent = 'Xem bài làm';
    message(review.error, true);
    return;
  }
  document.title = 'Xem bài làm · ' + review.title;
  byId('title').textContent = review.title;
  byId('reviewStudent').textContent = review.student;
  byId('reviewScore').textContent = review.score + ' / ' + review.total + ' câu đúng';
  const stamp = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
  });
  const seconds = Math.max(0, Math.round((review.finished - review.started) / 1000));
  byId('reviewTime').textContent = 'Nộp lúc ' + stamp.format(review.finished) +
    ' · ' + Math.floor(seconds / 60) + ' phút ' + (seconds % 60) + ' giây';
  const questions = review.sections.flatMap(section => section.questions.flatMap(item =>
    item.kind === 'group' ? item.questions : [item]));
  const counts = { correct: 0, wrong: 0, blank: 0 };
  for (const item of questions) counts[item.review.status]++;
  byId('reviewLegend').innerHTML = Object.entries(reviewLabels).map(([state, label]) =>
    '<span class="review-state ' + state + '">' + label + ' ' + counts[state] + '</span>').join('');
  const nav = byId('reviewNav');
  nav.innerHTML = questions.map((item, index) => {
    const state = item.review.status;
    return '<a class="review-state ' + esc(state) + '" href="#review-q-' + (index + 1) +
      '" aria-label="Câu ' + (index + 1) + ', ' + reviewLabels[state] + '">' + (index + 1) + '</a>';
  }).join('');
  nav.onclick = event => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    const question = byId(link.hash.slice(1));
    question?.focus({ preventScroll: true });
    question?.scrollIntoView({ block: 'start' });
  };
  byId('reviewQuestions').innerHTML = renderQuiz(review.sections);
  byId('submittedReview').hidden = false;
  message('');
}
const reviewData = byId('review-data');
if (reviewData) showSubmittedReview(JSON.parse(reviewData.textContent));
else initialize();
