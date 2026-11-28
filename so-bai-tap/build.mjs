import { mkdir, readFile, writeFile } from 'node:fs/promises';

const assets = {
  'index.html': 'text/html',
  'style.css': 'text/css',
  'app.js': 'text/javascript',
  'editor.js': 'text/javascript',
  'exam-share.js': 'text/javascript',
  'exam-xlsx.js': 'text/javascript',
  'vocab.js': 'text/javascript'
};
const files = await Promise.all(Object.entries(assets).map(async ([path, type]) => [
  '/' + path, { type, body: await readFile('dist/' + path, 'utf8') }
]));
const mascot = await readFile('dist/hello-kitty.png', 'base64');
await mkdir('dist/server', { recursive: true });
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(Object.fromEntries(files)) +
  ';\nconst mascot = ' + JSON.stringify(mascot) + ';\n' + await readFile('worker/index.mjs', 'utf8'));
