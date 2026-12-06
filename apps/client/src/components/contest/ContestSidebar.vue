<script setup lang="ts">
import { ref } from 'vue';
import {
  Award,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Map as MapIcon,
  Megaphone,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-vue-next';

export type ContestSection =
  | 'workstation'
  | 'announcements'
  | 'signup'
  | 'team'
  | 'recruitment'
  | 'operators'
  | 'map'
  | 'rules'
  | 'people'
  | 'results'
  | 'other';

defineProps<{
  section: ContestSection;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
}>();

const sjdExpanded = ref(true);

const sjdItems: Array<{ key: ContestSection; label: string; sub: string }> = [
  { key: 'announcements', label: '赛事公告', sub: '日程与通知' },
  { key: 'signup', label: '比赛报名', sub: '单人 / 组队' },
  { key: 'team', label: '我的队伍', sub: '队伍管理' },
  { key: 'recruitment', label: '组队大厅', sub: '招募队友' },
  { key: 'operators', label: '干员介绍', sub: '4 名干员' },
  { key: 'map', label: '比赛地图', sub: 'A1–K9' },
  { key: 'rules', label: '规则细则', sub: '11 节完整规则' },
  { key: 'people', label: '赛事人员', sub: '主办与评委' },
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
      <!-- 置顶赛事工作台入口 -->
      <button
        type="button"
        data-testid="contest-nav-workstation"
        class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-colors cursor-pointer"
        :class="
          section === 'workstation'
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
        "
        @click="emit('update:section', 'workstation')"
      >
        <span class="flex items-center gap-2">
          <Briefcase class="size-4 shrink-0" />
          <span>
            <span class="block font-semibold text-[length:var(--text-sm)]">赛事工作台</span>
            <span class="block text-[length:var(--text-xs)] text-ink-3">行动 · 投稿 · 阅卷 · 总控</span>
          </span>
        </span>
      </button>

      <!-- 三角D行动分组 -->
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
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left transition-colors cursor-pointer"
            :class="
              section === item.key
                ? 'bg-accent-soft text-accent'
                : 'text-ink-1 hover:bg-subtle'
            "
            @click="emit('update:section', item.key)"
          >
            <span class="flex items-center gap-2 min-w-0">
              <Megaphone v-if="item.key === 'announcements'" class="size-4 shrink-0" />
              <ClipboardCheck v-else-if="item.key === 'signup'" class="size-4 shrink-0" />
              <Shield v-else-if="item.key === 'team'" class="size-4 shrink-0" />
              <Users v-else-if="item.key === 'recruitment'" class="size-4 shrink-0" />
              <Sparkles v-else-if="item.key === 'operators'" class="size-4 shrink-0" />
              <MapIcon v-else-if="item.key === 'map'" class="size-4 shrink-0" />
              <BookOpen v-else-if="item.key === 'rules'" class="size-4 shrink-0" />
              <UserCheck v-else-if="item.key === 'people'" class="size-4 shrink-0" />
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
