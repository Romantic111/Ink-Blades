<script setup lang="ts">
/**
 * 移动端「发现 -> 赛事」二级分栏目录页
 * 清晰收纳三角D行动（概览 / 工作台 / 玩法指南 / 报名与队伍 / 赛事成绩）、自定义设计赛与历届荣誉殿堂。
 */
import {
  Archive,
  Award,
  BookOpen,
  Briefcase,
  ChevronRight,
  Flag,
  Megaphone,
  Users,
} from 'lucide-vue-next';
import type { ContestSection } from '@/components/contest/ContestSidebar.vue';

const emit = defineEmits<{
  select: [section: ContestSection];
}>();

const primaryItems: Array<{
  key: ContestSection;
  label: string;
  desc: string;
  icon: typeof Megaphone;
}> = [
  { key: 'overview', label: '赛事概览', desc: '公告、比赛日程与主办评委介绍', icon: Megaphone },
  { key: 'workstation', label: '赛事工作台', desc: '选手选格行动、投稿与评委阅卷', icon: Briefcase },
  { key: 'guide', label: '玩法指南', desc: '11 节规则细则、A1–K9 地图与干员', icon: BookOpen },
  { key: 'teams', label: '报名与队伍', desc: '队伍公示、我的队伍与报名管理', icon: Users },
  { key: 'results', label: '赛事成绩', desc: '天骄榜、物资榜、富豪榜与奖金', icon: Award },
];

const extraItems: Array<{
  key: ContestSection;
  label: string;
  desc: string;
  icon: typeof Flag;
}> = [
  { key: 'custom', label: '自定义设计赛', desc: '发起或参与社区自定义 DIY 赛事', icon: Flag },
  { key: 'other', label: '多届赛事与荣誉殿堂', desc: '历届赛事档案与高分殿堂作品', icon: Archive },
];
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-[var(--space-2)] py-[var(--space-2)] space-y-3"
    data-testid="mobile-contest-hub"
  >
    <div class="px-1 text-[length:var(--text-xs)] font-semibold text-ink-3">
      三角D行动
    </div>
    <section
      aria-label="三角D行动分栏"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        v-for="item in primaryItems"
        :key="item.key"
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        :data-testid="`mobile-contest-hub-${item.key}`"
        @click="emit('select', item.key)"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
            <component :is="item.icon" class="size-4.5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">{{ item.label }}</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">{{ item.desc }}</span>
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      </button>
    </section>

    <div class="px-1 text-[length:var(--text-xs)] font-semibold text-ink-3">
      更多赛事与殿堂
    </div>
    <section
      aria-label="更多赛事"
      class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-hairline shadow-sm"
    >
      <button
        v-for="item in extraItems"
        :key="item.key"
        type="button"
        class="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-subtle"
        :data-testid="`mobile-contest-hub-${item.key}`"
        @click="emit('select', item.key)"
      >
        <span class="flex min-w-0 items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-well text-accent">
            <component :is="item.icon" class="size-4.5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-[length:var(--text-base)] font-semibold text-ink-1">{{ item.label }}</span>
            <span class="block truncate text-[length:var(--text-xs)] text-ink-3">{{ item.desc }}</span>
          </span>
        </span>
        <ChevronRight class="size-4 shrink-0 text-ink-3" aria-hidden="true" />
      </button>
    </section>
  </div>
</template>
