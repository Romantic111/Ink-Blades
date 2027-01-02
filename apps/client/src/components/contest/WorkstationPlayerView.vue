<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
import { clearWorkbenchDraft, loadWorkbenchDraft, saveWorkbenchDraft } from '@/utils/workbenchDrafts';

const authStore = useAuthStore();
const playerDraftUid = () => authStore.user?.uid ?? null;
const entryKey = 'workshop-entry-' + authStore.user?.uid;
const workshopEntry = ref(localStorage.getItem(entryKey));
function refreshWorkshopEntry(){ workshopEntry.value=localStorage.getItem(entryKey) }
onMounted(()=>window.addEventListener('workshop-entry',refreshWorkshopEntry))
onUnmounted(()=>window.removeEventListener('workshop-entry',refreshWorkshopEntry))
function fillWorkshopEntry() {
  if (!workshopEntry.value || !canEditCurrent.value) return;
  const { generalName, hp, title, skill } = JSON.parse(workshopEntry.value);
  Object.assign(workForm, { generalName, hp, title, skill });
  handleDraftInput();
}
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { AlertTriangle, Clock, RefreshCw } from 'lucide-vue-next';
import mapLegacyImg from '@/assets/contest/map.png';
import matchMapImg from '@/assets/contest/match-map.png';
import { platformApi } from '@/api/client';
import type { GameStatusResponse, PlayerAssignment } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import SgsLintPanel from '@/components/diy/SgsLintPanel.vue';

const emit = defineEmits<{
  navigate: [section: 'results'];
}>();

const PHASES: Record<string, string> = {
  waiting: '等待主办开赛',
  move: '限时选格',
  submission: '开放投稿',
  review: '评委阅卷中',
  settled: '撤离、救援操作阶段',
  finished: '比赛已结束',
};

const matchLabel = (id: number) => `第 ${Math.floor((id - 1) / 30) + 1} 局 · 第 ${((id - 1) % 30) + 1} 轮`;
const funds = (value?: number | null) => `${Number((value ?? 0).toFixed(2))}w`;

const state = ref<GameStatusResponse | null>(null);
const canSubmit = computed(() => !state.value?.forfeited &&
  (state.value?.phase === 'submission' || (state.value?.phase === 'move' && Boolean(state.value.moveLocked))));
const firstMoveChoice = ref<string | null>(null);
const assignments = ref<PlayerAssignment[]>([]);
const timeOffset = ref(0);
const clockText = ref('—');
const clockLabel = ref('阶段倒计时');
const clockActive = ref(false);
const submissionRemainingText = ref('');
const busy = ref(false);
const statusMessage = ref('');
const errorText = ref('');
const loadingSubmission = ref(false);

type PlayerWorkDraft = {
  generalName: string;
  hp: string;
  title: string;
  skill: string;
  faq: string;
  designIdea: string;
};

const selectedTaskKind = ref<string>('normal');
const hasLocalDraft = ref(false);
const workForm = reactive<PlayerWorkDraft>({
  generalName: '',
  hp: '',
  title: '',
  skill: '',
  faq: '',
  designIdea: '',
});
const confirmSubmitOpen = ref(false);

const recordTab = ref<'scores' | 'ledger' | 'clues'>('scores');
const confirmAction = ref<null | { type: 'switch' | 'drop' | 'withdraw' | 'rescue'; targetId?: number }>(null);

let pendingLoad: Promise<void> | null = null;
let submissionLoadId = 0;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let loadedKey = '';

function formatCountdown(sec: number): string {
  const safe = Math.max(0, sec);
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const hms = [hours, mins, secs].map((p) => String(p).padStart(2, '0')).join(':');
  return days > 0 ? `${days}天 ${hms}` : hms;
}

function updateClock(): void {
  const s = state.value;
  if (!s) {
    clockLabel.value = '阶段倒计时';
    clockText.value = '—';
    clockActive.value = false;
    submissionRemainingText.value = '';
    return;
  }
  if (s.phase === 'move' && s.deadline) {
    const sec = Math.max(0, Math.ceil((s.deadline - Date.now() - timeOffset.value) / 1000));
    clockLabel.value = '选格倒计时';
    clockText.value = formatCountdown(sec);
    clockActive.value = sec > 0;
    submissionRemainingText.value = '';
    return;
  }
  if (s.phase === 'submission' && s.submissionDeadline) {
    const sec = Math.max(0, Math.ceil((s.submissionDeadline - Date.now() - timeOffset.value) / 1000));
    const text = formatCountdown(sec);
    clockLabel.value = '投稿倒计时';
    clockText.value = text;
    clockActive.value = sec > 0;
    submissionRemainingText.value = sec > 0 ? `剩余 ${text}` : '即将自动锁稿';
    return;
  }
  clockLabel.value = '阶段倒计时';
  clockText.value = '—';
  clockActive.value = false;
  submissionRemainingText.value = '';
}

const isLegacyMap = computed(() => (state.value?.mapVersion ?? 2) === 1);
const firstColumnCode = computed(() => (isLegacyMap.value ? 68 : 64));

// 骇爪「非洲之心」累计线索记录（兼容旧后端仅有 action.clue 的返回）
const heartClueRecords = computed(() => {
  const s = state.value;
  if (!s) return [];
  const raw = s.clues?.length
    ? s.clues
    : s.action?.clue
      ? [
          {
            round: s.phase === 'move' && s.round > 1 ? s.round - 1 : s.round,
            clue: s.action.clue,
          },
        ]
      : [];
  const sorted = [...raw].sort((a, b) => a.round - b.round);
  const seen = new Set<string>();
  return sorted.map((item, idx) => {
    const duplicate = seen.has(item.clue);
    seen.add(item.clue);
    const roundIndex = item.roundIndex ?? (item.round > 0 ? ((item.round - 1) % 30) + 1 : 0);
    return {
      round: item.round,
      roundIndex,
      clue: item.clue,
      duplicate,
      isLatest: idx === sorted.length - 1,
      isCurrentRound: item.round === s.round && ['settled', 'finished'].includes(s.phase),
    };
  });
});

const uniqueHeartClues = computed(() =>
  heartClueRecords.value.filter((item) => !item.duplicate).map((item) => item.clue)
);

const showClueTab = computed(
  () => heartClueRecords.value.length > 0 || state.value?.operator === '骇爪'
);
const reconCells = computed(() => {
  const groups = new Map<string,string[]>();
  for (const item of state.value?.recon ?? []) {
    const people = groups.get(item.cell) ?? [];
    people.push([item.name, '#' + item.id].filter(Boolean).join(' '));
    groups.set(item.cell, people);
  }
  return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([cell,people])=>({
    cell, people, gridColumn:cell.charCodeAt(0)-firstColumnCode.value, gridRow:Number(cell.slice(1))
  }));
});

const lookoutMarkers = computed(() =>
  ['F1', 'E6', 'G7']
    .map((cell) => ({
      cell,
      gridColumn: cell.charCodeAt(0) - firstColumnCode.value,
      gridRow: Number(cell.slice(1)),
    }))
    .filter((m) => m.gridColumn >= 1)
);

const searchedMarkers = computed(() =>
  (state.value?.searched ?? [])
    .map((item) => ({
      ...item,
      gridColumn: item.cell.charCodeAt(0) - firstColumnCode.value,
      gridRow: Number(item.cell.slice(1)),
    }))
    .filter((m) => m.gridColumn >= 1)
);

const boardCellNodes = computed(() => {
  const s = state.value;
  if (!s) return [];
  const locations = new Set([...(s.allowed ?? []), s.cell].filter((x): x is string => Boolean(x)));
  const allowedSet = new Set(s.allowed ?? []);
  return [...locations].sort().map((cell) => ({
    cell,
    enabled: s.phase === 'move' && allowedSet.has(cell),
    isCurrent: cell === s.cell,
    isPlanned: cell === s.planned,
    gridColumn: cell.charCodeAt(0) - firstColumnCode.value,
    gridRow: Number(cell.slice(1)),
  }));
});

const questions = computed(() => state.value?.questions ?? []);
const currentQuestion = computed(
  () => questions.value.find((q) => q.kind === selectedTaskKind.value) ?? questions.value[0] ?? null
);
const currentAssignment = computed(() => {
  const s = state.value;
  const q = currentQuestion.value;
  if (!s || !q) return null;
  return assignments.value.find((a) => a.round === s.round && a.kind === q.kind) ?? null;
});
const isConfirmed = computed(() => Boolean(currentAssignment.value?.confirmed));
const extraEdits = computed(() => currentAssignment.value?.extraEdits ?? 0);
const hasLegacyUnconfirmed = computed(
  () => Boolean(currentAssignment.value?.skill && !currentAssignment.value?.confirmed)
);
const canEditCurrent = computed(() => !loadingSubmission.value && (isConfirmed.value
  ? extraEdits.value > 0 && (canSubmit.value || state.value?.phase === 'review')
  : canSubmit.value));
const showExtraFields = computed(() => Boolean(state.value?.extraFields));
const previousQuestion = computed(() => {
  const kind = currentQuestion.value?.kind;
  return kind ? state.value?.previousTasks?.[kind] ?? (kind === 'normal' ? state.value?.previousTask : null) : null;
});

const switchStatusText = computed(() => {
  const s = state.value;
  if (!s?.pulled) return '';
  if (s.exitOpen) return 'F6 拉闸撤离点已开放！位于 F6 且可行动即可点击撤离。';
  if (s.opens) {
    return s.opens > 30
      ? '本局剩余轮次不足以开放 F6 撤离点。'
      : `双闸已拉下 · F6 撤离点将于第 ${s.opens} 轮结算后开放。`;
  }
  return `拉闸进度：已拉下 ${s.pulled.length} / 2 闸${s.pulled.length ? `（${s.pulled.join('、')}）` : ''}`;
});

async function syncSubmissionForm(force = false): Promise<void> {
  const s = state.value;
  const q = currentQuestion.value;
  if (!s || !q) return;
  const key = `${s.round}:${q.kind}:${q.prompt}:${s.phase}`;
  if (!force && loadedKey === key) return;
  loadedKey = key;
  confirmSubmitOpen.value = false;
  const loadId = ++submissionLoadId;
  loadingSubmission.value = true;

  try {
    const res = await platformApi.getReviewPlayer();
    if (loadId !== submissionLoadId) return;
    assignments.value = res.assignments;
  } catch {
    // 忽略加载异常
  } finally {
    if (loadId === submissionLoadId) loadingSubmission.value = false;
  }
  if (loadId !== submissionLoadId || state.value?.round !== s.round || currentQuestion.value?.kind !== q.kind || currentQuestion.value?.prompt !== q.prompt) return;
  const existing = assignments.value.find((a) => a.round === s.round && a.kind === q.kind);
  const editable = canEditCurrent.value;
  const draftKey = `${s.round}:${q.kind}:${q.prompt}`;
  const draft = editable ? loadWorkbenchDraft<PlayerWorkDraft>('player', playerDraftUid(), draftKey) : undefined;
  hasLocalDraft.value = Boolean(draft);
  workForm.generalName = draft?.generalName ?? existing?.generalName ?? '';
  workForm.hp = draft?.hp ?? existing?.hp ?? '';
  workForm.title = draft?.title ?? existing?.title ?? '';
  workForm.skill = draft?.skill ?? existing?.skill ?? '';
  workForm.faq = draft?.faq ?? existing?.faq ?? '';
  workForm.designIdea = draft?.designIdea ?? existing?.designIdea ?? '';
}

function handleDraftInput(): void {
  const s = state.value;
  const q = currentQuestion.value;
  if (!s || !q || !canEditCurrent.value) return;
  const draftKey = `${s.round}:${q.kind}:${q.prompt}`;
  const existing = assignments.value.find((a) => a.round === s.round && a.kind === q.kind);
  const next: PlayerWorkDraft = {
    generalName: workForm.generalName,
    hp: workForm.hp,
    title: workForm.title,
    skill: workForm.skill,
    faq: workForm.faq,
    designIdea: workForm.designIdea,
  };
  const sameAsServer =
    next.generalName === (existing?.generalName ?? '') &&
    next.hp === (existing?.hp ?? '') &&
    next.title === (existing?.title ?? '') &&
    next.skill === (existing?.skill ?? '') &&
    next.faq === (existing?.faq ?? '') &&
    next.designIdea === (existing?.designIdea ?? '');
  if (sameAsServer) {
    clearWorkbenchDraft('player', playerDraftUid(), draftKey);
    hasLocalDraft.value = false;
  } else {
    saveWorkbenchDraft('player', playerDraftUid(), draftKey, next);
    hasLocalDraft.value = true;
  }
}

async function loadGame(reloadForm = false): Promise<void> {
  if (!reloadForm && pendingLoad) return;
  while (pendingLoad) await pendingLoad;
  pendingLoad = refreshGame(reloadForm).finally(() => { pendingLoad = null; });
  await pendingLoad;
}

async function refreshGame(reloadForm: boolean): Promise<void> {
  try {
    const prev = state.value;
    const next = await platformApi.getReviewGameStatus();
    timeOffset.value = next.now - Date.now();
    state.value = next;
    if (prev?.round !== next.round || next.phase !== 'move' || next.moveLocked) firstMoveChoice.value = null;
    updateClock();
    if (next.questions.length && !next.questions.some((q) => q.kind === selectedTaskKind.value)) {
      selectedTaskKind.value = next.questions[0].kind;
    }
    const shouldReload =
      reloadForm ||
      prev?.round !== next.round ||
      prev?.phase !== next.phase ||
      next.questions.some(question => !prev?.questions.some(previous => previous.kind === question.kind && previous.prompt === question.prompt));
    if (shouldReload) {
      await syncSubmissionForm(true);
    } else if (isConfirmed.value && !extraEdits.value && (canSubmit.value || next.phase === 'review')) {
      const res = await platformApi.getReviewPlayer();
      assignments.value = res.assignments;
    }
  } catch (err) {
    if (reloadForm) {
      errorText.value = err instanceof Error ? err.message : '加载选手战局状态失败。';
    }
  }
}

async function handleSelectMove(cell: string, confirmed = false): Promise<void> {
  const s = state.value;
  if (!s) return;
  if (s.firstMove && !confirmed) {
    firstMoveChoice.value = cell;
    return;
  }
  firstMoveChoice.value = null;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.reviewPost('gameMove', { cell, round: s.round });
    await loadGame(true);
    statusMessage.value = s.firstMove ? `已确认前往 ${cell}，可查看题目并投稿。` : `已预选 ${cell}，倒计时结束前可随时改选。`;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '选格失败。';
    await loadGame();
  }
}

function handleSubmitDesign(): void {
  const s = state.value;
  const q = currentQuestion.value;
  if (!s || !q || !canEditCurrent.value) return;
  errorText.value = '';
  statusMessage.value = '';
  if (!workForm.generalName.trim() || !workForm.hp.trim() || !workForm.skill.trim()) {
    errorText.value = '请完整填写武将名、血量与技能描述。';
    return;
  }
  confirmSubmitOpen.value = true;
}

async function executeSubmitDesign(): Promise<void> {
  const s = state.value;
  const q = currentQuestion.value;
  if (busy.value || !s || !q || !canEditCurrent.value) return;
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.submitPlayerDesign({
      round: s.round,
      kind: q.kind,
      prompt: q.prompt,
      generalName: workForm.generalName.trim(),
      hp: workForm.hp.trim(),
      title: workForm.title.trim(),
      skill: workForm.skill.trim(),
      ...(showExtraFields.value
        ? {
            faq: workForm.faq.trim(),
            designIdea: workForm.designIdea.trim(),
          }
        : {}),
    });
    confirmSubmitOpen.value = false;
    clearWorkbenchDraft('player', playerDraftUid(), `${s.round}:${q.kind}:${q.prompt}`);
    hasLocalDraft.value = false;
    await loadGame(true);
    statusMessage.value = '作品已确认提交并上传至评委后台。';
  } catch (err) {
    confirmSubmitOpen.value = false;
    errorText.value = err instanceof Error ? err.message : '提交作品失败。';
  } finally {
    busy.value = false;
  }
}

async function executeConfirmedAction(): Promise<void> {
  const s = state.value;
  const action = confirmAction.value;
  if (!s || !action) return;
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    if (action.type === 'switch') {
      await platformApi.reviewPost('gameSwitch', { round: s.round });
      selectedTaskKind.value = 'switch';
      statusMessage.value = '已成功拉闸，请查看独立拉闸题并提交设计。';
    } else if (action.type === 'drop') {
      await platformApi.reviewPost('gameDrop', { round: s.round });
      statusMessage.value = '已申请丢包撤离，等待主办关闭本轮操作窗口统一结算。';
    } else if (action.type === 'withdraw') {
      await platformApi.reviewPost('gameWithdraw', { round: s.round });
      statusMessage.value = '撤离成功，个人资金已锁定！';
    } else if (action.type === 'rescue' && action.targetId !== undefined) {
      await platformApi.reviewPost('gameRescue', { round: s.round, target: action.targetId });
      statusMessage.value = `救援成功，队友 #${action.targetId} 将于下轮恢复行动。`;
    }
    confirmAction.value = null;
    await loadGame(true);
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '操作执行失败。';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void loadGame(true);
  clockTimer = setInterval(updateClock, 250);
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && !document.hidden && !busy.value) {
      void loadGame(false);
    }
  }, 2500);
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <div v-if="state" class="space-y-[var(--space-2)]" data-testid="workstation-player-view">
    <section v-if="state.rescueTargets.length || state.downedAllies?.length" role="alert"
      class="space-y-2 rounded-lg border-2 border-accent bg-accent-soft p-3 text-ink-1">
      <strong class="text-lg text-accent">{{ state.rescueTargets.length ? '队友濒死 · 立即救援' : '队友濒死 · 需要支援' }}</strong>
      <div v-for="mate in state.downedAllies" :key="mate.id">
        队友 #{{ mate.id }} · {{ mate.cell }} · {{ mate.cell === state.cell ? '与你同格' : '请前往该格' }}
        <span v-if="mate.since === state.round">（下轮起可救）</span>
      </div>
      <p class="text-sm">同格且无敌方参战，提交合格后可在操作阶段救援 1 人。获救者下轮恢复行动。</p>
      <div v-for="target in state.rescueTargets" :key="target.id">
        <div v-if="confirmAction?.type === 'rescue' && confirmAction.targetId === target.id" class="flex flex-wrap gap-2">
          <AppButton :loading="busy" @click="executeConfirmedAction">确认救援 #{{ target.id }}</AppButton>
          <AppButton variant="secondary" @click="confirmAction = null">取消</AppButton>
        </div>
        <AppButton v-else class="w-full min-h-12" @click="confirmAction = { type: 'rescue', targetId: target.id }">立即救援队友 #{{ target.id }}</AppButton>
      </div>
    </section>
    <div v-if="state.defeats?.length" role="status" class="rounded-lg bg-accent-soft p-3 font-semibold text-accent">
      <div v-for="hit in state.defeats" :key="hit.round + '-' + hit.id">
        {{ matchLabel(hit.round) }} · 你击倒了敌方 #{{ hit.id }}{{ hit.eliminated ? '（已淘汰）' : '' }}
      </div>
    </div>
    <div v-if="state.cell && state.cellPlayers && !state.withdrawn && !state.eliminated" class="flex flex-wrap gap-2 rounded-lg border border-line bg-surface p-2">
      <strong>{{ state.cell }} · 同格选手</strong>
      <span v-if="!state.cellPlayers.length">仅你一人</span>
      <span v-for="person in state.cellPlayers" :key="person.id" :class="person.ally ? 'text-ink-1' : 'text-accent'">
        {{ person.ally ? '队友' : '敌方' }} #{{ person.id }}{{ person.since ? '（濒死）' : '' }}
      </span>
    </div>
    <!-- KPI 状态栏 -->
    <div class="grid grid-cols-2 gap-[var(--space-2)] lg:grid-cols-4">
      <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-1">
        <div class="text-[length:var(--text-xs)] text-ink-3">当前轮次</div>
        <div class="text-[length:var(--text-md)] font-bold text-ink-1">
          {{ state.mergedGroup ? state.mergedGroup+' 局 · ' : '' }}{{ state.round ? matchLabel(state.round) : '未开赛' }}
        </div>
        <AppBadge
          :variant="state.withdrawn || state.phase === 'submission' ? 'accent' : 'neutral'"
          :label="
            state.withdrawn
              ? '已撤离'
              : state.eliminated
                ? '已淘汰'
                : state.downed
                  ? '濒死待救'
                  : PHASES[state.phase] || state.phase
          "
        />
      </div>

      <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-1">
        <div class="text-[length:var(--text-xs)] text-ink-3">个人资金</div>
        <div class="text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
          {{ funds(state.cash) }}
        </div>
        <div class="text-[length:var(--text-xs)] text-ink-3">局内现金储备</div>
      </div>

      <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-1">
        <div class="text-[length:var(--text-xs)] text-ink-3">
          {{ state.teamName ? `队伍资金 · ${state.teamName}` : '队伍总资金' }}
        </div>
        <div class="text-[length:var(--text-lg)] font-bold text-accent font-[family-name:var(--font-mono)]">
          {{ funds(state.teamCash) }}
        </div>
        <div class="text-[length:var(--text-xs)] text-ink-3">含队友累计</div>
      </div>

      <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-1">
        <div class="flex items-center justify-between">
          <span class="inline-flex items-center gap-1.5 text-[length:var(--text-xs)] text-ink-3">
            <span v-if="clockActive" class="ib-pulse-dot" aria-hidden="true" />
            <span>{{ clockLabel }}</span>
          </span>
          <AppButton variant="ghost" size="sm" aria-label="刷新战局状态" @click="loadGame(true)">
            <RefreshCw class="size-3.5" />
          </AppButton>
        </div>
        <div class="text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)] tabular-nums">
          {{ clockText }}
        </div>
        <div class="text-[length:var(--text-xs)] text-ink-3 truncate">
          {{
            state.withdrawn
              ? `带出金额 ${funds(state.carried)}`
              : state.eliminated
                ? '本局已淘汰'
                : state.round && !state.enrolled
                  ? '未进入本次开赛名单'
                  : state.drawError ?? (PHASES[state.phase] || '')
          }}
        </div>
      </div>
    </div>

    <Transition name="ib-fade-slide">
      <div
        v-if="state.forfeited"
        class="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-accent/55 border-l-2 border-l-accent bg-accent-soft p-3 text-[length:var(--text-sm)] text-ink-1"
      >
        <AlertTriangle class="mt-0.5 size-4 shrink-0 text-accent" />
        <div class="space-y-0.5">
          <div class="font-semibold text-accent">本局已按弃权处理</div>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-1">
            你因截止时未选格或未交齐必交稿件，已按弃权退出比赛及队伍。
          </p>
        </div>
      </div>
    </Transition>

    <Transition name="ib-fade-slide">
      <div
        v-if="!state.forfeited && state.phase === 'submission' && state.submissionDeadline"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-hairline border-l-2 border-l-accent bg-well px-3 py-2.5 text-[length:var(--text-xs)] text-ink-1"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span v-if="clockActive" class="ib-pulse-dot" aria-hidden="true" />
          <Clock class="size-3.5 shrink-0 text-accent" />
          <span class="font-semibold">自动锁稿截止</span>
          <span class="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
            {{ new Date(state.submissionDeadline).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) }}（北京时间）
          </span>
          <AppBadge v-if="state.submissionForfeit" variant="accent" label="逾期未交齐按弃权" />
        </div>
        <span
          v-if="submissionRemainingText"
          class="rounded-[var(--radius-full)] border border-accent/40 bg-accent-soft px-2 py-0.5 font-semibold text-accent font-[family-name:var(--font-mono)] tabular-nums"
        >
          {{ submissionRemainingText }}
        </span>
      </div>
    </Transition>

    <!-- 消息提示 -->
    <div v-if="errorText" class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent">
      {{ errorText }}
    </div>
    <div v-if="statusMessage" class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1">
      {{ statusMessage }}
    </div>

    <!-- 战局状态条（淘汰 / 濒死 / 对决 / 侦察 / 救援 / 拉闸 / 报酬 / 骇爪线索） -->
    <div class="space-y-1.5">
      <div v-if="state.eliminated" class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-sm)] text-accent">
        你已在本局被淘汰，本局剩余轮次无法行动。
      </div>
      <div v-else-if="state.downed" class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-sm)] text-ink-1">
        你当前处于濒死状态（无法移动、投稿或撤离），等待队友同格提交合格设计进行救援。
      </div>

      <div v-if="state.combat" class="rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-[length:var(--text-sm)] text-ink-1">
        {{
          state.combat.team
            ? `本轮同格对决结果：胜方队伍 ${state.combat.team}（胜方代表 #${state.combat.representative}）`
            : '本轮同格对决结果：多队存活，本格本轮无胜方。'
        }}
      </div>

      <div v-if="state.recon" class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-sm)] text-ink-1">
        <strong>瞭望台 · {{state.reconRound ? '第 '+((state.reconRound-1)%30+1)+' 轮结束时' : '最近一次侦察'}}</strong>
        <span> · {{reconCells.length}} 格 / {{state.recon.length}} 人</span>
        <div v-if="reconCells.length" class="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="group in reconCells" :key="group.cell" class="rounded-lg bg-surface px-3 py-2">
            <strong class="text-accent">{{group.cell}} · {{group.people.length}} 人</strong>
            <div v-for="person in group.people" :key="person" class="break-words">{{person}}</div>
          </div>
        </div>
        <div v-else>覆盖区内无在场选手。</div>
      </div>

      <div v-if="switchStatusText" class="rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-[length:var(--text-sm)] text-ink-1">
        {{ switchStatusText }}
      </div>
      <div v-if="state.action?.cash && state.action.cash > 0" class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-sm)] text-accent">
        本轮行动报酬：+{{ funds(state.action.cash) }}
      </div>
      <div
        v-if="heartClueRecords.length"
        class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2.5 text-[length:var(--text-sm)] text-ink-1 space-y-2"
        data-testid="hackclaw-clues-card"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong class="text-ink-1">骇爪线索 · 非洲之心累计记录</strong>
          <span class="text-[length:var(--text-xs)] text-ink-2">
            已获 {{ heartClueRecords.length }} 次 · 已解锁 {{ uniqueHeartClues.length }} / 4 条
          </span>
        </div>

        <ol
          v-if="uniqueHeartClues.length"
          class="m-0 list-decimal space-y-0.5 rounded-[var(--radius-sm)] border border-line bg-surface pl-7 pr-3 py-2 text-[length:var(--text-xs)] text-ink-1"
          data-testid="hackclaw-clues-summary"
        >
          <li v-for="(clue, idx) in uniqueHeartClues" :key="idx">{{ clue }}</li>
        </ol>

        <ul class="m-0 list-none space-y-1 p-0 text-[length:var(--text-xs)]" data-testid="hackclaw-clues-history">
          <li
            v-for="item in heartClueRecords"
            :key="item.round"
            class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-surface px-2.5 py-1.5"
          >
            <div class="min-w-0 flex-1 break-words">
              <span class="mr-2 font-[family-name:var(--font-mono)] font-semibold text-ink-2">
                第 {{ item.roundIndex }} 轮
              </span>
              <span class="text-ink-1">{{ item.clue }}</span>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <AppBadge v-if="item.isCurrentRound" variant="accent" label="本轮新获" />
              <AppBadge v-if="item.duplicate" variant="neutral" label="重复" />
            </div>
          </li>
        </ul>
      </div>
    </div>

    <!-- 危险操作二次确认框 -->
    <Transition name="ib-fade-slide">
      <div
        v-if="confirmAction && confirmAction.type !== 'rescue'"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)]"
      >
      <div class="text-[length:var(--text-sm)] text-ink-1">
        <template v-if="confirmAction.type === 'switch'">
          确认拉闸？拉闸后系统将下发独立拉闸题，本轮须额外完成提交。
        </template>
        <template v-else-if="confirmAction.type === 'drop'">
          确认申请丢包撤离？每局限 1 人，获选者带出当前结算余额 50% 并结束后续轮次。
        </template>
        <template v-else-if="confirmAction.type === 'withdraw'">
          确认从 F6 撤离？撤离后当前个人资金将锁定并退出后续轮次，无法撤销。
        </template>

      </div>
      <div class="flex gap-1.5">
        <AppButton size="sm" :loading="busy" @click="executeConfirmedAction">确认执行</AppButton>
        <AppButton variant="ghost" size="sm" @click="confirmAction = null">取消</AppButton>
      </div>
      </div>
    </Transition>

    <!-- 地图与投稿两栏 -->
    <div class="grid gap-[var(--space-2)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <!-- 战局地图 -->
      <div class="h-fit rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-2">
        <div class="relative overflow-hidden rounded-[var(--radius-sm)]">
          <img
            :src="isLegacyMap ? mapLegacyImg : matchMapImg"
            :alt="isLegacyMap ? '航天基地旧版赛图' : '航天基地 A1 至 K9 比赛地图'"
            class="block h-auto w-full select-none"
          />
          <div
            class="absolute inset-0 grid grid-rows-9 gap-0.5"
            :class="isLegacyMap ? 'grid-cols-9' : 'grid-cols-11'"
          >
            <span
              v-for="m in lookoutMarkers"
              :key="`lk:${m.cell}`"
              :style="{ gridColumn: m.gridColumn, gridRow: m.gridRow }"
              class="pointer-events-none self-start justify-self-end rounded-[var(--radius-sm)] bg-accent px-1 text-[10px] font-bold text-accent-ink z-20"
            >
              瞭望
            </span>
            <span
              v-for="m in searchedMarkers"
              :key="`sr:${m.cell}:${m.round}`"
              :style="{ gridColumn: m.gridColumn, gridRow: m.gridRow }"
              :title="`${m.cell} · 第 ${m.round} 轮已搜`"
              class="pointer-events-none self-end justify-self-start rounded-[var(--radius-sm)] border border-accent bg-surface/90 px-1 text-[10px] font-bold text-accent z-20"
            >
              已搜
            </span>

            <component
              :is="node.enabled ? 'button' : 'span'"
              v-for="node in boardCellNodes"
              :key="node.cell"
              :type="node.enabled ? 'button' : undefined"
              :style="{ gridColumn: node.gridColumn, gridRow: node.gridRow }"
              :aria-pressed="node.enabled ? node.isPlanned : undefined"
              class="flex items-center justify-center rounded-[var(--radius-sm)] border text-[11px] font-bold font-[family-name:var(--font-mono)] transition-colors"
              :class="[
                node.enabled ? 'cursor-pointer' : 'cursor-default',
                node.isPlanned
                  ? 'z-10 border-accent bg-accent text-accent-ink'
                  : node.isCurrent
                    ? 'z-10 border-accent bg-accent-soft text-accent ring-2 ring-accent'
                    : node.enabled
                      ? 'border-ink-1/70 bg-surface/80 text-ink-1 hover:bg-accent-soft'
                      : 'border-line bg-surface/75 text-ink-2',
              ]"
              @click="node.enabled ? handleSelectMove(node.cell) : undefined"
            >
              {{ node.cell }}
            </component>
            <span v-for="group in reconCells" :key="'intel:'+group.cell"
              :style="{gridColumn:group.gridColumn,gridRow:group.gridRow}"
              class="pointer-events-none z-20 self-end justify-self-start max-w-full truncate rounded bg-surface px-1 text-[10px] font-bold text-accent">
              <span class="hidden md:inline">{{ group.people[0]?.split(' #')[0] }}</span>
              <span class="md:hidden">{{group.people.length}}人</span>
              <span v-if="group.people.length>1" class="hidden md:inline"> +{{group.people.length-1}}</span>
            </span>
          </div>
        </div>

        <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
          {{
            state.cell
              ? `当前位置：${state.cell}${state.moveLocked ? ' · 首次落点已确认' : state.planned ? ` · 已预选前往 ${state.planned}` : ''}`
              : '开赛后将在此显示你的出生点。'
          }}
        </p>
        <p v-if="reconCells.length" class="text-xs text-ink-2">地图下角标记为上次侦察结果，完整名单见上方瞭望台。</p>
        <div v-if="firstMoveChoice && state.phase === 'move' && !state.moveLocked" class="flex flex-wrap items-center gap-2 text-[length:var(--text-sm)]">
          <span>确认前往 {{ firstMoveChoice }}？首次落点确认后不能更改。</span>
          <AppButton size="sm" @click="handleSelectMove(firstMoveChoice, true)">确认落点</AppButton>
          <AppButton size="sm" variant="secondary" @click="firstMoveChoice = null">取消</AppButton>
        </div>
      </div>

      <!-- 投稿区 -->
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">本轮题目与投稿</h3>
          <div class="flex flex-wrap gap-1.5">
            <AppButton v-if="state.canPull" size="sm" @click="confirmAction = { type: 'switch' }">
              拉闸并查看题目
            </AppButton>
            <AppButton
              v-if="state.phase === 'settled' && (state.canDrop || state.dropRequested)"
              size="sm"
              :disabled="Boolean(state.dropRequested)"
              @click="confirmAction = { type: 'drop' }"
            >
              {{ state.dropRequested ? '已申请丢包 · 等待结算' : '申请丢包撤离' }}
            </AppButton>
            <AppButton
              v-if="state.canExit"
              variant="danger"
              size="sm"
              @click="confirmAction = { type: 'withdraw' }"
            >
              从 F6 撤离
            </AppButton>
          </div>
        </div>

        <label v-if="questions.length >= 2" class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">切换投稿题目</span>
          <select
            v-model="selectedTaskKind"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
            @change="syncSubmissionForm(true)"
          >
            <option v-for="q in questions" :key="q.kind" :value="q.kind">
              {{ q.kind === 'switch' ? '独立拉闸题' : '格位题' }}
            </option>
          </select>
        </label>

        <!-- 题目展示卡片 -->
        <div class="rounded-[var(--radius-sm)] border border-l-4 border-line border-l-accent bg-canvas p-[var(--space-2)] space-y-1.5">
          <div v-if="currentQuestion" class="flex flex-wrap items-center gap-2">
            <AppBadge :label="currentQuestion.kind === 'switch' ? '独立拉闸题' : currentQuestion.firstTask ? '首步题' : '格位题'" variant="neutral" />
            <AppBadge v-if="currentQuestion.rarity" :label="`${currentQuestion.rarity}题`" variant="accent" />
            <span v-if="currentQuestion.cash" class="text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]">
              <template v-if="currentQuestion.materialFloor">基础总分 ≥ {{ currentQuestion.materialFloor }} 分 · </template>
              {{ currentQuestion.firstTask ? '首步资金' : '物资' }} {{ funds(currentQuestion.cash) }}
            </span>
          </div>
          <p class="m-0 whitespace-pre-wrap text-[length:var(--text-sm)] text-ink-1">
            {{
              currentQuestion
                ? currentQuestion.prompt
                : state.phase === 'move'
                  ? (state.firstMove ? '确认首次落点后可立即查看题目并投稿。' : '选格结算后将在此显示本轮是否需要投稿。')
                  : state.enrolled
                    ? '这轮不用投稿'
                    : '开赛后按落点揭题。'
            }}
          </p>
        </div>

        <details v-if="previousQuestion" class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)]">
          <summary class="cursor-pointer text-[length:var(--text-sm)]">题目已更换，请按上方新题重新投稿。查看原题及留存稿件</summary>
          <p class="whitespace-pre-wrap">{{ previousQuestion.prompt }}</p>
          <div v-if="previousQuestion.skill" class="space-y-1 whitespace-pre-wrap text-[length:var(--text-sm)]">
            <p v-if="previousQuestion.generalName">武将名：{{ previousQuestion.generalName }}</p>
            <p v-if="previousQuestion.hp">血量：{{ previousQuestion.hp }}</p>
            <p v-if="previousQuestion.title">称号：{{ previousQuestion.title }}</p>
            <p>{{ previousQuestion.skill }}</p>
            <p v-if="previousQuestion.faq">FAQ：{{ previousQuestion.faq }}</p>
            <p v-if="previousQuestion.designIdea">设计思路：{{ previousQuestion.designIdea }}</p>
            <p v-if="previousQuestion.explanation">{{ previousQuestion.explanation }}</p>
            <p v-if="previousQuestion.example">{{ previousQuestion.example }}</p>
          </div>
        </details>
        <details v-if="state.safes.length" class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
          <summary class="cursor-pointer text-[length:var(--text-sm)] font-medium text-ink-1">
            查看本局 {{ state.safes.length }} 道未发放的大保险预留题
          </summary>
          <ul class="mt-2 mb-0 space-y-1 pl-4 text-[length:var(--text-xs)] text-ink-2">
            <li v-for="item in state.safes" :key="item.cell">
              <strong class="text-accent font-[family-name:var(--font-mono)]">{{ item.cell }} [{{ item.rarity }}]</strong>
              {{ item.prompt }}
            </li>
          </ul>
        </details>

        <form v-if="currentQuestion" class="space-y-[var(--space-2)]" @submit.prevent="handleSubmitDesign">
          <button v-if="workshopEntry && canEditCurrent" type="button" class="text-accent" @click="fillWorkshopEntry">填入工坊稿件（替换当前武将、称号、体力和技能）</button>
          <div
            v-if="hasLegacyUnconfirmed"
            class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] text-ink-1 space-y-1"
            data-testid="player-legacy-unconfirmed-banner"
          >
            <p class="m-0 font-semibold text-accent">
              你此前已提交过一版稿件，现保留一次修改与确认机会（暂未上传至评委后台）。
            </p>
            <p class="m-0 text-ink-2">
              请补全并核对以下信息后确认提交；{{ extraEdits > 0 ? `确认提交后还将保有 ${extraEdits} 次额外修改机会。` : '提交后将无法修改并直接上传至评委后台打分。' }}
            </p>
            <details
              v-if="currentAssignment?.explanation || currentAssignment?.example"
              class="pt-1 text-ink-2"
            >
              <summary class="cursor-pointer font-medium text-accent">查看原提交的设计说明与设计思路</summary>
              <div class="mt-1 space-y-1 whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-surface p-2 text-ink-1">
                <p v-if="currentAssignment?.explanation" class="m-0"><strong>原设计说明：</strong>{{ currentAssignment.explanation }}</p>
                <p v-if="currentAssignment?.example" class="m-0"><strong>原设计思路：</strong>{{ currentAssignment.example }}</p>
              </div>
            </details>
          </div>

          <div
            v-else-if="isConfirmed && extraEdits > 0"
            class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] font-medium text-accent"
            data-testid="player-extra-edits-banner"
          >
            稿件已确认提交并上传至评委后台；主办已额外开放 {{ extraEdits }} 次修改机会，修改确认后将覆盖更新并重新进入评委待评。
          </div>

          <div
            v-else-if="isConfirmed"
            class="rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] font-medium text-accent"
            data-testid="player-confirmed-banner"
          >
            稿件已确认提交，已直接上传至评委后台打分，提交后无法修改。
          </div>

          <div class="grid gap-[var(--space-2)] sm:grid-cols-2">
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] font-medium text-ink-1">武将名：</span>
              <input
                v-model="workForm.generalName"
                type="text"
                :disabled="!canEditCurrent"
                maxlength="60"
                placeholder="填写武将名..."
                data-testid="player-work-general-name"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
                @input="handleDraftInput"
              />
            </label>

            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] font-medium text-ink-1">血量：</span>
              <input
                v-model="workForm.hp"
                type="text"
                :disabled="!canEditCurrent"
                maxlength="30"
                placeholder="例如：4 或 3/4"
                data-testid="player-work-hp"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
                @input="handleDraftInput"
              />
            </label>
          </div>

          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] font-medium text-ink-1">称号（选填）：</span>
            <input
              v-model="workForm.title"
              type="text"
              :disabled="!canEditCurrent"
              maxlength="60"
              placeholder="选填，可留空"
              data-testid="player-work-title"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
              @input="handleDraftInput"
            />
          </label>

          <label class="block space-y-1">
            <span class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
              <span class="font-medium text-ink-1">技能描述：</span>
              <span>{{ workForm.skill.length }} 字</span>
            </span>
            <textarea
              v-model="workForm.skill"
              :disabled="!canEditCurrent"
              rows="6"
              maxlength="20000"
              placeholder="填写武将技能描述..."
              data-testid="player-work-skill"
              class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
              @input="handleDraftInput"
            />
          </label>

          <SgsLintPanel
            v-if="canEditCurrent"
            :title="workForm.generalName"
            :text="workForm.skill"
            compact
            @apply-fix="workForm.skill = $event; handleDraftInput()"
          />

          <template v-if="showExtraFields">
            <label class="block space-y-1">
              <span class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
                <span class="font-medium text-ink-1">FAQ（选填）：</span>
                <span>{{ workForm.faq.length }} 字</span>
              </span>
              <textarea
                v-model="workForm.faq"
                :disabled="!canEditCurrent"
                rows="3"
                maxlength="20000"
                placeholder="选填，补充常见结算问答或规则澄清..."
                data-testid="player-work-faq"
                class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
                @input="handleDraftInput"
              />
            </label>

            <label class="block space-y-1">
              <span class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
                <span class="font-medium text-ink-1">设计思路（选填）：</span>
                <span>{{ workForm.designIdea.length }} 字</span>
              </span>
              <textarea
                v-model="workForm.designIdea"
                :disabled="!canEditCurrent"
                rows="3"
                maxlength="20000"
                placeholder="选填，阐述契合题意的构思与强度预期..."
                data-testid="player-work-design-idea"
                class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1 disabled:opacity-70"
                @input="handleDraftInput"
              />
            </label>
          </template>

          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              type="submit"
              size="sm"
              :disabled="!canEditCurrent"
              :loading="busy"
              data-testid="player-submit-work-btn"
            >
              {{
                isConfirmed
                  ? extraEdits > 0
                    ? `修改并重新确认提交（剩 ${extraEdits} 次）`
                    : '已提交（无法修改）'
                  : hasLegacyUnconfirmed
                    ? '修改并确认提交'
                    : '提交作品'
              }}
            </AppButton>
            <span class="text-[length:var(--text-xs)] text-ink-3">
              {{
                isConfirmed
                  ? extraEdits > 0
                    ? `还剩 ${extraEdits} 次额外修改机会，重新确认后将覆盖原稿并清理旧评分。`
                    : '已提交，不可修改，可直接等待评委打分。'
                  : canSubmit
                    ? hasLocalDraft
                      ? '草稿已自动保存在本机，切换界面或刷新不会丢失；确认提交后无法修改。'
                      : '未提交前可随时编辑草稿（切换界面自动保留）；确认提交后无法修改并直接进入评委后台。'
                    : '当前轮已锁稿，仅供查看。'
              }}
            </span>
          </div>
        </form>
      </section>
    </div>

    <!-- 个人记录 -->
    <section
      v-if="state.enrolled"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">个人记录</h3>
        <AppButton
          v-if="state.published || state.phase === 'finished'"
          variant="secondary"
          size="sm"
          @click="emit('navigate', 'results')"
        >
          查看赛事成绩公示
        </AppButton>
      </div>

      <div class="flex flex-wrap gap-1.5 border-b border-line pb-2">
        <button
          type="button"
          class="rounded-[var(--radius-sm)] px-3 py-1 text-[length:var(--text-sm)] font-medium cursor-pointer"
          :class="recordTab === 'scores' ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle'"
          @click="recordTab = 'scores'"
        >
          评委评分（{{ state.scores.length }}）
        </button>
        <button
          type="button"
          class="rounded-[var(--radius-sm)] px-3 py-1 text-[length:var(--text-sm)] font-medium cursor-pointer"
          :class="recordTab === 'ledger' ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle'"
          @click="recordTab = 'ledger'"
        >
          现金流水（{{ state.ledger.length }}）
        </button>
        <button
          v-if="showClueTab"
          type="button"
          class="rounded-[var(--radius-sm)] px-3 py-1 text-[length:var(--text-sm)] font-medium cursor-pointer"
          :class="recordTab === 'clues' ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle'"
          data-testid="player-record-tab-clues"
          @click="recordTab = 'clues'"
        >
          非洲之心线索（{{ heartClueRecords.length }}）
        </button>
      </div>

      <!-- 评分列表 -->
      <div v-if="recordTab === 'scores'" class="space-y-2">
        <p v-if="!state.scores.length" class="m-0 text-[length:var(--text-sm)] text-ink-3">还没有评委打分</p>
        <article
          v-for="(r, idx) in state.scores"
          :key="idx"
          class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-1"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <strong class="text-[length:var(--text-sm)] text-ink-1">
              {{ r.kind === 'open_design' ? `跨局大比 · 第 ${r.round} 轮` : `${matchLabel(r.round)} · ${r.cell} · ${r.kind === 'switch' ? '拉闸题' : '格位题'}` }}
            </strong>
            <AppBadge
              :variant="r.decision === 'qualified' ? 'accent' : 'neutral'"
              :label="
                r.decision === 'qualified'
                  ? r.kind === 'open_design'
                    ? `评分 ${r.base}`
                    : `基础分 ${r.base} / 豪意 ${(r.spirit ?? 0) > 0 ? '+' : ''}${r.spirit ?? 0}`
                  : '不合格'
              "
            />
          </div>
          <div class="text-[length:var(--text-xs)] text-ink-3">评委：{{ r.judge }}</div>
          <p v-if="r.comment" class="m-0 text-[length:var(--text-sm)] text-ink-2">{{ r.comment }}</p>
        </article>
      </div>

      <!-- 现金流水 -->
      <div v-else-if="recordTab === 'ledger'" class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
          <thead>
            <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
              <th class="py-2 pr-3 font-medium">轮次</th>
              <th class="py-2 pr-3 font-medium">变动原因</th>
              <th class="py-2 pr-3 font-medium">变动金额</th>
              <th class="py-2 font-medium">结余</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!state.ledger.length">
              <td colspan="4" class="py-4 text-center text-ink-3">还没有资金变动</td>
            </tr>
            <tr v-for="(row, idx) in state.ledger" :key="idx" class="border-b border-line/60 last:border-b-0">
              <td class="py-2 pr-3 text-ink-2">{{ matchLabel(row.round) }}</td>
              <td class="py-2 pr-3 text-ink-1">{{ row.reason }}</td>
              <td class="py-2 pr-3 font-[family-name:var(--font-mono)]" :class="row.delta >= 0 ? 'text-accent' : 'text-ink-2'">
                {{ row.delta > 0 ? '+' : '' }}{{ funds(row.delta) }}
              </td>
              <td class="py-2 font-[family-name:var(--font-mono)] text-ink-1">{{ funds(row.balance) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 非洲之心累计线索 -->
      <div v-else-if="recordTab === 'clues'" class="overflow-x-auto" data-testid="player-clues-table">
        <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
          <thead>
            <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
              <th class="py-2 pr-3 font-medium">轮次</th>
              <th class="py-2 pr-3 font-medium">线索内容</th>
              <th class="py-2 font-medium text-right">状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!heartClueRecords.length">
              <td colspan="3" class="py-4 text-center text-[length:var(--text-xs)] text-ink-3">
                轮末仍在场时将自动抽取并按轮次累计记录非洲之心线索
              </td>
            </tr>
            <tr
              v-for="item in heartClueRecords"
              :key="item.round"
              class="border-b border-line/60 last:border-b-0"
            >
              <td class="py-2 pr-3 whitespace-nowrap text-ink-2">{{ matchLabel(item.round) }}</td>
              <td class="py-2 pr-3 break-words text-ink-1">{{ item.clue }}</td>
              <td class="py-2 whitespace-nowrap text-right">
                <AppBadge :variant="item.duplicate ? 'neutral' : 'accent'" :label="item.duplicate ? '重复抽取' : '首次解锁'" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 提交作品二次确认弹窗 -->
    <div
      v-if="confirmSubmitOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/60 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-submit-confirm-title"
      data-testid="player-submit-confirm-dialog"
      @click.self="confirmSubmitOpen = false"
    >
      <div class="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)] shadow-lg">
        <h3 id="player-submit-confirm-title" class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
          是否确认提交？
        </h3>
        <p class="m-0 text-[length:var(--text-sm)] text-accent">
          {{
            isConfirmed
              ? extraEdits > 1
                ? `确认后将消耗 1 次额外修改机会（剩余 ${extraEdits - 1} 次），新稿将覆盖原稿并清理旧评分，供评委重新打分。`
                : '这是最后一次额外修改机会，确认后将覆盖原稿、清理旧评分并锁定（不可再修改），供评委重新打分。'
              : extraEdits > 0
                ? `确认后将直接上传至评委后台供评委打分（确认后仍保留 ${extraEdits} 次额外修改机会）。`
                : '提交后无法修改稿件，作品将直接上传至评委后台供评委打分。'
          }}
        </p>

        <div class="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1">
          <div><strong class="text-ink-2">武将名：</strong>{{ workForm.generalName.trim() }}</div>
          <div><strong class="text-ink-2">血量：</strong>{{ workForm.hp.trim() }}</div>
          <div v-if="workForm.title.trim()"><strong class="text-ink-2">称号：</strong>{{ workForm.title.trim() }}</div>
          <div>
            <strong class="text-ink-2">技能描述：</strong>
            <p class="mt-1 mb-0 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-ink-1">
              {{ workForm.skill.trim() }}
            </p>
          </div>
          <div v-if="showExtraFields && workForm.faq.trim()">
            <strong class="text-ink-2">FAQ：</strong>
            <p class="mt-1 mb-0 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-ink-1">
              {{ workForm.faq.trim() }}
            </p>
          </div>
          <div v-if="showExtraFields && workForm.designIdea.trim()">
            <strong class="text-ink-2">设计思路：</strong>
            <p class="mt-1 mb-0 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-ink-1">
              {{ workForm.designIdea.trim() }}
            </p>
          </div>
        </div>

        <div class="flex justify-end gap-[var(--space-1)]">
          <AppButton variant="ghost" size="sm" :disabled="busy" @click="confirmSubmitOpen = false">
            取消
          </AppButton>
          <AppButton
            size="sm"
            :loading="busy"
            data-testid="player-submit-confirm-btn"
            @click="executeSubmitDesign"
          >
            确认提交
          </AppButton>
        </div>
      </div>
    </div>
  </div>
</template>
