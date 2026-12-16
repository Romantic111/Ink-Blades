<script setup lang="ts">
import { ref } from 'vue';
import MeTeamPanel from '@/components/me/MeTeamPanel.vue';
import ContestAnnouncementsPanel from './ContestAnnouncementsPanel.vue';
import ContestArchivePanel from './ContestArchivePanel.vue';
import ContestMapPanel from './ContestMapPanel.vue';
import ContestOperatorsPanel from './ContestOperatorsPanel.vue';
import ContestPeoplePanel from './ContestPeoplePanel.vue';
import ContestTeamPublicationPanel from './ContestTeamPublicationPanel.vue';
import CustomEvents from './CustomEvents.vue';
import ReplayPanel from './ReplayPanel.vue';
import ContestResultsPanel from './ContestResultsPanel.vue';
import ContestRulesPanel from './ContestRulesPanel.vue';
import type { ContestSection } from './ContestSidebar.vue';
import ContestSignupPanel from './ContestSignupPanel.vue';
import ContestWorkstationPanel from './ContestWorkstationPanel.vue';

type ContestNavTarget =
  | ContestSection
  | 'announcements'
  | 'people'
  | 'rules'
  | 'map'
  | 'operators'
  | 'signup'
  | 'team'
  | 'recruitment';

type GuideSubTab = 'rules' | 'map' | 'operators';
type TeamsSubTab = 'publication' | 'mine' | 'signup';

defineProps<{
  section: ContestSection;
  seasonId?: number | null;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
  'update:seasonId': [value: number];
  seasonsChanged: [];
}>();

const guideSubTab = ref<GuideSubTab>('rules');
const teamsSubTab = ref<TeamsSubTab>(
  Date.now() < Date.parse('2026-12-07T00:00:00+08:00') ? 'signup' : 'publication'
);

const mobileTabs: Array<{ key: Exclude<ContestSection, 'other'>; label: string }> = [
  { key: 'overview', label: '概览' },
  { key: 'workstation', label: '工作台' },
  { key: 'guide', label: '指南' },
  { key: 'teams', label: '队伍' },
  { key: 'results', label: '成绩' },
];

const guideTabs: Array<{ key: GuideSubTab; label: string }> = [
  { key: 'rules', label: '规则细则' },
  { key: 'map', label: '比赛地图' },
  { key: 'operators', label: '干员介绍' },
];

const teamsTabs: Array<{ key: TeamsSubTab; label: string }> = [
  { key: 'publication', label: '队伍公示' },
  { key: 'mine', label: '我的队伍' },
  { key: 'signup', label: '比赛报名' },
];

function navigateSection(target: ContestNavTarget): void {
  if (target === 'overview' || target === 'announcements' || target === 'people') {
    emit('update:section', 'overview');
    return;
  }
  if (target === 'workstation' || target === 'guide' || target === 'teams' || target === 'results' || target === 'other') {
    emit('update:section', target);
    return;
  }
  if (target === 'rules' || target === 'map' || target === 'operators') {
    guideSubTab.value = target;
    emit('update:section', 'guide');
    return;
  }
  if (target === 'recruitment') {
    teamsSubTab.value = 'publication';
    emit('update:section', 'teams');
    return;
  }
  if (target === 'team') {
    teamsSubTab.value = 'mine';
    emit('update:section', 'teams');
    return;
  }
  if (target === 'signup') {
    teamsSubTab.value = 'signup';
    emit('update:section', 'teams');
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 移动端历届档案快捷入口（Vermilion Trace 朱砂活点指示 + 细线分割） -->
    <div class="flex md:hidden shrink-0 items-center justify-between border-b border-hairline bg-canvas px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)]">
      <span class="inline-flex items-center gap-1.5 font-medium text-ink-2">
        <span class="size-1.5 rounded-[var(--radius-full)] bg-accent" aria-hidden="true" />
        <span>当前赛区：三角D行动</span>
      </span>
      <button
        type="button"
        class="cursor-pointer font-semibold text-accent hover:underline"
        data-testid="contest-mobile-archive-btn"
        @click="navigateSection('other')"
      >
        多届赛事与档案 →
      </button>
    </div>

    <!-- 移动端快捷子栏目切换（Scarlet Dock 凹陷分段轨，< 768px 展示） -->
    <div class="flex md:hidden shrink-0 border-b border-hairline bg-surface px-[var(--space-2)] py-2">
      <div
        class="grid w-full grid-cols-5 items-center gap-1 rounded-[var(--radius-md)] bg-well p-1"
        data-testid="contest-mobile-tabs"
      >
        <button
          v-for="tab in mobileTabs"
          :key="tab.key"
          type="button"
          :data-testid="`contest-mobile-tab-${tab.key}`"
          class="min-h-[34px] rounded-[var(--radius-sm)] px-1.5 py-1 text-center text-[length:var(--text-xs)] font-medium transition-all cursor-pointer"
          :class="section === tab.key ? 'bg-surface text-accent font-semibold shadow-sm' : 'text-ink-2 hover:text-ink-1'"
          @click="navigateSection(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <div class="mobile-dock-scroll min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="mx-auto max-w-5xl space-y-[var(--space-2)]">
        <!-- 1. 赛事概览（公告日程 + 主办评委名片 + 自定义挑战） -->
        <div v-if="section === 'overview'" class="space-y-[var(--space-2)]">
          <ContestAnnouncementsPanel @navigate="navigateSection" />
          <ContestPeoplePanel embedded />
          <CustomEvents />
        </div>

        <!-- 2. 赛事工作台 -->
        <ContestWorkstationPanel
          v-else-if="section === 'workstation'"
          @navigate="navigateSection"
        />

        <!-- 3. 玩法指南（规则细则 / 比赛地图 / 干员介绍） -->
        <div v-else-if="section === 'guide'" class="space-y-[var(--space-2)]">
          <div
            class="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-surface p-1"
            role="tablist"
            aria-label="玩法指南切换"
            data-testid="contest-guide-tabs"
          >
            <button
              v-for="tab in guideTabs"
              :key="tab.key"
              type="button"
              role="tab"
              :aria-selected="guideSubTab === tab.key"
              :data-testid="`contest-guide-tab-${tab.key}`"
              class="rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
              :class="guideSubTab === tab.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-subtle'"
              @click="guideSubTab = tab.key"
            >
              {{ tab.label }}
            </button>
          </div>

          <ContestRulesPanel v-if="guideSubTab === 'rules'" />
          <ContestMapPanel v-else-if="guideSubTab === 'map'" />
          <ContestOperatorsPanel v-else />
        </div>

        <!-- 4. 报名与队伍（队伍公示 / 我的队伍 / 比赛报名） -->
        <div v-else-if="section === 'teams'" class="space-y-[var(--space-2)]">
          <div
            class="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-surface p-1"
            role="tablist"
            aria-label="报名与队伍切换"
            data-testid="contest-teams-tabs"
          >
            <button
              v-for="tab in teamsTabs"
              :key="tab.key"
              type="button"
              role="tab"
              :aria-selected="teamsSubTab === tab.key"
              :data-testid="`contest-teams-tab-${tab.key}`"
              class="rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
              :class="teamsSubTab === tab.key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-subtle'"
              @click="teamsSubTab = tab.key"
            >
              {{ tab.label }}
            </button>
          </div>

          <ContestTeamPublicationPanel
            v-if="teamsSubTab === 'publication'"
            @navigate="navigateSection"
          />
          <MeTeamPanel v-else-if="teamsSubTab === 'mine'" />
          <ContestSignupPanel
            v-else
            @navigate="navigateSection"
          />
        </div>

        <!-- 5. 赛事成绩 -->
        <template v-else-if="section === 'results'">
          <ContestResultsPanel />
          <ReplayPanel />
        </template>

        <!-- 6. 多届赛事与历届档案馆 -->
        <ContestArchivePanel
          v-else
          :season-id="seasonId"
          @select-season="emit('update:seasonId', $event)"
          @enter-active-sjd="emit('update:section', 'overview')"
          @seasons-changed="emit('seasonsChanged')"
        />
      </div>
    </div>
  </div>
</template>
