import { serveTeacher } from '../../cloudflare/teacher-auth.mjs';
import app from '../dist/server/cloudflare.mjs';

export default {
  fetch(request, env) {
    return serveTeacher(app, request, env, {
      password: env.TEACHER_PASSWORD,
      username: env.TEACHER_USER,
      passwordVariable: 'TEACHER_PASSWORD'
    });
  }
};
