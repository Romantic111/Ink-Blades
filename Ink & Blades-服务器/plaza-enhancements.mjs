// 阶段 3 公开广场增强接口：话题聚合、转发、举报、元信息聚合
import { platformIdentity } from './platform.mjs';

const BAD_CHARS = /[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;
const LEVEL_EXPR = 'CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END';
const VISIBLE_SQL = `(p.scope='blog' OR p.author=:viewer OR EXISTS(
  SELECT 1 FROM platform_friend f WHERE f.accepted=1
  AND f.low=min(p.author,:viewer) AND f.high=max(p.author,:viewer)))`;

class PlazaHttpError extends Error {
  constructor(status, message, code = 'PLAZA_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, message, code) {
  throw new PlazaHttpError(status, message, code);
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

const first = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
const rows = (db, sql, ...args) => db.prepare(sql).bind(...args).all().results;
const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run().meta;

function parsePositiveInt(raw, label = '编号') {
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1) {
    fail(400, `${label}无效。`, 'INVALID_PARAM');
  }
  return num;
}

async function readJsonBody(request) {
  const text = await request.text();
  if (text.length > 32768) {
    fail(413, '请求体过大。', 'PAYLOAD_TOO_LARGE');
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      fail(400, '请求体格式无效。', 'INVALID_JSON');
    }
    return parsed;
  } catch (err) {
    if (err instanceof PlazaHttpError) throw err;
    fail(400, '请求体 JSON 解析失败。', 'INVALID_JSON');
  }
}

function cleanTopicName(raw) {
  if (typeof raw !== 'string') return '';
  const stripped = raw.trim().replace(/^#+|#+$/g, '').trim();
  if (!stripped || BAD_CHARS.test(stripped)) return '';
  const chars = Array.from(stripped);
  if (chars.length > 20 || /[\s#]/.test(stripped)) return '';
  return stripped;
}

function extractTopics(bodyText, extraTopics = []) {
  const result = [];
  const seen = new Set();
  const push = (raw) => {
    const name = cleanTopicName(raw);
    if (!name || seen.has(name)) return;
    seen.add(name);
    result.push(name);
  };
  if (Array.isArray(extraTopics)) {
    for (const item of extraTopics) push(item);
  }
  if (typeof bodyText === 'string') {
    for (const match of bodyText.matchAll(/#([^#\s]{1,20})#/g)) {
      push(match[1]);
    }
  }
  return result.slice(0, 5);
}

function bindTopicsToPost(db, postId, topics, now) {
  run(db, 'DELETE FROM plaza_post_topic WHERE post_id=?', postId);
  for (const name of topics) {
    run(db, 'INSERT OR IGNORE INTO plaza_topic(name, created_at) VALUES(?, ?)', name, now);
    const topic = first(db, 'SELECT id FROM plaza_topic WHERE name=?', name);
    if (topic) {
      run(
        db,
        'INSERT OR IGNORE INTO plaza_post_topic(topic_id, post_id, created_at) VALUES(?, ?, ?)',
        topic.id,
        postId,
        now,
      );
    }
  }
}

function attachPostExtras(db, posts) {
  if (!posts.length) return posts;
  const ids = posts.map((p) => p.id);
  const placeholders = ids.map(() => '?').join(',');
  const extras = rows(
    db,
    `SELECT id, post_id FROM feed_image WHERE post_id IN (${placeholders}) ORDER BY position, id`,
    ...ids,
  );
  const imgMap = new Map();
  for (const row of extras) {
    if (!imgMap.has(row.post_id)) imgMap.set(row.post_id, []);
    imgMap.get(row.post_id).push('/api/feed/image?kind=post_img&id=' + row.id);
  }
  const colRows = rows(
    db,
    `SELECT ci.post_id, c.id, c.title FROM creator_column_item ci
    JOIN creator_column c ON c.id=ci.column_id
    WHERE ci.post_id IN (${placeholders}) ORDER BY ci.added_at ASC`,
    ...ids,
  );
  const colMap = new Map();
  for (const row of colRows) {
    if (!colMap.has(row.post_id)) colMap.set(row.post_id, []);
    colMap.get(row.post_id).push({ id: row.id, title: row.title });
  }
  for (const p of posts) {
    const imgs = imgMap.get(p.id);
    if (imgs && imgs.length) {
      p.images = imgs;
      p.hasImage = 1;
    } else if (p.hasImage) {
      p.images = ['/api/feed/image?kind=post&id=' + p.id];
    } else {
      p.images = [];
    }
    p.columns = colMap.get(p.id) ?? [];
  }
  return posts;
}

export async function plazaEnhancementsApi(db, request, env, url) {
  try {
    const user = await platformIdentity(request, env);
    const viewer = user?.id ?? null;
    const route = url.pathname.slice('/api/plaza/'.length);
    const params = url.searchParams;

    // GET /api/plaza/topics?q=... — 公开话题排行（仅统计公开广场帖子）
    if (request.method === 'GET' && route === 'topics') {
      const q = (params.get('q') ?? '').trim();
      const likeQ = q ? '%' + q.replace(/[%_]/g, '') + '%' : null;
      const topics = rows(
        db,
        `SELECT t.id, t.name, COUNT(pt.post_id) AS postCount
        FROM plaza_topic t
        JOIN plaza_post_topic pt ON pt.topic_id=t.id
        JOIN feed_post p ON p.id=pt.post_id AND p.scope='blog'
        WHERE (:likeQ IS NULL OR t.name LIKE :likeQ)
        GROUP BY t.id
        HAVING postCount > 0
        ORDER BY postCount DESC, t.id DESC
        LIMIT 30`,
        { likeQ },
      );
      return jsonResponse({
        topics: topics.map((t) => ({
          id: Number(t.id),
          name: t.name,
          postCount: Number(t.postCount),
        })),
      });
    }

    // GET /api/plaza/posts?topic=...&before=...&sort=latest|hot — 话题下公开动态流
    if (request.method === 'GET' && route === 'posts') {
      const topicName = cleanTopicName(params.get('topic') ?? '');
      if (!topicName) fail(400, '话题名称无效。', 'INVALID_TOPIC');
      const sort = params.get('sort') === 'hot' ? 'hot' : 'latest';
      const before = params.has('before') ? parsePositiveInt(params.get('before'), '分页编号') : Number.MAX_SAFE_INTEGER;
      const offset = params.has('offset') ? Math.max(0, Math.min(1000, Number(params.get('offset')) || 0)) : 0;

      const bind = { viewer, topicName };
      const where = [
        `p.scope='blog'`,
        `EXISTS(SELECT 1 FROM plaza_post_topic pt JOIN plaza_topic t ON t.id=pt.topic_id WHERE pt.post_id=p.id AND t.name=:topicName)`,
      ];
      let orderClause = 'ORDER BY p.id DESC LIMIT 21';
      if (sort === 'hot') {
        orderClause = `ORDER BY ((SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id)*2 + (SELECT COUNT(*) FROM feed_comment c WHERE c.post_id=p.id)) DESC, p.id DESC LIMIT 21 OFFSET :offset`;
        bind.offset = offset;
      } else {
        where.push('p.id<:before');
        bind.before = before;
      }

      const posts = rows(
        db,
        `SELECT p.id, p.scope, p.body, p.posted, p.image IS NOT NULL AS hasImage,
          CASE WHEN p.author=:viewer THEN 1 ELSE 0 END AS mine,
          u.uid, u.nickname, u.avatar IS NOT NULL AS hasAvatar, ${LEVEL_EXPR} AS level,
          (SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id) AS likes,
          EXISTS(SELECT 1 FROM feed_like l WHERE l.post_id=p.id AND l.author=:viewer) AS liked,
          EXISTS(SELECT 1 FROM feed_bookmark b WHERE b.post_id=p.id AND b.author=:viewer) AS bookmarked,
          EXISTS(SELECT 1 FROM platform_follow pf WHERE pf.follower=:viewer AND pf.followee=p.author) AS following,
          (SELECT COUNT(*) FROM feed_comment c WHERE c.post_id=p.id) AS comments
        FROM feed_post p
        JOIN platform_user u ON u.id=p.author
        WHERE ${where.join(' AND ')} ${orderClause}`,
        bind,
      );
      return jsonResponse({
        posts: attachPostExtras(db, posts.slice(0, 20)),
        hasMore: posts.length > 20,
      });
    }

    // GET /api/plaza/meta?ids=1,2,3 — 批量补充话题、转发引用、转发数、已举报标记
    if (request.method === 'GET' && route === 'meta') {
      const rawIds = (params.get('ids') ?? '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isSafeInteger(n) && n >= 1);
      const ids = [...new Set(rawIds)].slice(0, 50);

      if (!ids.length) {
        return jsonResponse({
          topicsByPost: {},
          repostCountByPost: {},
          repostSourceByPost: {},
          reportedPostIds: [],
          postFlagsByPost: {},
        });
      }

      const placeholders = ids.map(() => '?').join(',');
      const topicsByPost = {};
      const repostCountByPost = {};
      const repostSourceByPost = {};

      const topicRows = rows(
        db,
        `SELECT pt.post_id AS postId, t.name
        FROM plaza_post_topic pt
        JOIN plaza_topic t ON t.id=pt.topic_id
        WHERE pt.post_id IN (${placeholders})
        ORDER BY pt.created_at ASC, t.id ASC`,
        ...ids,
      );
      for (const r of topicRows) {
        const key = String(r.postId);
        if (!topicsByPost[key]) topicsByPost[key] = [];
        topicsByPost[key].push(r.name);
      }

      const countRows = rows(
        db,
        `SELECT r.source_post_id AS sourceId, COUNT(*) AS cnt
        FROM plaza_repost r
        JOIN feed_post fp ON fp.id=r.post_id AND fp.scope='blog'
        WHERE r.source_post_id IN (${placeholders})
        GROUP BY r.source_post_id`,
        ...ids,
      );
      for (const r of countRows) {
        repostCountByPost[String(r.sourceId)] = Number(r.cnt);
      }

      const repostRows = rows(
        db,
        `SELECT r.post_id AS postId, sp.id AS srcId, sp.scope AS srcScope, sp.body AS srcBody,
          sp.posted AS srcPosted, sp.image IS NOT NULL AS srcHasImg,
          su.uid AS srcUid, su.nickname AS srcNickname, su.avatar IS NOT NULL AS srcHasAvatar
        FROM plaza_repost r
        JOIN feed_post sp ON sp.id=r.source_post_id
        JOIN platform_user su ON su.id=sp.author
        WHERE r.post_id IN (${placeholders}) AND sp.scope='blog'`,
        ...ids,
      );
      const srcIds = repostRows.map((r) => Number(r.srcId));
      const srcThumbMap = new Map();
      if (srcIds.length) {
        const srcPlaceholders = srcIds.map(() => '?').join(',');
        const imgRows = rows(
          db,
          `SELECT id, post_id FROM feed_image WHERE post_id IN (${srcPlaceholders}) ORDER BY position ASC, id ASC`,
          ...srcIds,
        );
        for (const ir of imgRows) {
          if (!srcThumbMap.has(ir.post_id)) {
            srcThumbMap.set(ir.post_id, '/api/feed/image?kind=post_img&id=' + ir.id);
          }
        }
      }
      for (const r of repostRows) {
        const srcId = Number(r.srcId);
        repostSourceByPost[String(r.postId)] = {
          id: srcId,
          body: r.srcBody,
          posted: Number(r.srcPosted),
          uid: Number(r.srcUid),
          nickname: r.srcNickname,
          hasAvatar: Boolean(r.srcHasAvatar),
          thumb: srcThumbMap.get(srcId) ?? (r.srcHasImg ? '/api/feed/image?kind=post&id=' + srcId : null),
          deleted: false,
        };
      }

      let reportedPostIds = [];
      if (viewer) {
        const reportRows = rows(
          db,
          `SELECT target_id AS id FROM plaza_report WHERE target_type='post' AND reporter_id=? AND target_id IN (${placeholders})`,
          viewer,
          ...ids,
        );
        reportedPostIds = reportRows.map((r) => Number(r.id));
      }

      const postFlagsByPost = {};
      const flagRows = rows(
        db,
        `SELECT post_id AS postId, pinned, featured FROM plaza_post_meta WHERE post_id IN (${placeholders})`,
        ...ids,
      );
      for (const r of flagRows) {
        postFlagsByPost[String(r.postId)] = {
          pinned: Boolean(r.pinned),
          featured: Boolean(r.featured),
        };
      }

      return jsonResponse({
        topicsByPost,
        repostCountByPost,
        repostSourceByPost,
        reportedPostIds,
        postFlagsByPost,
      });
    }

    if (request.method !== 'POST') {
      fail(405, '不支持该请求方式。', 'METHOD_NOT_ALLOWED');
    }
    if (!viewer) fail(401, '请先登录平台账号。', 'UNAUTHORIZED');
    if (request.headers.get('x-sjd-request') !== '1') {
      fail(403, '请从客户端或本站页面操作。', 'FORBIDDEN_HEADER');
    }

    const body = await readJsonBody(request);

    // POST /api/plaza/topics/bind — 给自己发布的公开动态绑定话题
    if (route === 'topics/bind') {
      const postId = parsePositiveInt(body.postId, '动态编号');
      const post = first(db, 'SELECT id, author, scope, body FROM feed_post WHERE id=?', postId);
      if (!post) fail(404, '动态不存在。', 'POST_NOT_FOUND');
      if (post.author !== viewer) fail(403, '只能修改自己动态的话题标签。', 'FORBIDDEN');
      if (post.scope !== 'blog') fail(403, '仅公开广场动态支持公开话题标签。', 'NOT_PUBLIC_POST');

      const topics = extractTopics(post.body, body.topics);
      const now = Date.now();
      return db.transaction(() => {
        bindTopicsToPost(db, postId, topics, now);
        return jsonResponse({ ok: true, postId, topics });
      });
    }

    // POST /api/plaza/repost — 转发公开广场动态
    if (route === 'repost') {
      const sourcePostId = parsePositiveInt(body.sourcePostId, '原动态编号');
      const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
      if (Array.from(comment).length > 1000 || BAD_CHARS.test(comment)) {
        fail(400, '转发附言最多 1000 字。', 'INVALID_COMMENT');
      }

      const sourcePost = first(db, 'SELECT id, scope FROM feed_post WHERE id=?', sourcePostId);
      if (!sourcePost) fail(404, '原动态不存在。', 'POST_NOT_FOUND');
      if (sourcePost.scope !== 'blog') {
        fail(403, '仅支持转发公开广场的动态，私密动态不可转发。', 'REPOST_FORBIDDEN');
      }

      const now = Date.now();
      if (first(db, 'SELECT 1 FROM feed_post WHERE author=? AND posted>? LIMIT 1', viewer, now - 3000)) {
        fail(429, '发布太快，请稍后重试。', 'RATE_LIMITED');
      }

      const finalBody = comment || '转发了动态';
      return db.transaction(() => {
        const res = run(
          db,
          'INSERT INTO feed_post(author, scope, body, image, posted) VALUES(?, ?, ?, NULL, ?)',
          viewer,
          'blog',
          finalBody,
          now,
        );
        const newPostId = Number(res.lastInsertRowid);
        run(
          db,
          'INSERT INTO plaza_repost(post_id, source_post_id, author, created_at) VALUES(?, ?, ?, ?)',
          newPostId,
          sourcePostId,
          viewer,
          now,
        );
        const topics = extractTopics(comment, []);
        if (topics.length) {
          bindTopicsToPost(db, newPostId, topics, now);
        }
        const repostCount = Number(
          first(
            db,
            `SELECT COUNT(*) AS n FROM plaza_repost r JOIN feed_post fp ON fp.id=r.post_id AND fp.scope='blog' WHERE r.source_post_id=?`,
            sourcePostId,
          )?.n || 0,
        );
        return jsonResponse({ ok: true, id: newPostId, repostCount });
      });
    }

    // POST /api/plaza/report — 举报公开动态或评论
    if (route === 'report') {
      const targetType = body.targetType;
      if (targetType !== 'post' && targetType !== 'comment') {
        fail(400, '举报目标类型无效。', 'INVALID_TARGET_TYPE');
      }
      const targetId = parsePositiveInt(body.targetId, '目标编号');
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      const detail = typeof body.detail === 'string' ? body.detail.trim() : '';
      if (!reason || Array.from(reason).length > 40 || BAD_CHARS.test(reason)) {
        fail(400, '请选择或填写有效的举报原因（1–40 字）。', 'INVALID_REASON');
      }
      if (Array.from(detail).length > 300 || BAD_CHARS.test(detail)) {
        fail(400, '举报补充说明最多 300 字。', 'INVALID_DETAIL');
      }

      if (targetType === 'post') {
        const post = first(db, `SELECT id FROM feed_post p WHERE p.id=:id AND ${VISIBLE_SQL}`, { id: targetId, viewer });
        if (!post) fail(404, '目标动态不存在或无权查看。', 'TARGET_NOT_FOUND');
      } else {
        const commentRow = first(
          db,
          `SELECT c.id FROM feed_comment c JOIN feed_post p ON p.id=c.post_id WHERE c.id=:id AND ${VISIBLE_SQL}`,
          { id: targetId, viewer },
        );
        if (!commentRow) fail(404, '目标评论不存在或无权查看。', 'TARGET_NOT_FOUND');
      }

      const exists = first(
        db,
        'SELECT id FROM plaza_report WHERE target_type=? AND target_id=? AND reporter_id=?',
        targetType,
        targetId,
        viewer,
      );
      if (exists) {
        fail(409, '你已举报过该内容。', 'ALREADY_REPORTED');
      }

      const res = run(
        db,
        'INSERT INTO plaza_report(target_type, target_id, reporter_id, reason, detail, status, created_at) VALUES(?,?,?,?,?,?,?)',
        targetType,
        targetId,
        viewer,
        reason,
        detail,
        'pending',
        Date.now(),
      );
      return jsonResponse({ ok: true, id: Number(res.lastInsertRowid) });
    }

    fail(404, '广场增强接口不存在。', 'NOT_FOUND');
  } catch (err) {
    if (err instanceof PlazaHttpError) {
      return jsonResponse({ error: err.message, code: err.code }, err.status);
    }
    console.error('[plaza-enhancements]', err);
    return jsonResponse({ error: '广场服务内部错误。', code: 'INTERNAL_ERROR' }, 500);
  }
}
