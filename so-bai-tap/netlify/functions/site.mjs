import { createHash, timingSafeEqual } from 'node:crypto';
import app from '../app.mjs';

export const config = { path: ['/', '/index.html', '/style.css', '/hello-kitty.png', '/app.js', '/editor.js', '/exam-share.js', '/exam-xlsx.js', '/vocab.js', '/api/authorize-exam'] };
const hash = value => createHash('sha256').update(value).digest();

export default function teacherSite(request) {
  return handleTeacher(request, process.env);
}

export function handleTeacher(request, env) {
  const password = env.NETLIFY_TEACHER_PASSWORD;
  if (!password) {
    return new Response('Site giáo viên chưa nhận được biến NETLIFY_TEACHER_PASSWORD.', {
      status: 503, headers: { 'Cache-Control': 'no-store' }
    });
  }
  const username = env.NETLIFY_TEACHER_USER || 'gv';
  const expected = hash('Basic ' + Buffer.from(username + ':' + password).toString('base64'));
  const provided = hash(request.headers.get('Authorization') ?? '');
  if (!timingSafeEqual(provided, expected)) {
    return new Response('Đăng nhập Sổ Bài Tập dành cho giáo viên.', { status: 401, headers: {
      'WWW-Authenticate': 'Basic realm="So Bai Tap", charset="UTF-8"',
      'Cache-Control': 'no-store'
    } });
  }
  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  headers.set('oai-authenticated-user-id', 'netlify-teacher');
  return app.fetch(new Request(request, { headers }), env);
}
