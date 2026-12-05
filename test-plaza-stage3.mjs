import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'sjd-stage3-'));
const port = '18782';
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: dir, TRID_PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const validJpegBase64 = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(32, 0x22),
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

  // 1. 注册 3 名测试用户：诸葛亮（主发帖）、庞统（转发/评论）、司马懿（发布私密 friends 帖防串流）
  const regA = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '72000001', password: 'stage3-password-1', nickname: '诸葛亮', remember: true },
  });
  const regB = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '72000002', password: 'stage3-password-2', nickname: '庞统', remember: true },
  });
  const regC = await api('/api/platform/register', null, {
    method: 'POST',
    body: { qq: '72000003', password: 'stage3-password-3', nickname: '司马懿', remember: true },
  });
  assert.equal(regA.status, 200);
  assert.equal(regB.status, 200);
  assert.equal(regC.status, 200);

  const tokenA = regA.data.token;
  const tokenB = regB.data.token;
  const tokenC = regC.data.token;

  // 2. 创建专栏并发布包含 #武将设计# 与 JPEG 图片的公开广场动态
  const colRes = await api('/api/columns', tokenA, {
    method: 'POST',
    body: { title: '卧龙兵法辑录', description: '武将机制设计与强度推演', cover: validJpegBase64 },
  });
  assert.equal(colRes.status, 200);
  const colId = colRes.data.id;

  const postRes = await api('/api/feed', tokenA, {
    method: 'POST',
    body: {
      scope: 'blog',
      body: '浅谈新版本控场流派平衡思路 #武将设计# #平衡推演#',
      images: [validJpegBase64],
      columnId: colId,
    },
  });
  assert.equal(postRes.status, 200);
  const postId = postRes.data.id;

  // 3. 绑定话题与权限校验（非作者禁止绑定）
  const bindDenied = await api('/api/plaza/topics/bind', tokenB, {
    method: 'POST',
    body: { postId, topics: ['非法注入'] },
  });
  assert.equal(bindDenied.status, 403);

  const bindOk = await api('/api/plaza/topics/bind', tokenA, {
    method: 'POST',
    body: { postId, topics: ['DIY周赛'] },
  });
  assert.equal(bindOk.status, 200);
  assert.deepEqual(bindOk.data.topics, ['DIY周赛', '武将设计', '平衡推演']);

  // 4. 司马懿发布 scope=friends 的仅好友可见动态，验证无法被绑定公开话题或转发
  const friendsPostRes = await api('/api/feed', tokenC, {
    method: 'POST',
    body: { scope: 'friends', body: '私密朋友圈测试 #武将设计#' },
  });
  assert.equal(friendsPostRes.status, 200);
  const friendsPostId = friendsPostRes.data.id;

  const friendsTopicDenied = await api('/api/plaza/topics/bind', tokenC, {
    method: 'POST',
    body: { postId: friendsPostId, topics: ['武将设计'] },
  });
  assert.equal(friendsTopicDenied.status, 403);

  const repostFriendsDenied = await api('/api/plaza/repost', tokenB, {
    method: 'POST',
    body: { sourcePostId: friendsPostId, comment: '试图转发私密帖' },
  });
  assert.equal(repostFriendsDenied.status, 403);

  // 5. 查询话题列表与按话题筛选广场流（确保只有公开广场帖子）
  const topicsRes = await api('/api/plaza/topics', tokenB);
  assert.equal(topicsRes.status, 200);
  assert.ok(topicsRes.data.topics.some((t) => t.name === '武将设计' && t.postCount === 1));

  const topicPostsRes = await api('/api/plaza/posts?topic=' + encodeURIComponent('武将设计'), tokenB);
  assert.equal(topicPostsRes.status, 200);
  assert.equal(topicPostsRes.data.posts.length, 1);
  assert.equal(topicPostsRes.data.posts[0].id, postId);
  assert.equal(topicPostsRes.data.posts[0].columns[0].id, colId);

  // 6. 庞统转发公开动态并附带话题
  const repostOk = await api('/api/plaza/repost', tokenB, {
    method: 'POST',
    body: { sourcePostId: postId, comment: '十分赞同控场强度分析 #平衡推演#' },
  });
  assert.equal(repostOk.status, 200);
  const repostId = repostOk.data.id;
  assert.equal(repostOk.data.repostCount, 1);

  // 7. 举报动态与重复举报拦截
  const reportOk = await api('/api/plaza/report', tokenB, {
    method: 'POST',
    body: { targetType: 'post', targetId: postId, reason: '测试举报通道', detail: '自动化校验' },
  });
  assert.equal(reportOk.status, 200);

  const reportDup = await api('/api/plaza/report', tokenB, {
    method: 'POST',
    body: { targetType: 'post', targetId: postId, reason: '重复提交' },
  });
  assert.equal(reportDup.status, 409);

  // 8. 批量元信息聚合校验
  const metaRes = await api(`/api/plaza/meta?ids=${postId},${repostId}`, tokenB);
  assert.equal(metaRes.status, 200);
  assert.deepEqual(metaRes.data.topicsByPost[String(postId)], ['DIY周赛', '武将设计', '平衡推演']);
  assert.equal(metaRes.data.repostCountByPost[String(postId)], 1);
  assert.equal(metaRes.data.repostSourceByPost[String(repostId)].id, postId);
  assert.ok(metaRes.data.reportedPostIds.includes(postId));

  // 9. 专栏详情校验
  const colDetail = await api(`/api/columns/detail?id=${colId}`, tokenB);
  assert.equal(colDetail.status, 200);
  assert.equal(colDetail.data.articles.length, 1);
  assert.equal(colDetail.data.articles[0].id, postId);

  console.log('Stage 3 plaza enhancements tests PASS');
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
