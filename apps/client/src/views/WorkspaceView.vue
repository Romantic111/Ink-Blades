<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  Download,
  ExternalLink,
  History,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Settings2,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-vue-next';
import { registerAndroidBackHandler } from '@/adapters/android';
import { openPopoutChatWindow, setDesktopWindowMode } from '@/adapters/desktop';
import { isTauri } from '@/adapters/runtime';
import { platformApi } from '@/api/client';
import type { SiteAnnouncement } from '@/api/schemas';
import AdminMain from '@/components/admin/AdminMain.vue';
import AdminSidebar, { type AdminSection } from '@/components/admin/AdminSidebar.vue';
import ChatComposer from '@/components/chat/ChatComposer.vue';
import ChatHistoryDrawer from '@/components/chat/ChatHistoryDrawer.vue';
import CreateGroupDialog from '@/components/chat/CreateGroupDialog.vue';
import GroupDetailDrawer from '@/components/chat/GroupDetailDrawer.vue';
import VirtualMessageList from '@/components/chat/VirtualMessageList.vue';
import ContactsMain from '@/components/contacts/ContactsMain.vue';
import ContactsSidebar from '@/components/contacts/ContactsSidebar.vue';
import ContestMain from '@/components/contest/ContestMain.vue';
import ContestSidebar, { type ContestSection } from '@/components/contest/ContestSidebar.vue';
import GlobalSearchModal from '@/components/search/GlobalSearchModal.vue';
import MeMain from '@/components/me/MeMain.vue';
import MeSidebar, { type MeSection } from '@/components/me/MeSidebar.vue';
import UserPortfolioModal from '@/components/me/UserPortfolioModal.vue';
import MomentsMain from '@/components/moments/MomentsMain.vue';
import MomentsSidebar from '@/components/moments/MomentsSidebar.vue';
import NotificationCenterDrawer from '@/components/notifications/NotificationCenterDrawer.vue';
import PlazaMain from '@/components/plaza/PlazaMain.vue';
import PlazaSidebar from '@/components/plaza/PlazaSidebar.vue';
import SettingsMain from '@/components/settings/SettingsMain.vue';
import SettingsSidebar, { type SettingsSection } from '@/components/settings/SettingsSidebar.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppContextMenu, { type ContextMenuEntry } from '@/components/ui/AppContextMenu.vue';
import AppListItem from '@/components/ui/AppListItem.vue';
import BouncyInviteCapsule, { type BouncyInviteItem } from '@/components/ui/BouncyInviteCapsule.vue';
import ClientDownloadModal from '@/components/ui/ClientDownloadModal.vue';
import ElasticSplitHandle from '@/components/ui/ElasticSplitHandle.vue';
import ImageLightbox from '@/components/ui/ImageLightbox.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import FluidTooltipNav, { type DesktopNavItem } from '@/components/leibox/fluid-tooltip/FluidTooltipNav.vue';
import GlassTabMenuNav from '@/components/leibox/glass-tab-menu/GlassTabMenuNav.vue';
import PixelToggle from '@/components/leibox/pixel-toggle/PixelToggle.vue';
import { useAuthStore } from '@/stores/auth';
import { useProfileModalStore } from '@/stores/profileModal';
import { useContactsStore } from '@/stores/contacts';
import {
  formatQuotePrefix,
  summarizeChatBody,
  useConversationsStore,
  type ChatBubbleMessage,
  type ConversationItem,
} from '@/stores/conversations';
import { useLightboxStore } from '@/stores/lightbox';
import { useMomentsStore } from '@/stores/moments';
import { useDesktopStore } from '@/stores/desktop';
import { useNotificationsStore } from '@/stores/notifications';
import { usePlazaStore } from '@/stores/plaza';
import { useThemeStore } from '@/stores/theme';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
import { useUpdaterStore } from '@/stores/updater';

type NavTab = 'messages' | 'contest' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings' | 'admin';

const router = useRouter();
const auth = useAuthStore();
const store = useConversationsStore();
const contactsStore = useContactsStore();
const desktopStore = useDesktopStore();
const momentsStore = useMomentsStore();
const notificationsStore = useNotificationsStore();
const plazaStore = usePlazaStore();
const theme = useThemeStore();
const updaterStore = useUpdaterStore();
const lightboxStore = useLightboxStore();

const LAST_NAV_TAB_KEY = 'ink-blades-last-nav-tab';
const CONTEST_SECTION_KEY = 'ink-blades-contest-section';
const RESTORABLE_NAV_TABS = ['messages', 'contest', 'plaza', 'moments', 'contacts', 'me', 'settings'] as const;
const CONTEST_SECTIONS = ['overview', 'workstation', 'guide', 'teams', 'results', 'custom', 'other'] as const;

const activeTab = ref<NavTab>(readSyncPref(LAST_NAV_TAB_KEY, RESTORABLE_NAV_TABS, 'messages'));
const contestSection = ref<ContestSection>(
  readSyncPref(CONTEST_SECTION_KEY, CONTEST_SECTIONS, 'overview'),
);

watch(activeTab, (next) => {
  if (next !== 'admin') {
    savePref(LAST_NAV_TAB_KEY, next);
  }
});

watch(contestSection, (next) => {
  savePref(CONTEST_SECTION_KEY, next);
});

void hydratePref(LAST_NAV_TAB_KEY, RESTORABLE_NAV_TABS, (saved) => {
  if (activeTab.value !== 'admin') activeTab.value = saved;
});
void hydratePref(CONTEST_SECTION_KEY, CONTEST_SECTIONS, (saved) => {
  contestSection.value = saved;
});
const contestSeasonId = ref<number | null>(null);
const seasonsVersion = ref(0);
const meSection = ref<MeSection>('profile');
const settingsSection = ref<SettingsSection>('general');
const adminSection = ref<AdminSection>('reports');
const searchQuery = ref('');
const mobileDetailOpen = ref(false);
const createGroupOpen = ref(false);
const groupDrawerOpen = ref(false);
const chatSearchOpen = ref(false);
const notificationDrawerOpen = ref(false);
const globalSearchOpen = ref(false);
const profileModal = useProfileModalStore();
const groupMemberFilter = ref('');
const chatDragActive = ref(false);
const replyTarget = ref<{ id: number; sender: string; snippet: string } | null>(null);
const siteAnnouncements = ref<SiteAnnouncement[]>([]);
const dismissedAnnouncementIds = ref<number[]>([]);
const downloadModalOpen = ref(false);
const isWebBrowser = !isTauri();
const messageListRef = ref<InstanceType<typeof VirtualMessageList> | null>(null);
const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null);
const plazaMainRef = ref<InstanceType<typeof PlazaMain> | null>(null);
const momentsMainRef = ref<InstanceType<typeof MomentsMain> | null>(null);

const filteredGroupMembers = computed(() => {
  const q = groupMemberFilter.value.trim().toLowerCase();
  if (!q) return store.activeGroupMembers;
  return store.activeGroupMembers.filter(
    (m) =>
      m.nickname.toLowerCase().includes(q) ||
      (m.alias && m.alias.toLowerCase().includes(q)) ||
      String(m.uid).includes(q)
  );
});

const Studio = defineAsyncComponent(() => import('@/workshop/Studio.vue'));
const mobileNav = ref<InstanceType<typeof GlassTabMenuNav> | null>(null);
const studioOpen = ref(false);
function openStudio() {
  if (auth.user) studioOpen.value = true;
}
const desktopNavItems = computed<DesktopNavItem[]>(() => [
  { key: 'messages', label: '消息', count: store.totalMessageUnread },
  { key: 'contest', label: '赛事' },
  { key: 'studio', label: '设计工坊' },
  { key: 'plaza', label: '广场', dot: notificationsStore.spaceUnread > 0, dotTestId: 'nav-dot-plaza' },
  { key: 'moments', label: '朋友圈', dot: notificationsStore.hasUnreadMoments, dotTestId: 'nav-dot-moments' },
  {
    key: 'contacts',
    label: '通讯录',
    count: contactsStore.pendingCount,
    badgeTestId: 'nav-badge-contacts',
    dot: notificationsStore.friendUnread > 0,
    dotTestId: 'nav-dot-contacts',
  },
  { key: 'me', label: '我的' },
]);

const pixelThemeOptions = computed(() => ({
  checked: theme.resolvedTheme === 'light',
  sound: false,
  onCheckedChange: (nextLight: boolean) => {
    if (nextLight !== (theme.resolvedTheme === 'light')) {
      void theme.toggleQuickTheme();
    }
  },
}));

function openSettings(sec: SettingsSection = 'general'): void {
  settingsSection.value = sec;
  switchTab('settings');
}

const visibleAnnouncements = computed(() =>
  siteAnnouncements.value.filter((a) => !dismissedAnnouncementIds.value.includes(a.id))
);

function dismissAnnouncement(id: number): void {
  if (!dismissedAnnouncementIds.value.includes(id)) {
    dismissedAnnouncementIds.value.push(id);
  }
}

async function loadSiteAnnouncements(): Promise<void> {
  try {
    const res = await platformApi.getSiteAnnouncements();
    siteAnnouncements.value = res.announcements;
  } catch {
    // 公告加载失败不影响主界面
  }
}

function handleGlobalShortcut(event: KeyboardEvent): void {
  if (event.defaultPrevented || studioOpen.value || document.querySelector('dialog[open]')) return;
  if (event.key !== 'Escape' && document.querySelector('[role="dialog"]')) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    globalSearchOpen.value = !globalSearchOpen.value;
    return;
  }
  if (event.key === 'Escape') {
    if (lightboxStore.isOpen) return;
    if (downloadModalOpen.value) { downloadModalOpen.value = false; return; }
    if (profileModal.uid) { profileModal.close(); return; }
    if (globalSearchOpen.value) { globalSearchOpen.value = false; return; }
    if (notificationDrawerOpen.value) { notificationDrawerOpen.value = false; return; }
    if (chatSearchOpen.value) { chatSearchOpen.value = false; return; }
  }
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
  const key = event.key;
  if (key === '1') { event.preventDefault(); switchTab('messages'); }
  else if (key === '2') { event.preventDefault(); switchTab('contest'); }
  else if (key === '3') { event.preventDefault(); switchTab('plaza'); }
  else if (key === '4') { event.preventDefault(); switchTab('moments'); }
  else if (key === '5') { event.preventDefault(); switchTab('contacts'); }
  else if (key === ',' || key === '，') { event.preventDefault(); openSettings(); }
}

const filteredConversations = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return store.conversations;
  return store.conversations.filter(
    (item) => item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
  );
});


const userAvatarSrc = computed(() =>
  auth.user?.hasAvatar && auth.user?.uid
    ? `/api/platform/avatar/${auth.user.uid}?v=${auth.avatarVersion}`
    : null
);

const mobileSectionTabs = computed<SegmentedTabItem[]>(() =>
  mobileSections.value.map((item) => ({
    key: item.key,
    label: item.label,
    badge: item.count,
    dot: item.dot,
  }))
);

function handleMobileSectionSelect(key: string): void {
  if (key === 'messages' || key === 'contacts' || key === 'plaza' || key === 'moments') {
    switchTab(key);
  }
}

const isComposerDisabled = computed(() => {
  const conv = store.activeConversation;
  if (!conv) return true;
  return conv.type === 'group' && Boolean(conv.muteAll) && !conv.isOwner;
});

function formatClock(ts?: number | null): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

async function openConversation(key: string): Promise<void> {
  groupDrawerOpen.value = false;
  chatSearchOpen.value = false;
  replyTarget.value = null;
  await store.selectConversation(key);
  mobileDetailOpen.value = true;
}

function switchTab(tab: NavTab): void {
  activeTab.value = tab;
  mobileDetailOpen.value = false;
  if (tab === 'contacts') {
    void contactsStore.loadContacts();
  } else if (tab === 'moments') {
    void momentsStore.loadSummary().then(() => {
      const latest = Math.max(0, ...momentsStore.friendSummaries.map((f) => f.latestPosted ?? 0));
      notificationsStore.syncLatestMoment(latest);
      void notificationsStore.markMomentsSeen(latest);
    });
  } else if (tab === 'plaza' && notificationsStore.spaceUnread > 0) {
    void notificationsStore.loadNotifications('space');
  }
}

const SIDEBAR_WIDE_KEY = 'ink-blades-sidebar-width-wide';
const SIDEBAR_COMPACT_KEY = 'ink-blades-sidebar-width-compact';
const DEFAULT_WIDE_SIDEBAR = 304;
const DEFAULT_COMPACT_SIDEBAR = 224;

function readStoredSidebarWidth(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = Number(window.localStorage.getItem(key));
    if (Number.isFinite(raw) && raw >= min && raw <= max) return Math.round(raw);
  } catch {
    // 忽略本地存储读取异常
  }
  return fallback;
}

const wideSidebarWidth = ref<number>(
  readStoredSidebarWidth(SIDEBAR_WIDE_KEY, DEFAULT_WIDE_SIDEBAR, 240, 440),
);
const compactSidebarWidth = ref<number>(
  readStoredSidebarWidth(SIDEBAR_COMPACT_KEY, DEFAULT_COMPACT_SIDEBAR, 188, 320),
);
const sidebarResizing = ref(false);

const isCompactSidebarTab = computed(
  () => activeTab.value === 'settings' || activeTab.value === 'admin' || activeTab.value === 'me',
);

const activeSidebarWidth = computed<number>({
  get: () => (isCompactSidebarTab.value ? compactSidebarWidth.value : wideSidebarWidth.value),
  set: (value: number) => {
    if (isCompactSidebarTab.value) {
      compactSidebarWidth.value = value;
    } else {
      wideSidebarWidth.value = value;
    }
  },
});

const activeSidebarBounds = computed(() =>
  isCompactSidebarTab.value
    ? { min: 188, max: 320, def: DEFAULT_COMPACT_SIDEBAR, key: SIDEBAR_COMPACT_KEY }
    : { min: 240, max: 440, def: DEFAULT_WIDE_SIDEBAR, key: SIDEBAR_WIDE_KEY },
);

function persistSidebarWidth(value: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(activeSidebarBounds.value.key, String(value));
  } catch {
    // 忽略存储配额异常
  }
}

const inviteCapsuleItems = computed<BouncyInviteItem[]>(() =>
  store.invitations.map((inv) => ({
    id: inv.id,
    name: inv.name,
    subtitle: `${inv.inviter} 邀请你加入「${inv.name}」`,
    badge: inv.groupNo ? `#${inv.groupNo}` : undefined,
  })),
);

function buildConversationMenu(conv: ConversationItem): ContextMenuEntry[] {
  const entries: ContextMenuEntry[] = [
    {
      id: `open-${conv.key}`,
      label: '进入会话',
      action: () => void openConversation(conv.key),
    },
  ];
  if (conv.type !== 'public') {
    entries.push({
      id: `pin-${conv.key}`,
      label: conv.pinned ? '取消置顶' : '置顶会话',
      action: () => void handleTogglePin(conv),
    });
  }
  if (isTauri()) {
    entries.push({
      id: `popout-${conv.key}`,
      label: '独立窗口打开',
      action: () => void handlePopoutConversation(conv),
    });
  }
  entries.push(
    { kind: 'separator', id: `sep-${conv.key}` },
    {
      id: `copy-${conv.key}`,
      label: '复制会话名称',
      action: () => {
        void navigator.clipboard?.writeText(conv.title);
      },
    },
  );
  return entries;
}

const openingBot = ref(false);
const botError = ref('');
async function openBotChat() {
  if (openingBot.value) return;
  openingBot.value = true;
  botError.value = '';
  try {
    await platformApi.manageFriend({ action:'chat-bot', uid:9178 });
    await store.loadConversations({silent:true});
    if (!store.conversations.some(c=>c.key==='dm:9178')) throw new Error('请刷新会话后重试');
    await openConversation('dm:9178');
  } catch (err) {
    botError.value = err instanceof Error ? err.message : '暂时无法打开私聊';
  } finally {
    openingBot.value = false;
  }
}

async function openDmConversation(uid: number): Promise<void> {
  activeTab.value = 'messages';
  await store.loadConversations({ silent: true });
  await openConversation(`dm:${uid}`);
}

async function openGroupConversation(groupId: number): Promise<void> {
  activeTab.value = 'messages';
  await store.loadConversations({ silent: true });
  await openConversation(`group:${groupId}`);
}

async function openFriendMoments(uid: number): Promise<void> {
  activeTab.value = 'moments';
  mobileDetailOpen.value = false;
  await momentsStore.selectFilter('friend', uid);
  await notificationsStore.markMomentsSeen();
}

async function openPlazaScope(scope: 'blog' | 'bookmarks'): Promise<void> {
  activeTab.value = 'plaza';
  mobileDetailOpen.value = false;
  await plazaStore.selectChannel(scope);
}

async function handleSend(payload: { text: string; files: File[]; mentionUids: number[] }): Promise<void> {
  try {
    let finalText = payload.text;
    if (replyTarget.value) {
      const prefix = formatQuotePrefix(
        replyTarget.value.id,
        replyTarget.value.sender,
        replyTarget.value.snippet
      );
      finalText = finalText.trim() ? `${prefix}\n${finalText.trim()}` : `${prefix}\n回复`;
    }
    await store.sendWithAttachments(finalText, payload.files, payload.mentionUids);
    replyTarget.value = null;
  } catch {
    // 错误状态由 store.messageError 统一展示
  }
}

function handleBubbleQuote(msg: ChatBubbleMessage): void {
  replyTarget.value = {
    id: msg.id,
    sender: msg.sender,
    snippet: summarizeChatBody(msg.body),
  };
}

async function handleBubblePin(msg: ChatBubbleMessage): Promise<void> {
  await store.togglePinMessage(msg.id);
}

function handleChatImagePreview(payload: { src: string; filename: string }): void {
  lightboxStore.open({ src: payload.src, title: payload.filename, filename: payload.filename });
}

async function handleNotificationNavigate(payload: { tab: string; target: string; kind: string }): Promise<void> {
  if (payload.tab === 'messages') {
    if (payload.target) {
      await openConversation(payload.target);
    }
    switchTab('messages');
  } else if (payload.tab === 'contest') {
    if (payload.target === 'teams') contestSection.value = 'teams';
    switchTab('contest');
  } else if (payload.tab === 'plaza') {
    switchTab('plaza');
  } else if (payload.tab === 'contacts') {
    switchTab('contacts');
  } else if (payload.tab === 'me') {
    if (payload.target === 'portfolio') meSection.value = 'portfolio';
    switchTab('me');
  }
}

async function handleGlobalSearchPost(postId: number): Promise<void> {
  switchTab('plaza');
  plazaStore.closeColumnDetail();
  const res = await platformApi.getFeedPost(postId);
  plazaStore.posts = [res.post];
  plazaStore.hasMore = false;
}

async function handleGlobalSearchColumn(columnId: number): Promise<void> {
  switchTab('plaza');
  plazaStore.channel = 'columns';
  await plazaStore.loadColumnDetail(columnId);
}

async function handleGlobalSearchChat(payload: {
  scope: 'public' | 'group' | 'dm';
  targetId: number;
  msgId: number;
}): Promise<void> {
  const key = payload.scope === 'public' ? 'public:0' : `${payload.scope}:${payload.targetId}`;
  switchTab('messages');
  await openConversation(key);
  await nextTick();
  if (store.activeKey !== key) return;
  const found = await messageListRef.value?.scrollToMessage(payload.msgId);
  if (!found && store.activeKey === key && !store.messageError) {
    store.messageError = '无法定位这条消息，请稍后重试。';
  }
}

async function handlePopoutConversation(
  conv: ConversationItem,
  x?: number,
  y?: number
): Promise<void> {
  await openPopoutChatWindow(conv.key, conv.title, x, y);
}

function handleConversationDragEnd(conv: ConversationItem, event: DragEvent): void {
  const outsideWindow =
    event.clientX < 0 ||
    event.clientY < 0 ||
    event.clientX > window.innerWidth ||
    event.clientY > window.innerHeight;
  if (outsideWindow) {
    void handlePopoutConversation(conv, event.screenX, event.screenY);
  }
}

function handleChatDragOver(event: DragEvent): void {
  if (activeTab.value !== 'messages' || !store.activeConversation) return;
  if (event.dataTransfer?.types.includes('Files')) {
    event.preventDefault();
    chatDragActive.value = true;
  }
}

function handleChatDragLeave(event: DragEvent): void {
  if (event.currentTarget === event.target) {
    chatDragActive.value = false;
  }
}

function handleChatDrop(event: DragEvent): void {
  if (activeTab.value !== 'messages' || !store.activeConversation) return;
  event.preventDefault();
  chatDragActive.value = false;
  if (event.dataTransfer?.files?.length) {
    composerRef.value?.addExternalFiles(event.dataTransfer.files);
  }
}

async function handleDesktopNavigate(routeTarget: string): Promise<void> {
  if (routeTarget.startsWith('chat:')) {
    const key = routeTarget.slice(5);
    activeTab.value = 'messages';
    mobileDetailOpen.value = true;
    await store.selectConversation(key);
  } else if (routeTarget === 'contest') {
    activeTab.value = 'contest';
  } else if (routeTarget === 'workstation') {
    activeTab.value = 'contest';
    contestSection.value = 'workstation';
  } else if (routeTarget === 'plaza') {
    activeTab.value = 'plaza';
  } else if (routeTarget === 'moments') {
    activeTab.value = 'moments';
  } else if (routeTarget === 'contacts') {
    activeTab.value = 'contacts';
  }
}

// 从抽屉进入个人主页时收起来源面板，避免关闭后又露出旧页面。
watch(() => profileModal.uid, uid => {
  if (!uid) return;
  chatSearchOpen.value = false;
  groupDrawerOpen.value = false;
  notificationDrawerOpen.value = false;
  globalSearchOpen.value = false;
});

const mobileSections = computed(() => {
  const keys = ['messages', 'contacts'].includes(activeTab.value)
    ? ['messages', 'contacts']
    : ['plaza', 'moments'].includes(activeTab.value) ? ['plaza', 'moments'] : [];
  return desktopNavItems.value.filter(item => keys.includes(item.key));
});

function dismissDialog(root: Document = document): boolean {
  const dialogs = root.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const focused = root.activeElement?.closest<HTMLDialogElement>('dialog[open]');
  const dialog = focused ?? dialogs[dialogs.length - 1];
  if (!dialog) return false;
  const editor = dialog.querySelector<HTMLIFrameElement>('iframe[title="设计工坊"]')?.contentDocument;
  if (editor && dismissDialog(editor)) return true;
  if (dialog.dispatchEvent(new Event('cancel', { cancelable: true })) && dialog.open) dialog.close();
  return true;
}

async function handleRecall(msgId: number): Promise<void> {
  try {
    await store.recallMessage(msgId);
  } catch {
    // 错误状态由 store.messageError 统一展示
  }
}

function handleBubbleMention(msg: ChatBubbleMessage): void {
  if (!msg.uid || store.activeConversation?.type === 'dm') return;
  composerRef.value?.insertMention({
    uid: msg.uid,
    nickname: msg.sender,
    hasAvatar: msg.hasAvatar,
  });
}

async function handleTogglePin(conv: ConversationItem): Promise<void> {
  await store.togglePin(conv);
}

async function handleToggleMute(conv: ConversationItem): Promise<void> {
  await store.toggleMute(conv);
}

async function handleLogout(): Promise<void> {
  await auth.logout();
  await router.replace({ name: 'login' });
}

watch(
  () => store.counts,
  (nextCounts) => {
    notificationsStore.syncFromCounts(nextCounts);
  },
  { deep: true }
);

watch(
  () => store.totalMessageUnread,
  (unreadCount) => {
    void desktopStore.syncTaskbarBadge(unreadCount);
  },
  { immediate: true }
);

let unregisterAndroidBack: (() => void) | null = null;

let workspaceMounted = false;

onMounted(async () => {
  workspaceMounted = true;
  unregisterAndroidBack = registerAndroidBackHandler(() => {
    if (dismissDialog()) return true;
    if (mobileNav.value?.closeMenu()) return true;
    if (studioOpen.value) return true;
    if (lightboxStore.isOpen) {
      lightboxStore.close();
      return true;
    }
    if (profileModal.uid) {
      profileModal.close();
      return true;
    }
    if (globalSearchOpen.value) {
      globalSearchOpen.value = false;
      return true;
    }
    if (notificationDrawerOpen.value) {
      notificationDrawerOpen.value = false;
      return true;
    }
    if (chatSearchOpen.value) {
      chatSearchOpen.value = false;
      return true;
    }

    if (downloadModalOpen.value) {
      downloadModalOpen.value = false;
      return true;
    }
    if (groupDrawerOpen.value) {
      groupDrawerOpen.value = false;
      return true;
    }
    if (createGroupOpen.value) {
      createGroupOpen.value = false;
      return true;
    }
    if (activeTab.value === 'messages' && mobileDetailOpen.value) {
      mobileDetailOpen.value = false;
      return true;
    }
    if (activeTab.value === 'contacts' && contactsStore.selectedProfile) {
      contactsStore.closeProfile();
      return true;
    }
    if (activeTab.value === 'me' && meSection.value !== 'profile') {
      meSection.value = 'profile';
      return true;
    }
    if (activeTab.value === 'settings' || activeTab.value === 'admin') {
      switchTab('me');
      return true;
    }
    if (activeTab.value === 'moments') {
      switchTab('plaza');
      return true;
    }
    if (activeTab.value !== 'messages') {
      switchTab('messages');
      return true;
    }
    return false;
  });

  window.addEventListener('keydown', handleGlobalShortcut);
  void setDesktopWindowMode('workspace');
  void desktopStore.initDesktopSettings((routeTarget) => {
    void handleDesktopNavigate(routeTarget);
  });
  await auth.waitForStartupValidation();
  if (!workspaceMounted || !auth.user) return;

  const refreshChat = async () => {
    await store.loadConversations();
    if (!workspaceMounted || !auth.user) return;
    const key = store.activeKey ?? store.conversations[0]?.key;
    if (key) await store.selectConversation(key);
    if (workspaceMounted && auth.user) store.startPolling(4000);
  };
  void Promise.all([
    contactsStore.loadContacts(),
    notificationsStore.loadNotifications(),
    notificationsStore.loadCenter('all').catch(() => undefined),
    loadSiteAnnouncements(),
    momentsStore.loadSummary(),
  ]).then(() => {
    if (!workspaceMounted || !auth.user) return;
    const latestMoment = Math.max(0, ...momentsStore.friendSummaries.map((f) => f.latestPosted ?? 0));
    notificationsStore.syncLatestMoment(latestMoment);
  });
  await refreshChat();
  if (!workspaceMounted || !auth.user) return;
  void updaterStore.checkAndAutoApplyOnStartup();
});

onUnmounted(() => {
  workspaceMounted = false;
  window.removeEventListener('keydown', handleGlobalShortcut);
  unregisterAndroidBack?.();
  unregisterAndroidBack = null;
  store.stopPolling();
});
</script>

<template>
  <div class="ib-workspace-shell flex h-full flex-col bg-canvas text-ink-1">
    <!-- 顶部应用栏（克制精简：品牌标识 + 搜索/通知/管理/主题/头像入口） -->
    <header class="ib-workspace-topbar shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
      <div :class="activeTab === 'messages' && mobileDetailOpen ? 'hidden md:flex' : 'flex'" class="h-13 sm:h-14 items-center justify-between gap-[var(--space-2)] px-[var(--space-2)] sm:px-[var(--space-3)]">
        <div class="flex min-w-0 items-center gap-2 md:hidden">
          <SlidingSegmentedTabs
            v-if="mobileSectionTabs.length"
            :model-value="activeTab"
            :items="mobileSectionTabs"
            size="sm"
            aria-label="切换页面分区"
            @update:model-value="handleMobileSectionSelect"
          />
          <AppButton
            v-else-if="activeTab === 'settings' || activeTab === 'admin'"
            variant="ghost"
            size="sm"
            class="px-2"
            @click="switchTab('me')"
          >
            <ArrowLeft class="size-4" aria-hidden="true" />
            <span>我的</span>
          </AppButton>
          <div v-else class="flex min-w-0 items-center gap-1.5">
            <AppBrandLogo size="sm" />
            <strong class="truncate text-[length:var(--text-md)] font-bold text-ink-1">
              {{ activeTab === 'contest' ? '赛事中心' : '个人中心' }}
            </strong>
          </div>
        </div>
        <div class="hidden md:flex min-w-0 items-center gap-[var(--space-1)]">
          <AppBrandLogo size="sm" />
          <span class="font-bold text-[length:var(--text-md)] tracking-tight text-ink-1">
            Ink &amp; Blades
          </span>
        </div>

        <div class="flex shrink-0 items-center gap-1 sm:gap-[var(--space-1)]">
          <AppButton
            v-if="activeTab === 'me'"
            variant="ghost"
            size="sm"
            class="md:hidden size-9 px-0"
            aria-label="系统设置"
            title="系统设置"
            data-testid="me-header-settings-btn"
            @click="openSettings()"
          >
            <Settings class="size-4" aria-hidden="true" />
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            class="size-10 px-0 sm:h-8 sm:w-auto sm:px-3"
            title="全站搜索 (Ctrl+K)"
            aria-label="全站搜索"
            data-testid="top-global-search-btn"
            @click="globalSearchOpen = true"
          >
            <Search class="size-4" aria-hidden="true" />
            <span class="hidden md:inline">搜索</span>
          </AppButton>

          <button
            type="button"
            class="relative inline-flex size-10 sm:h-8 sm:w-auto cursor-pointer items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas sm:px-2.5 text-[length:var(--text-xs)] font-medium text-ink-1 hover:bg-subtle"
            title="互动通知中心"
            aria-label="互动通知中心"
            data-testid="top-notifications-btn"
            @click="notificationDrawerOpen = true"
          >
            <Bell class="size-4" aria-hidden="true" />
            <span class="hidden md:inline">通知</span>
            <span
              v-if="notificationsStore.centerCounts.totalUnread > 0"
              class="absolute -top-1 -right-1 sm:static min-w-[16px] rounded-[var(--radius-full)] bg-accent px-1 text-center text-[10px] leading-4 font-bold text-accent-ink"
              data-testid="top-notifications-badge"
            >
              {{ notificationsStore.centerCounts.totalUnread > 99 ? '99+' : notificationsStore.centerCounts.totalUnread }}
            </span>
          </button>

          <AppButton
            v-if="auth.user?.role === 'admin' || auth.user?.isModerator"
            :variant="activeTab === 'admin' ? 'primary' : 'secondary'"
            size="sm"
            :class="activeTab === 'me' ? 'px-2' : 'hidden md:inline-flex'"
            title="站内管理后台"
            aria-label="站内管理后台"
            data-testid="top-admin-btn"
            @click="switchTab('admin')"
          >
            <Shield class="hidden sm:block size-4" aria-hidden="true" />
            <span>管理</span>
          </AppButton>

          <AppButton
            v-if="isWebBrowser"
            variant="secondary"
            size="sm"
            :class="activeTab === 'me' ? 'px-2' : 'hidden md:inline-flex'"
            title="下载客户端"
            aria-label="下载客户端"
            data-testid="web-download-client-btn"
            @click="downloadModalOpen = true"
          >
            <Download class="hidden sm:block size-4" aria-hidden="true" />
            <span>下载<span class="hidden md:inline">客户端</span></span>
          </AppButton>
          <div
            class="hidden md:block w-[60px] shrink-0"
            :title="theme.resolvedTheme === 'dark' ? '切换浅色模式' : '切换暗色模式'"
            data-testid="top-theme-toggle"
          >
            <PixelToggle :options="pixelThemeOptions" />
          </div>
          <button
            v-if="auth.user"
            type="button"
            class="hidden md:inline-flex cursor-pointer items-center rounded-[var(--radius-full)] p-0.5 transition-all hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
            :class="activeTab === 'me' ? 'ring-2 ring-accent/70' : 'hover:ring-2 hover:ring-line'"
            :title="`${auth.user.nickname} · 进入个人主页`"
            aria-label="进入个人主页"
            @click="switchTab('me')"
          >
            <AppAvatar
              size="sm"
              :src="userAvatarSrc"
              :has-image="auth.user.hasAvatar"
              :name="auth.user.nickname"
            />
          </button>
        </div>
      </div>
    </header>

    <!-- 全站顶部官方公告横幅 -->
    <div
      v-for="ann in visibleAnnouncements.slice(0, 1)"
      :key="ann.id"
      class="ib-workspace-announcement flex flex-wrap items-center justify-between gap-2 border-b border-line bg-accent-soft px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)] text-ink-1"
      data-testid="site-announcement-banner"
    >
      <div class="flex min-w-0 items-center gap-1.5">
        <Megaphone class="size-3.5 shrink-0 text-accent" />
        <strong class="shrink-0 text-accent">{{ ann.title }}：</strong>
        <span class="truncate text-ink-1">{{ ann.body }}</span>
      </div>
      <button
        type="button"
        class="shrink-0 cursor-pointer text-ink-3 hover:text-ink-1"
        aria-label="关闭公告"
        @click="dismissAnnouncement(ann.id)"
      >
        <X class="size-3.5" />
      </button>
    </div>

    <!-- 界面热更新 / 新版本横幅提示 -->
    <div
      v-if="updaterStore.available !== 'none' && !updaterStore.dismissedBanner"
      class="flex flex-wrap items-center justify-between gap-2 border-b border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-1"
      data-testid="hot-update-banner"
    >
      <div class="min-w-0">
        <strong class="text-accent">
          {{ updaterStore.available === 'hot' ? `有新版本 v${updaterStore.remoteInfo?.hotUpdate.uiVersion}` : `客户端有新版本 v${updaterStore.platformVersion}` }}
        </strong>
        <span v-if="updaterStore.available === 'native'">{{ updaterStore.statusMessage || '更新前请保存工作，安装时会关闭客户端。' }}</span>
        <span v-else-if="updaterStore.remoteInfo?.notes" class="ml-1.5 text-ink-2">
          {{ updaterStore.remoteInfo.notes }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <AppButton
          v-if="updaterStore.available === 'hot'"
          size="sm"
          :loading="updaterStore.applying"
          data-testid="banner-apply-hot-update-btn"
          @click="updaterStore.applyHotUpdateNow()"
        >
          立即更新
        </AppButton>
        <AppButton
          v-else
          size="sm"
          :loading="updaterStore.applying"
          @click="updaterStore.downloadNativeUpdate()"
        >
          立即更新
        </AppButton>
        <AppButton variant="ghost" size="sm" @click="updaterStore.dismissedBanner = true">
          稍后
        </AppButton>
      </div>
    </div>

    <!-- 主体区：桌面三栏（>= 768px） + 移动单栏推入与底部 Tab（< 768px） -->
    <div class="ib-workspace-body flex min-h-0 flex-1 overflow-hidden">
      <!-- 桌面左侧主导航 -->
      <FluidTooltipNav
        :items="desktopNavItems"
        :active-key="activeTab === 'admin' ? 'me' : activeTab"
        :ui-version="updaterStore.currentUiVersion"
        @select="$event === 'studio' ? openStudio() : switchTab($event)"
      />

      <!-- 中间列表栏（广场/朋友圈/通讯录/我的/设置/管理在移动端直达主工作区，消息 Tab 在推入详情后隐藏；桌面端支持弹性拖拽调宽） -->
      <section
        id="workspace-sidebar-pane"
        class="ib-workspace-sidebar flex min-h-0 shrink-0 flex-col border-r border-line bg-surface"
        :class="[
          activeTab !== 'messages' || mobileDetailOpen ? 'hidden md:flex' : 'flex',
          sidebarResizing ? 'select-none' : '',
        ]"
        :style="{ '--workspace-sidebar-width': `${activeSidebarWidth}px` }"
      >
        <template v-if="activeTab === 'messages'">
          <div class="flex items-center gap-[var(--space-1)] border-b border-line p-[var(--space-2)]">
            <div class="relative flex-1">
              <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input
                v-model="searchQuery"
                type="search"
                placeholder="搜索会话、群聊、好友..."
                class="h-10 sm:h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-well pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <AppButton
              variant="secondary"
              size="sm"
              class="size-10 sm:size-9 shrink-0 px-0"
              aria-label="发起群聊"
              title="发起群聊"
              data-testid="open-create-group-btn"
              @click="createGroupOpen = true"
            >
              <Plus class="size-4" aria-hidden="true" />
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              class="size-10 sm:size-9 shrink-0 px-0"
              aria-label="刷新会话"
              :loading="store.loadingList"
              @click="store.loadConversations()"
            >
              <RefreshCw class="size-4" aria-hidden="true" />
            </AppButton>
          </div>

          <!-- 消息 Tab 真实会话列表与群邀请提示（移动端采用 Oat Margin 去嵌套细线排版） -->
          <div class="mobile-dock-scroll min-h-0 flex-1 overflow-y-auto p-0 md:p-[var(--space-1)] pb-[var(--space-2)] divide-y divide-hairline md:divide-y-0 md:space-y-[var(--space-half)]">
          <div v-if="!store.conversations.some(c=>c.key==='dm:9178') || botError" class="px-3 py-2 text-sm">
            <button class="font-medium text-accent" :disabled="openingBot" @click="openBotChat">
              {{openingBot ? '正在连接…' : '＋ 和貂蝉私聊'}}
            </button>
            <p class="text-xs text-ink-3">点击添加 AI 好友 · 私聊文字由 DeepSeek 处理，请勿发送隐私信息</p>
            <p v-if="botError" role="alert" class="text-accent">{{botError}}</p>
          </div>
          <!-- 待处理入群邀请弹性收纳胶囊 -->
          <div v-if="inviteCapsuleItems.length" class="mb-[var(--space-1)] px-2 pt-1 md:px-0 md:pt-0">
            <BouncyInviteCapsule
              title="入群邀请"
              :items="inviteCapsuleItems"
              @accept="store.respondGroupInvitation(Number($event), 'accept')"
              @decline="store.respondGroupInvitation(Number($event), 'decline')"
            />
          </div>

          <p
            v-if="store.listError"
            class="m-[var(--space-1)] rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
          >
            {{ store.listError }}
          </p>
          <p v-else-if="store.loadingList && !store.conversations.length" class="p-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
            正在加载会话...
          </p>
          <p v-else-if="!filteredConversations.length" class="p-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
            暂无匹配会话
          </p>

          <AppContextMenu
            v-for="conv in filteredConversations"
            :key="conv.key"
            :items="buildConversationMenu(conv)"
          >
            <div>
              <AppListItem
                :title="conv.title"
                :subtitle="conv.subtitle"
                :time="formatClock(conv.lastPosted)"
                :active="store.activeKey === conv.key"
                :pinned="conv.pinned"
                :muted="conv.muted"
                :unread="conv.unread"
                :mention-count="conv.unreadMentions"
                draggable="true"
                @dragend="handleConversationDragEnd(conv, $event)"
                @dblclick="desktopStore.doubleClickPopout && handlePopoutConversation(conv)"
                @select="openConversation(conv.key)"
              >
                <template #leading>
                  <AppAvatar
                    size="md"
                    :src="conv.avatarPath"
                    :has-image="conv.hasAvatar"
                    :name="conv.title"
                  />
                </template>
                <template v-if="conv.type !== 'public'" #actions>
                  <button
                    type="button"
                    class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 transition-colors hover:bg-canvas hover:text-accent cursor-pointer"
                    :title="conv.pinned ? '取消置顶' : '置顶会话'"
                    :aria-label="conv.pinned ? '取消置顶' : '置顶会话'"
                    @click.stop="handleTogglePin(conv)"
                  >
                    <Pin class="size-3.5" aria-hidden="true" />
                  </button>
                </template>
              </AppListItem>
            </div>
          </AppContextMenu>
        </div>
        </template>

        <!-- 赛事中心侧边栏 -->
        <ContestSidebar
          v-else-if="activeTab === 'contest'"
          v-model:section="contestSection"
          v-model:season-id="contestSeasonId"
          :seasons-version="seasonsVersion"
        />

        <!-- 广场 Tab 频道与热门话题 -->
        <PlazaSidebar v-else-if="activeTab === 'plaza'" />

        <!-- 朋友圈 Tab 好友筛选 -->
        <MomentsSidebar v-else-if="activeTab === 'moments'" />

        <!-- 通讯录 Tab 功能入口与好友分组 -->
        <ContactsSidebar v-else-if="activeTab === 'contacts'" />

        <!-- 设置分类侧边栏 -->
        <SettingsSidebar v-else-if="activeTab === 'settings'" v-model:section="settingsSection" />

        <!-- 站内管理后台侧边栏 -->
        <AdminSidebar
          v-else-if="activeTab === 'admin'"
          v-model:section="adminSection"
          :is-owner="auth.user?.role === 'admin'"
        />

        <!-- 我的 Tab 个人菜单 -->
        <MeSidebar v-else v-model:section="meSection" @logout="handleLogout" />
      </section>

      <!-- 桌面端弹性曲线分栏手柄（双风格通用，支持拖拽、键盘调节与双击复位） -->
      <ElasticSplitHandle
        v-model="activeSidebarWidth"
        class="hidden md:flex"
        controls-id="workspace-sidebar-pane"
        :min="activeSidebarBounds.min"
        :max="activeSidebarBounds.max"
        :default-width="activeSidebarBounds.def"
        @commit="persistSidebarWidth"
        @drag-state="sidebarResizing = $event"
      />

      <!-- 右侧内容区 -->
      <main
        class="ib-workspace-main relative flex min-h-0 min-w-0 flex-1 flex-col bg-canvas"
        :class="activeTab !== 'messages' || mobileDetailOpen ? 'flex' : 'hidden md:flex'"
        @dragover="handleChatDragOver"
        @dragleave="handleChatDragLeave"
        @drop="handleChatDrop"
      >
        <template v-if="activeTab === 'messages' && store.activeConversation">
          <!-- 会话头部 -->
          <div class="flex h-14 shrink-0 items-center justify-between gap-[var(--space-1)] border-b border-line bg-surface px-[var(--space-2)]">
            <div class="flex min-w-0 flex-1 items-center gap-[var(--space-1)]">
              <AppButton
                variant="ghost"
                size="sm"
                class="md:hidden size-10 shrink-0 px-0"
                aria-label="返回会话列表"
                @click="mobileDetailOpen = false"
              >
                <ArrowLeft class="size-4" aria-hidden="true" />
              </AppButton>
              <AppAvatar
                size="sm"
                :src="store.activeConversation.avatarPath"
                :has-image="store.activeConversation.hasAvatar"
                :name="store.activeConversation.title"
              />
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <h2 class="m-0 truncate text-[length:var(--text-md)] leading-[var(--leading-md)] font-semibold">
                    {{ store.activeConversation.title }}
                  </h2>
                  <AppBadge
                    v-if="store.activeConversation.type === 'group' && store.activeConversation.muteAll"
                    variant="accent"
                    label="全员禁言"
                  />
                </div>
                <p class="m-0 truncate text-[length:var(--text-xs)] text-ink-3">
                  <template v-if="store.activeConversation.type === 'group'">
                    {{ store.activeConversation.memberCount }} 人 · 群号 #{{ store.activeConversation.groupNo ?? store.activeConversation.id }}
                  </template>
                  <template v-else-if="store.activeConversation.type === 'dm'">
                    好友私聊 · UID #{{ store.activeConversation.id }}
                  </template>
                  <template v-else>
                    全站大厅
                  </template>
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-[var(--space-half)]">
              <template v-if="store.activeConversation.type !== 'public'">
                <AppButton
                  variant="ghost"
                  size="sm"
                  class="size-8 px-0 sm:w-auto sm:px-2.5"
                  :title="store.activeConversation.pinned ? '取消置顶' : '置顶会话'"
                  :aria-label="store.activeConversation.pinned ? '取消置顶' : '置顶会话'"
                  @click="handleTogglePin(store.activeConversation)"
                >
                  <Pin class="size-4" :class="store.activeConversation.pinned ? 'text-accent' : ''" aria-hidden="true" />
                </AppButton>
                <AppButton
                  variant="ghost"
                  size="sm"
                  class="size-8 px-0 sm:w-auto sm:px-2.5"
                  :title="store.activeConversation.muted ? '关闭免打扰' : '开启免打扰'"
                  :aria-label="store.activeConversation.muted ? '关闭免打扰' : '开启免打扰'"
                  @click="handleToggleMute(store.activeConversation)"
                >
                  <BellOff v-if="store.activeConversation.muted" class="size-4 text-accent" aria-hidden="true" />
                  <Bell v-else class="size-4" aria-hidden="true" />
                </AppButton>
              </template>
              <AppButton
                v-if="store.activeConversation.type === 'group'"
                variant="ghost"
                size="sm"
                class="size-8 px-0 sm:w-auto sm:px-2.5"
                title="群设置与成员"
                aria-label="群设置与成员"
                data-testid="open-group-drawer-btn"
                @click="
                  store.loadGroupDetail(store.activeConversation.id);
                  groupDrawerOpen = true;
                "
              >
                <Settings2 class="size-4" aria-hidden="true" />
                <span class="hidden sm:inline">群详情</span>
              </AppButton>
              <AppButton
                variant="ghost"
                size="sm"
                class="size-8 px-0 sm:w-auto sm:px-2.5"
                title="聊天记录、图片与文件搜索"
                aria-label="聊天记录搜索"
                data-testid="chat-history-search-btn"
                @click="chatSearchOpen = true"
              >
                <History class="size-4" aria-hidden="true" />
              </AppButton>
              <AppButton
                variant="ghost"
                size="sm"
                class="hidden md:inline-flex size-8 px-0 sm:w-auto sm:px-2.5"
                title="独立窗口打开"
                aria-label="独立窗口打开"
                data-testid="chat-popout-btn"
                @click="handlePopoutConversation(store.activeConversation)"
              >
                <ExternalLink class="size-4" aria-hidden="true" />
              </AppButton>
              <AppButton
                variant="ghost"
                size="sm"
                class="size-8 px-0 sm:w-auto sm:px-2.5"
                :loading="store.loadingMessages"
                aria-label="刷新消息"
                @click="store.loadActiveMessages({ markRead: true })"
              >
                <RefreshCw class="size-4" aria-hidden="true" />
              </AppButton>
            </div>
          </div>

          <!-- 群公告条（窄屏显示，宽屏已在右侧群面板常驻展示） -->
          <div
            v-if="store.activeConversation.type === 'group' && store.activeConversation.announcement"
            class="flex xl:hidden shrink-0 items-center justify-between gap-2 border-b border-line bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-1"
          >
            <span class="truncate">
              <strong class="text-accent">群公告：</strong>{{ store.activeConversation.announcement }}
            </span>
          </div>

          <!-- 会话置顶消息条 -->
          <div
            v-if="store.activePins.length"
            class="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)]"
            data-testid="chat-pinned-bar"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-ink-1 hover:text-accent"
              @click="messageListRef?.scrollToMessage(store.activePins[0].msgId)"
            >
              <Pin class="size-3.5 shrink-0 text-accent" />
              <span class="shrink-0 font-semibold text-accent">置顶消息</span>
              <span class="shrink-0 font-medium text-ink-2">{{ store.activePins[0].senderName }}：</span>
              <span class="truncate">{{ store.activePins[0].snippet }}</span>
              <span v-if="store.activePins.length > 1" class="shrink-0 text-ink-3">(+{{ store.activePins.length - 1 }})</span>
            </button>
            <button
              type="button"
              class="shrink-0 cursor-pointer text-ink-3 hover:text-accent"
              aria-label="取消置顶"
              data-testid="chat-unpin-top-btn"
              @click="store.togglePinMessage(store.activePins[0].msgId)"
            >
              <X class="size-3.5" />
            </button>
          </div>

          <!-- 错误提示横幅 -->
          <p
            v-if="store.messageError"
            class="mx-[var(--space-2)] mt-[var(--space-2)] mb-0 shrink-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
          >
            {{ store.messageError }}
          </p>

          <div class="flex min-h-0 flex-1 overflow-hidden">
            <!-- 左侧消息流 + 输入区 -->
            <div class="flex min-h-0 min-w-0 flex-1 flex-col">
              <!-- 虚拟滚动消息流 -->
              <VirtualMessageList
                ref="messageListRef"
                :messages="store.messages"
                :conversation-key="store.activeConversation.key"
                :conversation-type="store.activeConversation.type"
                :pinned-ids="store.pinnedMsgIdSet"
                :has-more-older="store.hasMoreOlder"
                :loading-older="store.loadingOlder"
                :loading="store.loadingMessages"
                :can-recall="store.canRecallMessage"
                :on-load-older="store.loadOlderMessages"
                @recall="handleRecall"
                @mention="handleBubbleMention"
                @quote="handleBubbleQuote"
                @pin="handleBubblePin"
                @preview-image="handleChatImagePreview"
              />

              <!-- 消息输入区（支持 @ 自动补全、引用回复、表情、Enter/Ctrl+Enter 切换） -->
              <ChatComposer
                ref="composerRef"
                :disabled="isComposerDisabled"
                disabled-reason="本群已开启全员禁言，仅群主可发言"
                :sending="store.sending"
                :allow-mentions="store.activeConversation.type !== 'dm'"
                :candidates="store.mentionCandidates"
                :reply-target="replyTarget"
                :maxlength="store.activeConversation.type === 'public' ? 500 : 1000"
                :placeholder="
                  store.activeConversation.type === 'dm'
                    ? `发消息给 ${store.activeConversation.title}...`
                    : '输入消息，@ 可提醒成员...'
                "
                @clear-reply="replyTarget = null"
                @send="handleSend"
              />
            </div>

            <!-- QQ 式群聊右侧栏（群公告 + 群聊成员，宽屏桌面端常驻） -->
            <aside
              v-if="store.activeConversation.type === 'group'"
              class="hidden xl:flex w-64 shrink-0 flex-col border-l border-line bg-surface"
              data-testid="group-right-sidebar"
            >
              <div class="border-b border-line p-[var(--space-2)] space-y-[var(--space-1)]">
                <div class="flex items-center justify-between">
                  <span class="text-[length:var(--text-xs)] font-semibold text-ink-2">群公告</span>
                  <button
                    type="button"
                    class="text-[length:var(--text-xs)] text-accent hover:underline cursor-pointer"
                    @click="
                      store.loadGroupDetail(store.activeConversation.id);
                      groupDrawerOpen = true;
                    "
                  >
                    管理
                  </button>
                </div>
                <p class="m-0 line-clamp-3 text-[length:var(--text-xs)] leading-[var(--leading-sm)] text-ink-2">
                  {{ store.activeConversation.announcement || '还没有群公告' }}
                </p>
              </div>

              <div class="flex min-h-0 flex-1 flex-col p-[var(--space-2)] space-y-[var(--space-1)]">
                <div class="flex items-center justify-between">
                  <span class="text-[length:var(--text-xs)] font-semibold text-ink-2">
                    群聊成员 {{ store.activeGroupMembers.length }}
                  </span>
                </div>
                <input
                  v-model="groupMemberFilter"
                  type="search"
                  placeholder="搜索群成员..."
                  class="h-8 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
                />
                <div class="min-h-0 flex-1 overflow-y-auto space-y-0.5">
                  <button
                    v-for="m in filteredGroupMembers"
                    :key="m.uid"
                    type="button"
                    class="flex w-full items-center justify-between gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-1 text-left text-[length:var(--text-xs)] text-ink-1 hover:bg-subtle cursor-pointer"
                    title="点击 @ 该成员"
                    @click="
                      composerRef?.insertMention({
                        uid: m.uid,
                        nickname: m.nickname,
                        alias: m.alias || undefined,
                        hasAvatar: m.hasAvatar,
                      })
                    "
                  >
                    <span class="flex min-w-0 items-center gap-1.5">
                      <AppAvatar
                        size="sm"
                        :src="m.hasAvatar ? `/api/platform/avatar/${m.uid}` : null"
                        :has-image="m.hasAvatar"
                        :name="m.alias || m.nickname"
                      />
                      <span class="truncate">{{ m.alias || m.nickname }}</span>
                    </span>
                    <AppBadge v-if="m.isOwner" variant="accent" label="群主" />
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </template>

        <!-- 赛事中心主内容（工作台 / 公告 / 报名 / 队伍 / 招募 / 干员 / 地图 / 规则 / 人员 / 成绩 / 历届档案） -->
        <ContestMain
          v-else-if="activeTab === 'contest'"
          v-model:section="contestSection"
          v-model:season-id="contestSeasonId"
          @seasons-changed="seasonsVersion += 1"
        />

        <!-- 公开广场主内容流（动态、话题、专栏、互动） -->
        <PlazaMain
          v-else-if="activeTab === 'plaza'"
          ref="plazaMainRef"
          @open-studio="openStudio"
          @open-search="globalSearchOpen = true"
        />

        <!-- 独立朋友圈时间线（仅双向好友可见，与广场严格隔离） -->
        <MomentsMain v-else-if="activeTab === 'moments'" ref="momentsMainRef" />

        <!-- 通讯录主体（好友分组、新朋友与群邀请、群聊目录、找人、用户档案） -->
        <ContactsMain
          v-else-if="activeTab === 'contacts'"
          @open-dm="openDmConversation"
          @open-group="openGroupConversation"
          @open-moments="openFriendMoments"
          @open-create-group="createGroupOpen = true"
        />

        <!-- 独立设置页面 -->
        <SettingsMain
          v-else-if="activeTab === 'settings'"
          v-model:section="settingsSection"
          @logout="handleLogout"
        />

        <!-- 我的 / 个人中心 -->
        <MeMain
          v-else-if="activeTab === 'me'"
          v-model:section="meSection"
          @logout="handleLogout"
          @open-plaza="openPlazaScope"
        />

        <!-- 站内管理后台 -->
        <AdminMain
          v-else-if="activeTab === 'admin'"
          v-model:section="adminSection"
          @announcements-changed="loadSiteAnnouncements()"
          @seasons-changed="seasonsVersion += 1"
        />

        <!-- 空态 -->
        <div v-else class="flex flex-1 flex-col items-center justify-center gap-[var(--space-2)] p-[var(--space-4)] text-center">
          <AppBrandLogo size="lg" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-semibold text-ink-1">
            选择左侧会话开始聊天
          </h2>
          <p class="m-0 max-w-md text-[length:var(--text-sm)] text-ink-2">
            挑一个会话，开始聊聊吧。
          </p>
        </div>

        <!-- 拖拽发文件蒙层 -->
        <div
          v-if="chatDragActive && activeTab === 'messages' && store.activeConversation"
          class="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-[var(--space-1)] border-2 border-dashed border-accent bg-surface/90 text-accent"
          data-testid="chat-drop-overlay"
        >
          <Upload class="size-8" />
          <p class="m-0 text-[length:var(--text-md)] font-semibold">松手添加附件（2 MB 以内）</p>
        </div>
      </main>
    </div>

    <!-- 移动端主导航（< 768px 展示，进入聊天详情时收起） -->
    <Studio v-if="studioOpen && auth.user" :key="auth.user.uid" :uid="auth.user.uid" @close="studioOpen = false" />
    <GlassTabMenuNav
      ref="mobileNav"
      :is-dark="theme.resolvedTheme === 'dark'"
      @open-workstation="switchTab('contest'); contestSection = 'workstation'"
      @create-group="createGroupOpen = true"
      @toggle-theme="theme.toggleQuickTheme()"
      @open-studio="openStudio"
      @open-settings="openSettings(updaterStore.available !== 'none' ? 'about' : 'general')"
      v-show="!(activeTab === 'messages' && mobileDetailOpen)"
      :active-tab="activeTab === 'admin' ? 'me' : activeTab"
      :message-unread="store.totalMessageUnread"
      :plaza-dot="notificationsStore.spaceUnread > 0"
      :moments-dot="notificationsStore.hasUnreadMoments"
      :contacts-pending="contactsStore.pendingCount"
      :contacts-dot="notificationsStore.friendUnread > 0"
      :has-update="updaterStore.available !== 'none'"
      @select-tab="switchTab"
    />

    <!-- 发起群聊弹窗 & 群详情抽屉 -->
    <CreateGroupDialog
      v-model:open="createGroupOpen"
      :friends="store.acceptedFriends"
      :on-create-group="store.createGroup"
    />
    <GroupDetailDrawer
      v-model:open="groupDrawerOpen"
      :detail="store.activeGroupDetail"
      :members="store.activeGroupMembers"
      :friends="store.acceptedFriends"
      :on-save-settings="store.saveGroupSettings"
      :on-invite="store.inviteToGroup"
      :on-leave-or-kick="store.leaveOrKickGroup"
    />

    <!-- 全局高清卡图灯箱 -->
    <ImageLightbox />

    <!-- 会话内聊天记录检索抽屉 -->
    <ChatHistoryDrawer
      v-if="store.activeConversation"
      :open="chatSearchOpen"
      :scope="store.activeConversation.type"
      :target="store.activeConversation.type === 'public' ? undefined : store.activeConversation.id"
      :title="store.activeConversation.title"
      @close="chatSearchOpen = false"
      @jump-to-message="messageListRef?.scrollToMessage($event)"
    />

    <!-- 全站统一互动通知中心抽屉 -->
    <NotificationCenterDrawer
      :open="notificationDrawerOpen"
      @close="notificationDrawerOpen = false"
      @navigate="handleNotificationNavigate"
    />

    <!-- 全站统一搜索与快捷命令面板 (Ctrl+K) -->
    <GlobalSearchModal
      :open="globalSearchOpen"
      @close="globalSearchOpen = false"
      @navigate="switchTab($event)"
      @open-user-portfolio="profileModal.open($event, 'profile')"
      @open-post="handleGlobalSearchPost"
      @open-topic="
        switchTab('plaza');
        plazaStore.selectTopic($event);
      "
      @open-column="handleGlobalSearchColumn"
      @open-chat="handleGlobalSearchChat"
    />

    <!-- 全站统一「点人直达主页」弹窗 -->
    <UserPortfolioModal
      @open-dm="openDmConversation"
      @open-moments="openFriendMoments"
    />

    <!-- 网页端客户端下载弹窗 -->
    <ClientDownloadModal :open="downloadModalOpen" @close="downloadModalOpen = false" />
  </div>
</template>

<style scoped>
.ib-workspace-sidebar {
  width: 100%;
}

@media (min-width: 768px) {
  .ib-workspace-sidebar {
    width: var(--workspace-sidebar-width, 304px);
  }
}
</style>
