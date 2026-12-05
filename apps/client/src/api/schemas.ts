import { z } from 'zod';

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

/** 退出登录返回 */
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
  hasAvatar: z.union([z.boolean(), z.number()]).transform(Boolean),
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
  hasAvatar: z.union([z.boolean(), z.number()]).transform(Boolean),
  announcement: z.string().default(''),
  muteAll: z.union([z.boolean(), z.number()]).transform(Boolean).optional(),
  isOwner: z.union([z.boolean(), z.number()]).transform(Boolean),
  createdAt: z.number(),
  alias: z.string().default(''),
  remark: z.string().default(''),
  pinned: z.union([z.boolean(), z.number()]).transform(Boolean),
  muted: z.union([z.boolean(), z.number()]).transform(Boolean),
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

/** 群消息 */
export const groupMessageSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  mine: z.union([z.boolean(), z.number()]).transform(Boolean),
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: z.union([z.boolean(), z.number()]).transform(Boolean),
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
  hasAvatar: z.union([z.boolean(), z.number()]).transform(Boolean),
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
  mine: z.union([z.boolean(), z.number()]).transform(Boolean),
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
