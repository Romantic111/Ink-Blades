import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'sjd-bearer-'));
const port = '18779';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dir, TRID_PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});

try {
  await new Promise((ok, err) => {
    const timer = setTimeout(() => err(Error('startup timeout')), 7000);
    child.once('exit', code => { clearTimeout(timer); err(Error(String(code))); });
    child.stdout.on('data', data => {
      if (String(data).includes('Local origin ready')) { clearTimeout(timer); ok(); }
    });
  });

  // 1. 验证 CORS 预检
  const preflight = await fetch(base + '/api/platform/login', {
    method: 'OPTIONS',
    headers: { Origin: 'http://tauri.localhost', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://tauri.localhost');
  assert.match(preflight.headers.get('access-control-allow-headers') || '', /Authorization/i);

  // 2. 注册并返回 Bearer token
  const regRes = await fetch(base + '/api/platform/register', {
    method: 'POST',
    headers: {
      Origin: 'tauri://localhost',
      'Content-Type': 'application/json',
      'X-SJD-Request': '1',
    },
    body: JSON.stringify({ qq: '55566677', password: 'bearer-pass-88', nickname: '令牌测试', remember: true }),
  });
  assert.equal(regRes.status, 200);
  assert.equal(regRes.headers.get('access-control-allow-origin'), 'tauri://localhost');
  const regJson = await regRes.json();
  assert.equal(regJson.ok, true);
  assert.match(regJson.token, /^[0-9a-f]{64}$/);
  assert.equal(typeof regJson.expiresAt, 'number');

  // 3. 仅携带 Authorization: Bearer（无 Cookie）访问会话、头像、聊天、群聊、好友接口
  const bearerHeaders = {
    Authorization: `Bearer ${regJson.token}`,
    'X-SJD-Request': '1',
  };
  const sessionRes = await fetch(base + '/api/platform/session', { headers: bearerHeaders });
  assert.equal(sessionRes.status, 200);
  const sessionJson = await sessionRes.json();
  assert.equal(sessionJson.user.nickname, '令牌测试');

  const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/BFsAAAAASUVORK5CYII=';
  const avPost = await fetch(base + '/api/platform/avatar', {
    method: 'POST',
    headers: { ...bearerHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatar: tinyPng }),
  });
  assert.equal(avPost.status, 200);

  const avGet = await fetch(base + '/api/platform/avatar/' + sessionJson.user.uid, { headers: bearerHeaders });
  assert.equal(avGet.status, 200);
  assert.equal(avGet.headers.get('content-type'), 'image/png');

  const chatPost = await fetch(base + '/api/platform/chat', {
    method: 'POST',
    headers: { ...bearerHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: 'Bearer 通道测试发言' }),
  });
  assert.equal(chatPost.status, 200);

  const chatGet = await fetch(base + '/api/platform/chat', { headers: bearerHeaders });
  assert.equal(chatGet.status, 200);
  assert.equal((await chatGet.json()).messages[0].body, 'Bearer 通道测试发言');

  const groupsRes = await fetch(base + '/api/groups', { headers: bearerHeaders });
  assert.equal(groupsRes.status, 200);
  assert.deepEqual((await groupsRes.json()).groups, []);

  const friendsRes = await fetch(base + '/api/community/friends', { headers: bearerHeaders });
  assert.equal(friendsRes.status, 200);
  assert.deepEqual((await friendsRes.json()).friends, []);

  // 4. 退出登录后 Bearer token 失效
  const logoutRes = await fetch(base + '/api/platform/logout', {
    method: 'POST',
    headers: { ...bearerHeaders, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await fetch(base + '/api/platform/session', { headers: bearerHeaders });
  assert.equal((await afterLogout.json()).user, null);

  const login = password => fetch(base + '/api/platform/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: JSON.stringify({ qq: '55566677', password }),
  });
  const oldLogin = await login('bearer-pass-88');
  assert.equal(oldLogin.status, 200);
  const oldToken = (await oldLogin.json()).token;
  const oldCookie = oldLogin.headers.get('set-cookie').split(';')[0];
  const reset = spawnSync(process.execPath, ['Ink & Blades-服务器/reset-password.mjs', String(sessionJson.user.uid)], {
    env: { ...process.env, TRID_DATA: dir },
    input: 'updated-test-pass-89',
    encoding: 'utf8',
  });
  assert.equal(reset.status, 0, reset.stderr);
  assert.doesNotMatch(reset.stdout, /updated-test-pass-89/);
  for (const headers of [{ Authorization: 'Bearer ' + oldToken }, { Cookie: oldCookie }]) {
    const revoked = await fetch(base + '/api/platform/session', { headers });
    assert.equal((await revoked.json()).user, null);
  }
  assert.equal((await login('bearer-pass-88')).status, 401);
  const newLogin = await login('updated-test-pass-89');
  assert.equal(newLogin.status, 200);
  const newSession = await fetch(base + '/api/platform/session', {
    headers: { Authorization: 'Bearer ' + (await newLogin.json()).token },
  });
  assert.equal((await newSession.json()).user.uid, sessionJson.user.uid);
  console.log('PASS 管理员重置密码，旧密码及 Cookie / Bearer 会话失效，新密码可登录。');

  console.log('PASS CORS preflight, Bearer token login/register, authenticated endpoints, avatar stream and logout revocation.');
} finally {
  const ended = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await ended;
  rmSync(dir, { recursive: true, force: true });
}
