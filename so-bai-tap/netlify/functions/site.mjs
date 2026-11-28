import { serveTeacher } from '../../../cloudflare/teacher-auth.mjs';
import app from '../app.mjs';

export const config = { path: ['/', '/index.html', '/style.css', '/hello-kitty.png', '/app.js', '/editor.js', '/exam-share.js', '/exam-xlsx.js', '/vocab.js', '/api/authorize-exam'] };

export default function teacherSite(request) {
  return handleTeacher(request, process.env);
}

export function handleTeacher(request, env) {
  return serveTeacher(app, request, env, {
    password: env.NETLIFY_TEACHER_PASSWORD,
    username: env.NETLIFY_TEACHER_USER,
    passwordVariable: 'NETLIFY_TEACHER_PASSWORD'
  });
}
