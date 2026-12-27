<script setup lang="ts">
import { onMounted } from 'vue';
import {
  Bookmark,
  BookOpen,
  Compass,
  Edit3,
  Hash,
  Layers,
  Sparkles,
  Users,
} from 'lucide-vue-next';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import { usePlazaStore, type PlazaChannel } from '@/stores/plaza';

const store = usePlazaStore();

const channels: Array<{ key: PlazaChannel; label: string }> = [
  { key: 'blog', label: '全站广场' },
  { key: 'featured', label: '精华' },
  { key: 'following', label: '关注动态' },
  { key: 'bookmarks', label: '我的收藏' },
  { key: 'columns', label: '作者专栏' },
];

const studioChannels: Array<{ key: PlazaChannel; label: string }> = [
  { key: 'library', label: '设计库' },
  { key: 'drafts', label: '草稿箱' },
  { key: 'interact', label: '每日一题与互动' },
];

onMounted(() => {
  if (!store.topics.length) {
    void store.loadTopics();
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- 广场导航标题栏（搜索、发帖与刷新统一收归右侧主栏顶部） -->
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
      <Compass class="size-4 shrink-0 text-accent" aria-hidden="true" />
      <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">广场频道</h1>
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
            :aria-current="store.channel === ch.key && !store.activeTopic ? 'page' : undefined"
            class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
            :class="
              store.channel === ch.key && !store.activeTopic
                ? 'bg-accent-soft text-accent font-semibold'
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

      <!-- 创作空间（设计库 / 草稿箱 / 每日一题与互动直接融入广场） -->
      <section class="space-y-[var(--space-1)]">
        <h2 class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] font-semibold text-ink-3">
          创作空间
        </h2>
        <div class="space-y-0.5">
          <button
            v-for="ch in studioChannels"
            :key="ch.key"
            type="button"
            :aria-current="store.channel === ch.key && !store.activeTopic ? 'page' : undefined"
            class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
            :class="
              store.channel === ch.key && !store.activeTopic
                ? 'bg-accent-soft text-accent font-semibold'
                : 'text-ink-1 hover:bg-subtle'
            "
            :data-testid="`plaza-channel-${ch.key}`"
            @click="store.selectChannel(ch.key)"
          >
            <Layers v-if="ch.key === 'library'" class="size-4 shrink-0" />
            <Edit3 v-else-if="ch.key === 'drafts'" class="size-4 shrink-0" />
            <Sparkles v-else class="size-4 shrink-0" />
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
        <ShimmerSkeleton
          v-if="store.loadingTopics && !store.topics.length"
          variant="topics"
          :count="6"
          label="正在加载热门话题"
        />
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
