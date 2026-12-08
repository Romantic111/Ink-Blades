<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  Bell,
  Camera,
  Compass,
  Download,
  FolderOpen,
  Heart,
  Keyboard,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Power,
  RefreshCw,
  RotateCcw,
  Server,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-vue-next';
import { changeChatCacheFolder, getChatCacheLocation, type ChatCacheLocation } from '@/adapters/chatCache';
import { sendDesktopNotification } from '@/adapters/desktop';
import { isTauri } from '@/adapters/runtime';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { platformApi } from '@/api/client';
import type { FeedPost, UserProfile } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useDesktopStore } from '@/stores/desktop';
import { useThemeStore, type ThemePreference } from '@/stores/theme';
import { useUpdaterStore } from '@/stores/updater';
import { compressImageToAvatarPng } from '@/utils/imageCompress';
import type { MeSection } from './MeSidebar.vue';

const props = defineProps<{
  section: MeSection;
}>();

const emit = defineEmits<{
  'update:section': [value: MeSection];
  logout: [];
  openPlaza: [scope: 'blog' | 'bookmarks'];
}>();

const auth = useAuthStore();
const desktop = useDesktopStore();
const theme = useThemeStore();
const updater = useUpdaterStore();
const desktopNoticeStatus = ref('');
const isWebBrowser = !isTauri();
const cacheLocation = ref<ChatCacheLocation | null>(null);
const cacheLocationBusy = ref(false);
const cacheLocationError = ref('');

async function handleCacheFolder(reset: boolean): Promise<void> {
  cacheLocationBusy.value = true;
  cacheLocationError.value = '';
  try {
    const next = await changeChatCacheFolder(reset);
    if (next) cacheLocation.value = next;
  } catch (error) {
    cacheLocationError.value = `无法切换聊天缓存目录。请检查目录是否可访问并允许写入。${error ? `（${String(error)}）` : ''}`;
  } finally {
    cacheLocationBusy.value = false;
  }
}

async function handleToggleAutostart(): Promise<void> {
  if (!desktop.isDesktop()) {
    desktopNoticeStatus.value = '开机自启仅桌面端可用';
    return;
  }
  const next = await desktop.toggleAutostart(!desktop.autostartEnabled);
  desktopNoticeStatus.value = next ? '已开启开机自动启动。' : '已关闭开机自动启动。';
}

async function handleTestNotification(): Promise<void> {
  const sent = await sendDesktopNotification(
    'Ink & Blades 通知测试',
    '这是一条测试通知，点一下就能回到聊天窗口。',
    'chat:public:0',
  );
  desktopNoticeStatus.value = sent ? '测试通知已发出' : '没法发送通知，检查一下系统通知权限吧。';
}

const fileInputRef = ref<HTMLInputElement | null>(null);
const profile = ref<UserProfile | null>(null);
const friendCount = ref(0);
const myMomentsCount = ref(0);
const loadingOverview = ref(false);
const avatarBusy = ref(false);
const avatarMessage = ref('');

const postSubTab = ref<'blog' | 'bookmarks'>('blog');
const myPosts = ref<FeedPost[]>([]);
const loadingPosts = ref(false);

const avatarSrc = computed(() =>
  auth.user?.hasAvatar && auth.user?.uid
    ? `/api/platform/avatar/${auth.user.uid}?v=${auth.avatarVersion}`
    : null
);

const xpPercent = computed(() => {
  const xp = auth.user?.xp ?? 0;
  if ((auth.user?.level ?? 1) >= 99) return 100;
  return xp % 100;
});

const roleLabel = computed(() => {
  switch (auth.user?.role) {
    case 'admin':
      return '赛事主办';
    case 'judge':
      return '评审评委';
    case 'player':
      return '参赛选手';
    default:
      return '社区成员';
  }
});

const themeOptions: Array<{ key: ThemePreference; label: string }> = [
  { key: 'system', label: '跟随系统' },
  { key: 'light', label: '浅色模式' },
  { key: 'dark', label: '暗色模式' },
];

const mobileSections: Array<{ key: MeSection; label: string }> = [
  { key: 'profile', label: '资料设置' },
  { key: 'my-posts', label: '我的动态' },
];

async function loadOverview(): Promise<void> {
  if (!auth.user) return;
  loadingOverview.value = true;
  try {
    const [profRes, momRes] = await Promise.all([
      platformApi.getUserProfile(auth.user.uid),
      platformApi.getMomentsSummary(),
    ]);
    profile.value = profRes.profile;
    friendCount.value = momRes.friendCount;
    myMomentsCount.value = momRes.myMomentsCount;
  } finally {
    loadingOverview.value = false;
  }
}

async function loadMyPosts(): Promise<void> {
  if (!auth.user) return;
  loadingPosts.value = true;
  try {
    const res =
      postSubTab.value === 'blog'
        ? await platformApi.getFeed({ scope: 'blog', author: auth.user.uid })
        : await platformApi.getFeed({ scope: 'bookmarks' });
    myPosts.value = res.posts;
  } finally {
    loadingPosts.value = false;
  }
}

async function handleAvatarChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  avatarBusy.value = true;
  avatarMessage.value = '';
  try {
    const { base64, size } = await compressImageToAvatarPng(file);
    await platformApi.uploadAvatar(base64);
    await auth.refreshSession();
    await loadOverview();
    avatarMessage.value = '头像换好了';
  } catch (err) {
    avatarMessage.value = err instanceof Error ? err.message : '头像上传失败。';
  } finally {
    avatarBusy.value = false;
  }
}

async function handleClearAvatar(): Promise<void> {
  avatarBusy.value = true;
  avatarMessage.value = '';
  try {
    await platformApi.uploadAvatar(null);
    await auth.refreshSession();
    await loadOverview();
    avatarMessage.value = '已恢复默认字母头像。';
  } catch (err) {
    avatarMessage.value = err instanceof Error ? err.message : '清除头像失败。';
  } finally {
    avatarBusy.value = false;
  }
}

watch(
  () => [props.section, postSubTab.value] as const,
  ([sec]) => {
    if (sec === 'my-posts') {
      void loadMyPosts();
    }
  }
);

onMounted(() => {
  void desktop.initDesktopSettings();
  void getChatCacheLocation().then(location => { cacheLocation.value = location; });
  void loadOverview();
  if (props.section === 'my-posts') {
    void loadMyPosts();
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏 -->
    <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
        <template v-if="section === 'my-posts'">我的动态与收藏</template>
        <template v-else>个人中心与设置</template>
      </h2>

      <AppButton
        variant="ghost"
        size="sm"
        aria-label="刷新当前面板"
        :loading="loadingOverview"
        @click="loadOverview()"
      >
        <RefreshCw class="size-4" />
      </AppButton>
    </div>

    <!-- 移动端导航条 (< 768px) -->
    <div class="flex md:hidden shrink-0 items-center gap-1 border-b border-line bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <button
        v-for="item in mobileSections"
        :key="item.key"
        type="button"
        class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="section === item.key ? 'bg-accent-soft text-accent' : 'text-ink-2'"
        @click="emit('update:section', item.key)"
      >
        <span>{{ item.label }}</span>
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
      <div class="mx-auto max-w-3xl space-y-[var(--space-2)]">
        <!-- 1. 个人资料与设置 -->
        <template v-if="section === 'profile' && auth.user">
          <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-2)]">
            <div class="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
              <div class="flex items-center gap-[var(--space-2)]">
                <AppAvatar
                  size="lg"
                  :src="avatarSrc"
                  :has-image="auth.user.hasAvatar"
                  :name="auth.user.nickname"
                />
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <h3 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
                      {{ auth.user.nickname }}
                    </h3>
                    <AppBadge variant="accent" :label="'Lv' + auth.user.level" />
                    <AppBadge variant="neutral" :label="roleLabel" />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                    UID #{{ auth.user.uid }} · QQ {{ auth.user.qq }}
                  </div>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-[var(--space-1)]">
                <input
                  ref="fileInputRef"
                  type="file"
                  accept="image/*"
                  data-testid="me-avatar-input"
                  class="hidden"
                  @change="handleAvatarChange"
                />
                <AppButton
                  variant="secondary"
                  size="sm"
                  :loading="avatarBusy"
                  data-testid="me-upload-avatar-btn"
                  @click="fileInputRef?.click()"
                >
                  <Camera class="size-4" />
                  <span>更换头像</span>
                </AppButton>
                <AppButton
                  v-if="auth.user.hasAvatar"
                  variant="ghost"
                  size="sm"
                  :disabled="avatarBusy"
                  @click="handleClearAvatar"
                >
                  <Trash2 class="size-4" />
                  <span>清除</span>
                </AppButton>
              </div>
            </div>

            <p v-if="avatarMessage" class="m-0 text-[length:var(--text-xs)] text-accent" data-testid="me-avatar-status">
              {{ avatarMessage }}
            </p>

            <!-- 经验进度条 -->
            <div class="space-y-1">
              <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
                <span>成长经验（XP {{ auth.user.xp }}）</span>
                <span>{{ auth.user.level >= 99 ? '已满级' : `${xpPercent} / 100` }}</span>
              </div>
              <div class="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-subtle">
                <div class="h-full bg-accent transition-all" :style="{ width: `${xpPercent}%` }" />
              </div>
            </div>

            <!-- 社区统计网格 -->
            <div class="grid grid-cols-3 gap-[var(--space-1)] pt-[var(--space-1)] sm:grid-cols-6">
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.postsCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">公开动态</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.followersCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">粉丝</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.followingCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">关注</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.bookmarksCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">收藏</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ friendCount }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">好友</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ myMomentsCount }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">朋友圈</div>
              </div>
            </div>
          </section>

          <!-- 外观与连接设置 -->
          <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-2)]">
            <h3 class="m-0 text-[length:var(--text-md)] font-semibold">外观主题与客户端</h3>

            <div class="grid grid-cols-3 gap-[var(--space-1)]">
              <button
                v-for="opt in themeOptions"
                :key="opt.key"
                type="button"
                class="flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
                :class="
                  theme.preference === opt.key
                    ? 'border-accent bg-accent-soft text-accent font-medium'
                    : 'border-line bg-canvas text-ink-2 hover:text-ink-1'
                "
                :data-testid="`me-theme-${opt.key}`"
                @click="theme.setPreference(opt.key)"
              >
                <Monitor v-if="opt.key === 'system'" class="size-4" />
                <Sun v-else-if="opt.key === 'light'" class="size-4" />
                <Moon v-else class="size-4" />
                <span>{{ opt.label }}</span>
              </button>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-2">
              <span class="flex items-center gap-1.5">
                <Server class="size-3.5 text-ink-3" />
                <span>服务器：{{ auth.serverUrl }}</span>
              </span>
              <span class="text-ink-3">已保持登录</span>
            </div>

            <!-- 桌面端快捷键、通知与开机自启 -->
            <div class="space-y-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <Keyboard class="size-4 text-ink-3" />
                  <span>消息发送快捷键</span>
                </span>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] cursor-pointer"
                    :class="
                      desktop.sendHotkey === 'enter'
                        ? 'border-accent bg-accent-soft text-accent font-medium'
                        : 'border-line bg-surface text-ink-2'
                    "
                    data-testid="me-hotkey-enter"
                    @click="desktop.setSendHotkey('enter')"
                  >
                    Enter 发送
                  </button>
                  <button
                    type="button"
                    class="rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] cursor-pointer"
                    :class="
                      desktop.sendHotkey === 'ctrl_enter'
                        ? 'border-accent bg-accent-soft text-accent font-medium'
                        : 'border-line bg-surface text-ink-2'
                    "
                    data-testid="me-hotkey-ctrl-enter"
                    @click="desktop.setSendHotkey('ctrl_enter')"
                  >
                    Ctrl+Enter 发送
                  </button>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-[var(--space-half)]">
                <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <Bell class="size-4 text-ink-3" />
                  <span>新消息桌面系统通知</span>
                </span>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    class="rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] cursor-pointer"
                    :class="
                      desktop.notificationsEnabled
                        ? 'border-accent bg-accent-soft text-accent font-medium'
                        : 'border-line bg-surface text-ink-2'
                    "
                    data-testid="me-notify-toggle"
                    @click="desktop.setNotificationsEnabled(!desktop.notificationsEnabled)"
                  >
                    {{ desktop.notificationsEnabled ? '已开启' : '已关闭' }}
                  </button>
                  <AppButton
                    variant="secondary"
                    size="sm"
                    data-testid="me-notify-test"
                    @click="handleTestNotification"
                  >
                    测试通知
                  </AppButton>
                </div>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 pt-[var(--space-half)]">
                <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <Power class="size-4 text-ink-3" />
                  <span>开机自动启动</span>
                </span>
                <button
                  type="button"
                  class="rounded-[var(--radius-sm)] border px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] cursor-pointer"
                  :class="
                    desktop.autostartEnabled
                      ? 'border-accent bg-accent-soft text-accent font-medium'
                      : 'border-line bg-surface text-ink-2'
                  "
                  data-testid="me-autostart-toggle"
                  @click="handleToggleAutostart"
                >
                  {{
                    desktop.isDesktop()
                      ? (desktop.autostartEnabled ? '已开启' : '未开启')
                      : '仅桌面端可用'
                  }}
                </button>
              </div>

              <p v-if="desktopNoticeStatus" class="m-0 pt-[var(--space-half)] text-[length:var(--text-xs)] text-accent">
                {{ desktopNoticeStatus }}
              </p>
            </div>

            <div v-if="cacheLocation" class="space-y-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <FolderOpen class="size-4 text-ink-3" />
                  聊天缓存目录
                </span>
                <div class="flex flex-wrap items-center gap-1">
                  <AppButton
                    v-if="cacheLocation.isCustom"
                    variant="ghost"
                    size="sm"
                    :disabled="cacheLocationBusy"
                    @click="handleCacheFolder(true)"
                  >
                    恢复默认
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    size="sm"
                    :loading="cacheLocationBusy"
                    @click="handleCacheFolder(false)"
                  >
                    选择文件夹
                  </AppButton>
                </div>
              </div>
              <p class="m-0 break-all text-[length:var(--text-xs)] text-ink-3">{{ cacheLocation.folder }}</p>
              <p v-if="cacheLocationError" role="alert" class="m-0 text-[length:var(--text-xs)] text-accent">
                {{ cacheLocationError }}
              </p>
            </div>

            <!-- 客户端版本检查与热更新 -->
            <div class="space-y-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                    <Sparkles class="size-4 text-accent" />
                    <span>版本与更新</span>
                    <AppBadge variant="neutral" :label="`UI v${updater.currentUiVersion}`" />
                    <AppBadge v-if="updater.isRunningHotUi" variant="accent" label="已更新" />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">
                    客户端 v{{ updater.nativeVersion }} · 启动自动检查更新
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <AppButton
                    variant="secondary"
                    size="sm"
                    :loading="updater.checking"
                    data-testid="me-check-update-btn"
                    @click="updater.checkForUpdate(false)"
                  >
                    <RefreshCw class="size-3.5" />
                    <span>检查更新</span>
                  </AppButton>

                  <AppButton
                    v-if="updater.available === 'hot'"
                    size="sm"
                    :loading="updater.applying"
                    data-testid="me-apply-hot-update-btn"
                    @click="updater.applyHotUpdateNow()"
                  >
                    <Download class="size-3.5" />
                    <span>立即更新</span>
                  </AppButton>

                  <AppButton
                    v-else-if="updater.available === 'native'"
                    size="sm"
                    @click="updater.downloadNativeUpdate()"
                  >
                    <Download class="size-3.5" />
                    <span>下载新版安装包</span>
                  </AppButton>

                  <AppButton
                    v-if="updater.isRunningHotUi"
                    variant="ghost"
                    size="sm"
                    @click="updater.resetToBundled()"
                  >
                    <RotateCcw class="size-3.5" />
                    <span>恢复内置版本</span>
                  </AppButton>
                </div>
              </div>

              <p
                v-if="updater.statusMessage"
                class="m-0 pt-[var(--space-half)] text-[length:var(--text-xs)] text-accent"
                data-testid="me-updater-status"
              >
                {{ updater.statusMessage }}
              </p>

              <div
                v-if="isWebBrowser"
                class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-[var(--space-1)]"
                data-testid="me-web-downloads"
              >
                <span class="text-[length:var(--text-xs)] text-ink-3">
                  下载客户端，消息提醒和更新更省心：
                </span>
                <div class="flex flex-wrap items-center gap-1.5">
                  <a
                    :href="updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi || undefined"
              :aria-disabled="!(updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi)"
              download
                    class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2 py-1 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline hover:border-accent hover:text-accent"
                    data-testid="me-download-pc"
                  >
                    <Monitor class="size-3.5 text-accent" />
                    <span>{{ updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi ? 'Windows PC' : 'Windows 安装包暂未上线' }}</span>
                  </a>
                  <a
                    :href="updater.resolvedDownloads.androidApk || undefined"
              :aria-disabled="!(updater.resolvedDownloads.androidApk)"
              download
                    class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2 py-1 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline hover:border-accent hover:text-accent"
                    data-testid="me-download-android"
                  >
                    <Smartphone class="size-3.5 text-accent" />
                    <span>{{ updater.resolvedDownloads.androidApk ? 'Android APK' : 'Android 安装包暂未上线' }}</span>
                  </a>
                </div>
              </div>
            </div>

            <div class="flex justify-end pt-[var(--space-1)]">
              <AppButton variant="danger" size="sm" @click="emit('logout')">
                <LogOut class="size-4" />
                <span>退出当前账号</span>
              </AppButton>
            </div>
          </section>
        </template>

        <!-- 2. 我的动态与收藏 -->
        <section v-else class="space-y-[var(--space-2)]">
          <div class="flex flex-wrap items-center justify-between gap-[var(--space-1)]">
            <div class="flex items-center gap-1">
              <AppButton
                :variant="postSubTab === 'blog' ? 'primary' : 'secondary'"
                size="sm"
                @click="postSubTab = 'blog'"
              >
                我的公开动态
              </AppButton>
              <AppButton
                :variant="postSubTab === 'bookmarks' ? 'primary' : 'secondary'"
                size="sm"
                @click="postSubTab = 'bookmarks'"
              >
                我的收藏
              </AppButton>
            </div>
            <AppButton variant="ghost" size="sm" @click="emit('openPlaza', postSubTab)">
              <Compass class="size-4" />
              <span>前往公开广场查看</span>
            </AppButton>
          </div>

          <p v-if="loadingPosts" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
            正在加载...
          </p>
          <p
            v-else-if="!myPosts.length"
            class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
          >
            {{ postSubTab === 'blog' ? '还没发过帖子' : '还没收藏过帖子' }}
          </p>
          <div v-else class="space-y-[var(--space-1)]">
            <div
              v-for="p in myPosts"
              :key="p.id"
              class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-1)]"
            >
              <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-3">
                <span class="font-medium text-ink-2">{{ p.nickname }} (#{{ p.uid }})</span>
                <time>{{ new Date(p.posted).toLocaleString('zh-CN') }}</time>
              </div>
              <p class="m-0 text-[length:var(--text-sm)] text-ink-1 line-clamp-3 whitespace-pre-wrap">
                {{ p.body || '[图片动态]' }}
              </p>
              <div class="flex items-center gap-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3">
                <span class="inline-flex items-center gap-1"><Heart class="size-3" /> {{ p.likes }}</span>
                <span class="inline-flex items-center gap-1"><MessageCircle class="size-3" /> {{ p.comments }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
