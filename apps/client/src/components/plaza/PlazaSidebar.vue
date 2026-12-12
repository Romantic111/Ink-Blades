<script setup lang="ts">
import { onMounted } from 'vue';
import {
  Bookmark,
  BookOpen,
  Compass,
  Hash,
  Plus,
  RefreshCw,
  Search,
  Users,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { usePlazaStore, type PlazaChannel } from '@/stores/plaza';

defineEmits<{
  openComposer: [];
}>();

const store = usePlazaStore();

const channels: Array<{ key: PlazaChannel; label: string }> = [
  { key: 'blog', label: '全站广场' },
  { key: 'featured', label: '精华' },
  { key: 'following', label: '关注动态' },
  { key: 'bookmarks', label: '我的收藏' },
  { key: 'columns', label: '作者专栏' },
];

function handleSearch(): void {
  void store.loadFeed();
}

onMounted(() => {
  if (!store.topics.length) {
    void store.loadTopics();
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- 顶部搜索 + 发帖按钮 -->
    <div class="flex items-center gap-[var(--space-1)] border-b border-line p-[var(--space-2)]">
      <form class="relative flex-1" @submit.prevent="handleSearch">
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <input
          v-model="store.searchQuery"
          type="search"
          placeholder="搜索动态、作者、专栏..."
          class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          @search="handleSearch"
        />
      </form>
      <AppButton
        size="sm"
        aria-label="发布动态"
        title="发布动态"
        data-testid="sidebar-open-composer-btn"
        @click="$emit('openComposer')"
      >
        <Plus class="size-4" />
      </AppButton>
      <AppButton
        variant="ghost"
        size="sm"
        aria-label="刷新广场"
        :loading="store.loadingFeed"
        @click="store.loadFeed(); store.loadTopics()"
      >
        <RefreshCw class="size-4" />
      </AppButton>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-3)]">
      <!-- 广场频道 -->
      <section class="space-y-[var(--space-1)]">
        <h2 class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] font-semibold text-ink-3">
          内容频道
        </h2>
        <div class="space-y-0.5">
          <button
            v-for="ch in channels"
            :key="ch.key"
            type="button"
            class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
            :class="
              store.channel === ch.key && !store.activeTopic
                ? 'bg-accent-soft text-accent'
                : 'text-ink-1 hover:bg-subtle'
            "
            @click="store.selectChannel(ch.key)"
          >
            <Compass v-if="ch.key === 'blog'" class="size-4 shrink-0" />
            <Users v-else-if="ch.key === 'following'" class="size-4 shrink-0" />
            <Bookmark v-else-if="ch.key === 'bookmarks'" class="size-4 shrink-0" />
            <BookOpen v-else class="size-4 shrink-0" />
            <span>{{ ch.label }}</span>
          </button>
        </div>
      </section>

      <!-- 热门话题 -->
      <section class="space-y-[var(--space-1)]">
        <div class="flex items-center justify-between px-[var(--space-1)]">
          <h2 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-3">
            热门话题
          </h2>
          <button
            v-if="store.activeTopic"
            type="button"
            class="text-[length:var(--text-xs)] text-accent hover:underline cursor-pointer"
            @click="store.selectTopic(null)"
          >
            清除筛选
          </button>
        </div>
        <p v-if="store.loadingTopics && !store.topics.length" class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
          加载话题中...
        </p>
        <p v-else-if="!store.topics.length" class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
          发帖带 #话题# 就能建话题
        </p>
        <div v-else class="space-y-0.5">
          <button
            v-for="topic in store.topics"
            :key="topic.id"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] transition-colors cursor-pointer"
            :class="
              store.activeTopic === topic.name
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
            "
            :data-testid="`topic-filter-${topic.name}`"
            @click="store.selectTopic(topic.name)"
          >
            <span class="flex min-w-0 items-center gap-1.5">
              <Hash class="size-3.5 shrink-0 text-accent" />
              <span class="truncate">{{ topic.name }}</span>
            </span>
            <AppBadge variant="neutral" :label="String(topic.postCount)" />
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
