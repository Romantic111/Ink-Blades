<script setup lang="ts">
import { computed, ref } from 'vue';
import { ExternalLink, MapPin, X } from 'lucide-vue-next';
import matchMapImg from '@/assets/contest/match-map.png';
import AppButton from '@/components/ui/AppButton.vue';

type FilterKind = 'spawn' | 'safe' | 'switch' | 'exit' | 'lookout' | 'drop';

const COLS = 'ABCDEFGHIJK';
const UNAVAILABLE = new Set(
  Object.entries({ 1: 'AB', 5: 'AB', 6: 'ABJK', 7: 'ABCDJK', 8: 'ABCGHIJK', 9: 'ABCEFGHIJK' }).flatMap(
    ([row, cols]) => Array.from(cols, (col) => col + row)
  )
);
const STATIONS: Record<string, string> = { F1: '中控', E6: '码头', G7: '东区吊桥' };

const GROUPS: Record<FilterKind, { label: string; badgeText: string; cells: Set<string>; note: string }> = {
  spawn: {
    label: '出生点',
    badgeText: '8 格',
    cells: new Set(['D8', 'E1', 'A2', 'A4', 'H2', 'J1', 'K3', 'J5']),
    note: '开赛时每支队伍从 8 个出生点之一随机出生。',
  },
  safe: {
    label: '大保险格',
    badgeText: '8 格',
    cells: new Set(['F1', 'K2', 'E4', 'F4', 'G4', 'E5', 'G5', 'E6']),
    note: '固定公开题，落入必触发投稿。',
  },
  switch: {
    label: '拉闸点（蓝室 / 离心机室）',
    badgeText: '2 格',
    cells: new Set(['G3', 'E5']),
    note: '到达后可选择拉闸并获得独立拉闸题；双闸拉下后三轮开放 F6 撤离点。',
  },
  exit: {
    label: 'F6 普通撤离点',
    badgeText: '1 格',
    cells: new Set(['F6']),
    note: '双闸拉下后第 3 轮结算开放，位于此格且可行动即可撤离带出全部现金。',
  },
  lookout: {
    label: '瞭望台覆盖范围',
    badgeText: '3 座',
    cells: new Set(
      'E1 F1 G1 E2 F2 G2 D5 E5 F5 D6 E6 F6 E7 F7 D8 E8 F8 G7 H7 G6 H6 I6 I5 J5'.split(' ')
    ),
    note: '在 F1、E6 或 G7 提交合格设计后，可按规则获得瞭望情报。',
  },
  drop: {
    label: 'I7 丢包撤离点',
    badgeText: '1 格',
    cells: new Set(['I7']),
    note: '第 9 轮起开放，每局限 1 人，按当轮基础评审总分择优带出 50% 余额。',
  },
};

const FILTER_ORDER: FilterKind[] = ['spawn', 'safe', 'switch', 'exit', 'lookout', 'drop'];

interface MapCellItem {
  coord: string;
  colIndex: number;
  rowIndex: number;
  disabled: boolean;
  station: string | null;
  optionLabel: string;
}

const allCells: MapCellItem[] = [];
for (let row = 1; row <= 9; row++) {
  for (let ci = 0; ci < COLS.length; ci++) {
    const col = COLS[ci];
    const coord = col + row;
    const disabled = UNAVAILABLE.has(coord);
    const kinds = Object.values(GROUPS)
      .filter((g) => g.cells.has(coord))
      .map((g) => g.label.replace(/（.*?）/g, ''))
      .join('/');
    allCells.push({
      coord,
      colIndex: ci,
      rowIndex: row,
      disabled,
      station: STATIONS[coord] ?? null,
      optionLabel: kinds ? `${coord} · ${kinds}` : coord,
    });
  }
}

const selectableCells = allCells.filter((c) => !c.disabled);
const activeCoord = ref('F6');
const activeFilter = ref<FilterKind | null>(null);
const previewFullMap = ref(false);

function neighborsOf(coord: string): string[] {
  const col = coord.charCodeAt(0);
  const row = Number(coord.slice(1));
  return selectableCells
    .map((c) => c.coord)
    .filter((k) => k !== coord && Math.abs(k.charCodeAt(0) - col) <= 1 && Math.abs(Number(k.slice(1)) - row) <= 1);
}

const nearCoords = computed(() => neighborsOf(activeCoord.value));
const nearSet = computed(() => new Set(nearCoords.value));

const activeTags = computed(() => {
  const coord = activeCoord.value;
  const tags: string[] = [];
  if (STATIONS[coord]) tags.push(`${STATIONS[coord]}瞭望台`);
  for (const key of FILTER_ORDER) {
    if (key === 'lookout' && STATIONS[coord]) continue;
    if (GROUPS[key].cells.has(coord)) tags.push(GROUPS[key].label.replace(/（.*?）/g, ''));
  }
  if (!tags.length) tags.push('普通格位');
  return tags;
});

const activeNote = computed(() => {
  const matched = FILTER_ORDER.filter((k) => GROUPS[k].cells.has(activeCoord.value));
  if (!matched.length) return '出生后首次主动行动或与敌队撞格时触发抽题投稿。';
  return matched.map((k) => GROUPS[k].note).join(' ');
});

function toggleFilter(kind: FilterKind): void {
  activeFilter.value = activeFilter.value === kind ? null : kind;
}

function handleCellKeydown(event: KeyboardEvent, cell: MapCellItem): void {
  const deltaMap: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };
  const delta = deltaMap[event.key];
  if (!delta) return;
  event.preventDefault();
  let ci = cell.colIndex + delta[0];
  let r = cell.rowIndex + delta[1];
  while (ci >= 0 && ci < COLS.length && r >= 1 && r <= 9) {
    const target = COLS[ci] + r;
    if (!UNAVAILABLE.has(target)) {
      activeCoord.value = target;
      const el = document.querySelector(`[data-testid="map-cell-${target}"]`) as HTMLButtonElement | null;
      el?.focus();
      return;
    }
    ci += delta[0];
    r += delta[1];
  }
}

function isHighlighted(coord: string): boolean {
  return Boolean(activeFilter.value && GROUPS[activeFilter.value].cells.has(coord));
}
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div>
        <div class="flex items-center gap-2">
          <MapPin class="size-5 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">航天基地 · 比赛地图（A1–K9）</h2>
        </div>
        <p class="m-0 mt-1 text-[length:var(--text-sm)] text-ink-2">
          点击任意可选格查看点位属性与相邻可达格；点击右侧图例可高亮对应功能点位（支持方向键移动查看）。
        </p>
      </div>
      <AppButton variant="secondary" size="sm" @click="previewFullMap = true">
        <ExternalLink class="size-4" />
        <span>查看高清原图</span>
      </AppButton>
    </section>

    <div class="grid gap-[var(--space-2)] lg:grid-cols-[minmax(0,1fr)_300px]">
      <!-- 交互网格地图 -->
      <figure class="m-0 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-1)]">
        <div class="relative overflow-hidden rounded-[var(--radius-sm)]">
          <img
            :src="matchMapImg"
            alt="航天基地 A1 至 K9 比赛地图，标注出生点、大保险、拉闸点与撤离点"
            width="1382"
            height="1640"
            class="block h-auto w-full select-none"
          />
          <div
            class="absolute inset-0 grid grid-cols-11 grid-rows-9"
            aria-label="A1 至 K9 格位"
          >
            <button
              v-for="cell in allCells"
              :key="cell.coord"
              type="button"
              :disabled="cell.disabled"
              :aria-label="cell.disabled ? `${cell.coord} 不可选` : cell.coord"
              :aria-pressed="!cell.disabled && activeCoord === cell.coord"
              :title="cell.station ? `${cell.station}瞭望台` : cell.coord"
              :data-testid="`map-cell-${cell.coord}`"
              class="relative min-h-0 border-0 p-0 transition-colors focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-accent"
              :class="[
                cell.disabled
                  ? 'cursor-default bg-transparent'
                  : activeCoord === cell.coord
                    ? 'z-10 cursor-pointer bg-accent/30 ring-2 ring-inset ring-accent'
                    : isHighlighted(cell.coord)
                      ? 'cursor-pointer bg-accent-soft/90 ring-2 ring-inset ring-accent'
                      : nearSet.has(cell.coord)
                        ? 'cursor-pointer bg-surface/35 ring-1 ring-inset ring-ink-1/60'
                        : 'cursor-pointer bg-transparent hover:bg-accent-soft/60 hover:ring-1 hover:ring-inset hover:ring-accent',
              ]"
              @click="activeCoord = cell.coord"
              @keydown="handleCellKeydown($event, cell)"
            >
              <span
                v-if="cell.station"
                class="pointer-events-none absolute top-0.5 right-0.5 rounded-[var(--radius-sm)] bg-accent px-1 text-[10px] leading-tight font-bold text-accent-ink"
              >
                瞭望
              </span>
            </button>
          </div>
        </div>
      </figure>

      <!-- 右侧情报与图例 -->
      <aside class="h-fit space-y-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] lg:sticky lg:top-[var(--space-2)]">
        <div class="text-[length:var(--text-md)] font-bold text-ink-1">格位情报</div>

        <div class="flex flex-wrap items-center gap-[var(--space-1)]">
          <span
            class="min-w-16 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-1 text-center text-[length:var(--text-xl)] font-bold text-accent font-[family-name:var(--font-mono)]"
            data-testid="map-active-coord"
          >
            {{ activeCoord }}
          </span>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="tag in activeTags"
              :key="tag"
              class="rounded-[var(--radius-full)] border border-line bg-canvas px-2.5 py-0.5 text-[length:var(--text-xs)] font-semibold text-ink-2"
            >
              {{ tag }}
            </span>
          </div>
        </div>

        <p class="m-0 text-[length:var(--text-sm)] leading-[var(--leading-sm)] text-ink-2">
          {{ activeNote }}
        </p>

        <div class="rounded-[var(--radius-sm)] bg-canvas px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-ink-2">
          <span>相邻可达格（{{ nearCoords.length }}）：</span>
          <span class="font-semibold text-accent font-[family-name:var(--font-mono)]">
            {{ nearCoords.join(' · ') || '无' }}
          </span>
        </div>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">快速跳转坐标</span>
          <select
            v-model="activeCoord"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <option v-for="c in selectableCells" :key="c.coord" :value="c.coord">
              {{ c.optionLabel }}
            </option>
          </select>
        </label>

        <div class="space-y-1.5">
          <div class="text-[length:var(--text-xs)] font-semibold text-ink-3">点位图例（点击高亮）</div>
          <div class="space-y-1">
            <button
              v-for="key in FILTER_ORDER"
              :key="key"
              type="button"
              :aria-pressed="activeFilter === key"
              :data-testid="`map-legend-${key}`"
              class="flex w-full items-center justify-between rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-left text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
              :class="
                activeFilter === key
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
              "
              @click="toggleFilter(key)"
            >
              <span>{{ GROUPS[key].label }}</span>
              <span class="text-ink-3 font-[family-name:var(--font-mono)]">{{ GROUPS[key].badgeText }}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>

    <!-- 地图高清原图弹窗 -->
    <div
      v-if="previewFullMap"
      class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-ink-1/80 p-[var(--space-3)]"
      @click.self="previewFullMap = false"
    >
      <div class="flex w-full max-w-4xl items-center justify-between text-accent-ink">
        <span class="text-[length:var(--text-sm)] font-medium">航天基地 · A1–K9 比赛地图原图</span>
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[var(--radius-full)] bg-surface/20 hover:bg-surface/40 cursor-pointer"
          aria-label="关闭预览"
          @click="previewFullMap = false"
        >
          <X class="size-4" />
        </button>
      </div>
      <img
        :src="matchMapImg"
        alt="航天基地 A1–K9 高清原图"
        class="max-h-[82vh] max-w-full rounded-[var(--radius-md)] object-contain shadow-lg"
      />
    </div>
  </div>
</template>
