import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'sjd-stage4-'));
const port = '18783';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dir, TRID_PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const validJpegBase64 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(32, 0x33),
  Buffer.from([0xff, 0xd9]),
]).toString('base64');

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
  return { status: res.status, data };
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

  // 1. 未鉴权访问朋友圈拒绝 401
  const unauth = await api('/api/moments/timeline', null);
  assert.equal(unauth.status, 401);

  // 2. 注册关羽（好友A）、张飞（好友B）、吕布（非好友/待确认）
  const regA = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '73000001', password: 'stage4-password-1', nickname: '关羽', remember: true },
  });
  const regB = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '73000002', password: 'stage4-password-2', nickname: '张飞', remember: true },
  });
  const regC = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '73000003', password: 'stage4-password-3', nickname: '吕布', remember: true },
  });
  assert.equal(regA.status, 200);
  assert.equal(regB.status, 200);
  assert.equal(regC.status, 200);

  const tokenA = regA.data.token;
  const tokenB = regB.data.token;
  const tokenC = regC.data.token;
  const uidA = (await api('/api/platform/session', tokenA)).data.user.uid;
  const uidB = (await api('/api/platform/session', tokenB)).data.user.uid;
  const uidC = (await api('/api/platform/session', tokenC)).data.user.uid;

  // 3. 关羽与张飞建立双向好友；吕布仅发送好友申请（尚未接受，属于单向未确认）
  await api('/api/community/friends', tokenA, { method: 'POST', body: { action: 'request', uid: uidB } });
  await api('/api/community/friends', tokenB, { method: 'POST', body: { action: 'accept', uid: uidA } });
  await api('/api/community/friends', tokenC, { method: 'POST', body: { action: 'request', uid: uidA } });

  // 4. 关羽先发一条公开广场动态(blog)，张飞发一条仅好友可见朋友圈(friends)，吕布也发一条朋友圈(friends)
  const pubA = await api('/api/feed', tokenA, {
    method: 'POST',
    body: { scope: 'blog', body: '公开广场战术帖：不应出现在独立朋友圈' },
  });
  assert.equal(pubA.status, 200);

  const friendPostB = await api('/api/feed', tokenB, {
    method: 'POST',
    body: { scope: 'friends', body: '张飞私密朋友圈：桃园结义夜饮', images: [validJpegBase64] },
  });
  assert.equal(friendPostB.status, 200);

  const friendPostC = await api('/api/feed', tokenC, {
    method: 'POST',
    body: { scope: 'friends', body: '吕布未授权朋友圈：单向申请不应被关羽看到' },
  });
  assert.equal(friendPostC.status, 200);

  // 5. 校验关羽的朋友圈时间线只包含张飞的 scope='friends'，既不含关羽的 blog，也不含吕布的朋友圈
  const timelineA = await api('/api/moments/timeline', tokenA);
  assert.equal(timelineA.status, 200);
  assert.equal(timelineA.data.posts.length, 1);
  assert.equal(timelineA.data.posts[0].id, friendPostB.data.id);
  assert.equal(timelineA.data.posts[0].scope, 'friends');

  // 6. 按作者 UID 筛选：仅看关羽本人时返回 0 条（绝不混入关羽自己的 blog 动态）
  const onlyA = await api(`/api/moments/timeline?author=${uidA}`, tokenA);
  assert.equal(onlyA.status, 200);
  assert.equal(onlyA.data.posts.length, 0);

  // 按作者 UID 筛选未成为双向好友的吕布 -> 403
  const strangerDeny = await api(`/api/moments/timeline?author=${uidC}`, tokenA);
  assert.equal(strangerDeny.status, 403);

  // 7. 摘要接口统计校对
  const summaryA = await api('/api/moments/summary', tokenA);
  assert.equal(summaryA.status, 200);
  assert.equal(summaryA.data.friendCount, 1);
  assert.equal(summaryA.data.myMomentsCount, 0);
  assert.equal(summaryA.data.friends[0].uid, uidB);
  assert.equal(summaryA.data.friends[0].postCount, 1);

  // 8. 解除好友后，张飞的私人朋友圈立刻对关羽不可见
  const rmFriend = await api('/api/community/friends', tokenA, {
    method: 'POST',
    body: { action: 'remove', uid: uidB },
  });
  assert.equal(rmFriend.status, 200);

  const afterRemove = await api('/api/moments/timeline', tokenA);
  assert.equal(afterRemove.status, 200);
  assert.equal(afterRemove.data.posts.length, 0);

  console.log('Stage 4 moments backend tests PASS');
} finally {
  if (!child.killed && child.exitCode === null) {
    const exitPromise = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await Promise.race([exitPromise, new Promise((resolve) => setTimeout(resolve, 2000))]);
  }
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // Windows 临时目录锁释放延迟时忽略
  }
}
