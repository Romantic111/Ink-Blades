// 阶段 3 公开广场增强接口：话题聚合、转发、举报、元信息聚合、DIY 体检查重与逐条批注
import { platformIdentity } from './platform.mjs';
import { awardCommunityXp, maybeGrantReviewerMedal } from './diy-xp.mjs';

const STRENGTH_STANCES = new Set(['weak', 'balanced', 'strong', 'op']);

// 内置常见官方三国杀武将与经典技能词典，供 DIY 撞名与机制检索参考
const OFFICIAL_GENERALS = [
  '曹操', '司马懿', '夏侯惇', '张辽', '许褚', '郭嘉', '甄姬', '典韦', '夏侯渊', '曹仁', '曹丕', '张郃', '徐晃', '邓艾', '钟会', '曹植', '于禁', '乐进', '李典', '荀彧', '荀攸', '贾诩', '郭淮', '曹休', '曹真', '曹彰', '郝昭', '王异', '辛宪英', '羊祜', '司马昭', '司马师',
  '刘备', '关羽', '张飞', '诸葛亮', '赵云', '马超', '黄月英', '黄忠', '魏延', '庞统', '姜维', '法正', '徐庶', '关平', '马谡', '廖化', '简雍', '糜竺', '刘禅', '刘封', '张苞', '关兴', '王平', '费祎', '蒋琬',
  '孙权', '甘宁', '吕蒙', '黄盖', '周瑜', '大乔', '陆逊', '孙尚香', '周泰', '孙坚', '太史慈', '鲁肃', '张昭', '张纮', '凌统', '徐盛', '朱然', '朱桓', '陆抗', '诸葛瑾', '诸葛恪', '步练师', '孙策', '小乔', '吴国太',
  '华佗', '吕布', '貂蝉', '袁绍', '颜良', '文丑', '董卓', '贾诩', '庞德', '张角', '于吉', '左慈', '蔡文姬', '孟获', '祝融', '袁术', '公孙瓒', '陈宫', '高顺', '李儒', '华雄', '卢植', '皇甫嵩', '刘焉', '张鲁',
  '神关羽', '神吕蒙', '神周瑜', '神诸葛亮', '神曹操', '神吕布', '神赵云', '神司马懿', '神陆逊', '神刘备', '神张辽', '神甘宁', '神郭嘉', '神荀彧', '神太史慈', '神孙策', '神姜维', '神马超',
];

const OFFICIAL_SKILLS = [
  '奸雄', '护驾', '反馈', '鬼才', '刚烈', '突袭', '裸衣', '天妒', '遗计', '倾国', '洛神', '驱虎', '节命', '行殇', '放逐', '颂威', '巧变', '断粮', '屯田', '凿险', '排异', '权计', '自立', '落英', '酒诗', '节钺', '镇军', '镇骨',
  '仁德', '激将', '武圣', '咆哮', '观星', '空城', '龙胆', '马术', '铁骑', '集智', '奇才', '烈弓', '狂骨', '连环', '涅槃', '挑衅', '志继', '无言', '举荐', '恩怨', '眩惑', '享乐', '放权', '若愚', '绝境', '龙魂',
  '制衡', '救援', '奇袭', '克己', '苦肉', '英姿', '反间', '国色', '流离', '谦逊', '连营', '结姻', '枭姬', '激昂', '魂姿', '英魂', '天香', '红颜', '不屈', '奋威', '好施', '缔盟', '直谏', '固政', '旋风', '破军', '疑城', '安恤', '追忆', '甘露', '补益', '协穆', '纳蛮', '清忠',
  '急救', '青囊', '无双', '离间', '闭月', '乱击', '血裔', '双雄', '酒池', '肉林', '崩坏', '暴虐', '完杀', '乱武', '帷幕', '雷击', '鬼道', '黄天', '蛊惑', '化身', '新生', '悲歌', '断肠', '祸水', '倾城', '义从', '明策', '智迟', '陷阵', '禁酒', '绝策', '灭计', '焚城', '恃勇', '耀武', '图射', '立牧',
  '武魂', '涉猎', '攻心', '琴音', '业炎', '七星', '狂风', '大雾', '归心', '飞影', '狂暴', '无谋', '无前', '神愤', '忍戒', '拜印', '极略', '连破', '军略', '摧克', '绽火', '龙印', '结营', '夺锐', '止啼', '魄袭', '劫营', '慧识', '天翊', '佐定', '定汉', '天算', '天佐', '灵策',
];

function summarizeStrength(db, postId, viewer) {
  const counts = { weak: 0, balanced: 0, strong: 0, op: 0 };
  const statRows = rows(
    db,
    'SELECT stance, COUNT(*) AS n FROM post_strength_vote WHERE post_id=? GROUP BY stance',
    postId,
  );
  for (const r of statRows) {
    if (STRENGTH_STANCES.has(r.stance)) {
      counts[r.stance] = Number(r.n || 0);
    }
  }
  const total = counts.weak + counts.balanced + counts.strong + counts.op;
  let viewerStance = null;
  if (viewer) {
    const mine = first(
      db,
      'SELECT stance FROM post_strength_vote WHERE post_id=? AND user_id=?',
      postId,
      viewer,
    );
    if (mine?.stance && STRENGTH_STANCES.has(mine.stance)) {
      viewerStance = mine.stance;
    }
  }
  return { ...counts, total, viewerStance };
}

function serializeSkillNote(r) {
  return {
    id: Number(r.id),
    postId: Number(r.postId ?? r.post_id),
    skillIndex: Number(r.skillIndex ?? r.skill_index ?? 0),
    skillName: String(r.skillName ?? r.skill_name ?? ''),
    body: String(r.body ?? ''),
    adopted: Boolean(r.adopted),
    createdAt: Number(r.createdAt ?? r.created_at ?? 0),
    authorUid: Number(r.authorUid ?? r.uid ?? 0),
    authorNickname: String(r.authorNickname ?? r.nickname ?? ''),
    authorHasAvatar: Boolean(r.authorHasAvatar ?? r.hasAvatar),
  };
}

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

    // GET /api/plaza/diy-check?terms=...&q=... — DIY 武将名与技能名撞名查重（只读检索）
    if (request.method === 'GET' && route === 'diy-check') {
      if (!viewer) fail(401, '请先登录平台账号。', 'UNAUTHORIZED');
      const rawList = [
        ...(params.get('terms') ?? '').split(','),
        params.get('q') ?? '',
      ];
      const terms = [];
      const seenTerm = new Set();
      for (const raw of rawList) {
        const clean = raw.trim().replace(/[%_]/g, '');
        const len = Array.from(clean).length;
        if (len < 1 || len > 24 || seenTerm.has(clean)) continue;
        seenTerm.add(clean);
        terms.push(clean);
        if (terms.length >= 6) break;
      }

      if (!terms.length) {
        return jsonResponse({
          ok: true,
          terms: [],
          matches: { official: [], archive: [], library: [], portfolio: [] },
          totalMatches: 0,
        });
      }

      // 1. 检索内置官方武将与技能名
      const official = [];
      const seenOfficial = new Set();
      for (const term of terms) {
        for (const name of OFFICIAL_GENERALS) {
          if (name.includes(term) || term.includes(name)) {
            const key = `general:${name}`;
            if (!seenOfficial.has(key)) {
              seenOfficial.add(key);
              official.push({ kind: 'general', name, exact: name === term });
            }
          }
        }
        for (const name of OFFICIAL_SKILLS) {
          if (name.includes(term) || term.includes(name)) {
            const key = `skill:${name}`;
            if (!seenOfficial.has(key)) {
              seenOfficial.add(key);
              official.push({ kind: 'skill', name, exact: name === term });
            }
          }
        }
      }
      official.sort((a, b) => Number(b.exact) - Number(a.exact));
      const officialOut = official.slice(0, 8);

      // 2. 构造 SQL LIKE 条件，分别检索荣誉殿堂、设计库与作品集
      const likeArgs = terms.map((t) => `%${t}%`);
      const archiveCond = terms.map(() => '(e.work_title LIKE ? OR e.summary LIKE ?)').join(' OR ');
      const archiveBind = likeArgs.flatMap((l) => [l, l]);
      const archiveOut = rows(
        db,
        `SELECT e.id, e.work_title AS title, e.author_name AS author, e.author_uid AS authorUid,
          e.score, s.name AS seasonName
        FROM contest_archive_entry e
        LEFT JOIN contest_season s ON s.id = e.season_id
        WHERE ${archiveCond}
        ORDER BY e.id DESC
        LIMIT 8`,
        ...archiveBind,
      ).map((r) => ({
        id: Number(r.id),
        title: r.title,
        author: r.author || '',
        authorUid: r.authorUid ? Number(r.authorUid) : null,
        seasonName: r.seasonName || '',
        score: r.score || '',
      }));

      const libCond = terms.map(() => '(i.title LIKE ? OR i.body LIKE ?)').join(' OR ');
      const libraryOut = rows(
        db,
        `SELECT i.id, i.title, i.owner AS ownerUid, COALESCE(u.nickname, '') AS author
        FROM ib_item i
        LEFT JOIN platform_user u ON u.uid = i.owner
        WHERE i.kind = 'work' AND (${libCond})
        ORDER BY i.updated DESC
        LIMIT 8`,
        ...archiveBind,
      ).map((r) => ({
        id: Number(r.id),
        title: r.title || '',
        author: r.author || '',
        ownerUid: Number(r.ownerUid || 0) || null,
      }));

      const portCond = terms.map(() => '(c.title LIKE ? OR c.general_name LIKE ? OR c.skills LIKE ?)').join(' OR ');
      const portBind = likeArgs.flatMap((l) => [l, l, l]);
      const portfolioOut = rows(
        db,
        `SELECT c.id, COALESCE(NULLIF(c.general_name, ''), c.title) AS title, c.faction, u.nickname AS author, u.uid AS authorUid
        FROM user_portfolio_card c
        JOIN platform_user u ON u.id = c.user_id
        WHERE ${portCond}
        ORDER BY c.id DESC
        LIMIT 8`,
        ...portBind,
      ).map((r) => ({
        id: Number(r.id),
        title: r.title || '',
        faction: r.faction || '',
        author: r.author || '',
        authorUid: Number(r.authorUid || 0) || null,
      }));

      const totalMatches = officialOut.length + archiveOut.length + libraryOut.length + portfolioOut.length;
      return jsonResponse({
        ok: true,
        terms,
        matches: {
          official: officialOut,
          archive: archiveOut,
          library: libraryOut,
          portfolio: portfolioOut,
        },
        totalMatches,
      });
    }

    // GET /api/plaza/diy-meta?postIds=1,2,3 — 批量加载强度快评与技能逐条批注
    if (request.method === 'GET' && route === 'diy-meta') {
      const rawIds = (params.get('postIds') ?? params.get('ids') ?? '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isSafeInteger(n) && n >= 1);
      const ids = [...new Set(rawIds)].slice(0, 50);
      if (!ids.length) {
        return jsonResponse({ ok: true, byPost: {} });
      }
      const placeholders = ids.map(() => '?').join(',');
      const visiblePosts = rows(
        db,
        `SELECT p.id FROM feed_post p
        WHERE p.id IN (${placeholders})
          AND (p.scope='blog' OR p.author=? OR EXISTS(
            SELECT 1 FROM platform_friend f WHERE f.accepted=1
            AND f.low=min(p.author,?) AND f.high=max(p.author,?)))`,
        ...ids,
        viewer,
        viewer,
        viewer,
      );
      const visibleIds = visiblePosts.map((r) => Number(r.id));
      const byPost = {};
      if (!visibleIds.length) {
        return jsonResponse({ ok: true, byPost });
      }

      const vPlaceholders = visibleIds.map(() => '?').join(',');
      for (const pid of visibleIds) {
        byPost[String(pid)] = {
          strength: { weak: 0, balanced: 0, strong: 0, op: 0, total: 0, viewerStance: null },
          skillNotes: [],
        };
      }

      const voteRows = rows(
        db,
        `SELECT post_id AS postId, stance, COUNT(*) AS n
        FROM post_strength_vote
        WHERE post_id IN (${vPlaceholders})
        GROUP BY post_id, stance`,
        ...visibleIds,
      );
      for (const r of voteRows) {
        const entry = byPost[String(r.postId)];
        if (!entry || !STRENGTH_STANCES.has(r.stance)) continue;
        entry.strength[r.stance] = Number(r.n || 0);
        entry.strength.total += Number(r.n || 0);
      }

      if (viewer) {
        const myVotes = rows(
          db,
          `SELECT post_id AS postId, stance
          FROM post_strength_vote
          WHERE user_id=? AND post_id IN (${vPlaceholders})`,
          viewer,
          ...visibleIds,
        );
        for (const r of myVotes) {
          const entry = byPost[String(r.postId)];
          if (entry && STRENGTH_STANCES.has(r.stance)) {
            entry.strength.viewerStance = r.stance;
          }
        }
      }

      const noteRows = rows(
        db,
        `SELECT n.id, n.post_id AS postId, n.skill_index AS skillIndex, n.skill_name AS skillName,
          n.body, n.adopted, n.created_at AS createdAt,
          u.uid AS authorUid, u.nickname AS authorNickname, u.avatar IS NOT NULL AS authorHasAvatar
        FROM post_skill_note n
        JOIN platform_user u ON u.id = n.author_id
        WHERE n.post_id IN (${vPlaceholders})
        ORDER BY n.adopted DESC, n.skill_index ASC, n.id ASC`,
        ...visibleIds,
      );
      for (const r of noteRows) {
        const entry = byPost[String(r.postId)];
        if (entry) {
          entry.skillNotes.push(serializeSkillNote(r));
        }
      }

      return jsonResponse({ ok: true, byPost });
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

    // POST /api/plaza/strength-vote — DIY 强度体感投票（再次点击同立场可取消）
    if (route === 'strength-vote') {
      const postId = parsePositiveInt(body.postId, '动态编号');
      const stance = typeof body.stance === 'string' ? body.stance.trim() : '';
      if (stance !== '' && !STRENGTH_STANCES.has(stance)) {
        fail(400, '强度立场参数无效。', 'INVALID_STANCE');
      }
      const post = first(db, `SELECT id FROM feed_post p WHERE p.id=:id AND ${VISIBLE_SQL}`, { id: postId, viewer });
      if (!post) fail(404, '动态不存在或无权操作。', 'POST_NOT_FOUND');

      const now = Date.now();
      return db.transaction(() => {
        const existing = first(
          db,
          'SELECT stance FROM post_strength_vote WHERE post_id=? AND user_id=?',
          postId,
          viewer,
        );
        if (!stance || existing?.stance === stance) {
          run(db, 'DELETE FROM post_strength_vote WHERE post_id=? AND user_id=?', postId, viewer);
        } else {
          run(
            db,
            `INSERT INTO post_strength_vote(post_id, user_id, stance, created_at)
             VALUES(?, ?, ?, ?)
             ON CONFLICT(post_id, user_id) DO UPDATE SET stance=excluded.stance, created_at=excluded.created_at`,
            postId,
            viewer,
            stance,
            now,
          );
        }
        return jsonResponse({ ok: true, postId, strength: summarizeStrength(db, postId, viewer) });
      });
    }

    // POST /api/plaza/skill-note — 发布技能逐条批注并通知作者
    if (route === 'skill-note') {
      const postId = parsePositiveInt(body.postId, '动态编号');
      const skillIndex = Number(body.skillIndex);
      if (!Number.isSafeInteger(skillIndex) || skillIndex < 0 || skillIndex > 20) {
        fail(400, '技能序号无效。', 'INVALID_SKILL_INDEX');
      }
      const skillName = typeof body.skillName === 'string' ? body.skillName.trim() : '';
      const noteBody = typeof body.body === 'string' ? body.body.trim() : '';
      const nameLen = Array.from(skillName).length;
      const bodyLen = Array.from(noteBody).length;
      if (nameLen < 1 || nameLen > 24 || BAD_CHARS.test(skillName)) {
        fail(400, '技能名称需为 1–24 字。', 'INVALID_SKILL_NAME');
      }
      if (bodyLen < 2 || bodyLen > 300 || BAD_CHARS.test(noteBody)) {
        fail(400, '批注内容需为 2–300 字。', 'INVALID_NOTE_BODY');
      }

      const post = first(
        db,
        `SELECT id, author FROM feed_post p WHERE p.id=:id AND ${VISIBLE_SQL}`,
        { id: postId, viewer },
      );
      if (!post) fail(404, '动态不存在或无权批注。', 'POST_NOT_FOUND');

      const now = Date.now();
      return db.transaction(() => {
        const res = run(
          db,
          `INSERT INTO post_skill_note(post_id, skill_index, skill_name, author_id, body, adopted, created_at)
           VALUES(?, ?, ?, ?, ?, 0, ?)`,
          postId,
          skillIndex,
          skillName,
          viewer,
          noteBody,
          now,
        );
        const noteId = Number(res.lastInsertRowid);
        if (post.author !== viewer) {
          run(
            db,
            `INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at)
             VALUES(?, 'system', ?, ?, 'plaza', ?, 0, ?)`,
            post.author,
            `${user.nickname} 批注了你的技能【${skillName}】`,
            Array.from(noteBody).slice(0, 80).join(''),
            String(postId),
            now,
          );
        }
        const created = first(
          db,
          `SELECT n.id, n.post_id AS postId, n.skill_index AS skillIndex, n.skill_name AS skillName,
            n.body, n.adopted, n.created_at AS createdAt,
            u.uid AS authorUid, u.nickname AS authorNickname, u.avatar IS NOT NULL AS authorHasAvatar
          FROM post_skill_note n
          JOIN platform_user u ON u.id = n.author_id
          WHERE n.id = ?`,
          noteId,
        );
        return jsonResponse({ ok: true, note: serializeSkillNote(created) });
      });
    }

    // POST /api/plaza/skill-note/adopt — 帖子作者采纳批注（+15 XP，满 5 次授予「审稿达人」勋章）
    if (route === 'skill-note/adopt') {
      const noteId = parsePositiveInt(body.noteId, '批注编号');
      const note = first(
        db,
        `SELECT n.id, n.post_id AS postId, n.skill_name AS skillName, n.author_id AS authorId,
          n.body, n.adopted, p.author AS postAuthor
        FROM post_skill_note n
        JOIN feed_post p ON p.id = n.post_id
        WHERE n.id = ?`,
        noteId,
      );
      if (!note) fail(404, '技能批注不存在。', 'NOTE_NOT_FOUND');
      if (note.postAuthor !== viewer) fail(403, '仅原作作者可采纳技能批注。', 'FORBIDDEN');
      if (note.authorId === note.postAuthor) fail(400, '不能采纳自己发布的批注。', 'CANNOT_ADOPT_SELF');

      const now = Date.now();
      return db.transaction(() => {
        let xpAwarded = 0;
        let medalGranted = false;
        if (!note.adopted) {
          run(
            db,
            'UPDATE post_skill_note SET adopted=1, adopted_at=? WHERE id=? AND adopted=0',
            now,
            noteId,
          );
          const xpRes = awardCommunityXp(db, {
            userId: note.authorId,
            kind: 'note_adopted',
            refKey: String(noteId),
            xp: 15,
            now,
          });
          xpAwarded = xpRes.xp;
          medalGranted = maybeGrantReviewerMedal(db, note.authorId, now);
          run(
            db,
            `INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at)
             VALUES(?, 'system', ?, ?, 'plaza', ?, 0, ?)`,
            note.authorId,
            xpAwarded > 0
              ? `你的技能批注被作者采纳（+${xpAwarded} XP）`
              : '你的技能批注被作者采纳',
            `技能【${note.skillName}】：${Array.from(note.body).slice(0, 60).join('')}`,
            String(note.postId),
            now,
          );
        }
        return jsonResponse({ ok: true, noteId, adopted: true, xpAwarded, medalGranted });
      });
    }

    // POST /api/plaza/skill-note/delete — 删除技能批注（批注作者、原帖作者或管理员/版主）
    if (route === 'skill-note/delete') {
      const noteId = parsePositiveInt(body.noteId, '批注编号');
      const note = first(
        db,
        `SELECT n.id, n.post_id AS postId, n.author_id AS authorId, p.author AS postAuthor
        FROM post_skill_note n
        JOIN feed_post p ON p.id = n.post_id
        WHERE n.id = ?`,
        noteId,
      );
      if (!note) fail(404, '技能批注不存在。', 'NOTE_NOT_FOUND');
      const isModOrAdmin = user.role === 'admin' || Boolean(user.isModerator);
      if (note.authorId !== viewer && note.postAuthor !== viewer && !isModOrAdmin) {
        fail(403, '无权删除该技能批注。', 'FORBIDDEN');
      }
      run(db, 'DELETE FROM post_skill_note WHERE id=?', noteId);
      return jsonResponse({ ok: true, noteId });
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
