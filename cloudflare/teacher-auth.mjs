import { Buffer } from 'node:buffer';
import { createHash, timingSafeEqual } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest();

export function serveTeacher(app, request, env, { password, username, passwordVariable }) {
  if (!password) {
    return new Response('Site giáo viên chưa nhận được biến ' + passwordVariable + '.', {
      status: 503, headers: { 'Cache-Control': 'no-store' }
    });
  }
  const expected = hash('Basic ' + Buffer.from((username || 'gv') + ':' + password).toString('base64'));
  const provided = hash(request.headers.get('Authorization') ?? '');
  if (!timingSafeEqual(provided, expected)) {
    return new Response('Đăng nhập Sổ Bài Tập dành cho giáo viên.', { status: 401, headers: {
      'WWW-Authenticate': 'Basic realm="So Bai Tap", charset="UTF-8"',
      'Cache-Control': 'no-store'
    } });
  }
  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  headers.set('oai-authenticated-user-id', 'teacher');
  return app.fetch(new Request(request, { headers }), env);
}
