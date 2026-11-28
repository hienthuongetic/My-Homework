'use strict';

const vocab = id => document.getElementById(id);
const assignmentId = location.pathname.split('/')[2];
const knownKey = 'vocab-known-' + assignmentId;
const speech = window.speechSynthesis;
const status = vocab('vocabStatus');
let cards = [];
let sequence = [];
let known = new Set();
let mode = 'flip';
let position = 0;
let back = false;
let shuffled = false;

const cardKey = card => JSON.stringify([card.word, card.meaning]);
const searchKey = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const hasLearned = card => known.has(cardKey(card));

function showCard() {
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
    const picture = vocab('vocabPicture');
    if (card.image && picture.getAttribute('src') !== card.image) {
      picture.hidden = false;
      picture.src = card.image;
    } else if (!card.image) {
      picture.hidden = true;
      picture.removeAttribute('src');
    }
    const word = vocab('vocabWord');
    const ipa = vocab('vocabIpa');
    const meaning = vocab('vocabMeaning');
    word.textContent = card.word;
    word.hidden = mode !== 'learn' && back;
    ipa.textContent = card.ipa;
    ipa.hidden = !card.ipa || word.hidden;
    meaning.textContent = card.meaning;
    meaning.hidden = mode !== 'learn' && !back;
    vocab('vocabTurn').hidden = mode === 'learn';
    vocab('vocabTurn').textContent = back ? 'Xem từ tiếng Anh' : 'Lật thẻ';
    vocab('vocabPrevious').disabled = position === 0;
    vocab('vocabNext').disabled = position + 1 === sequence.length;
    const mark = vocab('vocabMark');
    mark.setAttribute('aria-pressed', hasLearned(card));
    mark.textContent = hasLearned(card) ? 'Bỏ đánh dấu đã thuộc' : 'Đánh dấu đã thuộc';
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
      const state = document.createElement('span');
      state.textContent = 'Đã thuộc';
      button.append(state);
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

function move(offset) {
  position += offset;
  back = false;
  showCard();
}

vocab('vocabPicture').onerror = event => { event.currentTarget.hidden = true; };
vocab('vocabTurn').onclick = () => { back = !back; showCard(); };
vocab('vocabPrevious').onclick = () => move(-1);
vocab('vocabNext').onclick = () => move(1);
vocab('vocabSearch').oninput = renderWords;
vocab('vocabShuffle').onclick = () => { shuffled = !shuffled; buildSequence(); };
vocab('vocabWords').onclick = event => {
  const button = event.target.closest('[data-word-index]');
  if (!button) return;
  const index = Number(button.dataset.wordIndex);
  const selected = sequence.indexOf(index);
  if (selected === -1) changeMode('flip', index);
  else {
    position = selected;
    back = false;
    showCard();
  }
  vocab('vocabWords').querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
};
document.querySelector('.vocab-modes').onclick = event => {
  const next = event.target.closest('[data-mode]');
  if (next) changeMode(next.dataset.mode, sequence[position]);
};
vocab('vocabMark').onclick = () => {
  const current = sequence[position];
  const key = cardKey(cards[current]);
  if (known.has(key)) known.delete(key);
  else known.add(key);
  try { localStorage.setItem(knownKey, JSON.stringify([...known])); } catch { /* Keep progress for this session. */ }
  if (mode === 'review') {
    sequence.splice(position, 1);
    position = Math.max(0, Math.min(position, sequence.length - 1));
    back = false;
  }
  showCard();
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

async function loadVocabulary() {
  if (!assignmentId) {
    status.textContent = 'Mở liên kết học từ vựng do giáo viên cung cấp.';
    return;
  }
  try {
    const response = await fetch('/api/vocab/study/' + encodeURIComponent(assignmentId));
    const deck = await response.json();
    if (!response.ok) {
      const opens = deck.opens ? ' Giờ mở bài theo giờ Việt Nam: ' +
        new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(deck.opens) + '.' : '';
      status.textContent = (deck.error || 'Không tải được bộ từ.') + opens;
      return;
    }
    cards = deck.cards;
    try {
      const saved = JSON.parse(localStorage.getItem(knownKey));
      if (Array.isArray(saved)) known = new Set(saved);
    } catch { /* A new study session can start without stored progress. */ }
    vocab('vocabTitle').textContent = deck.title;
    document.title = 'Từ vựng · ' + deck.title;
    const description = vocab('vocabDescription');
    description.textContent = deck.description;
    description.hidden = !deck.description;
    status.hidden = true;
    vocab('vocabStudy').hidden = false;
    buildSequence();
  } catch {
    status.textContent = 'Không tải được bộ từ. Hãy kiểm tra kết nối rồi tải lại trang.';
  }
}
loadVocabulary();
