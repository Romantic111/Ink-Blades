<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import {
  Archive,
  Award,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Megaphone,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { ContestSeason } from '@/api/schemas';

export type ContestSection =
  | 'overview'
  | 'workstation'
  | 'guide'
  | 'teams'
  | 'results'
  | 'custom'
  | 'other';

const props = defineProps<{
  section: ContestSection;
  seasonId?: number | null;
  seasonsVersion?: number;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
  'update:seasonId': [value: number];
}>();

const sjdExpanded = ref(true);
const seasons = ref<ContestSeason[]>([]);

function onSeasonSelect(event: Event): void {
  const nextId = Number((event.target as HTMLSelectElement).value);
  emit('update:seasonId', nextId);
  const picked = seasons.value.find((s) => s.id === nextId);
  if (picked && picked.slug !== 's1-sjd-action') {
    emit('update:section', 'other');
  }
}

async function loadSeasons(): Promise<void> {
  try {
    const res = await platformApi.getSeasons();
    seasons.value = res.seasons;
  } catch {
    // 忽略加载失败
  }
}

watch(
  () => props.seasonsVersion,
  () => {
    void loadSeasons();
  }
);

onMounted(() => {
  void loadSeasons();
});

const sjdItems: Array<{ key: Exclude<ContestSection, 'other' | 'custom'>; label: string; sub: string }> = [
  { key: 'overview', label: '赛事概览', sub: '公告与人员' },
  { key: 'workstation', label: '赛事工作台', sub: '行动 · 投稿 · 阅卷' },
  { key: 'guide', label: '玩法指南', sub: '规则 · 地图 · 干员' },
  { key: 'teams', label: '报名与队伍', sub: '公示 · 队伍 · 报名' },
  { key: 'results', label: '赛事成绩', sub: '实时榜 · 奖金' },
];
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
      <Trophy class="size-4 shrink-0 text-accent" aria-hidden="true" />
      <h1 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">赛事中心</h1>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-2)]">
      <!-- 届数切换器（置于导航流顶部，与全站 h-14 顶栏水平线精准对齐） -->
      <div v-if="seasons.length" class="pb-0.5">
        <select
          :value="seasonId ?? seasons[0]?.id"
          aria-label="切换赛事届数"
          data-testid="contest-season-switcher"
          class="h-8 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          @change="onSeasonSelect"
        >
          <option v-for="s in seasons" :key="s.id" :value="s.id">
            {{ s.name }}
          </option>
        </select>
      </div>

      <!-- 三角D行动（5 项核心主流程导航） -->
      <div class="space-y-1">
        <button
          type="button"
          class="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1 text-left text-[length:var(--text-xs)] font-semibold text-ink-2 hover:bg-subtle cursor-pointer"
          @click="sjdExpanded = !sjdExpanded"
        >
          <span>三角D行动</span>
          <ChevronDown v-if="sjdExpanded" class="size-4" />
          <ChevronRight v-else class="size-4" />
        </button>

        <div v-if="sjdExpanded" class="space-y-0.5 pl-1">
          <button
            v-for="item in sjdItems"
            :key="item.key"
            type="button"
            :aria-current="section === item.key ? 'page' : undefined"
            :data-testid="`contest-nav-${item.key}`"
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer"
            :class="
              section === item.key
                ? 'bg-accent-soft text-accent font-semibold'
                : 'text-ink-1 hover:bg-subtle'
            "
            @click="emit('update:section', item.key)"
          >
            <span class="flex items-center gap-2 min-w-0">
              <Megaphone v-if="item.key === 'overview'" class="size-4 shrink-0" />
              <Briefcase v-else-if="item.key === 'workstation'" class="size-4 shrink-0" />
              <BookOpen v-else-if="item.key === 'guide'" class="size-4 shrink-0" />
              <Users v-else-if="item.key === 'teams'" class="size-4 shrink-0" />
              <Award v-else class="size-4 shrink-0" />
              <span class="truncate text-[length:var(--text-sm)] font-medium">{{ item.label }}</span>
            </span>
            <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3">{{ item.sub }}</span>
          </button>
        </div>
      </div>

      <!-- 自定义设计赛（独立单人公开赛） -->
      <button
        type="button"
        :aria-current="section === 'custom' ? 'page' : undefined"
        data-testid="contest-nav-custom"
        class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer"
        :class="
          section === 'custom'
            ? 'bg-accent-soft text-accent font-semibold'
            : 'text-ink-1 hover:bg-subtle'
        "
        @click="emit('update:section', 'custom')"
      >
        <span class="flex items-center gap-2 min-w-0">
          <Sparkles class="size-4 shrink-0" />
          <span class="truncate text-[length:var(--text-sm)] font-medium">自定义设计赛</span>
        </span>
        <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3">发起 · 参赛</span>
      </button>

      <!-- 多届赛事与历届档案馆 -->
      <button
        type="button"
        :aria-current="section === 'other' ? 'page' : undefined"
        data-testid="contest-nav-other"
        class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer"
        :class="
          section === 'other'
            ? 'bg-accent-soft text-accent font-semibold'
            : 'text-ink-2 hover:bg-subtle'
        "
        @click="emit('update:section', 'other')"
      >
        <span class="flex items-center gap-2 min-w-0">
          <Archive class="size-4 shrink-0" />
          <span class="truncate text-[length:var(--text-sm)] font-medium">多届赛事与档案</span>
        </span>
        <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3">历届殿堂</span>
      </button>
    </div>
  </div>
</template>
