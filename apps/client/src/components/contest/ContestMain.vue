<script setup lang="ts">
import { Trophy } from 'lucide-vue-next';
import MeTeamPanel from '@/components/me/MeTeamPanel.vue';
import ContestAnnouncementsPanel from './ContestAnnouncementsPanel.vue';
import ContestMapPanel from './ContestMapPanel.vue';
import ContestOperatorsPanel from './ContestOperatorsPanel.vue';
import ContestPeoplePanel from './ContestPeoplePanel.vue';
import ContestTeamPublicationPanel from './ContestTeamPublicationPanel.vue';
import ContestResultsPanel from './ContestResultsPanel.vue';
import ContestRulesPanel from './ContestRulesPanel.vue';
import type { ContestSection } from './ContestSidebar.vue';
import ContestSignupPanel from './ContestSignupPanel.vue';
import ContestWorkstationPanel from './ContestWorkstationPanel.vue';

defineProps<{
  section: ContestSection;
}>();

const emit = defineEmits<{
  'update:section': [value: ContestSection];
}>();

const mobileTabs: Array<{ key: ContestSection; label: string }> = [
  { key: 'announcements', label: '公告' },
  { key: 'signup', label: '报名' },
  { key: 'team', label: '队伍' },
  { key: 'recruitment', label: '队伍公示' },
  { key: 'workstation', label: '工作台' },
  { key: 'operators', label: '干员' },
  { key: 'map', label: '地图' },
  { key: 'rules', label: '规则' },
  { key: 'people', label: '人员' },
  { key: 'results', label: '成绩' },
  { key: 'other', label: '其他' },
];

function navigateSection(target: ContestSection): void {
  emit('update:section', target);
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 移动端快捷子栏目切换（< 768px 展示） -->
    <div class="flex md:hidden shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface px-[var(--space-2)] py-2">
      <button
        v-for="tab in mobileTabs"
        :key="tab.key"
        type="button"
        class="shrink-0 rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
        :class="section === tab.key ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle'"
        @click="navigateSection(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="mx-auto max-w-5xl">
        <ContestAnnouncementsPanel
          v-if="section === 'announcements'"
          @navigate="navigateSection"
        />
        <ContestSignupPanel
          v-else-if="section === 'signup'"
          @navigate="navigateSection"
        />
        <MeTeamPanel v-else-if="section === 'team'" />
        <ContestTeamPublicationPanel
          v-else-if="section === 'recruitment'"
          @navigate="navigateSection"
        />
        <ContestWorkstationPanel
          v-else-if="section === 'workstation'"
          @navigate="navigateSection"
        />
        <ContestOperatorsPanel v-else-if="section === 'operators'" />
        <ContestMapPanel v-else-if="section === 'map'" />
        <ContestRulesPanel v-else-if="section === 'rules'" />
        <ContestPeoplePanel v-else-if="section === 'people'" />
        <ContestResultsPanel v-else-if="section === 'results'" />
        <section
          v-else
          class="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-6)] text-center"
        >
          <Trophy class="size-10 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">其他赛事 · 敬请期待</h2>
          <p class="m-0 max-w-md text-[length:var(--text-sm)] text-ink-2">
            更多三国杀 DIY 赛事正在筹备中，届时将在此同步开放报名与赛程追踪。
          </p>
        </section>
      </div>
    </div>
  </div>
</template>
