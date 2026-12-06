import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'sjd-stage6-att-'));
const port = '18786';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dir, TRID_PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});

async function api(path, token, { method = 'GET', body } = {}) {
  const headers = { 'X-SJD-Request': '1' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

async function rawGet(path, token) {
  const headers = { 'X-SJD-Request': '1' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { headers });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf };
}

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

  // 1. 未登录拒绝
  const unauthPost = await api('/api/chat/attachments', null, { method: 'POST', body: {} });
  assert.equal(unauthPost.status, 401);

  // 2. 注册 Alice / Bob / Charlie，Alice 与 Bob 加好友
  const regA = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '76000001', password: 'stage6-password-1', nickname: '周瑜', remember: true },
  });
  const regB = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '76000002', password: 'stage6-password-2', nickname: '小乔', remember: true },
  });
  const regC = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '76000003', password: 'stage6-password-3', nickname: '曹操', remember: true },
  });
  const tokenA = regA.data.token;
  const tokenB = regB.data.token;
  const tokenC = regC.data.token;
  const uidA = (await api('/api/platform/session', tokenA)).data.user.uid;
  const uidB = (await api('/api/platform/session', tokenB)).data.user.uid;

  assert.equal((await api('/api/community/friends', tokenA, { method: 'POST', body: { action: 'request', uid: uidB } })).status, 200);
  assert.equal((await api('/api/community/friends', tokenB, { method: 'POST', body: { action: 'accept', uid: uidA } })).status, 200);

  // 3. 私聊上传图片附件 + 权限隔离校验
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const dmImgUp = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: {
      scope: 'dm',
      channelId: uidB,
      kind: 'image',
      filename: 'card[preview]:1.jpg',
      mime: 'image/jpeg',
      contentBase64: fakeJpeg.toString('base64'),
    },
  });
  assert.equal(dmImgUp.status, 201);
  assert.equal(dmImgUp.data.kind, 'image');
  assert.equal(dmImgUp.data.filename, 'card[preview__1.jpg');
  assert.equal(dmImgUp.data.token, `[[img:${dmImgUp.data.id}:card[preview__1.jpg]]`);

  const bobReadDm = await rawGet(dmImgUp.data.url, tokenB);
  assert.equal(bobReadDm.status, 200);
  assert.equal(bobReadDm.headers.get('content-type'), 'image/jpeg');
  assert.equal(bobReadDm.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(bobReadDm.buf, fakeJpeg);

  const charlieReadDm = await rawGet(dmImgUp.data.url, tokenC);
  assert.equal(charlieReadDm.status, 403);

  // 非好友私聊上传应拒绝
  const notFriendUp = await api('/api/chat/attachments', tokenC, {
    method: 'POST',
    body: {
      scope: 'dm',
      channelId: uidB,
      kind: 'image',
      filename: 'hack.jpg',
      mime: 'image/jpeg',
      contentBase64: fakeJpeg.toString('base64'),
    },
  });
  assert.equal(notFriendUp.status, 403);

  // 4. 群聊上传普通文件 + 权限隔离
  const grpCreate = await api('/api/groups', tokenA, { method: 'POST', body: { name: '江东附件测试群', uids: [uidB] } });
  assert.equal(grpCreate.status, 200);
  const groupId = grpCreate.data.id;
  assert.equal((await api('/api/groups/invitations', tokenB, { method: 'POST', body: { id: groupId, action: 'accept' } })).status, 200);

  const deckPayload = Buffer.from('神周瑜·琴音战报配置\nversion=6', 'utf8');
  const grpFileUp = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: {
      scope: 'group',
      channelId: groupId,
      kind: 'file',
      filename: '../secret/deck.txt',
      mime: 'text/plain',
      contentBase64: deckPayload.toString('base64'),
    },
  });
  assert.equal(grpFileUp.status, 201);
  assert.equal(grpFileUp.data.filename, 'deck.txt');
  assert.equal(grpFileUp.data.token, `[[file:${grpFileUp.data.id}:deck.txt:${deckPayload.byteLength}]]`);

  const bobReadGrp = await rawGet(grpFileUp.data.url, tokenB);
  assert.equal(bobReadGrp.status, 200);
  assert.equal(bobReadGrp.headers.get('content-type'), 'application/octet-stream');
  assert.ok(String(bobReadGrp.headers.get('content-disposition') || '').includes('attachment'));
  assert.deepEqual(bobReadGrp.buf, deckPayload);

  const charlieReadGrp = await rawGet(grpFileUp.data.url, tokenC);
  assert.equal(charlieReadGrp.status, 403);

  // 5. 公开大厅上传，所有已登录用户可读
  const pubUp = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: {
      scope: 'public',
      kind: 'image',
      filename: 'plaza.png',
      mime: 'image/png',
      contentBase64: fakeJpeg.toString('base64'),
    },
  });
  assert.equal(pubUp.status, 201);
  assert.equal((await rawGet(pubUp.data.url, tokenC)).status, 200);

  // 6. 体积超限与不支持类型拦截
  const hugeImg = Buffer.alloc(260 * 1024, 0xaa).toString('base64');
  const hugeImgRes = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: { scope: 'public', kind: 'image', filename: 'big.jpg', mime: 'image/jpeg', contentBase64: hugeImg },
  });
  assert.equal(hugeImgRes.status, 413);

  const hugeFile = Buffer.alloc(2_100_000, 0x41).toString('base64');
  const hugeFileRes = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: { scope: 'public', kind: 'file', filename: 'huge.bin', mime: 'application/octet-stream', contentBase64: hugeFile },
  });
  assert.equal(hugeFileRes.status, 413);

  const svgRes = await api('/api/chat/attachments', tokenA, {
    method: 'POST',
    body: { scope: 'public', kind: 'image', filename: 'xss.svg', mime: 'image/svg+xml', contentBase64: Buffer.from('<svg/>').toString('base64') },
  });
  assert.equal(svgRes.status, 400);

  console.log('Stage 6 chat attachments tests PASS');
} finally {
  if (!child.killed && child.exitCode === null) {
    const exitPromise = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 2000))]);
  }
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // Windows 临时目录锁释放延迟时忽略清理异常
  }
}
