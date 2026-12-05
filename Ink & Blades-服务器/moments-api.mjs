// 阶段 4 独立朋友圈只读与摘要接口（复用既有 feed_post(scope='friends') 与 platform_friend 双向好友表）
import { platformIdentity } from './platform.mjs';

const LEVEL_EXPR = 'CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END';
const FRIENDS_VISIBLE_SQL = `(p.scope='friends' AND (p.author=:viewer OR EXISTS(
  SELECT 1 FROM platform_friend f
  WHERE f.accepted=1 AND f.low=min(p.author, :viewer) AND f.high=max(p.author, :viewer)
)))`;

class MomentsHttpError extends Error {
  constructor(status, message, code = 'MOMENTS_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, message, code) {
  throw new MomentsHttpError(status, message, code);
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

function parsePositiveInt(raw, label = '编号') {
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1) {
    fail(400, `${label}无效。`, 'INVALID_PARAM');
  }
  return num;
}

function attachMomentImages(db, posts) {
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
    p.columns = [];
  }
  return posts;
}

export async function momentsApi(db, request, env, url) {
  try {
    const user = await platformIdentity(request, env);
    if (!user) fail(401, '请先登录平台账号。', 'UNAUTHORIZED');
    if (request.method !== 'GET') fail(405, '不支持该请求方式。', 'METHOD_NOT_ALLOWED');

    const viewer = user.id;
    const route = url.pathname.slice('/api/moments/'.length);
    const params = url.searchParams;

    // GET /api/moments/summary — 我的朋友圈计数 + 双向好友列表及其朋友圈动态统计
    if (route === 'summary') {
      const myMomentsCount = Number(
        first(db, `SELECT COUNT(*) AS n FROM feed_post WHERE author=? AND scope='friends'`, viewer)?.n || 0,
      );
      const friendRows = rows(
        db,
        `SELECT u.uid, u.nickname, u.avatar IS NOT NULL AS hasAvatar, ${LEVEL_EXPR} AS level,
          (SELECT COUNT(*) FROM feed_post p WHERE p.author=u.id AND p.scope='friends') AS postCount,
          (SELECT MAX(p.posted) FROM feed_post p WHERE p.author=u.id AND p.scope='friends') AS latestPosted
        FROM platform_friend f
        JOIN platform_user u ON u.id = CASE WHEN f.low=? THEN f.high ELSE f.low END
        WHERE f.accepted=1 AND (f.low=? OR f.high=?)
        ORDER BY COALESCE(latestPosted, 0) DESC, u.nickname ASC`,
        viewer,
        viewer,
        viewer,
      );
      return jsonResponse({
        friendCount: friendRows.length,
        myMomentsCount,
        friends: friendRows.map((r) => ({
          uid: Number(r.uid),
          nickname: r.nickname,
          hasAvatar: Boolean(r.hasAvatar),
          level: Number(r.level),
          postCount: Number(r.postCount || 0),
          latestPosted: r.latestPosted ? Number(r.latestPosted) : null,
        })),
      });
    }

    // GET /api/moments/timeline?author=<uid>&q=<kw>&before=<id> — 严格限定 scope='friends' 与双向好友权限
    if (route === 'timeline') {
      const authorUidRaw = params.get('author');
      const q = (params.get('q') ?? '').trim();
      const before = params.has('before')
        ? parsePositiveInt(params.get('before'), '分页编号')
        : Number.MAX_SAFE_INTEGER;

      const where = [FRIENDS_VISIBLE_SQL, 'p.id < :before'];
      const bind = { viewer, before };

      if (authorUidRaw !== null && authorUidRaw.trim() !== '') {
        const authorUid = parsePositiveInt(authorUidRaw, '用户 UID');
        const target = first(db, 'SELECT id FROM platform_user WHERE uid=?', authorUid);
        if (!target) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');
        if (target.id !== viewer) {
          const [low, high] = [viewer, target.id].sort();
          const rel = first(db, 'SELECT accepted FROM platform_friend WHERE low=? AND high=?', low, high);
          if (!rel?.accepted) {
            fail(403, '仅互为好友可查看对方的朋友圈。', 'NOT_FRIEND');
          }
        }
        where.push('u.uid = :authorUid');
        bind.authorUid = authorUid;
      }

      if (q) {
        where.push('(p.body LIKE :likeQ OR u.nickname LIKE :likeQ OR CAST(u.uid AS TEXT)=:exactQ)');
        bind.likeQ = '%' + q.replace(/[%_]/g, '') + '%';
        bind.exactQ = q;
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
        WHERE ${where.join(' AND ')}
        ORDER BY p.id DESC LIMIT 21`,
        bind,
      );

      return jsonResponse({
        posts: attachMomentImages(db, posts.slice(0, 20)),
        hasMore: posts.length > 20,
      });
    }

    fail(404, '朋友圈接口不存在。', 'NOT_FOUND');
  } catch (err) {
    if (err instanceof MomentsHttpError) {
      return jsonResponse({ error: err.message, code: err.code }, err.status);
    }
    console.error('[moments-api]', err);
    return jsonResponse({ error: '朋友圈服务内部错误。', code: 'INTERNAL_ERROR' }, 500);
  }
}
