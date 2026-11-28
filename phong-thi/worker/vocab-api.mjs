const vocabId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const vocabBodyLimit = 1500000;

function vocabText(value, limit) {
  return typeof value === 'string' && value.length <= limit ? value.trim() : null;
}

function validVocabImage(image) {
  if (image === '') return true;
  if (typeof image !== 'string') return false;
  if (/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(image)) return image.length <= 36000;
  if (image.length > 2000) return false;
  try {
    const url = new URL(image);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function cleanVocabDeck(payload) {
  if (!payload || !Array.isArray(payload.cards) || payload.cards.length < 1 || payload.cards.length > 200) return;
  const title = vocabText(payload.title, 160);
  const description = vocabText(payload.description, 2000);
  if (!title || description === null) return;
  const cards = [];
  for (const item of payload.cards) {
    const word = vocabText(item?.word, 240);
    const meaning = vocabText(item?.meaning, 400);
    const ipa = vocabText(item?.ipa, 180);
    const image = item?.image ?? '';
    if (!word || !meaning || ipa === null || !validVocabImage(image)) return;
    cards.push({ word, meaning, ipa, image });
  }
  return { title, description, cards };
}

function vocabAvailability(assignment, now) {
  if (assignment.closed) return 'closed';
  if (assignment.deadline !== null && assignment.deadline <= now) return 'expired';
  if (assignment.opens !== null && assignment.opens > now) return 'scheduled';
  return 'open';
}

const vocabAssignmentList = 'SELECT a.id, a.deck_id AS deckId, a.audience, a.opens, a.deadline, a.closed, a.created, d.title, d.size FROM vocab_assignment a JOIN vocab_deck d ON d.id = a.deck_id';

function studyCards(cards) {
  const appearances = new Map();
  return cards.map(card => {
    const content = JSON.stringify([card.word, card.meaning]);
    const count = (appearances.get(content) ?? 0) + 1;
    appearances.set(content, count);
    return { ...card, key: count === 1 ? content : content + ':' + count };
  });
}

const vocabKnownKeys = `(SELECT json_group_array(k.card_key) FROM vocab_learned k
  WHERE k.assignment_id = l.assignment_id AND k.learner_id = l.id) AS known`;

async function studyVocabulary(request, db, id, action, now) {
  const assignment = await db.prepare(
    'SELECT a.opens, a.deadline, a.closed, d.body FROM vocab_assignment a JOIN vocab_deck d ON d.id = a.deck_id WHERE a.id = ?'
  ).bind(id).first();
  if (!assignment) return fail('Không tìm thấy bài từ vựng. Hãy mở lại link giáo viên gửi.', 404);
  const status = vocabAvailability(assignment, now);
  if (status === 'scheduled') return apiResponse({ error: 'Bài từ vựng chưa mở.', opens: assignment.opens }, 403);
  if (status !== 'open') return fail('Bài từ vựng đã đóng.', 410);
  const { title, description, cards } = JSON.parse(assignment.body);
  if (action === undefined) return apiResponse({ title, description, total: cards.length });

  const raw = await request.text();
  if (utf8.encode(raw).length > 8192) return fail('Yêu cầu vượt quá dung lượng cho phép.', 413);
  const payload = JSON.parse(raw);
  const token = payload?.token;
  if (typeof token !== 'string' || !vocabId.test(token)) return fail('Phiên học chưa hợp lệ.', 400);
  const entries = studyCards(cards);
  if (action === 'start') {
    const student = vocabText(payload.student, 100)?.normalize('NFC').replace(/\s+/gu, ' ');
    if (!student) return fail('Hãy nhập họ và tên để bắt đầu học.', 400);
    await db.prepare('INSERT OR IGNORE INTO vocab_learner (assignment_id, id, student, updated) VALUES (?, ?, ?, ?)')
      .bind(id, token, student, now).run();
    const learner = await db.prepare('SELECT l.student, ' + vocabKnownKeys + ' FROM vocab_learner l WHERE l.assignment_id = ? AND l.id = ?')
      .bind(id, token).first();
    if (learner.student !== student) return fail('Tên không khớp với phiên học đã lưu.', 409);
    const known = new Set(JSON.parse(learner.known));
    return apiResponse({ cards: entries, known: entries.filter(card => known.has(card.key)).map(card => card.key) });
  }

  if (!entries.some(card => card.key === payload.key) || typeof payload.learned !== 'boolean') {
    return fail('Thẻ đã thay đổi. Hãy tải lại bộ từ rồi tiếp tục học.', 409);
  }
  const learner = await db.prepare('SELECT id FROM vocab_learner WHERE assignment_id = ? AND id = ?')
    .bind(id, token).first();
  if (!learner) return fail('Hãy nhập họ và tên để bắt đầu học.', 403);
  const mark = payload.learned
    ? 'INSERT OR IGNORE INTO vocab_learned (assignment_id, learner_id, card_key) VALUES (?, ?, ?)'
    : 'DELETE FROM vocab_learned WHERE assignment_id = ? AND learner_id = ? AND card_key = ?';
  await db.batch([
    db.prepare(mark).bind(id, token, payload.key),
    db.prepare('UPDATE vocab_learner SET updated = MAX(updated, ?) WHERE assignment_id = ? AND id = ?').bind(now, id, token)
  ]);
  return apiResponse({ learned: payload.learned });
}

async function vocabApi(request, env, path) {
  if (request.method === 'OPTIONS') return apiResponse({});
  const { DB: db } = env;
  const [, , , resource, id, action, extra] = path.split('/');
  const method = request.method;
  const now = Date.now();
  if (extra !== undefined || (id !== undefined && !vocabId.test(id))) return fail('Không tìm thấy nội dung từ vựng.', 404);

  if (resource === 'study' && id) {
    if (action === undefined && method === 'GET' || ['start', 'progress'].includes(action) && method === 'POST') {
      return studyVocabulary(request, db, id, action, now);
    }
    return fail('Không tìm thấy nội dung từ vựng.', 404);
  }

  if (!['decks', 'assignments'].includes(resource) || !['GET', 'POST'].includes(method)) {
    return fail('Không tìm thấy nội dung từ vựng.', 404);
  }
  const raw = method === 'POST' ? await request.text() : '';
  if (utf8.encode(raw).length > vocabBodyLimit) return fail('Bộ từ vượt quá dung lượng cho phép.', 413);
  if (!await authorizeTeacher(request, env, path, raw)) return fail('Hãy mở Sổ Bài Tập để quản lý từ vựng.', 403);

  if (resource === 'decks' && action === undefined) {
    if (!id && method === 'GET') {
      const { results } = await db.prepare('SELECT id, title, size, updated FROM vocab_deck ORDER BY updated DESC').all();
      return apiResponse({ decks: results });
    }
    if (id && method === 'GET') {
      const row = await db.prepare('SELECT body FROM vocab_deck WHERE id = ?').bind(id).first();
      return row ? apiResponse(JSON.parse(row.body)) : fail('Không tìm thấy bộ từ.', 404);
    }
    if (id && method === 'POST') {
      const deck = cleanVocabDeck(JSON.parse(raw));
      if (!deck) return fail('Kiểm tra tiêu đề, từ tiếng Anh, nghĩa và hình ảnh của từng thẻ.', 400);
      await db.prepare('INSERT INTO vocab_deck (id, title, size, body, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, size = excluded.size, body = excluded.body, updated = excluded.updated')
        .bind(id, deck.title, deck.cards.length, JSON.stringify(deck), now).run();
      return apiResponse({ id });
    }
  }

  if (resource === 'assignments') {
    if (!id && action === undefined && method === 'GET') {
      const { results } = await db.prepare(vocabAssignmentList + ' ORDER BY a.created DESC').all();
      return apiResponse({ assignments: results.map(row => ({ ...row, status: vocabAvailability(row, now) })) });
    }
    if (id && action === 'progress' && method === 'GET') {
      const assignment = await db.prepare(
        'SELECT d.body FROM vocab_assignment a JOIN vocab_deck d ON d.id = a.deck_id WHERE a.id = ?'
      ).bind(id).first();
      if (!assignment) return fail('Không tìm thấy bài đã giao.', 404);
      const { title, cards } = JSON.parse(assignment.body);
      const keys = new Set(studyCards(cards).map(card => card.key));
      const { results } = await db.prepare('SELECT l.student, l.updated, ' + vocabKnownKeys +
        ' FROM vocab_learner l WHERE l.assignment_id = ? ORDER BY l.updated DESC, l.student').bind(id).all();
      const learners = results.map(({ student, updated, known }) => ({
        student, updated, learned: JSON.parse(known).filter(key => keys.has(key)).length
      }));
      return apiResponse({ title, total: cards.length, learners });
    }
    if (id && method === 'POST') {
      const payload = JSON.parse(raw);
      if (action === 'status' && typeof payload?.closed === 'boolean') {
        const result = await db.prepare('UPDATE vocab_assignment SET closed = ? WHERE id = ?')
          .bind(Number(payload.closed), id).run();
        return result.meta.changes ? apiResponse({ id }) : fail('Không tìm thấy bài đã giao.', 404);
      }
      if (action === undefined) {
        const audience = vocabText(payload?.audience, 120);
        const { deckId, opens, deadline } = payload ?? {};
        const validTime = value => value === null || Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
        if (typeof deckId !== 'string' || !vocabId.test(deckId) || !audience ||
            !validTime(opens) || !validTime(deadline) || (opens !== null && deadline !== null && opens >= deadline)) {
          return fail('Kiểm tra bộ từ, lớp và giờ mở/đóng bài.', 400);
        }
        const deck = await db.prepare('SELECT id FROM vocab_deck WHERE id = ?').bind(deckId).first();
        if (!deck) return fail('Không tìm thấy bộ từ để giao.', 404);
        await db.prepare('INSERT OR IGNORE INTO vocab_assignment (id, deck_id, audience, opens, deadline, created) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(id, deckId, audience, opens, deadline, now).run();
        return apiResponse({ id });
      }
    }
  }
  return fail('Không tìm thấy nội dung từ vựng.', 404);
}
