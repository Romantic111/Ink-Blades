import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dataDir = mkdtempSync(join(tmpdir(), 'sjd-stage8-hot-'));
const port = '18789';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dataDir, TRID_PORT: port, TRID_DISABLE_LEGACY_UI: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
});

try {
  await new Promise((ok, err) => {
    const timer = setTimeout(() => err(Error('startup timeout')), 8000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      err(Error(`server exited ${code}`));
    });
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Local origin ready')) {
        clearTimeout(timer);
        ok();
      }
    });
  });

  // 1. 即使开启 TRID_DISABLE_LEGACY_UI=1，/api/client/update 与 /client-hot/* 仍必须正常放行
  const legacyPage = await fetch(`${base}/`, { headers: { Accept: 'text/html' } });
  assert.equal(legacyPage.status, 410);

  const metaRes = await fetch(`${base}/api/client/update`);
  assert.equal(metaRes.status, 200);
  const meta = await metaRes.json();
  assert.equal(meta.hotUpdate.enabled, true);
  assert.equal(meta.hotUpdate.entryUrl, '/client-hot/index.html');
  assert.ok(meta.hotUpdate.hash && meta.hotUpdate.hash.length >= 8);

  const htmlRes = await fetch(`${base}${meta.hotUpdate.entryUrl}`);
  assert.equal(htmlRes.status, 200);
  assert.ok((htmlRes.headers.get('content-type') || '').includes('text/html'));
  assert.equal(htmlRes.headers.get('cache-control'), 'no-store');
  const htmlBody = await htmlRes.text();
  assert.ok(htmlBody.includes('./assets/'), 'Hot update HTML must use relative ./assets/ paths');

  const index = await (await fetch(base + '/client-hot/files.json')).json();
  assert.equal(index.hash, meta.hotUpdate.hash);
  assert.ok(index.files.some(file => file.path === 'index.html'));
  for (const file of index.files) {
    const bytes = Buffer.from(await (await fetch(base + '/client-hot/' + file.path)).arrayBuffer());
    assert.equal(bytes.length, file.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
  }

  // 2. 路径穿越拦截校验
  const travRes = await fetch(`${base}/client-hot/..%2Fserver.mjs`);
  assert.equal(travRes.status, 403);

  console.log('Stage 8 hot-update server distribution tests PASS');
} finally {
  if (!child.killed && child.exitCode === null) {
    const done = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([done, new Promise((r) => setTimeout(r, 2000))]);
  }
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // Windows 临时目录释放延迟忽略
  }
}
