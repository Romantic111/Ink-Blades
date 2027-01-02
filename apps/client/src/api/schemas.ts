import { z } from 'zod';

const boolFlagSchema = z.union([z.boolean(), z.number()]).transform(Boolean);

/** 平台用户档案 */
export const userSchema = z.object({
  qq: z.string(),
  nickname: z.string(),
  role: z.enum(['member', 'player', 'judge', 'admin']),
  isModerator: z.boolean().default(false),
  uid: z.number(),
  xp: z.number(),
  level: z.number(),
  hasAvatar: z.boolean(),
});
export type PlatformUser = z.infer<typeof userSchema>;

/** 登录 / 注册入参校验 */
export const loginInputSchema = z.object({
  qq: z.string().trim().regex(/^[1-9][0-9]{4,19}$/, '请输入正确的 QQ 号（5–20 位数字）'),
  password: z.string().min(8, '密码至少 8 位，最多 128 位').max(128, '密码至少 8 位，最多 128 位'),
  remember: z.boolean().default(true),
});

export const registerInputSchema = loginInputSchema.extend({
  nickname: z
    .string()
    .trim()
    .min(1, '起个昵称吧')
    .refine(v => Array.from(v).length <= 24, '昵称最多 24 个字')
    .refine(v => !/^[0-9]+$/.test(v), '昵称不能全是数字'),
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
  recalled: boolFlagSchema.optional(),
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
  hasMore: z.boolean().default(false),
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

/** 阶段 3 公开广场 / 动态流 / 评论 / 专栏 / 话题 / 转发 / 举报 */
export const feedPostColumnTagSchema = z.object({
  id: z.number(),
  title: z.string(),
});

export const feedPostSchema = z.object({
  id: z.number(),
  scope: z.enum(['blog', 'friends']),
  body: z.string(),
  posted: z.number(),
  hasImage: boolFlagSchema,
  mine: boolFlagSchema,
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  likes: z.number().default(0),
  liked: boolFlagSchema,
  bookmarked: boolFlagSchema,
  following: boolFlagSchema,
  comments: z.number().default(0),
  images: z.array(z.string()).default([]),
  columns: z.array(feedPostColumnTagSchema).default([]),
});
export type FeedPost = z.infer<typeof feedPostSchema>;

export const featuredSectionSchema = z.object({ id: z.number(), name: z.string() });
export type FeaturedSection = z.infer<typeof featuredSectionSchema>;

export const feedResponseSchema = z.object({
  sections: z.array(featuredSectionSchema).default([]),
  posts: z.array(feedPostSchema),
  hasMore: z.boolean().default(false),
});

export const feedSinglePostResponseSchema = z.object({
  post: feedPostSchema,
});

export const createFeedPostResponseSchema = z.object({
  id: z.number(),
});

export const likeFeedResponseSchema = z.object({
  likes: z.number(),
});

export const bookmarkFeedResponseSchema = z.object({
  bookmarked: z.boolean(),
});

export const followResponseSchema = z.object({
  following: z.boolean(),
  followersCount: z.number(),
});

export const feedCommentSchema = z.object({
  id: z.number(),
  parentId: z.number().nullable(),
  body: z.string(),
  posted: z.number(),
  hasImage: boolFlagSchema,
  mine: boolFlagSchema,
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  replyToUid: z.number().nullable().optional(),
  replyToNickname: z.string().nullable().optional(),
});
export type FeedComment = z.infer<typeof feedCommentSchema>;

export const feedCommentsResponseSchema = z.object({
  comments: z.array(feedCommentSchema),
  hasMore: z.boolean().default(false),
});

export const columnItemSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().default(''),
  hasCover: boolFlagSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
  mine: boolFlagSchema,
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  articleCount: z.number().default(0),
  totalLikes: z.number().default(0),
  following: boolFlagSchema.optional(),
});
export type ColumnItem = z.infer<typeof columnItemSchema>;

export const columnsResponseSchema = z.object({
  columns: z.array(columnItemSchema),
});

export const columnArticleSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  hasImage: boolFlagSchema,
  position: z.number().default(0),
  addedAt: z.number(),
  likes: z.number().default(0),
  comments: z.number().default(0),
  thumb: z.string().nullable().optional(),
});
export type ColumnArticle = z.infer<typeof columnArticleSchema>;

export const columnDetailResponseSchema = z.object({
  column: columnItemSchema,
  articles: z.array(columnArticleSchema),
});

export const createColumnResponseSchema = z.object({
  id: z.number(),
});

export const plazaTopicSchema = z.object({
  id: z.number(),
  name: z.string(),
  postCount: z.number(),
});
export type PlazaTopic = z.infer<typeof plazaTopicSchema>;

export const plazaTopicsResponseSchema = z.object({
  topics: z.array(plazaTopicSchema),
});

export const plazaRepostSourceSchema = z.object({
  id: z.number(),
  body: z.string(),
  posted: z.number(),
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  thumb: z.string().nullable().optional(),
  deleted: z.boolean().default(false),
});
export type PlazaRepostSource = z.infer<typeof plazaRepostSourceSchema>;

export const plazaPostFlagSchema = z.object({
  pinned: z.boolean().default(false),
  featured: z.boolean().default(false),
});
export type PlazaPostFlag = z.infer<typeof plazaPostFlagSchema>;

export const plazaMetaResponseSchema = z.object({
  topicsByPost: z.record(z.array(z.string())),
  repostCountByPost: z.record(z.number()),
  repostSourceByPost: z.record(plazaRepostSourceSchema),
  reportedPostIds: z.array(z.number()),
  postFlagsByPost: z.record(plazaPostFlagSchema).default({}),
});
export type PlazaMetaResponse = z.infer<typeof plazaMetaResponseSchema>;

export const bindTopicsResponseSchema = z.object({
  ok: z.boolean(),
  postId: z.number(),
  topics: z.array(z.string()),
});

export const repostResponseSchema = z.object({
  ok: z.boolean(),
  id: z.number(),
  repostCount: z.number(),
});

export const reportResponseSchema = z.object({
  ok: z.boolean(),
  id: z.number(),
});

/** 阶段 4 独立朋友圈（基于 scope='friends' 与双向好友） */
export const momentsFriendSummarySchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  postCount: z.number().default(0),
  latestPosted: z.number().nullable().optional(),
});
export type MomentsFriendSummary = z.infer<typeof momentsFriendSummarySchema>;

export const momentsSummaryResponseSchema = z.object({
  friendCount: z.number().default(0),
  myMomentsCount: z.number().default(0),
  friends: z.array(momentsFriendSummarySchema),
});

/** 阶段 5 通讯录 / 个人档案 / 搜索 / 通知中心 */
export const friendCategorySchema = z.object({
  id: z.number(),
  name: z.string(),
  position: z.number().default(0),
});
export type FriendCategory = z.infer<typeof friendCategorySchema>;

export const createFriendCategoryResponseSchema = z.object({
  id: z.number(),
  name: z.string(),
});

export const profileArchiveWorkSchema = z.object({
  id: z.number(),
  seasonName: z.string(),
  rankLabel: z.string().nullable(),
  awardTitle: z.string().nullable(),
  workTitle: z.string().nullable(),
  score: z.union([z.string(), z.number()]).nullable(),
});
export type ProfileArchiveWork = z.infer<typeof profileArchiveWorkSchema>;

export const userProfileSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  level: z.number(),
  hasAvatar: boolFlagSchema,
  followersCount: z.number().default(0),
  followingCount: z.number().default(0),
  postsCount: z.number().default(0),
  bookmarksCount: z.number().default(0),
  following: boolFlagSchema,
  friendState: z.enum(['none', 'friends', 'outgoing', 'incoming']),
  medals: z.array(z.lazy(() => portfolioMedalSchema)).default([]),
  archiveWorks: z.array(profileArchiveWorkSchema).default([]),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const userProfileResponseSchema = z.object({
  profile: userProfileSchema,
});

export const searchUserItemSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  hasAvatar: boolFlagSchema,
  level: z.number(),
  followersCount: z.number().default(0),
  following: boolFlagSchema,
});
export type SearchUserItem = z.infer<typeof searchUserItemSchema>;

export const feedSearchResponseSchema = z.object({
  posts: z.array(feedPostSchema),
  users: z.array(searchUserItemSchema),
});

export const notificationItemSchema = z.object({
  id: z.number(),
  kind: z.enum(['like', 'comment', 'reply', 'follow', 'friend_req', 'friend_ok', 'dm']),
  targetId: z.number().nullable().optional(),
  snippet: z.string().default(''),
  read: boolFlagSchema,
  createdAt: z.number(),
  actorUid: z.number(),
  actorNickname: z.string(),
  actorHasAvatar: boolFlagSchema,
});
export type NotificationItem = z.infer<typeof notificationItemSchema>;

export const notificationsResponseSchema = z.object({
  unread: z.number().default(0),
  spaceUnread: z.number().default(0),
  friendUnread: z.number().default(0),
  groups: z.number().default(0),
  invitations: z.number().default(0),
  notifications: z.array(notificationItemSchema),
});

export const markNotificationsReadResponseSchema = z.object({
  unread: z.number().default(0),
});

export const chatAttachmentResponseSchema = z.object({
  id: z.number(),
  kind: z.enum(['image', 'file']),
  filename: z.string(),
  mime: z.string(),
  size: z.number(),
  url: z.string(),
  token: z.string(),
});
export type ChatAttachmentResponse = z.infer<typeof chatAttachmentResponseSchema>;

export const teamMemberSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
  operator: z.string(),
  captain: z.boolean(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const teamOutgoingSchema = z.object({
  uid: z.number(),
  nickname: z.string(),
});

export const teamInvitationSchema = z.object({
  id: z.number(),
  name: z.string(),
  nickname: z.string(),
});
export type TeamInvitation = z.infer<typeof teamInvitationSchema>;

export const contestTeamSchema = z.object({
  id: z.number(),
  name: z.string(),
  size: z.number(),
  matching: z.boolean(),
  captain: z.boolean(),
  members: z.array(teamMemberSchema),
  outgoing: z.array(teamOutgoingSchema).default([]),
});
export type ContestTeam = z.infer<typeof contestTeamSchema>;

export const teamResponseSchema = z.object({
  editable: z.boolean(),
  team: contestTeamSchema.nullable(),
  invitations: z.array(teamInvitationSchema).default([]),
});
export type TeamResponse = z.infer<typeof teamResponseSchema>;

export const teamActionResponseSchema = z.object({}).passthrough();

export const clientUpdateResponseSchema = z.object({
  uiVersion: z.string(),
  nativeVersion: z.string(),
  minNativeVersion: z.string(),
  platformVersions: z.object({ windows: z.string(), android: z.string() }).optional(),
  notes: z.string().default(''),
  publishedAt: z.number().default(0),
  hotUpdate: z.object({
    enabled: z.boolean(),
    uiVersion: z.string(),
    entryUrl: z.string(),
    hash: z.string().default(''),
  }),
  downloads: z.object({
    windowsExe: z.string().default(''),
    windowsMsi: z.string().default(''),
    androidApk: z.string().default(''),
  }),
});
export type ClientUpdateInfo = z.infer<typeof clientUpdateResponseSchema>;

/** 赛事报名与招募 */
export const registrationItemSchema = z.object({
  id: z.number(),
  status: z.enum(['pending', 'approved', 'rejected']),
  team: z.string(),
  operator: z.string(),
});

export const registrationTeamInfoSchema = z.object({
  name: z.string(),
  size: z.number(),
  captain: z.boolean(),
  matching: z.boolean(),
  operator: z.string(),
});

export const registrationStateSchema = z.object({
  phase: z.enum(['upcoming', 'open', 'closed']),
  canCancel: z.boolean(),
  editable: z.boolean(),
  registration: registrationItemSchema.nullable(),
  team: registrationTeamInfoSchema.nullable(),
});
export type RegistrationState = z.infer<typeof registrationStateSchema>;

export const cancelRegistrationResponseSchema = z.object({
  members: z.number().default(1),
});

export const recruitmentListingSchema = z.object({
  id: z.number(),
  name: z.string(),
  size: z.number(),
  uid: z.number(),
  nickname: z.string(),
  playerId: z.number(),
  operator: z.string(),
  posted: z.number(),
  members: z.number(),
});
export type RecruitmentListing = z.infer<typeof recruitmentListingSchema>;

export const recruitmentMineSchema = z.object({
  id: z.number(),
  name: z.string(),
  size: z.number(),
  uid: z.number(),
  nickname: z.string(),
  playerId: z.number(),
  operator: z.string(),
  posted: z.number().nullable().optional(),
  members: z.number(),
  canPublish: z.boolean(),
});

export const recruitmentResponseSchema = z.object({
  available: z.boolean(),
  mine: recruitmentMineSchema.nullable(),
  listings: z.array(recruitmentListingSchema).default([]),
});
export type RecruitmentResponse = z.infer<typeof recruitmentResponseSchema>;

export const teamPublicationSchema = z.object({
  teams: z.array(z.object({
    id: z.string(),
    name: z.string(),
    size: z.number(),
    members: z.array(z.object({
      nickname: z.string(),
      operator: z.string(),
      captain: z.boolean(),
    })),
  })),
});
export type TeamPublication = z.infer<typeof teamPublicationSchema>;

/** 赛事成绩公示 */
export const rankingPersonSchema = z.object({
  match: z.number(),
  team: z.union([z.string(), z.number()]).transform(String),
  id: z.number(),
  nickname: z.string(),
  carried: z.number().default(0),
  prize: z.number().default(0),
});

export const rankingTeamSchema = z.object({
  match: z.number(),
  team: z.union([z.string(), z.number()]).transform(String),
  carried: z.number().default(0),
});

export const liveProdigyItemSchema = z.object({
  design: z.object({
    skill: z.string(), hp: z.string().nullish(), faq: z.string().nullish(),
    designIdea: z.string().nullish(), explanation: z.string().nullish(), example: z.string().nullish(),
    reviews: z.array(z.object({ base: z.number().nullable(), spirit: z.number().nullable(), comment: z.string() })),
  }).optional(),
  rank: z.number(),
  code: z.string(),
  match: z.number(),
  round: z.number(),
  cell: z.string(),
  topicType: z.string(),
  prompt: z.string(),
  generalName: z.string().default(''),
  title: z.string().default(''),
  playerId: z.union([z.number(), z.string()]).nullable().optional(),
  uid: z.number().nullable().optional(),
  nickname: z.string(),
  team: z.string().default(''),
  baseScore: z.number().optional(),
  spiritScore: z.number().optional(),
  totalScore: z.number().default(0),
  judgeCount: z.number().default(0),
});
export type LiveProdigyItem = z.infer<typeof liveProdigyItemSchema>;

export const liveTeamSupplyItemSchema = z.object({
  rank: z.number(),
  match: z.number(),
  teamId: z.string(),
  team: z.string(),
  harvest: z.number().default(0),
  memberCount: z.number().default(0),
  activeCount: z.number().default(0),
  withdrawnCount: z.number().default(0),
  eliminatedCount: z.number().default(0),
  members: z.string().nullable().optional().transform((v) => v ?? ''),
});
export type LiveTeamSupplyItem = z.infer<typeof liveTeamSupplyItemSchema>;

export const liveWealthItemSchema = z.object({
  rank: z.number(),
  match: z.number(),
  playerId: z.union([z.number(), z.string()]).nullable().optional(),
  uid: z.number().nullable().optional(),
  nickname: z.string(),
  team: z.string().default(''),
  operator: z.string().default(''),
  harvest: z.number().default(0),
  status: z.enum(['active', 'downed', 'withdrawn', 'eliminated']),
});
export type LiveWealthItem = z.infer<typeof liveWealthItemSchema>;

export const liveRankingsSchema = z.object({
  updatedAt: z.number(),
  limit: z.number().default(20),
  prodigy: z.array(liveProdigyItemSchema).default([]),
  teamSupplies: z.array(liveTeamSupplyItemSchema).default([]),
  eliminations: z.array(liveWealthItemSchema.omit({ match:true, harvest:true, status:true }).extend({
    eliminations: z.number(),
  })).default([]),
  wealth: z.array(liveWealthItemSchema).default([]),
});
export type LiveRankings = z.infer<typeof liveRankingsSchema>;

export const rankingsResponseSchema = z.object({
  published: z.boolean(),
  people: z.array(rankingPersonSchema).default([]),
  teams: z.array(rankingTeamSchema).default([]),
  heartClues: z.array(z.string()).default([]),
  live: liveRankingsSchema.optional(),
});
export type RankingsResponse = z.infer<typeof rankingsResponseSchema>;

/** 赛事工作台 /review/api/* */
export const reviewMeSchema = z.object({
  name: z.string(),
  role: z.enum(['member', 'player', 'judge', 'admin']),
});
export type ReviewMe = z.infer<typeof reviewMeSchema>;

export const judgeEntrySchema = z.object({
  canScoreSpirit: z.union([z.boolean(), z.literal(0), z.literal(1)]).default(false).transform(Boolean),
  round: z.number(),
  cell: z.string().optional(),
  prompt: z.string(),
  code: z.string(),
  generalName: z.string().nullable().optional().transform((v) => v ?? ''),
  hp: z.string().nullable().optional().transform((v) => v ?? ''),
  title: z.string().nullable().optional().transform((v) => v ?? ''),
  skill: z.string(),
  faq: z.string().nullable().optional().transform((v) => v ?? ''),
  designIdea: z.string().nullable().optional().transform((v) => v ?? ''),
  explanation: z.string().nullable().optional().transform((v) => v ?? ''),
  example: z.string().nullable().optional().transform((v) => v ?? ''),
  base: z.number().nullable().optional(),
  spirit: z.number().nullable().optional(),
  decision: z.string().nullable().optional(),
  comment: z.string().nullable().optional(),
  kind: z.string().default('normal'),
  phase: z.string().default('review'),
  mapVersion: z.number().optional(),
  rarity: z.string().nullable().optional(),
  gradedCount: z.number().optional(),
});
export type JudgeEntry = z.infer<typeof judgeEntrySchema>;

export const reviewJudgeResponseSchema = z.object({
  entries: z.array(judgeEntrySchema).default([]),
});

export const playerAssignmentSchema = z.object({
  round: z.number(),
  cell: z.string(),
  prompt: z.string(),
  generalName: z.string().nullable().optional(),
  hp: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  skill: z.string().nullable().optional(),
  faq: z.string().nullable().optional(),
  designIdea: z.string().nullable().optional(),
  explanation: z.string().nullable().optional(),
  example: z.string().nullable().optional(),
  locked: boolFlagSchema.default(false),
  kind: z.string().default('normal'),
  confirmed: boolFlagSchema.default(false),
  extraEdits: z.number().default(0),
});
export type PlayerAssignment = z.infer<typeof playerAssignmentSchema>;

export const reviewPlayerResponseSchema = z.object({
  assignments: z.array(playerAssignmentSchema).default([]),
});

export const gameStatusSafeSchema = z.object({
  cell: z.string(),
  prompt: z.string(),
  rarity: z.string(),
});

export const gameStatusQuestionSchema = z.object({
  kind: z.string(),
  prompt: z.string(),
  rarity: z.string().nullable().optional(),
  cash: z.number().nullable().optional(),
  materialFloor: z.number().optional(),
  firstTask: z.union([z.boolean(), z.number()]).transform(Boolean).optional(),
});

export const gameStatusScoreItemSchema = z.object({
  round: z.number(),
  cell: z.string(),
  kind: z.string(),
  judge: z.string(),
  base: z.number().nullable().optional(),
  spirit: z.number().nullable().optional(),
  decision: z.string(),
  comment: z.string().nullable().optional(),
});

export const gameStatusLedgerItemSchema = z.object({
  round: z.number(),
  delta: z.number(),
  balance: z.number(),
  reason: z.string(),
});

export const gameStatusAdminMatchSchema = z.object({
  id: z.number(),
  players: z.number(),
  teams: z.number(),
});

export const gameStatusClueItemSchema = z.object({
  round: z.number(),
  roundIndex: z.number().optional(),
  clue: z.string(),
});
export type GameStatusClueItem = z.infer<typeof gameStatusClueItemSchema>;

export const gameStatusResponseSchema = z
  .object({
    match: z.number().default(1),
    phase: z.enum(['waiting', 'move', 'submission', 'review', 'settled', 'finished']).default('waiting'),
    mergedGroup: z.string().optional(),
    roundIndex: z.number().default(0),
    round: z.number().default(0),
    deadline: z.number().nullable().optional(),
    submissionDeadline: z.number().nullable().optional(),
    submissionForfeit: z.boolean().optional(),
    forfeited: z.boolean().optional(),
    now: z.number().default(() => Date.now()),
    moveSeconds: z.number().optional(),
    mapVersion: z.number().default(2),
    drawError: z.string().nullable().optional(),
    extraFields: boolFlagSchema.default(false),
    matches: z.array(gameStatusAdminMatchSchema).optional(),
    boardPlayers: z.array(z.object({
      team: z.string(),
      teamName: z.string().nullable(),
      nickname: z.string(),
      operator: z.string().nullable(),
      cell: z.string(),
      planned: z.string().nullable(),
      cash: z.number(),
      status: z.enum(['active', 'downed', 'eliminated', 'withdrawn']),
      tasks: z.array(z.object({
        kind: z.string(), cell: z.string(), prompt: z.string(), code: z.string(),
        submitted: z.union([z.boolean(), z.number()]).transform(Boolean),
        confirmed: z.union([z.boolean(), z.number()]).transform(Boolean).optional(),
        rarity: z.string().nullable().optional(),
        reward: z.number().nullable().optional(),
      })).default([]),
    })).optional(),
    enrolled: z.boolean().optional(),
    operator: z.string().nullable().optional(),
    teamName: z.string().nullable().optional(),
    cell: z.string().nullable().optional(),
    planned: z.string().nullable().optional(),
    firstMove: z.boolean().optional(),
    previousTasks: z.record(z.string(), z.object({
      prompt: z.string(),
      generalName: z.string().nullable().optional(),
      hp: z.string().nullable().optional(),
      title: z.string().nullable().optional(),
      skill: z.string().nullable(),
      faq: z.string().nullable().optional(),
      designIdea: z.string().nullable().optional(),
      explanation: z.string().nullable(),
      example: z.string().nullable(),
    })).optional(),
    previousTask: z.object({
      prompt: z.string(),
      generalName: z.string().nullable().optional(),
      hp: z.string().nullable().optional(),
      title: z.string().nullable().optional(),
      skill: z.string().nullable(),
      faq: z.string().nullable().optional(),
      designIdea: z.string().nullable().optional(),
      explanation: z.string().nullable(),
      example: z.string().nullable(),
    }).nullable().optional(),
    moveLocked: z.boolean().optional(),
    cash: z.number().nullable().optional(),
    teamCash: z.number().nullable().optional(),
    carried: z.number().nullable().optional(),
    withdrawn: z.boolean().optional(),
    downed: z.boolean().optional(),
    eliminated: z.boolean().optional(),
    allowed: z.array(z.string()).default([]),
    questions: z.array(gameStatusQuestionSchema).default([]),
    safes: z.array(gameStatusSafeSchema).default([]),
    pulled: z.array(z.string()).optional(),
    opens: z.number().nullable().optional(),
    exitOpen: z.boolean().optional(),
    canExit: z.boolean().optional(),
    canPull: z.boolean().optional(),
    canDrop: z.boolean().optional(),
    dropRequested: z.boolean().optional(),
    published: z.boolean().optional(),
    action: z
      .object({
        cash: z.number().nullable().optional(),
        clue: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
    combat: z
      .object({
        team: z.string().nullable().optional(),
        representative: z.number().nullable().optional(),
      })
      .nullable()
      .optional(),
    reconRound: z.number().optional(),
    recon: z.array(z.object({ cell: z.string(), id: z.number(), name:z.string().optional() })).nullable().optional(),
    cellPlayers: z.array(z.object({ id:z.number(), ally:z.number(), since:z.number().nullable() })).optional(),
    downedAllies: z.array(z.object({ id:z.number(), cell:z.string(), since:z.number() })).optional(),
    defeats: z.array(z.object({ id:z.number(), round:z.number(), eliminated:z.number().nullable() })).optional(),
    rescueTargets: z.array(z.object({ id: z.number() })).default([]),
    searched: z.array(z.object({ cell: z.string(), round: z.number() })).default([]),
    scores: z.array(gameStatusScoreItemSchema).default([]),
    clues: z.array(gameStatusClueItemSchema).default([]),
    ledger: z.array(gameStatusLedgerItemSchema).default([]),
  })
  .passthrough();
export type GameStatusResponse = z.infer<typeof gameStatusResponseSchema>;

export const adminAssignmentRowSchema = z.object({
  name: z.string(),
  playerId: z.string(),
  round: z.number(),
  cell: z.string(),
  code: z.string(),
  kind: z.string().default('normal'),
  submitted: boolFlagSchema,
  confirmed: boolFlagSchema.optional(),
  submittedAt: z.number().nullish(),
  scoreTotal: z.number().nullish(),
  scoreCount: z.number().optional(),
  proxyUid: z.number().nullish(),
  proxyName: z.string().nullish(),
  proxyTeam: z.string().nullish(),
  forfeited: boolFlagSchema.optional(),
  canProxy: boolFlagSchema.optional(),
  canGrantEdit: boolFlagSchema.default(false),
  extraEdits: z.number().default(0),
  prompt: z.string().default(''),
  rarity: z.string().nullable().optional(),
  reward: z.number().nullable().optional(),
  generalName: z.string().nullable().optional().transform((v) => v ?? ''),
  hp: z.string().nullable().optional().transform((v) => v ?? ''),
  title: z.string().nullable().optional().transform((v) => v ?? ''),
  skill: z.string().nullable().optional().transform((v) => v ?? ''),
  faq: z.string().nullable().optional().transform((v) => v ?? ''),
  designIdea: z.string().nullable().optional().transform((v) => v ?? ''),
  explanation: z.string().nullable().optional().transform((v) => v ?? ''),
  example: z.string().nullable().optional().transform((v) => v ?? ''),
  settled: boolFlagSchema.optional(),
});
export type AdminAssignmentRow = z.infer<typeof adminAssignmentRowSchema>;

export const reviewAdminResponseSchema = z.object({
  players: z.array(z.object({ name: z.string() })).default([]),
  rounds: z.array(z.object({ id: z.number(), locked: boolFlagSchema })).default([]),
  assignments: z.array(adminAssignmentRowSchema).default([]),
});

export const adminRegistrationRowSchema = z.object({
  id: z.number(),
  nickname: z.string(),
  qq: z.string(),
  team: z.string(),
  operator: z.string(),
  teammate1: z.string().nullable().optional(),
  teammate2: z.string().nullable().optional(),
  status: z.enum(['pending', 'approved', 'rejected']),
  submitted_at: z.string().nullable().optional(),
  teamName: z.string().nullable().optional(),
  teamId: z.number().nullable().optional(),
  match: z.number().nullable().optional(),
  members: z.string().nullable().optional(),
});
export type AdminRegistrationRow = z.infer<typeof adminRegistrationRowSchema>;

export const reviewRegistrationsResponseSchema = z.object({
  registrations: z.array(adminRegistrationRowSchema).default([]),
});

export const reviewSubmissionDetailsSchema = z.object({
  submission: z.object({
    name: z.string(),
    round: z.number(),
    cell: z.string(),
    prompt: z.string(),
    generalName: z.string().nullable().optional().transform((v) => v ?? ''),
    hp: z.string().nullable().optional().transform((v) => v ?? ''),
    title: z.string().nullable().optional().transform((v) => v ?? ''),
    skill: z.string(),
    faq: z.string().nullable().optional().transform((v) => v ?? ''),
    designIdea: z.string().nullable().optional().transform((v) => v ?? ''),
    explanation: z.string().nullable().optional().transform((v) => v ?? ''),
    example: z.string().nullable().optional().transform((v) => v ?? ''),
    kind: z.string(),
    confirmed: boolFlagSchema.optional(),
    phase: z.string(),
  }),
  judges: z.array(
    z.object({
      name: z.string(),
      base: z.number().nullable().optional(),
      spirit: z.number().nullable().optional(),
      decision: z.string().nullable().optional(),
      comment: z.string().nullable().optional(),
    })
  ),
  heart: z.boolean(),
  heartClues: z.array(z.string()).default([]),
});
export type ReviewSubmissionDetails = z.infer<typeof reviewSubmissionDetailsSchema>;

export const reviewQuestionBankResponseSchema = z.object({
  questions: z.array(z.object({ rarity: z.string(), prompt: z.string() })).default([]),
  reward: z
    .object({
      minimum: z.number().nullable().optional(),
      maximum: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  heartClues: z.array(z.string()).default([]),
});

export const reviewDesignScoreSchema = z.object({
  judge: z.string(),
  base: z.number().nullable().optional(),
  spirit: z.number().nullable().optional(),
  decision: z.string().nullable().optional(),
  comment: z.string().nullable().optional().transform((v) => v ?? ''),
});

export const reviewResultsResponseSchema = z.object({
  judges: z.array(z.string()).default([]),
  designs: z
    .array(
      z.object({
        playerId: z.string(),
        nickname: z.string().nullable().optional().transform((v) => v ?? ''),
        operator: z.string().nullable().optional().transform((v) => v ?? ''),
        code: z.string(),
        match: z.number(),
        round: z.number(),
        cell: z.string(),
        topicType: z.string(),
        prompt: z.string(),
        generalName: z.string().nullable().optional().transform((v) => v ?? ''),
        hp: z.string().nullable().optional().transform((v) => v ?? ''),
        title: z.string().nullable().optional().transform((v) => v ?? ''),
        skill: z.string(),
        faq: z.string().nullable().optional().transform((v) => v ?? ''),
        designIdea: z.string().nullable().optional().transform((v) => v ?? ''),
        explanation: z.string().nullable().optional().transform((v) => v ?? ''),
        example: z.string().nullable().optional().transform((v) => v ?? ''),
        scores: z.array(reviewDesignScoreSchema).default([]),
      })
    )
    .default([]),
});

export const genericOkSchema = z.object({}).passthrough();

export const botSettingsResponseSchema = z.object({
  model: z.string(),
  providerReady: z.boolean(),
  settings: z.object({
    persona: z.string(),
    style: z.string(),
    chatMode: z.enum(['off', 'mentions', 'active']),
    postMode: z.enum(['off', 'mentions', 'active']),
    chatMin: z.number(),
    chatMax: z.number(),
    postMin: z.number(),
    postMax: z.number(),
    mentionCooldown: z.number(),
    chatPersona: z.string().default(''),
    postPersona: z.string().default(''),
    examples: z.string().default(''),
    sleepFrom: z.number().default(0),
    sleepTo: z.number().default(0),
  }),
});
export type BotSettings = z.infer<typeof botSettingsResponseSchema>['settings'];

/** 账号安全：登录设备会话条目 */
export const accountSessionItemSchema = z.object({
  digest: z.string(),
  deviceLabel: z.string(),
  platform: z.string(),
  ip: z.string().default(''),
  createdAt: z.number(),
  lastSeenAt: z.number(),
  expires: z.number(),
  isCurrent: z.boolean(),
});
export type AccountSessionItem = z.infer<typeof accountSessionItemSchema>;

export const accountSessionsResponseSchema = z.object({
  sessions: z.array(accountSessionItemSchema),
});

export const changePasswordResponseSchema = z.object({
  ok: z.boolean(),
  revokedCount: z.number().default(0),
});

/** 会话置顶消息 & 历史检索 */
export const chatPinItemSchema = z.object({
  id: z.number(),
  msgId: z.number(),
  senderName: z.string(),
  snippet: z.string(),
  pinnedByName: z.string().default('成员'),
  pinnedAt: z.number(),
});
export type ChatPinItem = z.infer<typeof chatPinItemSchema>;

export const chatPinsResponseSchema = z.object({
  pins: z.array(chatPinItemSchema),
});

export const chatSearchHitSchema = z.object({
  id: z.number(),
  uid: z.number(),
  sender: z.string(),
  hasAvatar: boolFlagSchema,
  body: z.string(),
  posted: z.number(),
});
export type ChatSearchHit = z.infer<typeof chatSearchHitSchema>;

export const chatSearchResponseSchema = z.object({
  results: z.array(chatSearchHitSchema),
});

/** 全站统一互动通知中心 */
export const centerNotificationItemSchema = z.object({
  id: z.number(),
  sourceType: z.string(),
  category: z.enum(['social', 'mention', 'friend', 'system']),
  kind: z.string(),
  title: z.string(),
  actorName: z.string(),
  actorUid: z.number().nullable().optional(),
  snippet: z.string().default(''),
  read: z.boolean(),
  createdAt: z.number(),
  linkTab: z.string().default(''),
  linkTarget: z.string().default(''),
});
export type CenterNotificationItem = z.infer<typeof centerNotificationItemSchema>;

export const centerNotificationCountsSchema = z.object({
  totalUnread: z.number().default(0),
  socialUnread: z.number().default(0),
  mentionUnread: z.number().default(0),
  friendUnread: z.number().default(0),
  systemUnread: z.number().default(0),
});
export type CenterNotificationCounts = z.infer<typeof centerNotificationCountsSchema>;

export const notificationCenterResponseSchema = z.object({
  items: z.array(centerNotificationItemSchema),
  counts: centerNotificationCountsSchema,
});

/** 全站统一搜索 */
export const globalSearchResponseSchema = z.object({
  users: z.array(
    z.object({
      uid: z.number(),
      nickname: z.string(),
      hasAvatar: boolFlagSchema,
      level: z.number(),
      role: z.string(),
    })
  ),
  posts: z.array(
    z.object({
      id: z.number(),
      scope: z.string(),
      body: z.string(),
      posted: z.number(),
      uid: z.number(),
      nickname: z.string(),
      hasAvatar: boolFlagSchema,
    })
  ),
  columns: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      description: z.string(),
      uid: z.number(),
      authorName: z.string(),
      articleCount: z.number(),
    })
  ),
  chat: z.array(
    z.object({
      scope: z.enum(['public', 'group', 'dm']),
      targetId: z.number(),
      targetLabel: z.string(),
      id: z.number(),
      uid: z.number(),
      sender: z.string(),
      body: z.string(),
      posted: z.number(),
    })
  ),
  works: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      generalName: z.string(),
      faction: z.string(),
      hp: z.string(),
      skills: z.string(),
      tags: z.string(),
      seasonLabel: z.string(),
      hasImage: z.boolean(),
      imageUrl: z.string().nullable(),
      authorUid: z.number(),
      authorName: z.string(),
    })
  ),
  filters: z.object({
    topics: z.array(z.string()).default([]),
    seasons: z.array(z.string()).default([]),
  }),
});
export type GlobalSearchResponse = z.infer<typeof globalSearchResponseSchema>;

/** 个人作品集 & 荣誉勋章 */
export const portfolioMedalSchema = z.object({
  id: z.number(),
  code: z.string(),
  label: z.string(),
  tier: z.enum(['gold', 'silver', 'bronze', 'judge', 'featured', 'special']),
  seasonName: z.string(),
  reason: z.string(),
  createdAt: z.number(),
});
export type PortfolioMedal = z.infer<typeof portfolioMedalSchema>;

export const portfolioContestRecordSchema = z.object({
  seasonName: z.string(),
  teamName: z.string(),
  operator: z.string(),
  status: z.string(),
  cash: z.number().default(0),
});

export const portfolioCardSchema = z.object({
  id: z.number(),
  title: z.string(),
  generalName: z.string(),
  faction: z.string().min(1).max(8),
  hp: z.string(),
  skills: z.string(),
  notes: z.string(),
  tags: z.string(),
  seasonLabel: z.string(),
  hasImage: z.boolean(),
  imageUrl: z.string().nullable(),
  postId: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type PortfolioCard = z.infer<typeof portfolioCardSchema>;

export const portfolioResponseSchema = z.object({
  owner: z.object({
    uid: z.number(),
    nickname: z.string(),
    hasAvatar: z.boolean(),
    role: z.string(),
    level: z.number(),
  }),
  medals: z.array(portfolioMedalSchema),
  contestHistory: z.array(portfolioContestRecordSchema),
  cards: z.array(portfolioCardSchema),
});
export type PortfolioResponse = z.infer<typeof portfolioResponseSchema>;

/** 多届赛事 & 历届档案馆 */
export const contestSeasonSchema = z.object({
  id: z.number(),
  slug: z.string(),
  name: z.string(),
  subtitle: z.string(),
  theme: z.string(),
  status: z.enum(['upcoming', 'active', 'archived']),
  startDate: z.string(),
  endDate: z.string(),
  championSummary: z.string(),
  rulesSummary: z.string(),
  archiveCount: z.number().default(0),
});
export type ContestSeason = z.infer<typeof contestSeasonSchema>;

export const seasonsResponseSchema = z.object({
  seasons: z.array(contestSeasonSchema),
});

export const contestArchiveSkillSchema = z.object({
  name: z.string().default(''),
  desc: z.string().default(''),
});
export type ContestArchiveSkill = z.infer<typeof contestArchiveSkillSchema>;

export const contestArchiveEntrySchema = z.object({
  id: z.number(),
  rankLabel: z.string(),
  awardTitle: z.string(),
  authorName: z.string(),
  authorUid: z.number().nullable().optional(),
  workTitle: z.string(),
  title: z.string().default(''),
  hp: z.string().default(''),
  faction: z.string(),
  summary: z.string(),
  skills: z.array(contestArchiveSkillSchema).default([]),
  score: z.string(),
  createdAt: z.number(),
});
export type ContestArchiveEntry = z.infer<typeof contestArchiveEntrySchema>;

export const seasonArchivesResponseSchema = z.object({
  season: contestSeasonSchema.omit({ archiveCount: true }),
  entries: z.array(contestArchiveEntrySchema),
});

export const designerLeaderboardSeasonSchema = z.object({
  seasonId: z.number(),
  seasonName: z.string(),
  seasonStatus: z.enum(['upcoming', 'active', 'archived']),
  count: z.number(),
});

export const designerLeaderboardWorkSchema = z.object({
  id: z.number(),
  seasonId: z.number(),
  seasonName: z.string(),
  round: z.string().default(''),
  rankLabel: z.string().default(''),
  workTitle: z.string(),
  score: z.string().default(''),
});

export const designerLeaderboardItemSchema = z.object({
  rank: z.number(),
  authorName: z.string(),
  authorUid: z.number().nullable().optional(),
  totalCount: z.number(),
  seasonCount: z.number(),
  seasons: z.array(designerLeaderboardSeasonSchema),
  works: z.array(designerLeaderboardWorkSchema),
});
export type DesignerLeaderboardItem = z.infer<typeof designerLeaderboardItemSchema>;

export const designerLeaderboardResponseSchema = z.object({
  totalEntries: z.number(),
  countedEntries: z.number(),
  unattributedCount: z.number(),
  totalDesigners: z.number(),
  totalSeasons: z.number(),
  leaderboard: z.array(designerLeaderboardItemSchema),
});
export type DesignerLeaderboardResponse = z.infer<typeof designerLeaderboardResponseSchema>;

/** 全站公告与管理后台 */
export const siteAnnouncementSchema = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  level: z.enum(['info', 'warning', 'contest']),
  authorName: z.string().default('Ink & Blades'),
  createdAt: z.number(),
  active: z.boolean().optional(),
});
export type SiteAnnouncement = z.infer<typeof siteAnnouncementSchema>;

export const siteAnnouncementsResponseSchema = z.object({
  announcements: z.array(siteAnnouncementSchema),
});

export const adminOverviewSchema = z.object({
  pendingReports: z.number(),
  totalUsers: z.number(),
  mutedUsers: z.number(),
  bannedUsers: z.number(),
  activeAnnouncements: z.number(),
  totalSeasons: z.number(),
  totalMedals: z.number(),
  pinnedPostsCount: z.number().default(0),
  moderatorCount: z.number().default(0),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

export const adminReportItemSchema = z.object({
  id: z.number(),
  targetType: z.enum(['post', 'comment']),
  targetId: z.number(),
  reason: z.string(),
  detail: z.string(),
  status: z.enum(['pending', 'reviewed', 'dismissed']),
  createdAt: z.number(),
  reporterUid: z.number(),
  reporterName: z.string(),
  targetBody: z.string(),
  authorUid: z.number().nullable().optional(),
  authorName: z.string(),
});
export type AdminReportItem = z.infer<typeof adminReportItemSchema>;

export const adminReportsResponseSchema = z.object({
  reports: z.array(adminReportItemSchema),
});

export const adminPostItemSchema = z.object({
  sectionId: z.number().nullable().default(null),
  id: z.number(),
  scope: z.string(),
  body: z.string(),
  posted: z.number(),
  uid: z.number(),
  authorName: z.string(),
  pinned: z.boolean(),
  featured: z.boolean(),
  comments: z.number(),
  likes: z.number(),
});
export type AdminPostItem = z.infer<typeof adminPostItemSchema>;

export const adminPostsResponseSchema = z.object({
  sections: z.array(featuredSectionSchema).default([]),
  posts: z.array(adminPostItemSchema),
  pinnedCount: z.number().default(0),
  maxPinned: z.number().default(3),
});

export const adminUserItemSchema = z.object({
  uid: z.number(),
  qq: z.string(),
  nickname: z.string(),
  isAdmin: z.boolean(),
  isModerator: z.boolean().default(false),
  level: z.number(),
  mutedUntil: z.number(),
  banned: z.boolean(),
  modReason: z.string(),
  medals: z.array(
    z.object({
      id: z.number(),
      code: z.string(),
      label: z.string(),
      tier: z.string(),
      seasonName: z.string(),
    })
  ),
});
export type AdminUserItem = z.infer<typeof adminUserItemSchema>;

export const adminUsersResponseSchema = z.object({
  users: z.array(adminUserItemSchema),
});

export const recoveryCodeStatusSchema = z.object({
  enabled: z.boolean(),
  hint: z.string().default(''),
  createdAt: z.number().nullable().default(null),
  rotatedAt: z.number().nullable().default(null),
});
export type RecoveryCodeStatus = z.infer<typeof recoveryCodeStatusSchema>;

export const generateRecoveryCodeResponseSchema = z.object({
  ok: z.literal(true),
  code: z.string(),
  hint: z.string(),
  rotatedAt: z.number(),
});

export const recoverPasswordResponseSchema = z.object({
  ok: z.literal(true),
  method: z.enum(['recovery_code', 'reset_token']),
  newRecoveryCode: z.string().nullable().default(null),
  hint: z.string().nullable().default(null),
});

export const issueResetCodeResponseSchema = z.object({
  ok: z.literal(true),
  uid: z.number(),
  qq: z.string(),
  nickname: z.string(),
  code: z.string(),
  hint: z.string(),
  expiresAt: z.number(),
});
export type IssueResetCodeResponse = z.infer<typeof issueResetCodeResponseSchema>;

export const strengthStanceSchema = z.enum(['weak', 'balanced', 'strong', 'op']);
export type StrengthStance = z.infer<typeof strengthStanceSchema>;

export const postStrengthSchema = z.object({
  weak: z.number().default(0),
  balanced: z.number().default(0),
  strong: z.number().default(0),
  op: z.number().default(0),
  total: z.number().default(0),
  viewerStance: strengthStanceSchema.nullable().default(null),
});
export type PostStrength = z.infer<typeof postStrengthSchema>;

export const postSkillNoteSchema = z.object({
  id: z.number(),
  postId: z.number(),
  skillIndex: z.number(),
  skillName: z.string(),
  body: z.string(),
  adopted: z.boolean(),
  createdAt: z.number(),
  authorUid: z.number(),
  authorNickname: z.string(),
  authorHasAvatar: z.boolean(),
});
export type PostSkillNote = z.infer<typeof postSkillNoteSchema>;

export const plazaPostDiyMetaSchema = z.object({
  strength: postStrengthSchema,
  skillNotes: z.array(postSkillNoteSchema).default([]),
});
export type PlazaPostDiyMeta = z.infer<typeof plazaPostDiyMetaSchema>;

export const plazaDiyMetaResponseSchema = z.object({
  ok: z.literal(true),
  byPost: z.record(z.string(), plazaPostDiyMetaSchema).default({}),
});
export type PlazaDiyMetaResponse = z.infer<typeof plazaDiyMetaResponseSchema>;

export const strengthVoteResponseSchema = z.object({
  ok: z.literal(true),
  postId: z.number(),
  strength: postStrengthSchema,
});

export const createSkillNoteResponseSchema = z.object({
  ok: z.literal(true),
  note: postSkillNoteSchema,
});

export const adoptSkillNoteResponseSchema = z.object({
  ok: z.literal(true),
  noteId: z.number(),
  adopted: z.boolean(),
  xpAwarded: z.number().default(0),
  medalGranted: z.boolean().default(false),
});

export const deleteSkillNoteResponseSchema = z.object({
  ok: z.literal(true),
  noteId: z.number(),
});

export const diyCheckResponseSchema = z.object({
  ok: z.literal(true),
  terms: z.array(z.string()).default([]),
  matches: z.object({
    official: z.array(z.object({
      kind: z.enum(['general', 'skill']),
      name: z.string(),
      exact: z.boolean(),
    })).default([]),
    archive: z.array(z.object({
      id: z.number(),
      title: z.string(),
      author: z.string(),
      authorUid: z.number().nullable(),
      seasonName: z.string(),
      score: z.string(),
    })).default([]),
    library: z.array(z.object({
      id: z.number(),
      title: z.string(),
      author: z.string(),
      ownerUid: z.number().nullable(),
    })).default([]),
    portfolio: z.array(z.object({
      id: z.number(),
      title: z.string(),
      faction: z.string(),
      author: z.string(),
      authorUid: z.number().nullable(),
    })).default([]),
  }),
  totalMatches: z.number().default(0),
});
export type DiyCheckResponse = z.infer<typeof diyCheckResponseSchema>;
