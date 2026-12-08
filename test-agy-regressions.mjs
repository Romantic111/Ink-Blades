import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const directory = mkdtempSync(join(tmpdir(), 'ink-agy-regressions-'));
const port = 18892;
const server = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: directory, TRID_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const stopped = new Promise(resolve => server.once('exit', resolve));

async function api(path, token, body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-SJD-Request': '1',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('测试服务启动超时')), 8000);
    stopped.then(() => {
      clearTimeout(timer);
      reject(new Error('测试服务提前退出'));
    });
    server.stdout.on('data', chunk => {
      if (String(chunk).includes('Local origin ready')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const qq = '16990011';
  const registration = await api('/api/platform/register', null, {
    qq, nickname: '回归测试', password: 'StartingPassword-80', remember: true,
  });
  assert.equal(registration.status, 200);
  const { token } = registration.data;
  const db = new DatabaseSync(join(directory, 'competition.sqlite'));
  let postIds;
  let oldestMessageId;
  try {
    const user = db.prepare('SELECT id FROM platform_user WHERE qq=?').get(qq);
    db.prepare('UPDATE platform_user SET organizer=1 WHERE id=?').run(user.id);
    const post = db.prepare("INSERT INTO feed_post(author,scope,body,posted) VALUES(?,'blog',?,?)");
    postIds = Array.from({ length: 25 }, (_, index) => Number(post.run(user.id, `测试帖子 ${index}`, 1).lastInsertRowid));
    const message = db.prepare('INSERT INTO platform_chat(user_id,body,posted) VALUES(?,?,?)');
    oldestMessageId = Number(message.run(user.id, '较早的历史消息', 1).lastInsertRowid);
    for (let index = 0; index < 80; index += 1) message.run(user.id, `历史消息 ${index}`, 1);
  } finally {
    db.close();
  }

  const pinned = postIds.slice(0, 3);
  for (const postId of pinned) {
    assert.equal((await api('/api/admin/posts/moderate', token, { postId, action: 'pin' })).status, 200);
  }
  assert.equal((await api('/api/admin/posts/moderate', token, { postId: postIds[3], action: 'pin' })).status, 409);
  for (const sort of ['latest', 'hot']) {
    const path = `/api/feed?scope=blog&sort=${sort}`;
    const first = (await api(path, token)).data;
    assert.deepEqual(new Set(first.posts.slice(0, 3).map(post => post.id)), new Set(pinned));
    assert.equal(first.hasMore, true);
    const cursor = sort === 'hot' ? `offset=${first.posts.length}` : `before=${first.posts.at(-1).id}`;
    const second = (await api(`${path}&${cursor}`, token)).data;
    const allIds = [...first.posts, ...second.posts].map(post => post.id);
    assert.equal(allIds.length, postIds.length);
    assert.deepEqual(new Set(allIds), new Set(postIds));
  }

  const latest = (await api('/api/platform/chat', token)).data;
  assert.equal(latest.messages.length, 80);
  assert.equal(latest.hasMore, true);
  const search = await api(`/api/search?type=chat&q=${encodeURIComponent('较早的历史消息')}`, token);
  assert.equal(search.status, 200);
  assert.equal(search.data.chat[0].id, oldestMessageId);
  const older = (await api(`/api/platform/chat?before=${latest.messages[0].id}`, token)).data;
  assert.deepEqual(older.messages.map(message => message.id), [oldestMessageId]);
  assert.equal(older.hasMore, false);
  const quote = `[[quote:${oldestMessageId}|回归测试|历史消息]]\n`;
  assert.equal((await api('/api/platform/chat', token, { body: quote + '中'.repeat(501) })).status, 400);
  assert.equal((await api('/api/platform/chat', token, { body: quote + '中'.repeat(500) })).status, 200);

  const { data: recovery } = await api('/api/account/recovery-code/generate', token, {});
  const passwords = ['NextPassword-123', 'NextPassword-456'];
  const resets = await Promise.all(passwords.map(newPassword =>
    api('/api/account/recover', null, { qq, code: recovery.code, newPassword }),
  ));
  assert.equal(resets.filter(result => result.status === 200).length, 1);
  assert.ok(resets.some(result => result.status === 401 || result.status === 409));
  assert.equal((await api('/api/platform/session', token)).data.user, null);
  const winner = passwords[resets.findIndex(result => result.status === 200)];
  assert.equal((await api('/api/platform/login', null, { qq, password: winner })).status, 200);

  console.log('PASS 旧帖置顶与分页、带引用的正文长度、公聊历史分页和恢复码单次消费。');
} finally {
  if (server.exitCode === null) server.kill();
  await stopped;
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
