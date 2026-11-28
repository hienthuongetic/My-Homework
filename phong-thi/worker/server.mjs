const teacherOrigin = 'https://so-bai-tap-kikate.retrochestnut3.chatgpt.site';
const urlId = /^[a-f0-9-]{36}$/;
const normalize = (text) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
const flatQuestions = (exam) => exam.sections.flatMap(section =>
  section.questions.flatMap(item => item.kind === 'group' ? item.questions : [item]));
const shortText = (value, max) => typeof value === 'string' && value.trim() && value.length <= max;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validQuestion(q) {
  if (!shortText(q?.prompt, 4000)) return false;
  if (q.kind === 'fill' || q.kind === 'order') {
    const options = q.kind === 'fill' ? q.accepted : q.words;
    return Array.isArray(options) && options.length > 0 && options.every(option => shortText(option, 4000));
  }
  if (!['choice', 'multi', 'boolean'].includes(q.kind) || !Array.isArray(q.options) ||
      !integer(q.options.length, 2, 26) || !q.options.every(option => shortText(option, 4000))) return false;
  return q.kind === 'multi'
    ? Array.isArray(q.answers) && q.answers.length >= 2 && new Set(q.answers).size === q.answers.length &&
      q.answers.every(answer => integer(answer, 0, q.options.length - 1))
    : integer(q.answer, 0, q.options.length - 1);
}
function validExam(exam) {
  if (!shortText(exam?.title, 160) || !integer(exam.minutes, 1, 180) ||
      !integer(exam.attemptLimit, 1, 999) || !Array.isArray(exam.sections) || !exam.sections.length) return false;
  for (const section of exam.sections) {
    if (!section || !Array.isArray(section.questions) || !section.questions.length) return false;
    for (const item of section.questions) {
      if (item?.kind === 'group') {
        if (!shortText(item.passage, 20000) || !Array.isArray(item.questions) || !item.questions.length ||
            !item.questions.every(validQuestion)) return false;
      } else if (!validQuestion(item)) return false;
    }
  }
  return flatQuestions(exam).length <= 300;
}
function studentItem(item) {
  if (item.kind === 'group') return { kind: 'group', title: item.title, passage: item.passage, questions: item.questions.map(studentItem) };
  const result = { kind: item.kind, prompt: item.prompt, options: item.options };
  if (item.kind === 'order') {
    result.options = item.words.slice();
    for (let i = result.options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result.options[i], result.options[j]] = [result.options[j], result.options[i]];
    }
    if (result.options.join(' ') === item.words.join(' ')) {
      const j = result.options.findIndex(word => word !== result.options[0]);
      if (j > 0) [result.options[0], result.options[j]] = [result.options[j], result.options[0]];
    }
  }
  return result;
}
function grade(question, supplied) {
  if (question.kind === 'multi') {
    return Array.isArray(supplied) && supplied.length === question.answers.length &&
      question.answers.every(answer => supplied.includes(answer));
  }
  if (question.kind === 'fill') return typeof supplied === 'string' &&
    question.accepted.some(answer => normalize(answer) === normalize(supplied));
  if (question.kind === 'order') return supplied === question.words.join(' ');
  return supplied === question.answer;
}
function responseText(question, answer) {
  if (question.kind === 'multi') return Array.isArray(answer)
    ? answer.filter(Number.isInteger).map(i => question.options[i]).filter(Boolean).join(' · ') : '';
  if (question.kind === 'fill' || question.kind === 'order') return typeof answer === 'string' ? answer : '';
  return Number.isInteger(answer) ? question.options[answer] ?? '' : '';
}
function questionResponses(questions, answers) {
  return questions.map((question, index) => responseText(question, answers?.[index]));
}
function reviewSections(exam, answers) {
  let index = 0;
  function item(question) {
    if (question.kind === 'group') return {
      kind: 'group', title: question.title, passage: question.passage, questions: question.questions.map(item)
    };
    const supplied = answers?.[index++];
    const response = responseText(question, supplied);
    const correctIndices = question.kind === 'multi' ? question.answers :
      Number.isInteger(question.answer) ? [question.answer] : [];
    const selected = question.kind === 'multi' && Array.isArray(supplied) ? supplied.filter(Number.isInteger) :
      Number.isInteger(supplied) ? [supplied] : [];
    const correctAnswer = question.kind === 'fill' ? question.accepted.join(' / ') :
      question.kind === 'order' ? question.words.join(' ') :
      responseText(question, question.kind === 'multi' ? question.answers : question.answer);
    return {
      kind: question.kind, prompt: question.prompt, options: question.options,
      review: {
        response, correctAnswer, correctIndices, selected,
        status: grade(question, supplied) ? 'correct' : response.trim() ? 'wrong' : 'blank',
        explanation: question.explanation
      }
    };
  }
  return exam.sections.map(section => ({
    title: section.title, passage: section.passage, questions: section.questions.map(item)
  }));
}
async function readBody(request, maximum = 300000) {
  const raw = await request.text();
  if (raw.length > maximum) throw new Error('Dữ liệu vượt quá giới hạn cho phép.');
  return JSON.parse(raw);
}
function apiResponse(data, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': teacherOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Exam-Link',
    'Referrer-Policy': 'no-referrer'
  } });
}
const fail = (message, status) => apiResponse({ error: message }, status);

const utf8 = new TextEncoder();

async function authorizeTeacher(request, env, path, body = '') {
  if (!env.TEACHER_CODE) return null;
  const header = request.headers.get('Authorization') ?? '';
  const token = /^Exam (\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(header);
  if (!token) return null;
  const [, timestamp, nonce, hex] = token;
  const expires = Number(timestamp);
  const now = Date.now();
  if (expires <= now || expires > now + 125000) return null;
  const key = await crypto.subtle.importKey('raw', utf8.encode(env.TEACHER_CODE),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(hex.match(/../g), pair => Number.parseInt(pair, 16));
  const message = JSON.stringify([request.method, path, expires, nonce, body]);
  return await crypto.subtle.verify('HMAC', key, signature, utf8.encode(message)) ? nonce : null;
}

async function api(request, env, path) {
  if (request.method === 'OPTIONS') return apiResponse({});
  const db = env.DB;

  if (path === '/api/exams' && request.method === 'POST') {
    const raw = await request.text();
    if (raw.length > 300000) return fail('Đề vượt quá giới hạn dung lượng.', 413);
    const id = await authorizeTeacher(request, env, path, raw);
    if (!id) return fail('Quyền tạo đề đã hết hiệu lực. Hãy thử tạo link lại từ Sổ Bài Tập.', 403);
    const exam = JSON.parse(raw);
    if (!validExam(exam)) return fail('Kiểm tra nội dung đề, thời lượng, số lượt và giới hạn 300 câu.', 400);
    const previous = await db.prepare('SELECT body FROM exam WHERE id = ?').bind(id).first();
    const feedback = previous ? JSON.parse(previous.body).feedback : exam.feedback;
    if (feedback !== undefined && (!validFeedback(feedback) ||
        (!previous && feedback.deadline != null && feedback.deadline <= Date.now()))) {
      return fail('Kiểm tra quyền xem kết quả và chọn hạn nộp trong tương lai.', 400);
    }
    const linkToken = feedback ? await sealFeedback(env, id, feedback) : undefined;
    if (!previous) await db.prepare('INSERT OR IGNORE INTO exam (id, body) VALUES (?, ?)').bind(id, raw).run();
    return apiResponse({ id, linkToken });
  }

  const [, , id, action, attemptId, suffix] = path.split('/');
  const reviewing = action === 'attempt' && request.method === 'GET' && urlId.test(attemptId ?? '');
  if (!urlId.test(id ?? '') || (attemptId && !reviewing) || suffix !== undefined) return fail('Không tìm thấy đề thi.', 404);
  if (reviewing && !await authorizeTeacher(request, env, path)) return fail('Bạn chưa được cấp quyền xem bài làm.', 403);
  const data = await db.prepare('SELECT body FROM exam WHERE id = ?').bind(id).first();
  if (!data) return fail('Không tìm thấy đề thi.', 404);
  const exam = JSON.parse(data.body);
  const total = flatQuestions(exam).length;

  if (!action && request.method === 'GET') {
    if (exam.resultsClosed) return fail('Bài thi này đã đóng.', 410);
    const policy = await protectedFeedback(request, env, id, exam.feedback);
    if (!policy) return fail('Link thi thiếu mã hoặc mã đã bị thay đổi. Hãy mở lại link giáo viên gửi.', 403);
    const now = Date.now();
    return apiResponse({ title: exam.title, minutes: exam.minutes, attemptLimit: exam.attemptLimit, total,
      deadline: policy.deadline, now });
  }
  if (action === 'delete-results' && request.method === 'POST') {
    const raw = await request.text();
    if (raw !== '{}' || !await authorizeTeacher(request, env, path, raw)) return fail('Bạn chưa được cấp quyền xóa.', 403);
    if (!env.FIREBASE_SERVICE_ACCOUNT) return fail('Firestore chưa được kết nối.', 503);
    await db.prepare("UPDATE exam SET body = json_set(body, '$.resultsClosed', 1) WHERE id = ?").bind(id).run();
    const removed = await deleteFirebaseResults(env, id);
    await db.batch([
      db.prepare('DELETE FROM attempt WHERE exam_id = ?').bind(id),
      db.prepare("UPDATE exam SET body = json_set(body, '$.resultsDeleted', 1) WHERE id = ?").bind(id)
    ]);
    return apiResponse({ removed });
  }
  if (reviewing) {
    const attempt = await db.prepare(
      'SELECT student, started, finished, reason, score, answers FROM attempt WHERE exam_id = ? AND id = ? AND finished IS NOT NULL'
    ).bind(id, attemptId).first();
    if (!attempt) return fail('Không tìm thấy bài đã nộp.', 404);
    const { answers, ...summary } = attempt;
    const sections = reviewSections(exam, JSON.parse(answers));
    const questions = flatQuestions({ sections }).map(question => ({ prompt: question.prompt, ...question.review }));
    return apiResponse({ ...summary, title: exam.title, total, sections, questions });
  }
  if (action === 'results' && request.method === 'GET') {
    if (!await authorizeTeacher(request, env, path)) return fail('Quyền xem kết quả đã hết hiệu lực. Hãy tải lại từ Sổ Bài Tập.', 403);
    const { results } = await db.prepare(
      'SELECT id, student, name_key, started, deadline, finished, reason, score, answers FROM attempt WHERE exam_id = ? ORDER BY started DESC'
    ).bind(id).all();
    const questions = flatQuestions(exam);
    return apiResponse({ title: exam.title, total, firebaseStorage: Boolean(env.FIREBASE_SERVICE_ACCOUNT),
      resultsClosed: Boolean(exam.resultsClosed), resultsDeleted: Boolean(exam.resultsDeleted),
      questions: questions.map(question => question.prompt),
      results: results.map(({ id: attemptId, answers, name_key, ...row }) => ({
        ...row, attemptId: row.finished ? attemptId : null, studentKey: name_key, responses: row.finished ? questionResponses(questions, JSON.parse(answers)) : null
      }))
    });
  }
  if (request.method !== 'POST') return fail('Không tìm thấy thao tác.', 404);
  if (exam.resultsClosed) return fail('Bài thi này đã đóng.', 410);
  const policy = await protectedFeedback(request, env, id, exam.feedback);
  if (!policy) return fail('Link thi thiếu mã hoặc mã đã bị thay đổi. Hãy mở lại link giáo viên gửi.', 403);
  const body = await readBody(request, 100000);
  const now = Date.now();

  if (action === 'feedback') {
    if (!urlId.test(body.token ?? '')) return fail('Không tìm thấy lượt đã nộp.', 404);
    const row = await db.prepare('SELECT reason, score, answers FROM attempt WHERE id = ? AND exam_id = ? AND finished IS NOT NULL')
      .bind(body.token, id).first();
    if (!row) return fail('Không tìm thấy lượt đã nộp.', 404);
    return apiResponse(studentFeedback(exam, row, policy, now));
  }

  if (action === 'start') {
    if (policy.deadline != null && now >= policy.deadline) return fail('Đã hết hạn nộp bài.', 410);
    const deadline = Math.min(now + exam.minutes * 60000, policy.deadline ?? Number.POSITIVE_INFINITY);
    if (!shortText(body.name, 100) || !urlId.test(body.token ?? '')) return fail('Nhập họ và tên để bắt đầu.', 400);
    const name = body.name.trim().replace(/\s+/g, ' ');
    const nameKey = normalize(name);
    await db.prepare(`INSERT OR IGNORE INTO attempt (id, exam_id, student, name_key, started, deadline)
      SELECT ?, ?, ?, ?, ?, ? WHERE
        EXISTS (SELECT 1 FROM exam WHERE id = ? AND coalesce(json_extract(body, '$.resultsClosed'), 0) = 0)
        AND (SELECT count(*) FROM attempt WHERE exam_id = ? AND name_key = ?) < ?
        AND NOT EXISTS (SELECT 1 FROM attempt WHERE exam_id = ? AND name_key = ? AND finished IS NULL AND deadline > ?)`)
      .bind(body.token, id, name, nameKey, now, deadline, id, id, nameKey, exam.attemptLimit, id, nameKey, now).run();
    const run = await db.prepare('SELECT deadline, finished FROM attempt WHERE id = ? AND exam_id = ? AND name_key = ?')
      .bind(body.token, id, nameKey).first();
    if (!run || run.finished || run.deadline <= now) return fail('Bạn đã hết lượt hoặc đang có lượt thi khác chưa kết thúc.', 409);
    const usage = await db.prepare('SELECT count(*) AS used FROM attempt WHERE exam_id = ? AND name_key = ?').bind(id, nameKey).first();
    return apiResponse({ deadline: run.deadline, now, used: usage.used, sections: exam.sections.map(section => ({
      title: section.title, passage: section.passage, questions: section.questions.map(studentItem)
    })) });
  }
  if (action === 'submit') {
    if (!urlId.test(body.token ?? '') || !body.answers || typeof body.answers !== 'object') return fail('Bài nộp chưa hợp lệ.', 400);
    const run = await db.prepare('SELECT * FROM attempt WHERE id = ? AND exam_id = ?')
      .bind(body.token, id).first();
    if (!run) return fail('Không tìm thấy lượt thi.', 404);
    if (!run.finished) {
      const allowed = now <= run.deadline + 3000;
      const answers = allowed ? body.answers : {};
      const score = flatQuestions(exam).filter((question, index) => grade(question, answers[index])).length;
      const reason = !allowed || now >= run.deadline ? 'timeout' : body.reason === 'left' ? 'left' : 'submitted';
      await db.prepare(`UPDATE attempt SET finished = ?, reason = ?, score = ?, answers = ?
        WHERE id = ? AND exam_id = ? AND finished IS NULL
        AND EXISTS (SELECT 1 FROM exam WHERE id = ? AND coalesce(json_extract(body, '$.resultsClosed'), 0) = 0)`)
        .bind(now, reason, score, JSON.stringify(answers), body.token, id, id).run();
    }
    const saved = run.finished ? run : await db.prepare('SELECT * FROM attempt WHERE id = ? AND exam_id = ?')
      .bind(body.token, id).first();
    if (!saved?.finished) return fail('Bài thi này đã đóng.', 410);
    await mirrorFirebaseAttempt(env, id, body.token, saved, total);
    return apiResponse(studentFeedback(exam, saved, policy, Date.now()));
  }
  return fail('Không tìm thấy thao tác.', 404);
}

async function reviewPage(request, env, path, headers) {
  const htmlHeaders = { ...headers, 'Content-Type': 'text/html; charset=utf-8',
    'Cross-Origin-Opener-Policy': 'same-origin' };
  const render = (data, status) => {
    const payload = JSON.stringify(data).replace(/</g, '\\u003c');
    return new Response(studentPage.replace('</body>', () =>
      '<script type="application/json" id="review-data">' + payload + '</script></body>'),
    { headers: htmlHeaders, status });
  };
  const error = 'Mở lại “Xem bài làm” từ Sổ Bài Tập để xem lượt nộp.';
  const route = /^\/review\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(path);
  if (request.method !== 'POST' || !route || request.headers.get('Origin') !== teacherOrigin) {
    return render({ error }, 403);
  }
  try {
    const permit = (await request.formData()).get('permit');
    if (typeof permit !== 'string' || permit.length > 160) return render({ error }, 403);
    const apiPath = '/api/' + route[1] + '/attempt/' + route[2];
    const review = await api(new Request(new URL(apiPath, request.url), {
      headers: { Authorization: 'Exam ' + permit }
    }), env, apiPath);
    if (!review.ok) return render({ error }, review.status);
    const { questions, ...data } = await review.json();
    return render(data, 200);
  } catch {
    return render({ error }, 503);
  }
}

export default { async fetch(request, env) {
  const path = new URL(request.url).pathname;
  if (path.startsWith('/api/')) {
    try { return await (path.startsWith('/api/vocab/') ? vocabApi(request, env, path) : api(request, env, path)); }
    catch (error) {
      if (error instanceof SyntaxError) return fail('Dữ liệu gửi lên chưa hợp lệ.', 400);
      console.error(error.message);
      return fail('Phòng thi tạm thời chưa xử lý được yêu cầu.', 503);
    }
  }
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" };
  if (path.startsWith('/review/')) return reviewPage(request, env, path, headers);
  if (path === '/student.js') return new Response(studentScript, { headers: { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' } });
  if (path === '/vocab.js') return new Response(vocabScript, { headers: { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' } });
  if (path === '/vocab' || path.startsWith('/vocab/')) return new Response(vocabPage, { headers: {
    ...headers, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': headers['Content-Security-Policy'] + "; img-src 'self' https: data:"
  } });
  if (path === '/style.css') return new Response(studentStyle, { headers: { ...headers, 'Content-Type': 'text/css; charset=utf-8' } });
  if (path === '/hello-kitty.png') return new Response(Uint8Array.from(atob(mascot), byte => byte.charCodeAt(0)), {
    headers: { ...headers, 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }
  });
  return new Response(studentPage, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
} };
