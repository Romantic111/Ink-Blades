<script setup lang="ts">
/**
 * 全站统一搜索与 Ctrl+K 快捷命令面板：
 * 支持跨用户、帖子、专栏、聊天记录与 DIY 武将检索，以及键盘直达页面/切换风格与明暗主题。
 */
import { computed, nextTick, ref, watch } from 'vue';
import {
  BookOpen,
  Camera,
  Command,
  Compass,
  Hash,
  MessageSquare,
  Moon,
  Palette,
  PenTool,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { GlobalSearchResponse } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import { useThemeStore } from '@/stores/theme';

export type CommandNavTarget = 'messages' | 'contest' | 'studio' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
  navigate: [tab: CommandNavTarget];
  openUserPortfolio: [uid: number];
  openPost: [postId: number];
  openTopic: [topic: string];
  openColumn: [columnId: number];
  openChat: [payload: { scope: 'public' | 'group' | 'dm'; targetId: number; msgId: number }];
}>();

const theme = useThemeStore();
const inputRef = ref<HTMLInputElement | null>(null);
const activeCmdIndex = ref(-1);

interface QuickCommand {
  id: string;
  label: string;
  group: '外观' | '前往';
  keywords: string;
  badge?: string;
  icon: 'glass' | 'ink' | 'dark' | 'light' | 'messages' | 'contest' | 'studio' | 'plaza' | 'moments' | 'contacts' | 'me' | 'settings';
  run: () => void;
}

const allCommands = computed<QuickCommand[]>(() => [
  {
    id: 'style-glass',
    label: '切换界面风格：霜琉璃 · 液态玻璃',
    group: '外观',
    keywords: '风格 界面 霜琉璃 液态玻璃 玻璃拟态 glass ui style',
    badge: theme.uiStyle === 'glass' ? '当前' : '新风格',
    icon: 'glass',
    run: () => {
      void theme.setUiStyle('glass');
    },
  },
  {
    id: 'style-ink',
    label: '切换界面风格：墨刃默认',
    group: '外观',
    keywords: '风格 界面 墨刃 默认 宣纸 ink ui style',
    badge: theme.uiStyle === 'ink' ? '当前' : undefined,
    icon: 'ink',
    run: () => {
      void theme.setUiStyle('ink');
    },
  },
  {
    id: 'theme-dark',
    label: '切换暗色模式',
    group: '外观',
    keywords: '暗色 深色 夜间 dark theme',
    badge: theme.preference === 'dark' ? '当前' : undefined,
    icon: 'dark',
    run: () => {
      void theme.setPreference('dark');
    },
  },
  {
    id: 'theme-light',
    label: '切换浅色模式',
    group: '外观',
    keywords: '浅色 日间 亮色 light theme',
    badge: theme.preference === 'light' ? '当前' : undefined,
    icon: 'light',
    run: () => {
      void theme.setPreference('light');
    },
  },
  {
    id: 'nav-messages',
    label: '前往消息聊天',
    group: '前往',
    keywords: '消息 聊天 群聊 私聊 messages chat',
    badge: 'Alt+1',
    icon: 'messages',
    run: () => emit('navigate', 'messages'),
  },
  {
    id: 'nav-contest',
    label: '前往赛事中心与荣誉殿堂',
    group: '前往',
    keywords: '赛事 荣誉殿堂 排行榜 三角D 旌旗 contest',
    badge: 'Alt+2',
    icon: 'contest',
    run: () => emit('navigate', 'contest'),
  },
  {
    id: 'nav-studio',
    label: '前往设计工坊（制卡编辑器）',
    group: '前往',
    keywords: '设计工坊 制卡 卡牌 模板 编辑器 studio',
    badge: 'Alt+3',
    icon: 'studio',
    run: () => emit('navigate', 'studio'),
  },
  {
    id: 'nav-plaza',
    label: '前往设计广场',
    group: '前往',
    keywords: '广场 帖子 动态 专栏 设计库 plaza',
    badge: 'Alt+4',
    icon: 'plaza',
    run: () => emit('navigate', 'plaza'),
  },
  {
    id: 'nav-moments',
    label: '前往好友朋友圈',
    group: '前往',
    keywords: '朋友圈 动态 好友 moments',
    badge: 'Alt+5',
    icon: 'moments',
    run: () => emit('navigate', 'moments'),
  },
  {
    id: 'nav-contacts',
    label: '前往通讯录与好友申请',
    group: '前往',
    keywords: '通讯录 好友 申请 群聊 contacts',
    badge: 'Alt+6',
    icon: 'contacts',
    run: () => emit('navigate', 'contacts'),
  },
  {
    id: 'nav-me',
    label: '前往我的主页与勋章墙',
    group: '前往',
    keywords: '我的 主页 勋章 作品集 资料 me profile',
    badge: 'Alt+7',
    icon: 'me',
    run: () => emit('navigate', 'me'),
  },
  {
    id: 'nav-settings',
    label: '打开系统设置',
    group: '前往',
    keywords: '设置 外观 字体 缓存 快捷键 settings',
    badge: 'Alt+,',
    icon: 'settings',
    run: () => emit('navigate', 'settings'),
  },
]);

const isCommandPrefix = computed(() => query.value.trim().startsWith('>'));

const matchedCommands = computed<QuickCommand[]>(() => {
  const raw = query.value.trim();
  const term = raw.replace(/^>\s*/, '').toLowerCase();
  if (!raw) {
    // 空输入时默认展示最常用的 6 条快捷命令，打开 Ctrl+K 即刻可用
    return allCommands.value.slice(0, 6);
  }
  if (isCommandPrefix.value && !term) {
    return allCommands.value;
  }
  return allCommands.value.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(term) ||
      cmd.keywords.toLowerCase().includes(term),
  );
});

function executeCommand(cmd: QuickCommand): void {
  cmd.run();
  emit('close');
}

function handleInputKeydown(event: KeyboardEvent): void {
  const cmds = matchedCommands.value;
  if (event.key === 'Escape') {
    event.preventDefault();
    emit('close');
    return;
  }
  if (!cmds.length) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    activeCmdIndex.value = (activeCmdIndex.value + 1) % cmds.length;
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    activeCmdIndex.value = activeCmdIndex.value <= 0 ? cmds.length - 1 : activeCmdIndex.value - 1;
  } else if (event.key === 'Enter' && (activeCmdIndex.value >= 0 || isCommandPrefix.value)) {
    const target = cmds[Math.max(0, activeCmdIndex.value)];
    if (target) {
      event.preventDefault();
      executeCommand(target);
    }
  }
}

type SearchTab = 'all' | 'users' | 'posts' | 'columns' | 'chat' | 'works';

const query = ref('');
const activeType = ref<SearchTab>('all');
const selectedTopic = ref('');
const selectedFaction = ref('');
const selectedSeason = ref('');
const loading = ref(false);
const result = ref<GlobalSearchResponse | null>(null);

const tabs: Array<SegmentedTabItem & { key: SearchTab }> = [
  { key: 'all', label: '全部', testId: 'global-search-tab-all' },
  { key: 'users', label: '用户', testId: 'global-search-tab-users' },
  { key: 'posts', label: '广场动态', testId: 'global-search-tab-posts' },
  { key: 'columns', label: '专栏', testId: 'global-search-tab-columns' },
  { key: 'chat', label: '聊天记录', testId: 'global-search-tab-chat' },
  { key: 'works', label: 'DIY 武将', testId: 'global-search-tab-works' },
];

function handleSearchTabSelect(key: string): void {
  activeType.value = key as SearchTab;
}

const factions = ['魏', '蜀', '吴', '群', '神', '晋'];

async function runSearch(): Promise<void> {
  if (!props.open) return;
  loading.value = true;
  try {
    result.value = await platformApi.globalSearch({
      q: query.value.trim(),
      type: activeType.value,
      topic: activeType.value === 'posts' ? selectedTopic.value || undefined : undefined,
      faction: ['works', 'posts'].includes(activeType.value) ? selectedFaction.value || undefined : undefined,
      season: ['works', 'posts'].includes(activeType.value) ? selectedSeason.value || undefined : undefined,
    });
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, activeType.value, selectedTopic.value, selectedFaction.value, selectedSeason.value] as const,
  ([isOpen]) => {
    if (isOpen) {
      activeCmdIndex.value = -1;
      void nextTick(() => inputRef.value?.focus());
      if (!isCommandPrefix.value) {
        void runSearch();
      }
    }
  },
  { immediate: true }
);

watch(query, () => {
  activeCmdIndex.value = isCommandPrefix.value ? 0 : -1;
});
</script>

<template>
  <div
    v-if="open"
    class="community-sheet fixed inset-0 z-40 flex items-start justify-center bg-ink-1/45 p-[var(--space-2)] pt-[max(var(--space-3),calc(var(--space-2)+env(safe-area-inset-top)))] sm:pt-16"
    role="dialog"
    aria-modal="true"
    aria-label="全站统一搜索"
    data-testid="global-search-modal"
    @click.self="emit('close')"
  >
    <div class="flex max-h-[82dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-lg">
      <!-- 搜索框 -->
      <form class="flex shrink-0 items-center gap-2 border-b border-line p-[var(--space-2)]" @submit.prevent="runSearch">
        <Search class="size-4 shrink-0 text-accent" />
        <input
          ref="inputRef"
          v-model="query"
          type="search"
          autofocus
          placeholder="搜索用户 / 帖子 / 武将，或输入 > 执行快捷命令（↑↓ 选择，Enter 执行）..."
          data-testid="global-search-input"
          class="h-9 flex-1 bg-transparent text-[length:var(--text-base)] text-ink-1 placeholder:text-ink-3 focus:outline-none"
          @keydown="handleInputKeydown"
        />
        <AppButton type="submit" size="sm" :loading="loading" data-testid="global-search-submit">
          搜索
        </AppButton>
        <button
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
          aria-label="关闭搜索"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </form>

      <!-- 类型 Tab 与筛选芯片 -->
      <div class="shrink-0 space-y-2 border-b border-line bg-canvas px-[var(--space-2)] py-2">
        <SlidingSegmentedTabs
          :model-value="activeType"
          :items="tabs"
          size="sm"
          scrollable
          aria-label="切换搜索分类"
          @update:model-value="handleSearchTabSelect"
        />

        <div v-if="activeType === 'works' || activeType === 'posts'" class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
          <span class="text-ink-3">势力：</span>
          <button
            v-for="fac in factions"
            :key="fac"
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 transition-colors"
            :class="
              selectedFaction === fac
                ? 'border-accent bg-accent-soft text-accent font-semibold'
                : 'border-line bg-surface text-ink-2 hover:bg-subtle'
            "
            :data-testid="`global-search-faction-${fac}`"
            @click="selectedFaction = selectedFaction === fac ? '' : fac"
          >
            {{ fac }}
          </button>

          <template v-if="activeType === 'posts' && result?.filters.topics.length">
            <span class="ml-2 text-ink-3">话题：</span>
            <button
              v-for="topic in result.filters.topics.slice(0, 6)"
              :key="topic"
              type="button"
              class="inline-flex cursor-pointer items-center gap-0.5 rounded-[var(--radius-sm)] border px-2 py-0.5 transition-colors"
              :class="
                selectedTopic === topic
                  ? 'border-accent bg-accent-soft text-accent font-semibold'
                  : 'border-line bg-surface text-ink-2 hover:bg-subtle'
              "
              @click="selectedTopic = selectedTopic === topic ? '' : topic"
            >
              <Hash class="size-3" />
              <span>{{ topic }}</span>
            </button>
          </template>

          <template v-if="result?.filters.seasons.length">
            <span class="ml-2 text-ink-3">届数：</span>
            <select
              v-model="selectedSeason"
              aria-label="按赛事届数筛选"
              class="h-7 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
            >
              <option value="">全部赛事</option>
              <option v-for="s in result.filters.seasons" :key="s" :value="s">{{ s }}</option>
            </select>
          </template>
        </div>
      </div>

      <!-- 搜索结果与快捷命令面板 -->
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-3)]" data-testid="global-search-results">
        <!-- 快捷命令区（空输入、输入 > 或命中命令关键词时展示，支持方向键直达） -->
        <section v-if="matchedCommands.length" class="space-y-1.5" data-testid="command-palette-section">
          <div class="flex items-center justify-between gap-2">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <Command class="size-3.5 text-accent" />
              <span>快捷命令（↑↓ 选择 · Enter 直达）</span>
            </h3>
            <span class="text-[11px] text-ink-3 font-[family-name:var(--font-mono)]">Ctrl+K</span>
          </div>
          <div class="grid gap-1 sm:grid-cols-2">
            <button
              v-for="(cmd, idx) in matchedCommands"
              :key="cmd.id"
              type="button"
              class="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left text-[length:var(--text-xs)] transition-colors"
              :class="
                activeCmdIndex === idx
                  ? 'border-accent bg-accent-soft text-accent font-semibold'
                  : 'border-hairline bg-canvas text-ink-1 hover:border-accent/60 hover:bg-subtle'
              "
              :data-testid="`command-item-${cmd.id}`"
              @mouseenter="activeCmdIndex = idx"
              @click="executeCommand(cmd)"
            >
              <span class="flex min-w-0 items-center gap-2">
                <Sparkles v-if="cmd.icon === 'glass'" class="size-3.5 shrink-0 text-accent" />
                <Palette v-else-if="cmd.icon === 'ink'" class="size-3.5 shrink-0 text-ink-2" />
                <Moon v-else-if="cmd.icon === 'dark'" class="size-3.5 shrink-0 text-accent" />
                <Sun v-else-if="cmd.icon === 'light'" class="size-3.5 shrink-0 text-accent" />
                <MessageSquare v-else-if="cmd.icon === 'messages'" class="size-3.5 shrink-0 text-ink-2" />
                <Trophy v-else-if="cmd.icon === 'contest'" class="size-3.5 shrink-0 text-accent" />
                <PenTool v-else-if="cmd.icon === 'studio'" class="size-3.5 shrink-0 text-accent" />
                <Compass v-else-if="cmd.icon === 'plaza'" class="size-3.5 shrink-0 text-ink-2" />
                <Camera v-else-if="cmd.icon === 'moments'" class="size-3.5 shrink-0 text-ink-2" />
                <Users v-else-if="cmd.icon === 'contacts'" class="size-3.5 shrink-0 text-ink-2" />
                <User v-else-if="cmd.icon === 'me'" class="size-3.5 shrink-0 text-ink-2" />
                <Settings v-else class="size-3.5 shrink-0 text-ink-2" />
                <span class="truncate">{{ cmd.label }}</span>
              </span>
              <span
                v-if="cmd.badge"
                class="shrink-0 rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent"
              >
                {{ cmd.badge }}
              </span>
            </button>
          </div>
        </section>

        <ShimmerSkeleton
          v-if="!isCommandPrefix && loading && !result"
          variant="rows"
          :count="4"
          compact
          label="正在搜索全站内容"
        />

        <template v-else-if="!isCommandPrefix && result">
          <p
            v-if="
              !result.users.length &&
              !result.works.length &&
              !result.posts.length &&
              !result.columns.length &&
              !result.chat.length
            "
            class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
          >
            没有找到匹配结果，换个关键词或筛选条件试试
          </p>

          <!-- 用户结果 -->
          <section v-if="result.users.length" class="space-y-1.5">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <User class="size-3.5 text-accent" />
              <span>社区用户（{{ result.users.length }}）</span>
            </h3>
            <div class="grid gap-1.5 sm:grid-cols-2">
              <button
                v-for="u in result.users"
                :key="u.uid"
                type="button"
                class="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-canvas p-2 text-left hover:border-accent"
                @click="
                  emit('openUserPortfolio', u.uid);
                  emit('close');
                "
              >
                <div class="flex min-w-0 items-center gap-2">
                  <AppAvatar
                    size="sm"
                    :src="u.hasAvatar ? `/api/platform/avatar/${u.uid}` : null"
                    :has-image="u.hasAvatar"
                    :name="u.nickname"
                  />
                  <div class="min-w-0">
                    <div class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">{{ u.nickname }}</div>
                    <div class="text-[11px] text-ink-3">UID #{{ u.uid }} · Lv{{ u.level }}</div>
                  </div>
                </div>
                <span class="shrink-0 text-[11px] text-accent">看作品集</span>
              </button>
            </div>
          </section>

          <!-- DIY 武将作品 -->
          <section v-if="result.works.length" class="space-y-1.5">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <Sparkles class="size-3.5 text-accent" />
              <span>DIY 武将作品（{{ result.works.length }}）</span>
            </h3>
            <div class="space-y-1.5">
              <button
                v-for="w in result.works"
                :key="w.id"
                type="button"
                class="flex w-full cursor-pointer items-start justify-between gap-3 rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-left hover:border-accent"
                @click="
                  emit('openUserPortfolio', w.authorUid);
                  emit('close');
                "
              >
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <AppBadge variant="accent" :label="w.faction" />
                    <span class="text-[length:var(--text-sm)] font-semibold text-ink-1">
                      {{ w.title }} · {{ w.generalName }}
                    </span>
                    <span class="text-[11px] text-ink-3">{{ w.hp }} 体力</span>
                  </div>
                  <p class="m-0 line-clamp-2 text-[length:var(--text-xs)] text-ink-2">{{ w.skills }}</p>
                  <div class="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                    <span>作者：{{ w.authorName }}</span>
                    <span v-if="w.seasonLabel" class="inline-flex items-center gap-0.5 text-accent">
                      <Trophy class="size-3" />
                      {{ w.seasonLabel }}
                    </span>
                  </div>
                </div>
              </button>
            </div>
          </section>

          <!-- 广场动态 -->
          <section v-if="result.posts.length" class="space-y-1.5">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <Compass class="size-3.5 text-accent" />
              <span>动态内容（{{ result.posts.length }}）</span>
            </h3>
            <div class="space-y-1.5">
              <button
                v-for="p in result.posts"
                :key="p.id"
                type="button"
                class="block w-full cursor-pointer rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-left hover:border-accent"
                @click="
                  emit('openPost', p.id);
                  emit('close');
                "
              >
                <div class="flex items-center justify-between text-[11px] text-ink-3">
                  <span class="font-medium text-ink-2">{{ p.nickname }}</span>
                  <span>{{ p.scope === 'friends' ? '朋友圈' : '公开广场' }}</span>
                </div>
                <p class="m-0 mt-1 line-clamp-2 text-[length:var(--text-xs)] text-ink-1">{{ p.body }}</p>
              </button>
            </div>
          </section>

          <!-- 专栏 -->
          <section v-if="result.columns.length" class="space-y-1.5">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <BookOpen class="size-3.5 text-accent" />
              <span>作者专栏（{{ result.columns.length }}）</span>
            </h3>
            <div class="grid gap-1.5 sm:grid-cols-2">
              <button
                v-for="c in result.columns"
                :key="c.id"
                type="button"
                class="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-left hover:border-accent"
                @click="
                  emit('openColumn', c.id);
                  emit('close');
                "
              >
                <div class="truncate text-[length:var(--text-sm)] font-semibold text-ink-1">{{ c.title }}</div>
                <div class="text-[11px] text-ink-3">{{ c.authorName }} · {{ c.articleCount }} 篇文章</div>
              </button>
            </div>
          </section>

          <!-- 聊天记录 -->
          <section v-if="result.chat.length" class="space-y-1.5">
            <h3 class="m-0 flex items-center gap-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
              <MessageSquare class="size-3.5 text-accent" />
              <span>聊天记录（{{ result.chat.length }}）</span>
            </h3>
            <div class="space-y-1.5">
              <button
                v-for="m in result.chat"
                :key="`${m.scope}-${m.targetId}-${m.id}`"
                type="button"
                class="block w-full cursor-pointer rounded-[var(--radius-sm)] border border-line bg-canvas p-2 text-left hover:border-accent"
                @click="
                  emit('openChat', { scope: m.scope, targetId: m.targetId, msgId: m.id });
                  emit('close');
                "
              >
                <div class="flex items-center justify-between text-[11px] text-ink-3">
                  <span>{{ m.targetLabel }} · {{ m.sender }}</span>
                </div>
                <p class="m-0 mt-0.5 truncate text-[length:var(--text-xs)] text-ink-1">{{ m.body }}</p>
              </button>
            </div>
          </section>
        </template>
      </div>
    </div>
  </div>
</template>
