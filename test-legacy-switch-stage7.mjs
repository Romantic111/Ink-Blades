import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

async function startServer(port, extraEnv = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), `sjd-stage7-${port}-`));
  const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
    env: { ...process.env, TRID_DATA: dataDir, TRID_PORT: String(port), ...extraEnv },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((ok, err) => {
    const timer = setTimeout(() => err(Error(`startup timeout on ${port}`)), 8000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      err(Error(`server ${port} exited ${code}`));
    });
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Local origin ready')) {
        clearTimeout(timer);
        ok();
      }
    });
  });
  return {
    base: `http://127.0.0.1:${port}`,
    async stop() {
      if (!child.killed && child.exitCode === null) {
        const done = new Promise((r) => child.once('exit', r));
        child.kill();
        await Promise.race([done, new Promise((r) => setTimeout(r, 2000))]);
      }
      try {
        rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        // Windows 临时目录锁延迟时忽略清理
      }
    },
  };
}

// 1. 默认模式：兼容旧前端 HTML + 完整 API + /health legacyUiEnabled=true
const srvDefault = await startServer(18787);
try {
  const healthRes = await fetch(`${srvDefault.base}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.version, '1.0.0');
  assert.equal(health.legacyUiEnabled, true);

  const rootRes = await fetch(`${srvDefault.base}/`);
  assert.equal(rootRes.status, 200);
  const html = await rootRes.text();
  assert.ok(html.includes('<html'), 'Default mode should serve legacy UI');

  const sessRes = await fetch(`${srvDefault.base}/api/platform/session`);
  assert.equal(sessRes.status, 200);
} finally {
  await srvDefault.stop();
}

// 2. 下线旧前端模式（TRID_DISABLE_LEGACY_UI=1）：页面返回 410，所有 API 正常放行
const srvDisabled = await startServer(18788, { TRID_DISABLE_LEGACY_UI: '1' });
try {
  const healthRes = await fetch(`${srvDisabled.base}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.legacyUiEnabled, false);

  const htmlRes = await fetch(`${srvDisabled.base}/`, { headers: { Accept: 'text/html' } });
  assert.equal(htmlRes.status, 410);
  const htmlText = await htmlRes.text();
  assert.ok(htmlText.includes('旧版网页前端已下线'));

  const jsonRes = await fetch(`${srvDisabled.base}/community`, { headers: { Accept: 'application/json' } });
  assert.equal(jsonRes.status, 410);
  const jsonErr = await jsonRes.json();
  assert.equal(jsonErr.code, 'LEGACY_UI_DISABLED');

  const regRes = await fetch(`${srvDisabled.base}/api/platform/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: JSON.stringify({ qq: '77000001', password: 'stage7-password-1', nickname: '姜维', remember: true }),
  });
  assert.equal(regRes.status, 200);
  const { token } = await regRes.json();
  assert.ok(token);

  const headers = { Authorization: `Bearer ${token}`, 'X-SJD-Request': '1' };
  assert.equal((await fetch(`${srvDisabled.base}/api/chat/meta`, { headers })).status, 200);
  assert.equal((await fetch(`${srvDisabled.base}/api/moments/timeline`, { headers })).status, 200);
  assert.equal((await fetch(`${srvDisabled.base}/api/plaza/topics`, { headers })).status, 200);
} finally {
  await srvDisabled.stop();
}

console.log('Stage 7 legacy UI sunset switch & health tests PASS');
