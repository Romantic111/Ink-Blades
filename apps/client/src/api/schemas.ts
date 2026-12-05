import { z } from 'zod';

const boolFlagSchema = z.union([z.boolean(), z.number()]).transform(Boolean);

/** 平台用户档案 */
export const userSchema = z.object({
  qq: z.string(),
  nickname: z.string(),
  role: z.enum(['member', 'player', 'judge', 'admin']),
  uid: z.number(),
  xp: z.number(),
  level: z.number(),
  hasAvatar: z.boolean(),
});
export type PlatformUser = z.infer<typeof userSchema>;

/** 登录 / 注册入参校验 */
export const loginInputSchema = z.object({
  qq: z.string().trim().regex(/^[1-9][0-9]{4,19}$/, '请输入 5–20 位有效 QQ 号（首位不能为 0）。'),
  password: z.string().min(8, '密码长度需在 8–128 位之间。').max(128, '密码长度需在 8–128 位之间。'),
  remember: z.boolean().default(true),
});

export const registerInputSchema = loginInputSchema.extend({
  nickname: z
    .string()
    .trim()
    .min(1, '昵称不能为空。')
    .refine(v => Array.from(v).length <= 24, '昵称最多 24 个字符。')
    .refine(v => !/^[0-9]+$/.test(v), '昵称须包含至少一个非数字字符。'),
});

/** 认证返回 */
export const authResponseSchema = z.object({
  ok: z.boolean(),
  token: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  expiresAt: z.number().optional(),
});

/** 当前会话查询返回 */
export const sessionResponseSchema = z.object({
  user: userSchema.nullable(),
});

/** 通用成功返回 */
export const okResponseSchema = z.object({
  ok: z.boolean().optional(),
});

/** 公共聊天室消息 */
export const publicMessageSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  nickname: z.string(),
  uid: z.number(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
});
export type PublicMessage = z.infer<typeof publicMessageSchema>;

export const publicChatResponseSchema = z.object({
  messages: z.array(publicMessageSchema),
});

/** 群聊列表项 */
export const groupItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  groupNo: z.number().nullable().optional(),
  hasAvatar: boolFlagSchema,
  announcement: z.string().default(''),
  muteAll: boolFlagSchema.optional(),
  isOwner: boolFlagSchema,
  createdAt: z.number(),
  alias: z.string().default(''),
  remark: z.string().default(''),
  pinned: boolFlagSchema,
  muted: boolFlagSchema,
  ownerUid: z.number(),
  ownerNickname: z.string(),
  unread: z.number().default(0),
  memberCount: z.number().default(1),
  lastBody: z.string().nullable().optional(),
  lastPosted: z.number().nullable().optional(),
});
export type GroupItem = z.infer<typeof groupItemSchema>;

export const groupsResponseSchema = z.object({
  groups: z.array(groupItemSchema),
});

/** 群聊邀请 */
export const groupInvitationSchema = z.object({
  id: z.number(),
  name: z.string(),
  groupNo: z.number().nullable().optional(),
  hasAvatar: boolFlagSchema,
  inviter: z.string(),
});
export type GroupInvitation = z.infer<typeof groupInvitationSchema>;

export const groupInvitationsResponseSchema = z.object({
  invitations: z.array(groupInvitationSchema),
});

/** 群成员与详情 */
export const groupMemberSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  isOwner: boolFlagSchema,
  joinedAt: z.number(),
  alias: z.string().default(''),
});
export type GroupMember = z.infer<typeof groupMemberSchema>;

export const groupDetailSchema = z.object({
  id: z.number(),
  name: z.string(),
  groupNo: z.number().nullable().optional(),
  hasAvatar: boolFlagSchema,
  announcement: z.string().default(''),
  muteAll: boolFlagSchema,
  isOwner: boolFlagSchema,
  createdAt: z.number(),
  ownerUid: z.number(),
  myAlias: z.string().default(''),
  myRemark: z.string().default(''),
  myPinned: boolFlagSchema,
  myMuted: boolFlagSchema,
});
export type GroupDetail = z.infer<typeof groupDetailSchema>;

export const groupDetailResponseSchema = z.object({
  group: groupDetailSchema,
  members: z.array(groupMemberSchema),
});

export const createGroupResponseSchema = z.object({
  id: z.number(),
  groupNo: z.number().optional(),
});

export const sendGroupMessageResponseSchema = z.object({
  id: z.number(),
});

export const leaveGroupResponseSchema = z.object({
  dissolved: z.boolean(),
});

/** 群消息 */
export const groupMessageSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  mine: boolFlagSchema,
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  senderAlias: z.string().default(''),
});
export type GroupMessage = z.infer<typeof groupMessageSchema>;

export const groupMessagesResponseSchema = z.object({
  messages: z.array(groupMessageSchema),
  hasMore: z.boolean().optional(),
});

/** 好友列表项 */
export const friendItemSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  level: z.number(),
  hasAvatar: boolFlagSchema,
  accepted: z.boolean(),
  outgoing: z.boolean(),
  unread: z.number().default(0),
  categoryId: z.number().nullable().optional(),
});
export type FriendItem = z.infer<typeof friendItemSchema>;

export const friendsResponseSchema = z.object({
  friends: z.array(friendItemSchema),
  categories: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        position: z.number(),
      })
    )
    .optional(),
});

/** 私聊消息 */
export const directMessageSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  mine: boolFlagSchema,
});
export type DirectMessage = z.infer<typeof directMessageSchema>;

export const directMessagesResponseSchema = z.object({
  messages: z.array(directMessageSchema),
});

/** 通知未读计数 */
export const notificationCountSchema = z.object({
  unread: z.number().default(0),
  spaceUnread: z.number().default(0),
  friendUnread: z.number().default(0),
  groups: z.number().default(0),
  invitations: z.number().default(0),
  direct: z.number().default(0),
});
export type NotificationCounts = z.infer<typeof notificationCountSchema>;

/** 阶段 2 消息增强：元数据 / 状态 / 撤回 / 已读 / @提及 */
export const dmMetaItemSchema = z.object({
  lastMsgId: z.number().default(0),
  lastBody: z.string().default(''),
  lastPosted: z.number().nullable().optional(),
  lastRecalled: z.boolean().default(false),
  pinned: z.boolean().default(false),
  muted: z.boolean().default(false),
  myLastReadId: z.number().default(0),
  peerLastReadId: z.number().default(0),
});
export type DmMetaItem = z.infer<typeof dmMetaItemSchema>;

export const groupMetaItemSchema = z.object({
  lastRecalled: z.boolean().default(false),
  unreadMentions: z.number().default(0),
});

export const chatMetaResponseSchema = z.object({
  dmMeta: z.record(dmMetaItemSchema),
  groupMeta: z.record(groupMetaItemSchema),
  publicMeta: z.object({
    lastRecalled: z.boolean().default(false),
    unreadMentions: z.number().default(0),
  }),
});
export type ChatMetaResponse = z.infer<typeof chatMetaResponseSchema>;

export const groupReaderSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  lastReadId: z.number(),
});
export type GroupReader = z.infer<typeof groupReaderSchema>;

export const chatStateResponseSchema = z.object({
  recalledIds: z.array(z.number()),
  receipts: z.object({
    myLastReadId: z.number().optional(),
    peerLastReadId: z.number().optional(),
    readers: z.array(groupReaderSchema).optional(),
  }),
  unreadMentionIds: z.array(z.number()),
});
export type ChatStateResponse = z.infer<typeof chatStateResponseSchema>;

export const recallResponseSchema = z.object({
  ok: z.boolean(),
  scope: z.enum(['public', 'group', 'dm']),
  id: z.number(),
});

export const readResponseSchema = z.object({
  ok: z.boolean(),
  lastReadId: z.number(),
});

export const dmSettingsResponseSchema = z.object({
  ok: z.boolean(),
  pinned: z.boolean(),
  muted: z.boolean(),
});

export const mentionsResponseSchema = z.object({
  ok: z.boolean(),
  count: z.number(),
  msgId: z.number().optional(),
});
