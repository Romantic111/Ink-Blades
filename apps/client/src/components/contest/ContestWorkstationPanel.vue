<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Briefcase, RefreshCw } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { ReviewMe } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import OpenDesign from './OpenDesign.vue';
import WorkstationAdminView from './WorkstationAdminView.vue';
import WorkstationJudgeView from './WorkstationJudgeView.vue';
import WorkstationPlayerView from './WorkstationPlayerView.vue';

const emit = defineEmits<{
  navigate: [section: 'signup' | 'results'];
}>();

const ROLE_LABELS: Record<string, string> = {
  member: '等待入场',
  player: '参赛选手',
  judge: '赛事评委',
  admin: '主办方',
};

const TITLE_LABELS: Record<string, string> = {
  member: '赛事工作台',
  player: '选手行动与投稿',
  judge: '评委阅卷工作台',
  admin: '主办总控工作台',
};

const loading = ref(false);
const errorText = ref('');
const me = ref<ReviewMe | null>(null);

async function loadIdentity(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    me.value = await platformApi.getReviewMe();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '加载工作台身份失败。';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadIdentity();
});
</script>

<template>
  <div class="space-y-[var(--space-2)]" data-testid="contest-workstation-panel">
    <!-- 顶部身份卡 -->
    <section class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div class="flex flex-wrap items-center gap-2">
        <Briefcase class="size-5 text-accent" />
        <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
          {{ me ? TITLE_LABELS[me.role] || '赛事工作台' : '赛事工作台' }}
        </h2>
        <AppBadge
          v-if="me"
          :variant="me.role === 'member' ? 'neutral' : 'accent'"
          :label="ROLE_LABELS[me.role] || me.role"
        />
        <span v-if="me" class="text-[length:var(--text-sm)] text-ink-2">{{ me.name }}</span>
      </div>
      <AppButton variant="secondary" size="sm" :loading="loading" @click="loadIdentity">
        <RefreshCw class="size-4" />
        <span>刷新身份</span>
      </AppButton>
    </section>

    <OpenDesign v-if="me" :admin="me.role === 'admin'" />
    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-3)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>

    <ShimmerSkeleton
      v-else-if="loading && !me"
      variant="cards"
      :count="4"
      label="正在加载赛事工作台"
    />

    <!-- 未报名/等待入场 -->
    <section
      v-else-if="me?.role === 'member'"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]"
      data-testid="workstation-member-gate"
    >
      <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">等待参赛</h3>
      <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
        当前账号：{{ me.name }}。请先报名。已报名的选手可在开赛后进入工作台。
      </p>
      <AppButton size="sm" @click="emit('navigate', 'signup')">前往比赛报名</AppButton>
    </section>

    <WorkstationPlayerView
      v-else-if="me?.role === 'player'"
      @navigate="emit('navigate', $event)"
    />
    <WorkstationJudgeView v-else-if="me?.role === 'judge'" />
    <WorkstationAdminView
      v-else-if="me?.role === 'admin'"
      @navigate="emit('navigate', $event)"
    />
  </div>
</template>
