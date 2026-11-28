import app from '../app.mjs';
import { d1Rest } from '../../../netlify/d1-rest.mjs';

export const config = { path: ['/', '/index.html', '/style.css', '/student.js', '/api/*', '/review/*'] };

export default function studentSite(request) {
  return app.fetch(request, { ...process.env, DB: d1Rest(process.env) });
}
