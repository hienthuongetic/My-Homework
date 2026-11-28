'use strict';

const vocabDeckForm = byId('vocabDeckForm');
const vocabAssignForm = byId('vocabAssignForm');
const vocabRows = byId('vocabCards');
const vocabDraftKey = 'so-bai-tap-vocab-draft';
const vocabMaxCards = 200;
const vocabDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const vocabStatusLabels = { open: 'Đang mở', scheduled: 'Chưa mở', closed: 'Đã đóng', expired: 'Hết hạn' };
let vocabDeckId;
let vocabEditing = false;
let vocabAssignmentId;
let vocabDecks = [];
let vocabAssignments = [];

function renderVocabLibrary() {
  const query = normalize(byId('vocabDeckSearch').value.trim());
  const matches = vocabDecks.filter(deck => normalize(deck.title).includes(query));
  byId('vocabDeckList').innerHTML = matches.map(deck =>
    '<article><div><strong>' + esc(deck.title) + '</strong><small>' + deck.size + ' thẻ · ' +
    esc(vocabDate.format(deck.updated)) + '</small></div><div class="actions vocab-row-actions">' +
    '<button type="button" data-vocab-action="edit" data-vocab-id="' + esc(deck.id) + '">Chỉnh sửa</button>' +
    '<button type="button" data-vocab-action="assign" data-vocab-id="' + esc(deck.id) + '">Giao bài</button></div></article>'
  ).join('') || '<p class="empty">' + (query ? 'Không tìm thấy bộ từ phù hợp.' : 'Chưa có bộ từ nào.') + '</p>';
}

function renderVocabAssignments() {
  const query = normalize(byId('vocabAssignmentSearch').value.trim());
  const filter = byId('vocabAssignmentFilter');
  const selected = filter.value;
  filter.innerHTML = option('', 'Tất cả lớp', selected) +
    [...new Set(vocabAssignments.map(item => item.audience))].map(audience => option(audience, audience, selected)).join('');
  const rows = vocabAssignments.filter(item => (!filter.value || item.audience === filter.value) &&
    normalize(item.title).includes(query));
  byId('vocabAssignmentList').innerHTML = rows.map(item => {
    const available = item.status === 'open';
    const times = [item.opens && 'Mở ' + vocabDate.format(item.opens), item.deadline && 'Đóng ' + vocabDate.format(item.deadline)]
      .filter(Boolean).join(' · ');
    return '<article><div><strong>' + esc(item.title) + '</strong> <span class="badge ' + (available ? 'open' : 'closed') + '">' +
      esc(vocabStatusLabels[item.status]) + '</span><small>' + esc(item.audience) + ' · ' + item.size + ' thẻ' +
      (times ? ' · ' + esc(times) : '') + '</small></div><div class="actions vocab-row-actions">' +
      '<button type="button" data-vocab-action="progress" data-vocab-id="' + esc(item.id) + '">Tiến độ</button>' +
      '<button type="button" data-vocab-action="link" data-vocab-id="' + esc(item.id) + '">Link học</button>' +
      '<button type="button" data-vocab-action="toggle" data-vocab-id="' + esc(item.id) + '"' +
      (item.status === 'expired' || item.closed && item.deadline && item.deadline <= Date.now() ? ' disabled' : '') + '>' +
      (item.closed ? 'Mở lại' : 'Đóng bài') + '</button></div></article>';
  }).join('') || '<p class="empty">' + (query || filter.value ? 'Không tìm thấy bài phù hợp.' : 'Chưa giao bài từ vựng nào.') + '</p>';
}

async function loadVocabDecks() {
  const note = byId('vocabLibraryStatus');
  note.textContent = 'Đang tải bộ từ…';
  try {
    ({ decks: vocabDecks } = await examRequest('/api/vocab/decks'));
    renderVocabLibrary();
    const pick = vocabAssignForm.elements.deck;
    pick.innerHTML = option('', 'Chọn bộ từ', pick.value) +
      vocabDecks.map(deck => option(deck.id, deck.title + ' · ' + deck.size + ' thẻ', pick.value)).join('');
    note.textContent = '';
  } catch (error) {
    note.textContent = error.message;
    throw error;
  }
}

async function loadVocabAssignments() {
  const note = byId('vocabAssignStatus');
  note.textContent = 'Đang tải bài đã giao…';
  try {
    ({ assignments: vocabAssignments } = await examRequest('/api/vocab/assignments'));
    renderVocabAssignments();
    note.textContent = '';
  } catch (error) { note.textContent = error.message; }
}

function openVocabView(next) {
  if (next === 'vocab-library') loadVocabDecks().catch(() => {});
  if (next === 'vocab-editor' && !vocabDeckId) {
    const draft = restoredVocabDraft();
    if (draft) editVocabDeck(draft.id, draft, draft.editing);
    else editVocabDeck();
  }
  if (next === 'vocab-assign') {
    byId('vocabAssignError').textContent = '';
    const audience = vocabAssignForm.elements.audience;
    const selected = audience.value || 'all';
    audience.innerHTML = option('all', 'Mọi học sinh', selected) + classOptions(selected);
    return Promise.all([
      loadVocabDecks().catch(error => { byId('vocabAssignError').textContent = error.message; }),
      loadVocabAssignments()
    ]);
  }
}

function editVocabDeck(id = crypto.randomUUID(), deck = {}, editing = false) {
  vocabDeckId = id;
  vocabEditing = editing;
  const title = byId('vocabEditorTitle');
  title.textContent = editing ? 'Chỉnh sửa bộ từ' : 'Thêm từ vựng';
  if (view === 'vocab-editor') byId('crumb').textContent = title.textContent;
  vocabDeckForm.reset();
  vocabDeckForm.elements.title.value = deck.title ?? '';
  vocabDeckForm.elements.description.value = deck.description ?? '';
  byId('vocabPasteText').value = deck.paste ?? '';
  byId('vocabPasteError').textContent = '';
  byId('vocabEditError').textContent = '';
  byId('vocabLogin').hidden = true;
  vocabRows.replaceChildren();
  (deck.cards ?? [{}]).forEach(appendVocabCard);
  updateVocabCount();
}

function readVocabCard(row) {
  return {
    word: row.querySelector('[name=word]').value,
    meaning: row.querySelector('[name=meaning]').value,
    ipa: row.querySelector('[name=ipa]').value,
    image: row.querySelector('[name=imageUrl]').value.trim() || row.vocabImage
  };
}

function restoredVocabDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(vocabDraftKey));
    if (draft?.id && Array.isArray(draft.cards) && draft.cards.length) return draft;
  } catch { /* The editor remains usable if session storage is unavailable. */ }
}

function persistVocabDraft() {
  if (!vocabDeckId) return;
  const { title, description } = vocabDeckForm.elements;
  try {
    sessionStorage.setItem(vocabDraftKey, JSON.stringify({
      id: vocabDeckId, editing: vocabEditing, title: title.value, description: description.value,
      paste: byId('vocabPasteText').value, cards: [...vocabRows.children].map(readVocabCard)
    }));
  } catch { /* The current tab still holds the draft in the editor. */ }
}

function updateVocabCount() {
  const count = vocabRows.children.length;
  byId('vocabCardCount').textContent = count + ' / ' + vocabMaxCards;
  byId('vocabAddCard').disabled = count >= vocabMaxCards;
}

function appendVocabCard(card = {}) {
  const row = document.createElement('fieldset');
  row.className = 'panel editor-card fields vocab-card-editor';
  row.innerHTML = '<div class="vocab-card-fields">' +
    '<label>Tiếng Anh<input name="word" maxlength="240" required lang="en"></label>' +
    '<label>Tiếng Việt<input name="meaning" maxlength="400" required></label>' +
    '<label>Phiên âm (IPA)<input name="ipa" maxlength="180" placeholder="/ˈæpəl/"></label></div>' +
    '<div class="vocab-card-fields"><label>Link ảnh HTTPS<input name="imageUrl" type="url" maxlength="2000" placeholder="https://…"></label>' +
    '<label>Tải ảnh lên<input type="file" name="imageFile" accept="image/jpeg,image/png,image/webp"></label>' +
    '<div class="actions"><button type="button" data-image-clear>Xóa ảnh</button><button type="button" class="danger" data-card-remove>Xóa thẻ</button></div></div>' +
    '<img class="vocab-preview" alt="Hình minh họa" referrerpolicy="no-referrer" hidden><p class="help" role="status"></p>';
  row.querySelector('[name=word]').value = card.word ?? '';
  row.querySelector('[name=meaning]').value = card.meaning ?? '';
  row.querySelector('[name=ipa]').value = card.ipa ?? '';
  const url = row.querySelector('[name=imageUrl]');
  const file = row.querySelector('[name=imageFile]');
  const picture = row.querySelector('img');
  const note = row.querySelector('[role=status]');
  row.vocabImage = card.image?.startsWith('data:') ? card.image : '';
  url.value = row.vocabImage ? '' : card.image ?? '';

  function previewImage() {
    const image = url.value.trim() || row.vocabImage;
    if (!image) {
      picture.hidden = true;
      picture.removeAttribute('src');
      return;
    }
    picture.hidden = false;
    picture.src = image;
  }

  picture.onerror = () => {
    picture.hidden = true;
    note.textContent = 'Chưa tải được hình minh họa từ địa chỉ này.';
  };
  url.onchange = () => {
    if (url.value.trim()) row.vocabImage = '';
    note.textContent = '';
    if (!url.value.trim() || isHttpsImage(url.value.trim())) previewImage();
    persistVocabDraft();
  };
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    url.disabled = file.disabled = true;
    note.textContent = 'Đang chuẩn bị ảnh…';
    try {
      row.vocabImage = await prepareVocabImage(selected);
      url.value = '';
      note.textContent = 'Đã chọn ảnh.';
      previewImage();
      persistVocabDraft();
    } catch (error) { note.textContent = error.message; }
    finally {
      file.value = '';
      url.disabled = file.disabled = false;
    }
  };
  row.querySelector('[data-image-clear]').onclick = () => {
    if (file.disabled) return;
    row.vocabImage = url.value = note.textContent = '';
    previewImage();
    persistVocabDraft();
  };
  row.querySelector('[data-card-remove]').onclick = () => {
    row.remove();
    if (!vocabRows.children.length) appendVocabCard();
    updateVocabCount();
    persistVocabDraft();
  };
  vocabRows.append(row);
  previewImage();
  return row;
}

function isHttpsImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

async function prepareVocabImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12000000) {
    throw Error('Chọn ảnh JPG, PNG hoặc WebP dưới 12 MB.');
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw Error('Không mở được tệp ảnh này.'); }
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [.8, .6, .4]) {
      const result = canvas.toDataURL('image/webp', quality);
      if (result.startsWith('data:image/webp;base64,') && result.length <= 36000) return result;
    }
  } finally { bitmap.close(); }
  throw Error('Ảnh chưa nén được. Hãy chọn ảnh nhỏ hơn hoặc dùng link HTTPS.');
}

function importVocabCards() {
  const input = byId('vocabPasteText');
  const error = byId('vocabPasteError');
  error.textContent = '';
  try {
    const lines = input.value.split(/\r?\n/).filter(line => line.trim());
    if (!lines.length) throw Error('Hãy dán danh sách từ trước.');
    const cards = lines.map((line, index) => {
      const values = line.split('\t').map(value => value.trim());
      const [word, meaning, ipa = '', image = ''] = values;
      if (!word || !meaning || values.length > 4 || word.length > 240 || meaning.length > 400 ||
          ipa.length > 180 || image.length > 2000 || image && !isHttpsImage(image)) {
        throw Error('Kiểm tra dòng ' + (index + 1) + '. Mỗi dòng cần từ tiếng Anh và nghĩa tiếng Việt.');
      }
      return { word, meaning, ipa, image };
    });
    const onlyRow = vocabRows.children.length === 1 ? vocabRows.firstElementChild : null;
    const blankRow = onlyRow && !onlyRow.vocabImage && [...onlyRow.querySelectorAll('input')].every(field => !field.value);
    if (vocabRows.children.length + cards.length - Number(Boolean(blankRow)) > vocabMaxCards) {
      throw Error('Mỗi bộ từ có tối đa 200 thẻ.');
    }
    if (blankRow) onlyRow.remove();
    cards.forEach(appendVocabCard);
    input.value = '';
    updateVocabCount();
    input.closest('details').open = false;
    persistVocabDraft();
  } catch (problem) { error.textContent = problem.message; }
}

vocabDeckForm.onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const error = byId('vocabEditError');
  const login = byId('vocabLogin');
  const save = form.querySelector('.primary');
  const id = vocabDeckId;
  error.textContent = '';
  login.hidden = true;
  persistVocabDraft();
  save.disabled = true;
  form.inert = true;
  try {
    const { title, description } = form.elements;
    if (!title.value.trim()) throw Error('Hãy nhập tiêu đề bộ từ.');
    const cards = [...vocabRows.children].map((row, index) => {
      const { word, meaning, ipa, image } = readVocabCard(row);
      const url = row.querySelector('[name=imageUrl]').value.trim();
      if (row.querySelector('[name=imageFile]').disabled) throw Error('Hãy đợi ảnh của thẻ ' + (index + 1) + ' tải xong.');
      if (!word.trim() || !meaning.trim()) throw Error('Nhập từ và nghĩa cho thẻ ' + (index + 1) + '.');
      if (url && !isHttpsImage(url)) throw Error('Ảnh ở thẻ ' + (index + 1) + ' cần địa chỉ HTTPS hợp lệ.');
      return { word: word.trim(), meaning: meaning.trim(), ipa: ipa.trim(), image };
    });
    const deck = { title: title.value.trim(), description: description.value.trim(), cards };
    if (new TextEncoder().encode(JSON.stringify(deck)).length > 1500000) {
      throw Error('Bộ từ vượt quá 1,5 MB. Hãy dùng link HTTPS cho một số ảnh hoặc chia bộ từ.');
    }
    await examRequest('/api/vocab/decks/' + id, deck);
    if (vocabDeckId === id) {
      try { sessionStorage.removeItem(vocabDraftKey); } catch { /* Clear the in-memory draft below. */ }
      vocabDeckId = undefined;
      if (view === 'vocab-editor') navigate('vocab-library');
    }
    notify('Đã lưu bộ từ.');
  } catch (problem) {
    if (vocabDeckId === id) {
      error.textContent = problem.status === 401
        ? 'Phiên giáo viên đã hết hiệu lực. Đăng nhập trong tab mới rồi quay lại bấm “Lưu bộ từ”.'
        : problem.message;
      login.hidden = problem.status !== 401;
    }
  } finally {
    form.inert = false;
    save.disabled = false;
  }
};
vocabDeckForm.oninput = persistVocabDraft;

function showVocabLink(id) {
  const url = new URL('/vocab/' + id, examOrigin).href;
  show('Link học từ vựng', '<div class="fields"><label>Liên kết học sinh<input id="vocabShareUrl" readonly value="' + esc(url) +
    '"></label><div class="actions"><button type="button" id="copyVocabLink" class="primary">Sao chép link</button>' +
    '<a href="' + esc(url) + '" target="_blank" rel="noopener">Mở trang học</a></div><p id="vocabCopyStatus" role="status"></p></div>');
  byId('copyVocabLink').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      if (byId('vocabCopyStatus')) byId('vocabCopyStatus').textContent = 'Đã sao chép liên kết.';
    } catch { byId('vocabShareUrl')?.select(); }
  };
}

function showVocabProgress(assignment) {
  show('Tiến độ từ vựng · ' + assignment.title,
    '<div class="fields"><div class="section-heading"><p class="help">Số từ học sinh đánh dấu đã thuộc.</p>' +
    '<button type="button" id="refreshVocabProgress">Cập nhật</button></div>' +
    '<p id="vocabProgressStatus" role="status"></p><div id="vocabProgressRows" class="table-wrap"></div></div>');
  const refresh = byId('refreshVocabProgress');
  const note = byId('vocabProgressStatus');
  const rows = byId('vocabProgressRows');
  refresh.onclick = async () => {
    refresh.disabled = true;
    note.textContent = 'Đang tải tiến độ…';
    try {
      const result = await examRequest('/api/vocab/assignments/' + assignment.id + '/progress');
      if (!dialog.open || !refresh.isConnected) return;
      note.textContent = result.learners.length ? result.learners.length + ' lượt đăng ký học' : 'Chưa có học sinh bắt đầu học.';
      rows.innerHTML = result.learners.length
        ? '<table><thead><tr><th>Học sinh</th><th>Đã thuộc</th><th>Cập nhật</th></tr></thead><tbody>' +
          result.learners.map(item => '<tr><td>' + esc(item.student) + '</td><td><strong>' + item.learned +
            ' / ' + result.total + '</strong></td><td>' + esc(vocabDate.format(item.updated)) + '</td></tr>').join('') +
          '</tbody></table>' : '';
    } catch (problem) {
      if (refresh.isConnected) note.textContent = problem.message;
    } finally { refresh.disabled = false; }
  };
  refresh.click();
}

vocabAssignForm.onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = form.elements;
  const error = byId('vocabAssignError');
  const submit = form.querySelector('.primary');
  error.textContent = '';
  submit.disabled = true;
  try {
    const time = field => field.value ? Date.parse(field.value + ':00+07:00') : null;
    const opens = time(fields.opens);
    const deadline = time(fields.deadline);
    if (deadline !== null && (deadline <= Date.now() || opens !== null && deadline <= opens)) {
      throw Error('Giờ đóng bài phải ở tương lai và sau giờ mở.');
    }
    vocabAssignmentId ??= crypto.randomUUID();
    const audience = fields.audience.selectedOptions[0].textContent;
    const { id } = await examRequest('/api/vocab/assignments/' + vocabAssignmentId, { deckId: fields.deck.value, audience, opens, deadline });
    vocabAssignmentId = undefined;
    form.reset();
    if (view === 'vocab-assign') showVocabLink(id);
    loadVocabAssignments();
  } catch (problem) { error.textContent = problem.message; }
  finally { submit.disabled = false; }
};
vocabAssignForm.oninput = () => { vocabAssignmentId = undefined; };

byId('vocabDeckSearch').oninput = renderVocabLibrary;
byId('vocabAssignmentSearch').oninput = renderVocabAssignments;
byId('vocabAssignmentFilter').onchange = renderVocabAssignments;
byId('vocabPasteAdd').onclick = importVocabCards;
byId('vocabAddCard').onclick = () => {
  if (vocabRows.children.length >= vocabMaxCards) return;
  appendVocabCard().querySelector('[name=word]').focus();
  updateVocabCount();
  persistVocabDraft();
};

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-vocab-action]');
  if (!button) return;
  const { vocabAction: operation, vocabId: id } = button.dataset;
  if (operation === 'new') {
    editVocabDeck();
    persistVocabDraft();
    navigate('vocab-editor');
    return;
  }
  if (operation === 'link') {
    showVocabLink(id);
    return;
  }
  if (operation === 'progress') {
    showVocabProgress(vocabAssignments.find(item => item.id === id));
    return;
  }
  button.disabled = true;
  try {
    if (operation === 'edit') {
      const deck = await examRequest('/api/vocab/decks/' + id);
      if (view !== 'vocab-library') return;
      editVocabDeck(id, deck, true);
      persistVocabDraft();
      navigate('vocab-editor');
    } else if (operation === 'assign') {
      navigate('vocab-assign');
      vocabAssignForm.elements.deck.value = id;
      if (!vocabAssignForm.elements.deck.value) {
        await loadVocabDecks();
        vocabAssignForm.elements.deck.value = id;
      }
    } else if (operation === 'toggle') {
      const assignment = vocabAssignments.find(item => item.id === id);
      await examRequest('/api/vocab/assignments/' + id + '/status', { closed: !assignment.closed });
      await loadVocabAssignments();
    }
  } catch (problem) { notify(problem.message); }
  finally { button.disabled = false; }
});
