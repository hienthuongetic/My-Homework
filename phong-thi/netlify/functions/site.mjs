import { getStore } from '@netlify/blobs';
import app from '../app.mjs';
import schema, { vocabMigrations, vocabSchema } from '../schema.mjs';
import { blobSqlite } from '../../../netlify/blob-sqlite.mjs';
import { d1Rest } from '../../../netlify/d1-rest.mjs';

export const config = { path: ['/', '/index.html', '/style.css', '/hello-kitty.png', '/student.js', '/vocab.js', '/vocab', '/vocab/*', '/api/*', '/review/*'] };

export default function studentSite(request) {
  const env = process.env;
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/api/') && !path.startsWith('/review/')) return app.fetch(request, env);
  const vocabulary = path.startsWith('/api/vocab/');
  const DB = env.CLOUDFLARE_D1_DATABASE_ID ? d1Rest(env) :
    blobSqlite(getStore({ name: vocabulary ? 'vocabulary-database' : 'exam-database', consistency: 'strong' }),
      vocabulary ? vocabSchema : schema, vocabulary ? vocabMigrations : []);
  return app.fetch(request, { ...env, DB });
}
