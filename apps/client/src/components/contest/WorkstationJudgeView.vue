<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { ArrowRight, CheckCircle2, RefreshCw } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { JudgeEntry } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const matchLabel = (id: number) => `第 ${Math.floor((id - 1) / 30) + 1} 局 · 第 ${((id - 1) % 30) + 1} 轮`;

type ReviewFilter = 'all' | 'pending' | 'done';

const loading = ref(false);
const saving = ref(false);
const entries = ref<JudgeEntry[]>([]);
const selectedRound = ref<number>(0);
const statusFilter = ref<ReviewFilter>('all');
const activeCode = ref<string | null>(null);
const statusMessage = ref('');
const errorText = ref('');
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pollPending = false;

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

const filteredEntries = computed(() => {
  if (statusFilter.value === 'pending') return currentEntries.value.filter((e) => !e.decision);
  if (statusFilter.value === 'done') return currentEntries.value.filter((e) => Boolean(e.decision));
  return currentEntries.value;
});

const doneCount = computed(() =>
  currentEntries.value.filter((e) => Boolean(e.decision)).length
);

const progressPct = computed(() =>
  currentEntries.value.length ? Math.round((doneCount.value / currentEntries.value.length) * 100) : 0
);

const activeEntry = computed(() =>
  currentEntries.value.find((e) => e.code === activeCode.value) ?? filteredEntries.value[0] ?? null
);

const canGradeActive = computed(() => {
  const phase = activeEntry.value?.phase ?? 'review';
  return ['move', 'submission', 'review'].includes(phase);
});

function applyEntryToScoreForm(entry: JudgeEntry | null): void {
  if (!entry) return;
  scoreForm.decision = entry.decision === 'disqualified' ? 'disqualified' : 'qualified';
  scoreForm.base = entry.base !== null && entry.base !== undefined ? String(entry.base) : '';
  scoreForm.spirit = entry.spirit !== null && entry.spirit !== undefined ? String(entry.spirit) : '0';
  scoreForm.comment = entry.comment ?? '';
}

function syncSelection(): void {
  if (!rounds.value.length) {
    selectedRound.value = 0;
    activeCode.value = null;
    return;
  }
  if (!rounds.value.includes(selectedRound.value)) {
    selectedRound.value = rounds.value[0];
  }
  const pool = filteredEntries.value.length ? filteredEntries.value : currentEntries.value;
  if (!activeCode.value || !currentEntries.value.some((e) => e.code === activeCode.value)) {
    activeCode.value = pool[0]?.code ?? null;
  }
}

// 仅在切换当前评阅卷号时同步表单，避免后台静默刷新覆盖正在输入的评分或评语
watch(
  () => activeEntry.value?.code ?? null,
  (nextCode, prevCode) => {
    if (nextCode && nextCode !== prevCode) {
      applyEntryToScoreForm(activeEntry.value);
    }
  },
  { immediate: true }
);

async function loadJudge(silent = false): Promise<void> {
  if (pollPending) return;
  pollPending = true;
  if (!silent) {
    loading.value = true;
    errorText.value = '';
  }
  try {
    const res = await platformApi.getReviewJudge();
    entries.value = res.entries;
    syncSelection();
  } catch (err) {
    if (!silent) {
      errorText.value = err instanceof Error ? err.message : '加载评委作品列表失败。';
    }
  } finally {
    if (!silent) loading.value = false;
    pollPending = false;
  }
}

function handleRoundChange(): void {
  activeCode.value = null;
  syncSelection();
}

function handleFilterChange(next: ReviewFilter): void {
  statusFilter.value = next;
  if (filteredEntries.value.length && !filteredEntries.value.some((e) => e.code === activeCode.value)) {
    activeCode.value = filteredEntries.value[0].code;
  }
}

function pickNextUnscored(): boolean {
  const next =
    currentEntries.value.find((e) => !e.decision && e.code !== activeCode.value) ??
    currentEntries.value.find((e) => !e.decision);
  if (!next) return false;
  if (statusFilter.value === 'done') statusFilter.value = 'all';
  activeCode.value = next.code;
  return true;
}

async function saveScore(advance: boolean): Promise<void> {
  if (!activeEntry.value || !canGradeActive.value) return;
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
      applyEntryToScoreForm(activeEntry.value);
      statusMessage.value = moved
        ? '评分已保存，已切至下一份待评作品。'
        : '评分已保存，本轮已投稿作品已全部评完！';
    } else {
      applyEntryToScoreForm(activeEntry.value);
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
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && !document.hidden) {
      void loadJudge(true);
    }
  }, 5000);
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <div class="space-y-[var(--space-2)]" data-testid="workstation-judge-view">
    <!-- 顶部轮次、筛选与进度工具栏 -->
    <div class="flex flex-wrap items-center gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
      <label class="flex items-center gap-2 text-[length:var(--text-sm)] text-ink-1">
        <span class="font-medium text-ink-2">轮次</span>
        <select
          v-model.number="selectedRound"
          class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
          @change="handleRoundChange"
        >
          <option v-if="!rounds.length" :value="0">暂无已投稿轮次</option>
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

      <div class="flex flex-wrap items-center gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          :disabled="doneCount >= currentEntries.length"
          @click="
            if (!pickNextUnscored()) {
              statusMessage = '本轮所有已投稿作品均已评完。';
            }
          "
        >
          <ArrowRight class="size-3.5" aria-hidden="true" />
          <span>下一份待评</span>
        </AppButton>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="loadJudge()">
          <RefreshCw class="size-3.5" aria-hidden="true" />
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

    <div class="grid gap-[var(--space-2)] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)]">
      <!-- 左侧匿名投稿列表（盲审：不展示地图与坐标） -->
      <aside class="h-fit rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-1">
            盲审投稿队列（{{ filteredEntries.length }}）
          </h3>
          <div class="flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas p-0.5">
            <button
              v-for="[key, label] in [
                ['all', '全部'],
                ['pending', '待评'],
                ['done', '已评'],
              ] as const"
              :key="key"
              type="button"
              class="rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer transition-colors"
              :class="statusFilter === key ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:text-ink-1'"
              @click="handleFilterChange(key)"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <p v-if="!filteredEntries.length" class="m-0 py-4 text-center text-[length:var(--text-sm)] text-ink-3">
          {{ currentEntries.length ? '当前筛选下暂无稿件' : '暂无已确认提交的玩家稿件' }}
        </p>

        <div v-else class="max-h-[62dvh] space-y-1.5 overflow-y-auto pr-0.5">
          <button
            v-for="(item, idx) in filteredEntries"
            :key="item.code"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-[var(--space-2)] py-[var(--space-1)] text-left transition-colors cursor-pointer"
            :class="
              activeEntry?.code === item.code
                ? 'border-accent bg-accent-soft text-ink-1'
                : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
            "
            @click="activeCode = item.code"
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center gap-1.5">
                <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                  #{{ idx + 1 }}
                </span>
                <span class="truncate text-[length:var(--text-sm)] font-semibold text-ink-1">
                  {{ item.generalName || '未命名武将' }}
                </span>
              </div>
              <div class="truncate text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                {{ item.code }}
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <CheckCircle2 v-if="item.decision" class="size-3.5 text-accent" aria-hidden="true" />
              <AppBadge
                :variant="item.decision ? 'accent' : 'neutral'"
                :label="
                  item.decision
                    ? item.decision === 'qualified'
                      ? '已评 · 合格'
                      : '已评 · 不合格'
                    : '待评'
                "
              />
            </div>
          </button>
        </div>

        <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
          盲审模式：仅展示已确认投稿的稿件内容与匿名卷号，隐藏地图与来源信息。
        </p>
      </aside>

      <!-- 右侧投稿详情与评分表 -->
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            {{ activeEntry ? `${activeEntry.generalName || '未命名武将'} · ${activeEntry.code}` : '暂无待阅稿件' }}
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

        <!-- 稿件详情 -->
        <div v-if="activeEntry" class="space-y-2">
          <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">题目</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.prompt || '—' }}
            </p>
          </div>

          <div class="grid gap-2 sm:grid-cols-3">
            <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="mb-0.5 text-[length:var(--text-xs)] font-semibold text-accent">武将名</div>
              <div class="break-words text-[length:var(--text-sm)] font-semibold text-ink-1">
                {{ activeEntry.generalName || '—' }}
              </div>
            </div>
            <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="mb-0.5 text-[length:var(--text-xs)] font-semibold text-accent">血量</div>
              <div class="break-words text-[length:var(--text-sm)] font-semibold text-ink-1">
                {{ activeEntry.hp || '—' }}
              </div>
            </div>
            <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
              <div class="mb-0.5 text-[length:var(--text-xs)] font-semibold text-accent">称号</div>
              <div class="break-words text-[length:var(--text-sm)] text-ink-1">
                {{ activeEntry.title || '—' }}
              </div>
            </div>
          </div>

          <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">技能描述</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.skill || '—' }}
            </p>
          </div>

          <div
            v-if="activeEntry.faq"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">FAQ</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.faq }}
            </p>
          </div>

          <div
            v-if="activeEntry.designIdea"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">设计思路</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.designIdea }}
            </p>
          </div>

          <!-- 兼容历史旧版字段 -->
          <div
            v-if="activeEntry.explanation"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-ink-2">设计说明（旧版字段）</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-2">
              {{ activeEntry.explanation }}
            </p>
          </div>
          <div
            v-if="activeEntry.example"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-ink-2">设计思路（旧版字段）</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-2">
              {{ activeEntry.example }}
            </p>
          </div>

          <p
            v-if="!canGradeActive"
            class="m-0 rounded-[var(--radius-sm)] border border-line bg-subtle px-3 py-2 text-[length:var(--text-xs)] text-ink-2"
          >
            本轮已结算，当前评分仅供查看。
          </p>

          <!-- 评分表单 -->
          <form class="space-y-[var(--space-2)] border-t border-line pt-[var(--space-2)]" @submit.prevent="saveScore(false)">
            <fieldset :disabled="!canGradeActive || saving" class="space-y-[var(--space-2)] border-0 p-0 m-0">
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

              <div v-if="canGradeActive" class="flex flex-wrap gap-[var(--space-1)]">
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
            </fieldset>
          </form>
        </div>

        <p v-else class="m-0 text-[length:var(--text-sm)] text-ink-3">
          这一轮暂时没有已确认提交的作品，等待选手确认投稿后将直接出现在此处。
        </p>
      </section>
    </div>
  </div>
</template>
