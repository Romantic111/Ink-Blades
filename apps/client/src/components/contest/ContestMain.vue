<script setup lang="ts">
import { ref } from 'vue';
import MeTeamPanel from '@/components/me/MeTeamPanel.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import ContestAnnouncementsPanel from './ContestAnnouncementsPanel.vue';
import ContestArchivePanel from './ContestArchivePanel.vue';
import ContestMapPanel from './ContestMapPanel.vue';
import ContestOperatorsPanel from './ContestOperatorsPanel.vue';
import ContestPeoplePanel from './ContestPeoplePanel.vue';
import ContestTeamPublicationPanel from './ContestTeamPublicationPanel.vue';
import CustomEvents from './CustomEvents.vue';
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

const mobileTabs: SegmentedTabItem[] = [
  { key: 'overview', label: '概览', testId: 'contest-mobile-tab-overview' },
  { key: 'workstation', label: '工作台', testId: 'contest-mobile-tab-workstation' },
  { key: 'guide', label: '指南', testId: 'contest-mobile-tab-guide' },
  { key: 'teams', label: '队伍', testId: 'contest-mobile-tab-teams' },
  { key: 'results', label: '成绩', testId: 'contest-mobile-tab-results' },
];

function handleMobileTabSelect(key: string): void {
  navigateSection(key as ContestSection);
}

const guideTabs: SegmentedTabItem[] = [
  { key: 'rules', label: '规则细则', testId: 'contest-guide-tab-rules' },
  { key: 'map', label: '比赛地图', testId: 'contest-guide-tab-map' },
  { key: 'operators', label: '干员介绍', testId: 'contest-guide-tab-operators' },
];

const teamsTabs: SegmentedTabItem[] = [
  { key: 'publication', label: '队伍公示', testId: 'contest-teams-tab-publication' },
  { key: 'mine', label: '我的队伍', testId: 'contest-teams-tab-mine' },
  { key: 'signup', label: '比赛报名', testId: 'contest-teams-tab-signup' },
];

function handleGuideTabSelect(key: string): void {
  guideSubTab.value = key as GuideSubTab;
}

function handleTeamsTabSelect(key: string): void {
  teamsSubTab.value = key as TeamsSubTab;
}

function navigateSection(target: ContestNavTarget): void {
  if (target === 'overview' || target === 'announcements' || target === 'people') {
    emit('update:section', 'overview');
    return;
  }
  if (target === 'workstation' || target === 'guide' || target === 'teams' || target === 'results' || target === 'custom' || target === 'other') {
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
    <!-- 移动端三角D行动快捷子栏目切换（仅在三角D行动 5 个板块展示，自定义赛与历届档案直接全屏呈现） -->
    <div
      v-if="section !== 'custom' && section !== 'other'"
      class="flex md:hidden shrink-0 border-b border-hairline bg-surface px-3 py-2"
      data-testid="contest-mobile-tabs"
    >
      <SlidingSegmentedTabs
        :model-value="section"
        :items="mobileTabs"
        stretch
        aria-label="切换赛事子栏目"
        @update:model-value="handleMobileTabSelect"
      />
    </div>

    <div class="mobile-dock-scroll min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="mx-auto max-w-5xl space-y-[var(--space-2)]">
        <!-- 1. 赛事概览（公告日程 + 主办评委名片） -->
        <div v-if="section === 'overview'" class="space-y-[var(--space-2)]">
          <ContestAnnouncementsPanel @navigate="navigateSection" />
          <ContestPeoplePanel embedded />
        </div>

        <!-- 2. 赛事工作台 -->
        <ContestWorkstationPanel
          v-else-if="section === 'workstation'"
          @navigate="navigateSection"
        />

        <!-- 3. 玩法指南（规则细则 / 比赛地图 / 干员介绍） -->
        <div v-else-if="section === 'guide'" class="space-y-[var(--space-2)]">
          <div data-testid="contest-guide-tabs">
            <SlidingSegmentedTabs
              :model-value="guideSubTab"
              :items="guideTabs"
              size="sm"
              aria-label="玩法指南切换"
              @update:model-value="handleGuideTabSelect"
            />
          </div>

          <ContestRulesPanel v-if="guideSubTab === 'rules'" />
          <ContestMapPanel v-else-if="guideSubTab === 'map'" />
          <ContestOperatorsPanel v-else />
        </div>

        <!-- 4. 报名与队伍（队伍公示 / 我的队伍 / 比赛报名） -->
        <div v-else-if="section === 'teams'" class="space-y-[var(--space-2)]">
          <div data-testid="contest-teams-tabs">
            <SlidingSegmentedTabs
              :model-value="teamsSubTab"
              :items="teamsTabs"
              size="sm"
              aria-label="报名与队伍切换"
              @update:model-value="handleTeamsTabSelect"
            />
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

        <ContestResultsPanel v-else-if="section === 'results'" />

        <!-- 6. 自定义设计赛（发起与参赛直达） -->
        <CustomEvents v-else-if="section === 'custom'" expanded />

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

<style scoped>
.contest-subtab {
  position: relative;
}
.contest-subtab[aria-selected='true']::after {
  content: '';
  position: absolute;
  inset: auto 8px 0;
  border-block-end: 2px solid var(--accent);
}
</style>
