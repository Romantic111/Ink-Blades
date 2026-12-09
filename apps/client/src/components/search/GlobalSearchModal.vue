<script setup lang="ts">
/**
 * 全站统一搜索弹窗：跨用户、帖子、专栏、聊天记录与 DIY 武将作品，支持话题/势力/赛事届数筛选
 */
import { ref, watch } from 'vue';
import { BookOpen, Compass, Hash, MessageSquare, Search, Sparkles, Trophy, User, X } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { GlobalSearchResponse } from '@/api/schemas';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
  openUserPortfolio: [uid: number];
  openPost: [postId: number];
  openTopic: [topic: string];
  openColumn: [columnId: number];
  openChat: [payload: { scope: 'public' | 'group' | 'dm'; targetId: number; msgId: number }];
}>();

type SearchTab = 'all' | 'users' | 'posts' | 'columns' | 'chat' | 'works';

const query = ref('');
const activeType = ref<SearchTab>('all');
const selectedTopic = ref('');
const selectedFaction = ref('');
const selectedSeason = ref('');
const loading = ref(false);
const result = ref<GlobalSearchResponse | null>(null);

const tabs: Array<{ key: SearchTab; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'users', label: '用户' },
  { key: 'posts', label: '广场动态' },
  { key: 'columns', label: '专栏' },
  { key: 'chat', label: '聊天记录' },
  { key: 'works', label: 'DIY 武将' },
];

const factions = ['魏', '蜀', '吴', '群', '神', '晋'];

async function runSearch(): Promise<void> {
  if (!props.open) return;
  loading.value = true;
  try {
    result.value = await platformApi.globalSearch({
      q: query.value.trim(),
      type: activeType.value,
      topic: selectedTopic.value || undefined,
      faction: selectedFaction.value || undefined,
      season: selectedSeason.value || undefined,
    });
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, activeType.value, selectedTopic.value, selectedFaction.value, selectedSeason.value] as const,
  ([isOpen]) => {
    if (isOpen) {
      void runSearch();
    }
  },
  { immediate: true }
);
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-40 flex items-start justify-center bg-ink-1/45 p-[var(--space-2)] pt-[max(var(--space-3),calc(var(--space-2)+env(safe-area-inset-top)))] sm:pt-16"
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
          v-model="query"
          type="search"
          autofocus
          placeholder="搜索用户 / 帖子 / 专栏 / 聊天记录 / DIY 武将..."
          data-testid="global-search-input"
          class="h-9 flex-1 bg-transparent text-[length:var(--text-base)] text-ink-1 placeholder:text-ink-3 focus:outline-none"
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
        <div class="flex items-center gap-1 overflow-x-auto">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            class="shrink-0 cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
            :class="activeType === tab.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-subtle'"
            :data-testid="`global-search-tab-${tab.key}`"
            @click="activeType = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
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

          <template v-if="result?.filters.topics.length">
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

      <!-- 搜索结果 -->
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-3)]" data-testid="global-search-results">
        <p v-if="loading && !result" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
          搜索中...
        </p>

        <template v-else-if="result">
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
