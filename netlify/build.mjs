import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = process.argv[2];
if (!['so-bai-tap', 'phong-thi'].includes(site)) throw Error('Chọn thư mục site GV hoặc HS.');

function productionOrigin(name, fallback) {
  const url = new URL(process.env[name] ?? fallback);
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw Error('Cấu hình ' + name + ' bằng địa chỉ HTTPS gốc của site.');
  }
  return url.origin;
}
const teacher = productionOrigin('TEACHER_SITE_ORIGIN', 'https://my-homework-gv.netlify.app');
const student = productionOrigin('STUDENT_SITE_ORIGIN', 'https://my-homework-hs.netlify.app');
if (teacher === student) throw Error('Site GV và HS cần hai địa chỉ riêng.');

const dir = resolve(root, site);
execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
const worker = await readFile(resolve(dir, 'dist/server/index.js'), 'utf8');
const ported = worker.replaceAll('https://so-bai-tap-kikate.retrochestnut3.chatgpt.site', teacher)
  .replaceAll('https://phong-thi-kikate.retrochestnut3.chatgpt.site', student);
await writeFile(resolve(dir, 'netlify/app.mjs'), ported);
if (site === 'phong-thi') {
  const schema = await readFile(resolve(dir, 'drizzle/0000_exams.sql'), 'utf8');
  const vocabSchema = await readFile(resolve(dir, 'drizzle/0001_vocabulary.sql'), 'utf8');
  const vocabProgress = await readFile(resolve(dir, 'drizzle/0002_vocab_progress.sql'), 'utf8');
  await writeFile(resolve(dir, 'netlify/schema.mjs'), 'export default ' + JSON.stringify(schema) +
    ';\nexport const vocabSchema = ' + JSON.stringify(vocabSchema) +
    ';\nexport const vocabMigrations = ' + JSON.stringify([vocabProgress]) + ';\n');
}
const publish = resolve(dir, 'netlify/public');
await mkdir(publish, { recursive: true });
await writeFile(resolve(publish, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
