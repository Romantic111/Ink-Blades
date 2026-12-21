// 平台扩展接口模块：账号安全与设备、无手机/邮箱密码找回、统一通知中心、全局搜索、个人作品集与勋章、多届赛事档案、全站公告与管理后台
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { hashPlatformPassword, isPlatformPassword, isQQ, platformIdentity } from './platform.mjs';
import { botSettings, validateBotSettings } from './ai-bot.mjs';

const derive = promisify(scrypt);
const digestHex = (value) => createHash('sha256').update(value).digest('hex');
const LEVEL_EXPR = 'CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END';
const BAD_CHARS = /[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;
const FACTIONS = new Set(['魏', '蜀', '吴', '群', '神', '晋']);
const MEDAL_TIERS = new Set(['gold', 'silver', 'bronze', 'judge', 'featured', 'special']);
const SEASON_STATUSES = new Set(['upcoming', 'active', 'archived']);
const ANNOUNCEMENT_LEVELS = new Set(['info', 'warning', 'contest']);
const MAX_PINNED_POSTS = 3;
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const RECOVERY_THROTTLE = new Map();

function randomCodeGroup(length) {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return out;
}

const generateRecoveryCodeText = () =>
  `INK-${randomCodeGroup(4)}-${randomCodeGroup(4)}-${randomCodeGroup(4)}`;

const generateResetTokenText = () => `RST-${randomCodeGroup(4)}-${randomCodeGroup(4)}`;

const maskRecoveryHint = (code) => `INK-****-****-${code.slice(-4)}`;
const maskResetHint = (code) => `RST-****-${code.slice(-4)}`;
const normalizeSecretCode = (raw) => String(raw || '').replace(/[\s-]+/g, '').toUpperCase();

async function hashSecretCode(rawCode) {
  const normalized = normalizeSecretCode(rawCode);
  const salt = randomBytes(16).toString('hex');
  const derived = await derive(normalized, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}

async function verifySecretCode(rawCode, storedHash) {
  const [salt, expectedHex] = String(storedHash || '').split(':');
  if (!salt || !expectedHex) return false;
  const normalized = normalizeSecretCode(rawCode);
  if (!normalized) return false;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = await derive(normalized, salt, 64);
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

function getRecoveryThrottleKey(request, qq) {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = (typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : '') || 'local';
  return `${ip}:${qq}`;
}

function assertRecoveryThrottle(key) {
  const now = Date.now();
  const entry = RECOVERY_THROTTLE.get(key);
  if (!entry) return;
  if (entry.resetAt <= now) {
    RECOVERY_THROTTLE.delete(key);
    return;
  }
  if (entry.count >= 8) {
    fail(429, '密码找回尝试过于频繁，请 10 分钟后再试。', 'TOO_MANY_ATTEMPTS');
  }
}

function recordRecoveryFailure(key) {
  const now = Date.now();
  if (RECOVERY_THROTTLE.size > 500) {
    for (const [k, v] of RECOVERY_THROTTLE.entries()) {
      if (v.resetAt <= now) RECOVERY_THROTTLE.delete(k);
    }
  }
  const cur = RECOVERY_THROTTLE.get(key);
  if (!cur || cur.resetAt <= now) {
    RECOVERY_THROTTLE.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    cur.count += 1;
  }
}

function resolveModeratableTarget(db, actor, uid, actionLabel = '执行此操作') {
  const target = first(
    db,
    `SELECT id, uid, qq, nickname, organizer,
      EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=platform_user.id) AS isModerator
    FROM platform_user WHERE uid=?`,
    uid,
  );
  if (!target) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');
  if (target.id === actor.id || target.organizer) {
    fail(403, `不能对版主或本人账号${actionLabel}。`, 'CANNOT_MODERATE_ADMIN');
  }
  if (!isOwner(actor) && target.isModerator) {
    fail(403, `管理员不能对版主或其他管理员${actionLabel}。`, 'CANNOT_MODERATE_MODERATOR');
  }
  return target;
}

const isOwner = (user) => user?.role === 'admin';
const canModerate = (user) => isOwner(user) || Boolean(user?.isModerator);

function countPinnedPublicPosts(db) {
  return Number(
    first(
      db,
      "SELECT COUNT(*) AS n FROM plaza_post_meta pm JOIN feed_post fp ON fp.id=pm.post_id WHERE pm.pinned=1 AND fp.scope='blog'",
    )?.n || 0,
  );
}

class ExpansionHttpError extends Error {
  constructor(status, message, code = 'EXPANSION_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, message, code) {
  throw new ExpansionHttpError(status, message, code);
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

async function readJsonBody(request, maxBytes = 600_000) {
  const text = await request.text();
  if (text.length > maxBytes) {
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
    if (err instanceof ExpansionHttpError) throw err;
    fail(400, '请求体 JSON 解析失败。', 'INVALID_JSON');
  }
}

function extractRawSessionSecret(request) {
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1];
  if (bearer) return bearer.toLowerCase();
  return request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-sjd-session=([0-9a-f]{64})(?:;|$)/)?.[1] ?? null;
}

function detectClientDevice(request) {
  const ua = String(request.headers.get('user-agent') || '');
  const isTauri = /tauri|ink-?blades/i.test(ua) || Boolean(request.headers.get('authorization'));
  const isAndroid = /android/i.test(ua);
  const platform = isTauri ? (isAndroid ? 'android' : /windows|win32|win64|edg/i.test(ua) ? 'windows' : 'desktop') : 'web';
  let label = '浏览器网页端';
  if (isAndroid) label = 'Android 客户端';
  else if (ua.includes('Edg/')) label = 'Windows / Edge';
  else if (ua.includes('Chrome/')) label = 'Chrome 浏览器';
  else if (ua.includes('Firefox/')) label = 'Firefox 浏览器';
  else if (/windows/i.test(ua)) label = 'Windows 桌面端';
  else if (/macintosh|mac os/i.test(ua)) label = 'macOS 浏览器';
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = (typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : '') || '';
  return { label, platform, ip: ip.slice(0, 64) };
}

/** 记录/刷新当前会话对应的设备摘要 */
export function touchSessionMeta(db, request, user) {
  try {
    if (!user?.id) return;
    const secret = extractRawSessionSecret(request);
    if (!secret) return;
    const digest = digestHex(secret);
    const exists = first(db, 'SELECT digest FROM platform_session WHERE digest=? AND user_id=?', digest, user.id);
    if (!exists) return;
    const dev = detectClientDevice(request);
    const now = Date.now();
    run(
      db,
      `INSERT INTO platform_session_meta(digest, user_id, device_label, platform, ip, created_at, last_seen_at)
      VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(digest) DO UPDATE SET
        device_label=excluded.device_label,
        platform=excluded.platform,
        ip=CASE WHEN excluded.ip<>'' THEN excluded.ip ELSE platform_session_meta.ip END,
        last_seen_at=excluded.last_seen_at`,
      digest,
      user.id,
      dev.label,
      dev.platform,
      dev.ip,
      now,
      now,
    );
  } catch {
    // 会话元数据写入异常不影响主流程
  }
}

const MODERATED_WRITE_PATHS = new Set([
  '/api/platform/chat',
  '/api/groups/messages',
  '/api/community/messages',
  '/api/feed',
  '/api/feed/comments',
  '/api/plaza/repost',
  '/api/plaza/topics/bind',
  '/api/portfolio/templates',
  '/api/portfolio/cards',
]);

/** 写接口禁言与封禁拦截中间件（仅拦被处罚用户的发帖/发言写请求） */
export async function checkModerationGuard(db, request, env, pathname) {
  if (request.method !== 'POST' || !MODERATED_WRITE_PATHS.has(pathname)) {
    return null;
  }
  const user = await platformIdentity(request, env);
  if (!user) return null;
  const mod = first(db, 'SELECT muted_until AS mutedUntil, banned, reason FROM user_moderation WHERE user_id=?', user.id);
  if (!mod) return null;
  if (mod.banned) {
    return jsonResponse(
      {
        error: mod.reason ? `当前账号已被封禁：${mod.reason}` : '当前账号已被封禁，暂无法发表内容。',
        code: 'ACCOUNT_BANNED',
      },
      403,
    );
  }
  const now = Date.now();
  if (Number(mod.mutedUntil) > now) {
    const untilText = new Date(Number(mod.mutedUntil)).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    return jsonResponse(
      {
        error: `当前账号禁言中（至 ${untilText}）${mod.reason ? `：${mod.reason}` : ''}`,
        code: 'USER_MUTED',
      },
      403,
    );
  }
  return null;
}

function summarizeMediaSnippet(raw) {
  return String(raw || '')
    .replace(/^\[\[quote:[^\]]+\]\]\r?\n?/, '')
    .replace(/\[\[img:\d+:[^\]]+\]\]/g, '[图片]')
    .replace(/\[\[file:\d+:([^\]:]+):\d+\]\]/g, (_m, n) => `[文件] ${n}`)
    .replace(/\s+/g, ' ')
    .trim();
}

function buildUnifiedNotificationCenter(db, user, filter = 'all') {
  const items = [];

  // 1) 社交互动 & 好友通知 (user_notification)
  const socialRows = rows(
    db,
    `SELECT n.id, n.kind, n.target_id AS targetId, n.snippet, n.read, n.created_at AS createdAt,
      u.nickname AS actorName, u.uid AS actorUid
    FROM user_notification n
    JOIN platform_user u ON u.id=n.actor
    WHERE n.recipient=?
    ORDER BY n.id DESC LIMIT 60`,
    user.id,
  );
  let socialUnread = 0;
  let friendUnread = 0;
  for (const r of socialRows) {
    const isFriend = r.kind === 'friend_req' || r.kind === 'friend_ok';
    const isRead = Boolean(r.read);
    if (!isRead) {
      if (isFriend) friendUnread += 1;
      else if (['like', 'comment', 'reply', 'follow'].includes(r.kind)) socialUnread += 1;
    }
    if (r.kind === 'dm') continue;
    const titleMap = {
      like: '赞了你的动态',
      comment: '评论了你的动态',
      reply: '回复了你的评论',
      follow: '关注了你',
      friend_req: '发来好友申请',
      friend_ok: '已通过你的好友申请',
    };
    items.push({
      id: Number(r.id),
      sourceType: 'user_notification',
      category: isFriend ? 'friend' : 'social',
      kind: r.kind,
      title: `${r.actorName} ${titleMap[r.kind] || '发来互动'}`,
      actorName: r.actorName,
      actorUid: Number(r.actorUid),
      snippet: r.snippet || '',
      read: isRead,
      createdAt: Number(r.createdAt),
      linkTab: isFriend ? 'contacts' : 'plaza',
      linkTarget: r.targetId ? String(r.targetId) : '',
    });
  }

  // 2) 聊天 @提及 (chat_mention)
  const mentionRows = rows(
    db,
    `SELECT mn.id, mn.scope, mn.channel_id AS channelId, mn.msg_id AS msgId, mn.created_at AS createdAt, mn.read_at AS readAt,
      u.nickname AS actorName, u.uid AS actorUid, g.name AS groupName
    FROM chat_mention mn
    JOIN platform_user u ON u.id=mn.sender_id
    LEFT JOIN chat_group g ON mn.scope='group' AND g.id=mn.channel_id
    WHERE mn.recipient_id=?
    ORDER BY mn.id DESC LIMIT 40`,
    user.id,
  );
  let mentionUnread = 0;
  for (const m of mentionRows) {
    const isRead = m.readAt !== null && m.readAt !== undefined;
    if (!isRead) mentionUnread += 1;
    const channelLabel = m.scope === 'group' ? `群聊「${m.groupName || `#${m.channelId}`}」` : '公共聊天室';
    items.push({
      id: Number(m.id),
      sourceType: 'chat_mention',
      category: 'mention',
      kind: 'mention',
      title: `${m.actorName} 在${channelLabel} @了你`,
      actorName: m.actorName,
      actorUid: Number(m.actorUid),
      snippet: channelLabel,
      read: isRead,
      createdAt: Number(m.createdAt),
      linkTab: 'messages',
      linkTarget: m.scope === 'group' ? `group:${m.channelId}` : 'public:0',
    });
  }

  // 3) 队伍邀请 (contest_invite)
  const inviteRows = rows(
    db,
    `SELECT ci.team_id AS teamId, t.name AS teamName, u.nickname AS captainName, u.uid AS captainUid
    FROM contest_invite ci
    JOIN contest_team t ON t.id=ci.team_id
    JOIN platform_user u ON u.id=t.captain
    WHERE ci.user_id=?`,
    user.id,
  );
  for (const inv of inviteRows) {
    friendUnread += 1;
    items.push({
      id: Number(inv.teamId),
      sourceType: 'contest_invite',
      category: 'friend',
      kind: 'team_invite',
      title: `${inv.captainName} 邀请你加入队伍「${inv.teamName}」`,
      actorName: inv.captainName,
      actorUid: Number(inv.captainUid),
      snippet: '前往赛事中心 → 报名与队伍处理',
      read: false,
      createdAt: Date.now(),
      linkTab: 'contest',
      linkTarget: 'teams',
    });
  }

  // 4) 系统与赛事、授勋通知 (system_notification)
  const sysRows = rows(
    db,
    `SELECT id, kind, title, snippet, link_tab AS linkTab, link_target AS linkTarget, read, created_at AS createdAt
    FROM system_notification
    WHERE recipient_id=?
    ORDER BY id DESC LIMIT 40`,
    user.id,
  );
  let systemUnread = 0;
  for (const s of sysRows) {
    const isRead = Boolean(s.read);
    if (!isRead) systemUnread += 1;
    items.push({
      id: Number(s.id),
      sourceType: 'system_notification',
      category: 'system',
      kind: s.kind,
      title: s.title,
      actorName: 'Ink & Blades',
      actorUid: null,
      snippet: s.snippet || '',
      read: isRead,
      createdAt: Number(s.createdAt),
      linkTab: s.linkTab || '',
      linkTarget: s.linkTarget || '',
    });
  }

  items.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  const filtered = filter === 'all' ? items : items.filter((item) => item.category === filter);
  return {
    items: filtered.slice(0, 80),
    counts: {
      totalUnread: socialUnread + mentionUnread + friendUnread + systemUnread,
      socialUnread,
      mentionUnread,
      friendUnread,
      systemUnread,
    },
  };
}

export function profileMedals(db, targetUser) {
  const medalRows = rows(
    db,
    `SELECT id, code, label, tier, season_name AS seasonName, reason, created_at AS createdAt
    FROM user_medal
    WHERE user_id=?
    ORDER BY created_at DESC, id DESC`,
    targetUser.id,
  );
  const medals = medalRows.map((m) => ({
    id: Number(m.id),
    code: m.code,
    label: m.label,
    tier: m.tier,
    seasonName: m.seasonName,
    reason: m.reason,
    createdAt: Number(m.createdAt),
  }));

  if (targetUser.organizer && !medals.some((m) => m.code === 'role-admin')) {
    medals.unshift({
      id: -1,
      code: 'role-admin',
      label: '版主',
      tier: 'special',
      seasonName: 'Ink & Blades',
      reason: '平台创立与社区版主',
      createdAt: 0,
    });
  } else if (targetUser.isModerator && !medals.some((m) => m.code === 'role-moderator')) {
    medals.unshift({
      id: -3,
      code: 'role-moderator',
      label: '社区管理员',
      tier: 'featured',
      seasonName: 'Ink & Blades',
      reason: '版主任命的社区秩序维护管理员',
      createdAt: 0,
    });
  } else if (targetUser.role === 'judge' && !medals.some((m) => m.code === 'role-judge')) {
    medals.unshift({
      id: -2,
      code: 'role-judge',
      label: '特邀评委',
      tier: 'judge',
      seasonName: '第二届 · 三角D行动',
      reason: '赛事评审委员会成员',
      createdAt: 0,
    });
  }

  return medals;
}

export function profileArchiveWorks(db, targetUser, includeUnbound = false) {
  return rows(db,`SELECT e.id,s.name AS seasonName,e.rank_label AS rankLabel,e.award_title AS awardTitle,
    e.work_title AS workTitle,e.score FROM contest_archive_entry e JOIN contest_season s ON s.id=e.season_id
    WHERE e.author_uid=? OR (? AND e.author_uid IS NULL AND e.author_name=?)
    ORDER BY e.id DESC`,Number(targetUser.uid),Number(includeUnbound),targetUser.nickname);
}

function buildPortfolioPayload(db, targetUser) {
  const medals = profileMedals(db, targetUser);
  const contestHistory = [];
  const memberTeam = first(
    db,
    `SELECT t.name AS teamName, m.operator, a.role AS accountRole, gp.cash, gp.cell
    FROM contest_member m
    JOIN contest_team t ON t.id=m.team_id
    LEFT JOIN account a ON a.token=COALESCE((SELECT legacy_token FROM platform_user WHERE id=?), ?)
    LEFT JOIN game_player gp ON gp.token=COALESCE((SELECT legacy_token FROM platform_user WHERE id=?), ?)
    WHERE m.user_id=?`,
    targetUser.id,
    targetUser.id,
    targetUser.id,
    targetUser.id,
    targetUser.id,
  );
  if (memberTeam) {
    contestHistory.push({
      seasonName: '第二届 · 三角D行动',
      teamName: memberTeam.teamName,
      operator: memberTeam.operator,
      status: memberTeam.cell ? `局内位置 ${memberTeam.cell}` : '已组建参赛小队',
      cash: Number(memberTeam.cash || 0),
    });
  } else {
    const reg = first(db, 'SELECT team, operator, status FROM registration WHERE qq=?', targetUser.qq);
    if (reg) {
      contestHistory.push({
        seasonName: '第二届 · 三角D行动',
        teamName: reg.team || '单人/待组队',
        operator: reg.operator || '未定干员',
        status: reg.status === 'approved' ? '报名已审核通过' : '报名登记中',
        cash: 0,
      });
    }
  }

  const archiveMatches = profileArchiveWorks(db,targetUser,true);
  for (const a of archiveMatches) {
    const labelParts = [a.rankLabel, a.awardTitle].filter(Boolean);
    contestHistory.push({
      seasonName: a.seasonName,
      teamName: labelParts.join(' · ') || '荣誉殿堂',
      operator: a.workTitle,
      status: a.score ? `总分 ${a.score}` : '已收录历届档案馆',
      cash: 0,
    });
  }

  const cardRows = rows(
    db,
    `SELECT id, title, general_name AS generalName, faction, hp, skills, notes, tags,
      season_label AS seasonLabel, image IS NOT NULL AS hasImage, post_id AS postId,
      created_at AS createdAt, updated_at AS updatedAt
    FROM user_portfolio_card
    WHERE user_id=?
    ORDER BY updated_at DESC, id DESC`,
    targetUser.id,
  );

  return {
    owner: {
      uid: Number(targetUser.uid),
      nickname: targetUser.nickname,
      hasAvatar: Boolean(targetUser.hasAvatar),
      role: targetUser.role,
      level: targetUser.level,
    },
    medals,
    contestHistory,
    cards: cardRows.map((c) => ({
      id: Number(c.id),
      title: c.title,
      generalName: c.generalName,
      faction: c.faction,
      hp: c.hp,
      skills: c.skills,
      notes: c.notes,
      tags: c.tags,
      seasonLabel: c.seasonLabel,
      hasImage: Boolean(c.hasImage),
      imageUrl: c.hasImage ? `/api/portfolio/card-image/${c.id}?v=${c.updatedAt}` : null,
      postId: c.postId ? Number(c.postId) : null,
      createdAt: Number(c.createdAt),
      updatedAt: Number(c.updatedAt),
    })),
  };
}

const BAD_MULTILINE_CHARS = /(?![\n\r\t])\p{Cc}|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;

function safeCleanText(val, maxLen) {
  if (typeof val !== 'string') return '';
  const cleaned = val.trim();
  if (BAD_CHARS.test(cleaned)) return '';
  return Array.from(cleaned).slice(0, maxLen).join('');
}

function safeCleanMultilineText(val, maxLen) {
  if (typeof val !== 'string') return '';
  const cleaned = val.replace(/\r\n?/g, '\n').trim();
  if (BAD_MULTILINE_CHARS.test(cleaned)) return '';
  return Array.from(cleaned).slice(0, maxLen).join('');
}

function parseLegacyArchiveSkills(summary) {
  const text = safeCleanMultilineText(summary || '', 3000);
  if (!text) return [];
  const items = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim().replace(/^技能[一二三四五六七八九十\d]+[：:]\s*/, '');
    if (!line) continue;
    const match = line.match(/^【([^】]+)】\s*(.*)$/) || line.match(/^[《〖「]([^》〗」]+)[》〗」]\s*(.*)$/);
    if (match) {
      items.push({
        name: safeCleanText(match[1], 40),
        desc: safeCleanMultilineText(match[2], 1500),
      });
    } else {
      items.push({ name: '', desc: safeCleanMultilineText(line, 1500) });
    }
  }
  return items.filter((s) => s.name || s.desc);
}

function normalizeArchiveSkills(rawSkills) {
  if (!Array.isArray(rawSkills)) return [];
  return rawSkills
    .slice(0, 12)
    .map((item) => ({
      name: safeCleanText(item?.name || '', 40),
      desc: safeCleanMultilineText(item?.desc || '', 1500),
    }))
    .filter((s) => s.name || s.desc);
}

function serializeSkillsSummary(skills) {
  return Array.from(
    skills.map((s) => (s.name ? `【${s.name}】${s.desc}` : s.desc)).join('\n'),
  )
    .slice(0, 3000)
    .join('');
}

function resolveEntrySkills(skillsJson, summary) {
  if (typeof skillsJson === 'string' && skillsJson.trim()) {
    try {
      const parsed = JSON.parse(skillsJson);
      if (Array.isArray(parsed)) return normalizeArchiveSkills(parsed);
    } catch {
      // 解析失败时回退至文本解析
    }
  }
  return parseLegacyArchiveSkills(summary);
}

function normalizeArchiveHp(raw) {
  const cleaned = safeCleanText(raw || '', 16);
  if (!cleaned) return '';
  const match = cleaned.match(/^([^/\\]+)\s*[/\\]\s*([^/\\]+)$/);
  if (match && match[1].trim() === match[2].trim()) {
    return match[1].trim();
  }
  return cleaned;
}

export async function platformExpansionApi(db, request, env, url) {
  try {
    const pathname = url.pathname;
    const params = url.searchParams;

    // 公开读取：作品集卡片插画（须合法 ID）
    if (request.method === 'GET' && pathname.startsWith('/api/portfolio/card-image/')) {
      const id = parsePositiveInt(pathname.slice('/api/portfolio/card-image/'.length), '作品卡片编号');
      const row = first(db, 'SELECT image FROM user_portfolio_card WHERE id=?', id);
      if (!row?.image) fail(404, '卡片插画不存在。', 'CARD_IMAGE_NOT_FOUND');
      const match = String(row.image).match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) fail(404, '插画格式无效。', 'CARD_IMAGE_INVALID');
      const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      return new Response(Buffer.from(match[2], 'base64'), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // 公开/半公开：全站公告 & 历届赛事
    if (request.method === 'GET' && pathname === '/api/announcements') {
      const list = rows(
        db,
        `SELECT a.id, a.title, a.body, a.level, a.created_at AS createdAt, u.nickname AS authorName
        FROM site_announcement a
        JOIN platform_user u ON u.id=a.author_id
        WHERE a.active=1
        ORDER BY a.id DESC LIMIT 5`,
      );
      return jsonResponse({
        announcements: list.map((a) => ({
          id: Number(a.id),
          title: a.title,
          body: a.body,
          level: a.level,
          authorName: a.authorName,
          createdAt: Number(a.createdAt),
        })),
      });
    }

    if (request.method === 'GET' && pathname === '/api/seasons/leaderboard') {
      const seasonRows = rows(
        db,
        'SELECT id, slug, name, status FROM contest_season ORDER BY id ASC',
      );
      const entryRows = rows(
        db,
        `SELECT e.id, e.season_id AS seasonId, s.slug AS seasonSlug, s.name AS seasonName,
          s.status AS seasonStatus, e.rank_label AS rankLabel, e.award_title AS awardTitle,
          e.author_name AS authorName, e.author_uid AS authorUid, e.work_title AS workTitle,
          e.score, u.nickname AS userNickname
        FROM contest_archive_entry e
        JOIN contest_season s ON s.id = e.season_id
        LEFT JOIN platform_user u ON u.uid = e.author_uid
        ORDER BY e.id ASC`,
      );

      // 优先使用绑定的平台 UID 归并同一设计师，兼容历史未绑定 UID 的同昵称作品
      const normName = (v) => String(v || '').trim().toLowerCase();
      const nameToUid = new Map();
      for (const row of entryRows) {
        const uid = row.authorUid ? Number(row.authorUid) : null;
        if (!uid) continue;
        const rawAuthor = String(row.authorName || '').trim();
        const nick = String(row.userNickname || '').trim();
        if (nick && nick !== '待补充' && !nameToUid.has(normName(nick))) {
          nameToUid.set(normName(nick), uid);
        }
        if (rawAuthor && rawAuthor !== '待补充' && !nameToUid.has(normName(rawAuthor))) {
          nameToUid.set(normName(rawAuthor), uid);
        }
      }

      let unattributedCount = 0;
      const buckets = new Map();
      for (const row of entryRows) {
        const rawAuthor = String(row.authorName || '').trim();
        if (!rawAuthor || rawAuthor === '待补充') {
          unattributedCount += 1;
          continue;
        }
        const directUid = row.authorUid ? Number(row.authorUid) : null;
        const resolvedUid = directUid || nameToUid.get(normName(rawAuthor)) || null;
        const key = resolvedUid ? `uid:${resolvedUid}` : `name:${normName(rawAuthor)}`;

        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            authorName: String(row.userNickname || '').trim() || rawAuthor,
            authorUid: resolvedUid,
            firstEntryId: Number(row.id),
            seasonMap: new Map(),
            works: [],
          };
          buckets.set(key, bucket);
        } else if (resolvedUid && !bucket.authorUid) {
          bucket.authorUid = resolvedUid;
          if (row.userNickname) bucket.authorName = String(row.userNickname).trim();
        }

        const seasonId = Number(row.seasonId);
        let seasonStat = bucket.seasonMap.get(seasonId);
        if (!seasonStat) {
          seasonStat = {
            seasonId,
            seasonName: row.seasonName,
            seasonStatus: row.seasonStatus,
            count: 0,
          };
          bucket.seasonMap.set(seasonId, seasonStat);
        }
        seasonStat.count += 1;
        bucket.works.push({
          id: Number(row.id),
          seasonId,
          seasonName: row.seasonName,
          round: String(row.awardTitle || '').trim(),
          rankLabel: String(row.rankLabel || '').trim(),
          workTitle: String(row.workTitle || '').trim(),
          score: String(row.score || '').trim(),
        });
      }

      const sorted = Array.from(buckets.values())
        .map((b) => {
          const seasons = Array.from(b.seasonMap.values()).sort((a, c) => a.seasonId - c.seasonId);
          return {
            authorName: b.authorName,
            authorUid: b.authorUid,
            firstEntryId: b.firstEntryId,
            totalCount: b.works.length,
            seasonCount: seasons.length,
            seasons,
            works: b.works,
          };
        })
        .sort((a, b) => {
          if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
          if (b.seasonCount !== a.seasonCount) return b.seasonCount - a.seasonCount;
          return a.firstEntryId - b.firstEntryId;
        });

      // 标准并列排名（同次数同名词，下一名顺延）
      const leaderboard = sorted.map((item, idx) => {
        const rank = idx === 0
          ? 1
          : (item.totalCount === sorted[idx - 1].totalCount ? undefined : idx + 1);
        return { item, rank };
      });
      for (let i = 1; i < leaderboard.length; i += 1) {
        if (leaderboard[i].rank === undefined) {
          leaderboard[i].rank = leaderboard[i - 1].rank;
        }
      }

      return jsonResponse({
        totalEntries: entryRows.length,
        countedEntries: entryRows.length - unattributedCount,
        unattributedCount,
        totalDesigners: leaderboard.length,
        totalSeasons: seasonRows.length,
        leaderboard: leaderboard.map(({ item, rank }) => ({
          rank,
          authorName: item.authorName,
          authorUid: item.authorUid,
          totalCount: item.totalCount,
          seasonCount: item.seasonCount,
          seasons: item.seasons,
          works: item.works,
        })),
      });
    }

    if (request.method === 'GET' && pathname === '/api/seasons') {
      const list = rows(
        db,
        `SELECT s.id, s.slug, s.name, s.subtitle, s.theme, s.status, s.start_date AS startDate,
          s.end_date AS endDate, s.champion_summary AS championSummary, s.rules_summary AS rulesSummary,
          (SELECT COUNT(*) FROM contest_archive_entry e WHERE e.season_id=s.id) AS archiveCount
        FROM contest_season s
        ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END, s.id DESC`,
      );
      return jsonResponse({
        seasons: list.map((s) => ({
          id: Number(s.id),
          slug: s.slug,
          name: s.name,
          subtitle: s.subtitle,
          theme: s.theme,
          status: s.status,
          startDate: s.startDate,
          endDate: s.endDate,
          championSummary: s.championSummary,
          rulesSummary: s.rulesSummary,
          archiveCount: Number(s.archiveCount || 0),
        })),
      });
    }

    if (request.method === 'GET' && /^\/api\/seasons\/[0-9]+\/archives$/.test(pathname)) {
      const seasonId = parsePositiveInt(pathname.split('/')[3], '赛事届数编号');
      const season = first(
        db,
        `SELECT id, slug, name, subtitle, theme, status, start_date AS startDate,
          end_date AS endDate, champion_summary AS championSummary, rules_summary AS rulesSummary
        FROM contest_season WHERE id=?`,
        seasonId,
      );
      if (!season) fail(404, '对应赛事不存在。', 'SEASON_NOT_FOUND');
      const entries = rows(
        db,
        `SELECT id, rank_label AS rankLabel, award_title AS awardTitle, author_name AS authorName,
          author_uid AS authorUid, work_title AS workTitle, title, hp, faction, summary,
          skills_json AS skillsJson, score, created_at AS createdAt
        FROM contest_archive_entry
        WHERE season_id=?
        ORDER BY id ASC`,
        seasonId,
      );
      return jsonResponse({
        season: {
          id: Number(season.id),
          slug: season.slug,
          name: season.name,
          subtitle: season.subtitle,
          theme: season.theme,
          status: season.status,
          startDate: season.startDate,
          endDate: season.endDate,
          championSummary: season.championSummary,
          rulesSummary: season.rulesSummary,
        },
        entries: entries.map((e) => ({
          id: Number(e.id),
          rankLabel: e.rankLabel,
          awardTitle: e.awardTitle,
          authorName: e.authorName,
          authorUid: e.authorUid ? Number(e.authorUid) : null,
          workTitle: e.workTitle,
          title: e.title || '',
          hp: normalizeArchiveHp(e.hp || ''),
          faction: e.faction,
          summary: e.summary,
          skills: resolveEntrySkills(e.skillsJson, e.summary),
          score: e.score,
          createdAt: Number(e.createdAt),
        })),
      });
    }

    // POST /api/account/recover — 无需登录态，凭恢复码或 15 分钟重置码重置密码
    if (request.method === 'POST' && pathname === '/api/account/recover') {
      if (request.headers.get('x-sjd-request') !== '1') {
        fail(403, '请从客户端或本站页面操作。', 'FORBIDDEN_HEADER');
      }
      const body = await readJsonBody(request);
      const qq = String(body.qq || '').trim();
      const rawCode = String(body.code || '').trim();
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!isQQ(qq)) fail(400, '请输入正确的 QQ 号。', 'INVALID_QQ');
      if (normalizeSecretCode(rawCode).length < 8) {
        fail(400, '请输入完整的账号恢复码或重置码。', 'INVALID_RECOVERY_CODE');
      }
      if (!isPlatformPassword(newPassword)) {
        fail(400, '新密码须为 8–128 位字符。', 'INVALID_PASSWORD');
      }

      const throttleKey = getRecoveryThrottleKey(request, qq);
      assertRecoveryThrottle(throttleKey);

      const targetUser = first(db, 'SELECT id, uid, qq, nickname FROM platform_user WHERE qq=?', qq);
      if (!targetUser) {
        recordRecoveryFailure(throttleKey);
        fail(401, '账号或校验码无效，请核对后重试。', 'INVALID_RECOVERY_CREDENTIAL');
      }
      const mod = first(db, 'SELECT banned FROM user_moderation WHERE user_id=?', targetUser.id);
      if (mod?.banned) {
        fail(403, '当前账号已被封禁，暂无法重置密码，请联系版主。', 'ACCOUNT_BANNED');
      }

      const now = Date.now();
      let matchedMethod = null;
      let matchedTokenId = null;
      let matchedRecoveryHash = null;

      // 优先检查版主/管理员签发的 15 分钟临时重置码
      const activeTokens = rows(
        db,
        `SELECT id, code_hash AS codeHash
        FROM platform_password_reset_token
        WHERE user_id=? AND used_at IS NULL AND expires_at>?
        ORDER BY id DESC LIMIT 3`,
        targetUser.id,
        now,
      );
      for (const tok of activeTokens) {
        if (await verifySecretCode(rawCode, tok.codeHash)) {
          matchedMethod = 'reset_token';
          matchedTokenId = Number(tok.id);
          break;
        }
      }

      // 其次检查用户自助保存的一次性恢复码
      if (!matchedMethod) {
        const recRow = first(db, 'SELECT code_hash AS codeHash FROM platform_recovery_code WHERE user_id=?', targetUser.id);
        if (recRow && (await verifySecretCode(rawCode, recRow.codeHash))) {
          matchedMethod = 'recovery_code';
          matchedRecoveryHash = recRow.codeHash;
        }
      }

      if (!matchedMethod) {
        recordRecoveryFailure(throttleKey);
        fail(401, '恢复码或重置码无效、已过期或已使用。', 'INVALID_RECOVERY_CREDENTIAL');
      }

      const nextPasswordHash = await hashPlatformPassword(newPassword);
      let newRecoveryCode = null;
      let nextHint = null;
      let nextRecHash = null;
      if (matchedMethod === 'recovery_code') {
        newRecoveryCode = generateRecoveryCodeText();
        nextHint = maskRecoveryHint(newRecoveryCode);
        nextRecHash = await hashSecretCode(newRecoveryCode);
      }

      db.transaction(() => {
        if (matchedMethod === 'reset_token') {
          const used = run(
            db,
            'UPDATE platform_password_reset_token SET used_at=? WHERE id=? AND used_at IS NULL',
            now,
            matchedTokenId,
          );
          if (!used.changes) {
            fail(409, '该重置码已被使用，请重新向版主或管理员申请。', 'TOKEN_ALREADY_USED');
          }
        } else {
          const rotated = run(
            db,
            'UPDATE platform_recovery_code SET code_hash=?, code_hint=?, rotated_at=? WHERE user_id=? AND code_hash=?',
            nextRecHash,
            nextHint,
            now,
            targetUser.id,
            matchedRecoveryHash,
          );
          if (!rotated.changes) {
            fail(409, '该恢复码已使用或已更换，请重新核对。', 'RECOVERY_CODE_CHANGED');
          }
        }
        run(db, 'UPDATE platform_user SET password_hash=? WHERE id=?', nextPasswordHash, targetUser.id);
        run(db, 'DELETE FROM platform_session WHERE user_id=?', targetUser.id);
        run(
          db,
          'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
          targetUser.id,
          'system',
          matchedMethod === 'reset_token' ? '已通过临时重置码重置密码' : '已通过恢复码重置密码',
          '所有已登录设备已全部下线；如非本人操作，请尽快修改密码并轮换恢复码。',
          'settings',
          '',
          now,
        );
      });

      RECOVERY_THROTTLE.delete(throttleKey);
      return jsonResponse({
        ok: true,
        method: matchedMethod,
        newRecoveryCode,
        hint: nextHint,
      });
    }

    // 以下全部需要登录态
    const user = await platformIdentity(request, env);
    if (!user) fail(401, '请先登录平台账号。', 'UNAUTHORIZED');
    touchSessionMeta(db, request, user);

    // 1) 账号安全与设备管理
    if (request.method === 'GET' && pathname === '/api/account/sessions') {
      const currentSecret = extractRawSessionSecret(request);
      const currentDigest = currentSecret ? digestHex(currentSecret) : '';
      const now = Date.now();
      const sessRows = rows(
        db,
        `SELECT s.digest, s.expires, m.device_label AS deviceLabel, m.platform, m.ip,
          m.created_at AS createdAt, m.last_seen_at AS lastSeenAt
        FROM platform_session s
        LEFT JOIN platform_session_meta m ON m.digest=s.digest
        WHERE s.user_id=? AND s.expires>?
        ORDER BY COALESCE(m.last_seen_at, s.expires) DESC`,
        user.id,
        now,
      );
      return jsonResponse({
        sessions: sessRows.map((r) => ({
          digest: r.digest,
          deviceLabel: r.deviceLabel || '网页 / 客户端会话',
          platform: r.platform || 'web',
          ip: r.ip || '',
          createdAt: Number(r.createdAt || now),
          lastSeenAt: Number(r.lastSeenAt || now),
          expires: Number(r.expires),
          isCurrent: r.digest === currentDigest,
        })),
      });
    }

    if (request.method === 'GET' && pathname === '/api/account/recovery-code') {
      const row = first(
        db,
        'SELECT code_hint AS hint, created_at AS createdAt, rotated_at AS rotatedAt FROM platform_recovery_code WHERE user_id=?',
        user.id,
      );
      return jsonResponse({
        enabled: Boolean(row),
        hint: row?.hint || '',
        createdAt: row ? Number(row.createdAt) : null,
        rotatedAt: row ? Number(row.rotatedAt) : null,
      });
    }

    if (request.method === 'GET' && pathname === '/api/notifications/center') {
      const filter = ['all', 'social', 'mention', 'friend', 'system'].includes(params.get('filter'))
        ? params.get('filter')
        : 'all';
      return jsonResponse(buildUnifiedNotificationCenter(db, user, filter));
    }

    if (request.method === 'GET' && pathname === '/api/search') {
      const q = String(params.get('q') || '').trim();
      const type = ['all', 'users', 'posts', 'columns', 'chat', 'works'].includes(params.get('type'))
        ? params.get('type')
        : 'all';
      const topic = String(params.get('topic') || '').trim();
      const faction = String(params.get('faction') || '').trim();
      const season = String(params.get('season') || '').trim();

      const likeQ = q ? `%${q}%` : '';

      const users = type === 'all' || type === 'users'
        ? rows(
            db,
            `SELECT uid, nickname, avatar IS NOT NULL AS hasAvatar, ${LEVEL_EXPR} AS level,
              CASE WHEN organizer=1 THEN 'admin' ELSE 'member' END AS role
            FROM platform_user u
            WHERE (?='' OR nickname LIKE ? OR CAST(uid AS TEXT) LIKE ?)
            ORDER BY xp DESC, uid ASC LIMIT 12`,
            q,
            likeQ,
            likeQ,
          ).map((r) => ({
            uid: Number(r.uid),
            nickname: r.nickname,
            hasAvatar: Boolean(r.hasAvatar),
            level: Number(r.level),
            role: r.role,
          }))
        : [];

      let posts = [];
      if (type === 'all' || type === 'posts') {
        const postConds = [
          `(p.scope='blog' OR p.author=? OR EXISTS(SELECT 1 FROM platform_friend f WHERE f.accepted=1 AND f.low=min(p.author,?) AND f.high=max(p.author,?)))`,
        ];
        const postArgs = [user.id, user.id, user.id];
        if (q) {
          postConds.push('(p.body LIKE ? OR u.nickname LIKE ?)');
          postArgs.push(likeQ, likeQ);
        }
        if (topic) {
          postConds.push(
            `EXISTS(SELECT 1 FROM plaza_post_topic pt JOIN plaza_topic t ON t.id=pt.topic_id WHERE pt.post_id=p.id AND t.name=?)`,
          );
          postArgs.push(topic);
        }
        posts = rows(
          db,
          `SELECT p.id, p.scope, p.body, p.posted, u.uid, u.nickname, u.avatar IS NOT NULL AS hasAvatar
          FROM feed_post p
          JOIN platform_user u ON u.id=p.author
          WHERE ${postConds.join(' AND ')}
          ORDER BY p.id DESC LIMIT 15`,
          ...postArgs,
        ).map((r) => ({
          id: Number(r.id),
          scope: r.scope,
          body: r.body,
          posted: Number(r.posted),
          uid: Number(r.uid),
          nickname: r.nickname,
          hasAvatar: Boolean(r.hasAvatar),
        }));
      }

      const columns = type === 'all' || type === 'columns'
        ? rows(
            db,
            `SELECT c.id, c.title, c.description, u.uid, u.nickname AS authorName,
              (SELECT COUNT(*) FROM creator_column_item ci WHERE ci.column_id=c.id) AS articleCount
            FROM creator_column c
            JOIN platform_user u ON u.id=c.author
            WHERE (?='' OR c.title LIKE ? OR c.description LIKE ? OR u.nickname LIKE ?)
            ORDER BY c.updated_at DESC LIMIT 12`,
            q,
            likeQ,
            likeQ,
            likeQ,
          ).map((r) => ({
            id: Number(r.id),
            title: r.title,
            description: r.description,
            uid: Number(r.uid),
            authorName: r.authorName,
            articleCount: Number(r.articleCount || 0),
          }))
        : [];

      let chat = [];
      if ((type === 'all' || type === 'chat') && q) {
        const publicHits = rows(
          db,
          `SELECT 'public' AS scope, 0 AS targetId, '公共聊天室' AS targetLabel, c.id, c.body, c.posted,
            u.uid, u.nickname AS sender
          FROM platform_chat c
          JOIN platform_user u ON u.id=c.user_id
          WHERE c.body LIKE ? AND NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope='public' AND r.msg_id=c.id)
          ORDER BY c.id DESC LIMIT 6`,
          likeQ,
        );
        const groupHits = rows(
          db,
          `SELECT 'group' AS scope, g.id AS targetId, g.name AS targetLabel, m.id, m.body, m.posted,
            u.uid, u.nickname AS sender
          FROM chat_group_msg m
          JOIN chat_group_member gm ON gm.group_id=m.group_id AND gm.user_id=?
          JOIN chat_group g ON g.id=m.group_id
          JOIN platform_user u ON u.id=m.sender
          WHERE m.body LIKE ? AND NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope='group' AND r.msg_id=m.id)
          ORDER BY m.id DESC LIMIT 6`,
          user.id,
          likeQ,
        );
        const dmHits = rows(
          db,
          `SELECT 'dm' AS scope, peer.uid AS targetId, peer.nickname AS targetLabel, d.id, d.body, d.posted,
            sender.uid, sender.nickname AS sender
          FROM platform_dm d
          JOIN platform_user sender ON sender.id=d.sender
          JOIN platform_user peer ON peer.id=CASE WHEN d.sender=? THEN d.recipient ELSE d.sender END
          WHERE (d.sender=? OR d.recipient=?) AND d.body LIKE ?
            AND NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope='dm' AND r.msg_id=d.id)
          ORDER BY d.id DESC LIMIT 6`,
          user.id,
          user.id,
          user.id,
          likeQ,
        );
        chat = [...publicHits, ...groupHits, ...dmHits]
          .sort((a, b) => Number(b.posted) - Number(a.posted))
          .slice(0, 12)
          .map((c) => ({
            scope: c.scope,
            targetId: Number(c.targetId),
            targetLabel: c.targetLabel,
            id: Number(c.id),
            uid: Number(c.uid),
            sender: c.sender,
            body: summarizeMediaSnippet(c.body),
            posted: Number(c.posted),
          }));
      }

      let works = [];
      if (type === 'all' || type === 'works') {
        const workConds = ['1=1'];
        const workArgs = [];
        if (q) {
          workConds.push('(c.title LIKE ? OR c.general_name LIKE ? OR c.skills LIKE ? OR c.tags LIKE ? OR u.nickname LIKE ?)');
          workArgs.push(likeQ, likeQ, likeQ, likeQ, likeQ);
        }
        if (faction && FACTIONS.has(faction)) {
          workConds.push('c.faction=?');
          workArgs.push(faction);
        }
        if (season) {
          workConds.push('c.season_label LIKE ?');
          workArgs.push(`%${season}%`);
        }
        works = rows(
          db,
          `SELECT c.id, c.title, c.general_name AS generalName, c.faction, c.hp, c.skills, c.tags,
            c.season_label AS seasonLabel, c.image IS NOT NULL AS hasImage, c.updated_at AS updatedAt,
            u.uid AS authorUid, u.nickname AS authorName
          FROM user_portfolio_card c
          JOIN platform_user u ON u.id=c.user_id
          WHERE ${workConds.join(' AND ')}
          ORDER BY c.updated_at DESC LIMIT 15`,
          ...workArgs,
        ).map((w) => ({
          id: Number(w.id),
          title: w.title,
          generalName: w.generalName,
          faction: w.faction,
          hp: w.hp,
          skills: w.skills,
          tags: w.tags,
          seasonLabel: w.seasonLabel,
          hasImage: Boolean(w.hasImage),
          imageUrl: w.hasImage ? `/api/portfolio/card-image/${w.id}?v=${w.updatedAt}` : null,
          authorUid: Number(w.authorUid),
          authorName: w.authorName,
        }));
      }

      const topicList = rows(
        db,
        `SELECT t.name FROM plaza_topic t ORDER BY t.id DESC LIMIT 15`,
      ).map((t) => t.name);
      const seasonList = rows(
        db,
        `SELECT name FROM contest_season ORDER BY id DESC LIMIT 10`,
      ).map((s) => s.name);

      return jsonResponse({
        users,
        posts,
        columns,
        chat,
        works,
        filters: { topics: topicList, seasons: seasonList },
      });
    }

    if (request.method === 'GET' && pathname === '/api/portfolio/versions') {
      if (params.has('id')) {
        const row = first(db, 'SELECT design FROM workshop_version WHERE owner=? AND id=?', user.id, parsePositiveInt(params.get('id'), '版本编号'));
        if (!row) fail(404, '未找到该版本', 'NOT_FOUND');
        return jsonResponse({ design: JSON.parse(row.design) });
      }
      return jsonResponse({ versions: rows(db, 'SELECT id,name,archive_id AS archiveId,created FROM workshop_version WHERE owner=? ORDER BY id DESC', user.id) });
    }

    if (request.method === 'GET' && pathname === '/api/portfolio/templates') {
      if (params.has('id')) {
        const item = first(db, 'SELECT layout FROM workshop_template WHERE id=?', parsePositiveInt(params.get('id'), '模板编号'));
        if (!item) fail(404, '模板不存在', 'NOT_FOUND');
        return jsonResponse(JSON.parse(item.layout));
      }
      return jsonResponse({ items: rows(db, 'SELECT id,name,revision,owner=? AS mine FROM workshop_template ORDER BY mine DESC, updated DESC LIMIT 100', user.id) });
    }

    if (request.method === 'GET' && pathname === '/api/portfolio') {
      const uidRaw = params.get('uid');
      let targetRow = null;
      if (uidRaw) {
        const uid = parsePositiveInt(uidRaw, '用户 UID');
        targetRow = first(
          db,
          `SELECT u.id, u.qq, u.nickname, u.uid, u.organizer, u.avatar IS NOT NULL AS hasAvatar,
            ${LEVEL_EXPR} AS level,
            EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=u.id) AS isModerator,
            CASE WHEN u.organizer=1 THEN 'admin' ELSE COALESCE(a.role, 'member') END AS role
          FROM platform_user u
          LEFT JOIN account a ON a.token=COALESCE(u.legacy_token, u.id)
          WHERE u.uid=?`,
          uid,
        );
        if (!targetRow) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');
      } else {
        targetRow = first(
          db,
          `SELECT u.id, u.qq, u.nickname, u.uid, u.organizer, u.avatar IS NOT NULL AS hasAvatar,
            ${LEVEL_EXPR} AS level,
            EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=u.id) AS isModerator,
            CASE WHEN u.organizer=1 THEN 'admin' ELSE COALESCE(a.role, 'member') END AS role
          FROM platform_user u
          LEFT JOIN account a ON a.token=COALESCE(u.legacy_token, u.id)
          WHERE u.id=?`,
          user.id,
        );
      }
      return jsonResponse(buildPortfolioPayload(db, targetRow));
    }

    // 管理端只读接口（版主与管理员共管举报/帖子/用户；公告仅版主查看）
    if (request.method === 'GET' && pathname.startsWith('/api/admin/')) {
      if (!canModerate(user)) fail(403, '仅版主或管理员可访问管理后台。', 'ADMIN_REQUIRED');

      if (pathname === '/api/admin/bot/settings') {
        if (!isOwner(user)) fail(403, '仅版主可管理 AI 机器人。', 'OWNER_REQUIRED');
        return jsonResponse(botSettings(first(db, 'SELECT settings FROM ai_bot_settings WHERE id=1')?.settings));
      }

      if (pathname === '/api/admin/overview') {
        const now = Date.now();
        return jsonResponse({
          pendingReports: Number(first(db, "SELECT COUNT(*) AS n FROM plaza_report WHERE status='pending'")?.n || 0),
          totalUsers: Number(first(db, 'SELECT COUNT(*) AS n FROM platform_user')?.n || 0),
          mutedUsers: Number(first(db, 'SELECT COUNT(*) AS n FROM user_moderation WHERE muted_until>?', now)?.n || 0),
          bannedUsers: Number(first(db, 'SELECT COUNT(*) AS n FROM user_moderation WHERE banned=1')?.n || 0),
          activeAnnouncements: Number(first(db, 'SELECT COUNT(*) AS n FROM site_announcement WHERE active=1')?.n || 0),
          totalSeasons: Number(first(db, 'SELECT COUNT(*) AS n FROM contest_season')?.n || 0),
          totalMedals: Number(first(db, 'SELECT COUNT(*) AS n FROM user_medal')?.n || 0),
          pinnedPostsCount: countPinnedPublicPosts(db),
          moderatorCount: Number(first(db, 'SELECT COUNT(*) AS n FROM platform_moderator')?.n || 0),
        });
      }

      if (pathname === '/api/admin/reports') {
        const status = ['pending', 'reviewed', 'dismissed', 'all'].includes(params.get('status'))
          ? params.get('status')
          : 'pending';
        const whereSql = status === 'all' ? '1=1' : 'r.status=?';
        const args = status === 'all' ? [] : [status];
        const reportRows = rows(
          db,
          `SELECT r.id, r.target_type AS targetType, r.target_id AS targetId, r.reason, r.detail, r.status,
            r.created_at AS createdAt, rep.uid AS reporterUid, rep.nickname AS reporterName,
            CASE WHEN r.target_type='post' THEN p.body ELSE c.body END AS targetBody,
            CASE WHEN r.target_type='post' THEN pa.uid ELSE ca.uid END AS authorUid,
            CASE WHEN r.target_type='post' THEN pa.nickname ELSE ca.nickname END AS authorName
          FROM plaza_report r
          JOIN platform_user rep ON rep.id=r.reporter_id
          LEFT JOIN feed_post p ON r.target_type='post' AND p.id=r.target_id
          LEFT JOIN platform_user pa ON pa.id=p.author
          LEFT JOIN feed_comment c ON r.target_type='comment' AND c.id=r.target_id
          LEFT JOIN platform_user ca ON ca.id=c.author
          WHERE ${whereSql}
          ORDER BY r.id DESC LIMIT 80`,
          ...args,
        );
        return jsonResponse({
          reports: reportRows.map((r) => ({
            id: Number(r.id),
            targetType: r.targetType,
            targetId: Number(r.targetId),
            reason: r.reason,
            detail: r.detail,
            status: r.status,
            createdAt: Number(r.createdAt),
            reporterUid: Number(r.reporterUid),
            reporterName: r.reporterName,
            targetBody: r.targetBody || '[原内容已删除]',
            authorUid: r.authorUid ? Number(r.authorUid) : null,
            authorName: r.authorName || '未知作者',
          })),
        });
      }

      if (pathname === '/api/admin/posts') {
        const q = String(params.get('q') || '').trim();
        const likeQ = `%${q}%`;
        const postRows = rows(
          db,
          `SELECT p.id, p.scope, p.body, p.posted, u.uid, u.nickname AS authorName,
            COALESCE(pm.pinned, 0) AS pinned, COALESCE(pm.featured, 0) AS featured,
            (SELECT section_id FROM plaza_featured_assignment a WHERE a.post_id=p.id) AS sectionId,
            (SELECT COUNT(*) FROM feed_comment c WHERE c.post_id=p.id) AS comments,
            (SELECT COUNT(*) FROM feed_like l WHERE l.post_id=p.id) AS likes
          FROM feed_post p
          JOIN platform_user u ON u.id=p.author
          LEFT JOIN plaza_post_meta pm ON pm.post_id=p.id
          WHERE (?='' OR p.body LIKE ? OR u.nickname LIKE ?)
          ORDER BY COALESCE(pm.pinned, 0) DESC, p.id DESC LIMIT 60`,
          q,
          likeQ,
          likeQ,
        );
        return jsonResponse({
          posts: postRows.map((r) => ({
            id: Number(r.id),
            scope: r.scope,
            body: r.body,
            posted: Number(r.posted),
            uid: Number(r.uid),
            authorName: r.authorName,
            pinned: Boolean(r.pinned),
            featured: Boolean(r.featured),
            sectionId: r.sectionId ?? null,
            comments: Number(r.comments || 0),
            likes: Number(r.likes || 0),
          })),
          pinnedCount: countPinnedPublicPosts(db),
          maxPinned: MAX_PINNED_POSTS,
          sections: rows(db, 'SELECT id,name FROM plaza_featured_section ORDER BY id'),
        });
      }

      if (pathname === '/api/admin/users') {
        const q = String(params.get('q') || '').trim();
        const likeQ = `%${q}%`;
        const userRows = rows(
          db,
          `SELECT u.id, u.uid, u.qq, u.nickname, u.organizer, ${LEVEL_EXPR} AS level,
            EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=u.id) AS isModerator,
            COALESCE(m.muted_until, 0) AS mutedUntil, COALESCE(m.banned, 0) AS banned, COALESCE(m.reason, '') AS modReason
          FROM platform_user u
          LEFT JOIN user_moderation m ON m.user_id=u.id
          WHERE (?='' OR u.nickname LIKE ? OR u.qq LIKE ? OR CAST(u.uid AS TEXT) LIKE ?)
          ORDER BY u.organizer DESC, isModerator DESC, u.xp DESC, u.uid ASC LIMIT 60`,
          q,
          likeQ,
          likeQ,
          likeQ,
        );
        const medalRows = rows(
          db,
          `SELECT id, user_id AS userId, code, label, tier, season_name AS seasonName FROM user_medal ORDER BY id DESC`,
        );
        const medalsByUser = new Map();
        for (const m of medalRows) {
          if (!medalsByUser.has(m.userId)) medalsByUser.set(m.userId, []);
          medalsByUser.get(m.userId).push({
            id: Number(m.id),
            code: m.code,
            label: m.label,
            tier: m.tier,
            seasonName: m.seasonName,
          });
        }
        return jsonResponse({
          users: userRows.map((u) => ({
            uid: Number(u.uid),
            qq: u.qq,
            nickname: u.nickname,
            isAdmin: Boolean(u.organizer),
            isModerator: Boolean(u.isModerator),
            level: Number(u.level),
            mutedUntil: Number(u.mutedUntil || 0),
            banned: Boolean(u.banned),
            modReason: u.modReason || '',
            medals: medalsByUser.get(u.id) ?? [],
          })),
        });
      }

      if (pathname === '/api/admin/announcements') {
        if (!isOwner(user)) fail(403, '仅版主可查看与管理全站公告。', 'OWNER_REQUIRED');
        const list = rows(
          db,
          `SELECT a.id, a.title, a.body, a.level, a.active, a.created_at AS createdAt, u.nickname AS authorName
          FROM site_announcement a
          JOIN platform_user u ON u.id=a.author_id
          ORDER BY a.id DESC LIMIT 30`,
        );
        return jsonResponse({
          announcements: list.map((a) => ({
            id: Number(a.id),
            title: a.title,
            body: a.body,
            level: a.level,
            active: Boolean(a.active),
            authorName: a.authorName,
            createdAt: Number(a.createdAt),
          })),
        });
      }

      fail(404, '管理接口不存在。', 'NOT_FOUND');
    }

    if (request.method !== 'POST') {
      fail(405, '不支持该请求方式。', 'METHOD_NOT_ALLOWED');
    }
    if (request.headers.get('x-sjd-request') !== '1') {
      fail(403, '请从客户端或本站页面操作。', 'FORBIDDEN_HEADER');
    }
    const body = await readJsonBody(request, pathname === '/api/portfolio/versions' ? 12000000 : pathname === '/api/portfolio/templates' ? 8000000 : 600000);

    // POST /api/account/password — 修改密码并按需下线其他设备
    if (pathname === '/api/account/password') {
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (!isPlatformPassword(currentPassword) || !isPlatformPassword(newPassword)) {
        fail(400, '密码须为 8–128 位字符。', 'INVALID_PASSWORD');
      }
      if (currentPassword === newPassword) {
        fail(400, '新密码不能与当前密码相同。', 'SAME_PASSWORD');
      }
      const userRow = first(db, 'SELECT id, password_hash FROM platform_user WHERE id=?', user.id);
      const [salt, expected] = String(userRow?.password_hash || '').split(':');
      if (!salt || !expected) fail(400, '当前账号不支持在线改密。', 'PASSWORD_NOT_SET');
      const actual = await derive(currentPassword, salt, 64);
      if (!timingSafeEqual(actual, Buffer.from(expected, 'hex'))) {
        fail(401, '当前密码不正确。', 'WRONG_PASSWORD');
      }
      const nextHash = await hashPlatformPassword(newPassword);
      const currentSecret = extractRawSessionSecret(request);
      const currentDigest = currentSecret ? digestHex(currentSecret) : '';
      const revokeOthers = body.revokeOthers !== false;

      let revokedCount = 0;
      db.transaction(() => {
        run(db, 'UPDATE platform_user SET password_hash=? WHERE id=?', nextHash, user.id);
        if (revokeOthers && currentDigest) {
          const delRes = run(db, 'DELETE FROM platform_session WHERE user_id=? AND digest<>?', user.id, currentDigest);
          revokedCount = Number(delRes.changes || 0);
        }
      });
      return jsonResponse({ ok: true, revokedCount });
    }

    // POST /api/account/sessions/revoke — 下线指定会话或全部其他设备
    if (pathname === '/api/account/sessions/revoke') {
      const currentSecret = extractRawSessionSecret(request);
      const currentDigest = currentSecret ? digestHex(currentSecret) : '';
      if (body.others === true) {
        if (!currentDigest) fail(400, '无法识别当前登录会话。', 'NO_CURRENT_SESSION');
        const delRes = run(db, 'DELETE FROM platform_session WHERE user_id=? AND digest<>?', user.id, currentDigest);
        return jsonResponse({ ok: true, revokedCount: Number(delRes.changes || 0) });
      }
      const targetDigest = typeof body.digest === 'string' ? body.digest.trim() : '';
      if (!/^[0-9a-f]{64}$/i.test(targetDigest)) {
        fail(400, '目标会话标识无效。', 'INVALID_DIGEST');
      }
      if (targetDigest.toLowerCase() === currentDigest) {
        fail(400, '当前正在使用的设备请通过「退出账号」下线。', 'CANNOT_REVOKE_CURRENT');
      }
      const delRes = run(
        db,
        'DELETE FROM platform_session WHERE user_id=? AND digest=?',
        user.id,
        targetDigest.toLowerCase(),
      );
      return jsonResponse({ ok: true, revokedCount: Number(delRes.changes || 0) });
    }

    // POST /api/account/recovery-code/generate — 生成或重置本人一次性账号恢复码
    if (pathname === '/api/account/recovery-code/generate') {
      const code = generateRecoveryCodeText();
      const hint = maskRecoveryHint(code);
      const codeHash = await hashSecretCode(code);
      const now = Date.now();
      run(
        db,
        `INSERT INTO platform_recovery_code(user_id, code_hash, code_hint, created_at, rotated_at)
        VALUES(?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash, code_hint=excluded.code_hint, rotated_at=excluded.rotated_at`,
        user.id,
        codeHash,
        hint,
        now,
        now,
      );
      return jsonResponse({ ok: true, code, hint, rotatedAt: now });
    }

    // POST /api/notifications/center/read — 标记通知中心已读
    if (pathname === '/api/notifications/center/read') {
      const category = typeof body.category === 'string' ? body.category : '';
      const sourceType = typeof body.sourceType === 'string' ? body.sourceType : '';
      const now = Date.now();
      db.transaction(() => {
        if (sourceType && body.id) {
          const itemId = parsePositiveInt(body.id, '通知编号');
          if (sourceType === 'user_notification') {
            run(db, 'UPDATE user_notification SET read=1 WHERE id=? AND recipient=?', itemId, user.id);
          } else if (sourceType === 'chat_mention') {
            run(db, 'UPDATE chat_mention SET read_at=? WHERE id=? AND recipient_id=? AND read_at IS NULL', now, itemId, user.id);
          } else if (sourceType === 'system_notification') {
            run(db, 'UPDATE system_notification SET read=1 WHERE id=? AND recipient_id=?', itemId, user.id);
          }
          return;
        }
        if (category === 'all' || category === 'social') {
          run(db, "UPDATE user_notification SET read=1 WHERE recipient=? AND kind IN ('like','comment','reply','follow')", user.id);
        }
        if (category === 'all' || category === 'friend') {
          run(db, "UPDATE user_notification SET read=1 WHERE recipient=? AND kind IN ('friend_req','friend_ok')", user.id);
        }
        if (category === 'all' || category === 'mention') {
          run(db, 'UPDATE chat_mention SET read_at=? WHERE recipient_id=? AND read_at IS NULL', now, user.id);
        }
        if (category === 'all' || category === 'system') {
          run(db, 'UPDATE system_notification SET read=1 WHERE recipient_id=? AND read=0', user.id);
        }
      });
      return jsonResponse({ ok: true, ...buildUnifiedNotificationCenter(db, user, 'all') });
    }

    // POST /api/portfolio/cards — 创建或更新 DIY 武将卡
    if (pathname === '/api/portfolio/versions') {
      if (body.remove) {
        run(db, 'DELETE FROM workshop_version WHERE owner=? AND id=?', user.id, parsePositiveInt(body.remove, '版本编号'));
        return jsonResponse({ ok:true });
      }
      const { design } = body;
      const name = safeCleanText(design?.name, 60);
      const valid = design?.studio === 2
        ? typeof design.base === 'string' && Array.isArray(design.document?.extras) && design.document.extras.length <= 200 &&
          Array.isArray(design.document.skills) && design.document.skills.length > 0 && design.document.skills.length <= 10 &&
          design.document.layers && design.document.values
        : Array.isArray(design?.layers) && design.layers.length && design.layers.length <= 200;
      if (!name || !valid)
        fail(400, '无效的工坊稿件', 'INVALID_DESIGN');
      const archiveId = body.archiveId == null ? null : parsePositiveInt(body.archiveId, '档案编号');
      if (archiveId && !first(db, 'SELECT id FROM contest_archive_entry WHERE id=? AND author_uid=?', archiveId, user.uid))
        fail(403, '只能关联自己的入选稿', 'FORBIDDEN');
      const data = JSON.stringify(design);
      const usage = first(db, 'SELECT count(*) AS n,coalesce(sum(length(design)),0) AS used FROM workshop_version WHERE owner=?', user.id);
      if (usage.n >= 50 || usage.used + data.length > 60000000)
        fail(413, '云端空间已满，请先清理旧版本', 'LIMIT');
      run(db, 'INSERT INTO workshop_version(owner,name,archive_id,created,design) VALUES(?,?,?,?,?)', user.id,name,archiveId,Date.now(),data);
      return jsonResponse({ ok:true });
    }

    if (pathname === '/api/portfolio/templates') {
      const name = safeCleanText(body.name, 32);
      const layers = body.layers;
      const studio = body.studio === 2;
      if (studio) {
        // 公开模板只接收排版参数和附加图片，私有文案、字体和替换立绘留在工程中。
        const invalid = () => fail(400, '工坊模板格式错误', 'INVALID_TEMPLATE');
        if (!name || !/^[a-z0-9-]{1,80}$/.test(body.base) || !Array.isArray(layers) ||
            !layers.length || layers.length > 225 || layers.filter(l=>l?.extra).length > 200 || !body.style) invalid();
        const allowed = new Set(['x','y','opacity','angle','scale','sx','sy','size','font','tone','space','shadow','outline','mask','flip','hidden','lock']);
        const keys = new Set();
        for (const item of layers) {
          if (!item || typeof item.key !== 'string' || !/^(?:extra-[\w-]{1,80}|[\u3400-\u9fff]{1,32})$/.test(item.key) ||
              keys.has(item.key) || !item.options || typeof item.options !== 'object') invalid();
          keys.add(item.key);
          for (const [k,v] of Object.entries(item.options)) {
            if (!allowed.has(k)) invalid();
            if (['font','tone','mask'].includes(k) ? typeof v !== 'string' || v.length>80 :
                ['hidden','lock','flip'].includes(k) ? typeof v !== 'boolean' :
                !Number.isFinite(v) || Math.abs(v)>10000 || (['scale','sx','sy','size'].includes(k) && v<=0)) invalid();
          }
          const e = item.extra;
          if (item.key.startsWith('extra-')) {
            if (!e || e.id!==item.key || !Number.isFinite(e.width) || e.width<=0 || e.width>10000 ||
                (e.height!=null && (!Number.isFinite(e.height) || e.height<=0 || e.height>10000)) ||
                (e.src && (typeof e.src!=='string' || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(e.src)))) invalid();
            item.extra = {id:item.key,width:e.width,height:e.height,src:e.src||undefined,
              name:e.src?'图片素材':'文字占位',text:e.src?undefined:'文字占位'};
          } else if (e) invalid();
        }
        const {columns,size,gap,spacing,boxW,boxH,font} = body.style;
        if (!['单栏','双栏','自动'].includes(columns) || typeof font !== 'string' || font.length>80 ||
            ![size,gap,spacing].every(Number.isFinite) || size<0 || size>100 || gap<1 || gap>2 || spacing<0 || spacing>20 ||
            [boxW,boxH].some(n=>n!=null && (!Number.isFinite(n)||n<80||n>4000))) invalid();
        body.style = {columns,size,gap,spacing,boxW,boxH,font};
      } else if (!name || !Array.isArray(layers) || !layers.length || layers.length > 50 ||
          layers.some(l => !l || !['name','title','hp','skills','frame','image'].includes(l.kind) ||
            !['x','y','w','h','angle','size'].every(k => Number.isFinite(l[k]) && Math.abs(l[k]) <= 4000) ||
            l.w < 1 || l.h < 1 || l.size < 8 || l.size > 160 ||
            (l.src && (l.kind !== 'image' || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(l.src))))) {
        fail(400, '模板格式错误', 'INVALID_TEMPLATE');
      }
      const layout = JSON.stringify(studio ? { studio:2, base:body.base,style:body.style,
        layers:layers.map(({key,options,extra})=>({key,options,extra})) } : { layers, theme: body.theme });
      if (layout.length > (studio ? 8000000 : 480000)) fail(400, '模板过大', 'INVALID_TEMPLATE');
      if (!first(db,'SELECT id FROM workshop_template WHERE owner=? AND name=?',user.id,name) &&
          first(db,'SELECT count(*) AS n FROM workshop_template WHERE owner=?',user.id).n >= 20)
        fail(400,'最多发布 20 个模板','LIMIT');
      run(db, `INSERT INTO workshop_template(owner,name,layout,updated) VALUES(?,?,?,?)
        ON CONFLICT(owner,name) DO UPDATE SET layout=excluded.layout,updated=excluded.updated,revision=revision+1`,
        user.id,name,layout,Date.now());
      return jsonResponse({ ok: true });
    }

    if (pathname === '/api/portfolio/cards') {
      const title = safeCleanText(body.title, 40);
      const generalName = safeCleanText(body.generalName, 24);
      const faction = typeof body.faction === 'string' && FACTIONS.has(body.faction) ? body.faction : '群';
      const hp = safeCleanText(body.hp || '4', 12) || '4';
      const skills = safeCleanText(body.skills, 1800);
      const notes = safeCleanText(body.notes || '', 800);
      const tags = safeCleanText(body.tags || '', 120);
      const seasonLabel = safeCleanText(body.seasonLabel || '', 60);
      if (!title || !generalName || !skills) {
        fail(400, '请完整填写称号、武将名与技能文本。', 'INVALID_CARD');
      }

      let imageData = undefined;
      if (body.image === null) {
        imageData = null;
      } else if (typeof body.image === 'string' && body.image.trim()) {
        const raw = body.image.trim();
        if (raw.length > 520_000 || !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
          fail(400, '卡图格式需为 PNG/JPG/WebP 且不超过 350KB。', 'INVALID_CARD_IMAGE');
        }
        imageData = raw;
      }

      const now = Date.now();
      if (body.id) {
        const cardId = parsePositiveInt(body.id, '作品卡片编号');
        const existing = first(db, 'SELECT id, user_id, image FROM user_portfolio_card WHERE id=?', cardId);
        if (!existing) fail(404, '目标作品卡不存在。', 'CARD_NOT_FOUND');
        if (existing.user_id !== user.id && user.role !== 'admin') {
          fail(403, '只能编辑自己的作品卡。', 'FORBIDDEN');
        }
        const finalImg = imageData === undefined ? existing.image : imageData;
        run(
          db,
          `UPDATE user_portfolio_card
          SET title=?, general_name=?, faction=?, hp=?, skills=?, notes=?, tags=?, season_label=?, image=?, updated_at=?
          WHERE id=?`,
          title,
          generalName,
          faction,
          hp,
          skills,
          notes,
          tags,
          seasonLabel,
          finalImg,
          now,
          cardId,
        );
        return jsonResponse({ ok: true, id: cardId });
      }

      const res = run(
        db,
        `INSERT INTO user_portfolio_card(user_id, title, general_name, faction, hp, skills, notes, tags, season_label, image, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        user.id,
        title,
        generalName,
        faction,
        hp,
        skills,
        notes,
        tags,
        seasonLabel,
        imageData ?? null,
        now,
        now,
      );
      return jsonResponse({ ok: true, id: Number(res.lastInsertRowid) });
    }

    // POST /api/portfolio/cards/delete
    if (pathname === '/api/portfolio/cards/delete') {
      const cardId = parsePositiveInt(body.id, '作品卡片编号');
      const existing = first(db, 'SELECT id, user_id FROM user_portfolio_card WHERE id=?', cardId);
      if (!existing) fail(404, '目标作品卡不存在。', 'CARD_NOT_FOUND');
      if (existing.user_id !== user.id && user.role !== 'admin') {
        fail(403, '只能删除自己的作品卡。', 'FORBIDDEN');
      }
      run(db, 'DELETE FROM user_portfolio_card WHERE id=?', cardId);
      return jsonResponse({ ok: true });
    }

    // 以下为管理操作（举报/删帖/置顶/禁言封禁支持版主与管理员；任命管理员/授勋/公告/赛事仅版主）
    if (pathname.startsWith('/api/admin/')) {
      if (!canModerate(user)) fail(403, '仅版主或管理员可执行此操作。', 'ADMIN_REQUIRED');
      const now = Date.now();

      if (pathname === '/api/admin/bot/settings') {
        if (!isOwner(user)) fail(403, '仅版主可管理 AI 机器人。', 'OWNER_REQUIRED');
        const settings = validateBotSettings(body);
        if (!settings) fail(400, '请检查人设、发言模式和时间范围。时间需为 1–1440 的整数，且下限不能大于上限。', 'INVALID_BOT_SETTINGS');
        const stored = JSON.stringify(settings);
        run(db, `INSERT INTO ai_bot_settings(id,settings) VALUES(1,?)
          ON CONFLICT(id) DO UPDATE SET settings=excluded.settings`, stored);
        return jsonResponse(botSettings(stored));
      }

      if (pathname === '/api/admin/reports/resolve') {
        const reportId = parsePositiveInt(body.id, '举报编号');
        const action = ['dismiss', 'reviewed', 'delete_target'].includes(body.action) ? body.action : null;
        if (!action) fail(400, '处理动作无效。', 'INVALID_ACTION');

        const rep = first(db, 'SELECT id, target_type, target_id, reporter_id FROM plaza_report WHERE id=?', reportId);
        if (!rep) fail(404, '举报工单不存在。', 'REPORT_NOT_FOUND');

        let authorId = null;
        if (rep.target_type === 'post') {
          authorId = first(db, 'SELECT author FROM feed_post WHERE id=?', rep.target_id)?.author ?? null;
        } else {
          authorId = first(db, 'SELECT author FROM feed_comment WHERE id=?', rep.target_id)?.author ?? null;
        }

        db.transaction(() => {
          if (action === 'delete_target') {
            if (rep.target_type === 'post') {
              run(db, 'DELETE FROM feed_post WHERE id=?', rep.target_id);
            } else {
              run(db, 'DELETE FROM feed_comment WHERE id=?', rep.target_id);
            }
            run(db, "UPDATE plaza_report SET status='reviewed' WHERE target_type=? AND target_id=?", rep.target_type, rep.target_id);
            if (authorId && authorId !== user.id) {
              run(
                db,
                'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
                authorId,
                'moderation',
                '你的内容因违反社区规范已被处理',
                '管理员已核实举报并移除对应内容，请留意社区发帖规范。',
                'plaza',
                '',
                now,
              );
            }
          } else {
            run(db, 'UPDATE plaza_report SET status=? WHERE id=?', action, reportId);
          }
          if (rep.reporter_id) {
            run(
              db,
              'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
              rep.reporter_id,
              'moderation',
              action === 'dismiss' ? '你提交的举报已驳回' : '感谢反馈，你的举报已处理完毕',
              action === 'delete_target' ? '管理员已移除被举报内容。' : '感谢共同维护 Ink & Blades 社区氛围。',
              'plaza',
              '',
              now,
            );
          }
        });
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/featured-sections') {
        if (!isOwner(user)) fail(403, '仅版主可管理精华板块。', 'OWNER_REQUIRED');
        const id = body.id == null ? null : parsePositiveInt(body.id, '板块编号');
        const name = typeof body.name === 'string' ? body.name.normalize('NFKC').trim() : '';
        if (!name || Array.from(name).length > 24 || BAD_CHARS.test(name) || ['全部', '未分类'].includes(name))
          fail(400, '请输入 1–24 字的板块名称。', 'INVALID_SECTION_NAME');
        db.transaction(() => {
          if (first(db, 'SELECT id FROM plaza_featured_section WHERE name=? AND id<>COALESCE(?,0)', name, id))
            fail(409, '板块名称已存在。', 'SECTION_EXISTS');
          if (id === null) run(db, 'INSERT INTO plaza_featured_section(name) VALUES(?)', name);
          else if (!run(db, 'UPDATE plaza_featured_section SET name=? WHERE id=?', name, id).changes)
            fail(404, '板块不存在。', 'SECTION_NOT_FOUND');
        });
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/posts/moderate') {
        const postId = parsePositiveInt(body.postId, '动态编号');
        const action = ['pin', 'unpin', 'feature', 'unfeature', 'delete'].includes(body.action) ? body.action : null;
        if (!action) fail(400, '帖子操作类型无效。', 'INVALID_ACTION');
        const post = first(db, 'SELECT id, author, scope FROM feed_post WHERE id=?', postId);
        if (!post) fail(404, '目标动态不存在。', 'POST_NOT_FOUND');

        if (action === 'delete') {
          run(db, 'DELETE FROM feed_post WHERE id=?', postId);
          return jsonResponse({ ok: true, pinnedCount: countPinnedPublicPosts(db) });
        }
        const cur = first(db, 'SELECT pinned, featured FROM plaza_post_meta WHERE post_id=?', postId);
        if (action === 'pin' && !cur?.pinned && post.scope === 'blog') {
          const currentPinned = countPinnedPublicPosts(db);
          if (currentPinned >= MAX_PINNED_POSTS) {
            fail(409, `全站最多只能同时置顶 ${MAX_PINNED_POSTS} 个帖子，请先取消一个置顶帖。`, 'PIN_LIMIT_REACHED');
          }
        }
        const nextPinned = action === 'pin' ? 1 : action === 'unpin' ? 0 : Number(cur?.pinned || 0);
        const nextFeatured = action === 'feature' ? 1 : action === 'unfeature' ? 0 : Number(cur?.featured || 0);
        const sectionId = body.sectionId == null ? null : parsePositiveInt(body.sectionId, '板块编号');
        if (body.sectionId !== undefined && (action !== 'feature' || post.scope !== 'blog'))
          fail(400, '仅公开精华帖可设置板块。', 'INVALID_SECTION_POST');
        db.transaction(() => {
        if (sectionId !== null && !first(db, 'SELECT id FROM plaza_featured_section WHERE id=?', sectionId))
          fail(404, '板块不存在。', 'SECTION_NOT_FOUND');
        run(
          db,
          `INSERT INTO plaza_post_meta(post_id, pinned, featured, updated_by, updated_at)
          VALUES(?,?,?,?,?)
          ON CONFLICT(post_id) DO UPDATE SET pinned=excluded.pinned, featured=excluded.featured, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
          postId,
          nextPinned,
          nextFeatured,
          user.id,
          now,
        );
        if (action === 'unfeature' || (body.sectionId === null && action === 'feature')) {
          run(db, 'DELETE FROM plaza_featured_assignment WHERE post_id=?', postId);
        } else if (sectionId !== null) {
          run(db, `INSERT INTO plaza_featured_assignment(post_id,section_id) VALUES(?,?)
            ON CONFLICT(post_id) DO UPDATE SET section_id=excluded.section_id`, postId, sectionId);
        }
        });
        return jsonResponse({
          ok: true,
          pinned: Boolean(nextPinned),
          featured: Boolean(nextFeatured),
          pinnedCount: countPinnedPublicPosts(db),
        });
      }

      if (pathname === '/api/admin/users/moderate') {
        const uid = parsePositiveInt(body.uid, '用户 UID');
        const action = ['mute', 'unmute', 'ban', 'unban'].includes(body.action) ? body.action : null;
        if (!action) fail(400, '管理操作无效。', 'INVALID_ACTION');
        const target = resolveModeratableTarget(db, user, uid, '执行处罚操作');
        const reason = safeCleanText(body.reason || '', 120);
        const cur = first(db, 'SELECT muted_until AS mutedUntil, banned, reason FROM user_moderation WHERE user_id=?', target.id);
        let mutedUntil = Number(cur?.mutedUntil || 0);
        let banned = Number(cur?.banned || 0);

        if (action === 'mute') {
          const hours = Math.min(720, Math.max(1, Number(body.hours) || 24));
          mutedUntil = now + hours * 3600 * 1000;
        } else if (action === 'unmute') {
          mutedUntil = 0;
        } else if (action === 'ban') {
          banned = 1;
        } else if (action === 'unban') {
          banned = 0;
        }

        db.transaction(() => {
          run(
            db,
            `INSERT INTO user_moderation(user_id, muted_until, banned, reason, updated_by, updated_at)
            VALUES(?,?,?,?,?,?)
            ON CONFLICT(user_id) DO UPDATE SET muted_until=excluded.muted_until, banned=excluded.banned, reason=excluded.reason, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
            target.id,
            mutedUntil,
            banned,
            reason || cur?.reason || '',
            user.id,
            now,
          );
          if (action === 'ban') {
            run(db, 'DELETE FROM platform_session WHERE user_id=?', target.id);
          }
          if (action === 'mute' || action === 'ban') {
            run(
              db,
              'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
              target.id,
              'moderation',
              action === 'ban' ? '账号已被管理员封禁' : '账号已被暂时禁言',
              reason || '如有疑问请联系版主或管理员。',
              '',
              '',
              now,
            );
          }
        });
        return jsonResponse({ ok: true, mutedUntil, banned: Boolean(banned) });
      }

      if (pathname === '/api/admin/users/reset-code') {
        const uid = parsePositiveInt(body.uid, '用户 UID');
        const target = resolveModeratableTarget(db, user, uid, '签发重置码');
        const code = generateResetTokenText();
        const hint = maskResetHint(code);
        const codeHash = await hashSecretCode(code);
        const expiresAt = now + RESET_CODE_TTL_MS;

        db.transaction(() => {
          run(db, 'DELETE FROM platform_password_reset_token WHERE user_id=? AND used_at IS NULL', target.id);
          run(
            db,
            `INSERT INTO platform_password_reset_token(user_id, code_hash, code_hint, issued_by, created_at, expires_at, used_at)
            VALUES(?,?,?,?,?,?,NULL)`,
            target.id,
            codeHash,
            hint,
            user.id,
            now,
            expiresAt,
          );
        });
        return jsonResponse({
          ok: true,
          uid: Number(target.uid),
          qq: target.qq,
          nickname: target.nickname,
          code,
          hint,
          expiresAt,
        });
      }

      // 以下操作仅版主可执行（任命管理员 / 授勋 / 全站公告 / 多届赛事档案）
      if (pathname === '/api/admin/moderators/set') {
        if (!isOwner(user)) fail(403, '仅版主可以任命或撤销管理员。', 'OWNER_REQUIRED');
        const uid = parsePositiveInt(body.uid, '用户 UID');
        const grant = Boolean(body.grant);
        const target = first(db, 'SELECT id, organizer, nickname FROM platform_user WHERE uid=?', uid);
        if (!target) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');
        if (target.id === user.id || target.organizer) {
          fail(400, '版主本人无需或不可被设为普通管理员。', 'CANNOT_SET_OWNER');
        }

        db.transaction(() => {
          if (grant) {
            run(
              db,
              'INSERT OR IGNORE INTO platform_moderator(user_id, granted_by, created_at) VALUES(?,?,?)',
              target.id,
              user.id,
              now,
            );
            run(
              db,
              'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
              target.id,
              'system',
              '你已被版主任命为平台管理员',
              '现在可在广场直接置顶/删除帖子，并进入管理后台处理举报、禁言与封禁。',
              'plaza',
              '',
              now,
            );
          } else {
            run(db, 'DELETE FROM platform_moderator WHERE user_id=?', target.id);
            run(
              db,
              'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
              target.id,
              'system',
              '你的平台管理员权限已被版主收回',
              '账号已恢复为普通社区成员权限。',
              'me',
              '',
              now,
            );
          }
        });
        return jsonResponse({ ok: true, uid, isModerator: grant });
      }

      if (!isOwner(user)) {
        fail(403, '仅版主可执行此项高级配置。', 'OWNER_REQUIRED');
      }

      if (pathname === '/api/admin/medals/grant') {
        const uid = parsePositiveInt(body.uid, '用户 UID');
        const label = safeCleanText(body.label, 24);
        const tier = typeof body.tier === 'string' && MEDAL_TIERS.has(body.tier) ? body.tier : 'gold';
        const seasonName = safeCleanText(body.seasonName || '第二届 · 三角D行动', 48) || '第二届 · 三角D行动';
        const reason = safeCleanText(body.reason || '', 120);
        const code = safeCleanText(body.code || `${seasonName}:${label}`, 64) || `medal-${now}`;
        if (!label) fail(400, '请输入勋章名称。', 'INVALID_MEDAL');
        const target = first(db, 'SELECT id FROM platform_user WHERE uid=?', uid);
        if (!target) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');

        db.transaction(() => {
          run(
            db,
            `INSERT INTO user_medal(user_id, code, label, tier, season_name, reason, granted_by, created_at)
            VALUES(?,?,?,?,?,?,?,?)
            ON CONFLICT(user_id, code) DO UPDATE SET label=excluded.label, tier=excluded.tier, season_name=excluded.season_name, reason=excluded.reason`,
            target.id,
            code,
            label,
            tier,
            seasonName,
            reason,
            user.id,
            now,
          );
          run(
            db,
            'INSERT INTO system_notification(recipient_id, kind, title, snippet, link_tab, link_target, read, created_at) VALUES(?,?,?,?,?,?,0,?)',
            target.id,
            'medal',
            `获得新荣誉勋章「${label}」`,
            `${seasonName}${reason ? ` · ${reason}` : ''}`,
            'me',
            'portfolio',
            now,
          );
        });
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/medals/revoke') {
        const medalId = parsePositiveInt(body.id, '勋章编号');
        run(db, 'DELETE FROM user_medal WHERE id=?', medalId);
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/announcements') {
        const title = safeCleanText(body.title, 60);
        const content = safeCleanText(body.body, 300);
        const level = typeof body.level === 'string' && ANNOUNCEMENT_LEVELS.has(body.level) ? body.level : 'info';
        if (!title || !content) fail(400, '公告标题与内容不能为空。', 'INVALID_ANNOUNCEMENT');
        const res = run(
          db,
          'INSERT INTO site_announcement(title, body, level, active, author_id, created_at) VALUES(?,?,?,1,?,?)',
          title,
          content,
          level,
          user.id,
          now,
        );
        return jsonResponse({ ok: true, id: Number(res.lastInsertRowid) });
      }

      if (pathname === '/api/admin/announcements/toggle') {
        const id = parsePositiveInt(body.id, '公告编号');
        const row = first(db, 'SELECT active FROM site_announcement WHERE id=?', id);
        if (!row) fail(404, '公告不存在。', 'ANNOUNCEMENT_NOT_FOUND');
        const nextActive = row.active ? 0 : 1;
        run(db, 'UPDATE site_announcement SET active=? WHERE id=?', nextActive, id);
        return jsonResponse({ ok: true, active: Boolean(nextActive) });
      }

      if (pathname === '/api/admin/announcements/delete') {
        const id = parsePositiveInt(body.id, '公告编号');
        run(db, 'DELETE FROM site_announcement WHERE id=?', id);
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/seasons/create') {
        const name = safeCleanText(body.name, 50);
        const subtitle = safeCleanText(body.subtitle || '', 80);
        const theme = safeCleanText(body.theme || '', 240);
        const status = typeof body.status === 'string' && SEASON_STATUSES.has(body.status) ? body.status : 'upcoming';
        const startDate = safeCleanText(body.startDate || '', 30);
        const endDate = safeCleanText(body.endDate || '', 30);
        const championSummary = safeCleanText(body.championSummary || '', 200);
        const rulesSummary = safeCleanText(body.rulesSummary || '', 500);
        const rawSlug = safeCleanText(body.slug || `season-${now}`, 40).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        if (!name || !rawSlug) fail(400, '赛事名称不能为空。', 'INVALID_SEASON');
        const res = run(
          db,
          `INSERT INTO contest_season(slug, name, subtitle, theme, status, start_date, end_date, champion_summary, rules_summary, created_by, created_at, updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
          rawSlug,
          name,
          subtitle,
          theme,
          status,
          startDate,
          endDate,
          championSummary,
          rulesSummary,
          user.id,
          now,
          now,
        );
        return jsonResponse({ ok: true, id: Number(res.lastInsertRowid) });
      }

      if (pathname === '/api/admin/seasons/update') {
        const id = parsePositiveInt(body.id, '赛事编号');
        const existing = first(db, 'SELECT * FROM contest_season WHERE id=?', id);
        if (!existing) fail(404, '赛事不存在。', 'SEASON_NOT_FOUND');
        const status = typeof body.status === 'string' && SEASON_STATUSES.has(body.status) ? body.status : existing.status;
        const name = safeCleanText(body.name || existing.name, 50) || existing.name;
        const subtitle = body.subtitle !== undefined ? safeCleanText(body.subtitle, 80) : existing.subtitle;
        const theme = body.theme !== undefined ? safeCleanText(body.theme, 240) : existing.theme;
        const startDate = body.startDate !== undefined ? safeCleanText(body.startDate, 30) : existing.start_date;
        const endDate = body.endDate !== undefined ? safeCleanText(body.endDate, 30) : existing.end_date;
        const championSummary =
          body.championSummary !== undefined ? safeCleanMultilineText(body.championSummary, 240) : existing.champion_summary;
        const rulesSummary = body.rulesSummary !== undefined ? safeCleanMultilineText(body.rulesSummary, 500) : existing.rules_summary;
        run(
          db,
          `UPDATE contest_season
          SET name=?, subtitle=?, theme=?, status=?, start_date=?, end_date=?, champion_summary=?, rules_summary=?, updated_at=?
          WHERE id=?`,
          name,
          subtitle,
          theme,
          status,
          startDate,
          endDate,
          championSummary,
          rulesSummary,
          now,
          id,
        );
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/seasons/archive-entry') {
        const seasonId = parsePositiveInt(body.seasonId, '赛事编号');
        const season = first(db, 'SELECT id FROM contest_season WHERE id=?', seasonId);
        if (!season) fail(404, '目标赛事不存在。', 'SEASON_NOT_FOUND');
        const rankLabel = safeCleanText(body.rankLabel || '', 20);
        const awardTitle = safeCleanText(body.awardTitle || '', 40);
        const authorName = safeCleanText(body.authorName, 30);
        const workTitle = safeCleanText(body.workTitle, 60);
        const title = safeCleanText(body.title || '', 40);
        const hp = normalizeArchiveHp(body.hp || '');
        const faction = typeof body.faction === 'string' && FACTIONS.has(body.faction) ? body.faction : '群';
        let skills = [];
        let summary = '';
        let skillsJson = '';
        if (Array.isArray(body.skills)) {
          skills = normalizeArchiveSkills(body.skills);
          skillsJson = JSON.stringify(skills);
          summary = serializeSkillsSummary(skills);
        } else {
          summary = safeCleanMultilineText(body.summary || '', 3000);
          skills = parseLegacyArchiveSkills(summary);
          skillsJson = skills.length ? JSON.stringify(skills) : '';
        }
        const score = safeCleanText(body.score || '', 20);
        const authorUid = body.authorUid ? parsePositiveInt(body.authorUid, '作者 UID') : null;
        if (!authorName || !workTitle) fail(400, '请填写武将名与 Des。', 'INVALID_ARCHIVE');
        const res = run(
          db,
          `INSERT INTO contest_archive_entry(season_id, rank_label, award_title, author_name, author_uid, work_title, title, hp, faction, summary, skills_json, score, created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          seasonId,
          rankLabel,
          awardTitle,
          authorName,
          authorUid,
          workTitle,
          title,
          hp,
          faction,
          summary,
          skillsJson,
          score,
          now,
        );
        return jsonResponse({ ok: true, id: Number(res.lastInsertRowid) });
      }

      if (pathname === '/api/admin/seasons/archive-entry/update') {
        const id = parsePositiveInt(body.id, '归档条目编号');
        const existing = first(db, 'SELECT * FROM contest_archive_entry WHERE id=?', id);
        if (!existing) fail(404, '对应归档作品不存在。', 'ARCHIVE_ENTRY_NOT_FOUND');
        const rankLabel =
          body.rankLabel !== undefined ? safeCleanText(body.rankLabel, 20) : existing.rank_label;
        const awardTitle =
          body.awardTitle !== undefined ? safeCleanText(body.awardTitle, 40) : existing.award_title;
        const authorName =
          body.authorName !== undefined ? safeCleanText(body.authorName, 30) : existing.author_name;
        const workTitle =
          body.workTitle !== undefined ? safeCleanText(body.workTitle, 60) : existing.work_title;
        const title =
          body.title !== undefined ? safeCleanText(body.title, 40) : (existing.title || '');
        const hp =
          body.hp !== undefined ? normalizeArchiveHp(body.hp) : normalizeArchiveHp(existing.hp || '');
        const faction =
          typeof body.faction === 'string' && FACTIONS.has(body.faction) ? body.faction : existing.faction;
        let summary = existing.summary;
        let skillsJson = existing.skills_json || '';
        if (Array.isArray(body.skills)) {
          const skills = normalizeArchiveSkills(body.skills);
          skillsJson = JSON.stringify(skills);
          summary = serializeSkillsSummary(skills);
        } else if (body.summary !== undefined) {
          summary = safeCleanMultilineText(body.summary, 3000);
          const skills = parseLegacyArchiveSkills(summary);
          skillsJson = skills.length ? JSON.stringify(skills) : '';
        }
        const score = body.score !== undefined ? safeCleanText(body.score, 20) : existing.score;
        let authorUid = existing.author_uid ? Number(existing.author_uid) : null;
        if (body.authorUid === null || body.authorUid === '') {
          authorUid = null;
        } else if (body.authorUid !== undefined) {
          authorUid = parsePositiveInt(body.authorUid, '作者 UID');
        }
        if (!authorName || !workTitle) fail(400, '请填写武将名与 Des。', 'INVALID_ARCHIVE');
        run(
          db,
          `UPDATE contest_archive_entry
          SET rank_label=?, award_title=?, author_name=?, author_uid=?, work_title=?, title=?, hp=?, faction=?, summary=?, skills_json=?, score=?
          WHERE id=?`,
          rankLabel,
          awardTitle,
          authorName,
          authorUid,
          workTitle,
          title,
          hp,
          faction,
          summary,
          skillsJson,
          score,
          id,
        );
        return jsonResponse({ ok: true });
      }

      if (pathname === '/api/admin/seasons/archive-entry/delete') {
        const id = parsePositiveInt(body.id, '归档条目编号');
        run(db, 'DELETE FROM contest_archive_entry WHERE id=?', id);
        return jsonResponse({ ok: true });
      }
    }

    fail(404, '扩展服务接口不存在。', 'NOT_FOUND');
  } catch (err) {
    if (err instanceof ExpansionHttpError || typeof err?.status === 'number') {
      return jsonResponse({ error: err.message, code: err.code || 'ERROR' }, err.status);
    }
    console.error('[platform-expansion]', err);
    return jsonResponse({ error: '服务内部错误。', code: 'INTERNAL_ERROR' }, 500);
  }
}
