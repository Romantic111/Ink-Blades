<script setup lang="ts">
/**
 * 独立设置主面板（Windows / Android / Web 三端各自渲染专属模块）
 */
import { computed, onMounted, ref, watch } from 'vue';
import {
  Bell,
  Download,
  FolderOpen,
  LogOut,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Volume2,
} from 'lucide-vue-next';
import { changeChatCacheFolder, getChatCacheLocation, type ChatCacheLocation } from '@/adapters/chatCache';
import { sendDesktopNotification } from '@/adapters/desktop';
import { clearMediaCache } from '@/adapters/media';
import { getClientPlatform } from '@/adapters/runtime';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppSwitch from '@/components/ui/AppSwitch.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import StampCard from '@/components/ui/StampCard.vue';
import AccountSecurityCard from './AccountSecurityCard.vue';
import { useAuthStore } from '@/stores/auth';
import { useConversationsStore, type ConversationItem } from '@/stores/conversations';
import { useDesktopStore, type FontSizeLevel, type SendHotkeyMode } from '@/stores/desktop';
import { useThemeStore, type ThemePreference, type UiStyle } from '@/stores/theme';
import { useToastStore } from '@/stores/toast';
import { useUpdaterStore } from '@/stores/updater';
import {
  SETTINGS_PLATFORM_LABELS,
  getSettingsNavItems,
  type SettingsSection,
} from './settingsConfig';

const props = defineProps<{
  section: SettingsSection;
}>();

const emit = defineEmits<{
  'update:section': [value: SettingsSection];
  logout: [];
}>();

const auth = useAuthStore();
const conversationsStore = useConversationsStore();
const desktop = useDesktopStore();
const theme = useThemeStore();
const toast = useToastStore();
const updater = useUpdaterStore();

async function handleSelectUiStyle(nextStyle: UiStyle): Promise<void> {
  if (theme.uiStyle === nextStyle) return;
  await theme.setUiStyle(nextStyle);
  toast.push({
    title: nextStyle === 'glass' ? '已切换至霜琉璃 · 液态玻璃' : '已切换至墨刃默认 · 宣纸玄墨',
    body:
      nextStyle === 'glass'
        ? '进度条、底部导航透镜与流体通知岛已同步切换为液态玻璃材质'
        : '进度条、墨滴底栏与宣纸卡堆栈已同步切换为墨刃水墨质感',
    tone: 'accent',
    durationMs: 3600,
  });
}

const platform = computed(() => getClientPlatform());
const platformLabel = computed(() => SETTINGS_PLATFORM_LABELS[platform.value]);
const navItems = computed(() => getSettingsNavItems(platform.value));

const activeSection = computed<SettingsSection>(() => {
  const valid = navItems.value.some((item) => item.key === props.section);
  return valid ? props.section : 'general';
});

const sectionTitle = computed(() => {
  const hit = navItems.value.find((item) => item.key === activeSection.value);
  return hit?.label ?? '设置';
});

watch(
  () => [props.section, platform.value] as const,
  () => {
    if (!navItems.value.some((item) => item.key === props.section)) {
      emit('update:section', 'general');
    }
  },
  { immediate: true },
);

const themePreviewOptions: Array<{ key: ThemePreference; label: string }> = [
  { key: 'light', label: '浅色' },
  { key: 'dark', label: '暗色' },
  { key: 'system', label: '跟随系统' },
];

const uiStyleOptions: Array<{
  key: UiStyle;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    key: 'ink',
    label: '墨刃默认',
    badge: '平铺宣纸 / 玄墨',
    desc: '经典平铺贴边细线、宣纸玄墨与朱砂印红，简洁利落。',
  },
  {
    key: 'glass',
    label: '霜琉璃',
    badge: '液态玻璃 / 悬浮浮岛',
    desc: '极光光晕底图、真实毛玻璃透视、高光内折线与大圆角浮岛分栏。',
  },
];

const FONT_LEVEL_ORDER: FontSizeLevel[] = ['sm', 'base', 'md', 'lg'];
const FONT_LEVEL_LABELS: Record<FontSizeLevel, string> = {
  sm: '小',
  base: '标准',
  md: '稍大',
  lg: '大',
};

const fontSliderValue = computed({
  get: () => {
    const idx = FONT_LEVEL_ORDER.indexOf(desktop.fontSizeLevel);
    return idx >= 0 ? idx : 1;
  },
  set: (val: number) => {
    const next = FONT_LEVEL_ORDER[Math.min(3, Math.max(0, Number(val) || 0))] ?? 'base';
    void desktop.setFontSizeLevel(next);
  },
});

// 浏览器通知权限（Web 端专属）
type WebNotifyPermissionState = 'granted' | 'default' | 'denied' | 'unsupported';
const webNotifyPermission = ref<WebNotifyPermissionState>('default');

function syncWebNotifyPermission(): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    webNotifyPermission.value = 'unsupported';
    return;
  }
  webNotifyPermission.value = Notification.permission;
}

const webNotifyPermissionLabel = computed(() => {
  if (webNotifyPermission.value === 'granted') return '已允许';
  if (webNotifyPermission.value === 'denied') return '已拦截';
  if (webNotifyPermission.value === 'unsupported') return '浏览器不支持';
  return '未授权';
});

async function handleRequestWebNotifyPermission(): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    webNotifyPermission.value = 'unsupported';
    notifyTestStatus.value = '当前浏览器不支持桌面通知接口。';
    return;
  }
  try {
    const res = await Notification.requestPermission();
    webNotifyPermission.value = res;
    notifyTestStatus.value =
      res === 'granted'
        ? '浏览器通知权限已开启'
        : res === 'denied'
          ? '权限被拒绝，请在浏览器地址栏左侧允许通知'
          : '已取消授权请求';
  } catch {
    notifyTestStatus.value = '暂时无法请求通知权限';
  }
}

// 消息通知状态
const notifyTestStatus = ref('');
const groupQuery = ref('');

const joinedGroups = computed(() => {
  const q = groupQuery.value.trim().toLowerCase();
  return conversationsStore.conversations
    .filter((c) => c.type === 'group')
    .filter((c) => !q || c.title.toLowerCase().includes(q));
});

async function handleSendTestNotification(): Promise<void> {
  const sent = await sendDesktopNotification(
    'Ink & Blades 通知测试',
    '这是一条测试通知，点一下就能回到聊天窗口。',
    'chat:public:0',
  );
  if (desktop.notifySound) {
    desktop.playNotificationSound();
  }
  if (platform.value === 'web') {
    syncWebNotifyPermission();
  }
  notifyTestStatus.value = sent ? '测试通知已发出' : '没法发送通知，检查一下通知权限吧。';
}

async function handleGroupNotifyMode(conv: ConversationItem, nextValue: string): Promise<void> {
  const wantMuted = nextValue === 'mute';
  if (wantMuted !== conv.muted) {
    await conversationsStore.toggleMute(conv);
  }
}

// 存储管理状态
const cacheLocation = ref<ChatCacheLocation | null>(null);
const cacheLocationLoading = ref(false);
const cacheBusy = ref(false);
const cacheStatus = ref('');
const storageEstimateText = ref('统计中...');

async function loadCacheLocation(): Promise<void> {
  cacheLocationLoading.value = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    cacheLocation.value = await Promise.race([
      getChatCacheLocation(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 5000); }),
    ]);
  } finally {
    clearTimeout(timer);
    cacheLocationLoading.value = false;
  }
}

function refreshLocalStorageStats(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      storageEstimateText.value = '约 0 KB';
      return;
    }
    let totalBytes = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i) || '';
      const v = window.localStorage.getItem(k) || '';
      totalBytes += (k.length + v.length) * 2;
    }
    if (totalBytes < 1024) {
      storageEstimateText.value = `${totalBytes} B`;
    } else if (totalBytes < 1024 * 1024) {
      storageEstimateText.value = `${(totalBytes / 1024).toFixed(1)} KB`;
    } else {
      storageEstimateText.value = `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`;
    }
  } catch {
    storageEstimateText.value = '暂无法统计';
  }
}

async function handleCacheFolder(reset: boolean): Promise<void> {
  cacheBusy.value = true;
  cacheStatus.value = '';
  try {
    const next = await changeChatCacheFolder(reset);
    if (next) cacheLocation.value = next;
  } catch (err) {
    cacheStatus.value = err instanceof Error ? err.message : '切换缓存目录失败，请确认目录可写。';
  } finally {
    cacheBusy.value = false;
  }
}

function handleClearMedia(): void {
  clearMediaCache();
  cacheStatus.value = '图片内存缓存已清理';
}

function handleClearChatSnapshots(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i) || '';
        if (key.startsWith('ink-blades-chat-snapshot')) {
          toRemove.push(key);
        }
      }
      for (const k of toRemove) window.localStorage.removeItem(k);
    }
    refreshLocalStorageStats();
    cacheStatus.value = '本地会话快照已清理（不会退出登录）';
  } catch {
    cacheStatus.value = '清理失败，请稍后重试';
  }
}

// 快捷键状态（Windows 与 Web 专属，与左侧主导航顺序及顶栏操作 1:1 保持一致）
const shortcutStatus = ref('');
const shortcutRows: Array<{ label: string; keys: string }> = [
  { label: '全站搜索与快捷命令面板', keys: 'Ctrl + K' },
  { label: '切换到「消息」', keys: 'Alt + 1' },
  { label: '切换到「赛事」', keys: 'Alt + 2' },
  { label: '切换到「设计工坊」', keys: 'Alt + 3' },
  { label: '切换到「广场」', keys: 'Alt + 4' },
  { label: '切换到「朋友圈」', keys: 'Alt + 5' },
  { label: '切换到「通讯录」', keys: 'Alt + 6' },
  { label: '切换到「我的」', keys: 'Alt + 7' },
  { label: '打开系统设置', keys: 'Alt + ,' },
  { label: '返回上一页 / 前进下一页', keys: 'Alt + ← / →' },
  { label: '关闭弹窗 / 退出详情页或筛选态', keys: 'Esc' },
];

async function handleResetShortcuts(): Promise<void> {
  await desktop.resetShortcuts();
  shortcutStatus.value = '已恢复默认快捷键';
}

// 登录与启动状态（Windows 专属开机自启）
const autostartStatus = ref('');
async function handleAutostartChange(nextEnabled: boolean): Promise<void> {
  const actual = await desktop.toggleAutostart(nextEnabled);
  autostartStatus.value = actual ? '已开启开机自动启动' : '已关闭开机自动启动';
}

function onSendHotkeySelect(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as SendHotkeyMode;
  void desktop.setSendHotkey(value);
}

function handleWebReload(): void {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

onMounted(() => {
  void desktop.initDesktopSettings();
  void auth.loadSavedAccounts();
  if (platform.value === 'windows') {
    void loadCacheLocation();
  }
  if (platform.value === 'web') {
    syncWebNotifyPermission();
  }
  refreshLocalStorageStats();
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏 -->
    <!-- 桌面端标题栏（移动端外层顶栏已展示「系统设置」，避免双层重复标题） -->
    <div class="hidden md:flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-[var(--space-2)] md:px-[var(--space-3)]">
      <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1" data-testid="settings-section-title">
        {{ sectionTitle }}
      </h2>
      <span
        data-testid="settings-header-platform-badge"
        class="inline-flex md:hidden shrink-0 items-center rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-ink-2"
      >
        {{ platformLabel }}
      </span>
    </div>

    <!-- 移动端分区条 (< 768px，横向弹簧滑块不折行) -->
    <div
      class="flex md:hidden shrink-0 border-b border-line bg-surface px-[var(--space-2)] py-2"
      data-testid="settings-mobile-tabs"
    >
      <SlidingSegmentedTabs
        :model-value="activeSection"
        :items="navItems.map((tab): SegmentedTabItem => ({ key: tab.key, label: tab.mobileLabel, testId: `settings-mobile-tab-${tab.key}` }))"
        size="sm"
        scrollable
        aria-label="切换设置分类"
        @update:model-value="emit('update:section', $event as SettingsSection)"
      />
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="mx-auto max-w-3xl space-y-[var(--space-3)]">
        <!-- 1. 通用 / 显示与外观 / 界面与偏好 -->
        <template v-if="activeSection === 'general'">
          <!-- 外观设置（全端） -->
          <section class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 px-1">
              <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">外观设置</h3>
              <span v-if="platform === 'android'" class="text-[length:var(--text-xs)] text-ink-3">
                同步切换手机状态栏深浅
              </span>
            </div>
            <!-- 界面风格切换（双风格正交支持浅色/暗色/跟随系统） -->
            <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-2">
              <div class="flex items-center justify-between gap-2 px-0.5">
                <span class="text-[length:var(--text-xs)] font-semibold text-ink-2">界面风格</span>
                <span class="text-[length:var(--text-xs)] text-ink-3">可自由搭配下方明暗模式</span>
              </div>
              <div class="grid grid-cols-1 gap-[var(--space-2)] sm:grid-cols-2">
                <StampCard
                  v-for="item in uiStyleOptions"
                  :key="item.key"
                  as="button"
                  compact
                  :selected="theme.uiStyle === item.key"
                  :aria-label="`切换界面风格为${item.label}`"
                  :data-testid="`settings-style-${item.key}`"
                  @click="handleSelectUiStyle(item.key)"
                >
                  <div class="space-y-2">
                    <!-- 实时色板缩略预览（跟随当前明暗模式自动更新） -->
                    <div
                      v-if="item.key === 'ink'"
                      aria-hidden="true"
                      class="flex h-12 w-full overflow-hidden rounded-[var(--radius-sm)] border"
                      style="background: var(--preview-ink-canvas); border-color: var(--preview-ink-line);"
                    >
                      <span
                        class="w-3.5 border-r"
                        style="background: var(--preview-ink-surface); border-color: var(--preview-ink-line);"
                      />
                      <span class="flex flex-1 flex-col justify-center gap-1 p-2">
                        <span class="h-1.5 w-12 rounded-xs" style="background: var(--preview-ink-text); opacity: 0.72;" />
                        <span class="flex items-center gap-1.5">
                          <span class="h-2 w-8 rounded-xs" style="background: var(--preview-ink-accent);" />
                          <span class="h-2 w-10 rounded-xs" style="background: var(--preview-ink-line);" />
                        </span>
                      </span>
                    </div>
                    <div
                      v-else
                      aria-hidden="true"
                      class="flex h-12 w-full gap-1.5 overflow-hidden rounded-[var(--radius-sm)] border p-1.5"
                      style="
                        background:
                          radial-gradient(60% 80% at 15% 20%, var(--preview-glass-bg-a), transparent 75%),
                          radial-gradient(60% 80% at 88% 22%, var(--preview-glass-bg-b), transparent 75%),
                          radial-gradient(70% 80% at 65% 95%, var(--preview-glass-bg-c), var(--preview-glass-bg-a));
                        border-color: var(--preview-glass-edge);
                      "
                    >
                      <span
                        class="w-3.5 rounded-md border"
                        style="background: var(--preview-glass-surface); border-color: var(--preview-glass-edge);"
                      />
                      <span
                        class="flex flex-1 flex-col justify-center gap-1 rounded-md border px-2 py-1"
                        style="background: var(--preview-glass-surface); border-color: var(--preview-glass-edge);"
                      >
                        <span class="h-1.5 w-14 rounded-full" style="background: var(--preview-glass-text); opacity: 0.78;" />
                        <span class="flex items-center gap-1.5">
                          <span class="h-2 w-8 rounded-full" style="background: var(--preview-glass-accent);" />
                          <span class="h-2 w-6 rounded-full" style="background: var(--preview-glass-cyan);" />
                        </span>
                      </span>
                    </div>

                    <div class="flex items-center justify-between gap-1.5">
                      <span
                        class="text-[length:var(--text-sm)] font-bold"
                        :class="theme.uiStyle === item.key ? 'text-accent' : 'text-ink-1'"
                      >
                        {{ item.label }}
                      </span>
                      <span class="rounded-[var(--radius-sm)] bg-subtle px-1.5 py-0.5 text-[10px] text-ink-3">
                        {{ theme.uiStyle === item.key ? '当前使用' : item.badge }}
                      </span>
                    </div>
                    <p class="m-0 text-[11px] leading-snug text-ink-3">
                      {{ item.desc }}
                    </p>
                  </div>
                </StampCard>
              </div>
            </div>
            <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
              <div class="mb-2 px-0.5 text-[length:var(--text-xs)] font-semibold text-ink-2">明暗模式</div>
              <div class="grid grid-cols-3 gap-[var(--space-2)]">
                <button
                  v-for="opt in themePreviewOptions"
                  :key="opt.key"
                  type="button"
                  class="flex cursor-pointer flex-col items-center gap-1.5 rounded-[var(--radius-sm)] border p-2 transition-colors"
                  :class="
                    theme.preference === opt.key
                      ? 'border-accent bg-accent-soft'
                      : 'border-line bg-canvas hover:border-ink-3'
                  "
                  :data-testid="`settings-theme-${opt.key}`"
                  @click="theme.setPreference(opt.key)"
                >
                  <!-- 浅色预览小窗 -->
                  <span
                    v-if="opt.key === 'light'"
                    aria-hidden="true"
                    class="flex h-14 w-full overflow-hidden rounded-[var(--radius-sm)] border"
                    style="background: var(--theme-thumb-light); border-color: var(--neutral-3-light);"
                  >
                    <span class="w-3 border-r" style="background: var(--surface-light); border-color: var(--neutral-3-light);" />
                    <span class="flex flex-1 flex-col gap-1 p-1.5">
                      <span class="h-1.5 w-8 rounded-xs" style="background: var(--neutral-3-light);" />
                      <span class="h-2 w-10 rounded-xs" style="background: var(--accent-light);" />
                      <span class="h-1.5 w-6 rounded-xs" style="background: var(--neutral-2-light);" />
                    </span>
                  </span>
                  <!-- 暗色预览小窗 -->
                  <span
                    v-else-if="opt.key === 'dark'"
                    aria-hidden="true"
                    class="flex h-14 w-full overflow-hidden rounded-[var(--radius-sm)] border"
                    style="background: var(--theme-thumb-dark); border-color: var(--neutral-3-dark);"
                  >
                    <span class="w-3 border-r" style="background: var(--surface-dark); border-color: var(--neutral-3-dark);" />
                    <span class="flex flex-1 flex-col gap-1 p-1.5">
                      <span class="h-1.5 w-8 rounded-xs" style="background: var(--neutral-3-dark);" />
                      <span class="h-2 w-10 rounded-xs" style="background: var(--accent-dark);" />
                      <span class="h-1.5 w-6 rounded-xs" style="background: var(--neutral-2-dark);" />
                    </span>
                  </span>
                  <!-- 跟随系统对半预览小窗 -->
                  <span
                    v-else
                    aria-hidden="true"
                    class="flex h-14 w-full overflow-hidden rounded-[var(--radius-sm)] border"
                    style="border-color: var(--neutral-3);"
                  >
                    <span class="flex w-1/2 flex-col gap-1 p-1.5" style="background: var(--theme-thumb-light);">
                      <span class="h-1.5 w-5 rounded-xs" style="background: var(--neutral-3-light);" />
                      <span class="h-2 w-6 rounded-xs" style="background: var(--accent-light);" />
                    </span>
                    <span class="flex w-1/2 flex-col gap-1 p-1.5" style="background: var(--theme-thumb-dark);">
                      <span class="h-1.5 w-5 rounded-xs" style="background: var(--neutral-3-dark);" />
                      <span class="h-2 w-6 rounded-xs" style="background: var(--accent-dark);" />
                    </span>
                  </span>

                  <span
                    class="text-[length:var(--text-xs)] font-medium"
                    :class="theme.preference === opt.key ? 'text-accent font-semibold' : 'text-ink-2'"
                  >
                    {{ opt.label }}
                  </span>
                </button>
              </div>
            </div>
          </section>

          <!-- 聊天行为（Windows：发送热键 + 双击独立窗；Web：仅发送热键；Android：不展示） -->
          <section v-if="platform !== 'android'" class="space-y-1.5" data-testid="settings-chat-section">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">聊天</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">发送消息</span>
                <select
                  :value="desktop.sendHotkey"
                  aria-label="发送消息快捷键"
                  class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
                  data-testid="settings-send-hotkey-select"
                  @change="onSendHotkeySelect"
                >
                  <option value="enter">Enter</option>
                  <option value="ctrl_enter">Ctrl + Enter</option>
                </select>
              </div>

              <div
                v-if="platform === 'windows'"
                class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]"
              >
                <div class="min-w-0">
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">双击会话打开独立窗口</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">双击左侧会话条目弹出独立聊天窗口</div>
                </div>
                <AppSwitch
                  :model-value="desktop.doubleClickPopout"
                  aria-label="双击会话打开独立窗口"
                  data-testid="settings-dblclick-popout"
                  @update:model-value="desktop.setDoubleClickPopout($event)"
                />
              </div>
            </div>
          </section>

          <!-- 字体大小（全端） -->
          <section class="space-y-1.5">
            <div class="flex items-center justify-between px-1">
              <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">
                {{ platform === 'android' ? '手机字体大小' : '字体大小' }}
              </h3>
              <span class="text-[length:var(--text-xs)] font-medium text-accent">
                当前：{{ FONT_LEVEL_LABELS[desktop.fontSizeLevel] }}
              </span>
            </div>
            <div class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
              <input
                v-model.number="fontSliderValue"
                type="range"
                min="0"
                max="3"
                step="1"
                aria-label="调整界面字体大小"
                class="w-full cursor-pointer accent-accent"
                data-testid="settings-font-slider"
              />
              <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-3">
                <span :class="desktop.fontSizeLevel === 'sm' ? 'text-accent font-semibold' : ''">小</span>
                <span :class="desktop.fontSizeLevel === 'base' ? 'text-accent font-semibold' : ''">标准</span>
                <span :class="desktop.fontSizeLevel === 'md' ? 'text-accent font-semibold' : ''">稍大</span>
                <span :class="desktop.fontSizeLevel === 'lg' ? 'text-accent font-semibold' : ''">大</span>
              </div>
              <p class="m-0 rounded-[var(--radius-sm)] bg-canvas px-3 py-2 text-[length:var(--text-base)] text-ink-1">
                字体效果预览：挑一个会话，开始聊聊吧。
              </p>
            </div>
          </section>

          <!-- 软件更新（仅 Windows 桌面端在通用页展示；Android 放在更新与关于页） -->
          <section v-if="platform === 'windows'" class="space-y-1.5" data-testid="settings-general-updater">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">软件更新</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="min-w-0">
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">有新版本时自动更新</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">启动时检查并静默应用界面更新</div>
                </div>
                <AppSwitch
                  :model-value="desktop.autoHotUpdate"
                  aria-label="有新版本时自动更新"
                  data-testid="settings-auto-update"
                  @update:model-value="desktop.setAutoHotUpdate($event)"
                />
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] text-ink-2">
                  当前界面 v{{ updater.currentUiVersion }}
                </span>
                <AppButton
                  variant="secondary"
                  size="sm"
                  :loading="updater.checking"
                  @click="updater.checkForUpdate(false)"
                >
                  <RefreshCw class="size-3.5" />
                  <span>检查更新</span>
                </AppButton>
              </div>
            </div>
            <p v-if="updater.statusMessage" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
              {{ updater.statusMessage }}
            </p>
          </section>
        </template>

        <!-- 2. 消息通知 / 通知与提醒 / 浏览器通知 -->
        <template v-else-if="activeSection === 'notifications'">
          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              {{
                platform === 'windows'
                  ? '桌面弹窗提醒'
                  : platform === 'android'
                    ? '手机通知提醒'
                    : '浏览器通知权限'
              }}
            </h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <!-- Web 端浏览器授权条 -->
              <div
                v-if="platform === 'web'"
                class="flex flex-wrap items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-2)]"
                data-testid="settings-web-notify-permission"
              >
                <div class="min-w-0">
                  <div class="flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-ink-1">
                    <span>浏览器通知权限</span>
                    <AppBadge
                      :variant="webNotifyPermission === 'granted' ? 'accent' : 'neutral'"
                      :label="webNotifyPermissionLabel"
                    />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">
                    {{
                      webNotifyPermission === 'denied'
                        ? '请在浏览器地址栏左侧图标中重新允许通知'
                        : '允许后在后台标签页也能收到新消息提示'
                    }}
                  </div>
                </div>
                <AppButton
                  v-if="webNotifyPermission === 'default'"
                  variant="secondary"
                  size="sm"
                  data-testid="settings-web-notify-request"
                  @click="handleRequestWebNotifyPermission"
                >
                  请求通知权限
                </AppButton>
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="min-w-0">
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">
                    {{
                      platform === 'windows'
                        ? '新消息桌面通知'
                        : platform === 'android'
                          ? '新消息手机通知'
                          : '网页新消息通知'
                    }}
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">
                    {{
                      platform === 'web'
                        ? '标签页不在前台时通过浏览器弹出提醒'
                        : '收到新消息时弹出系统通知'
                    }}
                  </div>
                </div>
                <AppSwitch
                  :model-value="desktop.notificationsEnabled"
                  aria-label="新消息通知"
                  data-testid="settings-notify-toggle"
                  @update:model-value="desktop.setNotificationsEnabled($event)"
                />
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="min-w-0">
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">通知显示消息详情</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">关闭后仅提示「收到一条新消息」</div>
                </div>
                <AppSwitch
                  :model-value="desktop.notifyShowDetail"
                  :disabled="!desktop.notificationsEnabled"
                  aria-label="通知显示消息详情"
                  data-testid="settings-notify-detail"
                  @update:model-value="desktop.setNotifyShowDetail($event)"
                />
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">好友消息</span>
                <AppSwitch
                  :model-value="desktop.notifyDm"
                  :disabled="!desktop.notificationsEnabled"
                  aria-label="好友消息通知"
                  @update:model-value="desktop.setNotifyDm($event)"
                />
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">群聊消息</span>
                <AppSwitch
                  :model-value="desktop.notifyGroup"
                  :disabled="!desktop.notificationsEnabled"
                  aria-label="群聊消息通知"
                  @update:model-value="desktop.setNotifyGroup($event)"
                />
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] text-ink-2">
                  <Bell class="size-4 text-ink-3" />
                  <span>{{ platform === 'web' ? '发送一条浏览器测试通知' : '发送一条测试通知检查效果' }}</span>
                </span>
                <AppButton
                  variant="secondary"
                  size="sm"
                  data-testid="settings-notify-test"
                  @click="handleSendTestNotification"
                >
                  测试通知
                </AppButton>
              </div>
            </div>
            <p v-if="notifyTestStatus" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
              {{ notifyTestStatus }}
            </p>
          </section>

          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">提示音</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">新消息提示音</span>
                <div class="flex items-center gap-2">
                  <AppButton variant="ghost" size="sm" @click="desktop.playNotificationSound()">
                    <Volume2 class="size-3.5" />
                    <span>试听</span>
                  </AppButton>
                  <AppSwitch
                    :model-value="desktop.notifySound"
                    aria-label="新消息提示音"
                    data-testid="settings-notify-sound"
                    @update:model-value="desktop.setNotifySound($event)"
                  />
                </div>
              </div>
            </div>
          </section>

          <section class="space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2 px-1">
              <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">
                {{ platform === 'android' ? `群免打扰（${joinedGroups.length}）` : `群消息提醒设置（${joinedGroups.length}）` }}
              </h3>
              <label class="relative w-48">
                <span class="sr-only">搜索群聊</span>
                <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
                <input
                  v-model="groupQuery"
                  type="search"
                  placeholder="搜索群聊..."
                  class="h-7 w-full rounded-[var(--radius-sm)] border border-line bg-surface pl-8 pr-2.5 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3"
                />
              </label>
            </div>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <p v-if="!joinedGroups.length" class="m-0 p-[var(--space-3)] text-center text-[length:var(--text-xs)] text-ink-3">
                还没有加入任何群聊
              </p>
              <div
                v-for="conv in joinedGroups"
                :key="conv.key"
                class="flex items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-1)]"
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <AppAvatar
                    size="sm"
                    :src="conv.avatarPath"
                    :has-image="conv.hasAvatar"
                    :name="conv.title"
                  />
                  <span class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">{{ conv.title }}</span>
                </div>
                <select
                  :value="conv.muted ? 'mute' : 'notify'"
                  aria-label="群消息提醒方式"
                  class="h-8 shrink-0 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
                  @change="handleGroupNotifyMode(conv, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="notify">接收并提醒</option>
                  <option value="mute">接收消息但不提醒</option>
                </select>
              </div>
            </div>
          </section>
        </template>

        <!-- 3. 存储管理 / 存储与清理 / 缓存与账号 -->
        <template v-else-if="activeSection === 'storage'">
          <!-- Windows 专属缓存目录 -->
          <section v-if="platform === 'windows'" class="space-y-1.5" data-testid="settings-win-cache-folder">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">保存位置</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="space-y-1.5 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-medium text-ink-1">
                    <FolderOpen class="size-4 text-ink-3" />
                    <span>聊天记录缓存目录</span>
                  </span>
                  <div class="flex items-center gap-1.5">
                    <AppButton
                      v-if="cacheLocation?.isCustom"
                      variant="ghost"
                      size="sm"
                      :disabled="cacheBusy"
                      @click="handleCacheFolder(true)"
                    >
                      恢复默认
                    </AppButton>
                    <AppButton
                      v-if="cacheLocation"
                      variant="secondary"
                      size="sm"
                      :loading="cacheBusy"
                      @click="handleCacheFolder(false)"
                    >
                      更改存储路径
                    </AppButton>
                    <AppButton
                      v-else-if="!cacheLocationLoading"
                      variant="secondary"
                      size="sm"
                      @click="loadCacheLocation"
                    >
                      重试
                    </AppButton>
                  </div>
                </div>
                <p class="m-0 break-all text-[length:var(--text-xs)] text-accent font-[family-name:var(--font-mono)]">
                  {{ cacheLocation?.folder || (cacheLocationLoading ? '读取缓存目录中…' : '无法读取缓存目录。请确认已安装 Windows 客户端 1.0.4 或更新版本。') }}
                </p>
              </div>
            </div>
          </section>

          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              {{ platform === 'web' ? '浏览器本地缓存' : '存储空间与清理' }}
            </h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <div>
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">
                    {{ platform === 'web' ? '浏览器存储占用' : '本地键值存储占用' }}
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">包含本地会话快照与界面偏好</div>
                </div>
                <span class="text-[length:var(--text-xs)] font-semibold text-ink-2 font-[family-name:var(--font-mono)]">
                  {{ storageEstimateText }}
                </span>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-2)]">
                <div>
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">清理媒体图片缓存</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">释放已加载图片的临时内存引用</div>
                </div>
                <AppButton variant="secondary" size="sm" @click="handleClearMedia">
                  <Trash2 class="size-3.5" />
                  <span>清理图片缓存</span>
                </AppButton>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-2)]">
                <div>
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">清理本地会话快照</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">清空离线缓存的列表与消息副本，不影响账号登录</div>
                </div>
                <AppButton variant="secondary" size="sm" @click="handleClearChatSnapshots">
                  <Trash2 class="size-3.5" />
                  <span>清理快照</span>
                </AppButton>
              </div>
            </div>
            <p v-if="cacheStatus" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
              {{ cacheStatus }}
            </p>
          </section>

          <!-- Web 端合并：当前站点与已记住账号 -->
          <section v-if="platform === 'web'" class="space-y-1.5" data-testid="settings-web-account">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">当前站点与账号</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]">
                <div>
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">当前连接站点</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                    {{ auth.serverUrl }}
                  </div>
                </div>
                <AppBadge variant="neutral" label="已保持登录" />
              </div>

              <div v-if="auth.savedAccounts.length" class="divide-y divide-line">
                <div
                  v-for="acc in auth.savedAccounts"
                  :key="acc.qq"
                  class="flex items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-1)]"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <AppAvatar
                      size="sm"
                      :src="acc.hasAvatar ? `/api/platform/avatar/${acc.uid}` : null"
                      :has-image="acc.hasAvatar"
                      :name="acc.nickname"
                    />
                    <div class="min-w-0">
                      <div class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">{{ acc.nickname }}</div>
                      <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">QQ {{ acc.qq }}</div>
                    </div>
                  </div>
                  <AppButton variant="ghost" size="sm" @click="auth.removeSavedAccount(acc.qq)">
                    移除
                  </AppButton>
                </div>
              </div>
              <div v-else class="px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3">
                暂无记住的登录账号
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-xs)] text-ink-3">退出后返回登录界面切换其他账号</span>
                <AppButton variant="danger" size="sm" @click="emit('logout')">
                  <LogOut class="size-4" />
                  <span>退出当前账号</span>
                </AppButton>
              </div>
            </div>
          </section>

          <AccountSecurityCard v-if="platform === 'web'" />
        </template>

        <!-- 4. 快捷键（仅 Windows 与 Web） -->
        <template v-else-if="activeSection === 'shortcuts' && platform !== 'android'">
          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">消息快捷键</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">发送消息</span>
                <select
                  :value="desktop.sendHotkey"
                  aria-label="发送消息按键"
                  class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
                  @change="onSendHotkeySelect"
                >
                  <option value="enter">Enter</option>
                  <option value="ctrl_enter">Ctrl + Enter</option>
                </select>
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-sm)] font-medium text-ink-1">输入时换行</span>
                <span class="rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]">
                  {{ desktop.sendHotkey === 'enter' ? 'Shift + Enter' : 'Enter' }}
                </span>
              </div>
            </div>
          </section>

          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">页面导航与通用快捷键</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div
                v-for="row in shortcutRows"
                :key="row.label"
                class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]"
              >
                <span class="text-[length:var(--text-sm)] text-ink-1">{{ row.label }}</span>
                <kbd class="rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]">
                  {{ row.keys }}
                </kbd>
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-xs)] text-ink-3">
                  {{ platform === 'windows' ? '按键可在桌面端窗口内直接触发' : '按键可在浏览器标签页内直接触发' }}
                </span>
                <AppButton variant="secondary" size="sm" @click="handleResetShortcuts">
                  恢复默认
                </AppButton>
              </div>
            </div>
            <p v-if="shortcutStatus" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
              {{ shortcutStatus }}
            </p>
          </section>
        </template>

        <!-- 5. 登录与启动 / 账号与连接（仅 Windows 与 Android） -->
        <template v-else-if="activeSection === 'login' && platform !== 'web'">
          <!-- Windows 专属开机自启 -->
          <section v-if="platform === 'windows'" class="space-y-1.5" data-testid="settings-win-autostart-section">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">启动设置</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="min-w-0">
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">电脑开机后自动启动 Ink &amp; Blades</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">开机自动运行并驻留系统托盘</div>
                </div>
                <AppSwitch
                  :model-value="desktop.autostartEnabled"
                  aria-label="开机自动启动"
                  data-testid="settings-autostart-toggle"
                  @update:model-value="handleAutostartChange($event)"
                />
              </div>
            </div>
            <p v-if="autostartStatus" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
              {{ autostartStatus }}
            </p>
          </section>

          <section class="space-y-1.5">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">服务器与已记住账号</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]">
                <div>
                  <div class="text-[length:var(--text-sm)] font-medium text-ink-1">当前服务器</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                    {{ auth.serverUrl }}
                  </div>
                </div>
                <AppBadge variant="neutral" label="已保持登录" />
              </div>

              <div v-if="auth.savedAccounts.length" class="divide-y divide-line">
                <div
                  v-for="acc in auth.savedAccounts"
                  :key="acc.qq"
                  class="flex items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-1)]"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <AppAvatar
                      size="sm"
                      :src="acc.hasAvatar ? `/api/platform/avatar/${acc.uid}` : null"
                      :has-image="acc.hasAvatar"
                      :name="acc.nickname"
                    />
                    <div class="min-w-0">
                      <div class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">{{ acc.nickname }}</div>
                      <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">QQ {{ acc.qq }}</div>
                    </div>
                  </div>
                  <AppButton variant="ghost" size="sm" @click="auth.removeSavedAccount(acc.qq)">
                    移除
                  </AppButton>
                </div>
              </div>
              <div v-else class="px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3">
                暂无记住的登录账号
              </div>

              <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                <span class="text-[length:var(--text-xs)] text-ink-3">退出后返回登录界面切换其他账号</span>
                <AppButton variant="danger" size="sm" @click="emit('logout')">
                  <LogOut class="size-4" />
                  <span>退出当前账号</span>
                </AppButton>
              </div>
            </div>
          </section>

          <AccountSecurityCard />
        </template>

        <!-- 6. 关于 Ink & Blades / 更新与关于 / 客户端与关于 -->
        <template v-else>
          <!-- Web 端置顶：客户端下载卡片 -->
          <section v-if="platform === 'web'" class="space-y-1.5" data-testid="settings-web-downloads">
            <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">客户端下载</h3>
            <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <Monitor class="size-4 text-accent" />
                  <span>Windows PC 客户端</span>
                  <AppBadge v-if="updater.resolvedDownloads.windowsVersion" variant="neutral" :label="`v${updater.resolvedDownloads.windowsVersion}`" />
                </div>
                <a
                  :href="updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi || undefined"
                  :aria-disabled="!(updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi)"
                  download
                  class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline hover:border-accent hover:text-accent"
                >
                  <Download class="size-3.5 text-accent" />
                  <span>{{ updater.resolvedDownloads.windowsExe || updater.resolvedDownloads.windowsMsi ? '下载安装包' : '暂未上线' }}</span>
                </a>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]">
                <div class="flex items-center gap-2 text-[length:var(--text-sm)] font-medium text-ink-1">
                  <Smartphone class="size-4 text-accent" />
                  <span>Android 手机客户端</span>
                  <AppBadge v-if="updater.resolvedDownloads.androidVersion" variant="neutral" :label="`v${updater.resolvedDownloads.androidVersion}`" />
                </div>
                <a
                  :href="updater.resolvedDownloads.androidApk || undefined"
                  :aria-disabled="!updater.resolvedDownloads.androidApk"
                  download
                  class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline hover:border-accent hover:text-accent"
                >
                  <Download class="size-3.5 text-accent" />
                  <span>{{ updater.resolvedDownloads.androidApk ? '下载 APK' : '暂未上线' }}</span>
                </a>
              </div>
            </div>
          </section>

          <!-- Web 端：网页版信息卡片 -->
          <section
            v-if="platform === 'web'"
            class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface"
            data-testid="settings-web-about"
          >
            <div class="flex flex-wrap items-center justify-between gap-3 p-[var(--space-3)]">
              <div class="flex items-center gap-3">
                <AppBrandLogo size="md" />
                <div class="space-y-0.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[length:var(--text-md)] font-bold text-ink-1">Ink &amp; Blades 网页版</span>
                    <AppBadge variant="neutral" :label="`v${updater.currentUiVersion}`" />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">
                    浏览器实时同步服务端最新版本 · 三国杀 DIY 社区
                  </div>
                </div>
              </div>

              <AppButton
                variant="secondary"
                size="sm"
                data-testid="settings-web-reload-btn"
                @click="handleWebReload"
              >
                <RefreshCw class="size-3.5" />
                <span>刷新获取最新网页版</span>
              </AppButton>
            </div>
          </section>

          <!-- Windows 与 Android 端：原生版本 + 热更新控制 -->
          <template v-else>
            <section class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
              <div class="flex flex-wrap items-center justify-between gap-3 p-[var(--space-3)]">
                <div class="flex items-center gap-3">
                  <AppBrandLogo size="md" />
                  <div class="space-y-0.5">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-[length:var(--text-md)] font-bold text-ink-1">Ink &amp; Blades</span>
                      <AppBadge variant="neutral" :label="`UI v${updater.currentUiVersion}`" />
                      <AppBadge v-if="updater.isRunningHotUi" variant="accent" label="已更新" />
                    </div>
                    <div class="text-[length:var(--text-xs)] text-ink-3">
                      {{ platform === 'android' ? 'Android 客户端' : 'Windows 客户端' }} v{{ updater.nativeVersion }} · 三国杀 DIY 社区
                    </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <AppButton
                    variant="secondary"
                    size="sm"
                    :loading="updater.checking"
                    data-testid="settings-check-update-btn"
                    @click="updater.checkForUpdate(false)"
                  >
                    <RefreshCw class="size-3.5" />
                    <span>检查更新</span>
                  </AppButton>

                  <AppButton
                    v-if="updater.available === 'hot'"
                    size="sm"
                    :loading="updater.applying"
                    data-testid="settings-apply-hot-update-btn"
                    @click="updater.applyHotUpdateNow()"
                  >
                    <Download class="size-3.5" />
                    <span>立即更新</span>
                  </AppButton>

                  <AppButton
                    v-else-if="updater.available === 'native'"
                    size="sm"
                    :loading="updater.applying"
                    @click="updater.downloadNativeUpdate()"
                  >
                    <Download class="size-3.5" />
                    <span>立即更新客户端</span>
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

              <div v-if="updater.statusMessage" class="px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-xs)] text-accent" data-testid="settings-updater-status">
                {{ updater.statusMessage }}
              </div>
            </section>

            <!-- Android 专属热更新开关卡片 -->
            <section v-if="platform === 'android'" class="space-y-1.5" data-testid="settings-android-hot-update">
              <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">热更新设置</h3>
              <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
                <div class="flex items-center justify-between gap-4 px-[var(--space-3)] py-[var(--space-2)]">
                  <div class="min-w-0">
                    <div class="text-[length:var(--text-sm)] font-medium text-ink-1">启动时自动更新界面</div>
                    <div class="text-[length:var(--text-xs)] text-ink-3">启动 APK 时静默拉取最新界面包</div>
                  </div>
                  <AppSwitch
                    :model-value="desktop.autoHotUpdate"
                    aria-label="启动时自动更新界面"
                    data-testid="settings-auto-update"
                    @update:model-value="desktop.setAutoHotUpdate($event)"
                  />
                </div>
              </div>
            </section>
          </template>

          <p class="pt-[var(--space-2)] text-center text-[length:var(--text-xs)] text-ink-3">
            Ink &amp; Blades · 三国杀 DIY 社区
          </p>
        </template>
      </div>
    </div>
  </div>
</template>
