<script setup lang="ts">
import { computed, h, reactive, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  History,
  Megaphone,
  PenSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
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
import MobileContestHub from '@/components/mobile/MobileContestHub.vue';
import MobileDiscoverHub from '@/components/mobile/MobileDiscoverHub.vue';
import MobileDynamicsHub from '@/components/mobile/MobileDynamicsHub.vue';
import MobileProfileDrawer from '@/components/mobile/MobileProfileDrawer.vue';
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
import FluidTooltipNav, { type DesktopNavItem } from '@/components/leibox/fluid-tooltip/FluidTooltipNav.vue';
import GlassTabMenuNav, { type MobileRootTab } from '@/components/leibox/glass-tab-menu/GlassTabMenuNav.vue';
import PixelToggle from '@/components/leibox/pixel-toggle/PixelToggle.vue';
import FluidNoticeIsland from '@/components/motion/FluidNoticeIsland.vue';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import { useAuthStore } from '@/stores/auth';
import { useProfileModalStore } from '@/stores/profileModal';
import { useContactsStore, type ContactsSection } from '@/stores/contacts';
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
import { usePlazaStore, type PlazaChannel } from '@/stores/plaza';
import { useThemeStore } from '@/stores/theme';
import { useToastStore } from '@/stores/toast';
import { STUDIO_OPEN_PREFILL_EVENT } from '@/utils/studioPrefill';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
import { useUpdaterStore } from '@/stores/updater';

type NavTab = 'messages' | 'contest' | 'studio' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings' | 'admin';
type MobileSubPage = null | 'plaza' | 'moments' | 'contest-hub' | 'contest' | 'studio' | 'me' | 'settings' | 'admin';

const router = useRouter();
const auth = useAuthStore();
const store = useConversationsStore();
const contactsStore = useContactsStore();
const desktopStore = useDesktopStore();
const momentsStore = useMomentsStore();
const notificationsStore = useNotificationsStore();
const plazaStore = usePlazaStore();
const theme = useThemeStore();
const toast = useToastStore();
const updaterStore = useUpdaterStore();
const lightboxStore = useLightboxStore();

const LAST_NAV_TAB_KEY = 'ink-blades-last-nav-tab';
const CONTEST_SECTION_KEY = 'ink-blades-contest-section';
const ME_SECTION_KEY = 'ink-blades-me-section';
const SETTINGS_SECTION_KEY = 'ink-blades-settings-section';
const RESTORABLE_NAV_TABS = ['messages', 'contest', 'plaza', 'moments', 'contacts', 'me', 'settings'] as const;
const CONTEST_SECTIONS = ['overview', 'workstation', 'guide', 'teams', 'results', 'custom', 'other'] as const;
const ME_SECTIONS = ['profile', 'submissions', 'portfolio', 'my-posts'] as const;
const SETTINGS_SECTIONS = ['general', 'notifications', 'storage', 'shortcuts', 'login', 'about'] as const;

const activeTab = ref<NavTab>(readSyncPref(LAST_NAV_TAB_KEY, RESTORABLE_NAV_TABS, 'messages'));
const contestSection = ref<ContestSection>(
  readSyncPref(CONTEST_SECTION_KEY, CONTEST_SECTIONS, 'overview'),
);
const meSection = ref<MeSection>(readSyncPref(ME_SECTION_KEY, ME_SECTIONS, 'profile'));
const settingsSection = ref<SettingsSection>(
  readSyncPref(SETTINGS_SECTION_KEY, SETTINGS_SECTIONS, 'general'),
);

watch(activeTab, (next) => {
  if (next !== 'admin' && next !== 'studio') {
    savePref(LAST_NAV_TAB_KEY, next);
  }
});

watch(contestSection, (next) => {
  savePref(CONTEST_SECTION_KEY, next);
});

watch(meSection, (next) => {
  savePref(ME_SECTION_KEY, next);
});

watch(settingsSection, (next) => {
  savePref(SETTINGS_SECTION_KEY, next);
});

void hydratePref(LAST_NAV_TAB_KEY, RESTORABLE_NAV_TABS, (saved) => {
  if (!isMobileViewport.value && activeTab.value !== 'admin' && activeTab.value !== 'studio') {
    activeTab.value = saved;
  }
});
void hydratePref(CONTEST_SECTION_KEY, CONTEST_SECTIONS, (saved) => {
  contestSection.value = saved;
});
void hydratePref(ME_SECTION_KEY, ME_SECTIONS, (saved) => {
  meSection.value = saved;
});
void hydratePref(SETTINGS_SECTION_KEY, SETTINGS_SECTIONS, (saved) => {
  settingsSection.value = saved;
});
const contestSeasonId = ref<number | null>(null);
const seasonsVersion = ref(0);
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

const Studio = defineAsyncComponent({
  loader: () => import('@/workshop/Studio.vue'),
  loadingComponent: {
    render: () => h(ShimmerSkeleton, { variant: 'studio', label: '正在加载设计工坊' }),
  },
  delay: 80,
});
const mobileProfileDrawerRef = ref<InstanceType<typeof MobileProfileDrawer> | null>(null);
const mobileStudioRef = ref<{ closeInnerDialog?: () => boolean } | null>(null);
const desktopStudioRef = ref<{ closeInnerDialog?: () => boolean } | null>(null);
const mobileProfileDrawerOpen = ref(false);
const isMobileViewport = ref(
  typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
);
const mobileRootTab = ref<MobileRootTab>(
  activeTab.value === 'contacts'
    ? 'contacts'
    : activeTab.value === 'plaza' || activeTab.value === 'moments'
      ? 'dynamics'
      : activeTab.value === 'contest'
        ? 'discover'
        : 'messages',
);
const mobileSubPage = ref<MobileSubPage>(
  isMobileViewport.value && (activeTab.value === 'settings' || activeTab.value === 'me') ? activeTab.value : null,
);
let desktopEntry: NavTab = activeTab.value;
const historyStack = reactive<ReturnType<typeof capturePage>[]>([]);
const rootScroll = new Map<MobileRootTab, number>();
let restoreTick = 0;
let navigationId = 0;

function pageScroller() {
  const list = mobileRootTab.value === 'messages' && !mobileSubPage.value && !mobileDetailOpen.value;
  return document.querySelector<HTMLElement>(list
    ? '.ib-workspace-sidebar .mobile-dock-scroll'
    : '.ib-workspace-main .mobile-dock-scroll, .ib-workspace-main [data-reka-scroll-area-viewport]');
}

function restoreScroll(top: number) {
  const id = ++restoreTick;
  void nextTick(() => {
    const el = pageScroller();
    if (!el) return;
    if (!top) { el.scrollTop = 0; return; }
    // 异步加载列表时等待内容撑开，用户主动滚动后立即停止。
    let attempts = 0;
    let previous = el.scrollTop;
    function retry() {
      if (!el?.isConnected || id !== restoreTick || el.scrollTop !== previous) return;
      el.scrollTop = top;
      previous = el.scrollTop;
      if (previous < top - 1 && ++attempts < 30) window.setTimeout(retry, 50);
    }
    retry();
  });
}

function capturePage() {
  const root = mobileRootTab.value;
  const page = mobileSubPage.value;
  const chat = root === 'messages' && !page && mobileDetailOpen.value;
  const profile = root === 'contacts' && !page && Boolean(contactsStore.selectedProfile);
  return {
    root, page, chat, tab: activeTab.value, key: store.activeKey,
    title: page ? mobileSubTitle.value : chat ? '聊天' : profile ? '好友主页' : mobileRootTitle.value,
    top: pageScroller()?.scrollTop ?? 0,
    me: meSection.value, settings: settingsSection.value, contest: contestSection.value,
    admin: adminSection.value, channel: plazaStore.channel, topic: plazaStore.activeTopic,
    query: plazaStore.searchQuery, featured: plazaStore.featuredSectionId,
    column: plazaStore.activeColumnDetail, articles: plazaStore.activeColumnArticles, filter: momentsStore.filterMode,
    friend: momentsStore.selectedFriendUid, search: momentsStore.searchQuery,
  };
}

function rememberPage() {
  ++navigationId;
  ++restoreTick;
  if (!isMobileViewport.value) return;
  historyStack.push(capturePage());
  if (historyStack.length > 32) historyStack.shift();
}

function enterPage(page: NonNullable<MobileSubPage>) {
  if (!isMobileViewport.value) return;
  if (mobileSubPage.value !== page) rememberPage();
  else ++navigationId;
  mobileSubPage.value = page;
  mobileDetailOpen.value = false;
}

let mobileMediaQuery: MediaQueryList | null = null;
function handleMobileMediaChange(event: MediaQueryListEvent): void {
  if (!event.matches) {
    if (!mobileSubPage.value && !mobileDetailOpen.value) {
      rootScroll.set(mobileRootTab.value, pageScroller()?.scrollTop ?? 0);
    }
    mobileProfileDrawerOpen.value = false;
    if (mobileSubPage.value === 'studio') {
      popMobileSubPage(true);
      activeTab.value = 'studio';
    }
    desktopEntry = activeTab.value;
  } else if (activeTab.value !== desktopEntry) {
    // 桌面切换了栏目时，不再沿用旧的手机页面栈。
    historyStack.length = 0;
    const tab = activeTab.value;
    mobileRootTab.value = tab === 'contacts' ? 'contacts' : tab === 'contest' || tab === 'studio' ? 'discover'
      : tab === 'moments' || tab === 'plaza' ? 'dynamics' : 'messages';
    mobileSubPage.value = tab === 'contacts' || tab === 'messages' ? null : tab;
    mobileDetailOpen.value = tab === 'messages' && Boolean(store.activeConversation);
  }
  isMobileViewport.value = event.matches;
  if (event.matches && !mobileSubPage.value && !mobileDetailOpen.value) {
    restoreScroll(rootScroll.get(mobileRootTab.value) ?? 0);
  }
}

const currentUserRoleLabel = computed(() => {
  if (auth.user?.role === 'admin') return '版主';
  if (auth.user?.isModerator) return '管理员';
  if (auth.user?.role === 'judge') return '评委';
  return '';
});

const mobileRootTitle = computed(() => {
  if (mobileRootTab.value === 'contacts') return '联系人';
  if (mobileRootTab.value === 'dynamics') return '动态';
  if (mobileRootTab.value === 'discover') return '发现';
  return '消息';
});

const mobileSubTitle = computed(() => {
  if (mobileSubPage.value === 'studio') return '设计工坊';
  if (mobileSubPage.value === 'contest-hub') return '赛事';
  if (mobileSubPage.value === 'contest') {
    const map: Record<ContestSection, string> = {
      overview: '赛事概览',
      workstation: '赛事工作台',
      guide: '玩法指南',
      teams: '报名与队伍',
      results: '赛事成绩',
      custom: '自定义设计赛',
      other: '历届荣誉殿堂',
    };
    return map[contestSection.value] || '赛事中心';
  }
  if (mobileSubPage.value === 'moments') return '朋友圈';
  if (mobileSubPage.value === 'plaza') {
    if (plazaStore.activeColumnDetail) return plazaStore.activeColumnDetail.title;
    if (plazaStore.activeTopic) return `#${plazaStore.activeTopic}#`;
    const map: Record<PlazaChannel, string> = {
      blog: '公开广场',
      featured: '精华专区',
      following: '关注动态',
      bookmarks: '我的收藏',
      columns: '作者专栏',
      library: '设计库',
      drafts: '草稿箱',
      interact: '每日一题',
    };
    return map[plazaStore.channel] || '公开广场';
  }
  if (mobileSubPage.value === 'me') return '个人主页';
  if (mobileSubPage.value === 'settings') return '系统设置';
  if (mobileSubPage.value === 'admin') return '站内管理后台';
  return '';
});

const effectiveMobileBackLabel = computed(() => {
  if (mobileSubPage.value === 'plaza' && plazaStore.activeColumnDetail) return '专栏';
  if (mobileSubPage.value === 'plaza' && plazaStore.activeTopic) return '广场';
  return historyStack.at(-1)?.title ?? mobileRootTitle.value;
});

const showMobileBottomNav = computed(() => {
  if (mobileSubPage.value !== null) return false;
  if (mobileRootTab.value === 'messages' && mobileDetailOpen.value) return false;
  if (mobileRootTab.value === 'contacts' && Boolean(contactsStore.selectedProfile)) return false;
  return true;
});

function selectMobileRootTab(tab: MobileRootTab): void {
  if (!mobileSubPage.value && !mobileDetailOpen.value) rootScroll.set(mobileRootTab.value, pageScroller()?.scrollTop ?? 0);
  historyStack.length = 0;
  ++navigationId;
  mobileRootTab.value = tab;
  mobileSubPage.value = null;
  mobileDetailOpen.value = false;
  if (tab === 'messages') {
    activeTab.value = 'messages';
  } else if (tab === 'contacts') {
    activeTab.value = 'contacts';
    void contactsStore.loadContacts();
  } else {
    activeTab.value = tab === 'dynamics' ? 'plaza' : 'contest';
  }
  restoreScroll(rootScroll.get(tab) ?? 0);
}

async function openMobilePlaza(channel: PlazaChannel, openCompose = false): Promise<void> {
  enterPage('plaza');
  activeTab.value = 'plaza';
  mobileDetailOpen.value = false;
  await plazaStore.selectChannel(channel);
  if (notificationsStore.spaceUnread > 0) {
    void notificationsStore.loadNotifications('space');
  }
  if (openCompose) {
    await nextTick();
    plazaMainRef.value?.openComposer();
  }
}

function openMobileMoments(): void {
  enterPage('moments');
  activeTab.value = 'moments';
  mobileDetailOpen.value = false;
  void momentsStore.loadSummary().then(() => {
    const latest = Math.max(0, ...momentsStore.friendSummaries.map((f) => f.latestPosted ?? 0));
    notificationsStore.syncLatestMoment(latest);
    void notificationsStore.markMomentsSeen(latest);
  });
}

function openMobileContestHub(): void {
  enterPage('contest-hub');
  mobileDetailOpen.value = false;
}

function openMobileContestSection(sec: ContestSection): void {
  contestSection.value = sec;
  enterPage('contest');
  activeTab.value = 'contest';
  mobileDetailOpen.value = false;
}

function openFriendList() {
  contactsStore.closeProfile();
  contactsStore.activeSection = 'friends';
  selectMobileRootTab('contacts');
}

function openMobileMe(sec: MeSection = 'profile'): void {
  meSection.value = sec;
  enterPage('me');
  activeTab.value = 'me';
  mobileDetailOpen.value = false;
}

function openMobileSettings(sec: SettingsSection = 'general'): void {
  settingsSection.value = sec;
  enterPage('settings');
  activeTab.value = 'settings';
  mobileDetailOpen.value = false;
}

function openMobileAdmin(): void {
  enterPage('admin');
  activeTab.value = 'admin';
  mobileDetailOpen.value = false;
}

function popMobileSubPage(force = false): void {
  if (!force && mobileSubPage.value === 'studio' && mobileStudioRef.value?.closeInnerDialog?.()) return;
  if (mobileSubPage.value === 'plaza') {
    if (plazaStore.loadingColumnDetail) plazaStore.closeColumnDetail();
    if (plazaStore.activeColumnDetail) {
      plazaStore.closeColumnDetail();
      return;
    }
    if (plazaStore.activeTopic) {
      void plazaStore.selectTopic(null);
      return;
    }
  }
  ++navigationId;
  const prior = historyStack.pop();
  if (!prior) {
    selectMobileRootTab(mobileRootTab.value);
    return;
  }
  mobileRootTab.value = prior.root;
  mobileSubPage.value = prior.page;
  activeTab.value = prior.tab;
  mobileDetailOpen.value = prior.chat;
  if (prior.chat && prior.key && store.activeKey !== prior.key) void store.selectConversation(prior.key);
  if (prior.page === 'me') meSection.value = prior.me;
  if (prior.page === 'settings') settingsSection.value = prior.settings;
  if (prior.page === 'contest') contestSection.value = prior.contest;
  if (prior.page === 'admin') adminSection.value = prior.admin;
  if (prior.page === 'plaza') {
    plazaStore.channel = prior.channel;
    plazaStore.searchQuery = prior.query;
    plazaStore.activeTopic = prior.topic;
    plazaStore.featuredSectionId = prior.featured;
    plazaStore.activeColumnDetail = prior.column;
    plazaStore.activeColumnArticles = prior.articles;
  }
  if (prior.page === 'moments') {
    momentsStore.searchQuery = prior.search;
    momentsStore.filterMode = prior.filter;
    momentsStore.selectedFriendUid = prior.friend;
  }
  restoreScroll(prior.top);
}

// 移动端边缘滑动呼出 QQ 主人主页抽屉（支持左缘右滑与右缘左滑两种顺手手势）
let edgeSwipeStart: { x: number; y: number; edge: 'left' | 'right' } | null = null;
function handleMobileTouchStart(event: TouchEvent): void {
  const isNarrow = isMobileViewport.value || window.innerWidth < 768;
  if (!isNarrow || mobileSubPage.value !== null || mobileDetailOpen.value || mobileProfileDrawerOpen.value) {
    edgeSwipeStart = null;
    return;
  }
  const touch = event.touches[0];
  if (!touch) return;
  const width = window.innerWidth;
  if (touch.clientX <= 56) {
    edgeSwipeStart = { x: touch.clientX, y: touch.clientY, edge: 'left' };
  } else if (touch.clientX >= width - 56) {
    edgeSwipeStart = { x: touch.clientX, y: touch.clientY, edge: 'right' };
  } else {
    edgeSwipeStart = null;
  }
}

function handleMobileTouchMove(event: TouchEvent): void {
  if (!edgeSwipeStart) return;
  const touch = event.touches[0];
  if (!touch) return;
  const dx = touch.clientX - edgeSwipeStart.x;
  const dy = touch.clientY - edgeSwipeStart.y;
  if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) {
    edgeSwipeStart = null;
    return;
  }
  const triggered =
    (edgeSwipeStart.edge === 'left' && dx > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) ||
    (edgeSwipeStart.edge === 'right' && dx < -42 && Math.abs(dx) > Math.abs(dy) * 1.25);
  if (triggered) {
    edgeSwipeStart = null;
    mobileProfileDrawerOpen.value = true;
  }
}

function handleMobileTouchEnd(): void {
  edgeSwipeStart = null;
}

function openStudio(): void {
  if (!auth.user) return;
  if (isMobileViewport.value || window.innerWidth < 768) {
    enterPage('studio');
    mobileDetailOpen.value = false;
    return;
  }
  switchTab('studio');
}

const desktopNavItems = computed<DesktopNavItem[]>(() => [
  { key: 'messages', label: '消息', shortcut: 'Alt+1', count: store.totalMessageUnread },
  { key: 'contest', label: '赛事', shortcut: 'Alt+2' },
  { key: 'studio', label: '设计工坊', shortcut: 'Alt+3' },
  { key: 'plaza', label: '广场', shortcut: 'Alt+4', dot: notificationsStore.spaceUnread > 0, dotTestId: 'nav-dot-plaza' },
  { key: 'moments', label: '朋友圈', shortcut: 'Alt+5', dot: notificationsStore.hasUnreadMoments, dotTestId: 'nav-dot-moments' },
  {
    key: 'contacts',
    label: '通讯录',
    shortcut: 'Alt+6',
    count: contactsStore.pendingCount,
    badgeTestId: 'nav-badge-contacts',
    dot: notificationsStore.friendUnread > 0,
    dotTestId: 'nav-dot-contacts',
  },
  { key: 'me', label: '我的', shortcut: 'Alt+7' },
]);

// 桌面端统一导航历史栈与面包屑（支持 Alt+← / Alt+→ 与顶栏后退/前进，统一跨页操作逻辑）
interface DesktopNavSnapshot {
  sig: string;
  tab: NavTab;
  conversationKey: string | null;
  contestSection: ContestSection;
  plazaChannel: PlazaChannel;
  plazaTopic: string | null;
  plazaColumnId: number | null;
  contactsSection: ContactsSection;
  contactsProfileUid: number | null;
  momentsFilter: 'all' | 'mine' | 'friend';
  momentsFriendUid: number | null;
  meSection: MeSection;
  settingsSection: SettingsSection;
  adminSection: AdminSection;
}

const desktopHistory = ref<DesktopNavSnapshot[]>([]);
const desktopHistoryIndex = ref(-1);
let replayingDesktopHistory = false;

function buildDesktopSnapshot(): DesktopNavSnapshot {
  const tab = activeTab.value;
  let sig: string = tab;
  if (tab === 'messages') sig = `messages:${store.activeKey ?? ''}`;
  else if (tab === 'contest') sig = `contest:${contestSection.value}`;
  else if (tab === 'plaza') sig = `plaza:${plazaStore.channel}:${plazaStore.activeTopic ?? ''}:${plazaStore.activeColumnDetail?.id ?? ''}`;
  else if (tab === 'moments') sig = `moments:${momentsStore.filterMode}:${momentsStore.selectedFriendUid ?? ''}`;
  else if (tab === 'contacts') sig = `contacts:${contactsStore.activeSection}:${contactsStore.selectedProfile?.uid ?? ''}`;
  else if (tab === 'me') sig = `me:${meSection.value}`;
  else if (tab === 'settings') sig = `settings:${settingsSection.value}`;
  else if (tab === 'admin') sig = `admin:${adminSection.value}`;
  return {
    sig,
    tab,
    conversationKey: store.activeKey,
    contestSection: contestSection.value,
    plazaChannel: plazaStore.channel,
    plazaTopic: plazaStore.activeTopic,
    plazaColumnId: plazaStore.activeColumnDetail?.id ?? null,
    contactsSection: contactsStore.activeSection,
    contactsProfileUid: contactsStore.selectedProfile?.uid ?? null,
    momentsFilter: momentsStore.filterMode,
    momentsFriendUid: momentsStore.selectedFriendUid,
    meSection: meSection.value,
    settingsSection: settingsSection.value,
    adminSection: adminSection.value,
  };
}

function recordDesktopSnapshot(): void {
  if (isMobileViewport.value || replayingDesktopHistory) return;
  const snap = buildDesktopSnapshot();
  const current = desktopHistory.value[desktopHistoryIndex.value];
  if (current?.sig === snap.sig) return;
  // 冷启动自动选中默认会话时原地更新初始记录，避免一进来就点亮后退按钮
  if (current?.sig === 'messages:' && snap.sig.startsWith('messages:')) {
    desktopHistory.value[desktopHistoryIndex.value] = snap;
    return;
  }
  const nextList = desktopHistory.value.slice(0, desktopHistoryIndex.value + 1);
  nextList.push(snap);
  if (nextList.length > 40) nextList.shift();
  desktopHistory.value = nextList;
  desktopHistoryIndex.value = nextList.length - 1;
}

watch(
  () => [
    activeTab.value,
    store.activeKey,
    contestSection.value,
    plazaStore.channel,
    plazaStore.activeTopic,
    plazaStore.activeColumnDetail?.id ?? null,
    contactsStore.activeSection,
    contactsStore.selectedProfile?.uid ?? null,
    momentsStore.filterMode,
    momentsStore.selectedFriendUid,
    meSection.value,
    settingsSection.value,
    adminSection.value,
  ],
  () => {
    recordDesktopSnapshot();
  },
  { immediate: true },
);

const canDesktopBack = computed(() => desktopHistoryIndex.value > 0);
const canDesktopForward = computed(
  () => desktopHistoryIndex.value >= 0 && desktopHistoryIndex.value < desktopHistory.value.length - 1,
);

async function navigateDesktopHistory(delta: -1 | 1): Promise<void> {
  const nextIdx = desktopHistoryIndex.value + delta;
  const target = desktopHistory.value[nextIdx];
  if (!target) return;
  replayingDesktopHistory = true;
  desktopHistoryIndex.value = nextIdx;
  try {
    activeTab.value = target.tab;
    if (target.tab === 'messages' && target.conversationKey && store.activeKey !== target.conversationKey) {
      await store.selectConversation(target.conversationKey);
    } else if (target.tab === 'contest') {
      contestSection.value = target.contestSection;
    } else if (target.tab === 'plaza') {
      if (target.plazaTopic) {
        plazaStore.channel = 'blog';
        plazaStore.closeColumnDetail();
        if (plazaStore.activeTopic !== target.plazaTopic) {
          plazaStore.activeTopic = target.plazaTopic;
          await plazaStore.loadFeed();
        }
      } else if (target.plazaColumnId) {
        plazaStore.channel = 'columns';
        plazaStore.activeTopic = null;
        if (plazaStore.activeColumnDetail?.id !== target.plazaColumnId) {
          await plazaStore.loadColumnDetail(target.plazaColumnId);
        }
      } else {
        if (plazaStore.channel !== target.plazaChannel || plazaStore.activeTopic || plazaStore.activeColumnDetail) {
          await plazaStore.selectChannel(target.plazaChannel);
        }
      }
    } else if (target.tab === 'moments') {
      if (momentsStore.filterMode !== target.momentsFilter || momentsStore.selectedFriendUid !== target.momentsFriendUid) {
        await momentsStore.selectFilter(target.momentsFilter, target.momentsFriendUid ?? undefined);
      }
    } else if (target.tab === 'contacts') {
      contactsStore.activeSection = target.contactsSection;
      if (target.contactsProfileUid) {
        if (contactsStore.selectedProfile?.uid !== target.contactsProfileUid) {
          await contactsStore.loadProfile(target.contactsProfileUid);
        }
      } else {
        contactsStore.closeProfile();
      }
    } else if (target.tab === 'me') {
      meSection.value = target.meSection;
    } else if (target.tab === 'settings') {
      settingsSection.value = target.settingsSection;
    } else if (target.tab === 'admin') {
      adminSection.value = target.adminSection;
    }
  } finally {
    await nextTick();
    replayingDesktopHistory = false;
  }
}

const desktopBreadcrumb = computed<{ root: string; sub: string; canResetRoot: boolean }>(() => {
  const tab = activeTab.value;
  if (tab === 'messages') {
    return {
      root: '消息',
      sub: store.activeConversation?.title ?? '',
      canResetRoot: false,
    };
  }
  if (tab === 'contest') {
    const map: Record<ContestSection, string> = {
      overview: '赛事概览',
      workstation: '赛事工作台',
      guide: '玩法指南',
      teams: '报名与队伍',
      results: '赛事成绩',
      custom: '自定义设计赛',
      other: '多届赛事与档案',
    };
    return { root: '赛事中心', sub: map[contestSection.value] || '赛事概览', canResetRoot: contestSection.value !== 'overview' };
  }
  if (tab === 'studio') {
    return { root: '设计工坊', sub: '卡牌编辑器', canResetRoot: false };
  }
  if (tab === 'plaza') {
    if (plazaStore.activeColumnDetail) {
      return { root: '广场', sub: `专栏 · ${plazaStore.activeColumnDetail.title}`, canResetRoot: true };
    }
    if (plazaStore.activeTopic) {
      return { root: '广场', sub: `#${plazaStore.activeTopic}#`, canResetRoot: true };
    }
    const map: Record<PlazaChannel, string> = {
      blog: '全站广场',
      featured: '精华',
      following: '关注动态',
      bookmarks: '我的收藏',
      columns: '作者专栏',
      library: '设计库',
      drafts: '草稿箱',
      interact: '每日一题与互动',
    };
    return { root: '广场', sub: map[plazaStore.channel] || '全站广场', canResetRoot: plazaStore.channel !== 'blog' };
  }
  if (tab === 'moments') {
    const sub =
      momentsStore.filterMode === 'mine'
        ? '仅看我自己'
        : momentsStore.filterMode === 'friend'
          ? momentsStore.friendSummaries.find((f) => f.uid === momentsStore.selectedFriendUid)?.nickname ?? '好友动态'
          : '全部好友动态';
    return { root: '朋友圈', sub, canResetRoot: momentsStore.filterMode !== 'all' };
  }
  if (tab === 'contacts') {
    if (contactsStore.selectedProfile) {
      return { root: '通讯录', sub: contactsStore.selectedProfile.nickname, canResetRoot: true };
    }
    const map: Record<ContactsSection, string> = {
      friends: '我的好友',
      requests: '新朋友与邀请',
      groups: '已加入群聊',
      discover: '找人 / 添加好友',
    };
    return { root: '通讯录', sub: map[contactsStore.activeSection], canResetRoot: contactsStore.activeSection !== 'friends' };
  }
  if (tab === 'me') {
    const map: Record<MeSection, string> = {
      profile: '个人主页',
      submissions: '我的投稿',
      portfolio: '作品集与勋章',
      'my-posts': '我的动态与收藏',
    };
    return { root: '个人中心', sub: map[meSection.value], canResetRoot: meSection.value !== 'profile' };
  }
  if (tab === 'settings') {
    const map: Record<SettingsSection, string> = {
      general: '通用与外观',
      notifications: '消息通知',
      storage: '存储管理',
      shortcuts: '快捷键',
      login: '登录与启动',
      about: '关于',
    };
    return { root: '系统设置', sub: map[settingsSection.value], canResetRoot: settingsSection.value !== 'general' };
  }
  const adminMap: Record<AdminSection, string> = {
    reports: '举报工单',
    posts: '帖子管控',
    users: '用户与管理员',
    announcements: '全站公告',
    seasons: '多届赛事管理',
    bot: 'AI 机器人',
  };
  return { root: '管理后台', sub: adminMap[adminSection.value], canResetRoot: adminSection.value !== 'reports' };
});

function handleDesktopBreadcrumbRootClick(): void {
  const tab = activeTab.value;
  if (tab === 'contest') contestSection.value = 'overview';
  else if (tab === 'plaza') void plazaStore.selectChannel('blog');
  else if (tab === 'moments') void momentsStore.selectFilter('all');
  else if (tab === 'contacts') {
    contactsStore.closeProfile();
    contactsStore.activeSection = 'friends';
  } else if (tab === 'me') meSection.value = 'profile';
  else if (tab === 'settings') settingsSection.value = 'general';
  else if (tab === 'admin') adminSection.value = 'reports';
}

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
  if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (event.key !== 'Escape' && document.querySelector('[role="dialog"]')) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    globalSearchOpen.value = !globalSearchOpen.value;
    return;
  }
  if (event.key === 'Escape') {
    if (lightboxStore.isOpen) return;
    if (activeTab.value === 'studio' && desktopStudioRef.value?.closeInnerDialog?.()) return;
    if (downloadModalOpen.value) { downloadModalOpen.value = false; return; }
    if (profileModal.uid) { profileModal.close(); return; }
    if (globalSearchOpen.value) { globalSearchOpen.value = false; return; }
    if (notificationDrawerOpen.value) { notificationDrawerOpen.value = false; return; }
    if (groupDrawerOpen.value) { groupDrawerOpen.value = false; return; }
    if (createGroupOpen.value) { createGroupOpen.value = false; return; }
    if (chatSearchOpen.value) { chatSearchOpen.value = false; return; }
    // 统一桌面端二级详情页 / 筛选态的 Esc 返回上级行为
    if (activeTab.value === 'contacts' && contactsStore.selectedProfile) {
      contactsStore.closeProfile();
      return;
    }
    if (activeTab.value === 'plaza' && plazaStore.activeColumnDetail) {
      plazaStore.closeColumnDetail();
      return;
    }
    if (activeTab.value === 'plaza' && plazaStore.activeTopic) {
      void plazaStore.selectTopic(null);
      return;
    }
    if (activeTab.value === 'moments' && momentsStore.filterMode === 'friend') {
      void momentsStore.selectFilter('all');
      return;
    }
    return;
  }
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
  const key = event.key;
  if (key === '1') { event.preventDefault(); switchTab('messages'); }
  else if (key === '2') { event.preventDefault(); switchTab('contest'); }
  else if (key === '3') { event.preventDefault(); openStudio(); }
  else if (key === '4') { event.preventDefault(); switchTab('plaza'); }
  else if (key === '5') { event.preventDefault(); switchTab('moments'); }
  else if (key === '6') { event.preventDefault(); switchTab('contacts'); }
  else if (key === '7') { event.preventDefault(); switchTab('me'); }
  else if (key === ',' || key === '，') { event.preventDefault(); openSettings(); }
  else if (key === 'ArrowLeft') { event.preventDefault(); void navigateDesktopHistory(-1); }
  else if (key === 'ArrowRight') { event.preventDefault(); void navigateDesktopHistory(1); }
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
  if (isMobileViewport.value) {
    if (!mobileDetailOpen.value || store.activeKey !== key) rememberPage();
    mobileRootTab.value = 'messages';
    mobileSubPage.value = null;
  }
  activeTab.value = 'messages';
  mobileDetailOpen.value = true;
  const id = ++navigationId;
  if (!store.conversations.some(c => c.key === key)) await store.loadConversations({ silent: true });
  if (id !== navigationId) return;
  if (!store.conversations.some(c => c.key === key)) {
    if (isMobileViewport.value) popMobileSubPage();
    store.messageError = '会话不可用，请刷新后重试。';
    return;
  }
  await store.selectConversation(key);
}

function switchTab(tab: NavTab): void {
  if (isMobileViewport.value) {
    if (tab === 'messages' || tab === 'contacts') {
      selectMobileRootTab(tab);
      return;
    }
    enterPage(tab);
  } else ++navigationId;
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

const SIDEBAR_WIDTH_KEY = 'ink-blades-sidebar-width-unified';
const DEFAULT_SIDEBAR_WIDTH = 276;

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

const activeSidebarWidth = ref<number>(
  readStoredSidebarWidth(SIDEBAR_WIDTH_KEY, DEFAULT_SIDEBAR_WIDTH, 220, 400),
);
const sidebarResizing = ref(false);

const showDesktopSidebar = computed(
  () => !isMobileViewport.value && activeTab.value !== 'studio',
);

const activeSidebarBounds = {
  min: 220,
  max: 400,
  def: DEFAULT_SIDEBAR_WIDTH,
  key: SIDEBAR_WIDTH_KEY,
};

function persistSidebarWidth(value: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(activeSidebarBounds.key, String(value));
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
  await openConversation('dm:' + uid);
}

async function openGroupConversation(groupId: number): Promise<void> {
  await openConversation('group:' + groupId);
}

async function openFriendMoments(uid: number): Promise<void> {
  enterPage('moments');
  activeTab.value = 'moments';
  if (momentsMainRef.value) await momentsStore.selectFilter('friend', uid);
  else {
    momentsStore.filterMode = 'friend';
    momentsStore.selectedFriendUid = uid;
  }
  await notificationsStore.markMomentsSeen();
}

async function openPlazaScope(scope: 'blog' | 'bookmarks'): Promise<void> {
  enterPage('plaza');
  activeTab.value = 'plaza';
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
    } else switchTab('messages');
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
  plazaStore.channel = 'blog';
  plazaStore.activeTopic = null;
  const id = navigationId;
  await nextTick();
  if (id === navigationId) await plazaStore.showSearchPost(postId);
}

async function handleGlobalSearchColumn(columnId: number): Promise<void> {
  switchTab('plaza');
  plazaStore.closeColumnDetail();
  plazaStore.activeTopic = null;
  plazaStore.channel = 'columns';
  await plazaStore.loadColumnDetail(columnId);
}

async function handleGlobalSearchChat(payload: {
  scope: 'public' | 'group' | 'dm';
  targetId: number;
  msgId: number;
}): Promise<void> {
  const key = payload.scope === 'public' ? 'public:0' : `${payload.scope}:${payload.targetId}`;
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
    await openConversation(routeTarget.slice(5));
  } else if (routeTarget === 'workstation') {
    switchTab('contest');
    contestSection.value = 'workstation';
  } else if (['contest', 'plaza', 'moments', 'contacts'].includes(routeTarget)) {
    switchTab(routeTarget as NavTab);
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

let chatHydratedForToast = false;
let prevUnreadSnapshot = new Map<string, number>();

function handleStudioPrefillEvent(event: Event): void {
  openStudio();
  const detail = (event as CustomEvent<{ sourceLabel?: string }>).detail;
  toast.push({
    title: '已载入设计工坊',
    body: detail?.sourceLabel ? `来源：${detail.sourceLabel}` : '武将文案已自动填充至编辑器',
    tone: 'accent',
    durationMs: 3200,
  });
}

watch(
  () => store.totalMessageUnread,
  (unreadCount, prevUnreadCount) => {
    void desktopStore.syncTaskbarBadge(unreadCount);
    if (!chatHydratedForToast) return;
    const nextSnapshot = new Map<string, number>();
    let targetConv: ConversationItem | null = null;
    for (const conv of store.conversations) {
      nextSnapshot.set(conv.key, conv.unread);
      const oldUnread = prevUnreadSnapshot.get(conv.key) ?? 0;
      const viewingThisConv =
        activeTab.value === 'messages' &&
        store.activeKey === conv.key &&
        (!isMobileViewport.value || (mobileSubPage.value === null && mobileDetailOpen.value));
      if (!conv.muted && conv.unread > oldUnread && !viewingThisConv) {
        if (!targetConv || conv.lastPosted > targetConv.lastPosted) {
          targetConv = conv;
        }
      }
    }
    prevUnreadSnapshot = nextSnapshot;
    if (unreadCount > (prevUnreadCount ?? 0) && targetConv) {
      const jumpKey = targetConv.key;
      toast.push({
        title: `新消息 · ${targetConv.title}`,
        body: targetConv.subtitle || '收到一条新消息',
        tone: 'info',
        actionLabel: '去查看',
        onAction: () => {
          void openConversation(jumpKey);
        },
        durationMs: 4600,
      });
    }
  },
  { immediate: true }
);

let unregisterAndroidBack: (() => void) | null = null;

let contactsListTop = 0;
watch(() => contactsStore.selectedProfile?.uid, (uid, previous) => {
  if (!isMobileViewport.value || mobileSubPage.value || mobileRootTab.value !== 'contacts') return;
  if (uid && !previous) contactsListTop = pageScroller()?.scrollTop ?? 0;
  restoreScroll(uid ? 0 : contactsListTop);
}, { flush: 'pre' });

function handleBack(): boolean {
  if (lightboxStore.isOpen) {
    lightboxStore.close();
    return true;
  }
  if (mobileProfileDrawerOpen.value) {
    mobileProfileDrawerRef.value?.closeDrawer();
    return true;
  }
  if (dismissDialog()) return true;
  if (activeTab.value === 'studio' && desktopStudioRef.value?.closeInnerDialog?.()) return true;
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
  if (isMobileViewport.value && (mobileSubPage.value !== null || mobileDetailOpen.value)) {
    popMobileSubPage();
    return true;
  }
  if (activeTab.value === 'contacts' && contactsStore.selectedProfile) {
    contactsStore.closeProfile();
    return true;
  }
  if (activeTab.value === 'plaza' && plazaStore.activeColumnDetail) {
    plazaStore.closeColumnDetail();
    return true;
  }
  if (activeTab.value === 'plaza' && plazaStore.activeTopic) {
    void plazaStore.selectTopic(null);
    return true;
  }
  if (activeTab.value === 'moments' && momentsStore.filterMode === 'friend') {
    void momentsStore.selectFilter('all');
    return true;
  }
  if (isMobileViewport.value && mobileRootTab.value !== 'messages') {
    selectMobileRootTab('messages');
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
}

let workspaceMounted = false;

onMounted(async () => {
  workspaceMounted = true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    mobileMediaQuery = window.matchMedia('(max-width: 767px)');
    isMobileViewport.value = mobileMediaQuery.matches;
    mobileMediaQuery.addEventListener('change', handleMobileMediaChange);
  }
  unregisterAndroidBack = registerAndroidBackHandler(handleBack);

  window.addEventListener('keydown', handleGlobalShortcut);
  window.addEventListener(STUDIO_OPEN_PREFILL_EVENT, handleStudioPrefillEvent);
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
    prevUnreadSnapshot = new Map(store.conversations.map((c) => [c.key, c.unread]));
    chatHydratedForToast = true;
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
  mobileMediaQuery?.removeEventListener('change', handleMobileMediaChange);
  mobileMediaQuery = null;
  window.removeEventListener('keydown', handleGlobalShortcut);
  window.removeEventListener(STUDIO_OPEN_PREFILL_EVENT, handleStudioPrefillEvent);
  unregisterAndroidBack?.();
  unregisterAndroidBack = null;
  store.stopPolling();
});
</script>

<template>
  <div
    class="ib-workspace-shell flex h-full flex-col bg-canvas text-ink-1"
    @touchstart.passive="handleMobileTouchStart"
    @touchmove.passive="handleMobileTouchMove"
    @touchend.passive="handleMobileTouchEnd"
  >
    <!-- 顶部应用栏（桌面保留品牌栏；移动端 QQ 风格：左上角头像呼出侧滑主页 + 当前分栏标题 / 子页返回栏） -->
    <header class="ib-workspace-topbar shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
      <div
        :class="
          (mobileRootTab === 'messages' && !mobileSubPage && mobileDetailOpen) ||
          (mobileRootTab === 'contacts' && !mobileSubPage && contactsStore.selectedProfile)
            ? 'hidden md:flex'
            : 'flex'
        "
        class="h-13 sm:h-14 items-center justify-between gap-[var(--space-2)] px-[var(--space-2)] sm:px-[var(--space-3)]"
      >
        <!-- 移动端顶栏左侧 -->
        <div class="flex min-w-0 items-center gap-2.5 md:hidden">
          <template v-if="mobileSubPage !== null">
            <AppButton
              variant="ghost"
              size="sm"
              class="px-2 -ml-1"
              data-testid="mobile-subpage-back-btn"
              @click="handleBack"
            >
              <ArrowLeft class="size-4" aria-hidden="true" />
              <span>{{ effectiveMobileBackLabel }}</span>
            </AppButton>
            <strong class="truncate text-[length:var(--text-md)] font-bold text-ink-1">
              {{ mobileSubTitle }}
            </strong>
          </template>
          <template v-else>
            <button
              v-if="auth.user"
              type="button"
              class="relative inline-flex shrink-0 cursor-pointer items-center rounded-[var(--radius-full)] p-0.5 transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-accent"
              aria-label="打开个人主页侧边栏"
              :aria-expanded="mobileProfileDrawerOpen"
              data-testid="mobile-avatar-drawer-trigger"
              @click="mobileProfileDrawerOpen = true"
            >
              <AppAvatar
                size="sm"
                :src="userAvatarSrc"
                :has-image="auth.user.hasAvatar"
                :name="auth.user.nickname"
              />
              <span
                v-if="updaterStore.available !== 'none'"
                aria-hidden="true"
                class="absolute right-0 bottom-0 size-2.5 rounded-[var(--radius-full)] border-2 border-surface bg-accent"
              />
            </button>
            <strong class="truncate text-[length:var(--text-md)] font-bold text-ink-1">
              {{ mobileRootTitle }}
            </strong>
          </template>
        </div>

        <!-- 桌面端顶栏左侧：品牌标志 + 统一后退/前进历史导航 + 实时位置面包屑 -->
        <div class="hidden md:flex min-w-0 items-center gap-2">
          <div class="flex shrink-0 items-center gap-[var(--space-1)]">
            <AppBrandLogo size="sm" />
            <span class="font-bold text-[length:var(--text-md)] tracking-tight text-ink-1">
              Ink &amp; Blades
            </span>
          </div>

          <span aria-hidden="true" class="h-4 w-px shrink-0 bg-line" />

          <div class="flex shrink-0 items-center gap-0.5" role="group" aria-label="页面历史导航">
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 transition-colors hover:bg-subtle hover:text-ink-1 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              :disabled="!canDesktopBack"
              title="返回上一页 (Alt+←)"
              aria-label="返回上一页"
              data-testid="desktop-nav-back-btn"
              @click="navigateDesktopHistory(-1)"
            >
              <ChevronLeft class="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="inline-flex size-7 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 transition-colors hover:bg-subtle hover:text-ink-1 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              :disabled="!canDesktopForward"
              title="前进下一页 (Alt+→)"
              aria-label="前进下一页"
              data-testid="desktop-nav-forward-btn"
              @click="navigateDesktopHistory(1)"
            >
              <ChevronRight class="size-4" aria-hidden="true" />
            </button>
          </div>

          <nav
            aria-label="当前位置"
            class="flex min-w-0 items-center gap-1.5 text-[length:var(--text-xs)] text-ink-3"
            data-testid="desktop-breadcrumb"
          >
            <button
              v-if="desktopBreadcrumb.canResetRoot"
              type="button"
              class="shrink-0 cursor-pointer rounded-[var(--radius-sm)] px-1 py-0.5 font-medium text-ink-2 transition-colors hover:bg-subtle hover:text-ink-1"
              @click="handleDesktopBreadcrumbRootClick"
            >
              {{ desktopBreadcrumb.root }}
            </button>
            <span v-else class="shrink-0 font-medium text-ink-2">{{ desktopBreadcrumb.root }}</span>
            <template v-if="desktopBreadcrumb.sub">
              <span aria-hidden="true" class="text-ink-3/60">/</span>
              <span class="truncate font-semibold text-ink-1">{{ desktopBreadcrumb.sub }}</span>
            </template>
          </nav>
        </div>

        <div class="flex shrink-0 items-center gap-1 sm:gap-[var(--space-1)]">
          <!-- 移动端「动态」顶栏快捷发帖 -->
          <AppButton
            v-if="isMobileViewport && mobileSubPage === null && mobileRootTab === 'dynamics'"
            variant="ghost"
            size="sm"
            class="md:hidden size-9 rounded-[var(--radius-full)] px-0"
            aria-label="发布广场动态"
            title="发布广场动态"
            data-testid="mobile-dynamics-top-compose-btn"
            @click="openMobilePlaza('blog', true)"
          >
            <PenSquare class="size-4.5" aria-hidden="true" />
          </AppButton>

          <!-- 移动端「消息」顶栏快捷建群 -->
          <AppButton
            v-if="isMobileViewport && mobileSubPage === null && mobileRootTab === 'messages'"
            variant="ghost"
            size="sm"
            class="md:hidden size-9 rounded-[var(--radius-full)] px-0"
            aria-label="发起群聊"
            title="发起群聊"
            @click="createGroupOpen = true"
          >
            <Plus class="size-4.5" aria-hidden="true" />
          </AppButton>

          <AppButton
            variant="ghost"
            size="sm"
            class="size-9 rounded-[var(--radius-full)] px-0 md:h-8 md:w-auto md:rounded-[var(--radius-sm)] md:px-3"
            :class="
              isMobileViewport &&
              (mobileSubPage !== null || mobileRootTab === 'dynamics' || mobileRootTab === 'messages')
                ? 'hidden md:inline-flex'
                : ''
            "
            title="全站搜索 (Ctrl+K)"
            aria-label="全站搜索"
            data-testid="top-global-search-btn"
            @click="globalSearchOpen = true"
          >
            <Search class="size-4.5 md:size-4" aria-hidden="true" />
            <span class="hidden md:inline">搜索</span>
          </AppButton>

          <button
            type="button"
            class="relative inline-flex size-9 cursor-pointer items-center justify-center gap-1 rounded-[var(--radius-full)] text-[length:var(--text-xs)] font-medium text-ink-1 hover:bg-subtle active:bg-subtle md:h-8 md:w-auto md:rounded-[var(--radius-sm)] md:border md:border-line md:bg-canvas md:px-2.5"
            title="互动通知中心"
            aria-label="互动通知中心"
            data-testid="top-notifications-btn"
            @click="notificationDrawerOpen = true"
          >
            <Bell class="size-4.5 md:size-4" aria-hidden="true" />
            <span class="hidden md:inline">通知</span>
            <span
              v-if="notificationsStore.centerCounts.totalUnread > 0"
              class="absolute top-0.5 right-0.5 md:static min-w-[16px] rounded-[var(--radius-full)] bg-accent px-1 text-center text-[10px] leading-4 font-bold text-accent-ink"
              data-testid="top-notifications-badge"
            >
              {{ notificationsStore.centerCounts.totalUnread > 99 ? '99+' : notificationsStore.centerCounts.totalUnread }}
            </span>
          </button>

          <AppButton
            v-if="auth.user?.role === 'admin' || auth.user?.isModerator"
            :variant="activeTab === 'admin' ? 'primary' : 'secondary'"
            size="sm"
            class="hidden md:inline-flex"
            title="站内管理后台"
            aria-label="站内管理后台"
            data-testid="top-admin-btn"
            @click="switchTab('admin')"
          >
            <Shield class="size-4" aria-hidden="true" />
            <span>管理</span>
          </AppButton>

          <AppButton
            v-if="isWebBrowser"
            variant="secondary"
            size="sm"
            class="hidden md:inline-flex"
            title="下载客户端"
            aria-label="下载客户端"
            data-testid="web-download-client-btn"
            @click="downloadModalOpen = true"
          >
            <Download class="size-4" aria-hidden="true" />
            <span>下载客户端</span>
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
        :active-key="activeTab"
        :ui-version="updaterStore.currentUiVersion"
        @select="$event === 'studio' ? openStudio() : switchTab($event)"
      />

      <!-- 中间列表栏（移动端仅在「消息」根列表态显示；桌面端除全幅设计工坊外始终显示统一宽度侧边栏） -->
      <section
        id="workspace-sidebar-pane"
        class="ib-workspace-sidebar flex min-h-0 shrink-0 flex-col border-r border-line bg-surface"
        :class="[
          isMobileViewport
            ? mobileRootTab === 'messages' && mobileSubPage === null && !mobileDetailOpen
              ? 'flex w-full'
              : 'hidden'
            : showDesktopSidebar
              ? 'hidden md:flex'
              : 'hidden',
          sidebarResizing ? 'select-none' : '',
        ]"
        :style="{ '--workspace-sidebar-width': `${activeSidebarWidth}px` }"
      >
        <template v-if="activeTab === 'messages'">
          <div class="flex shrink-0 items-center gap-1.5 border-b border-hairline px-3 py-2 md:h-14 md:border-line md:px-2.5 md:py-0">
            <div class="relative flex-1">
              <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input
                v-model="searchQuery"
                type="search"
                placeholder="搜索会话、群聊、好友..."
                class="h-9 w-full rounded-[var(--radius-full)] md:rounded-[var(--radius-sm)] border border-hairline bg-well pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <AppButton
              variant="secondary"
              size="sm"
              class="hidden md:inline-flex size-9 shrink-0 px-0"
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
              class="size-9 shrink-0 rounded-[var(--radius-full)] md:rounded-[var(--radius-sm)] px-0"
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
          <ShimmerSkeleton
            v-else-if="store.loadingList && !store.conversations.length"
            variant="conversations"
            :count="7"
            label="正在加载会话列表"
          />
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
        v-if="showDesktopSidebar"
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
        :class="
          isMobileViewport
            ? mobileRootTab === 'messages' && mobileSubPage === null && !mobileDetailOpen
              ? 'hidden'
              : 'flex'
            : 'flex'
        "
        @dragover="handleChatDragOver"
        @dragleave="handleChatDragLeave"
        @drop="handleChatDrop"
      >
        <!-- 移动端「动态」聚合分栏页（QQ 动态风格） -->
        <MobileDynamicsHub
          v-if="isMobileViewport && mobileSubPage === null && mobileRootTab === 'dynamics'"
          :space-unread="notificationsStore.spaceUnread"
          :has-unread-moments="notificationsStore.hasUnreadMoments"
          @open-search="globalSearchOpen = true"
          @open-plaza="openMobilePlaza($event)"
          @open-moments="openMobileMoments"
        />

        <!-- 移动端「发现」聚合分栏页（微信发现风格，收纳赛事与创作工具） -->
        <MobileDiscoverHub
          v-else-if="isMobileViewport && mobileSubPage === null && mobileRootTab === 'discover'"
          :unread-notifications="notificationsStore.centerCounts.totalUnread"
          @open-contest-hub="openMobileContestHub"
          @open-studio="openStudio"
          @open-plaza="openMobilePlaza($event)"
          @open-search="globalSearchOpen = true"
          @open-notifications="notificationDrawerOpen = true"
        />

        <!-- 移动端「发现 -> 赛事」二级分栏目录 -->
        <MobileContestHub
          v-else-if="isMobileViewport && mobileSubPage === 'contest-hub'"
          @select="openMobileContestSection"
        />

        <!-- 移动端「发现 -> 设计工坊」统一子页视图 -->
        <Studio
          v-else-if="isMobileViewport && mobileSubPage === 'studio' && auth.user"
          ref="mobileStudioRef"
          :key="`mobile-studio-${auth.user.uid}`"
          :uid="auth.user.uid"
          inline
          @close="popMobileSubPage"
        />

        <!-- 桌面端「设计工坊」内嵌全幅视图（保持顶栏与左侧主导航常驻，切页零割裂） -->
        <Studio
          v-else-if="!isMobileViewport && activeTab === 'studio' && auth.user"
          ref="desktopStudioRef"
          :key="`desktop-studio-${auth.user.uid}`"
          :uid="auth.user.uid"
          inline
          @close="canDesktopBack ? navigateDesktopHistory(-1) : switchTab('messages')"
        />

        <template v-else-if="activeTab === 'messages' && store.activeConversation">
          <!-- 会话头部（移动端统一 h-13 与「< 消息」返回范式） -->
          <div class="flex h-13 md:h-14 shrink-0 items-center justify-between gap-[var(--space-1)] border-b border-line bg-surface px-[var(--space-2)] md:px-[var(--space-3)]">
            <div class="flex min-w-0 flex-1 items-center gap-1.5">
              <AppButton
                variant="ghost"
                size="sm"
                class="md:hidden -ml-1 shrink-0 px-2"
                :aria-label="'返回' + effectiveMobileBackLabel"
                @click="handleBack"
              >
                <ArrowLeft class="size-4" aria-hidden="true" />
                <span>{{ effectiveMobileBackLabel }}</span>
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
          @open-studio="openStudio"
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
          @back="handleBack"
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

    <!-- 移动端 QQ 侧滑主人主页抽屉 & 四栏底部主导航（消息 / 联系人 / 动态 / 发现） -->
    <MobileProfileDrawer
      v-if="auth.user"
      ref="mobileProfileDrawerRef"
      v-model:open="mobileProfileDrawerOpen"
      :uid="auth.user.uid"
      :nickname="auth.user.nickname"
      :has-avatar="auth.user.hasAvatar"
      :avatar-src="userAvatarSrc"
      :level="auth.user.level"
      :xp="auth.user.xp"
      :role-label="currentUserRoleLabel"
      :can-moderate="auth.user.role === 'admin' || Boolean(auth.user.isModerator)"
      :is-dark="theme.resolvedTheme === 'dark'"
      :is-web-browser="isWebBrowser"
      :has-update="updaterStore.available !== 'none'"
      :friend-count="store.acceptedFriends.length"
      :unread-notifications="notificationsStore.centerCounts.totalUnread"
      @open-friends="openFriendList"
      @open-notifications="notificationDrawerOpen = true"
      @open-me="openMobileMe"
      @open-settings="openMobileSettings(updaterStore.available !== 'none' ? 'about' : 'general')"
      @open-admin="openMobileAdmin"
      @open-download="downloadModalOpen = true"
      @toggle-theme="theme.toggleQuickTheme()"
      @logout="handleLogout"
    />
    <GlassTabMenuNav
      v-show="showMobileBottomNav"
      :active-tab="mobileRootTab"
      :message-unread="store.totalMessageUnread"
      :contacts-pending="contactsStore.pendingCount"
      :contacts-dot="notificationsStore.friendUnread > 0"
      :dynamics-dot="notificationsStore.spaceUnread > 0 || notificationsStore.hasUnreadMoments"
      :discover-dot="updaterStore.available !== 'none'"
      @select-tab="selectMobileRootTab"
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
      @navigate="$event === 'studio' ? openStudio() : switchTab($event)"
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

    <!-- 全局流体通知岛 / 宣纸卡堆栈 -->
    <FluidNoticeIsland />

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
