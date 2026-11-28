import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = process.argv[2];
if (!['so-bai-tap', 'phong-thi'].includes(site)) throw Error('Chọn thư mục site GV hoặc HS.');

const subdomain = process.env.CLOUDFLARE_WORKERS_SUBDOMAIN ?? 'hienthuongetic';
const defaults = {
  teacher: 'https://my-homework-gv.' + subdomain + '.workers.dev',
  student: 'https://my-homework-hs.' + subdomain + '.workers.dev'
};

function origin(variable, fallback) {
  const value = process.env[variable] ?? fallback;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw Error(variable + ' phải là địa chỉ gốc HTTPS.');
  }
  return url.origin;
}
const teacher = origin('TEACHER_SITE_ORIGIN', defaults.teacher);
const student = origin('STUDENT_SITE_ORIGIN', defaults.student);
if (teacher === student) throw Error('Site GV và HS cần hai địa chỉ riêng.');

const directory = resolve(root, site);
execFileSync(process.execPath, ['build.mjs'], { cwd: directory, stdio: 'inherit' });
const worker = await readFile(resolve(directory, 'dist/server/index.js'), 'utf8');
await writeFile(resolve(directory, 'dist/server/cloudflare.mjs'),
  worker.replaceAll('https://so-bai-tap-kikate.retrochestnut3.chatgpt.site', teacher)
    .replaceAll('https://phong-thi-kikate.retrochestnut3.chatgpt.site', student));
