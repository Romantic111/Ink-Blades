<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ArrowRight, CheckCircle2, RefreshCw } from 'lucide-vue-next';
import mapLegacyImg from '@/assets/contest/map.png';
import matchMapImg from '@/assets/contest/match-map.png';
import { platformApi } from '@/api/client';
import type { JudgeEntry } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const matchLabel = (id: number) => `第 ${Math.floor((id - 1) / 30) + 1} 局 · 第 ${((id - 1) % 30) + 1} 轮`;

const loading = ref(false);
const saving = ref(false);
const entries = ref<JudgeEntry[]>([]);
const selectedRound = ref<number>(0);
const activeCell = ref<string | null>(null);
const activeCode = ref<string | null>(null);
const statusMessage = ref('');
const errorText = ref('');

const scoreForm = reactive<{
  decision: 'qualified' | 'disqualified';
  base: string;
  spirit: string;
  comment: string;
}>({
  decision: 'qualified',
  base: '',
  spirit: '0',
  comment: '',
});

const rounds = computed(() =>
  [...new Set(entries.value.map((e) => e.round))].sort((a, b) => b - a)
);

const currentEntries = computed(() =>
  entries.value.filter((e) => e.round === selectedRound.value)
);

const doneCount = computed(() =>
  currentEntries.value.filter((e) => Boolean(e.decision)).length
);

const progressPct = computed(() =>
  currentEntries.value.length ? Math.round((doneCount.value / currentEntries.value.length) * 100) : 0
);

const isLegacyMap = computed(() => (currentEntries.value[0]?.mapVersion ?? 2) === 1);
const firstColumnCode = computed(() => (isLegacyMap.value ? 68 : 64));

const mapCells = computed(() => {
  const map = new Map<string, JudgeEntry[]>();
  for (const item of currentEntries.value) {
    const arr = map.get(item.cell) ?? [];
    arr.push(item);
    map.set(item.cell, arr);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cell, items]) => {
      const finished = items.filter((i) => Boolean(i.decision)).length;
      return {
        cell,
        items,
        finished,
        total: items.length,
        allDone: finished === items.length,
        gridColumn: cell.charCodeAt(0) - firstColumnCode.value,
        gridRow: Number(cell.slice(1)),
      };
    });
});

const cellQueue = computed(() =>
  currentEntries.value.filter((e) => e.cell === activeCell.value)
);

const activeEntry = computed(() =>
  cellQueue.value.find((e) => e.code === activeCode.value) ?? cellQueue.value[0] ?? null
);

function syncSelection(): void {
  if (!rounds.value.length) {
    selectedRound.value = 0;
    activeCell.value = null;
    activeCode.value = null;
    return;
  }
  if (!rounds.value.includes(selectedRound.value)) {
    selectedRound.value = rounds.value[0];
  }
  const locations = mapCells.value.map((c) => c.cell);
  if (!activeCell.value || !locations.includes(activeCell.value)) {
    activeCell.value = locations[0] ?? null;
  }
  const list = cellQueue.value;
  if (!activeCode.value || !list.some((e) => e.code === activeCode.value)) {
    activeCode.value = list[0]?.code ?? null;
  }
}

watch(activeEntry, (entry) => {
  if (!entry) return;
  scoreForm.decision = entry.decision === 'disqualified' ? 'disqualified' : 'qualified';
  scoreForm.base = entry.base !== null && entry.base !== undefined ? String(entry.base) : '';
  scoreForm.spirit = entry.spirit !== null && entry.spirit !== undefined ? String(entry.spirit) : '0';
  scoreForm.comment = entry.comment ?? '';
}, { immediate: true });

async function loadJudge(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    const res = await platformApi.getReviewJudge();
    entries.value = res.entries;
    syncSelection();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '加载评委作品列表失败。';
  } finally {
    loading.value = false;
  }
}

function handleRoundChange(): void {
  activeCell.value = null;
  activeCode.value = null;
  syncSelection();
}

function pickNextUnscored(): boolean {
  const next =
    currentEntries.value.find((e) => !e.decision && e.code !== activeCode.value) ??
    currentEntries.value.find((e) => !e.decision);
  if (!next) return false;
  activeCell.value = next.cell;
  activeCode.value = next.code;
  return true;
}

async function saveScore(advance: boolean): Promise<void> {
  if (!activeEntry.value) return;
  errorText.value = '';
  statusMessage.value = '';

  const qualified = scoreForm.decision === 'qualified';
  if (qualified) {
    const baseNum = Number(scoreForm.base);
    const spiritNum = Number(scoreForm.spirit);
    if (!scoreForm.base.trim() || Number.isNaN(baseNum) || baseNum < 0 || baseNum > 10) {
      errorText.value = '请填写 0–10 之间的基础分。';
      return;
    }
    if (Number.isNaN(spiritNum) || spiritNum < -2 || spiritNum > 2) {
      errorText.value = '豪意值须在 -2 至 +2 之间。';
      return;
    }
  } else if (!scoreForm.comment.trim()) {
    errorText.value = '判定不合格（弃权）时必须填写原因。';
    return;
  }

  saving.value = true;
  try {
    await platformApi.submitJudgeScore({
      code: activeEntry.value.code,
      decision: scoreForm.decision,
      base: qualified ? Number(scoreForm.base) : 0,
      spirit: qualified ? Number(scoreForm.spirit) : 0,
      comment: scoreForm.comment,
    });
    await loadJudge();
    if (advance) {
      const moved = pickNextUnscored();
      statusMessage.value = moved
        ? '评分已保存，已切至下一份待评作品。'
        : '评分已保存，本轮作品已全部评完！';
    } else {
      statusMessage.value = '评分已保存。';
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '保存评分失败。';
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadJudge();
});
</script>

<template>
  <div class="space-y-[var(--space-2)]" data-testid="workstation-judge-view">
    <!-- 顶部轮次与进度工具栏 -->
    <div class="flex flex-wrap items-center gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
      <label class="flex items-center gap-2 text-[length:var(--text-sm)] text-ink-1">
        <span class="font-medium text-ink-2">轮次</span>
        <select
          v-model.number="selectedRound"
          class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
          @change="handleRoundChange"
        >
          <option v-if="!rounds.length" :value="0">暂无已锁稿轮次</option>
          <option v-for="r in rounds" :key="r" :value="r">{{ matchLabel(r) }}</option>
        </select>
      </label>

      <div class="flex flex-1 items-center gap-2 min-w-44">
        <span class="text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]">
          {{ doneCount }} / {{ currentEntries.length }} 已评
        </span>
        <div class="h-2 flex-1 overflow-hidden rounded-[var(--radius-full)] bg-subtle">
          <div class="h-full bg-accent transition-all" :style="{ width: `${progressPct}%` }" />
        </div>
      </div>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          :disabled="doneCount >= currentEntries.length"
          @click="
            if (!pickNextUnscored()) {
              statusMessage = '本轮所有作品均已评完。';
            }
          "
        >
          <ArrowRight class="size-3.5" />
          <span>下一份待评</span>
        </AppButton>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="loadJudge">
          <RefreshCw class="size-3.5" />
          <span>刷新作品</span>
        </AppButton>
      </div>
    </div>

    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>
    <div
      v-if="statusMessage"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1"
    >
      {{ statusMessage }}
    </div>

    <div class="grid gap-[var(--space-2)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <!-- 左侧赛图亮格 -->
      <div class="h-fit rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-2">
        <div class="relative overflow-hidden rounded-[var(--radius-sm)]">
          <img
            :src="isLegacyMap ? mapLegacyImg : matchMapImg"
            :alt="isLegacyMap ? '航天基地旧版 E1 至 M9 赛图' : '航天基地 A1 至 K9 比赛地图'"
            class="block h-auto w-full select-none"
          />
          <div
            class="absolute inset-0 grid grid-rows-9 gap-0.5"
            :class="isLegacyMap ? 'grid-cols-9' : 'grid-cols-11'"
          >
            <button
              v-for="item in mapCells"
              :key="item.cell"
              type="button"
              :style="{ gridColumn: item.gridColumn, gridRow: item.gridRow }"
              :aria-pressed="activeCell === item.cell"
              :aria-label="`${item.cell}，${item.finished} / ${item.total} 已评`"
              class="flex items-center justify-center rounded-[var(--radius-sm)] border text-[11px] font-bold font-[family-name:var(--font-mono)] cursor-pointer transition-colors"
              :class="
                activeCell === item.cell
                  ? 'z-10 border-accent bg-accent text-accent-ink'
                  : item.allDone
                    ? 'border-accent bg-surface/85 text-accent'
                    : 'border-ink-1/70 bg-surface/80 text-ink-1 hover:bg-accent-soft'
              "
              @click="
                activeCell = item.cell;
                activeCode = item.items[0]?.code ?? null;
              "
            >
              {{ item.cell }}
            </button>
          </div>
        </div>
        <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
          亮格为本轮有待评作品的格位，高对比边框代表该格已全部评完。
        </p>
      </div>

      <!-- 右侧队列与评分表 -->
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            {{ activeCell ? `${activeCell} · 设计作品` : mapCells.length ? '选择亮起的格位' : '暂无已开放的作品' }}
          </h3>
          <AppBadge
            v-if="activeEntry"
            :variant="activeEntry.decision ? 'accent' : 'neutral'"
            :label="
              activeEntry.decision
                ? activeEntry.decision === 'qualified'
                  ? '已评 · 合格'
                  : '已评 · 不合格'
                : '待评分'
            "
          />
        </div>

        <!-- 同格投稿队列 -->
        <div v-if="cellQueue.length" class="flex flex-wrap gap-1.5">
          <button
            v-for="item in cellQueue"
            :key="item.code"
            type="button"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
            :class="
              activeEntry?.code === item.code
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
            "
            @click="activeCode = item.code"
          >
            <CheckCircle2 v-if="item.decision" class="size-3.5 text-accent" />
            <span>{{ item.code }} · {{ item.decision ? '已评' : '待评' }}</span>
          </button>
        </div>

        <!-- 稿件详情 -->
        <div v-if="activeEntry" class="space-y-2">
          <div
            v-for="[fieldKey, fieldLabel] in [
              ['prompt', '格位题目'],
              ['skill', '技能文本'],
              ['explanation', '设计说明'],
              ['example', '设计思路'],
            ]"
            :key="fieldKey"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">{{ fieldLabel }}</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry[fieldKey as keyof JudgeEntry] || '—' }}
            </p>
          </div>

          <!-- 评分表单 -->
          <form class="space-y-[var(--space-2)] border-t border-line pt-[var(--space-2)]" @submit.prevent="saveScore(false)">
            <div class="space-y-1">
              <span class="block text-[length:var(--text-xs)] font-semibold text-ink-2">稿件判定</span>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="rounded-[var(--radius-sm)] border py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
                  :class="
                    scoreForm.decision === 'qualified'
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink-2'
                  "
                  @click="scoreForm.decision = 'qualified'"
                >
                  合格
                </button>
                <button
                  type="button"
                  class="rounded-[var(--radius-sm)] border py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
                  :class="
                    scoreForm.decision === 'disqualified'
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-ink-2'
                  "
                  @click="scoreForm.decision = 'disqualified'"
                >
                  不合格（弃权）
                </button>
              </div>
            </div>

            <div v-if="scoreForm.decision === 'qualified'" class="grid gap-[var(--space-1)] sm:grid-cols-2">
              <label class="space-y-1">
                <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">基础分（0–10）</span>
                <input
                  v-model="scoreForm.base"
                  type="number"
                  min="0"
                  max="10"
                  step="0.1"
                  placeholder="例如 7.5"
                  class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
                />
              </label>
              <label class="space-y-1">
                <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">豪意值（−2 至 +2）</span>
                <input
                  v-model="scoreForm.spirit"
                  type="number"
                  min="-2"
                  max="2"
                  step="0.1"
                  class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
                />
              </label>
            </div>

            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">
                {{ scoreForm.decision === 'qualified' ? '评语（可选）' : '不合格原因（必填）' }}
              </span>
              <textarea
                v-model="scoreForm.comment"
                rows="3"
                maxlength="2000"
                placeholder="填写给分理由或改进建议；判定不合格时必填"
                class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>

            <div class="flex flex-wrap gap-[var(--space-1)]">
              <AppButton type="submit" size="sm" :loading="saving">保存评分</AppButton>
              <AppButton
                variant="secondary"
                size="sm"
                :disabled="saving"
                @click="saveScore(true)"
              >
                保存并评下一份
              </AppButton>
            </div>
          </form>
        </div>

        <p v-else class="m-0 text-[length:var(--text-sm)] text-ink-3">
          当前轮次暂无可评分作品，或请在左侧点击亮起的格位。
        </p>
      </section>
    </div>
  </div>
</template>
