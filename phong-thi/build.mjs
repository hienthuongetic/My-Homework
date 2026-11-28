import { mkdir, readFile, writeFile } from 'node:fs/promises';
const assets = { studentPage: 'index.html', studentScript: 'student.js', studentStyle: 'style.css', vocabScript: 'vocab.js' };
const files = await Promise.all(Object.entries(assets).map(async ([name, path]) =>
  'const ' + name + ' = ' + JSON.stringify(await readFile('worker/' + path, 'utf8')) + ';'));
const mascot = await readFile('worker/hello-kitty.png', 'base64');
files.push('const mascot = ' + JSON.stringify(mascot) + ';');
const vocabMarkup = await readFile('worker/vocab.html', 'utf8');
files.push("const vocabPage = studentPage.split('<main>')[0].replace('<title>Phòng thi</title>', '<title>Từ vựng · Ms.Kate</title>').replace('/student.js', '/vocab.js') + " +
  JSON.stringify(vocabMarkup + '</body></html>') + ';');
await mkdir('dist/server', { recursive: true });
await writeFile('dist/server/index.js', [files.join('\n'), await readFile('worker/firebase.mjs', 'utf8'), await readFile('worker/feedback.mjs', 'utf8'),
  await readFile('worker/vocab-api.mjs', 'utf8'), await readFile('worker/server.mjs', 'utf8')].join('\n'));
