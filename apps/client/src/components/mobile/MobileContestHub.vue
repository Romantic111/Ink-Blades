<script setup lang="ts">
/**
 * 移动端「发现 -> 赛事」二级分栏目录页（统一 MobileGroupList 规范）
 */
import {
  Archive,
  Award,
  BookOpen,
  Briefcase,
  Flag,
  Megaphone,
  Users,
} from 'lucide-vue-next';
import MobileGroupList, { type MobileListRow } from './MobileGroupList.vue';
import type { ContestSection } from '@/components/contest/ContestSidebar.vue';

const emit = defineEmits<{
  select: [section: ContestSection];
}>();

const primaryItems: MobileListRow[] = [
  { key: 'overview', label: '赛事概览', desc: '公告、比赛日程与主办评委介绍', icon: Megaphone, tone: 'soft', testId: 'mobile-contest-hub-overview' },
  { key: 'workstation', label: '赛事工作台', desc: '选手选格行动、投稿与评委阅卷', icon: Briefcase, tone: 'soft', testId: 'mobile-contest-hub-workstation' },
  { key: 'guide', label: '玩法指南', desc: '11 节规则细则、A1–K9 地图与干员', icon: BookOpen, tone: 'soft', testId: 'mobile-contest-hub-guide' },
  { key: 'teams', label: '报名与队伍', desc: '队伍公示、我的队伍与报名管理', icon: Users, tone: 'soft', testId: 'mobile-contest-hub-teams' },
  { key: 'results', label: '赛事成绩', desc: '天骄榜、物资榜、富豪榜与奖金', icon: Award, tone: 'soft', testId: 'mobile-contest-hub-results' },
];

const extraItems: MobileListRow[] = [
  { key: 'custom', label: '自定义设计赛', desc: '发起或参与社区自定义 DIY 赛事', icon: Flag, tone: 'subtle', testId: 'mobile-contest-hub-custom' },
  { key: 'other', label: '多届赛事与荣誉殿堂', desc: '历届赛事档案与高分殿堂作品', icon: Archive, tone: 'subtle', testId: 'mobile-contest-hub-other' },
];
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-3 py-3 space-y-3.5"
    data-testid="mobile-contest-hub"
  >
    <MobileGroupList
      title="三角D行动"
      aria-label="三角D行动分栏"
      :items="primaryItems"
      @select="emit('select', $event as ContestSection)"
    />

    <MobileGroupList
      title="更多赛事与殿堂"
      aria-label="更多赛事"
      :items="extraItems"
      @select="emit('select', $event as ContestSection)"
    />
  </div>
</template>
