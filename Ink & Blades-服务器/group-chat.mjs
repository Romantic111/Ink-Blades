import { randomInt } from 'node:crypto';
import { chatText } from './chat-quote.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const sql = (db, query, ...args) => db.prepare(query).bind(...args);
const first = (db, query, ...args) => sql(db, query, ...args).first();
const rows = (db, query, ...args) => sql(db, query, ...args).all().results;
const run = (db, query, ...args) => sql(db, query, ...args).run().meta;

const levelExpr = `CASE WHEN u.uid=8888 THEN 99 ELSE MIN(99, 1 + u.xp/100) END`;
// 允许所有 emoji（包括 ZWJ \u200D 与变体选择符 \uFE0E/\uFE0F），仅禁止控制字符与其它不可见格式符
const BAD_CHARS = /[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;
const BAD_CHARS_MULTILINE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u;

export function allocateGroupNo(occupied) {
  for (let i = 0; i < 64; i++) {
    const candidate = randomInt(100000, 1000000);
    if (!occupied.has(candidate)) return candidate;
  }
  const start = randomInt(900000);
  for (let offset = 0; offset < 900000; offset++) {
    const candidate = 100000 + (start + offset) % 900000;
    if (!occupied.has(candidate)) return candidate;
  }
  throw Error('Group number capacity exhausted');
}

export function backfillGroupNumbers(db) {
  const list = db.prepare('SELECT id, group_no FROM chat_group').all();
  const occupied = new Set(list.map(r => r.group_no).filter(n => n != null));
  const save = db.prepare('UPDATE chat_group SET group_no=? WHERE id=?');
  for (const row of list) {
    if (row.group_no != null) continue;
    const no = allocateGroupNo(occupied);
    save.run(no, row.id);
    occupied.add(no);
  }
}

function validatePngAvatar(avatar) {
  if (avatar === null) return null;
  if (typeof avatar !== 'string' || avatar.length > 190000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(avatar)) {
    fail(400, '群头像格式或大小无效。');
  }
  const png = Buffer.from(avatar, 'base64');
  if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || png.toString('ascii', 12, 16) !== 'IHDR'
    || [png.readUInt32BE(16), png.readUInt32BE(20)].some(n => n < 1 || n > 256)) {
    fail(400, '请上传有效的小尺寸 PNG 图片。');
  }
  return avatar;
}

function parseId(value, label = '群聊编号') {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) fail(400, label + '无效。');
  return id;
}

function cleanName(raw) {
  const name = typeof raw === 'string' ? raw.trim() : '';
  const len = Array.from(name).length;
  if (!name || len > 32 || BAD_CHARS.test(name)) fail(400, '群名称须为 1–32 个字符。');
  return name;
}

function resolveUids(db, uids) {
  if (!Array.isArray(uids)) return [];
  const seen = new Set();
  const list = [];
  for (const raw of uids) {
    const str = String(raw ?? '').trim();
    if (!str) continue;
    const num = Number(str);
    if (!/^\d{4,14}$/.test(str) || !Number.isSafeInteger(num)) fail(400, '包含无效的用户 UID：' + str);
    if (seen.has(num)) continue;
    seen.add(num);
    const u = first(db, 'SELECT id,uid,nickname FROM platform_user WHERE uid=?', num);
    if (!u) fail(404, '找不到 UID 为 ' + num + ' 的平台用户。');
    list.push(u);
  }
  return list;
}

function inviteMembers(db, groupId, inviterId, invitees) {
  let added = 0;
  for (const peer of invitees) {
    added += run(db, `INSERT OR IGNORE INTO chat_group_invite(group_id,user_id,inviter_id,created_at)
      SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_group_member WHERE group_id=? AND user_id=?)`,
      groupId,peer.id,inviterId,Date.now(),groupId,peer.id).changes;
  }
  return added;
}

export function groupChatApi(db, user, request, route, params, data) {
  if (!user) fail(401, '请先登录平台账号。');

  if (request.method === 'GET' && route === 'avatar') {
    const id = parseId(params.get('id'));
    const row = first(db, 'SELECT avatar FROM chat_group WHERE id=?', id);
    if (!row?.avatar) fail(404, '暂无群头像。');
    return new Response(Buffer.from(row.avatar, 'base64'), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  if (request.method === 'GET' && route === 'invitations') {
    return { invitations: rows(db, `SELECT g.id,g.name,g.group_no AS groupNo,g.avatar IS NOT NULL AS hasAvatar,u.nickname AS inviter
      FROM chat_group_invite i JOIN chat_group g ON g.id=i.group_id
      JOIN platform_user u ON u.id=i.inviter_id
      WHERE i.user_id=? ORDER BY i.created_at LIMIT 20`,user.id) };
  }

  // GET /api/groups — 我的群聊列表
  if (request.method === 'GET' && route === 'groups') {
    const list = rows(db, `SELECT g.id,g.name,g.group_no AS groupNo,g.avatar IS NOT NULL AS hasAvatar,
      g.announcement,g.mute_all AS muteAll,
      g.owner=:me AS isOwner,g.created_at AS createdAt,
      m.alias,m.remark,m.pinned,m.muted,
      ou.uid AS ownerUid,ou.nickname AS ownerNickname,
      (SELECT COUNT(*) FROM chat_group_msg unread WHERE unread.group_id=g.id AND unread.id>m.last_read_id AND unread.sender<>:me) AS unread,
      (SELECT COUNT(*) FROM chat_group_member m2 WHERE m2.group_id=g.id) AS memberCount,
      (SELECT msg.body FROM chat_group_msg msg WHERE msg.group_id=g.id ORDER BY msg.id DESC LIMIT 1) AS lastBody,
      (SELECT msg.posted FROM chat_group_msg msg WHERE msg.group_id=g.id ORDER BY msg.id DESC LIMIT 1) AS lastPosted
      FROM chat_group g
      JOIN chat_group_member m ON m.group_id=g.id AND m.user_id=:me
      JOIN platform_user ou ON ou.id=g.owner
      ORDER BY m.pinned DESC, COALESCE(lastPosted, g.created_at) DESC, g.id DESC`, { me: user.id });
    return { groups: list };
  }

  // GET /api/groups/detail?id=... — 群成员与详情
  if (request.method === 'GET' && route === 'detail') {
    const id = parseId(params.get('id'));
    const member = first(db, 'SELECT 1 FROM chat_group_member WHERE group_id=? AND user_id=?', id, user.id);
    if (!member) fail(403, '你不在该群聊中。');
    const group = first(db, `SELECT g.id,g.name,g.group_no AS groupNo,g.avatar IS NOT NULL AS hasAvatar,
      g.announcement,g.mute_all AS muteAll,
      g.owner=? AS isOwner,g.created_at AS createdAt,ou.uid AS ownerUid,
      my.alias AS myAlias,my.remark AS myRemark,my.pinned AS myPinned,my.muted AS myMuted
      FROM chat_group g
      JOIN platform_user ou ON ou.id=g.owner
      JOIN chat_group_member my ON my.group_id=g.id AND my.user_id=?
      WHERE g.id=?`, user.id, user.id, id);
    const members = rows(db, `SELECT u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
      u.id=g.owner AS isOwner,m.joined_at AS joinedAt,m.alias
      FROM chat_group_member m
      JOIN chat_group g ON g.id=m.group_id
      JOIN platform_user u ON u.id=m.user_id
      WHERE m.group_id=? ORDER BY isOwner DESC, m.joined_at ASC`, id);
    return { group, members };
  }

  // GET /api/groups/messages?id=...&before=...
  if (request.method === 'GET' && route === 'messages') {
    const id = parseId(params.get('id'));
    if (!first(db, 'SELECT 1 FROM chat_group_member WHERE group_id=? AND user_id=?', id, user.id)) {
      fail(403, '你不在该群聊中。');
    }
    const before = params.has('before') ? parseId(params.get('before'), '分页编号') : Number.MAX_SAFE_INTEGER;
    const msgs = rows(db, `SELECT * FROM (
      SELECT m.id,m.body,m.posted,m.sender=? AS mine,u.uid,u.nickname,u.avatar IS NOT NULL AS hasAvatar,${levelExpr} AS level,
      COALESCE(gm.alias,'') AS senderAlias
      FROM chat_group_msg m JOIN platform_user u ON u.id=m.sender
      LEFT JOIN chat_group_member gm ON gm.group_id=m.group_id AND gm.user_id=m.sender
      WHERE m.group_id=? AND m.id<? ORDER BY m.id DESC LIMIT 81
    ) ORDER BY id ASC`, user.id, id, before);
    const hasMore = msgs.length > 80;
    if (!params.has('before') && msgs.length && request.headers.get('x-sjd-request') === '1') {
      run(db, 'UPDATE chat_group_member SET last_read_id=MAX(last_read_id,?) WHERE group_id=? AND user_id=?',
        msgs.at(-1).id,id,user.id);
    }
    return { messages: hasMore ? msgs.slice(1) : msgs, hasMore };
  }

  if (request.method !== 'POST' || !['groups', 'invite', 'invitations', 'leave', 'rename', 'messages', 'avatar', 'settings'].includes(route)) {
    fail(405, '不支持该请求方式。');
  }
  if (request.headers.get('x-sjd-request') !== '1') fail(403, '请从本站页面操作。');

  return db.transaction(() => {
    // POST /api/groups — 创建群聊
    if (route === 'groups') {
      const name = cleanName(data?.name);
      const invitees = resolveUids(db, data?.uids ?? []).filter(u => u.id !== user.id);
      if (invitees.length > 49) fail(400, '建群时一次最多邀请 49 人。');
      const occupied = new Set(rows(db, 'SELECT group_no FROM chat_group WHERE group_no IS NOT NULL').map(r => r.group_no));
      const groupNo = allocateGroupNo(occupied);
      const now = Date.now();
      const res = run(db, 'INSERT INTO chat_group(name,owner,created_at,group_no) VALUES(?,?,?,?)', name, user.id, now, groupNo);
      const groupId = Number(res.lastInsertRowid);
      run(db, 'INSERT INTO chat_group_member(group_id,user_id,joined_at) VALUES(?,?,?)', groupId, user.id, now);
      inviteMembers(db,groupId,user.id,invitees);
      return { id: groupId, groupNo };
    }

    const id = parseId(data?.id);
    const group = first(db, 'SELECT * FROM chat_group WHERE id=?', id);
    if (!group) fail(404, '群聊不存在。');
    if (route === 'invitations') {
      if (!['accept','decline'].includes(data?.action)) fail(400,'请选择接受或拒绝。');
      if (!first(db,'SELECT 1 FROM chat_group_invite WHERE group_id=? AND user_id=?',id,user.id))
        fail(404,'邀请已处理或已失效。');
      if (data.action==='accept') {
        if (first(db,'SELECT COUNT(*) AS n FROM chat_group_member WHERE group_id=?',id).n>=100)
          fail(409,'群聊已满。');
        run(db,`INSERT OR IGNORE INTO chat_group_member(group_id,user_id,joined_at,last_read_id)
          VALUES(?,?,?,COALESCE((SELECT MAX(msg.id) FROM chat_group_msg msg WHERE msg.group_id=?),0))`,
          id,user.id,Date.now(),id);
      }
      run(db,'DELETE FROM chat_group_invite WHERE group_id=? AND user_id=?',id,user.id);
      return {};
    }
    const isMember = Boolean(first(db, 'SELECT 1 FROM chat_group_member WHERE group_id=? AND user_id=?', id, user.id));
    if (!isMember) fail(403, '你不在该群聊中。');

    // POST /api/groups/invite — 拉人入群
    if (route === 'invite') {
      const invitees = resolveUids(db, data?.uids ?? []).filter(u => u.id !== user.id);
      if (!invitees.length) fail(400, '请至少选择或输入一位要邀请的用户。');
      const currentCount = first(db, 'SELECT COUNT(*) AS n FROM chat_group_member WHERE group_id=?', id).n;
      if (currentCount + invitees.length > 100) fail(409, '群聊人数上限为 100 人。');
      return { added: inviteMembers(db,id,user.id,invitees) };
    }

    // POST /api/groups/rename — 修改群名（仅群主）
    if (route === 'rename') {
      if (group.owner !== user.id) fail(403, '只有群主可以修改群名称。');
      const name = cleanName(data?.name);
      run(db, 'UPDATE chat_group SET name=? WHERE id=?', name, id);
      return { name };
    }

    // POST /api/groups/leave — 退群或群主移出成员
    if (route === 'leave') {
      let targetId = user.id;
      if (data?.uid !== undefined && data?.uid !== null && String(data.uid).trim() !== '') {
        if (group.owner !== user.id) fail(403, '只有群主可以移出其他成员。');
        const target = resolveUids(db, [data.uid])[0];
        if (!target || target.id === user.id) fail(400, '请选择要移出的其他成员。');
        targetId = target.id;
      }
      run(db, 'DELETE FROM chat_group_member WHERE group_id=? AND user_id=?', id, targetId);
      run(db, 'DELETE FROM chat_group_invite WHERE group_id=? AND inviter_id=?', id, targetId);
      const next = first(db, 'SELECT user_id FROM chat_group_member WHERE group_id=? ORDER BY joined_at ASC LIMIT 1', id);
      if (!next) {
        run(db, 'DELETE FROM chat_group WHERE id=?', id);
        return { dissolved: true };
      }
      if (group.owner === targetId) {
        run(db, 'UPDATE chat_group SET owner=? WHERE id=?', next.user_id, id);
      }
      return { dissolved: false };
    }

    // POST /api/groups/avatar — 上传或清除群头像（仅群主）
    if (route === 'avatar') {
      if (group.owner !== user.id) fail(403, '只有群主可以更换群头像。');
      const avatar = validatePngAvatar(data?.avatar ?? null);
      run(db, 'UPDATE chat_group SET avatar=? WHERE id=?', avatar, id);
      return { ok: true, hasAvatar: Boolean(avatar) };
    }

    // POST /api/groups/settings — 本群昵称/备注/置顶/免打扰 + 群主资料/全员禁言
    if (route === 'settings') {
      if (Object.hasOwn(data ?? {}, 'alias')) {
        const alias = typeof data.alias === 'string' ? data.alias.trim() : '';
        if (Array.from(alias).length > 24 || BAD_CHARS.test(alias)) fail(400, '本群昵称须为 0–24 个字符。');
        run(db, 'UPDATE chat_group_member SET alias=? WHERE group_id=? AND user_id=?', alias, id, user.id);
      }
      if (Object.hasOwn(data ?? {}, 'remark')) {
        const remark = typeof data.remark === 'string' ? data.remark.trim() : '';
        if (Array.from(remark).length > 32 || BAD_CHARS.test(remark)) fail(400, '群聊备注须为 0–32 个字符。');
        run(db, 'UPDATE chat_group_member SET remark=? WHERE group_id=? AND user_id=?', remark, id, user.id);
      }
      if (Object.hasOwn(data ?? {}, 'pinned')) {
        run(db, 'UPDATE chat_group_member SET pinned=? WHERE group_id=? AND user_id=?', data.pinned ? 1 : 0, id, user.id);
      }
      if (Object.hasOwn(data ?? {}, 'muted')) {
        run(db, 'UPDATE chat_group_member SET muted=? WHERE group_id=? AND user_id=?', data.muted ? 1 : 0, id, user.id);
      }
      const hasGroupFields = ['name', 'announcement', 'muteAll'].some(k => Object.hasOwn(data ?? {}, k));
      if (hasGroupFields) {
        if (group.owner !== user.id) fail(403, '只有群主可以修改群资料或全员禁言。');
        if (Object.hasOwn(data, 'name')) {
          const name = cleanName(data.name);
          run(db, 'UPDATE chat_group SET name=? WHERE id=?', name, id);
        }
        if (Object.hasOwn(data, 'announcement')) {
          const ann = typeof data.announcement === 'string' ? data.announcement.trim() : '';
          if (Array.from(ann).length > 500 || BAD_CHARS_MULTILINE.test(ann)) fail(400, '群公告须为 0–500 个字符。');
          run(db, 'UPDATE chat_group SET announcement=? WHERE id=?', ann, id);
        }
        if (Object.hasOwn(data, 'muteAll')) {
          run(db, 'UPDATE chat_group SET mute_all=? WHERE id=?', data.muteAll ? 1 : 0, id);
        }
      }
      return { ok: true };
    }

    // POST /api/groups/messages — 群内发言
    if (group.mute_all && group.owner !== user.id) {
      fail(403, '当前群聊已开启全员禁言。');
    }
    const body = typeof data?.body === 'string' ? data.body.trim() : '';
    const text = chatText(body);
    if (!text.trim() || Array.from(text).length > 1000) fail(400, '群消息须为 1–1000 字。');
    const now = Date.now();
    if (first(db, 'SELECT 1 FROM chat_group_msg WHERE sender=? AND posted>? LIMIT 1', user.id, now - 1000)) {
      fail(429, '发言太快，请稍后再试。');
    }
    const res = run(db, 'INSERT INTO chat_group_msg(group_id,sender,body,posted) VALUES(?,?,?,?)', id, user.id, body, now);
    return { id: Number(res.lastInsertRowid) };
  });
}
