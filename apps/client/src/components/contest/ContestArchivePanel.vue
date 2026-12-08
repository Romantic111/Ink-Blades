<script setup lang="ts">
/**
 * 多届赛事框架与历届获奖作品档案馆
 */
import { computed, onMounted, ref, watch } from 'vue';
import { Archive, Award, Calendar, Sparkles, Trophy } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { ContestArchiveEntry, ContestSeason } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const props = defineProps<{
  seasonId?: number | null;
}>();

const emit = defineEmits<{
  selectSeason: [id: number];
  enterActiveSjd: [];
}>();

const seasons = ref<ContestSeason[]>([]);
const selectedId = ref<number | null>(props.seasonId ?? null);
const entries = ref<ContestArchiveEntry[]>([]);
const loadingList = ref(false);
const loadingEntries = ref(false);

const activeSeason = computed(() => seasons.value.find((s) => s.id === selectedId.value) ?? seasons.value[0] ?? null);

function statusLabel(status: ContestSeason['status']): string {
  if (status === 'active') return '进行中';
  if (status === 'upcoming') return '筹备中';
  return '已归档';
}

async function loadSeasons(): Promise<void> {
  loadingList.value = true;
  try {
    const res = await platformApi.getSeasons();
    seasons.value = res.seasons;
    if (!selectedId.value || !res.seasons.some((s) => s.id === selectedId.value)) {
      selectedId.value = props.seasonId && res.seasons.some((s) => s.id === props.seasonId)
        ? props.seasonId
        : (res.seasons[0]?.id ?? null);
    }
  } finally {
    loadingList.value = false;
  }
}

async function loadArchives(id: number): Promise<void> {
  loadingEntries.value = true;
  try {
    const res = await platformApi.getSeasonArchives(id);
    entries.value = res.entries;
  } finally {
    loadingEntries.value = false;
  }
}

function chooseSeason(id: number): void {
  selectedId.value = id;
  emit('selectSeason', id);
}

watch(
  () => props.seasonId,
  (val) => {
    if (val && val !== selectedId.value) {
      selectedId.value = val;
    }
  }
);

watch(
  () => activeSeason.value?.id,
  (id) => {
    if (id) {
      void loadArchives(id);
    }
  },
  { immediate: true }
);

onMounted(() => {
  void loadSeasons();
});
</script>

<template>
  <div class="space-y-[var(--space-3)]" data-testid="contest-archive-panel">
    <!-- 顶部横幅与多届赛事卡片切换 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Archive class="size-5 text-accent" />
          <div>
            <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">多届赛事与历届档案馆</h2>
            <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
              每届主题赛季规则、赛况总结与获奖优秀 DIY 武将归档留存
            </p>
          </div>
        </div>
        <AppButton
          v-if="activeSeason?.slug === 's1-sjd-action'"
          size="sm"
          @click="emit('enterActiveSjd')"
        >
          <Trophy class="size-3.5" />
          <span>回到三角D行动赛区</span>
        </AppButton>
      </div>

      <p v-if="loadingList && !seasons.length" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
        加载赛事列表...
      </p>
      <div v-else class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="s in seasons"
          :key="s.id"
          type="button"
          class="flex cursor-pointer flex-col justify-between gap-1.5 rounded-[var(--radius-sm)] border p-3 text-left transition-colors"
          :class="
            activeSeason?.id === s.id
              ? 'border-accent bg-accent-soft'
              : 'border-line bg-canvas hover:border-ink-3'
          "
          :data-testid="`contest-season-card-${s.id}`"
          @click="chooseSeason(s.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-[length:var(--text-sm)] font-bold text-ink-1">{{ s.name }}</span>
            <AppBadge :variant="s.status === 'active' ? 'accent' : 'neutral'" :label="statusLabel(s.status)" />
          </div>
          <p v-if="s.subtitle" class="m-0 truncate text-[length:var(--text-xs)] text-ink-2">{{ s.subtitle }}</p>
          <div class="flex items-center justify-between text-[11px] text-ink-3">
            <span class="inline-flex items-center gap-1">
              <Calendar class="size-3" />
              {{ s.startDate || '待定' }}{{ s.endDate ? ` ~ ${s.endDate}` : '' }}
            </span>
            <span>归档 {{ s.archiveCount }} 件</span>
          </div>
        </button>
      </div>
    </section>

    <!-- 当前选定届次详情 + 获奖作品墙 -->
    <template v-if="activeSeason">
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Trophy class="size-4 text-accent" />
            <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">{{ activeSeason.name }}</h3>
            <AppBadge :variant="activeSeason.status === 'active' ? 'accent' : 'neutral'" :label="statusLabel(activeSeason.status)" />
          </div>
          <span class="text-[length:var(--text-xs)] text-ink-3">{{ activeSeason.subtitle }}</span>
        </div>
        <p v-if="activeSeason.theme" class="m-0 text-[length:var(--text-sm)] text-ink-1">{{ activeSeason.theme }}</p>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="rounded-[var(--radius-sm)] bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-2">
            <div class="font-semibold text-ink-1">赛制概述</div>
            <p class="m-0 mt-1 leading-relaxed">{{ activeSeason.rulesSummary || '待补充' }}</p>
          </div>
          <div class="rounded-[var(--radius-sm)] bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-2">
            <div class="font-semibold text-ink-1">冠军与荣誉战报</div>
            <p class="m-0 mt-1 leading-relaxed">{{ activeSeason.championSummary || '暂未录入战报' }}</p>
          </div>
        </div>
      </section>

      <section class="space-y-1.5">
        <h3 class="m-0 flex items-center gap-1.5 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
          <Award class="size-4 text-accent" />
          <span>获奖与精选归档作品（{{ entries.length }}）</span>
        </h3>
        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <p v-if="loadingEntries" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
            加载归档作品中...
          </p>
          <p v-else-if="!entries.length" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
            本届赛事暂无归档获奖作品，主办可在管理后台录入获奖记录。
          </p>
          <div v-else class="grid gap-2 sm:grid-cols-2">
            <article
              v-for="entry in entries"
              :key="entry.id"
              class="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas p-3"
              :data-testid="`contest-archive-entry-${entry.id}`"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <AppBadge variant="accent" :label="entry.rankLabel" />
                  <span class="text-[length:var(--text-sm)] font-bold text-ink-1">{{ entry.workTitle }}</span>
                </div>
                <AppBadge variant="neutral" :label="entry.faction" />
              </div>
              <div class="flex flex-wrap items-center gap-2 text-[length:var(--text-xs)] text-ink-2">
                <span class="inline-flex items-center gap-1">
                  <Sparkles class="size-3 text-accent" />
                  {{ entry.awardTitle }}
                </span>
                <span>· 作者：{{ entry.authorName }}</span>
                <span v-if="entry.score" class="text-accent font-semibold">· {{ entry.score }}</span>
              </div>
              <p v-if="entry.summary" class="m-0 text-[length:var(--text-xs)] leading-relaxed text-ink-2">
                {{ entry.summary }}
              </p>
            </article>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
