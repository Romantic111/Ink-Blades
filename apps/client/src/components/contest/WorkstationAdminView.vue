<script setup lang="ts">
import ArchiveImport from './ArchiveImport.vue';
const importer = ref<InstanceType<typeof ArchiveImport>>();
import OperationsPanel from './OperationsPanel.vue';
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { AlertTriangle, Clock, Download, RefreshCw, X } from 'lucide-vue-next';
import WorkstationMatchView from './WorkstationMatchView.vue';
import { platformApi } from '@/api/client';
import type {
  AdminAssignmentRow,
  AdminRegistrationRow,
  GameStatusResponse,
  ReviewSubmissionDetails,
} from '@/api/schemas';
import { buildDesignsWorkbook } from '@/utils/designExport';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const emit = defineEmits<{
  navigate: [section: 'results'];
}>();

type AdminTab = 'match' | 'registrations' | 'assignments' | 'publication' | 'bank' | 'judges';

const OPERATORS = ['威龙', '骇爪', '乌鲁鲁', '蜂医'] as const;
const PHASES: Record<string, string> = {
  waiting: '等待主办开赛',
  move: '限时选格',
  submission: '开放投稿',
  review: '评委阅卷中',
  settled: '撤离、救援操作阶段',
  finished: '比赛已结束',
};
const REG_STATUS_LABELS: Record<string, string> = {
  pending: '已报名',
  approved: '已报名',
  rejected: '已关闭',
};

const matchLabel = (id: number) => `第 ${Math.floor((id - 1) / 30) + 1} 局 · 第 ${((id - 1) % 30) + 1} 轮`;

const activeTab = ref<AdminTab>('registrations');
const busy = ref(false);
const statusMessage = ref('');
const errorText = ref('');

// 战局总控状态
const gameState = ref<GameStatusResponse | null>(null);
const selectedMatch = ref(1);
const selectedEndTime = ref('');
const endTimeInput = ref<HTMLInputElement | null>(null);
const formattedEndTime = computed(() => selectedEndTime.value.replace('T', ' '));
const timeOffset = ref(0);
const phaseClockText = ref('加载中…');
const submissionCountdownText = ref('');
const confirmPhaseAction = ref<null | 'gameStart' | 'gameDeadline' | 'setSubmissionDeadline' | 'lock' | 'gameSettle' | 'gameNext' | 'gamePublish'>(null);
const submissionEndTime = ref('');
const submissionEndTimeInput = ref<HTMLInputElement | null>(null);
const forfeitIncomplete = ref(false);
watch([() => gameState.value?.round, () => gameState.value?.submissionForfeit], ([, value]) => {
  forfeitIncomplete.value = Boolean(value);
}, { immediate: true });
const submissionDeadlineText = computed(() => {
  const deadline = gameState.value?.submissionDeadline;
  return deadline ? new Date(deadline).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '';
});

// 报名队伍
const registrations = ref<AdminRegistrationRow[]>([]);
const addMemberUids = reactive<Record<number, string>>({});
const addMemberOps = reactive<Record<number, string>>({});
const confirmCancelTeamId = ref<number | null>(null);

// 投稿与评分
const assignments = ref<AdminAssignmentRow[]>([]);
const assignmentSearch = ref('');
const editorOpen = ref(false);
const editorCode = ref('');
const editorDetail = ref<ReviewSubmissionDetails | null>(null);
const editorMessage = ref('');
const editorSaving = ref(false);
const judgeEdits = reactive<
  Record<
    string,
    {
      origBase: string;
      origSpirit: string;
      origComment: string;
      base: string;
      spirit: string;
      comment: string;
    }
  >
>({});


// 题库与报酬
const bankForm = reactive({
  紫: '',
  金: '',
  红: '',
  minimum: '',
  maximum: '',
});
const heartClues = ref<string[]>([]);

// 评委授权
const judgeQq = ref('');

let clockTimer: ReturnType<typeof setInterval> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let gamePending = false;

function formatPhaseCountdown(sec: number): string {
  const safe = Math.max(0, sec);
  const days = Math.floor(safe / 86400);
  const hms = [Math.floor((safe % 86400) / 3600), Math.floor((safe % 3600) / 60), safe % 60]
    .map((p) => String(p).padStart(2, '0'))
    .join(':');
  return days > 0 ? `${days}天 ${hms}` : hms;
}

function updatePhaseClock(): void {
  const s = gameState.value;
  if (!s) {
    phaseClockText.value = '加载中…';
    submissionCountdownText.value = '';
    return;
  }
  const activeTarget =
    s.phase === 'move' && s.deadline
      ? s.deadline ?? null
      : s.phase === 'submission' && s.submissionDeadline
        ? s.submissionDeadline
        : null;
  const rem = activeTarget !== null ? Math.max(0, Math.ceil((activeTarget - Date.now() - timeOffset.value) / 1000)) : null;
  const formatted = rem === null ? '' : formatPhaseCountdown(rem);
  submissionCountdownText.value =
    s.phase === 'submission' && s.submissionDeadline && rem !== null
      ? rem > 0
        ? `剩余 ${formatted}`
        : '即将自动锁稿'
      : '';
  const clockStr = formatted ? ` · 剩余 ${formatted}` : '';
  phaseClockText.value = `${s.round ? matchLabel(s.round) + ' · ' : ''}${s.drawError ?? (PHASES[s.phase] || s.phase)}${clockStr}`;
}

interface ParsedTeamMember {
  nickname: string;
  uid: number;
  operator: string;
}

function parseMembers(raw?: string | null): ParsedTeamMember[] {
  try {
    return JSON.parse(raw || '[]') as ParsedTeamMember[];
  } catch {
    return [];
  }
}

const groupedRegistrations = computed(() => {
  const allGroups = new Map<string, AdminRegistrationRow[]>();
  for (const item of registrations.value) {
    const ids = [item.qq, item.teammate1, item.teammate2].filter(Boolean).sort();
    const key = item.teamId
      ? `team:${item.teamId}`
      : ids.length > 1
        ? `legacy:${item.team}:${JSON.stringify(ids)}`
        : `registration:${item.id}`;
    const list = allGroups.get(key) ?? [];
    list.push(item);
    allGroups.set(key, list);
  }

  return (['三人', '双人', '单人', '其他'] as const)
    .map((category) => {
      const groups = [...allGroups.values()]
        .filter((g) => {
          const type = ['三人', '双人', '单人'].includes(g[0].team) ? g[0].team : '其他';
          return type === category;
        })
        .map((group) => {
          const first = group[0];
          const members = parseMembers(first.members);
          const sizeMap: Record<string, number> = { 双人: 2, 三人: 3 };
          const targetSize = sizeMap[first.team] ?? 1;
          const canAddMember = Boolean(
            !first.match &&
              first.teamId &&
              targetSize > 1 &&
              first.status !== 'rejected' &&
              members.length + 1 < targetSize
          );
          const availableOps = OPERATORS.filter(
            (op) => op !== first.operator && !members.some((m) => m.operator === op)
          );
          if (first.teamId && !addMemberOps[first.teamId] && availableOps.length) {
            addMemberOps[first.teamId] = availableOps[0];
          }
          return {
            key: String(first.teamId ?? first.id),
            first,
            members,
            canAddMember,
            availableOps,
            entryStatus: first.match ? `第 ${first.match} 局` :
              first.status === 'approved'
                ? ((first.teamId ? members.length + 1 : group.length) < targetSize ? '队员未齐' : '等待入场')
                : REG_STATUS_LABELS[first.status],
            group,
            visibleItems: group,
          };
        });
      return { category, groups };
    })
    .filter((sec) => sec.groups.length > 0);
});

const initialFilters = () => ({order:'latest',from:'',until:'',min:'',max:'',state:'',kind:''});
const filters = reactive(initialFilters());
const beijingTime = (time:number) => new Date(time+8*3600000).toISOString().slice(0,19).replace('T',' ');
const invalidRange = computed(() => (filters.from && filters.until && filters.from>filters.until) ||
  (filters.min!=='' && filters.max!=='' && Number(filters.min)>Number(filters.max)));
const filteredAssignments = computed(() => {
  const q = assignmentSearch.value.trim().toLowerCase();
  const {order,from,until,min,max,state,kind}=filters;
  const rows=assignments.value.filter(r=>{
    if (invalidRange.value) return false;
    if (kind==='open_design' && r.kind!=='open_design') return false;
    if (kind==='main' && r.kind==='open_design') return false;
    const day=r.submittedAt ? beijingTime(r.submittedAt).slice(0,10) : '';
    if ((from && day<from) || (until && (!day || day>until))) return false;
    if ((min!=='' && (r.scoreTotal==null || r.scoreTotal<Number(min))) ||
        (max!=='' && (r.scoreTotal==null || r.scoreTotal>Number(max)))) return false;
    if (state==='missing' && r.confirmed) return false;
    if (state==='pending' && (!r.confirmed || r.scoreTotal!=null)) return false;
    if (state==='scored' && r.scoreTotal==null) return false;
    const kindLabel = r.kind === 'open_design' ? '跨局大比' : r.kind === 'switch' ? '拉闸题' : '格位题';
    return `${r.name} ${r.proxyName??''} ${r.proxyUid??''} ${kindLabel} ${r.prompt} ${r.generalName} ${r.skill}`.toLowerCase().includes(q);
  });
  if(order==='original')return rows;
  const key=order==='high'||order==='low'?'scoreTotal':'submittedAt';
  const direction=order==='latest'||order==='high'?-1:1;
  return rows.sort((a,b)=>{
    const x=a[key],y=b[key];
    return x==null ? (y==null?0:1) : y==null ? -1 : (x-y)*direction;
  });
});

const bankCounts = computed(() => ({
  紫: bankForm.紫.split('\n').map((s) => s.trim()).filter(Boolean).length,
  金: bankForm.金.split('\n').map((s) => s.trim()).filter(Boolean).length,
  红: bankForm.红.split('\n').map((s) => s.trim()).filter(Boolean).length,
}));

async function loadGame(): Promise<void> {
  if (gamePending) return;
  gamePending = true;
  try {
    const prev = gameState.value;
    const match = selectedMatch.value;
    const next = await platformApi.getReviewGameStatus(match);
    if (match !== selectedMatch.value) return;
    timeOffset.value = next.now - Date.now();
    gameState.value = next;
    updatePhaseClock();
    if (next.matches?.length && !next.matches.some((m) => m.id === selectedMatch.value)) {
      selectedMatch.value = next.matches[0].id;
      queueMicrotask(() => void loadGame());
    }
    if (prev?.phase === 'move' && next.phase === 'submission') {
      await loadAdmin();
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '加载比赛控制状态失败。';
  } finally {
    gamePending = false;
  }
}

async function loadAdmin(): Promise<void> {
  const res = await platformApi.getReviewAdmin();
  assignments.value = res.assignments;
}

async function loadRegistrations(): Promise<void> {
  const res = await platformApi.getReviewRegistrations();
  registrations.value = res.registrations;
}

async function loadQuestionBank(): Promise<void> {
  const res = await platformApi.getReviewQuestionBank();
  bankForm.紫 = res.questions.filter((q) => q.rarity === '紫').map((q) => q.prompt).join('\n');
  bankForm.金 = res.questions.filter((q) => q.rarity === '金').map((q) => q.prompt).join('\n');
  bankForm.红 = res.questions.filter((q) => q.rarity === '红').map((q) => q.prompt).join('\n');
  bankForm.minimum =
    res.reward?.minimum !== null && res.reward?.minimum !== undefined ? String(res.reward.minimum) : '';
  bankForm.maximum =
    res.reward?.maximum !== null && res.reward?.maximum !== undefined ? String(res.reward.maximum) : '';
  heartClues.value = res.heartClues;
}

async function executePhaseAction(): Promise<void> {
  const action = confirmPhaseAction.value;
  if (!action || !gameState.value) return;
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    const { match, round, roundIndex } = gameState.value;
    const needsEndTime = action === 'gameStart' || action === 'gameDeadline' || (action === 'gameNext' && roundIndex !== 30);
    if (needsEndTime && !endTimeInput.value?.reportValidity()) return;
    const timing = needsEndTime ? { endsAt: selectedEndTime.value } : {};
    if (action === 'gameStart') {
      const { startedMatches, addedTeams, waitingTeams } = await platformApi.reviewPost<{ startedMatches: number; addedTeams: number; waitingTeams: number }>('gameStart', timing);
      statusMessage.value = `已开启 ${startedMatches} 局，补入 ${addedTeams} 队，${waitingTeams} 队继续等待。`;
    } else if (action === 'gameDeadline') {
      await platformApi.reviewPost('gameDeadline', { match, round, ...timing });
      statusMessage.value = '本局选格时间已更新。';
    } else if (action === 'setSubmissionDeadline') {
      if (!submissionEndTimeInput.value?.reportValidity()) return;
      const { changed } = await platformApi.reviewPost<{ changed: number }>('setSubmissionDeadline', {
        roundIndex, endsAt: submissionEndTime.value, forfeitIncomplete: forfeitIncomplete.value,
      });
      statusMessage.value = `已统一设置第 ${roundIndex} 轮的 ${changed} 个场次，系统将到点锁稿。`;
    } else if (action === 'lock') {
      await platformApi.reviewPost('lock', { round });
      statusMessage.value = '已锁稿，评委可开始阅卷。';
    } else if (action === 'gameSettle') {
      await platformApi.reviewPost('gameSettle', { match, round });
      statusMessage.value = '本轮资金与物资已结算。';
    } else if (action === 'gameNext') {
      await platformApi.reviewPost('gameNext', { match, round, ...timing });
      statusMessage.value = '本轮操作已结算。';
    } else if (action === 'gamePublish') {
      await platformApi.reviewPost('gamePublish', {});
      statusMessage.value = '赛事结果已正式公示。';
    }
    confirmPhaseAction.value = null;
    await Promise.all([loadAdmin(), loadGame(), ...(action === 'gameStart' ? [loadRegistrations()] : [])]);
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '操作执行失败。';
  } finally {
    busy.value = false;
  }
}

const proxyDialog = ref<HTMLDialogElement>();
const proxyRow = ref<AdminAssignmentRow>();
const proxyError = ref('');
const draft = reactive({ generalName:'', hp:'', title:'', skill:'', faq:'', designIdea:'' });

function openProxy(row: AdminAssignmentRow) {
  proxyRow.value = row;
  proxyError.value = '';
  for (const key of Object.keys(draft) as (keyof typeof draft)[]) draft[key] = row[key] ?? '';
  proxyDialog.value?.showModal();
}

async function saveProxy() {
  const row = proxyRow.value;
  if (!row || busy.value) return;
  busy.value = true;
  proxyError.value = '';
  try {
    await platformApi.reviewPost('proxySubmit', {
      ...draft, code:row.code, round:row.round, uid:row.proxyUid, prompt:row.prompt,
      restore:!!row.forfeited, previousSkill:row.skill
    });
    proxyDialog.value?.close();
    statusMessage.value = row.forfeited ? '已恢复原队伍和参赛资格，稿件已送评。' : '已代投并送评。';
    await Promise.all([loadAdmin(),loadGame(),loadRegistrations()]);
  } catch (err) {
    if (proxyDialog.value?.open) proxyError.value = err instanceof Error ? err.message : '代投失败';
    else errorText.value = '代投成功，请刷新查看最新状态。';
  } finally {
    busy.value = false;
  }
}

async function grantSubmissionEdit(code: string): Promise<void> {
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.reviewPost('grantSubmissionEdit', { code });
    statusMessage.value = '已增加 1 次投稿机会。';
    await loadAdmin();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '增加投稿次数失败。';
  } finally {
    busy.value = false;
  }
}

async function handleOrganizerAddMember(teamId: number): Promise<void> {
  const uid = (addMemberUids[teamId] ?? '').trim();
  const operator = addMemberOps[teamId] ?? '威龙';
  if (!uid) return;
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    const res = await platformApi.reviewPost<{ nickname: string }>('organizerAddMember', {
      teamId,
      uid,
      operator,
    });
    addMemberUids[teamId] = '';
    await loadRegistrations();
    statusMessage.value = `${res.nickname} 已加入队伍。`;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '加入队伍失败。';
  } finally {
    busy.value = false;
  }
}

async function handleCancelContestTeam(
  group: AdminRegistrationRow[],
  members: ParsedTeamMember[]
): Promise<void> {
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.reviewPost('cancelContestTeam', {
      id: group[0].id,
      ids: group.map((m) => m.id),
      uids: members.map((m) => m.uid),
    });
    confirmCancelTeamId.value = null;
    await loadRegistrations();
    statusMessage.value = '队伍已取消。';
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '取消队伍失败。';
  } finally {
    busy.value = false;
  }
}

async function openScoreEditor(code: string): Promise<void> {
  errorText.value = '';
  editorMessage.value = '';
  try {
    const detail = await platformApi.getReviewSubmissionDetails(code);
    editorCode.value = code;
    editorDetail.value = detail;
    for (const k of Object.keys(judgeEdits)) delete judgeEdits[k];
    for (const j of detail.judges) {
      const baseStr = j.base !== null && j.base !== undefined ? String(j.base) : '';
      const spiritStr = j.spirit !== null && j.spirit !== undefined ? String(j.spirit) : '0';
      const commentStr = j.comment ?? '';
      judgeEdits[j.name] = {
        origBase: baseStr,
        origSpirit: spiritStr,
        origComment: commentStr,
        base: baseStr,
        spirit: spiritStr,
        comment: commentStr,
      };
    }
    const canGradeSubmission =
      ['move', 'submission', 'review'].includes(detail.submission.phase) &&
      detail.submission.confirmed !== false;
    editorMessage.value = !detail.judges.length
      ? '尚未授权评委，请先在「评委授权」中为已注册评委授权。'
      : detail.submission.confirmed === false
        ? '该稿件为旧版未确认投稿，等待选手确认后才可录入评分。'
        : !canGradeSubmission
          ? '本轮已结算，当前评分仅供查看。'
          : detail.submission.kind === 'open_design'
            ? '跨局大比每位评委打 0–10 分（最多两位小数），每轮最多由 3 位评委评分；保存时仅提交有改动的评委。'
            : '确认提交后即可录入评分，每位评委对应一条评分，保存时仅提交有改动的评委。';
    editorOpen.value = true;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '读取作品详情失败。';
  }
}

async function handleToggleHeart(): Promise<void> {
  if (!editorDetail.value || editorSaving.value) return;
  editorSaving.value = true;
  editorMessage.value = '';
  try {
    const targetEligible = !editorDetail.value.heart;
    await platformApi.reviewPost('gameHeartMark', {
      code: editorCode.value,
      eligible: targetEligible,
    });
    await openScoreEditor(editorCode.value);
    await loadAdmin();
    statusMessage.value = targetEligible
      ? '已标记满足非洲之心四项条件。'
      : '已取消非洲之心命中标记。';
  } catch (err) {
    editorMessage.value = err instanceof Error ? err.message : '标记失败。';
  } finally {
    editorSaving.value = false;
  }
}

async function handleSaveManualScores(): Promise<void> {
  if (!editorDetail.value || editorSaving.value) return;
  const isOpenDesign = editorDetail.value.submission.kind === 'open_design';
  const scores: Array<{ judge: string; decision: string; base: number; spirit: number; comment: string }> = [];
  for (const j of editorDetail.value.judges) {
    const row = judgeEdits[j.name];
    if (!row) continue;
    const baseStr = String(row.base ?? '').trim();
    const spiritStr = String(row.spirit ?? '').trim();
    const commentStr = String(row.comment ?? '');
    const changed =
      baseStr !== row.origBase ||
      (!isOpenDesign && spiritStr !== row.origSpirit) ||
      commentStr !== row.origComment;
    if (!changed) continue;
    const baseNum = Number(baseStr);
    const spiritNum = isOpenDesign ? 0 : Number(spiritStr);
    if (!baseStr || Number.isNaN(baseNum) || baseNum < 0 || baseNum > 10) {
      editorMessage.value = `请填写 ${j.name} 0–10 之间的基础分。`;
      return;
    }
    if (isOpenDesign && Math.abs(baseNum * 100 - Math.round(baseNum * 100)) >= 1e-8) {
      editorMessage.value = `${j.name} 的跨局大比分数最多保留两位小数。`;
      return;
    }
    if (!isOpenDesign && (!spiritStr || !Number.isFinite(spiritNum) || spiritNum < -2 || spiritNum > 2)) {
      editorMessage.value = `${j.name} 的豪意值须在 -2 至 +2 之间。`;
      return;
    }
    scores.push({
      judge: j.name,
      decision: 'qualified',
      base: baseNum,
      spirit: spiritNum,
      comment: commentStr,
    });
  }
  if (!scores.length) {
    editorMessage.value = '没有需要保存的改动。';
    return;
  }
  editorSaving.value = true;
  try {
    await platformApi.reviewPost('manualScores', { code: editorCode.value, scores });
    await Promise.all([openScoreEditor(editorCode.value), loadAdmin()]);
    editorMessage.value = `已保存 ${scores.length} 位评委的评分。`;
  } catch (err) {
    editorMessage.value = err instanceof Error ? err.message : '保存评分失败。';
  } finally {
    editorSaving.value = false;
  }
}

async function handleExportExcel(): Promise<void> {
  busy.value = true;
  errorText.value = '';
  try {
    const data = await platformApi.getReviewResults();
    const blob = buildDesignsWorkbook(data.designs, data.judges);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '三角D行动-投稿设计.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    statusMessage.value = '已生成并开始下载 Excel。';
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '导出失败。';
  } finally {
    busy.value = false;
  }
}

async function handleSaveBank(): Promise<void> {
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    const minVal = String(bankForm.minimum).trim() === '' ? null : Number(bankForm.minimum);
    const maxVal = String(bankForm.maximum).trim() === '' ? null : Number(bankForm.maximum);
    const res = await platformApi.reviewPost<{ count: number }>('saveQuestionBank', {
      紫: bankForm.紫,
      金: bankForm.金,
      红: bankForm.红,
      minimum: minVal,
      maximum: maxVal,
    });
    statusMessage.value = `已保存 ${res.count} 道题及行动报酬设置。`;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '保存题库失败。';
  } finally {
    busy.value = false;
  }
}

async function handleGrantJudge(): Promise<void> {
  if (!judgeQq.value.trim()) return;
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.grantJudge(judgeQq.value.trim());
    judgeQq.value = '';
    statusMessage.value = '已授予评委权限，对方可使用自己的平台账号登录阅卷。';
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '授权评委失败。';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void Promise.all([loadAdmin(), loadRegistrations(), loadGame(), loadQuestionBank()]);
  clockTimer = setInterval(updatePhaseClock, 250);
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && !document.hidden) {
      void loadGame();
    }
  }, 2500);
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <dialog ref="proxyDialog" class="m-auto w-[min(94vw,38rem)] max-h-[88dvh] overflow-y-auto rounded-2xl border border-line bg-surface text-ink-1 p-5 backdrop:bg-black/60" @cancel="busy && $event.preventDefault()">
    <form v-if="proxyRow" class="space-y-4 text-sm [&_input]:w-full [&_textarea]:w-full [&_input]:rounded-lg [&_textarea]:rounded-lg [&_input]:border [&_textarea]:border [&_input]:border-line [&_textarea]:border-line [&_input]:bg-transparent [&_textarea]:bg-transparent [&_input]:p-2 [&_textarea]:p-2" @submit.prevent="saveProxy">
      <h2 class="text-lg font-bold">{{ proxyRow.forfeited ? '代投与恢复弃权' : '主办代投' }}</h2>
      <div class="space-y-1 rounded-xl border border-line p-3">
        <strong>{{ proxyRow.proxyName || proxyRow.name }} · UID {{ proxyRow.proxyUid }} · {{ proxyRow.proxyTeam }}</strong>
        <p>第 {{ Math.ceil(proxyRow.round/30) }} 局 · 第 {{ (proxyRow.round-1)%30+1 }} 轮 · {{ proxyRow.cell }}</p>
        <p>{{ proxyRow.prompt }}</p>
      </div>
      <p v-if="proxyRow.forfeited" class="text-accent">提交后会同时撤销本轮超时弃权，恢复原队伍和参赛资格。</p>
      <p v-if="proxyRow.skill">已带入未确认的旧稿，请先核对是否符合当前题目。</p>
      <div class="grid grid-cols-2 gap-3">
        <label>武将名<input v-model.trim="draft.generalName" maxlength="60" required /></label>
        <label>血量<input v-model.trim="draft.hp" maxlength="30" required /></label>
      </div>
      <label class="block">称号（选填）<input v-model="draft.title" maxlength="60" /></label>
      <label class="block">技能<textarea v-model="draft.skill" rows="7" required maxlength="20000" placeholder="可直接粘贴多条技能和概念说明"></textarea></label>
      <details><summary class="cursor-pointer">设计思路与 FAQ（选填）</summary>
        <label class="block">设计思路<textarea v-model="draft.designIdea" maxlength="20000"></textarea></label>
        <label class="block">FAQ<textarea v-model="draft.faq" maxlength="20000"></textarea></label>
      </details>
      <p v-if="proxyError" role="alert" class="text-accent">{{ proxyError }}</p>
      <div class="flex justify-end gap-3">
        <button type="button" :disabled="busy" @click="proxyDialog?.close()">取消</button>
        <button type="submit" class="rounded-lg bg-accent px-4 py-2 text-accent-ink disabled:opacity-50" :disabled="busy">{{ busy ? '提交中…' : proxyRow.forfeited ? '恢复参赛并送评' : '确认代投并送评' }}</button>
      </div>
    </form>
  </dialog>
  <div class="space-y-[var(--space-2)]" data-testid="workstation-admin-view">
    <!-- 回合总控台 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="text-[length:var(--text-xs)] text-ink-3">回合总控</div>
          <h3 class="m-0 mt-0.5 text-[length:var(--text-lg)] font-bold text-ink-1">
            {{ phaseClockText }}
          </h3>
        </div>
        <label v-if="gameState?.matches?.length" class="flex items-center gap-2 text-[length:var(--text-sm)]">
          <span class="text-ink-2">比赛场次</span>
          <select
            v-model.number="selectedMatch"
            class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
            @change="loadGame"
          >
            <option v-for="m in gameState.matches" :key="m.id" :value="m.id">
              {{m.id===6 && gameState.matches?.length===2?'A 局 · ':m.id===7 && gameState.matches?.length===2?'B 局 · ':''}}第 {{ m.id }} 局（{{ m.teams }} 队 / {{ m.players }} 人）
            </option>
          </select>
        </label>
      </div>
      <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
        每局 6–8 队。选格限时由主办设置，超时未选留在原地。收齐落点和必交稿件后，本局自动推进；有作品的轮次待评委全部打分后，自动结算。非洲之心请在评分完成前标记。自动开启的新一轮默认限时 24 小时。
        <template v-if="gameState?.matches?.length">已入场 {{ gameState.matches.reduce((total, match) => total + match.teams, 0) }} 队。</template>
      </p>

      <div class="flex flex-wrap items-center gap-[var(--space-1)]">
        <label class="flex items-center gap-2 text-[length:var(--text-sm)] text-ink-2">
          选格截止（北京时间）
          <input ref="endTimeInput" v-model="selectedEndTime" type="datetime-local" step="60" required
            class="h-9 min-w-0 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-ink-1" />
        </label>
        <AppButton v-if="gameState?.phase === 'move'" variant="secondary" size="sm" @click="confirmPhaseAction = 'gameDeadline'">
          修改本局截止时间
        </AppButton>
        <AppButton v-if="gameState" size="sm" @click="confirmPhaseAction = 'gameStart'">
          开赛 / 补入队伍
        </AppButton>
        <AppButton v-if="gameState?.phase === 'submission' && !gameState.submissionDeadline" variant="danger" size="sm" @click="confirmPhaseAction = 'lock'">
          锁稿并开放阅卷
        </AppButton>
        <AppButton v-if="gameState?.phase === 'review'" variant="danger" size="sm" @click="confirmPhaseAction = 'gameSettle'">
          结算评分与资金
        </AppButton>
        <AppButton v-if="gameState?.phase === 'settled'" size="sm" @click="confirmPhaseAction = 'gameNext'">
          {{ gameState.roundIndex === 30 ? '关闭操作窗口并结束本局' : '关闭操作窗口并开启下一轮' }}
        </AppButton>
      </div>

      <Transition name="ib-fade-slide">
        <div
          v-if="gameState?.phase === 'submission'"
          class="space-y-2.5 rounded-[var(--radius-sm)] border border-hairline bg-well p-[var(--space-2)]"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-1">
              <Clock class="size-3.5 text-accent" />
              <span>按轮投稿截止与自动锁稿</span>
            </div>
            <div
              v-if="submissionDeadlineText"
              class="inline-flex flex-wrap items-center gap-1.5 rounded-[var(--radius-full)] border border-accent/40 bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent font-[family-name:var(--font-mono)] tabular-nums"
            >
              <span class="ib-pulse-dot" aria-hidden="true" />
              <span>截止 {{ submissionDeadlineText }}</span>
              <span v-if="submissionCountdownText">· {{ submissionCountdownText }}</span>
            </div>
            <span v-else class="rounded-[var(--radius-full)] border border-hairline bg-surface px-2 py-0.5 text-[11px] text-ink-3">
              未设自动锁稿
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-[var(--space-1)]">
            <label class="flex items-center gap-2 text-[length:var(--text-xs)] sm:text-[length:var(--text-sm)] text-ink-2">
              <span class="shrink-0">截止时间（北京时间）</span>
              <input
                ref="submissionEndTimeInput"
                v-model="submissionEndTime"
                type="datetime-local"
                step="60"
                required
                class="h-9 min-w-0 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2 text-ink-1"
              />
            </label>
            <label
              class="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
              :class="forfeitIncomplete ? 'border-accent/55 bg-accent-soft text-accent' : 'border-hairline bg-surface text-ink-2 hover:text-ink-1'"
            >
              <input v-model="forfeitIncomplete" type="checkbox" class="accent-[var(--accent)]" />
              <AlertTriangle v-if="forfeitIncomplete" class="size-3.5 shrink-0" />
              <span>未选格或未交齐稿件者按弃权处理</span>
            </label>
            <AppButton variant="secondary" size="sm" @click="confirmPhaseAction = 'setSubmissionDeadline'">
              设置本轮全部开放场次
            </AppButton>
          </div>
        </div>
      </Transition>

      <!-- 阶段操作二次确认 -->
      <Transition name="ib-fade-slide">
        <div
          v-if="confirmPhaseAction"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)]"
        >
        <span class="text-[length:var(--text-sm)] text-ink-1">
          <template v-if="confirmPhaseAction === 'gameStart'">确认开赛？将开启符合 6–8 队要求的新对局，剩余队伍优先补入仍在首轮选格且有空位的对局。</template>
          <template v-else-if="confirmPhaseAction === 'gameDeadline'">确认将本局选格截止时间改为 {{ formattedEndTime || '所选时间' }}（北京时间）？</template>
          <template v-else-if="confirmPhaseAction === 'setSubmissionDeadline'">
            确认将第 {{ gameState?.roundIndex }} 轮所有开放投稿场次设为 {{ submissionEndTime.replace('T', ' ') || '所选时间' }}（北京时间）？
            到点自动锁稿并开放阅卷。
            <template v-if="forfeitIncomplete">未选格或未交齐必交稿件的参赛者将弃权并移出队伍。</template>
          </template>
          <template v-else-if="confirmPhaseAction === 'lock'">确认锁稿？锁稿后选手不可再修改本轮投稿，并向评委开放阅卷。</template>
          <template v-else-if="confirmPhaseAction === 'gameSettle'">确认结算？将按当前评分结算本轮现金与物资奖励。</template>
          <template v-else-if="confirmPhaseAction === 'gameNext'">确认关闭操作窗口？将结算丢包撤离与救援、发放侦察情报并推进轮次。</template>
          <template v-else-if="confirmPhaseAction === 'gamePublish'">确认公布榜单与奖金？确认后将公开所有榜单。</template>
        </span>
        <div class="flex gap-1.5">
          <AppButton size="sm" :loading="busy" @click="executePhaseAction">确认执行</AppButton>
          <AppButton variant="ghost" size="sm" @click="confirmPhaseAction = null">取消</AppButton>
        </div>
        </div>
      </Transition>
    </section>

    <div v-if="errorText" class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent">
      {{ errorText }}
    </div>
    <div v-if="statusMessage" class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1">
      {{ statusMessage }}
    </div>

    <OperationsPanel :match="selectedMatch" @refresh="loadGame()" />
    <!-- 管理分区 -->
    <div class="flex flex-wrap gap-1.5">
      <AppButton :variant="activeTab === 'match' ? 'primary' : 'secondary'" @click="activeTab = 'match'">局内查看</AppButton>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
        :class="activeTab === 'registrations' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
        @click="activeTab = 'registrations'"
      >
        <span>报名队伍</span>
        <AppBadge variant="neutral" :label="String(registrations.length)" />
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
        :class="activeTab === 'assignments' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
        @click="activeTab = 'assignments'"
      >
        <span>投稿与评分</span>
        <AppBadge variant="neutral" :label="String(assignments.length)" />
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
        :class="activeTab === 'publication' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
        @click="activeTab = 'publication'"
      >
        <span>成绩公示</span>
      </button>
      <button
        type="button"
        class="rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
        :class="activeTab === 'bank' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
        @click="activeTab = 'bank'"
      >
        赛事题库与报酬
      </button>
      <button
        type="button"
        class="rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-sm)] font-medium cursor-pointer"
        :class="activeTab === 'judges' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2'"
        @click="activeTab = 'judges'"
      >
        评委授权
      </button>
    </div>

    <WorkstationMatchView v-if="activeTab === 'match'" :state="gameState" />

    <!-- Tab 1: 报名队伍 -->
    <section v-else-if="activeTab === 'registrations'" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <AppButton variant="secondary" size="sm" @click="loadRegistrations">刷新报名</AppButton>

      <p v-if="!groupedRegistrations.length" class="m-0 text-[length:var(--text-sm)] text-ink-3">
        暂无报名记录。
      </p>

      <div v-for="section in groupedRegistrations" :key="section.category" class="space-y-2">
        <h4 class="m-0 text-[length:var(--text-sm)] font-bold text-ink-2">
          {{ section.category }}队伍 · {{ section.groups.length }} 队
        </h4>
        <div class="grid gap-[var(--space-2)] lg:grid-cols-2">
          <div
            v-for="g in section.groups"
            :key="g.key"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-2"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <strong class="text-[length:var(--text-sm)] text-ink-1">
                {{ g.first.teamName || (g.group.length > 1 ? `队伍 · ${g.group.map((m) => m.nickname).join('、')}` : g.first.nickname) }}
              </strong>
              <AppBadge variant="neutral" :label="g.entryStatus" />
              <template v-if="!gameState || gameState.phase === 'waiting'">
                <AppButton
                  v-if="confirmCancelTeamId !== g.first.id"
                  variant="danger"
                  size="sm"
                  @click="confirmCancelTeamId = g.first.id"
                >
                  取消队伍
                </AppButton>
                <div v-else class="flex gap-1">
                  <AppButton
                    variant="danger"
                    size="sm"
                    :loading="busy"
                    @click="handleCancelContestTeam(g.group, g.members)"
                  >
                    确认取消
                  </AppButton>
                  <AppButton variant="ghost" size="sm" @click="confirmCancelTeamId = null">保留</AppButton>
                </div>
              </template>
            </div>

            <!-- 主办加人 -->
            <form
              v-if="g.canAddMember && g.first.teamId"
              class="flex flex-wrap items-center gap-1.5"
              @submit.prevent="handleOrganizerAddMember(g.first.teamId)"
            >
              <input
                v-model="addMemberUids[g.first.teamId]"
                type="text"
                inputmode="numeric"
                pattern="[0-9]{4,14}"
                placeholder="平台 UID"
                class="h-8 w-32 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
              />
              <select
                v-model="addMemberOps[g.first.teamId]"
                class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
              >
                <option v-for="op in g.availableOps" :key="op" :value="op">{{ op }}</option>
              </select>
              <AppButton type="submit" variant="secondary" size="sm" :loading="busy">加入队伍</AppButton>
            </form>

            <!-- 报名卡片 -->
            <div v-for="item in g.visibleItems" :key="item.id" class="rounded-[var(--radius-sm)] border border-line bg-surface p-2.5 space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-semibold text-[length:var(--text-sm)] text-ink-1">
                  {{ item.nickname }} #{{ item.id }}
                </span>
                <AppBadge
                  :variant="item.status === 'approved' ? 'accent' : 'neutral'"
                  :label="REG_STATUS_LABELS[item.status]"
                />
              </div>
              <div class="text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]">
                QQ {{ item.qq }} · {{ item.team }} · {{ item.operator }}
              </div>
              <ul v-if="item.teamId && g.members.length" class="m-0 pl-4 text-[length:var(--text-xs)] text-ink-2">
                <li v-for="m in g.members" :key="m.uid">
                  {{ m.nickname }} · {{ m.operator }} · UID {{ m.uid }}
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Tab 2: 投稿与评分 -->
    <section v-else-if="activeTab === 'assignments'" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <input
          v-model="assignmentSearch"
          type="search"
          placeholder="搜索 UID / 选手 / 题目 / 武将名..."
          class="h-9 w-full sm:w-64 rounded-[var(--radius-sm)] border border-line bg-canvas px-3 text-[length:var(--text-sm)] text-ink-1"
        />
        <ArchiveImport ref="importer" />
        <div class="flex flex-wrap gap-1.5">
          <AppButton variant="secondary" size="sm" :disabled="!filteredAssignments.some(r=>r.submitted)" @click="importer?.open(filteredAssignments.filter(r=>r.submitted).map(r=>r.code))">导入荣誉殿堂</AppButton>
          <AppButton variant="secondary" size="sm" @click="loadAdmin">刷新状态</AppButton>
          <AppButton size="sm" :loading="busy" @click="handleExportExcel">
            <Download class="size-3.5" />
            <span>导出 Excel</span>
          </AppButton>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-sm [&_input]:rounded-lg [&_input]:border [&_input]:border-line [&_input]:bg-surface [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:border-line [&_select]:bg-surface [&_select]:p-2">
        <select v-model="filters.order" aria-label="投稿排序">
          <option value="latest">投稿时间 · 最新优先</option><option value="early">投稿时间 · 最早优先</option>
          <option value="high">分数从高到低</option><option value="low">分数从低到高</option>
          <option value="original">原顺序 · 场次、轮次、格位</option>
        </select>
        <select v-model="filters.state" aria-label="稿件状态">
          <option value="">全部状态</option><option value="missing">未交或待确认</option>
          <option value="pending">已交未评分</option><option value="scored">已有评分</option>
        </select>
        <select v-model="filters.kind" aria-label="稿件来源">
          <option value="">全部类型</option>
          <option value="main">正赛格位 / 拉闸题</option>
          <option value="open_design">跨局大比</option>
        </select>
        <span>共 {{filteredAssignments.length}} 条</span>
        <button class="text-accent" @click="Object.assign(filters,initialFilters()); assignmentSearch=''">重置筛选</button>
        <div class="flex w-full flex-wrap items-center gap-2">
          <span>投稿日期（北京时间）</span>
          <input v-model="filters.from" type="date" aria-label="开始日期" />至
          <input v-model="filters.until" type="date" aria-label="结束日期" />
          <span>基础分合计</span>
          <input v-model="filters.min" type="number" step="any" class="w-24" aria-label="最低分" placeholder="最低分" />至
          <input v-model="filters.max" type="number" step="any" class="w-24" aria-label="最高分" placeholder="最高分" />
        </div>
        <small v-if="invalidRange" role="alert" class="text-accent">开始日期或最低分不能大于对应上限。</small>
        <small v-else class="text-ink-3">按最近一次正式投稿记录时间，旧稿无时间时排在时间列表末尾。分数仅统计已打分的评委。</small>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-[length:var(--text-sm)]">
          <thead>
            <tr class="border-b border-line text-[length:var(--text-xs)] text-ink-3">
              <th class="py-2 pr-3 font-medium">选手 / 投稿时间</th>
              <th class="py-2 pr-3 font-medium">状态</th>
              <th class="py-2 pr-3 font-medium">题目与投稿设计</th>
              <th class="py-2 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!filteredAssignments.length">
              <td colspan="4" class="py-4 text-center text-ink-3">暂无匹配的投稿分配记录。</td>
            </tr>
            <tr v-for="row in filteredAssignments" :key="row.code" class="border-b border-line/60 align-top last:border-b-0">
              <td class="whitespace-nowrap py-2.5 pr-3 text-ink-1">{{ row.name }}
                <div class="text-xs text-ink-3">
                  {{ row.kind === 'open_design' ? `跨局大比 · 第 ${row.round} 轮` : `第 ${Math.ceil(row.round/30)} 局 · 第 ${(row.round-1)%30+1} 轮` }}
                </div>
                <div v-if="row.confirmed" class="text-xs text-ink-3">{{row.submittedAt ? beijingTime(row.submittedAt) : '时间未记录'}}</div>
              </td>
              <td class="whitespace-nowrap py-2.5 pr-3">
                <AppBadge
                  :variant="row.submitted ? 'accent' : 'neutral'"
                  :label="row.submitted ? (row.confirmed === false ? '旧稿待确认' : row.kind === 'open_design' && row.settled ? '已结算' : '已投稿') : '未投稿'"
                />
                <div v-if="row.confirmed" class="mt-1 text-sm">{{row.scoreTotal==null ? '未评分' : row.scoreTotal+' 分 · '+row.scoreCount+' 人已评'}}</div>
              </td>
              <td class="min-w-72 py-2.5 pr-3 space-y-1.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <AppBadge
                    :variant="row.kind === 'open_design' ? 'accent' : 'neutral'"
                    :label="row.kind === 'open_design' ? '跨局大比' : row.kind === 'switch' ? '拉闸题' : row.reward != null ? '首步题' : '格位题'"
                  />
                  <AppBadge v-if="row.rarity" variant="accent" :label="`${row.rarity}题`" />
                </div>
                <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">
                  {{ row.prompt || '—' }}
                </p>
                <details
                  v-if="row.submitted"
                  class="rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1.5 text-[length:var(--text-xs)]"
                >
                  <summary class="cursor-pointer font-medium text-accent">
                    查看投稿设计 · {{ row.generalName || (row.kind === 'open_design' ? '跨局大比作品' : '旧版投稿') }}
                  </summary>
                  <div class="mt-1.5 space-y-1 text-ink-1">
                    <div v-if="row.generalName && row.kind !== 'open_design'"><strong class="text-accent">武将名：</strong>{{ row.generalName }}</div>
                    <div v-if="row.hp"><strong class="text-accent">血量：</strong>{{ row.hp }}</div>
                    <div v-if="row.title"><strong class="text-accent">称号：</strong>{{ row.title }}</div>
                    <div>
                      <strong class="text-accent">{{ row.kind === 'open_design' ? '作品内容：' : '技能描述：' }}</strong>
                      <span class="whitespace-pre-wrap break-words">{{ row.skill }}</span>
                    </div>
                    <div v-if="row.faq">
                      <strong class="text-accent">FAQ：</strong>
                      <span class="whitespace-pre-wrap break-words">{{ row.faq }}</span>
                    </div>
                    <div v-if="row.designIdea">
                      <strong class="text-accent">设计思路：</strong>
                      <span class="whitespace-pre-wrap break-words">{{ row.designIdea }}</span>
                    </div>
                    <div v-if="row.explanation" class="text-ink-2">
                      <strong>设计说明（旧版）：</strong>
                      <span class="whitespace-pre-wrap break-words">{{ row.explanation }}</span>
                    </div>
                    <div v-if="row.example" class="text-ink-2">
                      <strong>设计思路（旧版）：</strong>
                      <span class="whitespace-pre-wrap break-words">{{ row.example }}</span>
                    </div>
                  </div>
                </details>
              </td>
              <td class="whitespace-nowrap py-2.5">
                <AppButton v-if="row.submitted" variant="secondary" size="sm" @click="openScoreEditor(row.code)">
                  录入 / 查看评分
                </AppButton>
                <span v-else-if="!row.canProxy" class="text-ink-3">—</span>
                <AppButton v-if="row.canProxy" class="mt-1 block" variant="secondary" size="sm" :disabled="busy" @click="openProxy(row)">
                  {{ row.forfeited ? '代投与恢复弃权' : '主办代投' }}
                </AppButton>
                <button v-if="row.submitted" class="block mt-2 text-accent text-sm" @click="importer?.open([row.code])">导入荣誉殿堂</button>
                <div v-if="row.confirmed && row.canGrantEdit" class="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <AppButton variant="secondary" size="sm" :disabled="busy" @click="grantSubmissionEdit(row.code)">增加 1 次投稿</AppButton>
                  <span class="text-ink-2">剩 {{ row.extraEdits }} 次</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Tab 3: 成绩公示 -->
    <section v-else-if="activeTab === 'publication'" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
        <div>
          <h4 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">终局榜单与奖金公示</h4>
          <p class="m-0 mt-0.5 text-[length:var(--text-xs)] text-ink-2">
            所有场次结束后，可一键公开个人榜、小队榜、奖金与非洲之心隐藏条件。
          </p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <AppButton variant="secondary" size="sm" @click="emit('navigate', 'results')">查看成绩公示页</AppButton>
          <AppButton size="sm" @click="confirmPhaseAction = 'gamePublish'">公布榜单与奖金</AppButton>
        </div>
      </div>
    </section>

    <!-- Tab 4: 赛事题库与报酬 -->
    <section v-else-if="activeTab === 'bank'" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">赛事题库与行动报酬</h4>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
            每行粘贴一道题。紫、金、红每类至少 1 道；开局抽取 8 道大保险题与 2 道独立拉闸题。
          </p>
        </div>
        <AppButton size="sm" :loading="busy" @click="handleSaveBank">保存题库与报酬</AppButton>
      </div>

      <div class="grid gap-[var(--space-2)] md:grid-cols-3">
        <label v-for="rarity in ['紫', '金', '红'] as const" :key="rarity" class="block space-y-1">
          <span class="flex items-center justify-between text-[length:var(--text-xs)]">
            <strong class="text-accent">
              {{ rarity }}题目库（{{ rarity === '紫' ? '5w' : rarity === '金' ? '10w' : '50w' }}）
            </strong>
            <span class="text-ink-3 font-[family-name:var(--font-mono)]">{{ bankCounts[rarity] }} 题</span>
          </span>
          <textarea
            v-model="bankForm[rarity]"
            rows="8"
            :placeholder="`每行一道${rarity}题...`"
            class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-1"
          />
        </label>
      </div>

      <div class="grid gap-[var(--space-2)] sm:grid-cols-2">
        <label class="space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">行动报酬下限（w）</span>
          <input
            v-model="bankForm.minimum"
            type="number"
            min="0"
            max="1000000"
            placeholder="待定时留空"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
          />
        </label>
        <label class="space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">行动报酬上限（w）</span>
          <input
            v-model="bankForm.maximum"
            type="number"
            min="1"
            max="1000000"
            placeholder="待定时留空"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
          />
        </label>
      </div>

      <details v-if="heartClues.length" class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
        <summary class="cursor-pointer text-[length:var(--text-sm)] font-medium text-ink-1">
          非洲之心隐藏条件（仅主办可见）
        </summary>
        <ol class="mt-2 mb-0 space-y-1 pl-4 text-[length:var(--text-xs)] text-ink-2">
          <li v-for="(clue, idx) in heartClues" :key="idx">{{ clue }}</li>
        </ol>
      </details>
    </section>

    <!-- Tab 5: 评委授权 -->
    <section v-else class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] max-w-md space-y-[var(--space-2)]">
      <div>
        <h4 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">评委授权</h4>
        <p class="m-0 mt-1 text-[length:var(--text-xs)] text-ink-2">
          评委须先在平台注册账号（且未报名参赛），输入其 QQ 号即可授予评委权限。
        </p>
      </div>
      <form class="space-y-[var(--space-2)]" @submit.prevent="handleGrantJudge">
        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">已注册评委的 QQ 号</span>
          <input
            v-model="judgeQq"
            type="text"
            inputmode="numeric"
            pattern="[1-9][0-9]{4,19}"
            placeholder="输入评委 QQ 号"
            required
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-3 text-[length:var(--text-sm)] text-ink-1"
          />
        </label>
        <AppButton type="submit" size="sm" :loading="busy">授予评委权限</AppButton>
      </form>
    </section>

    <!-- 作品评分与非洲之心判定弹窗 -->
    <div
      v-if="editorOpen && editorDetail"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/60 p-[var(--space-2)]"
      @click.self="editorOpen = false"
    >
      <div class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)] shadow-lg">
        <div class="flex items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            {{ editorDetail.submission.name }} · {{ editorDetail.submission.kind === 'open_design' ? `跨局大比 · 第 ${editorDetail.submission.round} 轮` : `${matchLabel(editorDetail.submission.round)} · ${editorDetail.submission.cell}` }}
          </h3>
          <AppButton variant="ghost" size="sm" @click="editorOpen = false">
            <X class="size-4" />
          </AppButton>
        </div>

        <details class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
          <summary class="cursor-pointer text-[length:var(--text-sm)] font-medium text-ink-1">展开查看投稿原文</summary>
          <div class="mt-2 space-y-2 text-[length:var(--text-xs)]">
            <div><strong class="text-accent">题目：</strong><span class="whitespace-pre-wrap text-ink-1">{{ editorDetail.submission.prompt }}</span></div>
            <div v-if="editorDetail.submission.generalName && editorDetail.submission.kind !== 'open_design'"><strong class="text-accent">武将名：</strong><span class="text-ink-1">{{ editorDetail.submission.generalName }}</span></div>
            <div v-if="editorDetail.submission.hp"><strong class="text-accent">血量：</strong><span class="text-ink-1">{{ editorDetail.submission.hp }}</span></div>
            <div v-if="editorDetail.submission.title"><strong class="text-accent">称号：</strong><span class="text-ink-1">{{ editorDetail.submission.title }}</span></div>
            <div><strong class="text-accent">{{ editorDetail.submission.kind === 'open_design' ? '作品内容：' : '技能描述：' }}</strong><span class="whitespace-pre-wrap text-ink-1">{{ editorDetail.submission.skill }}</span></div>
            <div v-if="editorDetail.submission.faq"><strong class="text-accent">FAQ：</strong><span class="whitespace-pre-wrap text-ink-1">{{ editorDetail.submission.faq }}</span></div>
            <div v-if="editorDetail.submission.designIdea"><strong class="text-accent">设计思路：</strong><span class="whitespace-pre-wrap text-ink-1">{{ editorDetail.submission.designIdea }}</span></div>
            <div v-if="editorDetail.submission.explanation"><strong class="text-ink-2">设计说明（旧版）：</strong><span class="whitespace-pre-wrap text-ink-2">{{ editorDetail.submission.explanation }}</span></div>
            <div v-if="editorDetail.submission.example"><strong class="text-ink-2">设计思路（旧版）：</strong><span class="whitespace-pre-wrap text-ink-2">{{ editorDetail.submission.example }}</span></div>
          </div>
        </details>

        <details
          v-if="editorDetail.submission.kind === 'normal'"
          class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-2"
        >
          <summary class="flex cursor-pointer items-center justify-between text-[length:var(--text-sm)] font-medium text-ink-1">
            <span>非洲之心判定（仅主办）</span>
            <AppBadge :variant="editorDetail.heart ? 'accent' : 'neutral'" :label="editorDetail.heart ? '已确认命中' : '未命中'" />
          </summary>
          <ol class="m-0 space-y-1 pl-4 text-[length:var(--text-xs)] text-ink-2">
            <li v-for="(clue, idx) in editorDetail.heartClues" :key="idx">{{ clue }}</li>
          </ol>
          <AppButton
            v-if="editorDetail.submission.phase === 'review'"
            :variant="editorDetail.heart ? 'danger' : 'primary'"
            size="sm"
            :loading="editorSaving"
            @click="handleToggleHeart"
          >
            {{ editorDetail.heart ? '取消命中标记' : '确认四项条件均满足' }}
          </AppButton>
        </details>

        <p class="m-0 rounded-[var(--radius-sm)] bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] text-ink-1">
          {{ editorMessage }}
        </p>

        <form class="space-y-2" @submit.prevent="handleSaveManualScores">
          <fieldset
            v-for="judge in editorDetail.judges"
            :key="judge.name"
            :disabled="!['move', 'submission', 'review'].includes(editorDetail.submission.phase) || editorDetail.submission.confirmed === false"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-2"
          >
            <legend class="px-1 text-[length:var(--text-xs)] font-bold text-ink-1">{{ judge.name }}</legend>
            <div v-if="judgeEdits[judge.name]" class="grid gap-2 sm:grid-cols-2">
              <label class="space-y-1">
                <span class="block text-[length:var(--text-xs)] text-ink-2">
                  {{ editorDetail.submission.kind === 'open_design' ? '评分（0–10，最多两位小数）' : '基础分（0–10）' }}
                </span>
                <input
                  v-model="judgeEdits[judge.name].base"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  max="10"
                  :step="editorDetail.submission.kind === 'open_design' ? '0.01' : '0.1'"
                  class="h-8 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
                />
              </label>
              <label v-if="editorDetail.submission.kind !== 'open_design'" class="space-y-1">
                <span class="block text-[length:var(--text-xs)] text-ink-2">豪意值（−2 至 +2）</span>
                <input
                  v-model="judgeEdits[judge.name].spirit"
                  type="number"
                  inputmode="decimal"
                  min="-2"
                  max="2"
                  step="0.1"
                  class="h-8 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
                />
              </label>
              <label class="space-y-1 sm:col-span-2">
                <span class="block text-[length:var(--text-xs)] text-ink-2">评语（可选）</span>
                <textarea
                  v-model="judgeEdits[judge.name].comment"
                  rows="2"
                  maxlength="2000"
                  placeholder="填写评语（可选）"
                  class="w-full rounded-[var(--radius-sm)] border border-line bg-surface p-2 text-[length:var(--text-xs)] text-ink-1"
                />
              </label>
            </div>
          </fieldset>

          <div
            v-if="['move', 'submission', 'review'].includes(editorDetail.submission.phase) && editorDetail.submission.confirmed !== false && editorDetail.judges.length"
            class="flex justify-end gap-2"
          >
            <AppButton type="submit" size="sm" :loading="editorSaving">保存评委评分</AppButton>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
