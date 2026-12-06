<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Award, RefreshCw, Search } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { RankingsResponse } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const loading = ref(false);
const errorText = ref('');
const data = ref<RankingsResponse | null>(null);
const searchQuery = ref('');

const money = (value?: number | null) => Number(value || 0).toFixed(2);

const rankedPeople = computed(() =>
  (data.value?.people ?? []).map((p, index) => ({ ...p, rank: index + 1 }))
);

const filteredPeople = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return rankedPeople.value;
  return rankedPeople.value.filter((p) =>
    `${p.id} ${p.nickname} ${p.team}`.toLowerCase().includes(q)
  );
});

const kpis = computed(() => {
  const people = rankedPeople.value;
  const totalCarried = people.reduce((sum, p) => sum + Number(p.carried || 0), 0);
  const totalPrize = people.reduce((sum, p) => sum + Number(p.prize || 0), 0);
  const extracted = people.filter((p) => Number(p.carried) > 0).length;
  return {
    players: people.length,
    extracted: `${extracted} / ${people.length}`,
    totalCarried: `${money(totalCarried)}w`,
    totalPrize: `¥${money(totalPrize)}`,
  };
});

async function loadRankings(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    data.value = await platformApi.getRankings();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '暂时无法读取赛事成绩。';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadRankings();
});
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <Award class="size-5 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">赛事成绩与奖金公示</h2>
          <AppBadge
            :variant="data?.published ? 'accent' : 'neutral'"
            :label="errorText ? '加载失败' : data?.published ? '已公示' : '尚未公示'"
          />
        </div>
        <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
          全服公开的个人榜、小队榜、现金带出兑换奖金与非洲之心四项隐藏条件。
        </p>
      </div>
      <AppButton variant="secondary" size="sm" :loading="loading" @click="loadRankings">
        <RefreshCw class="size-4" />
        <span>刷新成绩</span>
      </AppButton>
    </section>

    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-3)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>

    <div
      v-else-if="data && !data.published"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-2"
      data-testid="results-pending-notice"
    >
      赛事仍在进行或终局复核中，主办在工作台点击「公布榜单与奖金」后，将在此实时公开个人榜、小队榜、奖金与非洲之心隐藏条件。
    </div>

    <template v-else-if="data?.published">
      <!-- KPI 总览 -->
      <div class="grid grid-cols-2 gap-[var(--space-2)] lg:grid-cols-4">
        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">参赛选手</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
            {{ kpis.players }}
          </div>
        </div>
        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">成功撤离</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
            {{ kpis.extracted }}
          </div>
        </div>
        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">总带出局内现金</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
            {{ kpis.totalCarried }}
          </div>
        </div>
        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <div class="text-[length:var(--text-xs)] text-ink-3">合计发放奖金</div>
          <div class="mt-1 text-[length:var(--text-lg)] font-bold text-accent font-[family-name:var(--font-mono)]">
            {{ kpis.totalPrize }}
          </div>
        </div>
      </div>

      <!-- 个人榜 -->
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">个人带出与奖金榜</h3>
          <div class="relative w-full sm:w-64">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              v-model="searchQuery"
              type="search"
              placeholder="搜索编号 / 昵称 / 队名..."
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
            <thead>
              <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                <th class="py-2 pr-3 font-medium">排名</th>
                <th class="py-2 pr-3 font-medium">场次</th>
                <th class="py-2 pr-3 font-medium">编号</th>
                <th class="py-2 pr-3 font-medium">昵称</th>
                <th class="py-2 pr-3 font-medium">队伍</th>
                <th class="py-2 pr-3 font-medium">带出金额</th>
                <th class="py-2 font-medium">折算奖金</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!filteredPeople.length">
                <td colspan="7" class="py-4 text-center text-ink-3">没有匹配的选手记录。</td>
              </tr>
              <tr v-for="person in filteredPeople" :key="person.id" class="border-b border-line/60 last:border-b-0">
                <td class="py-2 pr-3 font-[family-name:var(--font-mono)]">
                  <AppBadge
                    :variant="person.rank <= 3 ? 'accent' : 'neutral'"
                    :label="`#${person.rank}`"
                  />
                </td>
                <td class="py-2 pr-3 text-ink-2">第 {{ person.match }} 局</td>
                <td class="py-2 pr-3 text-ink-3 font-[family-name:var(--font-mono)]">#{{ person.id }}</td>
                <td class="py-2 pr-3 font-semibold text-ink-1">{{ person.nickname }}</td>
                <td class="py-2 pr-3 text-ink-2">{{ person.team }}</td>
                <td class="py-2 pr-3 font-[family-name:var(--font-mono)] text-ink-1">{{ money(person.carried) }}w</td>
                <td class="py-2 font-semibold font-[family-name:var(--font-mono)] text-accent">¥{{ money(person.prize) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 小队榜 + 非洲之心条件 -->
      <div class="grid gap-[var(--space-2)] lg:grid-cols-2">
        <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">小队带出总额榜</h3>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
              <thead>
                <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                  <th class="py-2 pr-3 font-medium">排名</th>
                  <th class="py-2 pr-3 font-medium">场次</th>
                  <th class="py-2 pr-3 font-medium">小队</th>
                  <th class="py-2 font-medium">带出总额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(team, idx) in data.teams" :key="`${team.match}:${team.team}:${idx}`" class="border-b border-line/60 last:border-b-0">
                  <td class="py-2 pr-3">
                    <AppBadge :variant="idx < 3 ? 'accent' : 'neutral'" :label="`#${idx + 1}`" />
                  </td>
                  <td class="py-2 pr-3 text-ink-2">第 {{ team.match }} 局</td>
                  <td class="py-2 pr-3 font-semibold text-ink-1">{{ team.team }}</td>
                  <td class="py-2 font-semibold font-[family-name:var(--font-mono)] text-accent">{{ money(team.carried) }}w</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">非洲之心四项隐藏条件</h3>
          <ol v-if="data.heartClues.length" class="m-0 space-y-1.5 pl-5 text-[length:var(--text-sm)] text-ink-2">
            <li v-for="(clue, idx) in data.heartClues" :key="idx">{{ clue }}</li>
          </ol>
          <p v-else class="m-0 text-[length:var(--text-sm)] text-ink-3">暂无公示隐藏条件。</p>
        </section>
      </div>
    </template>
  </div>
</template>
