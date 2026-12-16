const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const sql = (db, query, ...args) => db.prepare(query).bind(...args);
const first = (db, query, ...args) => sql(db, query, ...args).first();
const rows = (db, query, ...args) => sql(db, query, ...args).all().results;
const run = (db, query, ...args) => sql(db, query, ...args).run().meta;

const visible = `NOT EXISTS(SELECT 1 FROM ib_item x JOIN platform_user v ON v.id=:viewer JOIN platform_user a ON a.id=p.author WHERE x.kind='block' AND x.owner=v.uid AND x.target=a.uid) AND (p.scope='blog' OR p.author=:viewer OR EXISTS(
  SELECT 1 FROM platform_friend f WHERE f.accepted=1
  AND f.low=min(p.author,:viewer) AND f.high=max(p.author,:viewer)))`;

const levelExpr = `CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END`;

function segment(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) fail(400, '该内容编号无效。');
  return id;
}

function validateJpeg(image) {
  if (typeof image !== 'string' || image.length > 180000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    fail(400, '图片过大或格式无效。');
  }
  const bytes = Buffer.from(image, 'base64');
  if (bytes.length < 32 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
    fail(400, '请上传有效的 JPEG 图片。');
  }
}

function content(data, max, allowMulti = false) {
  const body = typeof data.body === 'string' ? data.body.trim() : '';
  const rawImages = allowMulti && Array.isArray(data.images)
    ? data.images
    : (data.image !== undefined && data.image !== null ? [data.image] : []);
  if (rawImages.length > (allowMulti ? 9 : 1)) fail(400, '最多只能上传 9 张图片。');
  if (body.length > max || (!body && !rawImages.length)) fail(400, '请填写文字或添加图片。');
  for (const img of rawImages) validateJpeg(img);
  return [body, rawImages];
}

export function pushNotification(db, recipient, actor, kind, targetId = null, snippet = '') {
  if (!recipient || !actor || recipient === actor) return;
  const text = String(snippet || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  run(db, `INSERT INTO user_notification(recipient,actor,kind,target_id,snippet,read,created_at)
    VALUES(?,?,?,?,?,0,?)`, recipient, actor, kind, targetId, text, Date.now());
}

function attachImages(db, posts) {
  if (!posts.length) return posts;
  const ids = posts.map(p => p.id);
  const placeholders = ids.map(() => '?').join(',');
  const extras = rows(db, `SELECT id,post_id FROM feed_image WHERE post_id IN (${placeholders}) ORDER BY position,id`, ...ids);
  const map = new Map();
  for (const row of extras) {
    if (!map.has(row.post_id)) map.set(row.post_id, []);
    map.get(row.post_id).push('/api/feed/image?kind=post_img&id=' + row.id);
  }
  const colRows = rows(db, `SELECT ci.post_id,c.id,c.title FROM creator_column_item ci
    JOIN creator_column c ON c.id=ci.column_id
    WHERE ci.post_id IN (${placeholders}) ORDER BY ci.added_at ASC`, ...ids);
  const colMap = new Map();
  for (const row of colRows) {
    if (!colMap.has(row.post_id)) colMap.set(row.post_id, []);
    colMap.get(row.post_id).push({ id: row.id, title: row.title });
  }
  for (const p of posts) {
    const imgs = map.get(p.id);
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

const postSelect = `SELECT p.id,p.scope,p.body,p.posted,p.image IS NOT NULL AS hasImage,
  p.author=:viewer AS mine,u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
  (SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id) AS likes,
  EXISTS(SELECT 1 FROM feed_like l WHERE l.post_id=p.id AND l.author=:viewer) AS liked,
  EXISTS(SELECT 1 FROM feed_bookmark b WHERE b.post_id=p.id AND b.author=:viewer) AS bookmarked,
  EXISTS(SELECT 1 FROM platform_follow pf WHERE pf.follower=:viewer AND pf.followee=p.author) AS following,
  (SELECT COUNT(*) FROM feed_comment c WHERE c.post_id=p.id) AS comments
  FROM feed_post p JOIN platform_user u ON u.id=p.author`;

export function feedApi(db, user, request, route, params, data) {
  const viewer = user?.id ?? null;

  // GET /api/feed — 支持 scope=blog|following|friends|bookmarks，q 搜索，author UID 过滤，sort=latest|hot
  if (request.method === 'GET' && route === 'feed') {
    const scope = params.get('scope') ?? 'blog';
    if (!['friends', 'blog', 'following', 'bookmarks', 'featured'].includes(scope)) fail(400, '请选择有效的动态频道。');
    if (['friends', 'following', 'bookmarks'].includes(scope) && !viewer) fail(401, '登录后查看该频道。');

    const q = (params.get('q') ?? '').trim();
    const authorUid = params.get('author');
    const sort = params.get('sort') === 'hot' ? 'hot' : 'latest';
    const before = params.has('before') ? segment(params.get('before')) : Number.MAX_SAFE_INTEGER;
    const offset = params.has('offset') ? Math.max(0, Math.min(1000, Number(params.get('offset')) || 0)) : 0;

    const where = [visible];
    const bind = { viewer };

    if (scope === 'featured') {
      where.push("p.scope='blog' AND EXISTS(SELECT 1 FROM plaza_post_meta pm WHERE pm.post_id=p.id AND pm.featured=1)");
      if (params.has('section')) {
        bind.sectionId = segment(params.get('section'));
        where.push('EXISTS(SELECT 1 FROM plaza_featured_assignment a WHERE a.post_id=p.id AND a.section_id=:sectionId)');
      }
    }
    if (authorUid) {
      const uidNum = Number(authorUid);
      if (!Number.isSafeInteger(uidNum) || uidNum < 1) fail(400, '用户 UID 无效。');
      where.push('u.uid=:authorUid');
      bind.authorUid = uidNum;
    } else if (scope === 'blog') {
      where.push("p.scope='blog'");
    } else if (scope === 'friends') {
      where.push("p.scope='friends'");
    } else if (scope === 'following') {
      where.push(`(p.author=:viewer OR EXISTS(SELECT 1 FROM platform_follow pf WHERE pf.follower=:viewer AND pf.followee=p.author))`);
    } else if (scope === 'bookmarks') {
      where.push(`EXISTS(SELECT 1 FROM feed_bookmark fb WHERE fb.post_id=p.id AND fb.author=:viewer)`);
    }

    if (q) {
      where.push(`(p.body LIKE :likeQ OR u.nickname LIKE :likeQ OR CAST(u.uid AS TEXT)=:exactQ)`);
      bind.likeQ = '%' + q.replace(/[%_]/g, '') + '%';
      bind.exactQ = q;
    }

    const publicFeed = scope === 'blog' && !authorUid;
    const pinned = `p.id IN (
      SELECT pm.post_id FROM plaza_post_meta pm JOIN feed_post pinned_post ON pinned_post.id=pm.post_id
      WHERE pm.pinned=1 AND pinned_post.scope='blog'
      ORDER BY pm.updated_at DESC, pm.post_id DESC LIMIT 3
    )`;
    const pinOrder = publicFeed ? `(${pinned}) DESC, ` : '';
    let orderClause = `ORDER BY ${pinOrder}p.id DESC LIMIT 21`;
    if (sort === 'hot') {
      orderClause = `ORDER BY ${pinOrder}((SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id)*2 + (SELECT COUNT(*) FROM feed_comment c WHERE c.post_id=p.id)) DESC, p.id DESC LIMIT 21 OFFSET :offset`;
      bind.offset = offset;
    } else if (scope === 'bookmarks') {
      where.push('p.id<:before');
      bind.before = before;
      orderClause = 'ORDER BY (SELECT fb.created_at FROM feed_bookmark fb WHERE fb.post_id=p.id AND fb.author=:viewer) DESC, p.id DESC LIMIT 21';
    } else {
      where.push('p.id<:before');
      if (publicFeed && params.has('before')) where.push(`NOT (${pinned})`);
      bind.before = before;
    }

    const posts = rows(db, `${postSelect} WHERE ${where.join(' AND ')} ${orderClause}`, bind);
    return {
      posts: attachImages(db, posts.slice(0, 20)), hasMore: posts.length > 20,
      ...(scope === 'featured' ? { sections: rows(db, 'SELECT id,name FROM plaza_featured_section ORDER BY id', {}) } : {}),
    };
  }

  // GET /api/feed/post?id=... — 单帖详情页
  if (request.method === 'GET' && route === 'post') {
    const id = segment(params.get('id'));
    const post = first(db, `${postSelect} WHERE p.id=:id AND ${visible}`, { id, viewer });
    if (!post) fail(404, '动态不存在或无权查看。');
    attachImages(db, [post]);
    return { post };
  }

  // GET /api/feed/search?q=... — 全站综合搜索（动态 + 用户）
  if (request.method === 'GET' && route === 'search') {
    const q = (params.get('q') ?? '').trim();
    if (!q) return { posts: [], users: [] };
    const likeQ = '%' + q.replace(/[%_]/g, '') + '%';
    const posts = rows(db, `${postSelect} WHERE ${visible}
      AND (p.body LIKE :likeQ OR u.nickname LIKE :likeQ OR CAST(u.uid AS TEXT)=:exactQ)
      ORDER BY p.id DESC LIMIT 20`, { viewer, likeQ, exactQ: q });
    const users = rows(db, `SELECT u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
      (SELECT COUNT(*) FROM platform_follow pf WHERE pf.followee=u.id) AS followersCount,
      EXISTS(SELECT 1 FROM platform_follow pf WHERE pf.follower=:viewer AND pf.followee=u.id) AS following
      FROM platform_user u
      WHERE u.nickname LIKE :likeQ OR CAST(u.uid AS TEXT)=:exactQ
      ORDER BY followersCount DESC, u.xp DESC LIMIT 12`, { viewer, likeQ, exactQ: q });
    return { posts: attachImages(db, posts), users };
  }

  // GET /api/feed/image?kind=post|comment|post_img&id=...
  if (request.method === 'GET' && route === 'image') {
    const id = segment(params.get('id'));
    const kind = params.get('kind');
    let row;
    if (kind === 'comment') {
      row = first(db, `SELECT c.image FROM feed_comment c JOIN feed_post p ON p.id=c.post_id WHERE c.id=:id AND ${visible}`, { id, viewer });
    } else if (kind === 'post_img') {
      row = first(db, `SELECT i.image FROM feed_image i JOIN feed_post p ON p.id=i.post_id WHERE i.id=:id AND ${visible}`, { id, viewer });
    } else {
      row = first(db, `SELECT p.image FROM feed_post p WHERE p.id=:id AND ${visible}`, { id, viewer });
    }
    if (!row?.image) fail(404, '图片不可用。');
    return new Response(Buffer.from(row.image, 'base64'), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  // GET /api/feed/comments?id=... — 支持楼中楼 parentId 与被回复人信息
  if (request.method === 'GET' && route === 'comments') {
    const id = segment(params.get('id'));
    if (!first(db, `SELECT 1 FROM feed_post p WHERE p.id=:id AND ${visible}`, { id, viewer })) fail(404, '动态不存在或不可见。');
    const before = params.has('before') ? segment(params.get('before')) : Number.MAX_SAFE_INTEGER;
    const comments = rows(db, `SELECT c.id,c.parent_id AS parentId,c.body,c.posted,c.image IS NOT NULL AS hasImage,
      c.author=:viewer AS mine,u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
      pu.uid AS replyToUid,pu.nickname AS replyToNickname
      FROM feed_comment c
      JOIN platform_user u ON u.id=c.author
      LEFT JOIN feed_comment pc ON pc.id=c.parent_id
      LEFT JOIN platform_user pu ON pu.id=pc.author
      WHERE c.post_id=:id AND c.id<:before
      ORDER BY c.id DESC LIMIT 41`, { id, before, viewer });
    return { comments: comments.slice(0, 40), hasMore: comments.length > 40 };
  }

  // GET /api/feed/notifications
  if (request.method === 'GET' && route === 'notifications') {
    if (!viewer) return { unread: 0, spaceUnread: 0, friendUnread: 0, notifications: [] };
    const unread = first(db, 'SELECT COUNT(*) AS n FROM user_notification WHERE recipient=? AND read=0', viewer).n;
    const spaceUnread = first(db, "SELECT COUNT(*) AS n FROM user_notification WHERE recipient=? AND read=0 AND kind IN ('like','comment','reply','follow')", viewer).n;
    const friendUnread = first(db, "SELECT COUNT(*) AS n FROM user_notification WHERE recipient=? AND read=0 AND kind IN ('friend_req','friend_ok')", viewer).n;
    const groups = first(db,`SELECT COUNT(*) AS n FROM chat_group_member m WHERE m.user_id=?
        AND EXISTS(SELECT 1 FROM chat_group_msg g WHERE g.group_id=m.group_id AND g.id>m.last_read_id AND g.sender<>m.user_id)`,viewer).n;
    const invitations = first(db,'SELECT COUNT(*) AS n FROM chat_group_invite WHERE user_id=?',viewer).n;
    const direct = first(db,`SELECT COUNT(*) AS n FROM user_notification n JOIN platform_user u ON u.id=n.actor
      WHERE n.recipient=? AND n.kind='dm' AND n.read=0 AND n.target_id=u.uid
       AND EXISTS(SELECT 1 FROM platform_friend f WHERE f.accepted=1
         AND ((f.low=n.recipient AND f.high=n.actor) OR (f.high=n.recipient AND f.low=n.actor)))`,viewer).n;
    if (params.get('count') === '1') return { unread, spaceUnread, friendUnread, groups, invitations, direct };
    const category = params.get('category');
    const catFilter = category === 'space'
      ? " AND n.kind IN ('like','comment','reply','follow')"
      : category === 'friend'
        ? " AND n.kind IN ('friend_req','friend_ok')"
        : '';
    const list = rows(db, `SELECT n.id,n.kind,n.target_id AS targetId,n.snippet,n.read,n.created_at AS createdAt,
      u.uid AS actorUid,u.nickname AS actorNickname,u.avatar IS NOT NULL AS actorHasAvatar
      FROM user_notification n JOIN platform_user u ON u.id=n.actor
      WHERE n.recipient=?${catFilter} ORDER BY n.id DESC LIMIT 60`, viewer);
    return { unread, spaceUnread, friendUnread, groups, invitations, notifications: list };
  }

  // 以下均为 POST 操作
  if (request.method !== 'POST' || !['feed', 'comments', 'like', 'bookmark', 'remove', 'follow', 'notifications/read'].includes(route)) {
    fail(405, '不支持该操作。');
  }
  if (!viewer) fail(401, '请先登录平台账号。');
  if (request.headers.get('x-sjd-request') !== '1') fail(403, '请从本站页面操作。');

  return db.transaction(() => {
    if (route === 'notifications/read') {
      if (data?.id !== undefined) {
        run(db, 'UPDATE user_notification SET read=1 WHERE id=? AND recipient=?', segment(data.id), viewer);
      } else if (data?.category === 'space') {
        run(db, "UPDATE user_notification SET read=1 WHERE recipient=? AND read=0 AND kind IN ('like','comment','reply','follow')", viewer);
      } else if (data?.category === 'friend') {
        run(db, "UPDATE user_notification SET read=1 WHERE recipient=? AND read=0 AND kind IN ('friend_req','friend_ok')", viewer);
      } else {
        run(db, 'UPDATE user_notification SET read=1 WHERE recipient=? AND read=0', viewer);
      }
      return { unread: first(db, 'SELECT COUNT(*) AS n FROM user_notification WHERE recipient=? AND read=0', viewer).n };
    }

    if (route === 'follow') {
      const uid = Number(data?.uid);
      if (!Number.isSafeInteger(uid) || uid < 1) fail(400, '请输入有效的用户 UID。');
      const target = first(db, 'SELECT id FROM platform_user WHERE uid=?', uid);
      if (!target) fail(404, '找不到该用户。');
      if (target.id === viewer) fail(400, '不能关注自己。');
      const want = Boolean(data?.following);
      if (want) {
        const res = run(db, 'INSERT OR IGNORE INTO platform_follow(follower,followee,created_at) VALUES(?,?,?)', viewer, target.id, Date.now());
        if (res.changes) pushNotification(db, target.id, viewer, 'follow', user.uid ?? null, '');
      } else {
        run(db, 'DELETE FROM platform_follow WHERE follower=? AND followee=?', viewer, target.id);
      }
      const followersCount = first(db, 'SELECT COUNT(*) AS n FROM platform_follow WHERE followee=?', target.id).n;
      return { following: want, followersCount };
    }

    if (route === 'feed') {
      const { scope } = data;
      if (!['friends', 'blog'].includes(scope)) fail(400, '请选择发布范围。');
      const [body, images] = content(data, 3000, true);
      const now = Date.now();
      if (first(db, 'SELECT 1 FROM feed_post WHERE author=? AND posted>? LIMIT 1', viewer, now - 3000)) {
        fail(429, '发布太快，请稍后重试。');
      }
      // 第一张图同时写入 legacy p.image 以兼容既有测试及接口，多图全部写入 feed_image
      const result = run(db, 'INSERT INTO feed_post(author,scope,body,image,posted) VALUES(?,?,?,?,?)',
        viewer, scope, body, images[0] ?? null, now);
      const postId = Number(result.lastInsertRowid);
      images.forEach((img, idx) => {
        run(db, 'INSERT INTO feed_image(post_id,position,image) VALUES(?,?,?)', postId, idx, img);
      });
      if (scope === 'blog' && data.columnId !== undefined && data.columnId !== null && data.columnId !== '') {
        const colId = segment(data.columnId);
        const col = first(db, 'SELECT id FROM creator_column WHERE id=? AND author=?', colId, viewer);
        if (!col) fail(403, '所选专栏不存在或不属于你。');
        const maxPos = first(db, 'SELECT COALESCE(MAX(position),0) AS p FROM creator_column_item WHERE column_id=?', colId).p;
        run(db, 'INSERT OR IGNORE INTO creator_column_item(column_id,post_id,position,added_at) VALUES(?,?,?,?)', colId, postId, maxPos + 1, now);
        run(db, 'UPDATE creator_column SET updated_at=? WHERE id=?', now, colId);
      }
      return { id: postId };
    }

    const id = segment(data.id);
    const post = first(db, `SELECT p.id,p.author,p.body FROM feed_post p WHERE p.id=:id AND ${visible}`, { id, viewer });
    if (!post) fail(404, '动态不存在或不可见。');

    if (route === 'like') {
      if (typeof data.liked !== 'boolean') fail(400, '点赞状态无效。');
      if (data.liked) {
        const res = run(db, 'INSERT OR IGNORE INTO feed_like VALUES(?,?)', id, viewer);
        if (res.changes) pushNotification(db, post.author, viewer, 'like', id, post.body);
      } else {
        run(db, 'DELETE FROM feed_like WHERE post_id=? AND author=?', id, viewer);
      }
      return { likes: first(db, 'SELECT count(*) AS n FROM feed_like WHERE post_id=?', id).n };
    }

    if (route === 'bookmark') {
      if (typeof data.bookmarked !== 'boolean') fail(400, '收藏状态无效。');
      if (data.bookmarked) {
        run(db, 'INSERT OR IGNORE INTO feed_bookmark(post_id,author,created_at) VALUES(?,?,?)', id, viewer, Date.now());
      } else {
        run(db, 'DELETE FROM feed_bookmark WHERE post_id=? AND author=?', id, viewer);
      }
      return { bookmarked: data.bookmarked };
    }

    if (route === 'remove') {
      const result = data.commentId === undefined
        ? run(db, 'DELETE FROM feed_post WHERE id=? AND author=?', id, viewer)
        : run(db, 'DELETE FROM feed_comment WHERE post_id=? AND id=? AND author=?', id, segment(data.commentId), viewer);
      if (!result.changes) fail(403, '只能删除自己发布的内容。');
      return {};
    }

    // route === 'comments' — 支持楼中楼 parentId
    const [body, images] = content(data, 1000, false);
    const now = Date.now();
    if (first(db, 'SELECT 1 FROM feed_comment WHERE author=? AND posted>? LIMIT 1', viewer, now - 1500)) {
      fail(429, '评论太快，请稍后重试。');
    }
    let parentId = null;
    let parentComment = null;
    if (data.parentId !== undefined && data.parentId !== null && data.parentId !== '') {
      parentId = segment(data.parentId);
      parentComment = first(db, 'SELECT id,author FROM feed_comment WHERE id=? AND post_id=?', parentId, id);
      if (!parentComment) fail(404, '被回复的评论不存在。');
    }
    run(db, 'INSERT INTO feed_comment(post_id,parent_id,author,body,image,posted) VALUES(?,?,?,?,?,?)',
      id, parentId, viewer, body, images[0] ?? null, now);
    const notified = new Set([viewer]);
    if (parentComment) {
      pushNotification(db, parentComment.author, viewer, 'reply', id, body || '[图片]');
      notified.add(parentComment.author);
      if (post.author !== parentComment.author) {
        pushNotification(db, post.author, viewer, 'comment', id, body || '[图片]');
        notified.add(post.author);
      }
    } else {
      pushNotification(db, post.author, viewer, 'comment', id, body || '[图片]');
      notified.add(post.author);
    }
    // 解析评论中的 @好友 并发送提醒
    if (body.includes('@')) {
      const myFriends = rows(db, `SELECT u.id,u.nickname FROM platform_friend f
        JOIN platform_user u ON u.id=CASE WHEN f.low=? THEN f.high ELSE f.low END
        WHERE f.accepted=1 AND (f.low=? OR f.high=?)`, viewer, viewer, viewer);
      for (const fr of myFriends) {
        if (notified.has(fr.id) || !fr.nickname) continue;
        if (body.includes('@' + fr.nickname)) {
          // 若是朋友圈动态，确保被 @ 的好友也能看到该动态
          const canSee = first(db, `SELECT 1 FROM feed_post p WHERE p.id=:id AND ${visible}`, { id, viewer: fr.id });
          if (canSee) {
            pushNotification(db, fr.id, viewer, 'reply', id, '在评论中 @了你：' + body);
            notified.add(fr.id);
          }
        }
      }
    }
    return {};
  });
}
