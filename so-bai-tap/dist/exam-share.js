'use strict';
const examOrigin = 'https://phong-thi-kikate.retrochestnut3.chatgpt.site';
const examShareKey = 'so-bai-tap-exam-links';
const examHistoryKey = 'so-bai-tap-exam-history';
const examTokenKey = 'so-bai-tap-protected-links';
const newlyIssuedTokens = new Map();
const examFeedbackChoices = {
  answers: 'Điểm và đáp án đúng',
  explanations: 'Điểm, đáp án đúng và giải thích',
  correctness: 'Điểm và trạng thái đúng/sai của từng câu',
  score: 'Chỉ xem tổng điểm',
  completion: 'Chỉ xác nhận đã nộp'
};
const examReports = new Map();
const loadingReports = new Map();
const examIdPattern = /^[a-f0-9-]{36}$/;
const examStamp = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

function storedExamLinks() {
  try { return JSON.parse(localStorage.getItem(examShareKey)) ?? {}; }
  catch { return {}; }
}
function examHistory() {
  try { return JSON.parse(localStorage.getItem(examHistoryKey)) ?? {}; }
  catch { return {}; }
}
function testExamIds(testId, history = examHistory(), latest = storedExamLinks()) {
  return [...new Set([latest[testId], ...(history[testId] ?? [])])].filter(id => examIdPattern.test(id ?? ''));
}
function knownExamLinks() {
  const history = examHistory();
  const latest = storedExamLinks();
  const titles = new Map((data.tests ?? []).map(test => [test.id, test.title]));
  return Object.keys({ ...latest, ...history }).flatMap(testId =>
    testExamIds(testId, history, latest).map((id, index) => ({
      id, title: titles.get(testId) ?? 'Bài thi', version: index ? 'Link trước đó' : 'Link hiện tại'
    })));
}
function assignmentExamIds(item) {
  if (item.testId) return testExamIds(item.testId);
  if (!item.sections) return [];
  const sections = JSON.stringify(item.sections);
  const matches = (data.tests ?? []).filter(test => nameKey(test.title) === nameKey(item.title) &&
    JSON.stringify(test.sections) === sections);
  return matches.length === 1 ? testExamIds(matches[0].id) : [];
}
function submissionCount(report) {
  return report.results.filter(row => row.finished != null).length;
}
function assignmentResultLabel(item) {
  const ids = assignmentExamIds(item);
  const reports = ids.map(id => examReports.get(id));
  if (reports.some(report => !report)) return 'Kết quả';
  return 'Kết quả (' + (item.results.length + reports.reduce((sum, report) => sum + submissionCount(report), 0)) + ')';
}
function examSubmissionTotal() {
  const ids = [...new Set(knownExamLinks().map(link => link.id))];
  if (ids.some(id => !examReports.has(id))) return '—';
  return localSubmissionCount() + ids.reduce((sum, id) => sum + submissionCount(examReports.get(id)), 0);
}
function storedExamTokens() {
  try { return JSON.parse(localStorage.getItem(examTokenKey)) ?? {}; }
  catch { return {}; }
}
function examLink(id) {
  const url = new URL('/', examOrigin);
  url.searchParams.set('de', id);
  const token = newlyIssuedTokens.get(id) ?? storedExamTokens()[id];
  if (token) url.searchParams.set('k', token);
  return url.href;
}
function feedbackChoices(title, name, selected) {
  return '<fieldset class="feedback-choices"><legend>' + title + '</legend>' +
    Object.entries(examFeedbackChoices).map(([value, label]) => '<label><input type="radio" name="' + name +
      '" value="' + value + '"' + (value === selected ? ' checked' : '') + '> ' + label + '</label>').join('') + '</fieldset>';
}

async function authorizeExamRequest(method, path, body) {
  const permit = await fetch('/api/authorize-exam', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, path, body })
  });
  const authorization = permit.headers.get('content-type')?.includes('application/json')
    ? await permit.json() : null;
  if (permit.ok && authorization?.token) return authorization.token;
  const message = authorization?.error ?? (permit.status === 401
    ? 'Phiên giáo viên đã hết hiệu lực. Hãy đăng nhập lại Sổ Bài Tập.'
    : 'Sổ Bài Tập chưa xác nhận được quyền thực hiện. Vui lòng thử lại.');
  const error = Error(message);
  error.status = permit.status;
  throw error;
}
async function examRequest(path, payload) {
  const method = payload ? 'POST' : 'GET';
  const body = payload ? JSON.stringify(payload) : '';
  const token = await authorizeExamRequest(method, path, body);
  let response;
  try {
    response = await fetch(examOrigin + path, {
      method,
      headers: { Authorization: 'Exam ' + token, ...(payload && { 'Content-Type': 'application/json' }) },
      body: payload ? body : undefined,
      credentials: 'omit',
      redirect: 'error'
    });
  } catch {
    throw Error('Không kết nối được với Phòng thi. Vui lòng thử lại.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Phòng thi chưa trả về kết quả hợp lệ.');
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
function examLinkBox(test, id) {
  const link = examLink(id);
  show('Link thi · ' + test.title, '<div class="fields"><label>Liên kết học sinh<input id="studentExamLink" readonly value="' +
    esc(link) + '"></label><div class="actions"><button id="copyExamLink" type="button">Sao chép link</button>' +
    '<button id="viewExamResults" type="button">Xem lượt thi</button><button id="newExamVersion" type="button">Tạo link thi mới</button></div><p role="status" id="examLinkStatus"></p></div>');
  byId('copyExamLink').onclick = async () => {
    try { await navigator.clipboard.writeText(link); byId('examLinkStatus').textContent = 'Đã sao chép liên kết.'; }
    catch { byId('studentExamLink').select(); }
  };
  byId('viewExamResults').onclick = () => examResults(test, id);
  byId('newExamVersion').onclick = () => publishExam(test);
}
function publishExam(test) {
  form('Tạo link thi · ' + test.title, '<div class="editor-grid"><label>Thời gian làm bài (phút)' +
    '<input name="minutes" type="number" required min="1" max="180" value="' + (test.minutes || 30) + '"></label>' +
    '<label>Số lượt làm tối đa<input name="attemptLimit" type="number" required min="1" max="999" value="1"></label></div>' +
    '<label>Hạn nộp chung (giờ Việt Nam)<input name="examDeadline" type="datetime-local"></label>' +
    '<p class="help">Để trống nếu không đặt hạn chung. Khi có hạn, học sinh không thể bắt đầu lượt mới sau hạn và có thể mở lại kết quả theo cài đặt bên dưới.</p>' +
    feedbackChoices('Sau khi nộp bài', 'onSubmit', 'completion') +
    feedbackChoices('Sau khi hết hạn nộp chung', 'afterDeadline', 'answers') +
    '<p class="help">Nhập lời giải ở ô “Giải thích đáp án” của từng câu trong mục Tạo bài tập.</p>', 'Tạo link thi', async (values, error) => {
    const feedback = {
      onSubmit: values.get('onSubmit'), afterDeadline: values.get('afterDeadline'),
      deadline: values.get('examDeadline') ? Date.parse(values.get('examDeadline') + ':00+07:00') : null
    };
    if (feedback.deadline != null && (!Number.isFinite(feedback.deadline) || feedback.deadline <= Date.now())) {
      error('Hạn nộp chung phải nằm trong tương lai.');
      return;
    }
    const button = body.querySelector('button.primary');
    button.disabled = true;
    try {
      const result = await examRequest('/api/exams', {
        title: test.title, sections: test.sections, minutes: Number(values.get('minutes')),
        attemptLimit: Number(values.get('attemptLimit')), feedback
      });
      if (!result.linkToken) throw Error('Phòng thi chưa cấp được mã bảo vệ link. Vui lòng thử lại.');
      newlyIssuedTokens.set(result.id, result.linkToken);
      try {
        localStorage.setItem(examTokenKey, JSON.stringify({ ...storedExamTokens(), [result.id]: result.linkToken }));
        const previous = testExamIds(test.id);
        localStorage.setItem(examHistoryKey, JSON.stringify({ ...examHistory(), [test.id]: [result.id, ...previous] }));
        localStorage.setItem(examShareKey, JSON.stringify({ ...storedExamLinks(), [test.id]: result.id }));
      } catch { /* The link can still be copied. */ }
      if (dialog.open && button.isConnected) examLinkBox(test, result.id);
    } catch (problem) {
      if (dialog.open && button.isConnected) error(problem.message);
    } finally { button.disabled = false; }
  });
}
function loadExamReport(id) {
  const pending = loadingReports.get(id);
  if (pending) return pending;
  const request = examRequest('/api/' + id + '/results').then(report => {
    examReports.set(id, report);
    return report;
  }).finally(() => loadingReports.delete(id));
  loadingReports.set(id, request);
  return request;
}
function examAttemptStatus(row) {
  const states = { left: 'Tự nộp khi rời tab', timeout: 'Tự nộp khi hết giờ', submitted: 'Đã nộp' };
  return states[row.reason] ?? (Date.now() >= row.deadline ? 'Hết giờ, chưa nhận bài' : 'Đang làm');
}
function exportExamReport(report) {
  const prompts = report.questions ?? [];
  const rows = [['Học sinh', 'Lượt', 'Bắt đầu (giờ Việt Nam)', 'Nộp bài (giờ Việt Nam)', 'Trạng thái', 'Số câu đúng',
    'Tổng số câu', ...prompts.map((prompt, index) => 'Câu ' + (index + 1) + ' · ' + prompt)]];
  const counts = new Map();
  for (const attempt of [...report.results].reverse()) {
    const key = attempt.studentKey || nameKey(attempt.student);
    const number = (counts.get(key) ?? 0) + 1;
    counts.set(key, number);
    rows.push([attempt.student, number, examStamp.format(attempt.started), attempt.finished ? examStamp.format(attempt.finished) : '',
      examAttemptStatus(attempt), attempt.score ?? '', report.total, ...(attempt.responses ?? [])]);
  }
  downloadExamWorkbook('Kết quả - ' + report.title, rows);
}
function examReportMarkup(report, linkIndex, examId) {
  const { results, total } = report;
  if (!results.length) return '<p class="empty">' + (report.resultsDeleted
    ? 'Kết quả đã xóa và link thi đã đóng.' : 'Phòng thi chưa ghi nhận lượt làm.') + '</p>';
  const students = new Map();
  for (const row of results) {
    const key = row.studentKey || nameKey(row.student);
    if (!students.has(key)) students.set(key, []);
    students.get(key).push(row);
  }
  return '<p>Tổng lượt làm <strong>' + results.length + '</strong> · Đã nộp <strong>' + submissionCount(report) +
    '</strong></p><div class="table-wrap"><table><thead><tr><th>Học sinh</th><th>Số lần làm</th><th>Đã nộp</th><th>Kết quả từng lượt</th></tr></thead><tbody>' +
    Array.from(students.values(), attempts => {
      const details = [...attempts].reverse().map((row, i) => {
        const href = examOrigin + '/review/' + examId + '/' + row.attemptId;
        const detail = row.attemptId ? ' · <a href="' + esc(href) + '" data-review-attempt="' +
          esc(row.attemptId) + '" data-link-index="' + linkIndex + '">Xem bài làm</a>' : '';
        const timing = row.finished ? (' · Nộp lúc ' + esc(examStamp.format(row.finished))) : '';
        return '<li>Lượt ' + (i + 1) + ' · ' + examAttemptStatus(row) + timing +
          (row.score == null ? '' : ' · <strong>' + row.score + ' / ' + total + ' câu đúng</strong>') + detail + '</li>';
      }).join('');
      return '<tr><td>' + esc(attempts[0].student) + '</td><td>' + attempts.length +
        '</td><td>' + submissionCount({ results: attempts }) + '</td><td><ol class="exam-attempts">' + details + '</ol></td></tr>';
    }).join('') + '</tbody></table></div>';
}

function showExamReports(title, links, extra = '', back) {
  const reload = () => showExamReports(title, links, extra, back);
  show(title, '<div class="fields"><div id="examReportBody" role="status"></div>' + extra +
    '<div class="actions"><button type="button" id="reloadExamReport">Cập nhật lượt làm</button>' +
    (back ? '<button type="button" id="backExamLink">Về link thi</button>' : '') + '</div></div>');
  const target = byId('examReportBody');
  const refresh = byId('reloadExamReport');
  const load = async () => {
    refresh.disabled = true;
    target.textContent = 'Đang tải kết quả Phòng thi…';
    try {
      const reports = await Promise.allSettled(links.map(link => loadExamReport(link.id)));
      if (!dialog.open || !target.isConnected) return;
      target.innerHTML = reports.map((result, i) => '<section class="exam-report"><h3>' +
        esc(links[i].version ?? 'Phòng thi') + '</h3><a href="' + esc(examLink(links[i].id)) +
        '" target="_blank" rel="noopener">Mở link thi</a>' +
        (result.status === 'fulfilled' ? examReportMarkup(result.value, i, links[i].id) +
          '<div class="actions">' +
          (result.value.results.length ? '<button type="button" data-export-report="' + i + '">Xuất Excel</button>' : '') +
          (result.value.firebaseStorage && !result.value.resultsDeleted ? '<button type="button" class="danger" data-delete-report="' + i + '">Xóa kết quả</button>' : '') +
          '</div>' : '<p class="error">' + esc(result.reason.message) + '</p>') + '</section>').join('');
      target.onclick = event => {
        const review = event.target.closest('[data-review-attempt]');
        if (review) {
          event.preventDefault();
          const { reviewAttempt, linkIndex } = review.dataset;
          openAttemptReview(links[Number(linkIndex)].id, reviewAttempt, review);
          return;
        }
        const download = event.target.closest('[data-export-report]');
        if (download) exportExamReport(reports[Number(download.dataset.exportReport)].value);
        const remove = event.target.closest('[data-delete-report]');
        if (remove) confirmDeleteReport(links[Number(remove.dataset.deleteReport)].id, reload);
      };
      render();
      renderExamDashboard();
    } finally { refresh.disabled = false; }
  };
  refresh.onclick = load;
  if (back) byId('backExamLink').onclick = back;
  load();
}
async function openAttemptReview(examId, attemptId, link) {
  if (link.getAttribute('aria-busy') === 'true') return;
  link.setAttribute('aria-busy', 'true');
  link.parentElement.querySelector('[data-review-error]')?.remove();
  const name = 'exam-review-' + newId();
  const preview = window.open('about:blank', name);
  try {
    const permit = await authorizeExamRequest('GET', '/api/' + examId + '/attempt/' + attemptId, '');
    const form = document.createElement('form');
    form.hidden = true;
    form.method = 'POST';
    form.action = link.href;
    form.target = preview && !preview.closed ? name : '_self';
    const input = Object.assign(document.createElement('input'), { type: 'hidden', name: 'permit', value: permit });
    form.append(input);
    document.body.append(form);
    form.submit();
    form.remove();
  } catch (error) {
    preview?.close();
    const message = document.createElement('span');
    message.className = 'error';
    message.dataset.reviewError = '';
    message.setAttribute('role', 'alert');
    message.textContent = ' ' + error.message;
    link.after(message);
  } finally {
    link.removeAttribute('aria-busy');
  }
}
function confirmDeleteReport(id, reload) {
  show('Xóa kết quả Phòng thi', '<div class="fields"><p>Bài nộp và câu trả lời của link này sẽ bị xóa vĩnh viễn. Link thi sẽ đóng.</p>' +
    '<div class="actions"><button type="button" class="danger" id="confirmDeleteReport">Xóa vĩnh viễn</button>' +
    '<button type="button" id="cancelDeleteReport">Hủy</button></div><p role="alert" class="error" id="deleteReportError"></p></div>');
  const button = byId('confirmDeleteReport');
  byId('cancelDeleteReport').onclick = reload;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await examRequest('/api/' + id + '/delete-results', {});
      examReports.delete(id);
      if (dialog.open && button.isConnected) reload();
      else refreshExamDashboard();
    } catch (error) {
      if (dialog.open && button.isConnected) byId('deleteReportError').textContent = error.message;
    } finally { button.disabled = false; }
  };
}
function examResults(test, id) {
  showExamReports('Lượt thi · ' + test.title, [{ id }], '', () => examLinkBox(test, id));
}
function showAssignmentReports(item) {
  const ids = assignmentExamIds(item);
  if (!ids.length) return false;
  const links = ids.map((id, index) => ({ id, version: index ? 'Phòng thi · Link trước đó' : 'Phòng thi' }));
  const extra = item.results.length ? '<div><h3>Lượt làm trên thiết bị này</h3>' + localResultsMarkup(item) + '</div>' : '';
  showExamReports('Kết quả · ' + item.title, links, extra);
  return true;
}

function renderExamDashboard() {
  const links = knownExamLinks();
  const panel = byId('examDashboard');
  panel.hidden = !links.length;
  byId('examDashboardRows').innerHTML = links.map(link => {
    const report = examReports.get(link.id);
    return '<article><div><strong>' + esc(report?.title ?? link.title) +
      '</strong><small>' + esc(link.version) + (report
        ? ' · ' + report.results.length + ' lượt làm · ' + submissionCount(report) + ' đã nộp' : ' · Chưa tải số lượt') +
      '</small></div>' + action('Xem lượt thi', 'dashboard-exam', link.id) + '</article>';
  }).join('');
}
async function refreshExamDashboard() {
  renderExamDashboard();
  const links = knownExamLinks();
  if (!links.length) return;
  const button = byId('refreshExamDashboard');
  if (button.disabled) return;
  const status = byId('examDashboardStatus');
  button.disabled = true;
  status.textContent = 'Đang cập nhật lượt làm…';
  try {
    const results = await Promise.allSettled(links.map(link => loadExamReport(link.id)));
    status.textContent = results.some(result => result.status === 'rejected')
      ? 'Có link thi chưa tải được kết quả. Bấm xem lượt thi để kiểm tra.' : '';
    render();
    renderExamDashboard();
  } finally { button.disabled = false; }
}
byId('refreshExamDashboard').onclick = refreshExamDashboard;
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action="dashboard-exam"]');
  if (!button) return;
  const link = knownExamLinks().find(entry => entry.id === button.dataset.id);
  if (link) showExamReports('Lượt thi · ' + link.title, [link]);
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action="share-exam"]');
  if (!button) return;
  const test = (data.tests ?? []).find(entry => entry.id === button.dataset.id);
  if (!test) return;
  const id = storedExamLinks()[test.id];
  if (id) examLinkBox(test, id);
  else publishExam(test);
});
