const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const sql = (db, query, ...args) => db.prepare(query).bind(...args);
const first = (db, query, ...args) => sql(db, query, ...args).first();
const rows = (db, query, ...args) => sql(db, query, ...args).all().results;
const run = (db, query, ...args) => sql(db, query, ...args).run().meta;

const levelExpr = `CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END`;
const BAD_CHARS = /[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;

function parseId(value, label = '专栏编号') {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) fail(400, label + '无效。');
  return id;
}

function cleanTitle(raw) {
  const title = typeof raw === 'string' ? raw.trim() : '';
  const len = Array.from(title).length;
  if (!title || len > 40 || BAD_CHARS.test(title)) fail(400, '专栏标题须为 1–40 字。');
  return title;
}

function cleanDesc(raw) {
  const desc = typeof raw === 'string' ? raw.trim() : '';
  if (Array.from(desc).length > 300 || BAD_CHARS.test(desc)) fail(400, '专栏简介最多 300 字。');
  return desc;
}

function validateCover(image) {
  if (image === null || image === undefined) return null;
  if (typeof image !== 'string' || image.length > 180000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    fail(400, '封面图过大或格式无效。');
  }
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length < 32 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
    fail(400, '请上传有效的 JPEG 封面图。');
  }
  return image;
}

const columnSelect = `SELECT c.id,c.title,c.description,c.cover IS NOT NULL AS hasCover,
  c.created_at AS createdAt,c.updated_at AS updatedAt,c.author=:viewer AS mine,
  u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
  (SELECT COUNT(*) FROM creator_column_item ci JOIN feed_post p ON p.id=ci.post_id WHERE ci.column_id=c.id AND p.scope='blog') AS articleCount,
  COALESCE((SELECT COUNT(*) FROM creator_column_item ci JOIN feed_like l ON l.post_id=ci.post_id WHERE ci.column_id=c.id),0) AS totalLikes
  FROM creator_column c JOIN platform_user u ON u.id=c.author`;

export function columnsApi(db, user, request, route, params, data) {
  const viewer = user?.id ?? null;

  // GET /api/columns — 专栏广场 / 我的专栏 / 某作者的专栏 / 搜索
  if (request.method === 'GET' && route === 'columns') {
    const mine = params.get('mine') === '1';
    const authorUid = params.get('author');
    const q = (params.get('q') ?? '').trim();
    const where = ['1=1'];
    const bind = { viewer };

    if (mine) {
      if (!viewer) return { columns: [] };
      where.push('c.author=:viewer');
    } else if (authorUid) {
      const num = Number(authorUid);
      if (!Number.isSafeInteger(num) || num < 1) fail(400, '用户 UID 无效。');
      where.push('u.uid=:authorUid');
      bind.authorUid = num;
    }

    if (q) {
      where.push('(c.title LIKE :likeQ OR c.description LIKE :likeQ OR u.nickname LIKE :likeQ OR CAST(u.uid AS TEXT)=:exactQ)');
      bind.likeQ = '%' + q.replace(/[%_]/g, '') + '%';
      bind.exactQ = q;
    }

    const columns = rows(db, `${columnSelect} WHERE ${where.join(' AND ')} ORDER BY c.updated_at DESC, c.id DESC LIMIT 60`, bind);
    return { columns };
  }

  // GET /api/columns/cover?id=...
  if (request.method === 'GET' && route === 'cover') {
    const id = parseId(params.get('id'));
    const row = first(db, 'SELECT cover FROM creator_column WHERE id=?', id);
    if (!row?.cover) fail(404, '封面不可用。');
    return new Response(Buffer.from(row.cover, 'base64'), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=120', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // GET /api/columns/detail?id=... — 专栏详情与目录文章列表
  if (request.method === 'GET' && route === 'detail') {
    const id = parseId(params.get('id'));
    const column = first(db, `${columnSelect} WHERE c.id=:id`, { id, viewer });
    if (!column) fail(404, '专栏不存在。');
    const articles = rows(db, `SELECT p.id,p.body,p.posted,p.image IS NOT NULL AS hasImage,
      ci.position,ci.added_at AS addedAt,
      (SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id) AS likes,
      (SELECT COUNT(*) FROM feed_comment cm WHERE cm.post_id=p.id) AS comments
      FROM creator_column_item ci
      JOIN feed_post p ON p.id=ci.post_id
      WHERE ci.column_id=? AND p.scope='blog'
      ORDER BY ci.position ASC, ci.added_at ASC, p.id ASC`, id);

    // 附带首图预览 URL（优先 feed_image，其次 legacy p.image）
    if (articles.length) {
      const ids = articles.map(a => a.id);
      const imgs = rows(db, `SELECT id,post_id FROM feed_image WHERE post_id IN (${ids.map(() => '?').join(',')}) ORDER BY position,id`, ...ids);
      const firstImg = new Map();
      for (const row of imgs) if (!firstImg.has(row.post_id)) firstImg.set(row.post_id, '/api/feed/image?kind=post_img&id=' + row.id);
      for (const a of articles) {
        a.thumb = firstImg.get(a.id) ?? (a.hasImage ? '/api/feed/image?kind=post&id=' + a.id : null);
      }
    }

    const following = viewer ? Boolean(first(db, 'SELECT 1 FROM platform_follow pf JOIN platform_user u ON u.id=pf.followee WHERE pf.follower=? AND u.uid=?', viewer, column.uid)) : false;
    return { column: { ...column, following }, articles };
  }

  // 以下均为 POST 操作
  if (request.method !== 'POST' || !['columns', 'update', 'remove', 'items'].includes(route)) {
    fail(405, '不支持该操作。');
  }
  if (!viewer) fail(401, '请先登录平台账号。');
  if (request.headers.get('x-sjd-request') !== '1') fail(403, '请从本站页面操作。');

  return db.transaction(() => {
    // POST /api/columns — 创建专栏
    if (route === 'columns') {
      const count = first(db, 'SELECT COUNT(*) AS n FROM creator_column WHERE author=?', viewer).n;
      if (count >= 20) fail(409, '每位创作者最多创建 20 个专栏。');
      const title = cleanTitle(data?.title);
      const description = cleanDesc(data?.description);
      const cover = validateCover(data?.cover);
      const now = Date.now();
      const res = run(db, 'INSERT INTO creator_column(author,title,description,cover,created_at,updated_at) VALUES(?,?,?,?,?,?)',
        viewer, title, description, cover, now, now);
      return { id: Number(res.lastInsertRowid) };
    }

    // POST /api/columns/update — 编辑专栏
    if (route === 'update') {
      const id = parseId(data?.id);
      const col = first(db, 'SELECT * FROM creator_column WHERE id=? AND author=?', id, viewer);
      if (!col) fail(404, '专栏不存在或无权编辑。');
      const title = cleanTitle(data?.title);
      const description = cleanDesc(data?.description);
      const cover = data?.cover === undefined ? col.cover : validateCover(data.cover);
      run(db, 'UPDATE creator_column SET title=?,description=?,cover=?,updated_at=? WHERE id=?',
        title, description, cover, Date.now(), id);
      return { ok: true };
    }

    // POST /api/columns/remove — 删除专栏（不删除原文章）
    if (route === 'remove') {
      const id = parseId(data?.id);
      const res = run(db, 'DELETE FROM creator_column WHERE id=? AND author=?', id, viewer);
      if (!res.changes) fail(404, '专栏不存在或无权删除。');
      return { ok: true };
    }

    // POST /api/columns/items — 收录或移出文章
    const columnId = parseId(data?.columnId);
    const postId = parseId(data?.postId, '文章编号');
    const action = data?.action;
    const col = first(db, 'SELECT id FROM creator_column WHERE id=? AND author=?', columnId, viewer);
    if (!col) fail(404, '专栏不存在或无权管理。');

    if (action === 'add') {
      const post = first(db, "SELECT id FROM feed_post WHERE id=? AND author=? AND scope='blog'", postId, viewer);
      if (!post) fail(403, '只能将自己发布的公开博客文章加入专栏。');
      const maxPos = first(db, 'SELECT COALESCE(MAX(position),0) AS p FROM creator_column_item WHERE column_id=?', columnId).p;
      const now = Date.now();
      run(db, 'INSERT OR IGNORE INTO creator_column_item(column_id,post_id,position,added_at) VALUES(?,?,?,?)',
        columnId, postId, maxPos + 1, now);
      run(db, 'UPDATE creator_column SET updated_at=? WHERE id=?', now, columnId);
      return { ok: true };
    }

    if (action === 'remove') {
      run(db, 'DELETE FROM creator_column_item WHERE column_id=? AND post_id=?', columnId, postId);
      run(db, 'UPDATE creator_column SET updated_at=? WHERE id=?', Date.now(), columnId);
      return { ok: true };
    }

    fail(400, '未知专栏文章操作。');
  });
}
