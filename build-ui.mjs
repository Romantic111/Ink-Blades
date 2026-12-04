// 将「Ink & Blades-前端源码/public」中的前端文件写入部署包 site.mjs 的内嵌资源。
// 用法：node build-ui.mjs            （写入并备份）
//       node build-ui.mjs --dry-run  （只列出将要替换的资源）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const sourceDir = path.join(root, 'Ink & Blades-前端源码', 'public');
const target = path.join(root, 'Ink & Blades-服务器', 'site.mjs');
const backup = target + '.before-ui';
const dryRun = process.argv.includes('--dry-run');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.png': 'image/png',
};

let source = fs.readFileSync(target, 'utf8');
const newline = source.indexOf('\n');
const header = source.slice(0, newline).replace(/\r$/, '');
if (!header.startsWith('const assets = ') || !header.endsWith(';')) throw Error('site.mjs 第一行不是 assets 定义，已停止。');
const assets = JSON.parse(header.slice(15, -1));
const rest = source.slice(newline + 1);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const changes = [];
for (const file of walk(sourceDir)) {
  const type = types[path.extname(file)];
  if (!type) continue;
  let key = '/' + path.relative(sourceDir, file).split(path.sep).join('/');
  if (key === '/review/index.html') key = '/review/';
  const body = type.endsWith('charset=utf-8')
    ? Buffer.from(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
    : fs.readFileSync(file);
  const encoded = body.toString('base64');
  const before = assets[key];
  if (before && before[1] === encoded && before[0] === type) continue;
  changes.push([key, before ? '更新' : '新增', Buffer.byteLength(body)]);
  assets[key] = [type, encoded];
}

for (const [key, kind, size] of changes) console.log(kind.padEnd(4), key.padEnd(28), size + ' B');
if (!changes.length) { console.log('没有需要更新的资源。'); process.exit(0); }
if (dryRun) { console.log('（dry-run，未写入）'); process.exit(0); }

if (!fs.existsSync(backup)) fs.copyFileSync(target, backup);
fs.writeFileSync(target, 'const assets = ' + JSON.stringify(assets) + ';\n' + rest);
console.log('已写入 ' + path.relative(root, target) + '（首次构建的原文件备份为 ' + path.basename(backup) + '）。');
