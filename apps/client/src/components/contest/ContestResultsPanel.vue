<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Award, Coins, Crown, RefreshCw, Search, Users } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { LiveProdigyItem, RankingsResponse } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useProfileModalStore } from '@/stores/profileModal';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';

const profileModal = useProfileModalStore();

const detailDialog = ref<HTMLDialogElement>();
const selected = ref<LiveProdigyItem>();
function openDesign(item: LiveProdigyItem) {
  selected.value = item;
  detailDialog.value?.showModal();
  detailDialog.value?.scrollTo(0, 0);
}

type LiveTabKey = 'prodigy' | 'teamSupplies' | 'wealth' | 'eliminations';
const SJD_LIVE_TAB_KEY = 'ink-blades-sjd-live-tab';
const LIVE_TAB_OPTIONS = ['prodigy', 'teamSupplies', 'wealth', 'eliminations'] as const;

const loading = ref(false);
const errorText = ref('');
const data = ref<RankingsResponse | null>(null);
const activeLiveTab = ref<LiveTabKey>(
  readSyncPref(SJD_LIVE_TAB_KEY, LIVE_TAB_OPTIONS, 'prodigy'),
);
watch(activeLiveTab, (next) => {
  savePref(SJD_LIVE_TAB_KEY, next);
});
void hydratePref(SJD_LIVE_TAB_KEY, LIVE_TAB_OPTIONS, (saved) => {
  activeLiveTab.value = saved;
});
const liveSearchQuery = ref('');
const publishedSearchQuery = ref('');

let pollTimer: ReturnType<typeof setInterval> | null = null;

const money = (value?: number | null) => Number(value || 0).toFixed(2);
const scoreText = (value?: number | null) => {
  const num = Number(value || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
};
const spiritDeltaText = (value?: number | null) => {
  const num = Number(value || 0);
  return `${num > 0 ? '+' : ''}${scoreText(num)}`;
};

function formatUpdatedTime(ts?: number): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function wealthStatusLabel(status: 'active' | 'downed' | 'withdrawn' | 'eliminated'): string {
  if (status === 'withdrawn') return '已撤离';
  if (status === 'eliminated') return '已淘汰';
  if (status === 'downed') return '濒死';
  return '行动中';
}

function wealthStatusVariant(status: 'active' | 'downed' | 'withdrawn' | 'eliminated'): 'accent' | 'neutral' {
  return status === 'withdrawn' || status === 'active' ? 'accent' : 'neutral';
}

const liveData = computed(() => data.value?.live ?? { updatedAt: 0, limit: 20, prodigy: [], teamSupplies: [], wealth: [], eliminations: [] });

const liveTabs = computed(() => [
  {
    key: 'prodigy' as const,
    label: '天骄榜',
    desc: '全部已结算轮次中单个合格设计的综合总分最高前 20 名（含威龙豪意值及已结算跨局大比作品）',
    count: liveData.value.prodigy.length,
  },
  {
    key: 'teamSupplies' as const,
    label: '小队物资榜',
    desc: '各参赛小队局内实时累计收获现金前 20 名（含已撤离带出，淘汰清零）',
    count: liveData.value.teamSupplies.length,
  },
  {
    key: 'wealth' as const,
    label: '富豪榜',
    desc: '参赛选手个人局内实时收获现金前 20 名',
    count: liveData.value.wealth.length,
  },
  {
    key: 'eliminations' as const,
    label: '淘汰榜',
    desc: '按个人淘汰数排名。敌方最终淘汰时，参与最后一次击倒的选手各计 1 次，获救不计。',
    count: liveData.value.eliminations.length,
  },
]);

const activeLiveMeta = computed(() => liveTabs.value.find((t) => t.key === activeLiveTab.value) ?? liveTabs.value[0]);

const filteredProdigy = computed(() => {
  const list = liveData.value.prodigy;
  const q = liveSearchQuery.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    `${item.generalName} ${item.title} ${item.topicType} ${item.prompt} ${item.nickname} ${item.team} ${item.code}`
      .toLowerCase()
      .includes(q)
  );
});

const filteredTeamSupplies = computed(() => {
  const list = liveData.value.teamSupplies;
  const q = liveSearchQuery.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    `${item.team} ${item.teamId} ${item.members}`.toLowerCase().includes(q)
  );
});

const filteredWealth = computed(() => {
  const list = liveData.value.wealth;
  const q = liveSearchQuery.value.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) =>
    `${item.playerId ?? ''} ${item.nickname} ${item.team} ${item.operator}`
      .toLowerCase()
      .includes(q)
  );
});

const filteredEliminations = computed(() => {
  const q = liveSearchQuery.value.trim().toLowerCase();
  return liveData.value.eliminations.filter(item =>
    [item.playerId, item.nickname, item.team, item.operator].join(' ').toLowerCase().includes(q)
  );
});

const rankedPeople = computed(() =>
  (data.value?.people ?? []).map((p, index) => ({ ...p, rank: index + 1 }))
);

const filteredPeople = computed(() => {
  const q = publishedSearchQuery.value.trim().toLowerCase();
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

async function loadRankings(silent = false): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  if (!silent) errorText.value = '';
  try {
    data.value = await platformApi.getRankings();
    errorText.value = '';
  } catch (err) {
    if (!silent || !data.value) {
      errorText.value = err instanceof Error ? err.message : '暂时无法读取赛事榜单。';
    }
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadRankings();
  pollTimer = setInterval(() => {
    void loadRankings(true);
  }, 30_000);
});

onUnmounted(() => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <dialog ref="detailDialog" aria-label="设计与评审详情" @close="selected = undefined"
    class="m-auto max-h-[84dvh] w-[min(92vw,42rem)] overflow-y-auto rounded-xl border border-line bg-canvas p-0 text-ink-1">
    <template v-if="selected?.design">
      <header class="sticky top-0 flex items-center justify-between gap-3 border-b border-line bg-canvas px-5 py-4">
        <div class="min-w-0 break-words">
          <strong class="text-lg">{{ selected.generalName || selected.prompt }}</strong>
          <div class="text-sm text-ink-2">
            <template v-if="selected.title">{{ selected.title }} · </template>{{ selected.nickname }} · {{ selected.topicType === '跨局大比' ? `跨局大比 · 第 ${selected.round} 轮` : `第 ${selected.round} 轮` }}
          </div>
        </div>
        <button type="button" autofocus class="shrink-0 p-2 text-accent" @click="detailDialog?.close()">关闭</button>
      </header>
      <div class="space-y-4 p-5 [overflow-wrap:anywhere]">
        <template v-for="(body, label) in { 题目: selected.prompt, 体力: selected.design.hp, 技能: selected.design.skill,
          设计思路: selected.design.designIdea, 常见问题: selected.design.faq, 说明: selected.design.explanation, 示例: selected.design.example }" :key="label">
          <section v-if="body">
            <div class="mb-1 text-sm text-ink-3">{{ label }}</div>
            <div class="whitespace-pre-wrap leading-relaxed">{{ body }}</div>
          </section>
        </template>
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 font-bold">
          <span>评审明细</span>
          <span class="text-accent">
            总分 {{ scoreText(selected.totalScore) }}
            <span
              v-if="selected.spiritScore"
              class="ml-1 text-xs font-normal text-ink-2"
            >
              （基础 {{ scoreText(selected.baseScore) }} · 豪意 {{ spiritDeltaText(selected.spiritScore) }}）
            </span>
          </span>
        </div>
        <section v-for="(review, index) in selected.design.reviews" :key="index" class="rounded-lg border border-line p-3">
          <div class="flex flex-wrap gap-3 text-sm font-medium">
            <span>评委 {{ index + 1 }}</span><span>{{ scoreText(review.base) }} 分</span>
            <span v-if="review.spirit != null">豪意值 {{ spiritDeltaText(review.spirit) }}</span>
          </div>
          <div class="mt-2 whitespace-pre-wrap text-ink-2">{{ review.comment || '未填写评语' }}</div>
        </section>
      </div>
    </template>
  </dialog>
  <div class="space-y-[var(--space-2)]" data-testid="contest-results-panel">
    <!-- 顶部横幅与实时状态 -->
    <section class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <Award class="size-5 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">三角D实时排行榜与赛事成绩</h2>
          <AppBadge
            :variant="errorText ? 'neutral' : 'accent'"
            :label="errorText ? '加载失败' : data?.published ? '终局已公示' : '实时进行中'"
          />
          <span
            v-if="liveData.updatedAt"
            class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]"
          >
            更新于 {{ formatUpdatedTime(liveData.updatedAt) }}
          </span>
        </div>
        <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
          天骄榜、小队物资榜、富豪榜与淘汰榜均实时统计（每榜展示前 20 名）；盲审中轮次待结算后自动入榜。
        </p>
      </div>
      <AppButton variant="secondary" size="sm" :loading="loading" @click="loadRankings(false)">
        <RefreshCw class="size-4" />
        <span>刷新榜单</span>
      </AppButton>
    </section>

    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-3)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>

    <ShimmerSkeleton
      v-if="loading && !data"
      variant="leaderboard"
      :count="6"
      label="正在加载三角D实时排行榜"
    />

    <!-- 三角D实时四榜（前 20 名） -->
    <section
      v-if="data"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]"
      data-testid="live-rankings-section"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          class="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas p-1"
          role="tablist"
          aria-label="三角D实时排行榜切换"
        >
          <button
            v-for="tab in liveTabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeLiveTab === tab.key"
            :data-testid="`live-tab-${tab.key}`"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-xs)] font-medium transition-colors"
            :class="activeLiveTab === tab.key ? 'bg-accent text-accent-ink font-semibold' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
            @click="activeLiveTab = tab.key"
          >
            <Crown v-if="tab.key === 'prodigy'" class="size-3.5" />
            <Users v-else-if="tab.key === 'teamSupplies'" class="size-3.5" />
            <Coins v-else class="size-3.5" />
            <span>{{ tab.label }}</span>
            <span class="opacity-80">({{ tab.count }}/20)</span>
          </button>
        </div>

        <div class="relative w-full sm:w-64">
          <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input
            v-model="liveSearchQuery"
            type="search"
            placeholder="搜索前 20 榜内选手 / 队名 / 武将..."
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
        </div>
      </div>

      <p class="m-0 rounded-[var(--radius-sm)] bg-canvas px-3 py-2 text-[length:var(--text-xs)] text-ink-2">
        {{ activeLiveMeta.desc }}
      </p>

      <!-- 1. 天骄榜（所有已结算轮次的单个设计最高分 Top 20） -->
      <div v-if="activeLiveTab === 'prodigy'" data-testid="live-panel-prodigy">
        <!-- 移动端卡片列表：避免窄屏横向挤压与队名撑高行高 -->
        <div class="sm:hidden divide-y divide-line/60">
          <div
            v-if="!filteredProdigy.length"
            class="py-6 text-center text-[length:var(--text-xs)] text-ink-3"
          >
            暂无已结算合格设计上榜。
          </div>
          <article
            v-for="item in filteredProdigy"
            :key="`m-${item.code}`"
            class="space-y-2 py-3 first:pt-1 last:pb-1"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
                <span class="text-[length:var(--text-xs)] text-ink-2 whitespace-nowrap">
                  {{ item.topicType === '跨局大比' ? `跨局大比 · 第 ${item.round} 轮` : `第 ${item.round} 轮` }}
                </span>
                <AppBadge :variant="item.topicType === '跨局大比' ? 'accent' : 'neutral'" :label="item.topicType" />
              </div>
              <div class="shrink-0 text-right">
                <span class="font-bold font-[family-name:var(--font-mono)] text-[length:var(--text-sm)] text-accent">
                  {{ scoreText(item.totalScore) }} 分
                </span>
                <span class="ml-1 text-[11px] text-ink-3">({{ item.judgeCount }}评)</span>
                <div v-if="item.spiritScore" class="text-[11px] text-ink-3 font-[family-name:var(--font-mono)]">
                  基础 {{ scoreText(item.baseScore) }} · 豪意 {{ spiritDeltaText(item.spiritScore) }}
                </div>
              </div>
            </div>
            <div class="min-w-0">
              <div class="font-semibold text-[length:var(--text-sm)] text-ink-1 [overflow-wrap:anywhere]">
                {{ item.generalName || item.prompt }}
              </div>
              <div
                v-if="item.title || (item.generalName && item.prompt)"
                class="mt-0.5 line-clamp-2 text-[length:var(--text-xs)] text-ink-3"
              >
                {{ [item.title, item.generalName ? item.prompt : ''].filter(Boolean).join(' · ') }}
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 pt-0.5 text-[length:var(--text-xs)]">
              <div class="min-w-0 truncate text-ink-2">
                <button
                  v-if="item.uid"
                  type="button"
                  class="cursor-pointer font-medium text-ink-1 hover:text-accent hover:underline"
                  @click.stop="profileModal.open(item.uid)"
                >
                  {{ item.nickname }}
                </button>
                <span v-else class="font-medium text-ink-1">{{ item.nickname }}</span>
                <span v-if="item.playerId" class="ml-1 text-ink-3 font-[family-name:var(--font-mono)]">
                  #{{ item.playerId }}
                </span>
              </div>
              <button
                v-if="item.design"
                type="button"
                class="shrink-0 cursor-pointer font-medium text-accent hover:underline"
                @click="openDesign(item)"
              >
                查看设计与评语
              </button>
            </div>
          </article>
        </div>

        <!-- 桌面端表格：不显示队名，避免超长队名干扰版面 -->
        <div class="hidden sm:block overflow-x-auto">
          <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
            <thead>
              <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                <th class="py-2 pr-3 font-medium">排名</th>
                <th class="py-2 pr-3 font-medium">轮次</th>
                <th class="py-2 pr-3 font-medium">设计作品</th>
                <th class="py-2 pr-3 font-medium">设计师</th>
                <th class="py-2 font-medium text-right">综合总分</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!filteredProdigy.length">
                <td colspan="5" class="py-6 text-center text-[length:var(--text-xs)] text-ink-3">
                  暂无已结算合格设计上榜。
                </td>
              </tr>
              <tr
                v-for="item in filteredProdigy"
                :key="item.code"
                class="border-b border-line/60 last:border-b-0"
              >
                <td class="py-2 pr-3 font-[family-name:var(--font-mono)]">
                  <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
                </td>
                <td class="py-2 pr-3 whitespace-nowrap text-[length:var(--text-xs)] text-ink-2">
                  {{ item.topicType === '跨局大比' ? `跨局大比 · 第 ${item.round} 轮` : `第 ${item.round} 轮` }}
                </td>
                <td class="py-2 pr-3 min-w-[200px]">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-ink-1">
                      {{ item.generalName || item.prompt }}
                    </span>
                    <AppBadge :variant="item.topicType === '跨局大比' ? 'accent' : 'neutral'" :label="item.topicType" />
                  </div>
                  <div v-if="item.title || (item.generalName && item.prompt)" class="mt-0.5 truncate max-w-xs text-[length:var(--text-xs)] text-ink-3">
                    {{ [item.title, item.generalName ? item.prompt : ''].filter(Boolean).join(' · ') }}
                  </div>
                </td>
                <td class="py-2 pr-3 whitespace-nowrap">
                  <div class="font-medium text-ink-1">
                    <button
                      v-if="item.uid"
                      type="button"
                      class="cursor-pointer font-medium text-ink-1 hover:text-accent hover:underline"
                      @click.stop="profileModal.open(item.uid)"
                    >
                      {{ item.nickname }}
                    </button>
                    <template v-else>{{ item.nickname }}</template>
                    <span v-if="item.playerId" class="ml-1 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                      #{{ item.playerId }}
                    </span>
                  </div>
                </td>
                <td class="py-2 text-right whitespace-nowrap">
                  <span class="font-bold font-[family-name:var(--font-mono)] text-accent">
                    {{ scoreText(item.totalScore) }} 分
                  </span>
                  <div v-if="item.spiritScore" class="text-[11px] text-ink-2 font-[family-name:var(--font-mono)]">
                    基础 {{ scoreText(item.baseScore) }} · 豪意 {{ spiritDeltaText(item.spiritScore) }}
                  </div>
                  <div class="text-[11px] text-ink-3">{{ item.judgeCount }} 位评委</div>
                  <button v-if="item.design" type="button" class="mt-1 cursor-pointer text-sm text-accent hover:underline"
                    @click="openDesign(item)">查看设计与评语</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 2. 小队物资榜（小队局内收获 Top 20） -->
      <div v-else-if="activeLiveTab === 'teamSupplies'" data-testid="live-panel-teamSupplies">
        <div class="sm:hidden divide-y divide-line/60">
          <div
            v-if="!filteredTeamSupplies.length"
            class="py-6 text-center text-[length:var(--text-xs)] text-ink-3"
          >
            暂无小队物资数据。
          </div>
          <article
            v-for="item in filteredTeamSupplies"
            :key="`m-${item.match}:${item.teamId}`"
            class="space-y-1.5 py-3 first:pt-1 last:pb-1"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex min-w-0 items-start gap-2">
                <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
                <div class="min-w-0 font-semibold text-[length:var(--text-sm)] text-ink-1 line-clamp-2 [overflow-wrap:anywhere]">
                  {{ item.team }}
                </div>
              </div>
              <span class="shrink-0 font-bold font-[family-name:var(--font-mono)] text-[length:var(--text-sm)] text-accent">
                {{ money(item.harvest) }}w
              </span>
            </div>
            <div v-if="item.members" class="text-[length:var(--text-xs)] text-ink-3 [overflow-wrap:anywhere]">
              {{ item.members }}
            </div>
            <div class="text-[length:var(--text-xs)] text-ink-2">
              {{ item.memberCount }} 人（行动 {{ item.activeCount }} / 撤离 {{ item.withdrawnCount }} / 淘汰 {{ item.eliminatedCount }}）
            </div>
          </article>
        </div>

        <div class="hidden sm:block overflow-x-auto">
          <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
            <thead>
              <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                <th class="py-2 pr-3 font-medium">排名</th>
                <th class="py-2 pr-3 font-medium">小队与成员</th>
                <th class="py-2 pr-3 font-medium">队伍状态</th>
                <th class="py-2 font-medium text-right">小队局内收获</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!filteredTeamSupplies.length">
                <td colspan="4" class="py-6 text-center text-[length:var(--text-xs)] text-ink-3">
                  暂无小队物资数据。
                </td>
              </tr>
              <tr
                v-for="item in filteredTeamSupplies"
                :key="`${item.match}:${item.teamId}`"
                class="border-b border-line/60 last:border-b-0"
              >
                <td class="py-2 pr-3 font-[family-name:var(--font-mono)]">
                  <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
                </td>
                <td class="py-2 pr-3 max-w-sm">
                  <div class="font-semibold text-ink-1 line-clamp-2 [overflow-wrap:anywhere]" :title="item.team">{{ item.team }}</div>
                  <div v-if="item.members" class="text-[length:var(--text-xs)] text-ink-3">{{ item.members }}</div>
                </td>
                <td class="py-2 pr-3 whitespace-nowrap text-[length:var(--text-xs)] text-ink-2">
                  <span>{{ item.memberCount }} 人</span>
                  <span class="text-ink-3">
                    （行动 {{ item.activeCount }} / 撤离 {{ item.withdrawnCount }} / 淘汰 {{ item.eliminatedCount }}）
                  </span>
                </td>
                <td class="py-2 text-right whitespace-nowrap font-bold font-[family-name:var(--font-mono)] text-accent">
                  {{ money(item.harvest) }}w
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else-if="activeLiveTab === 'eliminations'" class="divide-y divide-line" data-testid="live-panel-eliminations">
        <p v-if="!filteredEliminations.length" class="py-4 text-center text-ink-3">
          {{ liveSearchQuery.trim() ? '未找到匹配的选手' : '暂无已确认的淘汰记录' }}
        </p>
        <div v-for="item in filteredEliminations" :key="item.playerId ?? item.nickname" class="flex items-center gap-3 py-3">
          <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="'#' + item.rank" />
          <div class="min-w-0 flex-1 break-words">
            <button v-if="item.uid" class="font-semibold hover:text-accent hover:underline" @click="profileModal.open(item.uid)">{{ item.nickname }}</button>
            <strong v-else>{{ item.nickname }}</strong>
            <span class="ml-2 text-xs text-ink-3">#{{ item.playerId }}</span>
            <div class="text-sm text-ink-3">{{ item.team }} · {{ item.operator }}</div>
          </div>
          <strong class="shrink-0 text-accent">{{ item.eliminations }} 次淘汰</strong>
        </div>
      </div>

      <!-- 3. 富豪榜（个人局内收获 Top 20） -->
      <div v-else data-testid="live-panel-wealth">
        <div class="sm:hidden divide-y divide-line/60">
          <div
            v-if="!filteredWealth.length"
            class="py-6 text-center text-[length:var(--text-xs)] text-ink-3"
          >
            暂无个人局内收获数据。
          </div>
          <article
            v-for="(item, idx) in filteredWealth"
            :key="`m-${item.match}:${item.nickname}:${idx}`"
            class="flex items-center justify-between gap-2 py-3 first:pt-1 last:pb-1"
          >
            <div class="flex min-w-0 items-center gap-2">
              <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    v-if="item.uid"
                    type="button"
                    class="cursor-pointer font-semibold text-[length:var(--text-sm)] text-ink-1 hover:text-accent hover:underline"
                    @click.stop="profileModal.open(item.uid)"
                  >
                    {{ item.nickname }}
                  </button>
                  <span v-else class="font-semibold text-[length:var(--text-sm)] text-ink-1">{{ item.nickname }}</span>
                  <span v-if="item.playerId" class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                    #{{ item.playerId }}
                  </span>
                </div>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <AppBadge v-if="item.operator" variant="neutral" :label="item.operator" />
                  <AppBadge :variant="wealthStatusVariant(item.status)" :label="wealthStatusLabel(item.status)" />
                </div>
              </div>
            </div>
            <span class="shrink-0 font-bold font-[family-name:var(--font-mono)] text-[length:var(--text-sm)] text-accent">
              {{ money(item.harvest) }}w
            </span>
          </article>
        </div>

        <div class="hidden sm:block overflow-x-auto">
          <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
            <thead>
              <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                <th class="py-2 pr-3 font-medium">排名</th>
                <th class="py-2 pr-3 font-medium">选手</th>
                <th class="py-2 pr-3 font-medium">状态</th>
                <th class="py-2 font-medium text-right">局内收获</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!filteredWealth.length">
                <td colspan="4" class="py-6 text-center text-[length:var(--text-xs)] text-ink-3">
                  暂无个人局内收获数据。
                </td>
              </tr>
              <tr
                v-for="(item, idx) in filteredWealth"
                :key="`${item.match}:${item.nickname}:${idx}`"
                class="border-b border-line/60 last:border-b-0"
              >
                <td class="py-2 pr-3 font-[family-name:var(--font-mono)]">
                  <AppBadge :variant="item.rank <= 3 ? 'accent' : 'neutral'" :label="`#${item.rank}`" />
                </td>
                <td class="py-2 pr-3">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <button
                      v-if="item.uid"
                      type="button"
                      class="cursor-pointer font-semibold text-ink-1 hover:text-accent hover:underline"
                      @click.stop="profileModal.open(item.uid)"
                    >
                      {{ item.nickname }}
                    </button>
                    <span v-else class="font-semibold text-ink-1">{{ item.nickname }}</span>
                    <span v-if="item.playerId" class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                      #{{ item.playerId }}
                    </span>
                    <AppBadge v-if="item.operator" variant="neutral" :label="item.operator" />
                  </div>
                </td>
                <td class="py-2 pr-3">
                  <AppBadge :variant="wealthStatusVariant(item.status)" :label="wealthStatusLabel(item.status)" />
                </td>
                <td class="py-2 text-right whitespace-nowrap font-bold font-[family-name:var(--font-mono)] text-accent">
                  {{ money(item.harvest) }}w
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 终局奖金与非洲之心提示 / 公示 -->
    <div
      v-if="data && !data.published"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-2"
      data-testid="results-pending-notice"
    >
      终局结算并由主办公布后，下方将额外展示完整奖金折算名单、全员带出榜单与非洲之心四项隐藏条件。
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

      <!-- 个人带出与奖金榜 -->
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">终局个人带出与奖金榜</h3>
          <div class="relative w-full sm:w-64">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              v-model="publishedSearchQuery"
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
                  <th class="py-2 pr-3 font-medium">编号</th>
                  <th class="py-2 pr-3 font-medium">昵称</th>
                  <th class="py-2 pr-3 font-medium">带出金额</th>
                  <th class="py-2 font-medium text-right">折算奖金</th>
                </tr>
              </thead>
              <tbody>
                <tr v-if="!filteredPeople.length">
                  <td colspan="5" class="py-4 text-center text-ink-3">没有匹配的选手记录。</td>
                </tr>
                <tr v-for="person in filteredPeople" :key="person.id" class="border-b border-line/60 last:border-b-0">
                  <td class="py-2 pr-3 font-[family-name:var(--font-mono)]">
                    <AppBadge
                      :variant="person.rank <= 3 ? 'accent' : 'neutral'"
                      :label="`#${person.rank}`"
                    />
                  </td>
                  <td class="py-2 pr-3 text-ink-3 font-[family-name:var(--font-mono)] whitespace-nowrap">#{{ person.id }}</td>
                  <td class="py-2 pr-3 font-semibold text-ink-1 whitespace-nowrap">{{ person.nickname }}</td>
                  <td class="py-2 pr-3 font-[family-name:var(--font-mono)] text-ink-1 whitespace-nowrap">{{ money(person.carried) }}w</td>
                  <td class="py-2 text-right font-semibold font-[family-name:var(--font-mono)] text-accent whitespace-nowrap">¥{{ money(person.prize) }}</td>
                </tr>
              </tbody>
          </table>
        </div>
      </section>

      <!-- 小队终局榜 + 非洲之心条件 -->
      <div class="grid gap-[var(--space-2)] lg:grid-cols-2">
        <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
          <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">终局小队带出总额榜</h3>
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
              <thead>
                <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
                  <th class="py-2 pr-3 font-medium">排名</th>
                  <th class="py-2 pr-3 font-medium">小队</th>
                  <th class="py-2 font-medium">带出总额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(team, idx) in data.teams" :key="`${team.match}:${team.team}:${idx}`" class="border-b border-line/60 last:border-b-0">
                  <td class="py-2 pr-3">
                    <AppBadge :variant="idx < 3 ? 'accent' : 'neutral'" :label="`#${idx + 1}`" />
                  </td>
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
