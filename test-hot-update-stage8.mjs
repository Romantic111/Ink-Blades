import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dataDir = mkdtempSync(join(tmpdir(), 'sjd-stage8-hot-'));
const port = '18789';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dataDir, TRID_PORT: port, TRID_DISABLE_LEGACY_UI: '1', TRID_DOWNLOADS_DIR: join(dataDir,'absent-downloads') },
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
  assert.equal(meta.nativeVersion, meta.platformVersions.android);
  assert.equal(meta.hotUpdate.enabled, true);
  assert.equal(meta.hotUpdate.entryUrl, '/client-hot/index.html');
  assert.ok(meta.hotUpdate.hash && meta.hotUpdate.hash.length >= 8);
  assert.deepEqual(meta.downloads, { windowsExe: '', windowsMsi: '', androidApk: '' });

  const htmlRes = await fetch(`${base}${meta.hotUpdate.entryUrl}`);
  assert.equal(htmlRes.status, 200);
  assert.ok((htmlRes.headers.get('content-type') || '').includes('text/html'));
  assert.equal(htmlRes.headers.get('cache-control'), 'no-store');
  const htmlBody = await htmlRes.text();
  assert.ok(htmlBody.includes('./assets/'), 'Hot update HTML must use relative ./assets/ paths');

  const inlineTheme = htmlBody.match(/<script>([^]*?)<\/script>/)?.[1];
  assert.ok(inlineTheme, '主题初始化脚本应保留在入口 HTML 中');
  const themeHash = createHash('sha256').update(inlineTheme.replace(/\r\n?/g, '\n')).digest('base64');
  const csp = htmlRes.headers.get('content-security-policy');
  assert.ok(csp?.split('; ').includes("script-src 'self' 'sha256-" + themeHash + "'"));
  const headRes = await fetch(base + meta.hotUpdate.entryUrl, { method: 'HEAD' });
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('content-security-policy'), csp);

  const index = await (await fetch(base + '/client-hot/files.json')).json();
  assert.equal(index.hash, meta.hotUpdate.hash);
  assert.ok(index.files.some(file => file.path === 'index.html'));
  for (const file of index.files) {
    const bytes = Buffer.from(await (await fetch(base + '/client-hot/' + file.path)).arrayBuffer());
    assert.equal(bytes.length, file.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
  }

  // 2. 路径穿越拦截校验（热更新与安装包下载）
  const travRes = await fetch(`${base}/client-hot/..%2Fserver.mjs`);
  assert.equal(travRes.status, 403);
  const travDlRes = await fetch(`${base}/downloads/..%2Fserver.mjs`);
  assert.equal(travDlRes.status, 403);
  const badExtDlRes = await fetch(`${base}/downloads/test.txt`);
  assert.equal(badExtDlRes.status, 403);

  // 3. 验证 TRID_DOWNLOADS_DIR 本地安装包自动探测与分流下载
  const dlDir = mkdtempSync(join(tmpdir(), 'sjd-stage8-dl-'));
  const dlPort = '18790';
  const dlBase = `http://127.0.0.1:${dlPort}`;
  // 从独立的原生构建配置核对服务端发布版本，避免测试跟随旧版常量。
  const version = file => JSON.parse(readFileSync(new URL('./apps/client/src-tauri/'+file, import.meta.url), 'utf8')).version;
  assert.deepEqual(meta.platformVersions, {
    windows: version('tauri.windows.conf.json'),
    android: version('tauri.conf.json'),
  });
  const exe='InkBlades_'+meta.platformVersions.windows+'_x64-setup.exe';
  const msi='InkBlades_'+meta.platformVersions.windows+'_x64_zh-CN.msi';
  const apk='InkBlades_'+meta.platformVersions.android+'_android.apk';
  writeFileSync(join(dlDir, exe), 'exe-dummy-bytes');
  writeFileSync(join(dlDir, msi), 'msi-dummy-bytes');
  writeFileSync(join(dlDir, apk), 'apk-dummy-bytes');
  writeFileSync(join(dlDir, 'InkBlades_1.0.3_x64-setup.exe'), 'previous-windows-version');
  writeFileSync(join(dlDir, 'InkBlades_9.9.9_android.apk'), 'other-version');
  const dlChild = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
    env: {
      ...process.env,
      TRID_DATA: dataDir,
      TRID_PORT: dlPort,
      TRID_DISABLE_LEGACY_UI: '1',
      TRID_DOWNLOADS_DIR: dlDir,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await new Promise((ok, err) => {
      const timer = setTimeout(() => err(Error('dl server startup timeout')), 8000);
      dlChild.once('exit', (code) => {
        clearTimeout(timer);
        err(Error(`dl server exited ${code}`));
      });
      dlChild.stdout.on('data', (chunk) => {
        if (String(chunk).includes('Local origin ready')) {
          clearTimeout(timer);
          ok();
        }
      });
    });

    const dlMeta = await (await fetch(`${dlBase}/api/client/update`)).json();
    for (const [key, body] of Object.entries({ windowsExe:'exe-dummy-bytes', windowsMsi:'msi-dummy-bytes', androidApk:'apk-dummy-bytes' })) {
      assert.equal(dlMeta.sha256[key], createHash('sha256').update(body).digest('hex'));
    }
    assert.deepEqual(dlMeta.downloads, { windowsExe: '/downloads/'+exe, windowsMsi: '/downloads/'+msi, androidApk: '/downloads/'+apk });
    for(const [file,bytes] of [[exe,'exe-dummy-bytes'],[msi,'msi-dummy-bytes'],[apk,'apk-dummy-bytes']]){
      const response=await fetch(dlBase+'/downloads/'+file,{redirect:'error'});
      assert.equal(response.status,200);
      assert.match(response.headers.get('content-disposition'),/^attachment/);
      assert(response.headers.get('content-disposition').includes(file));
      assert.equal(await response.text(),bytes);
    }
  } finally {
    if (!dlChild.killed && dlChild.exitCode === null) {
      const done = new Promise((r) => dlChild.once('exit', r));
      dlChild.kill();
      await Promise.race([done, new Promise((r) => setTimeout(r, 2000))]);
    }
    try {
      rmSync(dlDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // 忽略清理异常
    }
  }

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
