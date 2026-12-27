<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ArrowLeft, Briefcase, PenTool } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import MeTeamPanel from '@/components/me/MeTeamPanel.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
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

const props = defineProps<{
  section: ContestSection;
  seasonId?: number | null;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
  'update:seasonId': [value: number];
  openStudio: [];
  seasonsChanged: [];
}>();

const GUIDE_SUBTAB_KEY = 'ink-blades-contest-guide-subtab';
const TEAMS_SUBTAB_KEY = 'ink-blades-contest-teams-subtab';
const GUIDE_SUBTABS = ['rules', 'map', 'operators'] as const;
const TEAMS_SUBTABS = ['publication', 'mine', 'signup'] as const;

const defaultTeamsTab: TeamsSubTab =
  Date.now() < Date.parse('2026-12-07T00:00:00+08:00') ? 'signup' : 'publication';

const guideSubTab = ref<GuideSubTab>(readSyncPref(GUIDE_SUBTAB_KEY, GUIDE_SUBTABS, 'rules'));
const teamsSubTab = ref<TeamsSubTab>(
  readSyncPref(TEAMS_SUBTAB_KEY, TEAMS_SUBTABS, defaultTeamsTab),
);

const SECTION_HEADER_META: Record<ContestSection, { title: string; subtitle: string }> = {
  overview: { title: '赛事概览', subtitle: '公告日程、赛制总览与主办评委' },
  workstation: { title: '赛事工作台', subtitle: '选手行动、稿件提交与评委阅卷' },
  guide: { title: '玩法指南', subtitle: '规则细则、比赛地图与干员资料' },
  teams: { title: '报名与队伍', subtitle: '队伍公示、我的小队与参赛报名' },
  results: { title: '赛事成绩', subtitle: '实时天骄榜、小队物资榜与富豪榜' },
  custom: { title: '自定义设计赛', subtitle: '发起单人公开赛、自由投稿与评审' },
  other: { title: '多届赛事与历届档案', subtitle: '跨届荣誉殿堂与历代优秀设计' },
};

const desktopHeader = computed(() => SECTION_HEADER_META[props.section]);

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
  const next = key as GuideSubTab;
  guideSubTab.value = next;
  savePref(GUIDE_SUBTAB_KEY, next);
}

function handleTeamsTabSelect(key: string): void {
  const next = key as TeamsSubTab;
  teamsSubTab.value = next;
  savePref(TEAMS_SUBTAB_KEY, next);
}

onMounted(() => {
  void hydratePref(GUIDE_SUBTAB_KEY, GUIDE_SUBTABS, (saved) => {
    guideSubTab.value = saved;
  });
  void hydratePref(TEAMS_SUBTAB_KEY, TEAMS_SUBTABS, (saved) => {
    teamsSubTab.value = saved;
  });
});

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
    savePref(GUIDE_SUBTAB_KEY, target);
    emit('update:section', 'guide');
    return;
  }
  if (target === 'recruitment') {
    teamsSubTab.value = 'publication';
    savePref(TEAMS_SUBTAB_KEY, 'publication');
    emit('update:section', 'teams');
    return;
  }
  if (target === 'team') {
    teamsSubTab.value = 'mine';
    savePref(TEAMS_SUBTAB_KEY, 'mine');
    emit('update:section', 'teams');
    return;
  }
  if (target === 'signup') {
    teamsSubTab.value = 'signup';
    savePref(TEAMS_SUBTAB_KEY, 'signup');
    emit('update:section', 'teams');
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 桌面端统一 h-14 顶栏（与全站各模块左侧栏分割线水平对齐） -->
    <div
      class="hidden md:flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-[var(--space-3)]"
      data-testid="contest-desktop-header"
    >
      <div class="flex min-w-0 items-center gap-2">
        <AppButton
          v-if="section === 'other'"
          variant="ghost"
          size="sm"
          class="-ml-1 px-2"
          @click="emit('update:section', 'overview')"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          <span>三角D</span>
        </AppButton>
        <div class="min-w-0">
          <h2 class="m-0 truncate text-[length:var(--text-md)] leading-[var(--leading-md)] font-semibold text-ink-1">
            {{ desktopHeader.title }}
          </h2>
          <p class="m-0 truncate text-[length:var(--text-xs)] text-ink-3">
            {{ desktopHeader.subtitle }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-[var(--space-1)]">
        <AppButton
          v-if="section === 'overview'"
          size="sm"
          @click="emit('update:section', 'workstation')"
        >
          <Briefcase class="size-4" aria-hidden="true" />
          <span>进入工作台</span>
        </AppButton>
        <AppButton
          v-if="section === 'workstation' || section === 'custom'"
          variant="secondary"
          size="sm"
          @click="emit('openStudio')"
        >
          <PenTool class="size-4" aria-hidden="true" />
          <span>设计工坊制卡</span>
        </AppButton>
      </div>
    </div>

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
