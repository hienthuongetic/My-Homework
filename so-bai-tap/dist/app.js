'use strict';

const byId = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
const newId = () => crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const dateLabel = value => value ? value.split('-').reverse().join('/') : 'Không giới hạn';
const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const key = 'so-bai-tap-v1';
const topics = ['Education and Learning', 'Thức giả định', 'Động từ khuyết thiếu', 'Từ vựng theo ngữ cảnh', 'Subject–Verb Agreement'];
const sampleQuestions = [
  { prompt: 'She ___ English every day.', options: ['study', 'studies', 'studying'], answer: 1 },
  { prompt: 'Which word means “việc học”?', options: ['Learning', 'Teaching', 'Writing'], answer: 0 }
];
const initial = {
  classes: [{ id: '10a1', name: 'Tiếng Anh 10A1' }, { id: '11a2', name: 'Tiếng Anh 11A2' }],
  assignments: topics.map((title, i) => ({
    id: 'demo-' + i, title, created: '2026-11-' + (28 - i), classId: ['10a1', 'all', '11a2'][i % 3],
    due: '', closed: i > 2, questions: sampleQuestions, results: []
  }))
};
let data;
try { data = JSON.parse(localStorage.getItem(key)) ?? initial; } catch { data = initial; }
let status = 'all';
let noticeTimer;
let view = 'library';
const dialog = byId('dialog');
const body = byId('dialogBody');
const className = id => data.classes.find(item => item.id === id)?.name ?? 'Mọi học sinh';
const isOpen = item => !item.closed && (!item.due || item.due >= today());

function notify(message) {
  byId('toast').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { byId('toast').textContent = ''; }, 3600);
}
function update(next, message) {
  try { localStorage.setItem(key, JSON.stringify(next)); }
  catch { notify('Không thể lưu dữ liệu trong trình duyệt.'); return false; }
  data = next;
  render();
  notify(message);
  return true;
}
function replaceAssignment(item, message) {
  return update({ ...data, assignments: data.assignments.map(a => a.id === item.id ? item : a) }, message);
}
function option(value, label, selected) {
  return '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
}
function classOptions(selected) {
  return data.classes.map(item => option(item.id, item.name, selected)).join('');
}
function action(label, name, id, extra = '') {
  return '<button type="button" data-action="' + name + '" data-id="' + esc(id) + '" ' + extra + '>' + label + '</button>';
}
function localSubmissionCount() {
  return data.assignments.reduce((sum, item) => sum + item.results.length, 0);
}
function render() {
  const filter = byId('classFilter');
  const previous = filter.value;
  filter.innerHTML = option('', 'Tất cả lớp', previous) + option('all', 'Mọi học sinh', previous) + classOptions(previous);
  const openCount = data.assignments.filter(isOpen).length;
  byId('stats').innerHTML = [['Tổng bài đã giao', data.assignments.length], ['Đang mở', openCount],
    ['Lượt nộp bài', typeof examSubmissionTotal === 'function' ? examSubmissionTotal() : localSubmissionCount()]]
    .map(([label, amount]) => '<div class="stat">' + label + '<strong>' + amount + '</strong></div>').join('');
  document.querySelectorAll('[data-status]').forEach(button => {
    const active = button.dataset.status === status;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', active);
  });
  const query = normalize(byId('search').value.trim());
  const visible = data.assignments.filter(item => normalize(item.title).includes(query)
    && (!filter.value || filter.value === (item.classId === 'password' ? 'all' : item.classId))
    && (status === 'all' || (status === 'open') === isOpen(item)));
  byId('rows').innerHTML = visible.map(item => '<tr><td><strong>' + esc(item.title) +
    '</strong><small>Ngày tạo ' + dateLabel(item.created) + '</small></td><td><span class="badge">' +
    esc(className(item.classId)) + '</span></td><td><span class="badge ' + (isOpen(item) ? 'open">Đang mở' : 'closed">Đã đóng') +
    '</span></td><td>' + dateLabel(item.due) + '</td><td>' +
    action(typeof assignmentResultLabel === 'function' ? assignmentResultLabel(item) : 'Kết quả (' + item.results.length + ')', 'results', item.id) + '</td><td>' +
    action('⋯', 'menu', item.id, 'aria-label="Tác vụ bài tập"') + '</td></tr>').join('') ||
    '<tr><td colspan="6" class="empty">Không tìm thấy bài tập.</td></tr>';
  byId('count').textContent = visible.length + ' / ' + data.assignments.length + ' bài tập';
  byId('classList').innerHTML = data.classes.map(item => '<article><div><strong>' + esc(item.name) +
    '</strong><small>' + data.assignments.filter(a => a.classId === item.id).length + ' bài đã giao</small></div></article>').join('') ||
    '<p class="empty">Chưa có lớp học.</p>';
  byId('studentList').innerHTML = data.assignments.filter(item => isOpen(item) || item.results.length).map(item => '<article><div><strong>' +
    esc(item.title) + '</strong><small>' + esc(className(item.classId)) + ' · ' +
    (isOpen(item) ? dateLabel(item.due) : 'Đã đóng') +
    '</small></div>' + action(isOpen(item) ? 'Bắt đầu / Xem lại' : 'Xem lại', 'take', item.id) + '</article>').join('') ||
    '<p class="empty">Hiện chưa có bài để làm hoặc xem lại.</p>';
}
function show(title, content) {
  byId('dialogTitle').textContent = title;
  body.innerHTML = content;
  if (!dialog.open) dialog.showModal();
}
function form(title, fields, save, handler) {
  show(title, '<form class="fields">' + fields + '<div class="error" role="alert"></div><div class="actions">' +
    '<button class="primary">' + save + '</button><button type="button" data-action="cancel">Hủy</button></div></form>');
  body.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    handler(new FormData(event.currentTarget), message => { body.querySelector('.error').textContent = message; });
  });
}
const feedbackOptions = {
  answers: 'Điểm, đáp án và lời giải',
  correctness: 'Điểm và trạng thái đúng/sai',
  score: 'Chỉ xem tổng điểm',
  completion: 'Chỉ xác nhận hoàn thành'
};
const scoreMethods = { best: 'Điểm cao nhất', latest: 'Điểm lượt cuối', average: 'Điểm trung bình' };
const namedOptions = (items, selected) =>
  Object.entries(items).map(([value, label]) => option(value, label, selected)).join('');

function edit(item, test) {
  if (!item && !test) return;
  const classId = item?.classId === 'password' ? 'all' : item?.classId;
  const lockScore = Boolean(item?.results.length);
  const fields = '<label>Tiêu đề<input name="title" required maxlength="160" value="' + esc(item?.title ?? test.title) + '"></label>' +
    '<div class="editor-grid"><label>Giao cho<select name="classId">' + option('all', 'Mọi học sinh', classId) +
    classOptions(classId) + '</select></label><label>Hạn nộp<input type="date" name="due" value="' + esc(item?.due) + '"></label></div>' +
    '<fieldset class="fields"><legend>Lượt làm và điểm</legend>' +
    '<label>Số lượt làm tối đa<input name="attemptLimit" type="number" min="0" max="999" step="1" required value="' +
    (item?.attemptLimit ?? (item ? 0 : 1)) + '"></label><p class="help">Nhập 0 để không giới hạn lượt nộp.</p>' +
    '<label>Cách lấy điểm cuối cùng<select name="scoreMethod">' + namedOptions(scoreMethods, item?.scoreMethod ?? 'best') + '</select></label>' +
    '<label>Thang điểm<input name="maxScore" type="number" min="1" max="1000" step="0.5" required ' +
    (lockScore ? 'readonly ' : '') + 'value="' + (item?.maxScore ?? test?.maxScore ?? 10) + '"></label>' +
    '<label>Sau khi nộp bài<select name="feedbackOpen">' + namedOptions(feedbackOptions, item?.feedbackOpen ?? 'answers') + '</select></label>' +
    '<label>Sau khi hết hạn hoặc đóng bài<select name="feedbackClosed">' + namedOptions(feedbackOptions, item?.feedbackClosed ?? 'answers') + '</select></label></fieldset>';
  form(item ? 'Chỉnh sửa bài giao' : 'Giao bài mới', fields, item ? 'Lưu thay đổi' : 'Giao bài', (values, error) => {
    const title = values.get('title').trim();
    if (!title) return error('Hãy nhập tiêu đề bài giao.');
    const next = {
      ...item, id: item?.id ?? newId(), title, classId: values.get('classId'), password: '',
      due: values.get('due'), created: item?.created ?? today(), closed: item?.closed ?? false,
      attemptLimit: Number(values.get('attemptLimit')), maxScore: Number(values.get('maxScore')),
      scoreMethod: values.get('scoreMethod'), feedbackOpen: values.get('feedbackOpen'), feedbackClosed: values.get('feedbackClosed'),
      results: item?.results ?? [],
      ...(test && { testId: test.id, sections: test.sections, minutes: test.minutes, questions: testQuestions(test.sections) })
    };
    const saved = item ? replaceAssignment(next, 'Đã lưu thay đổi.') :
      update({ ...data, assignments: [next, ...data.assignments] }, 'Đã giao bài.');
    if (saved) {
      dialog.close();
      if (!item) { navigate('assignments'); status = 'all'; byId('search').value = ''; byId('classFilter').value = ''; render(); }
    }
  });
}
function addClass() {
  form('Thêm lớp học', '<label>Tên lớp<input name="name" required maxlength="80"></label>', 'Thêm lớp', (values, error) => {
    const name = values.get('name').trim();
    if (!name || data.classes.some(item => normalize(item.name) === normalize(name))) return error('Nhập tên lớp mới, khác với các lớp đã có.');
    if (update({ ...data, classes: [...data.classes, { id: newId(), name }] }, 'Đã thêm lớp.')) dialog.close();
  });
}
const nameKey = name => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
const attemptsFor = (item, name) => item.results.filter(result => nameKey(result.name) === nameKey(name));
const scoreFor = (item, result) => result.score ?? roundScore(result.correct / result.total * (item.maxScore ?? 10));
const roundScore = score => Math.round(score * 100) / 100;

function freshData() {
  try { data = JSON.parse(localStorage.getItem(key)) ?? data; } catch { /* Keep the current state. */ }
}
function finalScore(item, attempts) {
  const scores = attempts.map(attempt => scoreFor(item, attempt));
  switch (item.scoreMethod) {
    case 'latest': return scores.at(-1);
    case 'average': return roundScore(scores.reduce((sum, score) => sum + score, 0) / scores.length);
    default: return Math.max(...scores);
  }
}
function take(item) {
  form(item.title, '<label>Họ và tên<input name="name" required maxlength="100" autocomplete="name"></label>' +
    '<p class="help">Dùng cùng một họ tên cho các lượt làm và khi xem lại.</p>', 'Tiếp tục', (values, error) => {
      const name = values.get('name').trim().replace(/\s+/g, ' ');
      if (!name) return error('Hãy nhập họ và tên.');
      freshData();
      const current = data.assignments.find(entry => entry.id === item.id);
      if (!current) return error('Bài tập đã được xóa.');
      studentAttempts(current, name);
    });
}
function studentAttempts(item, name) {
  const attempts = attemptsFor(item, name);
  const open = isOpen(item);
  const canStart = open && (!item.attemptLimit || attempts.length < item.attemptLimit);
  if (canStart && !attempts.length) return takePrepared(item, name);
  const state = open ? (canStart ? '' : 'Bạn đã dùng hết lượt làm.') : 'Bài tập đã đóng.';
  const mode = currentFeedback(item);
  show(item.title, '<div class="fields"><p>' + esc(name) + ' · Đã nộp ' + attempts.length +
    (item.attemptLimit ? ' / ' + item.attemptLimit : '') + ' lượt.</p>' +
    (state ? '<p class="help">' + state + '</p>' : '') +
    (attempts.length && mode !== 'completion' ? '<p>Điểm cuối cùng <strong>' +
      finalScore(item, attempts) + ' / ' + (item.maxScore ?? 10) + '</strong></p>' : '') +
    attempts.map((_, index) => '<button type="button" data-review-index="' + index + '">Xem lượt ' + (index + 1) + '</button>').join('') +
    (canStart ? '<button id="beginNext" class="primary" type="button">Bắt đầu lượt mới</button>' : '') + '</div>');
  byId('beginNext')?.addEventListener('click', () => takePrepared(item, name));
  body.querySelectorAll('[data-review-index]').forEach(button => {
    button.onclick = () => showStudentReview(item, attempts[Number(button.dataset.reviewIndex)], name);
  });
}
function currentFeedback(item) {
  return (isOpen(item) ? item.feedbackOpen : item.feedbackClosed) ?? 'score';
}
function localResultsMarkup(item) {
  const students = new Map();
  item.results.forEach(result => {
    const id = nameKey(result.name);
    if (!students.has(id)) students.set(id, []);
    students.get(id).push(result);
  });
  return item.results.length ?
    '<p class="help">' + (scoreMethods[item.scoreMethod] ?? scoreMethods.best) + '</p>' +
    '<div class="table-wrap"><table><thead><tr><th>Học sinh</th><th>Số lượt</th><th>Điểm cuối cùng</th><th>Điểm từng lượt</th></tr></thead><tbody>' +
    Array.from(students.values(), attempts => '<tr><td>' + esc(attempts[0].name) + '</td><td>' + attempts.length +
      '</td><td>' + finalScore(item, attempts) + ' / ' + (item.maxScore ?? 10) + '</td><td>' +
      attempts.map(attempt => scoreFor(item, attempt) + ' (' + esc(dateLabel(attempt.date)) + ')').join(', ') +
      '</td></tr>').join('') + '</tbody></table></div>' : '<p class="empty">Chưa có lượt nộp.</p>';
}
function results(item) {
  if (typeof showAssignmentReports === 'function' && showAssignmentReports(item)) return;
  show('Kết quả · ' + item.title, localResultsMarkup(item));
}
function navigate(next) {
  byId(view).hidden = true;
  view = next;
  byId(view).hidden = false;
  if (next === 'assignments' && typeof refreshExamDashboard === 'function') refreshExamDashboard();
  byId('crumb').textContent = byId(view).querySelector('h1').textContent;
  document.querySelectorAll('[data-view]').forEach(button => {
    button.classList.toggle('selected', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (next.startsWith('vocab-') && typeof openVocabView === 'function') openVocabView(next);
}
byId('newClass').onclick = addClass;
byId('search').oninput = render;
byId('classFilter').onchange = render;
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { view: page, status: nextStatus, action: operation, id } = button.dataset;
  if (page) { navigate(page); render(); }
  if (nextStatus) { status = nextStatus; render(); }
  if (operation === 'cancel') dialog.close();
  const item = data.assignments.find(entry => entry.id === id);
  if (!item) return;
  const open = isOpen(item);
  switch (operation) {
    case 'results': results(item); break;
    case 'take': take(item); break;
    case 'edit': edit(item); break;
    case 'menu':
      show(item.title, '<div class="actions">' + action('Chỉnh sửa', 'edit', id) +
        action(open ? 'Đóng bài' : 'Mở lại', 'toggle', id) + action('Xóa bài', 'confirm', id, 'class="danger"') + '</div>');
      break;
    case 'toggle':
      if (replaceAssignment({ ...item, closed: open, due: !open && item.due < today() ? '' : item.due },
        open ? 'Đã đóng bài.' : 'Đã mở lại bài.')) dialog.close();
      break;
    case 'confirm':
      show('Xóa bài tập?', '<p>Bài “' + esc(item.title) + '” và các lượt nộp sẽ bị xóa.</p><div class="actions">' +
        action('Xác nhận xóa', 'delete', id, 'class="danger"') + action('Hủy', 'cancel', id) + '</div>');
      break;
    case 'delete':
      if (update({ ...data, assignments: data.assignments.filter(a => a.id !== id) }, 'Đã xóa bài.')) dialog.close();
      break;
  }
});
navigate(view);
render();
