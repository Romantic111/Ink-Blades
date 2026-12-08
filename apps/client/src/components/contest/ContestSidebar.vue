<script setup lang="ts">
import { ref } from 'vue';
import {
  Award,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Megaphone,
  Trophy,
  Users,
} from 'lucide-vue-next';

export type ContestSection =
  | 'overview'
  | 'workstation'
  | 'guide'
  | 'teams'
  | 'results'
  | 'other';

defineProps<{
  section: ContestSection;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
}>();

const sjdExpanded = ref(true);

const sjdItems: Array<{ key: Exclude<ContestSection, 'other'>; label: string; sub: string }> = [
  { key: 'overview', label: '赛事概览', sub: '公告与人员' },
  { key: 'workstation', label: '赛事工作台', sub: '行动 · 投稿 · 阅卷' },
  { key: 'guide', label: '玩法指南', sub: '规则 · 地图 · 干员' },
  { key: 'teams', label: '报名与队伍', sub: '公示 · 队伍 · 报名' },
  { key: 'results', label: '赛事成绩', sub: '榜单与奖金' },
];
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-2 text-[length:var(--text-md)] font-bold text-ink-1">
        <Trophy class="size-4 text-accent" />
        <span>赛事中心</span>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-2)]">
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
            :data-testid="`contest-nav-${item.key}`"
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer"
            :class="
              section === item.key
                ? 'bg-accent-soft text-accent'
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

      <!-- 其他赛事占位 -->
      <button
        type="button"
        data-testid="contest-nav-other"
        class="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer"
        :class="
          section === 'other'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-2 hover:bg-subtle'
        "
        @click="emit('update:section', 'other')"
      >
        <span class="text-[length:var(--text-sm)] font-medium">其他赛事</span>
        <span class="text-[length:var(--text-xs)] text-ink-3">敬请期待</span>
      </button>
    </div>
  </div>
</template>
