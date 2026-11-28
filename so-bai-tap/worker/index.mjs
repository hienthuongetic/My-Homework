const teacherOrigin = 'https://so-bai-tap-kikate.retrochestnut3.chatgpt.site';
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error, status) => json({ error }, status);
const utf8 = new TextEncoder();

async function authorizeExam(request, env) {
  // The owner-only Sites access policy admits the authenticated teacher.
  if (!request.headers.get('oai-authenticated-user-id')) return fail('Hãy đăng nhập Sổ Bài Tập.', 401);
  if (request.method !== 'POST') return fail('Phương thức không được hỗ trợ.', 405);
  if (request.headers.get('Origin') !== teacherOrigin) return fail('Yêu cầu gửi từ trang khác.', 403);
  if (!env.EXAM_SERVICE_CODE) return fail('Phòng thi chưa kết nối với Sổ Bài Tập.', 503);
  const raw = await request.text();
  if (raw.length > 3200000) return fail('Yêu cầu vượt quá giới hạn dung lượng.', 413);
  let operation;
  try { operation = JSON.parse(raw); }
  catch { return fail('Yêu cầu tạo đề chưa hợp lệ.', 400); }

  const { path, method, body } = operation ?? {};
  const creating = path === '/api/exams' && method === 'POST' && typeof body === 'string' && body.length > 0;
  const reviewing = typeof path === 'string' && /^\/api\/[a-f0-9-]{36}\/(?:results|attempt\/[a-f0-9-]{36})$/.test(path) &&
    method === 'GET' && body === '';
  const deleting = typeof path === 'string' && /^\/api\/[a-f0-9-]{36}\/delete-results$/.test(path) &&
    method === 'POST' && body === '{}';
  const vocabDeck = typeof path === 'string' && /^\/api\/vocab\/decks\/[a-f0-9-]{36}$/.test(path);
  const vocabAssignment = typeof path === 'string' && /^\/api\/vocab\/assignments\/[a-f0-9-]{36}(?:\/status)?$/.test(path);
  const vocabProgress = typeof path === 'string' && /^\/api\/vocab\/assignments\/[a-f0-9-]{36}\/progress$/.test(path);
  const vocabulary = (method === 'GET' && body === '' &&
      (vocabDeck || vocabProgress || path === '/api/vocab/decks' || path === '/api/vocab/assignments')) ||
    (method === 'POST' && typeof body === 'string' && body.length > 0 && (vocabDeck || vocabAssignment));
  if (!creating && !reviewing && !deleting && !vocabulary) return fail('Không tìm thấy thao tác.', 404);
  if (vocabulary ? utf8.encode(body).length > 1500000 : raw.length > 650000 || body.length > 300000) {
    return fail('Nội dung vượt quá giới hạn dung lượng.', 413);
  }

  const expires = Date.now() + 120000;
  const nonce = crypto.randomUUID();
  const key = await crypto.subtle.importKey('raw', utf8.encode(env.EXAM_SERVICE_CODE),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const message = JSON.stringify([method, path, expires, nonce, body]);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(message)));
  return json({ token: [expires, nonce, Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('')].join('.') });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/authorize-exam') return authorizeExam(request, env);
    if (path.startsWith('/api/')) return fail('Không tìm thấy thao tác.', 404);
    if (path === '/hello-kitty.png') return new Response(Uint8Array.from(atob(mascot), byte => byte.charCodeAt(0)), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }
    });
    const asset = assets[path === '/' ? '/index.html' : path];
    if (!asset) return new Response('Không tìm thấy trang.', { status: 404 });
    return new Response(asset.body, { headers: {
      'Content-Type': asset.type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    } });
  }
};
