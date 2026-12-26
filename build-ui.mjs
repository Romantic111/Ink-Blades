// Ink & Blades 前端构建脚本（前后端解耦版本）
// 默认行为：执行独立 Vite 客户端构建（apps/client），不再把新客户端塞进 site.mjs。
// 可选参数：
//   node build-ui.mjs --hot-bundle    （编译 apps/client/dist 并同步生成服务端 client-hot/ 热更新包）
//   node build-ui.mjs --legacy-sync   （迁移期显式把 public/ 旧前端同步回 site.mjs）
//   node build-ui.mjs --minimal-site  （将 site.mjs 精简为最小静态兜底页面）
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.join(root, 'apps', 'client');
const distDir = path.join(clientDir, 'dist');
const hotOutDir = path.join(root, 'Ink & Blades-服务器', 'client-hot');
const sourceDir = path.join(root, 'Ink & Blades-前端源码', 'public');
const target = path.join(root, 'Ink & Blades-服务器', 'site.mjs');
const backup = target + '.before-ui';

const hotBundle = process.argv.includes('--hot-bundle');
const legacySync = process.argv.includes('--legacy-sync');
const minimalSite = process.argv.includes('--minimal-site');
const dryRun = process.argv.includes('--dry-run');
const notesArg = process.argv.find((a) => a.startsWith('--notes='));
const releaseNotes = notesArg ? notesArg.slice('--notes='.length) : '客户端热更新包';

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function runClientBuild() {
  if (!fs.existsSync(path.join(clientDir, 'package.json'))) {
    throw new Error('未找到 apps/client/package.json，请先初始化前端工程。');
  }
  if (dryRun) {
    console.log('（dry-run）将执行独立客户端 Vite 构建：pnpm --dir apps/client build');
    return;
  }
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/c', 'pnpm', 'build'], {
      cwd: clientDir,
      stdio: 'inherit',
    });
  } else {
    execFileSync('pnpm', ['build'], { cwd: clientDir, stdio: 'inherit' });
  }
  console.log('独立前端构建完成：apps/client/dist（site.mjs 保持纯服务端，未注入新前端）。');
}

function runLegacySync() {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.png': 'image/png',
  };

  const source = fs.readFileSync(target, 'utf8');
  const newline = source.indexOf('\n');
  const header = source.slice(0, newline).replace(/\r$/, '');
  if (!header.startsWith('const assets = ') || !header.endsWith(';')) {
    throw Error('site.mjs 第一行不是 assets 定义，已停止。');
  }
  const assets = JSON.parse(header.slice(15, -1));
  const rest = source.slice(newline + 1);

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
  if (!changes.length) { console.log('没有需要更新的资源。'); return; }
  if (dryRun) { console.log('（dry-run，未写入）'); return; }

  if (!fs.existsSync(backup)) fs.copyFileSync(target, backup);
  fs.writeFileSync(target, 'const assets = ' + JSON.stringify(assets) + ';\n' + rest);
  console.log('已写入 ' + path.relative(root, target) + '（首次构建的原文件备份为 ' + path.basename(backup) + '）。');
}

function runMinimalSite() {
  const source = fs.readFileSync(target, 'utf8');
  const newline = source.indexOf('\n');
  const header = source.slice(0, newline).replace(/\r$/, '');
  if (!header.startsWith('const assets = ') || !header.endsWith(';')) {
    throw Error('site.mjs 第一行不是 assets 定义，已停止。');
  }
  const rest = source.slice(newline + 1);
  const fallbackHtml = [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ink &amp; Blades API</title></head>',
    '<body style="font-family:system-ui,sans-serif;max-width:560px;margin:64px auto;padding:0 16px;line-height:1.6">',
    '<h1>Ink &amp; Blades 服务端运行中</h1>',
    '<p>本节点仅提供 API 服务，请使用 Ink &amp; Blades 桌面端或 Android 客户端访问。</p>',
    '</body></html>',
  ].join('');
  const minimalAssets = {
    '/index.html': ['text/html; charset=utf-8', Buffer.from(fallbackHtml, 'utf8').toString('base64')],
  };
  if (dryRun) {
    console.log('（dry-run）将把 site.mjs 精简为最小静态兜底资源。');
    return;
  }
  if (!fs.existsSync(backup)) fs.copyFileSync(target, backup);
  fs.writeFileSync(target, 'const assets = ' + JSON.stringify(minimalAssets) + ';\n' + rest);
  console.log('已将 site.mjs 精简为纯服务端 + 最小静态兜底。');
}

// 统一路径与文本换行，保证 Windows 构建与 Linux 检查得到相同结果。
function fingerprint(base, files) {
  const hash = createHash('sha256');
  const paths = files.map(file => path.relative(base, file).split(path.sep).join('/')).sort();
  for (const rel of paths) {
    const bytes = fs.readFileSync(path.join(base, rel));
    hash.update(rel);
    hash.update(/\.(js|mjs|ts|vue|html|css|json|yaml|svg)$/.test(rel)
      ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes);
  }
  return hash.digest('hex').slice(0, 16);
}

function sourceHash() {
  const files = ['package.json', 'pnpm-lock.yaml', 'index.html', 'vite.config.mjs', 'tsconfig.json']
    .map(name => path.join(clientDir, name));
  const preview = path.join(clientDir, 'preview');
  const catalog = JSON.parse(fs.readFileSync(path.join(preview, 'catalog.json'), 'utf8'));
  files.push(...['studio.js','studio.template.html','catalog.json'].map(name=>path.join(preview,name)),
    ...catalog.flatMap(card=>[
      path.join(preview,'packs',path.basename(card.path)),
      ...(card.fontAssets||[]).map(f=>path.join(preview,'packs',path.basename(f.path))),
    ]));
  return fingerprint(clientDir, [...files, ...walk(path.join(clientDir, 'src')), ...walk(path.join(clientDir, 'public'))]);
}

function verifyHotBundle() {
  const manifestPath = path.join(hotOutDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(clientDir, 'package.json'), 'utf8'));
  if (manifest.uiVersion !== pkg.version || manifest.sourceHash !== sourceHash() ||
      !fs.existsSync(path.join(hotOutDir, 'index.html')) ||
      manifest.hash !== fingerprint(hotOutDir, walk(hotOutDir).filter(file => file !== manifestPath))) {
    throw new Error('前端发布包不完整或与源码不匹配，请运行 node build-ui.mjs --hot-bundle 后重新提交。');
  }
  console.log('网页发布包校验通过 v' + manifest.uiVersion + ' · ' + manifest.hash);
}

function syncHotBundle() {
  if (!fs.existsSync(distDir)) {
    throw new Error('未找到 apps/client/dist，无法生成热更新包。');
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(clientDir, 'package.json'), 'utf8'));
  const tauriConfPath = path.join(clientDir, 'src-tauri', 'tauri.conf.json');
  const tauriConf = fs.existsSync(tauriConfPath) ? JSON.parse(fs.readFileSync(tauriConfPath, 'utf8')) : {};
  const uiVersion = String(pkg.version || '1.0.1');
  const nativeVersion = String(tauriConf.version || uiVersion);
  if (dryRun) {
    console.log(`（dry-run）将同步 ${distDir} 至 ${hotOutDir}（uiVersion=${uiVersion}, nativeVersion=${nativeVersion}）。`);
    return;
  }

  fs.rmSync(hotOutDir, { recursive: true, force: true });
  fs.cpSync(distDir, hotOutDir, { recursive: true });
  // 社区模板仅在服务器分发，不打入原生安装包。
  const packs = path.join(hotOutDir, 'community-packs');
  fs.mkdirSync(packs, { recursive: true });
  for (const card of JSON.parse(fs.readFileSync(path.join(clientDir, 'preview', 'catalog.json'), 'utf8'))) {
    fs.copyFileSync(path.join(clientDir, 'preview', 'packs', path.basename(card.path)), path.join(packs, path.basename(card.path)));
    for (const font of card.fontAssets || []) {
      fs.copyFileSync(path.join(clientDir, 'preview', 'packs', path.basename(font.path)), path.join(packs, path.basename(font.path)));
    }
  }

  const hash = fingerprint(hotOutDir, walk(hotOutDir));
  const manifest = {
    uiVersion,
    nativeVersion,
    sourceHash: sourceHash(),
    minNativeVersion: '1.0.0',
    hash,
    notes: releaseNotes,
    publishedAt: Date.now(),
  };
  fs.writeFileSync(path.join(hotOutDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`热更新包已生成：Ink & Blades-服务器/client-hot（uiVersion=${uiVersion}, hash=${hash}）。`);
}

if (process.argv.includes('--verify-hot-bundle')) {
  verifyHotBundle();
} else if (legacySync) {
  runLegacySync();
} else if (minimalSite) {
  runMinimalSite();
} else {
  runClientBuild();
  if (hotBundle) {
    syncHotBundle();
  }
}
