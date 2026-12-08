// 阶段 2 消息增强接口：撤回、已读回执、私聊置顶/免打扰、@提及、元数据聚合
import { platformIdentity } from './platform.mjs';

const RECALL_LIMIT_MS = 120 * 1000;
const RECALLED_PLACEHOLDER = '[该消息已撤回]';

class ChatHttpError extends Error {
  constructor(status, message, code = 'CHAT_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, message, code) {
  throw new ChatHttpError(status, message, code);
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

function parseScope(raw, allowed) {
  if (typeof raw !== 'string' || !allowed.includes(raw)) {
    fail(400, '会话范围参数无效。', 'INVALID_SCOPE');
  }
  return raw;
}

async function readJsonBody(request, maxBytes = 32768) {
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
    if (err instanceof ChatHttpError) throw err;
    fail(400, '请求体 JSON 解析失败。', 'INVALID_JSON');
  }
}

function sanitizeAttachmentName(rawName, fallback = 'file.bin') {
  const base = String(rawName || '')
    .replace(/.*[\\/]/g, '')
    .replace(/[\u0000-\u001f\]:]/g, '_')
    .trim();
  const safe = base || fallback;
  return safe.length > 140 ? safe.slice(0, 140) : safe;
}

function findUserByUid(db, uidRaw) {
  const uid = parsePositiveInt(uidRaw, '用户 UID');
  const peer = first(db, 'SELECT id, uid, nickname FROM platform_user WHERE uid=?', uid);
  if (!peer) fail(404, '目标用户不存在。', 'USER_NOT_FOUND');
  return peer;
}

function ensureAcceptedFriend(db, userId, peerId) {
  if (peerId === userId) fail(400, '不能对自己执行该操作。', 'SELF_ACTION');
  const [low, high] = [userId, peerId].sort();
  const rel = first(db, 'SELECT accepted FROM platform_friend WHERE low=? AND high=?', low, high);
  if (!rel?.accepted) fail(403, '只有互为好友才可操作。', 'NOT_FRIEND');
}

function ensureGroupMember(db, groupId, userId) {
  const group = first(db, 'SELECT id, owner FROM chat_group WHERE id=?', groupId);
  if (!group) fail(404, '群聊不存在。', 'GROUP_NOT_FOUND');
  const member = first(db, 'SELECT last_read_id FROM chat_group_member WHERE group_id=? AND user_id=?', groupId, userId);
  if (!member) fail(403, '你不在该群聊中。', 'NOT_GROUP_MEMBER');
  return { group, member };
}

function normalizeSearchScope(db, user, scope, target) {
  if (scope === 'public') {
    return { scope: 'public', channelId: 0, peerLow: '', peerHigh: '', peer: null };
  }
  if (scope === 'group') {
    const groupId = parsePositiveInt(target, '群聊编号');
    const { group } = ensureGroupMember(db, groupId, user.id);
    return { scope: 'group', channelId: groupId, peerLow: '', peerHigh: '', group, peer: null };
  }
  const peer = findUserByUid(db, target);
  ensureAcceptedFriend(db, user.id, peer.id);
  const [peerLow, peerHigh] = [user.id, peer.id].sort();
  return { scope: 'dm', channelId: 0, peerLow, peerHigh, peer };
}

function summarizePinText(rawBody) {
  const clean = String(rawBody || '')
    .replace(/^\[\[quote:[^\]]+\]\]\r?\n?/, '')
    .replace(/\[\[img:\d+:([^\]]+)\]\]/g, '[图片]')
    .replace(/\[\[file:\d+:([^\]:]+):\d+\]\]/g, (_m, name) => `[文件] ${name}`)
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > 80 ? `${clean.slice(0, 80)}…` : (clean || '[消息]');
}

// 统一响应处理函数，捕获业务异常并返回规范 JSON
export async function chatEnhancementsApi(db, request, env, url) {
  try {
    const user = await platformIdentity(request, env);
    if (!user) fail(401, '请先登录平台账号。', 'UNAUTHORIZED');

    const route = url.pathname.slice('/api/chat/'.length);
    const params = url.searchParams;

    if (request.method === 'GET' && route === 'meta') {
      // 1) 私聊元数据（最新消息预览、双方已读游标、置顶与免打扰）
      const friendRows = rows(
        db,
        `SELECT u.id AS peerId, u.uid AS peerUid,
          COALESCE(myPref.pinned, 0) AS pinned,
          COALESCE(myPref.muted, 0) AS muted,
          COALESCE(myPref.dm_last_read_id, 0) AS myLastReadId,
          COALESCE(peerPref.dm_last_read_id, 0) AS peerLastReadId
        FROM platform_friend f
        JOIN platform_user u ON u.id = CASE WHEN f.low=? THEN f.high ELSE f.low END
        LEFT JOIN chat_dm_pref myPref ON myPref.user_id=? AND myPref.peer_id=u.id
        LEFT JOIN chat_dm_pref peerPref ON peerPref.user_id=u.id AND peerPref.peer_id=?
        WHERE f.accepted=1 AND (f.low=? OR f.high=?)`,
        user.id,
        user.id,
        user.id,
        user.id,
        user.id,
      );

      const dmMeta = {};
      for (const f of friendRows) {
        const lastMsg = first(
          db,
          `SELECT id, body, posted,
            EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope='dm' AND r.msg_id=platform_dm.id) AS recalled
          FROM platform_dm
          WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)
          ORDER BY id DESC LIMIT 1`,
          user.id,
          f.peerId,
          f.peerId,
          user.id,
        );
        dmMeta[String(f.peerUid)] = {
          lastMsgId: lastMsg ? Number(lastMsg.id) : 0,
          lastBody: lastMsg ? (lastMsg.recalled ? RECALLED_PLACEHOLDER : lastMsg.body) : '',
          lastPosted: lastMsg ? Number(lastMsg.posted) : null,
          lastRecalled: Boolean(lastMsg?.recalled),
          pinned: Boolean(f.pinned),
          muted: Boolean(f.muted),
          myLastReadId: Number(f.myLastReadId || 0),
          peerLastReadId: Number(f.peerLastReadId || 0),
        };
      }

      // 2) 群聊未读 @ 计数与最后一条撤回标记
      const groupRows = rows(
        db,
        `SELECT g.id AS groupId,
          (SELECT m.id FROM chat_group_msg m WHERE m.group_id=g.id ORDER BY m.id DESC LIMIT 1) AS lastMsgId,
          (SELECT COUNT(*) FROM chat_mention mn
            WHERE mn.scope='group' AND mn.channel_id=g.id AND mn.recipient_id=? AND mn.read_at IS NULL) AS unreadMentions
        FROM chat_group_member gm
        JOIN chat_group g ON g.id=gm.group_id
        WHERE gm.user_id=?`,
        user.id,
        user.id,
      );
      const groupMeta = {};
      for (const g of groupRows) {
        const lastRecalled = g.lastMsgId
          ? Boolean(first(db, `SELECT 1 FROM chat_message_recall WHERE scope='group' AND msg_id=?`, g.lastMsgId))
          : false;
        groupMeta[String(g.groupId)] = {
          lastRecalled,
          unreadMentions: Number(g.unreadMentions || 0),
        };
      }

      // 3) 公开大厅最后一条撤回状态与未读 @ 计数
      const publicLast = first(db, 'SELECT id FROM platform_chat ORDER BY id DESC LIMIT 1');
      const publicLastRecalled = publicLast
        ? Boolean(first(db, `SELECT 1 FROM chat_message_recall WHERE scope='public' AND msg_id=?`, publicLast.id))
        : false;
      const publicUnreadMentions = Number(
        first(
          db,
          `SELECT COUNT(*) AS n FROM chat_mention WHERE scope='public' AND channel_id=0 AND recipient_id=? AND read_at IS NULL`,
          user.id,
        )?.n || 0,
      );

      return jsonResponse({
        dmMeta,
        groupMeta,
        publicMeta: {
          lastRecalled: publicLastRecalled,
          unreadMentions: publicUnreadMentions,
        },
      });
    }

    if (request.method === 'GET' && route === 'state') {
      const scope = parseScope(params.get('scope'), ['public', 'group', 'dm']);

      if (scope === 'public') {
        const recalledRows = rows(
          db,
          `SELECT r.msg_id AS id FROM chat_message_recall r WHERE r.scope='public' ORDER BY r.msg_id DESC LIMIT 200`,
        );
        const mentionRows = rows(
          db,
          `SELECT msg_id AS id FROM chat_mention WHERE scope='public' AND channel_id=0 AND recipient_id=? AND read_at IS NULL`,
          user.id,
        );
        return jsonResponse({
          recalledIds: recalledRows.map((r) => Number(r.id)),
          receipts: {},
          unreadMentionIds: mentionRows.map((r) => Number(r.id)),
        });
      }

      if (scope === 'group') {
        const groupId = parsePositiveInt(params.get('target'), '群聊编号');
        ensureGroupMember(db, groupId, user.id);

        const recalledRows = rows(
          db,
          `SELECT r.msg_id AS id
          FROM chat_message_recall r
          JOIN chat_group_msg m ON m.id=r.msg_id
          WHERE r.scope='group' AND m.group_id=?
          ORDER BY r.msg_id DESC LIMIT 300`,
          groupId,
        );
        const readerRows = rows(
          db,
          `SELECT u.uid, u.nickname, gm.last_read_id AS lastReadId
          FROM chat_group_member gm
          JOIN platform_user u ON u.id=gm.user_id
          WHERE gm.group_id=? AND gm.user_id<>? AND gm.last_read_id>0`,
          groupId,
          user.id,
        );
        const mentionRows = rows(
          db,
          `SELECT msg_id AS id FROM chat_mention
          WHERE scope='group' AND channel_id=? AND recipient_id=? AND read_at IS NULL`,
          groupId,
          user.id,
        );
        return jsonResponse({
          recalledIds: recalledRows.map((r) => Number(r.id)),
          receipts: {
            readers: readerRows.map((r) => ({
              uid: Number(r.uid),
              nickname: r.nickname,
              lastReadId: Number(r.lastReadId),
            })),
          },
          unreadMentionIds: mentionRows.map((r) => Number(r.id)),
        });
      }

      // scope === 'dm'
      const peer = findUserByUid(db, params.get('target'));
      ensureAcceptedFriend(db, user.id, peer.id);

      const recalledRows = rows(
        db,
        `SELECT r.msg_id AS id
        FROM chat_message_recall r
        JOIN platform_dm d ON d.id=r.msg_id
        WHERE r.scope='dm' AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?))
        ORDER BY r.msg_id DESC LIMIT 300`,
        user.id,
        peer.id,
        peer.id,
        user.id,
      );
      const myPref = first(db, 'SELECT dm_last_read_id FROM chat_dm_pref WHERE user_id=? AND peer_id=?', user.id, peer.id);
      const peerPref = first(db, 'SELECT dm_last_read_id FROM chat_dm_pref WHERE user_id=? AND peer_id=?', peer.id, user.id);

      return jsonResponse({
        recalledIds: recalledRows.map((r) => Number(r.id)),
        receipts: {
          myLastReadId: Number(myPref?.dm_last_read_id || 0),
          peerLastReadId: Number(peerPref?.dm_last_read_id || 0),
        },
        unreadMentionIds: [],
      });
    }

    if (request.method === 'GET' && route === 'pins') {
      const scope = parseScope(params.get('scope'), ['public', 'group', 'dm']);
      const ctx = normalizeSearchScope(db, user, scope, params.get('target'));
      const pinRows = rows(
        db,
        `SELECT p.id, p.msg_id AS msgId, p.sender_name AS senderName, p.snippet, p.pinned_at AS pinnedAt,
          u.nickname AS pinnedByName
        FROM chat_message_pin p
        LEFT JOIN platform_user u ON u.id=p.pinned_by
        WHERE p.scope=? AND p.channel_id=? AND p.peer_low=? AND p.peer_high=?
          AND NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope=p.scope AND r.msg_id=p.msg_id)
        ORDER BY p.pinned_at DESC LIMIT 5`,
        ctx.scope,
        ctx.channelId,
        ctx.peerLow,
        ctx.peerHigh,
      );
      return jsonResponse({
        pins: pinRows.map((r) => ({
          id: Number(r.id),
          msgId: Number(r.msgId),
          senderName: r.senderName,
          snippet: r.snippet,
          pinnedByName: r.pinnedByName || '成员',
          pinnedAt: Number(r.pinnedAt),
        })),
      });
    }

    if (request.method === 'GET' && route === 'search') {
      const scope = parseScope(params.get('scope'), ['public', 'group', 'dm']);
      const ctx = normalizeSearchScope(db, user, scope, params.get('target'));
      const q = String(params.get('q') || '').trim();
      const kind = ['all', 'image', 'file'].includes(params.get('kind')) ? params.get('kind') : 'all';

      const conditions = [
        `NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope=? AND r.msg_id=m.id)`,
      ];
      const bindArgs = [ctx.scope];
      if (kind === 'image') {
        conditions.push(`m.body LIKE '%[[img:%'`);
      } else if (kind === 'file') {
        conditions.push(`m.body LIKE '%[[file:%'`);
      }
      if (q) {
        conditions.push(`m.body LIKE ?`);
        bindArgs.push(`%${q}%`);
      }

      let found = [];
      if (ctx.scope === 'public') {
        found = rows(
          db,
          `SELECT m.id, m.body, m.posted, u.uid, u.nickname AS sender, u.avatar IS NOT NULL AS hasAvatar
          FROM platform_chat m
          JOIN platform_user u ON u.id=m.user_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY m.id DESC LIMIT 50`,
          ...bindArgs,
        );
      } else if (ctx.scope === 'group') {
        conditions.unshift('m.group_id=?');
        found = rows(
          db,
          `SELECT m.id, m.body, m.posted, u.uid, u.nickname AS sender, u.avatar IS NOT NULL AS hasAvatar
          FROM chat_group_msg m
          JOIN platform_user u ON u.id=m.sender
          WHERE ${conditions.join(' AND ')}
          ORDER BY m.id DESC LIMIT 50`,
          ctx.channelId,
          ...bindArgs,
        );
      } else {
        conditions.unshift('((m.sender=? AND m.recipient=?) OR (m.sender=? AND m.recipient=?))');
        found = rows(
          db,
          `SELECT m.id, m.body, m.posted, u.uid, u.nickname AS sender, u.avatar IS NOT NULL AS hasAvatar
          FROM platform_dm m
          JOIN platform_user u ON u.id=m.sender
          WHERE ${conditions.join(' AND ')}
          ORDER BY m.id DESC LIMIT 50`,
          user.id,
          ctx.peer.id,
          ctx.peer.id,
          user.id,
          ...bindArgs,
        );
      }

      return jsonResponse({
        results: found.map((r) => ({
          id: Number(r.id),
          uid: Number(r.uid),
          sender: r.sender,
          hasAvatar: Boolean(r.hasAvatar),
          body: r.body,
          posted: Number(r.posted),
        })),
      });
    }

    if (request.method === 'GET' && route.startsWith('attachment/')) {
      const id = parsePositiveInt(route.slice('attachment/'.length), '附件编号');
      const att = first(
        db,
        'SELECT id, scope, channel_id, uploader_id, kind, filename, mime, size, content FROM chat_attachment WHERE id=?',
        id,
      );
      if (!att) {
        fail(404, '附件不存在。', 'ATTACHMENT_NOT_FOUND');
      }
      if (att.scope === 'group') {
        ensureGroupMember(db, Number(att.channel_id), user.id);
      } else if (att.scope === 'dm') {
        if (user.id !== att.uploader_id && Number(user.uid) !== Number(att.channel_id)) {
          fail(403, '无权查看该私聊附件。', 'ATTACHMENT_FORBIDDEN');
        }
      }

      const safeContentType = att.kind === 'image' && /^image\/(jpeg|png|webp|gif)$/i.test(att.mime)
        ? att.mime
        : 'application/octet-stream';
      const headers = {
        'Content-Type': safeContentType,
        'Content-Length': String(att.size),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=86400',
      };
      if (att.kind === 'file') {
        headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(att.filename)}`;
      }
      return new Response(att.content, { status: 200, headers });
    }

    if (request.method !== 'POST') {
      fail(405, '不支持该请求方式。', 'METHOD_NOT_ALLOWED');
    }
    if (request.headers.get('x-sjd-request') !== '1') {
      fail(403, '请从客户端或本站页面操作。', 'FORBIDDEN_HEADER');
    }

    if (route === 'attachments') {
      const body = await readJsonBody(request, 3_600_000);
      const scope = parseScope(body.scope, ['public', 'group', 'dm']);
      const kind = body.kind === 'image' || body.kind === 'file' ? body.kind : null;
      if (!kind) {
        fail(400, '附件类型仅支持 image 或 file。', 'INVALID_ATTACHMENT_KIND');
      }

      let channelId = 0;
      if (scope === 'group') {
        channelId = parsePositiveInt(body.channelId, '群聊编号');
        ensureGroupMember(db, channelId, user.id);
      } else if (scope === 'dm') {
        const peer = findUserByUid(db, body.channelId);
        ensureAcceptedFriend(db, user.id, peer.id);
        channelId = Number(peer.uid);
      }

      const rawBase64 = typeof body.contentBase64 === 'string'
        ? body.contentBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '')
        : '';
      if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
        fail(400, '附件编码内容无效。', 'INVALID_ATTACHMENT_DATA');
      }
      if (kind === 'image' && rawBase64.length > 260_000) {
        fail(413, '图片体积超过 250KB 上限，请压缩后再发送。', 'ATTACHMENT_TOO_LARGE');
      }
      if (kind === 'file' && rawBase64.length > 2_850_000) {
        fail(413, '文件体积超过 2MB 上限。', 'ATTACHMENT_TOO_LARGE');
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength < 1) {
        fail(400, '附件内容不能为空。', 'EMPTY_ATTACHMENT');
      }
      if (kind === 'image' && buffer.byteLength > 250 * 1024) {
        fail(413, '图片体积超过 250KB 上限。', 'ATTACHMENT_TOO_LARGE');
      }
      if (kind === 'file' && buffer.byteLength > 2 * 1024 * 1024) {
        fail(413, '文件体积超过 2MB 上限。', 'ATTACHMENT_TOO_LARGE');
      }

      const rawMime = typeof body.mime === 'string' ? body.mime.trim().slice(0, 120) : '';
      let mime = rawMime || (kind === 'image' ? 'image/jpeg' : 'application/octet-stream');
      if (kind === 'image') {
        if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(mime)) {
          fail(400, '仅支持 JPG/PNG/WebP/GIF 格式图片。', 'UNSUPPORTED_IMAGE_TYPE');
        }
        if (mime.toLowerCase() === 'image/jpg') mime = 'image/jpeg';
      }

      const filename = sanitizeAttachmentName(
        body.filename,
        kind === 'image' ? 'image.jpg' : 'attachment.bin',
      );
      const now = Date.now();
      const result = run(
        db,
        'INSERT INTO chat_attachment(scope, channel_id, uploader_id, kind, filename, mime, size, content, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        scope,
        channelId,
        user.id,
        kind,
        filename,
        mime,
        buffer.byteLength,
        buffer,
        now,
      );
      const id = Number(result.lastInsertRowid);
      const token = kind === 'image'
        ? `[[img:${id}:${filename}]]`
        : `[[file:${id}:${filename}:${buffer.byteLength}]]`;
      return jsonResponse({
        id,
        kind,
        filename,
        mime,
        size: buffer.byteLength,
        url: `/api/chat/attachment/${id}`,
        token,
      }, 201);
    }

    const body = await readJsonBody(request);

    if (route === 'recall') {
      const scope = parseScope(body.scope, ['public', 'group', 'dm']);
      const msgId = parsePositiveInt(body.id, '消息编号');
      const now = Date.now();

      return db.transaction(() => {
        if (scope === 'public') {
          const msg = first(db, 'SELECT id, user_id AS sender, posted FROM platform_chat WHERE id=?', msgId);
          if (!msg) fail(404, '消息不存在。', 'MSG_NOT_FOUND');
          if (msg.sender !== user.id) fail(403, '只能撤回自己发送的消息。', 'RECALL_FORBIDDEN');
          if (now - Number(msg.posted) > RECALL_LIMIT_MS) fail(403, '消息发送已超过 2 分钟，无法撤回。', 'RECALL_EXPIRED');
        } else if (scope === 'group') {
          const msg = first(db, 'SELECT id, group_id AS groupId, sender, posted FROM chat_group_msg WHERE id=?', msgId);
          if (!msg) fail(404, '群消息不存在。', 'MSG_NOT_FOUND');
          const { group } = ensureGroupMember(db, Number(msg.groupId), user.id);
          const isOwner = group.owner === user.id;
          if (msg.sender !== user.id && !isOwner) fail(403, '只有发送者或群主可以撤回该消息。', 'RECALL_FORBIDDEN');
          if (!isOwner && now - Number(msg.posted) > RECALL_LIMIT_MS) {
            fail(403, '消息发送已超过 2 分钟，无法撤回。', 'RECALL_EXPIRED');
          }
        } else {
          const msg = first(db, 'SELECT id, sender, recipient, posted FROM platform_dm WHERE id=?', msgId);
          if (!msg) fail(404, '私聊消息不存在。', 'MSG_NOT_FOUND');
          if (msg.sender !== user.id && msg.recipient !== user.id) fail(403, '无权访问该私聊消息。', 'RECALL_FORBIDDEN');
          if (msg.sender !== user.id) fail(403, '只能撤回自己发送的消息。', 'RECALL_FORBIDDEN');
          if (now - Number(msg.posted) > RECALL_LIMIT_MS) fail(403, '消息发送已超过 2 分钟，无法撤回。', 'RECALL_EXPIRED');
        }

        run(
          db,
          'INSERT OR IGNORE INTO chat_message_recall(scope, msg_id, recalled_by, recalled_at) VALUES(?,?,?,?)',
          scope,
          msgId,
          user.id,
          now,
        );
        if (scope === 'public' || scope === 'group') {
          run(
            db,
            'UPDATE chat_mention SET read_at=COALESCE(read_at, ?) WHERE scope=? AND msg_id=?',
            now,
            scope,
            msgId,
          );
        }
        return jsonResponse({ ok: true, scope, id: msgId });
      });
    }

    if (route === 'read') {
      const scope = parseScope(body.scope, ['public', 'group', 'dm']);
      const now = Date.now();

      return db.transaction(() => {
        if (scope === 'public') {
          const maxId = body.lastMsgId
            ? parsePositiveInt(body.lastMsgId, '消息编号')
            : Number(first(db, 'SELECT COALESCE(MAX(id), 0) AS maxId FROM platform_chat')?.maxId || 0);
          run(
            db,
            `UPDATE chat_mention SET read_at=? WHERE scope='public' AND channel_id=0 AND recipient_id=? AND read_at IS NULL AND msg_id<=?`,
            now,
            user.id,
            maxId,
          );
          return jsonResponse({ ok: true, lastReadId: maxId });
        }

        if (scope === 'group') {
          const groupId = parsePositiveInt(body.target, '群聊编号');
          ensureGroupMember(db, groupId, user.id);
          const maxId = body.lastMsgId
            ? parsePositiveInt(body.lastMsgId, '消息编号')
            : Number(first(db, 'SELECT COALESCE(MAX(id), 0) AS maxId FROM chat_group_msg WHERE group_id=?', groupId)?.maxId || 0);
          run(
            db,
            'UPDATE chat_group_member SET last_read_id=MAX(last_read_id, ?) WHERE group_id=? AND user_id=?',
            maxId,
            groupId,
            user.id,
          );
          run(
            db,
            `UPDATE chat_mention SET read_at=? WHERE scope='group' AND channel_id=? AND recipient_id=? AND read_at IS NULL AND msg_id<=?`,
            now,
            groupId,
            user.id,
            maxId,
          );
          const updated = first(db, 'SELECT last_read_id FROM chat_group_member WHERE group_id=? AND user_id=?', groupId, user.id);
          return jsonResponse({ ok: true, lastReadId: Number(updated?.last_read_id || 0) });
        }

        // scope === 'dm'
        const peer = findUserByUid(db, body.target);
        ensureAcceptedFriend(db, user.id, peer.id);
        const maxId = body.lastMsgId
          ? parsePositiveInt(body.lastMsgId, '消息编号')
          : Number(
              first(
                db,
                `SELECT COALESCE(MAX(id), 0) AS maxId FROM platform_dm
                WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)`,
                user.id,
                peer.id,
                peer.id,
                user.id,
              )?.maxId || 0,
            );
        run(
          db,
          `INSERT INTO chat_dm_pref(user_id, peer_id, pinned, muted, dm_last_read_id)
          VALUES(?, ?, 0, 0, ?)
          ON CONFLICT(user_id, peer_id) DO UPDATE SET dm_last_read_id=MAX(chat_dm_pref.dm_last_read_id, excluded.dm_last_read_id)`,
          user.id,
          peer.id,
          maxId,
        );
        run(
          db,
          `UPDATE user_notification SET read=1 WHERE recipient=? AND actor=? AND kind='dm' AND target_id=? AND read=0`,
          user.id,
          peer.id,
          peer.uid,
        );
        const updated = first(db, 'SELECT dm_last_read_id FROM chat_dm_pref WHERE user_id=? AND peer_id=?', user.id, peer.id);
        return jsonResponse({ ok: true, lastReadId: Number(updated?.dm_last_read_id || 0) });
      });
    }

    if (route === 'dm-settings') {
      const peer = findUserByUid(db, body.uid);
      ensureAcceptedFriend(db, user.id, peer.id);

      return db.transaction(() => {
        const current = first(db, 'SELECT pinned, muted FROM chat_dm_pref WHERE user_id=? AND peer_id=?', user.id, peer.id);
        const pinned = typeof body.pinned === 'boolean' ? (body.pinned ? 1 : 0) : Number(current?.pinned || 0);
        const muted = typeof body.muted === 'boolean' ? (body.muted ? 1 : 0) : Number(current?.muted || 0);

        run(
          db,
          `INSERT INTO chat_dm_pref(user_id, peer_id, pinned, muted, dm_last_read_id)
          VALUES(?, ?, ?, ?, 0)
          ON CONFLICT(user_id, peer_id) DO UPDATE SET pinned=excluded.pinned, muted=excluded.muted`,
          user.id,
          peer.id,
          pinned,
          muted,
        );
        return jsonResponse({ ok: true, pinned: Boolean(pinned), muted: Boolean(muted) });
      });
    }

    if (route === 'mentions') {
      const scope = parseScope(body.scope, ['public', 'group']);
      if (!Array.isArray(body.mentionUids)) {
        fail(400, 'mentionUids 必须为数组。', 'INVALID_MENTIONS');
      }
      const uniqueUids = [...new Set(body.mentionUids.map((v) => Number(v)).filter((n) => Number.isSafeInteger(n) && n >= 1))].slice(0, 20);
      if (!uniqueUids.length) {
        return jsonResponse({ ok: true, count: 0 });
      }

      const now = Date.now();
      return db.transaction(() => {
        let channelId = 0;
        let msgId = 0;

        if (scope === 'group') {
          channelId = parsePositiveInt(body.target, '群聊编号');
          ensureGroupMember(db, channelId, user.id);
          if (body.msgId !== undefined && body.msgId !== null) {
            msgId = parsePositiveInt(body.msgId, '消息编号');
            const msg = first(db, 'SELECT id FROM chat_group_msg WHERE id=? AND group_id=? AND sender=?', msgId, channelId, user.id);
            if (!msg) fail(403, '消息不存在或无权绑定 @ 提醒。', 'MENTION_FORBIDDEN');
          } else {
            const latest = first(db, 'SELECT id FROM chat_group_msg WHERE group_id=? AND sender=? ORDER BY id DESC LIMIT 1', channelId, user.id);
            if (!latest) fail(404, '未找到对应的已发送消息。', 'MSG_NOT_FOUND');
            msgId = Number(latest.id);
          }
        } else {
          if (body.msgId !== undefined && body.msgId !== null) {
            msgId = parsePositiveInt(body.msgId, '消息编号');
            const msg = first(db, 'SELECT id FROM platform_chat WHERE id=? AND user_id=?', msgId, user.id);
            if (!msg) fail(403, '消息不存在或无权绑定 @ 提醒。', 'MENTION_FORBIDDEN');
          } else {
            const latest = first(db, 'SELECT id FROM platform_chat WHERE user_id=? ORDER BY id DESC LIMIT 1', user.id);
            if (!latest) fail(404, '未找到对应的已发送消息。', 'MSG_NOT_FOUND');
            msgId = Number(latest.id);
          }
        }

        let inserted = 0;
        for (const targetUid of uniqueUids) {
          if (targetUid === Number(user.uid)) continue;
          const targetUser = first(db, 'SELECT id FROM platform_user WHERE uid=?', targetUid);
          if (!targetUser) continue;
          if (scope === 'group') {
            const inGroup = first(db, 'SELECT 1 FROM chat_group_member WHERE group_id=? AND user_id=?', channelId, targetUser.id);
            if (!inGroup) continue;
          }
          const exists = first(
            db,
            'SELECT 1 FROM chat_mention WHERE scope=? AND channel_id=? AND msg_id=? AND recipient_id=?',
            scope,
            channelId,
            msgId,
            targetUser.id,
          );
          if (!exists) {
            run(
              db,
              'INSERT INTO chat_mention(scope, channel_id, msg_id, sender_id, recipient_id, created_at, read_at) VALUES(?,?,?,?,?,?,NULL)',
              scope,
              channelId,
              msgId,
              user.id,
              targetUser.id,
              now,
            );
            inserted += 1;
          }
        }
        return jsonResponse({ ok: true, count: inserted, msgId });
      });
    }

    if (route === 'pin') {
      const scope = parseScope(body.scope, ['public', 'group', 'dm']);
      const msgId = parsePositiveInt(body.msgId, '消息编号');
      const action = body.action === 'unpin' ? 'unpin' : 'pin';
      const ctx = normalizeSearchScope(db, user, scope, body.target);

      let msg = null;
      if (ctx.scope === 'public') {
        msg = first(
          db,
          `SELECT c.id, c.user_id AS senderId, c.body, u.nickname AS senderName
          FROM platform_chat c JOIN platform_user u ON u.id=c.user_id WHERE c.id=?`,
          msgId,
        );
      } else if (ctx.scope === 'group') {
        msg = first(
          db,
          `SELECT m.id, m.sender AS senderId, m.body, u.nickname AS senderName
          FROM chat_group_msg m JOIN platform_user u ON u.id=m.sender WHERE m.id=? AND m.group_id=?`,
          msgId,
          ctx.channelId,
        );
      } else {
        msg = first(
          db,
          `SELECT d.id, d.sender AS senderId, d.body, u.nickname AS senderName
          FROM platform_dm d JOIN platform_user u ON u.id=d.sender
          WHERE d.id=? AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?))`,
          msgId,
          user.id,
          ctx.peer.id,
          ctx.peer.id,
          user.id,
        );
      }
      if (!msg) fail(404, '消息不存在或无权操作。', 'MSG_NOT_FOUND');

      if (action === 'pin') {
        const recalled = first(db, 'SELECT 1 FROM chat_message_recall WHERE scope=? AND msg_id=?', ctx.scope, msgId);
        if (recalled) fail(400, '已撤回的消息不能置顶。', 'RECALLED_MSG');
        if (ctx.scope === 'public' && msg.senderId !== user.id && user.role !== 'admin' && !user.isModerator) {
          fail(403, '大厅仅支持置顶自己的消息或由版主/管理员置顶。', 'PIN_FORBIDDEN');
        }
      }

      return db.transaction(() => {
        if (action === 'unpin') {
          run(
            db,
            'DELETE FROM chat_message_pin WHERE scope=? AND channel_id=? AND peer_low=? AND peer_high=? AND msg_id=?',
            ctx.scope,
            ctx.channelId,
            ctx.peerLow,
            ctx.peerHigh,
            msgId,
          );
        } else {
          run(
            db,
            `INSERT INTO chat_message_pin(scope, channel_id, peer_low, peer_high, msg_id, sender_name, snippet, pinned_by, pinned_at)
            VALUES(?,?,?,?,?,?,?,?,?)
            ON CONFLICT(scope, channel_id, peer_low, peer_high, msg_id)
            DO UPDATE SET snippet=excluded.snippet, pinned_by=excluded.pinned_by, pinned_at=excluded.pinned_at`,
            ctx.scope,
            ctx.channelId,
            ctx.peerLow,
            ctx.peerHigh,
            msgId,
            msg.senderName || '成员',
            summarizePinText(msg.body),
            user.id,
            Date.now(),
          );
          const allPins = rows(
            db,
            `SELECT id FROM chat_message_pin
            WHERE scope=? AND channel_id=? AND peer_low=? AND peer_high=?
            ORDER BY pinned_at DESC`,
            ctx.scope,
            ctx.channelId,
            ctx.peerLow,
            ctx.peerHigh,
          );
          if (allPins.length > 5) {
            for (const oldPin of allPins.slice(5)) {
              run(db, 'DELETE FROM chat_message_pin WHERE id=?', oldPin.id);
            }
          }
        }
        const latestPins = rows(
          db,
          `SELECT p.id, p.msg_id AS msgId, p.sender_name AS senderName, p.snippet, p.pinned_at AS pinnedAt,
            u.nickname AS pinnedByName
          FROM chat_message_pin p
          LEFT JOIN platform_user u ON u.id=p.pinned_by
          WHERE p.scope=? AND p.channel_id=? AND p.peer_low=? AND p.peer_high=?
            AND NOT EXISTS(SELECT 1 FROM chat_message_recall r WHERE r.scope=p.scope AND r.msg_id=p.msg_id)
          ORDER BY p.pinned_at DESC LIMIT 5`,
          ctx.scope,
          ctx.channelId,
          ctx.peerLow,
          ctx.peerHigh,
        );
        return jsonResponse({
          ok: true,
          pins: latestPins.map((r) => ({
            id: Number(r.id),
            msgId: Number(r.msgId),
            senderName: r.senderName,
            snippet: r.snippet,
            pinnedByName: r.pinnedByName || '成员',
            pinnedAt: Number(r.pinnedAt),
          })),
        });
      });
    }

    fail(404, '消息增强接口不存在。', 'NOT_FOUND');
  } catch (err) {
    if (err instanceof ChatHttpError) {
      return jsonResponse({ error: err.message, code: err.code }, err.status);
    }
    console.error('[chat-enhancements]', err);
    return jsonResponse({ error: '消息服务内部错误。', code: 'INTERNAL_ERROR' }, 500);
  }
}
