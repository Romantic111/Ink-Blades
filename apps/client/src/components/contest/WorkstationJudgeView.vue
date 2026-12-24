<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { ArrowRight, CheckCircle2, RefreshCw } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { JudgeEntry } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { clearWorkbenchDraft, loadWorkbenchDraft, saveWorkbenchDraft } from '@/utils/workbenchDrafts';

type ReviewFilter = 'all' | 'pending' | 'done';
type JudgeScoreDraft = { base: string; spirit: string; comment: string };

const authStore = useAuthStore();
const judgeDraftUid = () => authStore.user?.uid ?? null;
const JUDGE_ACTIVE_KEY = 'ib-judge-active-code';
let syncingForm = false;

const loading = ref(false);
const saving = ref(false);
const entries = ref<JudgeEntry[]>([]);
const statusFilter = ref<ReviewFilter>('all');
const activeCode = ref<string | null>(null);
const statusMessage = ref('');
const errorText = ref('');
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pendingLoad: Promise<void> | null = null;

const scoreForm = reactive<{
  base: number | string;
  spirit: number | string;
  comment: string;
}>({
  base: '',
  spirit: '0',
  comment: '',
});

const filteredEntries = computed(() => {
  if (statusFilter.value === 'pending') return entries.value.filter((e) => !e.decision);
  if (statusFilter.value === 'done') return entries.value.filter((e) => Boolean(e.decision));
  return entries.value;
});

const doneCount = computed(() =>
  entries.value.filter((e) => Boolean(e.decision)).length
);

const progressPct = computed(() =>
  entries.value.length ? Math.round((doneCount.value / entries.value.length) * 100) : 0
);

const activeEntry = computed(() =>
  entries.value.find((e) => e.code === activeCode.value) ?? filteredEntries.value[0] ?? null
);

const canGradeActive = computed(() => {
  const phase = activeEntry.value?.phase ?? 'review';
  return Boolean(activeEntry.value) && ['move', 'submission', 'review'].includes(phase);
});

function applyEntryToScoreForm(entry: JudgeEntry | null): void {
  if (!entry) return;
  syncingForm = true;
  const saved = loadWorkbenchDraft<JudgeScoreDraft>('judge', judgeDraftUid(), entry.code);
  scoreForm.base = saved?.base ?? (entry.base !== null && entry.base !== undefined ? String(entry.base) : '');
  scoreForm.spirit = saved?.spirit ?? (entry.spirit !== null && entry.spirit !== undefined ? String(entry.spirit) : '0');
  scoreForm.comment = saved?.comment ?? (entry.comment ?? '');
  syncingForm = false;
}

watch(
  () => [scoreForm.base, scoreForm.spirit, scoreForm.comment] as const,
  ([base, spirit, comment]) => {
    if (syncingForm || !activeEntry.value || !canGradeActive.value) return;
    const entry = activeEntry.value;
    const next: JudgeScoreDraft = {
      base: String(base ?? ''),
      spirit: String(spirit ?? ''),
      comment: String(comment ?? ''),
    };
    const origBase = entry.base !== null && entry.base !== undefined ? String(entry.base) : '';
    const origSpirit = entry.spirit !== null && entry.spirit !== undefined ? String(entry.spirit) : '0';
    const origComment = entry.comment ?? '';
    if (next.base === origBase && next.spirit === origSpirit && next.comment === origComment) {
      clearWorkbenchDraft('judge', judgeDraftUid(), entry.code);
    } else {
      saveWorkbenchDraft('judge', judgeDraftUid(), entry.code, next);
    }
  },
  { flush: 'sync' }
);

function syncSelection(): void {
  const pool = filteredEntries.value.length ? filteredEntries.value : entries.value;
  if (!pool.some((e) => e.code === activeCode.value)) {
    let remembered: string | null = null;
    try {
      remembered = sessionStorage.getItem(JUDGE_ACTIVE_KEY);
    } catch {
      remembered = null;
    }
    const matched = remembered ? pool.find((e) => e.code === remembered) : null;
    activeCode.value = (matched ?? pool.find(isPending) ?? pool[0])?.code ?? null;
  }
}

// 仅在切换当前评阅卷号时同步表单，避免后台静默刷新覆盖正在输入的评分或评语
watch(
  () => activeEntry.value?.code ?? null,
  (nextCode, prevCode) => {
    if (nextCode) {
      try {
        sessionStorage.setItem(JUDGE_ACTIVE_KEY, nextCode);
      } catch {
        // 忽略存储不可用
      }
    }
    if (nextCode && nextCode !== prevCode) {
      applyEntryToScoreForm(activeEntry.value);
    }
  },
  { immediate: true }
);

async function loadJudge(silent = false): Promise<void> {
  if (silent && pendingLoad) return;
  while (pendingLoad) await pendingLoad;
  pendingLoad = refreshJudge(silent).finally(() => { pendingLoad = null; });
  await pendingLoad;
}

async function refreshJudge(silent: boolean): Promise<void> {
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
  }
}

function handleFilterChange(next: ReviewFilter): void {
  statusFilter.value = next;
  if (filteredEntries.value.length && !filteredEntries.value.some((e) => e.code === activeCode.value)) {
    activeCode.value = filteredEntries.value[0].code;
  }
}

function isPending(entry: JudgeEntry): boolean {
  return !entry.decision && ['move', 'submission', 'review'].includes(entry.phase);
}

function pickNextUnscored(): boolean {
  const next =
    entries.value.find((e) => isPending(e) && e.code !== activeCode.value) ??
    entries.value.find(isPending);
  if (!next) return false;
  if (statusFilter.value === 'done') statusFilter.value = 'all';
  activeCode.value = next.code;
  return true;
}

async function saveScore(advance: boolean): Promise<void> {
  if (saving.value || !activeEntry.value || !canGradeActive.value) return;
  const code = activeEntry.value.code;
  errorText.value = '';
  statusMessage.value = '';

  const baseNum = Number(scoreForm.base);
  const canScoreSpirit = activeEntry.value.canScoreSpirit;
  const spiritNum = canScoreSpirit ? Number(scoreForm.spirit) : 0;
  if (scoreForm.base === '' || !Number.isFinite(baseNum) || baseNum < 0 || baseNum > 10) {
    errorText.value = '请填写 0–10 之间的基础分。';
    return;
  }
  if (canScoreSpirit && (scoreForm.spirit === '' || !Number.isFinite(spiritNum) || spiritNum < -2 || spiritNum > 2)) {
    errorText.value = '豪意值须在 -2 至 +2 之间。';
    return;
  }

  saving.value = true;
  try {
    const comment = scoreForm.comment;
    await pendingLoad;
    await platformApi.submitJudgeScore({
      code,
      decision: 'qualified',
      base: baseNum,
      spirit: spiritNum,
      comment,
    });
    clearWorkbenchDraft('judge', judgeDraftUid(), code);
    entries.value = entries.value.map((entry) => entry.code === code
      ? { ...entry, decision: 'qualified', base: baseNum, spirit: spiritNum, comment }
      : entry);
    if (activeCode.value !== code) {
      statusMessage.value = '评分已保存。';
    } else if (advance) {
      const moved = pickNextUnscored();
      applyEntryToScoreForm(activeEntry.value);
      statusMessage.value = moved
        ? '评分已保存，已切至下一份待评作品。'
        : '评分已保存，所有可评分的稿件已评完！';
    } else {
      applyEntryToScoreForm(activeEntry.value);
      statusMessage.value = '评分已保存。';
    }
    await loadJudge(true);
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '保存评分失败。';
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadJudge();
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && !document.hidden && !saving.value) {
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
    <!-- Onyx Chapters 顶部筛选与进度工具栏 -->
    <div class="flex flex-col gap-[var(--space-1)] sm:flex-row sm:flex-wrap sm:items-center sm:gap-[var(--space-2)] rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)]">
      <div class="flex flex-1 items-center gap-2 min-w-44">
        <span class="shrink-0 text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)] tabular-nums">
          {{ doneCount }} / {{ entries.length }} 已评
        </span>
        <div class="h-1.5 flex-1 overflow-hidden rounded-[var(--radius-full)] bg-well">
          <div class="h-full rounded-[var(--radius-full)] bg-accent transition-all" :style="{ width: `${progressPct}%` }" />
        </div>
        <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)] tabular-nums">
          {{ progressPct }}%
        </span>
      </div>

      <div class="flex flex-wrap items-center justify-between sm:justify-end gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          :disabled="!entries.some(isPending)"
          @click="
            if (!pickNextUnscored()) {
              statusMessage = '所有可评分的稿件均已评完。';
            }
          "
        >
          <ArrowRight class="size-3.5" aria-hidden="true" />
          <span>下一份待评</span>
        </AppButton>
        <AppButton variant="secondary" size="sm" :loading="loading" :disabled="saving" @click="loadJudge()">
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

    <!-- 移动端横向盲审抽卡队列（< 1024px 展示，避免长列表把详情与评分表挤出首屏） -->
    <div class="lg:hidden space-y-1.5 rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)]">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[length:var(--text-xs)] font-semibold text-ink-2">
          盲审队列（{{ filteredEntries.length }}）
        </span>
        <div class="flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-well p-0.5">
          <button
            v-for="[key, label] in [
              ['all', '全部'],
              ['pending', '待评'],
              ['done', '已评'],
            ] as const"
            :key="key"
            type="button"
            class="rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer transition-colors"
            :class="statusFilter === key ? 'bg-surface text-accent font-semibold shadow-sm' : 'text-ink-2 hover:text-ink-1'"
            @click="handleFilterChange(key)"
          >
            {{ label }}
          </button>
        </div>
      </div>

      <p v-if="!filteredEntries.length" class="m-0 py-2 text-center text-[length:var(--text-xs)] text-ink-3">
        {{ entries.length ? '当前筛选下暂无稿件' : '暂无已确认提交的玩家稿件' }}
      </p>

      <div v-else class="flex gap-1.5 overflow-x-auto pb-1">
        <button
          v-for="(item, idx) in filteredEntries"
          :key="item.code"
          type="button"
          class="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-colors cursor-pointer"
          :class="
            activeEntry?.code === item.code
              ? 'border-accent bg-accent-soft text-ink-1 shadow-sm'
              : 'border-hairline bg-well text-ink-1 hover:bg-subtle'
          "
          @click="activeCode = item.code"
        >
          <span class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)] tabular-nums">
            #{{ idx + 1 }}
          </span>
          <span class="max-w-28 truncate text-[length:var(--text-xs)] font-semibold text-ink-1">
            {{ item.generalName || '未命名武将' }}
          </span>
          <CheckCircle2 v-if="item.decision" class="size-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span v-else class="size-1.5 shrink-0 rounded-[var(--radius-full)] bg-ink-3" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="grid gap-[var(--space-2)] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)]">
      <!-- 桌面端左侧匿名投稿列表（盲审：不展示地图与坐标） -->
      <aside class="hidden lg:block h-fit rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-1">
            盲审投稿队列（{{ filteredEntries.length }}）
          </h3>
          <div class="flex items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-well p-0.5">
            <button
              v-for="[key, label] in [
                ['all', '全部'],
                ['pending', '待评'],
                ['done', '已评'],
              ] as const"
              :key="key"
              type="button"
              class="rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer transition-colors"
              :class="statusFilter === key ? 'bg-surface text-accent font-semibold shadow-sm' : 'text-ink-2 hover:text-ink-1'"
              @click="handleFilterChange(key)"
            >
              {{ label }}
            </button>
          </div>
        </div>

        <p v-if="!filteredEntries.length" class="m-0 py-4 text-center text-[length:var(--text-sm)] text-ink-3">
          {{ entries.length ? '当前筛选下暂无稿件' : '暂无已确认提交的玩家稿件' }}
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
                : 'border-hairline bg-canvas text-ink-1 hover:bg-subtle'
            "
            @click="activeCode = item.code"
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center gap-1.5">
                <span class="shrink-0 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)] tabular-nums">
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
                :label="item.decision ? '已评' : '待评'"
              />
            </div>
          </button>
        </div>

        <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
          盲审模式：仅展示已确认投稿的稿件内容与匿名卷号，隐藏地图与来源信息。
        </p>
      </aside>

      <!-- 右侧投稿详情与评分表（Porcelain Deck + Cinnabar Reel 阅卷卡片） -->
      <section class="rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)] sm:p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
          <div class="min-w-0">
            <h3 class="m-0 truncate text-[length:var(--text-md)] sm:text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-serif)]">
              {{ activeEntry ? (activeEntry.generalName || '未命名武将') : '暂无待阅稿件' }}
            </h3>
            <div
              v-if="activeEntry"
              class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]"
            >
              卷号 {{ activeEntry.code }}
            </div>
          </div>
          <AppBadge
            v-if="activeEntry"
            :variant="activeEntry.decision ? 'accent' : 'neutral'"
            :label="activeEntry.decision ? '已评' : '待评分'"
          />
        </div>

        <!-- 稿件详情 -->
        <div v-if="activeEntry" class="space-y-2">
          <div class="rounded-[var(--radius-sm)] border border-hairline border-l-2 border-l-accent bg-well p-[var(--space-2)]">
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">题目</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.prompt || '—' }}
            </p>
          </div>

          <div class="grid grid-cols-3 gap-1.5 sm:gap-2">
            <div class="rounded-[var(--radius-sm)] border border-hairline bg-well p-2 sm:p-[var(--space-2)]">
              <div class="mb-0.5 text-[11px] sm:text-[length:var(--text-xs)] font-semibold text-accent">武将名</div>
              <div class="break-words text-[length:var(--text-sm)] font-semibold text-ink-1 font-[family-name:var(--font-serif)]">
                {{ activeEntry.generalName || '—' }}
              </div>
            </div>
            <div class="rounded-[var(--radius-sm)] border border-hairline bg-well p-2 sm:p-[var(--space-2)]">
              <div class="mb-0.5 text-[11px] sm:text-[length:var(--text-xs)] font-semibold text-accent">血量</div>
              <div class="break-words text-[length:var(--text-sm)] font-semibold text-ink-1 font-[family-name:var(--font-mono)]">
                {{ activeEntry.hp || '—' }}
              </div>
            </div>
            <div class="rounded-[var(--radius-sm)] border border-hairline bg-well p-2 sm:p-[var(--space-2)]">
              <div class="mb-0.5 text-[11px] sm:text-[length:var(--text-xs)] font-semibold text-accent">称号</div>
              <div class="break-words text-[length:var(--text-sm)] text-ink-1">
                {{ activeEntry.title || '—' }}
              </div>
            </div>
          </div>

          <div class="rounded-[var(--radius-sm)] border border-hairline border-l-2 border-l-accent bg-well p-[var(--space-2)]">
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">技能描述</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] leading-relaxed text-ink-1">
              {{ activeEntry.skill || '—' }}
            </p>
          </div>

          <div
            v-if="activeEntry.faq"
            class="rounded-[var(--radius-sm)] border border-hairline border-l-2 border-l-accent bg-well p-[var(--space-2)]"
          >
            <div class="mb-1 text-[length:var(--text-xs)] font-semibold text-accent">FAQ</div>
            <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
              {{ activeEntry.faq }}
            </p>
          </div>

          <div
            v-if="activeEntry.designIdea"
            class="rounded-[var(--radius-sm)] border border-hairline border-l-2 border-l-accent bg-well p-[var(--space-2)]"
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
          <form class="space-y-[var(--space-2)] border-t border-hairline pt-[var(--space-2)]" @submit.prevent="saveScore(false)">
            <fieldset :disabled="!canGradeActive || saving" class="space-y-[var(--space-2)] border-0 p-0 m-0">
              <div class="grid gap-[var(--space-1)] sm:grid-cols-2">
                <label class="space-y-1">
                  <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">基础分（0–10）</span>
                  <input
                    v-model="scoreForm.base"
                    type="number"
                    min="0"
                    max="10"
                    step="any"
                    placeholder="例如 7.5"
                    class="h-11 sm:h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-well px-2.5 text-[length:var(--text-sm)] text-ink-1 font-[family-name:var(--font-mono)]"
                  />
                </label>
                <label v-if="activeEntry.canScoreSpirit" class="space-y-1">
                  <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">豪意值（−2 至 +2）</span>
                  <input
                    v-model="scoreForm.spirit"
                    type="number"
                    min="-2"
                    max="2"
                    step="any"
                    class="h-11 sm:h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-well px-2.5 text-[length:var(--text-sm)] text-ink-1 font-[family-name:var(--font-mono)]"
                  />
                </label>
              </div>

              <label class="block space-y-1">
                <span class="block text-[length:var(--text-xs)] font-medium text-ink-2">评语（可选）</span>
                <textarea
                  v-model="scoreForm.comment"
                  rows="3"
                  maxlength="2000"
                  placeholder="填写给分理由或改进建议（可选）"
                  class="w-full rounded-[var(--radius-sm)] border border-hairline bg-well p-2.5 text-[length:var(--text-sm)] text-ink-1"
                />
              </label>

              <div v-if="canGradeActive" class="grid grid-cols-2 gap-[var(--space-1)] sm:flex sm:flex-wrap">
                <AppButton type="submit" size="sm" class="min-h-[42px] sm:min-h-0" :loading="saving">保存评分</AppButton>
                <AppButton
                  variant="secondary"
                  size="sm"
                  class="min-h-[42px] sm:min-h-0"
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
          暂时没有已确认提交的作品，等待选手确认投稿后将直接出现在此处。
        </p>
      </section>
    </div>
  </div>
</template>
