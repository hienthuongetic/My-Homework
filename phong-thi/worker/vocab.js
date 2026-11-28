'use strict';

const vocab = id => document.getElementById(id);
const assignmentId = location.pathname.split('/')[2];
const profileKey = 'vocab-profile-' + assignmentId;
const startVocab = vocab('vocabStart');
const vocabCard = vocab('vocabCard');
const pictures = vocabCard.querySelectorAll('img');
const speech = window.speechSynthesis;
const status = vocab('vocabStatus');
let profile = { student: '', learners: [] };
let learner;
let savingProgress = false;
let cards = [];
let sequence = [];
let known = new Set();
let mode = 'flip';
let position = 0;
let back = false;
let shuffled = false;

const searchKey = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const hasLearned = card => known.has(card.key);

function showCard(animateFlip = false) {
  const current = sequence[position];
  const card = cards[current];
  const learned = cards.filter(hasLearned).length;
  vocab('vocabProgress').max = cards.length;
  vocab('vocabProgress').value = learned;
  vocab('vocabKnownCount').textContent = 'Đã thuộc ' + learned + ' / ' + cards.length + ' từ';
  vocab('vocabPosition').textContent = card ? 'Thẻ ' + (position + 1) + ' / ' + sequence.length : '';
  vocab('vocabComplete').hidden = Boolean(card);
  vocab('vocabCurrent').hidden = !card;
  vocab('vocabShuffle').disabled = sequence.length < 2;
  vocab('vocabShuffle').setAttribute('aria-pressed', shuffled);
  vocab('vocabAudioStatus').textContent = '';
  if (card) {
    pictures.forEach(picture => {
      if (card.image && picture.getAttribute('src') !== card.image) {
        picture.hidden = false;
        picture.src = card.image;
      } else if (!card.image) {
        picture.hidden = true;
        picture.removeAttribute('src');
      }
    });
    if (vocabCard.classList.contains('is-flipped') !== back) {
      vocabCard.classList.toggle('can-animate', animateFlip);
      vocabCard.classList.toggle('is-flipped', back);
    }
    const learnedCard = hasLearned(card);
    vocabCard.classList.toggle('is-learned', learnedCard);
    vocab('vocabFront').setAttribute('aria-hidden', back);
    vocab('vocabBack').setAttribute('aria-hidden', !back);
    vocab('vocabWord').textContent = card.word;
    const ipa = vocab('vocabIpa');
    const meaning = vocab('vocabMeaning');
    ipa.textContent = card.ipa;
    ipa.hidden = !card.ipa;
    meaning.textContent = mode === 'learn' ? card.meaning : '';
    meaning.hidden = mode !== 'learn';
    vocab('vocabBackMeaning').textContent = mode === 'learn' ? '' : card.meaning;
    vocab('vocabTurn').hidden = mode === 'learn';
    vocab('vocabTurn').textContent = back ? 'Xem từ tiếng Anh' : 'Lật thẻ';
    vocab('vocabPrevious').disabled = position === 0;
    vocab('vocabNext').disabled = position + 1 === sequence.length && !(mode === 'review' && learnedCard);
    const mark = vocab('vocabMark');
    mark.disabled = savingProgress;
    mark.setAttribute('aria-pressed', learnedCard);
    mark.textContent = learnedCard ? 'Bỏ đánh dấu' : 'Đánh dấu đã thuộc';
  }
  renderWords();
}

function renderWords() {
  const query = searchKey(vocab('vocabSearch').value.trim());
  const words = vocab('vocabWords');
  const shown = cards.map((card, index) => ({ card, index })).filter(({ card }) =>
    searchKey(card.word + ' ' + card.meaning).includes(query));
  const selected = sequence[position];
  words.replaceChildren(...shown.map(({ card, index }) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.wordIndex = index;
    button.className = 'vocab-secondary';
    button.textContent = card.word;
    if (index === selected) button.setAttribute('aria-current', 'true');
    if (hasLearned(card)) {
      const check = document.createElement('span');
      check.className = 'vocab-word-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      button.setAttribute('aria-label', card.word + ', đã thuộc');
      button.append(check);
    }
    li.append(button);
    return li;
  }));
  vocab('vocabNoWords').hidden = shown.length !== 0;
}

function buildSequence(preferred) {
  sequence = cards.flatMap((card, index) => mode === 'review' && hasLearned(card) ? [] : [index]);
  if (shuffled) {
    for (let index = sequence.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [sequence[index], sequence[swap]] = [sequence[swap], sequence[index]];
    }
  }
  position = Math.max(0, sequence.indexOf(preferred));
  back = false;
  showCard();
}

function changeMode(next, preferred) {
  mode = next;
  document.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === mode));
  buildSequence(preferred);
}

function selectCard(index) {
  const current = sequence[position];
  if (mode === 'review' && index !== current && known.has(cards[current]?.key)) {
    sequence.splice(position, 1);
  }
  position = index === undefined ? Math.max(0, sequence.length - 1) : sequence.indexOf(index);
  back = false;
  showCard();
}

pictures.forEach(picture => { picture.onerror = () => { picture.hidden = true; }; });
vocab('vocabTurn').onclick = () => { back = !back; showCard(true); };
vocab('vocabPrevious').onclick = () => selectCard(sequence[position - 1]);
vocab('vocabNext').onclick = () => selectCard(sequence[position + 1]);
vocab('vocabSearch').oninput = renderWords;
vocab('vocabShuffle').onclick = () => { shuffled = !shuffled; buildSequence(); };
vocab('vocabWords').onclick = event => {
  const button = event.target.closest('[data-word-index]');
  if (!button) return;
  const index = Number(button.dataset.wordIndex);
  const selected = sequence.indexOf(index);
  if (selected === -1) changeMode('flip', index);
  else selectCard(index);
  vocabCard.focus({ preventScroll: true });
  vocabCard.scrollIntoView({ block: 'nearest' });
};
document.querySelector('.vocab-modes').onclick = event => {
  const next = event.target.closest('[data-mode]');
  if (next) changeMode(next.dataset.mode, sequence[position]);
};
vocab('vocabMark').onclick = async () => {
  if (!learner || savingProgress) return;
  const cardIndex = sequence[position];
  const key = cards[cardIndex].key;
  const learned = !known.has(key);
  const note = vocab('vocabSaveStatus');
  savingProgress = true;
  vocab('vocabChangeStudent').disabled = true;
  vocab('vocabMark').disabled = true;
  note.textContent = 'Đang lưu tiến độ…';
  note.classList.remove('vocab-error');
  try {
    await vocabularyRequest('/progress', { token: learner.token, key, learned });
    if (learned) known.add(key);
    else known.delete(key);
    const index = sequence.indexOf(cardIndex);
    if (mode === 'review' && learned && index >= 0 && index !== position) {
      sequence.splice(index, 1);
      if (index < position) position--;
    }
    note.textContent = '';
  } catch (error) {
    note.classList.add('vocab-error');
    note.textContent = error.message;
  } finally {
    savingProgress = false;
    vocab('vocabChangeStudent').disabled = false;
    showCard();
  }
};
vocab('vocabSpeak').onclick = () => {
  const note = vocab('vocabAudioStatus');
  if (!speech || !window.SpeechSynthesisUtterance) {
    note.textContent = 'Trình duyệt này chưa hỗ trợ đọc từ.';
    return;
  }
  speech.cancel();
  note.textContent = '';
  const word = new SpeechSynthesisUtterance(cards[sequence[position]].word);
  word.lang = 'en-US';
  word.onerror = event => {
    if (!['interrupted', 'canceled'].includes(event.error)) note.textContent = 'Thiết bị chưa phát được giọng đọc tiếng Anh.';
  };
  speech.speak(word);
};

async function vocabularyRequest(action = '', payload) {
  let response;
  try {
    response = await fetch('/api/vocab/study/' + encodeURIComponent(assignmentId) + action, payload && {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
  } catch { throw Error('Không kết nối được với Phòng thi. Hãy thử lại.'); }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw Error('Phòng thi chưa trả về kết quả hợp lệ. Hãy thử lại.');
  }
  const content = await response.json();
  if (!response.ok) {
    const opens = content.opens ? ' Giờ mở bài theo giờ Việt Nam: ' +
      new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(content.opens) + '.' : '';
    throw Error((content.error || 'Không tải được bộ từ.') + opens);
  }
  return content;
}

function showVocabStart() {
  startVocab.elements.student.value = profile.student;
  startVocab.querySelector('button').textContent = profile.student ? 'Tiếp tục học' : 'Bắt đầu học';
  startVocab.hidden = false;
  vocab('vocabStudy').hidden = true;
}

startVocab.onsubmit = async event => {
  event.preventDefault();
  const name = startVocab.elements.student.value.trim().normalize('NFC').replace(/\s+/gu, ' ');
  const note = vocab('vocabStartError');
  note.textContent = '';
  if (!name) {
    note.textContent = 'Hãy nhập họ và tên để bắt đầu học.';
    return;
  }
  const studentKey = name.toLocaleLowerCase('vi');
  let identity = profile.learners.find(item => item.student.toLocaleLowerCase('vi') === studentKey);
  if (!identity) {
    identity = { student: name, token: crypto.randomUUID() };
    profile.learners.push(identity);
  }
  profile.student = identity.student;
  try { localStorage.setItem(profileKey, JSON.stringify(profile)); } catch { /* Retain the current profile in this tab. */ }
  startVocab.inert = true;
  try {
    const lesson = await vocabularyRequest('/start', identity);
    learner = identity;
    cards = lesson.cards;
    known = new Set(lesson.known);
    vocab('vocabStudent').textContent = identity.student;
    vocab('vocabSaveStatus').textContent = '';
    startVocab.hidden = true;
    vocab('vocabStudy').hidden = false;
    shuffled = false;
    vocab('vocabSearch').value = '';
    changeMode('flip');
    vocab('vocabTurn').focus();
  } catch (error) {
    note.textContent = error.message;
  } finally { startVocab.inert = false; }
};

vocab('vocabChangeStudent').onclick = () => {
  learner = undefined;
  showVocabStart();
  startVocab.elements.student.select();
};

async function loadVocabulary() {
  if (!assignmentId) {
    status.textContent = 'Mở liên kết học từ vựng do giáo viên cung cấp.';
    return;
  }
  try {
    const deck = await vocabularyRequest();
    try {
      const saved = JSON.parse(localStorage.getItem(profileKey));
      if (typeof saved?.student === 'string' && Array.isArray(saved.learners)) {
        profile = {
          student: saved.student,
          learners: saved.learners.filter(item => typeof item?.student === 'string' && typeof item?.token === 'string')
        };
      }
    } catch { /* A new study session can start without stored progress. */ }
    vocab('vocabTitle').textContent = deck.title;
    document.title = 'Từ vựng · ' + deck.title;
    const description = vocab('vocabDescription');
    description.textContent = deck.description;
    description.hidden = !deck.description;
    status.hidden = true;
    vocab('vocabStartNote').textContent = 'Bộ từ có ' + deck.total + ' thẻ. Tiến độ đánh dấu “Đã thuộc” sẽ được gửi cho giáo viên.';
    showVocabStart();
  } catch (error) {
    status.textContent = error.message;
  }
}
loadVocabulary();
