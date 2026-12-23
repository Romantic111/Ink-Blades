<script setup lang="ts">
/**
 * 移动端「发现」聚合分栏页（统一 MobileGroupList 规范）
 */
import { computed } from 'vue';
import {
  Bell,
  Edit3,
  Layers,
  PenTool,
  Search,
  Sparkles,
  Trophy,
} from 'lucide-vue-next';
import MobileGroupList, { type MobileListRow } from './MobileGroupList.vue';
import type { PlazaChannel } from '@/stores/plaza';

const props = defineProps<{
  unreadNotifications: number;
}>();

const emit = defineEmits<{
  openContestHub: [];
  openStudio: [];
  openPlaza: [channel: PlazaChannel];
  openSearch: [];
  openNotifications: [];
}>();

const contestRows: MobileListRow[] = [
  {
    key: 'contest',
    label: '赛事',
    desc: '三角D行动 · 概览 · 工作台 · 指南 · 殿堂',
    icon: Trophy,
    tone: 'soft',
    testId: 'mobile-discover-contest',
  },
];

const creationRows: MobileListRow[] = [
  {
    key: 'studio',
    label: '武将卡设计工坊',
    desc: '自由变换 · PSD 导入 · 模板制作与投稿',
    icon: PenTool,
    tone: 'solid',
    testId: 'mobile-discover-studio',
  },
  {
    key: 'library',
    label: '设计库',
    desc: '社区公开设计素材与卡片归档',
    icon: Layers,
    tone: 'subtle',
    testId: 'mobile-discover-library',
  },
  {
    key: 'drafts',
    label: '草稿箱',
    desc: '尚未发布的创作草稿管理',
    icon: Edit3,
    tone: 'subtle',
    testId: 'mobile-discover-drafts',
  },
  {
    key: 'interact',
    label: '每日一题与互动',
    desc: '每日设计命题与灵感挑战',
    icon: Sparkles,
    tone: 'subtle',
    testId: 'mobile-discover-interact',
  },
];

const toolRows = computed<MobileListRow[]>(() => [
  {
    key: 'search',
    label: '全站搜一搜',
    desc: '检索用户、帖子、专栏、聊天与武将',
    icon: Search,
    tone: 'subtle',
    testId: 'mobile-discover-search',
  },
  {
    key: 'notifications',
    label: '互动通知中心',
    desc: '点赞、评论、回复与系统消息',
    icon: Bell,
    tone: 'subtle',
    badge: props.unreadNotifications,
    testId: 'mobile-discover-notifications',
  },
]);

function handleSelect(key: string): void {
  if (key === 'contest') emit('openContestHub');
  else if (key === 'studio') emit('openStudio');
  else if (key === 'search') emit('openSearch');
  else if (key === 'notifications') emit('openNotifications');
  else emit('openPlaza', key as PlazaChannel);
}
</script>

<template>
  <div
    class="mobile-dock-scroll flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-3 py-3 space-y-3.5"
    data-testid="mobile-discover-hub"
  >
    <MobileGroupList
      title="赛事活动"
      aria-label="赛事中心"
      :items="contestRows"
      @select="handleSelect"
    />

    <MobileGroupList
      title="创作工坊与空间"
      aria-label="设计工坊与创作"
      :items="creationRows"
      @select="handleSelect"
    />

    <MobileGroupList
      title="站内工具"
      aria-label="站内工具"
      :items="toolRows"
      @select="handleSelect"
    />
  </div>
</template>
