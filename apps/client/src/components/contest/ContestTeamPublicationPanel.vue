<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RefreshCw, Search, Users } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { TeamPublication } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppButton from '@/components/ui/AppButton.vue';

const emit = defineEmits<{ navigate: [section: 'team'] }>();
const teams = ref<TeamPublication['teams']>([]);
const loading = ref(false);
const query = ref('');
const errorText = ref('');

const filteredTeams = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return teams.value.filter(team =>
    team.name.toLowerCase().includes(keyword) ||
    team.members.some(member =>
      member.nickname.toLowerCase().includes(keyword) || member.operator.toLowerCase().includes(keyword),
    ),
  );
});

async function loadTeams(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    teams.value = (await platformApi.getTeamPublication()).teams;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '读取队伍公示失败。';
  } finally {
    loading.value = false;
  }
}

onMounted(loadTeams);
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="space-y-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Users class="size-5 text-accent" aria-hidden="true" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">队伍公示</h2>
          <span class="text-[length:var(--text-sm)] text-ink-2">{{ teams.length }} 支队伍</span>
        </div>
        <div class="flex items-center gap-[var(--space-1)]">
          <AppButton variant="secondary" size="sm" @click="emit('navigate', 'team')">我的队伍</AppButton>
          <AppButton variant="secondary" size="sm" :loading="loading" @click="loadTeams">
            <RefreshCw class="size-4" aria-hidden="true" />
            刷新
          </AppButton>
        </div>
      </div>
      <label class="relative block w-full sm:w-64">
        <span class="sr-only">搜索队伍</span>
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索队名、队员或干员"
          class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
        />
      </label>
    </section>

    <p v-if="errorText" role="alert" class="m-0 text-[length:var(--text-sm)] text-accent">{{ errorText }}</p>
    <ShimmerSkeleton
      v-else-if="loading && !filteredTeams.length"
      variant="cards"
      :count="4"
      label="正在读取参赛队伍"
    />
    <p v-else-if="!filteredTeams.length" role="status" class="m-0 text-[length:var(--text-sm)] text-ink-2">
      {{ teams.length ? '没有匹配的队伍。' : '暂无报名队伍。' }}
    </p>
    <div v-if="filteredTeams.length" class="grid gap-[var(--space-2)] sm:grid-cols-2">
      <article
        v-for="team in filteredTeams"
        :key="team.id"
        class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
      >
        <div class="flex items-start justify-between gap-2">
          <h3 class="m-0 break-all text-[length:var(--text-md)] font-bold text-ink-1">{{ team.name }}</h3>
          <span class="shrink-0 text-[length:var(--text-xs)] text-ink-2">{{ team.members.length }} / {{ team.size }} 人</span>
        </div>
        <ul class="m-0 list-none space-y-1 p-0 text-[length:var(--text-sm)] text-ink-2">
          <li v-for="(member, index) in team.members" :key="index" class="break-all">
            {{ member.nickname }}<template v-if="member.captain">（队长）</template>
            <template v-if="member.operator"> · {{ member.operator }}</template>
          </li>
        </ul>
      </article>
    </div>
  </div>
</template>
