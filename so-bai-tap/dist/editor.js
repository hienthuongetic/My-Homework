'use strict';

const testForm = byId('testForm');
const sectionList = byId('testSections');
const typeNames = { choice: 'Trắc nghiệm (một đáp án)', multi: 'Trắc nghiệm (nhiều đáp án)', boolean: 'True / False', fill: 'Điền vào chỗ trống', order: 'Sắp xếp từ thành câu' };
const booleanOptions = ['True', 'False'];
const optionLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
let activeTestId = null;
let answerGroupCount = 0;

function buildChoices(fields, kind, question) {
  const fixed = kind === 'boolean';
  const multi = kind === 'multi';
  const group = 'correct-option-' + ++answerGroupCount;
  const options = fixed ? booleanOptions : question.options ?? ['', '', '', ''];
  const selected = multi ? question.answers ?? [] : [question.answer ?? 0];
  const instruction = multi ? 'Đánh dấu từ hai đáp án đúng trở lên.' : 'Đánh dấu đáp án đúng.';
  fields.innerHTML = '<fieldset class="choice-fieldset"><legend>Đáp án</legend><p class="help">' + instruction +
    '</p><div class="fields" data-choice-rows></div>' +
    (fixed ? '' : '<button type="button" data-add-option>＋ Thêm đáp án</button>') + '</fieldset>';
  const rows = fields.querySelector('[data-choice-rows]');
  const addButton = fields.querySelector('[data-add-option]');

  function relabel() {
    Array.from(rows.children).forEach((row, index) => {
      const letter = optionLetters[index];
      const label = fixed ? booleanOptions[index] : letter;
      const marker = row.querySelector('input[data-correct]');
      marker.setAttribute('aria-label', 'Đánh dấu ' + label + ' là đáp án đúng');
      row.querySelector('.choice-badge').textContent = fixed ? (index === 0 ? 'T' : 'F') : letter;
      if (fixed) return;
      const choice = row.querySelector('[name=choiceText]');
      choice.setAttribute('aria-label', 'Đáp án ' + letter);
      choice.placeholder = 'Đáp án ' + letter;
      const remove = row.querySelector('[data-remove-option]');
      remove.setAttribute('aria-label', 'Xóa đáp án ' + letter);
      remove.disabled = rows.children.length <= 2;
    });
    if (addButton) addButton.disabled = rows.children.length >= optionLetters.length;
  }

  function appendChoice(text, checked = false) {
    const row = document.createElement('div');
    row.className = 'choice-row' + (fixed ? ' fixed-choice' : '');
    row.innerHTML = '<label class="choice-marker"><input data-correct type="' + (multi ? 'checkbox' : 'radio') +
      '" name="' + group + '"' + (checked ? ' checked' : '') + '><span class="choice-badge" aria-hidden="true"></span></label>' +
      (fixed ? '<span>' + esc(text) + '</span>' :
        '<textarea name="choiceText" rows="1" maxlength="4000" required>' + esc(text) + '</textarea>' +
        '<button type="button" data-remove-option class="danger">−</button>');
    rows.append(row);
    return row;
  }

  options.forEach((text, index) => appendChoice(text, selected.includes(index)));
  relabel();
  if (!addButton) return;
  addButton.onclick = () => {
    const row = appendChoice('');
    relabel();
    row.querySelector('[name=choiceText]').focus();
  };
  rows.onclick = event => {
    const button = event.target.closest('[data-remove-option]');
    if (!button || button.disabled) return;
    const row = button.closest('.choice-row');
    const neighbour = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    relabel();
    neighbour.querySelector('[name=choiceText]').focus();
  };
}

function questionCard(question = {}) {
  const card = document.createElement('div');
  card.className = 'question-card fields';
  card.innerHTML = '<div class="section-heading"><label>Dạng câu hỏi<select name="kind">' +
    Object.entries(typeNames).map(([value, label]) => option(value, label, question.kind)).join('') +
    '</select></label><button type="button" data-editor="remove-question">Xóa câu</button></div>' +
    '<label>Nội dung câu hỏi<textarea name="prompt" rows="2" maxlength="4000" required>' +
    esc(question.prompt) + '</textarea></label><div class="fields" data-question-inputs></div>' +
    '<label>Giải thích đáp án (tùy chọn)<textarea name="explanation" rows="2" maxlength="4000">' +
    esc(question.explanation) + '</textarea></label>';
  const kind = card.querySelector('[name=kind]');
  const fields = card.querySelector('[data-question-inputs]');
  function configure(value = {}) {
    if (kind.value === 'choice' || kind.value === 'multi' || kind.value === 'boolean') {
      buildChoices(fields, kind.value, value);
    } else if (kind.value === 'fill') {
      fields.innerHTML = '<label>Đáp án chấp nhận (mỗi dòng một đáp án)<textarea name="accepted" rows="2" maxlength="4000" required>' +
        esc(value.accepted?.join('\n')) + '</textarea></label>';
    } else {
      fields.innerHTML = '<label>Câu đúng (các từ cách nhau bằng dấu cách)<input name="sentence" maxlength="4000" required value="' +
        esc(value.words?.join(' ')) + '"></label>';
    }
  }
  configure(question);
  let previousKind = kind.value;
  kind.onchange = () => {
    const choiceTypes = ['choice', 'multi'];
    const preserveChoices = choiceTypes.includes(previousKind) && choiceTypes.includes(kind.value);
    const options = Array.from(fields.querySelectorAll('[name=choiceText]'), input => input.value);
    const answers = Array.from(fields.querySelectorAll('[data-correct]')).flatMap((input, index) => input.checked ? [index] : []);
    configure(preserveChoices ? { options, answers, answer: answers[0] } : undefined);
    previousKind = kind.value;
  };
  return card;
}
function groupCard(group = {}) {
  const card = document.createElement('div');
  card.className = 'group-card fields';
  card.innerHTML = '<div class="section-heading"><h3>Cụm câu hỏi</h3>' +
    '<button type="button" data-editor="remove-group">Xóa cụm</button></div>' +
    '<label>Tên cụm<input name="groupTitle" maxlength="160" value="' + esc(group.title) + '"></label>' +
    '<label>Đoạn văn hoặc đề bài chung<textarea name="groupPassage" rows="4" maxlength="20000" required>' +
    esc(group.passage) + '</textarea></label><div class="fields" data-group-questions></div>' +
    '<div class="actions"><button type="button" data-editor="add-question">＋ Thêm câu</button>' +
    '<button type="button" data-editor="paste">Dán câu hỏi từ Word</button></div>';
  card.querySelector('[data-group-questions]').append(...(group.questions ?? [{}]).map(questionCard));
  return card;
}

function addSection(section = {}) {
  const card = document.createElement('div');
  card.className = 'panel editor-card fields';
  card.innerHTML = '<div class="section-heading"><h2></h2><button type="button" data-editor="remove-section">Xóa phần</button></div>' +
    '<label>Tên phần<input name="sectionTitle" maxlength="160" value="' + esc(section.title) + '"></label>' +
    '<label>Hướng dẫn hoặc đoạn đọc<textarea name="passage" rows="3" maxlength="20000">' + esc(section.passage) +
    '</textarea></label><div class="section-heading"><h3>Danh sách câu hỏi</h3>' +
    '<button type="button" data-editor="add-group">＋ Cụm câu hỏi</button></div><div class="fields" data-questions></div>' +
    '<div class="actions"><button type="button" data-editor="add-question">＋ Thêm câu</button>' +
    '<button type="button" data-editor="paste">Dán câu hỏi từ Word</button></div>';
  card.querySelector('[data-questions]').append(...(section.questions ?? []).map(item => item.kind === 'group' ? groupCard(item) : questionCard(item)));
  sectionList.append(card);
  labelSections();
}
function labelSections() {
  Array.from(sectionList.children).forEach((card, i) => {
    card.querySelector('h2').textContent = 'Phần ' + (i + 1);
  });
}
function startTest(test) {
  activeTestId = test?.id ?? null;
  testForm.elements.testTitle.value = test?.title ?? '';
  testForm.elements.maxScore.value = test?.maxScore ?? 10;
  testForm.elements.minutes.value = test?.minutes ?? 0;
  byId('editorError').textContent = '';
  sectionList.replaceChildren();
  (test?.sections ?? [{}]).forEach(addSection);
}
const lines = text => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

function readTest() {
  if (!testForm.reportValidity()) return null;
  const title = testForm.elements.testTitle.value.trim();
  if (!title) throw Error('Nhập tiêu đề bài tập.');
  const sections = Array.from(sectionList.children).map((card, sectionIndex) => {
    const questionItems = card.querySelector('[data-questions]').children;
    const questions = Array.from(questionItems, (item, index) => {
      const location = 'phần ' + (sectionIndex + 1) + ', mục ' + (index + 1);
      if (!item.matches('.group-card')) return readQuestion(item, location);
      const passage = item.querySelector('[name=groupPassage]').value.trim();
      const children = item.querySelector('[data-group-questions]').children;
      if (!passage || !children.length) throw Error('Nhập đề bài chung và ít nhất một câu cho cụm ở ' + location + '.');
      return { kind: 'group', passage, title: item.querySelector('[name=groupTitle]').value.trim(),
        questions: Array.from(children, (question, i) => readQuestion(question, location + ', câu ' + (i + 1))) };
    });
    if (!questions.length) throw Error('Thêm ít nhất một câu vào phần ' + (sectionIndex + 1) + '.');
    return { title: card.querySelector('[name=sectionTitle]').value.trim(), passage: card.querySelector('[name=passage]').value.trim(), questions };
  });
  if (!sections.length) throw Error('Thêm ít nhất một phần.');
  return { title, maxScore: Number(testForm.elements.maxScore.value), minutes: Number(testForm.elements.minutes.value), sections };
}
function readQuestion(question, location) {
  const value = name => question.querySelector('[name=' + name + ']').value.trim();
  const kind = value('kind');
  const prompt = value('prompt');
  const explanation = value('explanation');
  const invalid = () => Error('Kiểm tra nội dung và đáp án ở ' + location + '.');
  if (!prompt) throw invalid();
  if (kind === 'choice' || kind === 'multi' || kind === 'boolean') {
    const options = kind === 'boolean' ? booleanOptions :
      Array.from(question.querySelectorAll('[name=choiceText]'), input => input.value.trim());
    const answers = Array.from(question.querySelectorAll('[data-correct]'))
      .flatMap((input, index) => input.checked ? [index] : []);
    if (options.length < 2 || options.some(option => !option)) throw invalid();
    if (kind === 'multi') {
      if (answers.length < 2) throw Error('Đánh dấu ít nhất hai đáp án đúng ở ' + location + '.');
      return { kind, prompt, explanation, options, answers };
    }
    if (answers.length !== 1) throw Error('Đánh dấu một đáp án đúng ở ' + location + '.');
    return { kind, prompt, explanation, options, answer: answers[0] };
  }
  if (kind === 'fill') {
    const accepted = lines(value('accepted'));
    if (!accepted.length) throw invalid();
    return { kind, prompt, explanation, accepted };
  }
  const words = value('sentence').split(/\s+/);
  if (new Set(words).size < 2) throw invalid();
  return { kind, prompt, explanation, words };
}
function testQuestions(sections) {
  return sections.flatMap(section => section.questions.flatMap(item => item.kind === 'group' ? item.questions : [item]));
}

const assignmentSelect = byId('assignmentTest');
function renderLibrary() {
  const tests = data.tests ?? [];
  const previous = assignmentSelect.value;
  assignmentSelect.innerHTML = option('', 'Chọn một đề đã lưu', previous) +
    tests.map(test => option(test.id, test.title, previous)).join('');
  byId('assignmentPicker').hidden = !tests.length;
  byId('assignmentEmpty').hidden = Boolean(tests.length);
  byId('testLibrary').innerHTML = tests.map(test => '<article><div><strong>' + esc(test.title) +
    '</strong><small>' + test.sections.length + ' phần · ' + testQuestions(test.sections).length +
    ' câu</small></div><div class="actions">' + action('Sửa đề', 'load-test', test.id) +
    action('Giao đề', 'assign-test', test.id) + action('Tạo link thi', 'share-exam', test.id, 'class="primary"') + '</div></article>').join('') ||
    '<p class="empty">Chưa có đề nào được lưu.</p>';
}
function parseWord(text) {
  const questions = [];
  let current;

  function addCurrent() {
    if (!current) return;
    const { number, prompt, options, key } = current;
    if (options.length < 2) throw Error('Câu ' + number + ' cần ít nhất hai lựa chọn.');
    const marked = options.flatMap((option, index) => option.correct ? [index] : []);
    const legacyIndex = key ? options.findIndex(option => option.label === key) : -1;
    if (key && legacyIndex < 0) throw Error('Câu ' + number + ' không có lựa chọn ' + key + '.');
    if (key && marked.length && !marked.includes(legacyIndex)) {
      throw Error('Câu ' + number + ' có dòng “Đáp án” khác với lựa chọn đánh dấu ==.');
    }
    const answers = marked.length ? marked : key ? [legacyIndex] : [];
    if (!answers.length) throw Error('Câu ' + number + ' chưa có đáp án đúng. Thêm == ở cuối lựa chọn đúng.');
    const choices = options.map(option => option.text);
    if (answers.length === 1) {
      questions.push({ kind: 'choice', prompt, options: choices, answer: answers[0] });
    } else {
      questions.push({ kind: 'multi', prompt, options: choices, answers });
    }
  }

  const source = text.replace(/[\u00a0\u202f]/g, ' ').split(/\r\n?|\n/);
  for (const [index, raw] of source.entries()) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^(?:câu\s*)?(\d+)\s*[.):]\s*(\S.*)$/i);
    if (heading) {
      addCurrent();
      current = { number: heading[1], prompt: heading[2], options: [], key: '' };
      continue;
    }
    if (!current) throw Error('Dòng ' + (index + 1) + ' cần bắt đầu bằng số câu, ví dụ “1. Nội dung câu hỏi”.');

    const key = line.match(/^(?:đáp án|answer)\s*:\s*([A-Z])(?:[.)](?:\s+.*)?)?$/i);
    if (key) {
      if (current.key) throw Error('Câu ' + current.number + ' có nhiều dòng “Đáp án”.');
      current.key = key[1].toUpperCase();
      continue;
    }
    const markers = Array.from(line.matchAll(/(?:^([A-Za-z])[.)]|[ \t]+([A-Z])[.)](?=[ \t]|$))/g));
    if (markers[0]?.index !== 0 || current.key) {
      throw Error('Câu ' + current.number + ', dòng ' + (index + 1) + ' cần có lựa chọn dạng “A. Nội dung”.');
    }
    markers.forEach((marker, position) => {
      const label = (marker[1] ?? marker[2]).toUpperCase();
      const value = line.slice(marker.index + marker[0].length, markers[position + 1]?.index).trim();
      const correct = value.endsWith('==');
      const optionText = (correct ? value.slice(0, -2) : value).trim();
      if (!optionText) throw Error('Câu ' + current.number + ' thiếu nội dung lựa chọn ' + label + '.');
      if (current.options.some(option => option.label === label)) {
        throw Error('Câu ' + current.number + ' có lựa chọn ' + label + ' bị lặp.');
      }
      current.options.push({ label, text: optionText, correct });
    });
  }
  addCurrent();
  if (!questions.length) throw Error('Dán ít nhất một câu.');
  return questions;
}
function pasteQuestions(target) {
  form('Dán câu hỏi từ Word', '<p class="help">Đánh số từng câu. Các lựa chọn A, B, C… có thể nằm cùng dòng hoặc xuống dòng. Thêm == ở cuối mỗi lựa chọn đúng.</p>' +
    '<label>Nội dung từ Word<textarea name="word" rows="9" maxlength="50000" required placeholder="1. She enjoys ___ books.&#10;A. read    B. reading==    C. to read    D. reads&#10;&#10;2. He left without ___ goodbye.&#10;A. say    B. said    C. to say    D. saying=="></textarea></label>',
    'Thêm câu hỏi', (values, error) => {
      try {
        const imported = parseWord(values.get('word'));
        if (target.children.length === 1 && target.firstElementChild.matches('.question-card') &&
          Array.from(target.querySelectorAll('textarea')).every(field => !field.value.trim()) &&
          !target.querySelector('[name=prompt]').value.trim()) target.replaceChildren();
        target.append(...imported.map(questionCard));
        dialog.close();
      } catch (problem) { error(problem.message); }
    });
}
function shuffledWords(words) {
  const indices = words.map((_, index) => index);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  if (indices.every((index, position) => words[index] === words[position])) {
    const other = indices.findIndex(index => words[index] !== words[indices[0]]);
    [indices[0], indices[other]] = [indices[other], indices[0]];
  }
  return indices;
}
function quizMarkup(test) {
  let index = 0;
  function renderItem(question) {
    if (question.kind === 'group') {
      return '<div class="quiz-group fields"><h4>' + esc(question.title || 'Cụm câu hỏi') + '</h4>' +
        '<p class="passage">' + esc(question.passage) + '</p>' +
        question.questions.map(renderItem).join('') + '</div>';
    }
    const id = 'answer-' + index++;
    const prompt = esc(question.prompt);
    if (question.kind === 'choice' || question.kind === 'multi' || question.kind === 'boolean') {
      const multi = question.kind === 'multi';
      return '<fieldset><legend>' + index + '. ' + prompt + '</legend>' +
        (multi ? '<p class="help">Chọn tất cả đáp án đúng.</p>' : '') +
        question.options.map((answer, i) => '<label><input type="' + (multi ? 'checkbox' : 'radio') +
        '" name="' + id + '" value="' + i + '"> ' + esc(answer) + '</label>').join('') + '</fieldset>';
    }
    if (question.kind === 'fill') {
      return '<label>' + index + '. ' + prompt + '<input name="' + id + '" maxlength="4000" autocomplete="off"></label>';
    }
    return '<fieldset><legend>' + index + '. ' + prompt + '</legend><p class="help">Chọn từ theo thứ tự rồi dùng “Đặt lại” nếu cần.</p>' +
      '<div data-order>' + shuffledWords(question.words).map(i => '<button type="button" data-word="' + i + '" aria-pressed="false">' +
      esc(question.words[i]) + '</button>').join('') + '<button type="button" data-reset-order>Đặt lại</button></div>' +
      '<output class="sequence" aria-live="polite"></output><input type="hidden" name="' + id + '"></fieldset>';
  }
  return test.sections.map((section, position) => '<section class="quiz-section editor-card"><h3>' +
    esc(section.title || 'Phần ' + (position + 1)) + '</h3>' +
    (section.passage ? '<p class="passage">' + esc(section.passage) + '</p>' : '') +
    section.questions.map(renderItem).join('') + '</section>').join('');
}
function wireOrder() {
  body.querySelectorAll('[data-order]').forEach(group => {
    const selected = [];
    const hidden = group.parentElement.querySelector('input');
    const output = group.parentElement.querySelector('output');
    group.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-reset-order')) {
        selected.length = 0;
        group.querySelectorAll('[data-word]').forEach(word => word.setAttribute('aria-pressed', 'false'));
      } else if (!selected.includes(button)) {
        selected.push(button);
        button.setAttribute('aria-pressed', 'true');
      }
      hidden.value = selected.map(word => word.dataset.word).join(',');
      output.textContent = selected.map(word => word.textContent).join(' ');
    };
  });
}
const normalizeAnswer = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
function assignmentSections(item) {
  return item.sections ?? [{ questions: item.questions.map(question => ({ ...question, kind: 'choice' })) }];
}
function correctAnswerText(question) {
  switch (question.kind) {
    case 'multi': return question.answers.map(index => question.options[index]).join(' · ');
    case 'fill': return question.accepted.join(' / ');
    case 'order': return question.words.join(' ');
    default: return question.options[question.answer];
  }
}
function showStudentReview(item, result, name) {
  const mode = currentFeedback(item);
  const questions = testQuestions(assignmentSections(item));
  const title = 'Kết quả · ' + item.title;
  const score = mode === 'completion' ? '' : '<p>Điểm lượt này <strong>' + scoreFor(item, result) + ' / ' +
    (result.maxScore ?? item.maxScore ?? 10) + '</strong></p>';
  const review = mode !== 'answers' && mode !== 'correctness' ? '' : questions.map((question, index) => {
    const marked = result.correctness?.[index];
    const state = marked == null ? '' : '<span class="badge ' + (marked ? 'open">Đúng' : 'closed">Sai') + '</span>';
    return '<article class="question-card fields"><div class="section-heading"><strong>Câu ' + (index + 1) + '</strong>' + state +
      '</div><p class="review-text">' + esc(question.prompt) + '</p>' +
      (mode !== 'answers' ? '' : '<p><strong>Đáp án đúng</strong> · ' + esc(correctAnswerText(question)) + '</p>' +
        (question.explanation ? '<p class="review-text"><strong>Giải thích</strong><br>' + esc(question.explanation) + '</p>' : '')) + '</article>';
  }).join('');
  show(title, '<div class="fields"><p>' + esc(name) + ' đã nộp bài.</p>' + score + review +
    '<div><button type="button" id="backToAttempts">Các lượt làm</button></div></div>');
  byId('backToAttempts').onclick = () => {
    freshData();
    const current = data.assignments.find(entry => entry.id === item.id);
    if (current) studentAttempts(current, name);
    else dialog.close();
  };
}
function questionIsCorrect(question, values, index) {
  const field = 'answer-' + index;
  if (question.kind === 'multi') {
    const selected = values.getAll(field).map(Number);
    return selected.length === question.answers.length && question.answers.every(answer => selected.includes(answer));
  }
  const submitted = values.get(field);
  if (!submitted) return false;
  if (question.kind === 'choice' || question.kind === 'boolean') return Number(submitted) === question.answer;
  if (question.kind === 'fill') return question.accepted.some(answer => normalizeAnswer(answer) === normalizeAnswer(submitted));
  return submitted.split(',').map(i => question.words[Number(i)]).join(' ') === question.words.join(' ');
}
function takePrepared(item, name) {
  const sections = assignmentSections(item);
  const questions = testQuestions(sections);
  let submitting = false;
  const finish = async (values, error) => {
    if (submitting) return;
    submitting = true;
    const takingForm = body.querySelector('form');
    function save() {
      if (!dialog.open || !takingForm.isConnected) return;
      freshData();
      const current = data.assignments.find(entry => entry.id === item.id);
      if (!current || !isOpen(current)) return error('Bài tập đã đóng.');
      if (current.attemptLimit && attemptsFor(current, name).length >= current.attemptLimit) {
        return error('Bạn đã dùng hết lượt làm.');
      }
      const correctness = questions.map((question, index) => questionIsCorrect(question, values, index));
      const correct = correctness.filter(Boolean).length;
      const maxScore = current.maxScore ?? 10;
      const score = roundScore(correct / questions.length * maxScore);
      const result = { name, correct, correctness, total: questions.length, score, maxScore, date: today() };
      const next = { ...current, results: [...current.results, result] };
      if (replaceAssignment(next, 'Đã nộp bài.')) showStudentReview(next, result, name);
      else error('Không thể lưu lượt nộp. Vui lòng thử lại.');
    }
    try {
      if (navigator.locks) await navigator.locks.request(key + '-submit', save);
      else save();
    } catch {
      if (dialog.open && takingForm.isConnected) error('Không thể lưu lượt nộp. Vui lòng thử lại.');
    } finally { submitting = false; }
  };
  form(item.title, (item.minutes ? '<p class="quiz-timer">Thời gian còn lại <strong id="quizClock"></strong></p>' : '') +
    quizMarkup({ sections }), 'Nộp bài', finish);
  wireOrder();
  if (item.minutes) {
    const deadline = Date.now() + item.minutes * 60000;
    const takingForm = body.querySelector('form');
    const clock = byId('quizClock');
    function tick() {
      if (!dialog.open || !takingForm.isConnected) return clearInterval(timer);
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      if (!seconds) {
        clearInterval(timer);
        takingForm.requestSubmit();
        takingForm.querySelectorAll('input,button[data-word],button[data-reset-order]').forEach(control => {
          control.inert = true;
        });
      }
    }
    const timer = setInterval(tick, 250);
    tick();
  }
}
testForm.onsubmit = event => {
  event.preventDefault();
  byId('editorError').textContent = '';
  try {
    const draft = readTest();
    if (!draft) return;
    const test = { ...draft, id: activeTestId ?? newId() };
    freshData();
    const saved = data.tests ?? [];
    const tests = saved.some(entry => entry.id === test.id) ? saved.map(entry => entry.id === test.id ? test : entry) : [test, ...saved];
    if (update({ ...data, tests }, 'Đã lưu đề vào danh sách.')) {
      activeTestId = test.id;
      renderLibrary();
      navigate('library');
    }
  } catch (problem) { byId('editorError').textContent = problem.message; }
};
byId('previewTest').onclick = () => {
  byId('editorError').textContent = '';
  try {
    const test = readTest();
    if (!test) return;
    show('Xem trước · ' + test.title, '<p class="help">Thang điểm ' + test.maxScore +
      (test.minutes ? ' · ' + test.minutes + ' phút' : ' · Không giới hạn thời gian') +
      '</p><div class="fields">' + quizMarkup(test) + '</div>');
    wireOrder();
  } catch (problem) { byId('editorError').textContent = problem.message; }
};
byId('freshTest').onclick = () => startTest();
byId('addSection').onclick = () => addSection();
sectionList.onclick = event => {
  const button = event.target.closest('[data-editor]');
  if (!button) return;
  const card = button.closest('.editor-card');
  const group = button.closest('.group-card');
  const container = group ? group.querySelector('[data-group-questions]') : card.querySelector('[data-questions]');
  switch (button.dataset.editor) {
    case 'add-group': container.append(groupCard()); break;
    case 'remove-group': group.remove(); break;
    case 'remove-section': card.remove(); labelSections(); break;
    case 'remove-question': button.closest('.question-card').remove(); break;
    case 'add-question': container.append(questionCard()); break;
    case 'paste': pasteQuestions(container); break;
  }
};
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  const test = (data.tests ?? []).find(entry => entry.id === button?.dataset.id);
  if (!test) return;
  if (button.dataset.action === 'load-test') {
    startTest(test);
    navigate('editor');
    testForm.elements.testTitle.focus();
  }
  if (button.dataset.action === 'assign-test') {
    navigate('assignments');
    assignmentSelect.value = test.id;
    edit(undefined, test);
  }
});
byId('assignmentPicker').onsubmit = event => {
  event.preventDefault();
  freshData();
  const test = (data.tests ?? []).find(entry => entry.id === assignmentSelect.value);
  if (test) edit(undefined, test);
  else renderLibrary();
};
window.addEventListener('storage', event => {
  if (event.key !== key) return;
  freshData();
  render();
  renderLibrary();
});
startTest();
renderLibrary();
