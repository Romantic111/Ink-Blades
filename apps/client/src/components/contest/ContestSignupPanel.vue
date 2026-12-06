<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ClipboardCheck, RefreshCw, ShieldAlert } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { RegistrationState } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';

const emit = defineEmits<{
  navigate: [section: 'team' | 'recruitment' | 'workstation'];
}>();

const TEAM_SIZES = [
  { value: '单人' as const, desc: '独狼参赛（1 人）' },
  { value: '双人' as const, desc: '2 人一队' },
  { value: '三人' as const, desc: '3 人一队' },
];

const OPERATORS = [
  { name: '威龙', glyph: '龙', desc: '豪意值对决' },
  { name: '骇爪', glyph: '爪', desc: '非洲之心线索' },
  { name: '乌鲁鲁', glyph: '岩', desc: '撤离点淘汰奖' },
  { name: '蜂医', glyph: '蜂', desc: '丢包撤两格加速' },
];

const ROLE_LABELS: Record<string, string> = {
  member: '待报名',
  player: '参赛选手',
  judge: '赛事评委',
  admin: '主办方',
};

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const cancelling = ref(false);
const confirmCancel = ref(false);
const state = ref<RegistrationState | null>(null);
const statusMessage = ref('');
const errorText = ref('');

const formLoaded = ref(false);
const teamName = ref('');
const teamSize = ref<'单人' | '双人' | '三人'>('单人');
const selectedOperator = ref('威龙');
const matching = ref(true);

const countdownText = ref('');
let clockTimer: ReturnType<typeof setInterval> | null = null;

function updateCountdown(): void {
  const now = Date.now();
  const start = Date.parse('2026-12-03T00:00:00+08:00');
  const end = Date.parse('2026-12-07T00:00:00+08:00');
  if (now < start) {
    countdownText.value = '2026 年 12 月 3 日 00:00（北京时间）开放报名';
    return;
  }
  const remain = end - now;
  if (remain <= 0) {
    countdownText.value = '报名窗口已于 2026-12-07 00:00（北京时间）截止';
    return;
  }
  const days = Math.floor(remain / 86_400_000);
  const hours = Math.floor((remain % 86_400_000) / 3_600_000);
  const mins = Math.floor((remain % 3_600_000) / 60_000);
  countdownText.value = `距离报名截止还剩 ${days} 天 ${hours} 小时 ${mins} 分钟`;
}

const isStaff = computed(() => auth.user?.role === 'admin' || auth.user?.role === 'judge');
const formVisible = computed(() => Boolean(auth.user && !isStaff.value && state.value?.editable));

const stepStates = computed(() => {
  const logged = Boolean(auth.user);
  const reg = state.value?.registration;
  const authState = logged ? 'done' : 'current';
  const signupState = reg ? 'done' : logged && !isStaff.value ? 'current' : 'pending';
  const reviewState =
    reg?.status === 'approved' || isStaff.value ? 'done' : reg ? 'current' : 'pending';
  const playState =
    reg?.status === 'approved' || isStaff.value ? 'current' : 'pending';
  return [
    { label: '1. 登录账号', state: authState },
    { label: '2. 提交报名', state: signupState },
    { label: '3. 主办审核', state: reviewState },
    { label: '4. 进入工作台', state: playState },
  ];
});

const receiptMeta = computed(() => {
  const reg = state.value?.registration;
  if (!reg) return null;
  if (reg.status === 'approved') {
    return {
      label: '审核通过',
      tips: [
        '你的参赛资格已确认！',
        '前往「赛事工作台」即可查看出生点、预选移动格位与提交设计稿。',
      ],
    };
  }
  if (reg.status === 'rejected') {
    return {
      label: '未通过审核',
      tips: ['该报名未通过审核，请在赛事 QQ 群 1124170009 联系主办核实原因。'],
    };
  }
  return {
    label: '待主办审核',
    tips: [
      '报名信息已记录，请耐心等待主办审核。',
      '双人/三人队队长可前往「我的队伍」按 UID 邀请队友，或发布到「组队大厅」。',
      '审核通过后即可进入「赛事工作台」参与比赛。',
    ],
  };
});

async function loadState(resetForm = false): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    const res = await platformApi.getRegistration();
    state.value = res;
    if ((resetForm || !formLoaded.value) && res.registration) {
      teamSize.value = (['单人', '双人', '三人'].includes(res.registration.team)
        ? res.registration.team
        : '单人') as '单人' | '双人' | '三人';
      selectedOperator.value = res.registration.operator || '威龙';
      teamName.value = res.team?.name ?? '';
      matching.value = res.team ? res.team.matching : true;
      formLoaded.value = true;
    } else if (resetForm && !res.registration) {
      teamName.value = '';
      teamSize.value = '单人';
      selectedOperator.value = '威龙';
      matching.value = true;
      formLoaded.value = false;
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '读取报名状态失败。';
  } finally {
    loading.value = false;
  }
}

async function handleSubmit(): Promise<void> {
  saving.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.saveRegistration({
      team: teamSize.value,
      operator: selectedOperator.value,
      teamName: teamName.value.trim() || undefined,
      matching: teamSize.value === '单人' ? false : matching.value,
    });
    statusMessage.value = state.value?.registration ? '报名修改已保存。' : '报名提交成功！';
    await loadState(true);
    await auth.refreshSession();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '提交报名失败。';
  } finally {
    saving.value = false;
  }
}

async function handleCancelSignup(): Promise<void> {
  const id = state.value?.registration?.id;
  if (!id) return;
  cancelling.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await platformApi.cancelRegistration(id);
    confirmCancel.value = false;
    statusMessage.value = '报名已取消，你可以重新报名或接受其他队伍邀请。';
    await loadState(true);
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '取消报名失败。';
  } finally {
    cancelling.value = false;
  }
}

onMounted(() => {
  updateCountdown();
  clockTimer = setInterval(updateCountdown, 30_000);
  void loadState();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
});
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <!-- 顶部窗口与流程指示 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="flex items-center gap-2">
            <ClipboardCheck class="size-5 text-accent" />
            <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">赛事报名</h2>
            <AppBadge
              :variant="state?.phase === 'open' ? 'accent' : 'neutral'"
              :label="state?.phase === 'open' ? '报名开放中' : state?.phase === 'upcoming' ? '尚未开放' : state?.phase === 'closed' ? '报名已截止' : '检测中'"
            />
          </div>
          <p class="m-0 mt-1 text-[length:var(--text-xs)] text-ink-2">{{ countdownText }}</p>
        </div>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="loadState()">
          <RefreshCw class="size-4" />
          <span>刷新状态</span>
        </AppButton>
      </div>

      <!-- 4 步进度条 -->
      <div class="grid grid-cols-2 gap-[var(--space-1)] sm:grid-cols-4">
        <div
          v-for="step in stepStates"
          :key="step.label"
          class="rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[length:var(--text-xs)] font-medium"
          :class="
            step.state === 'done'
              ? 'border-accent bg-accent-soft text-accent'
              : step.state === 'current'
                ? 'border-accent bg-surface text-ink-1'
                : 'border-line bg-canvas text-ink-3'
          "
        >
          {{ step.label }}
        </div>
      </div>
    </section>

    <div
      v-if="errorText"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
    >
      {{ errorText }}
    </div>
    <div
      v-if="statusMessage"
      class="rounded-[var(--radius-md)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1"
      data-testid="signup-status-banner"
    >
      {{ statusMessage }}
    </div>

    <!-- 主办 / 评委提示 -->
    <section
      v-if="isStaff"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]"
    >
      <div class="flex items-center gap-2">
        <ShieldAlert class="size-5 text-accent" />
        <span class="font-semibold text-[length:var(--text-md)] text-ink-1">
          当前身份：{{ ROLE_LABELS[auth.user?.role ?? 'member'] }}
        </span>
      </div>
      <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
        主办与评委账号不参与选手报名，可直接进入「赛事工作台」管理比赛、审核名单或评阅作品。
      </p>
      <AppButton size="sm" @click="emit('navigate', 'workstation')">进入赛事工作台</AppButton>
    </section>

    <!-- 已报名回执 -->
    <section
      v-if="state?.registration && receiptMeta"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-2)]"
      data-testid="signup-receipt-card"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="text-[length:var(--text-xs)] text-ink-3">报名编号</div>
          <div class="text-[length:var(--text-lg)] font-bold text-ink-1 font-[family-name:var(--font-mono)]">
            #{{ state.registration.id }} · {{ state.registration.team }} · {{ state.registration.operator }}
          </div>
        </div>
        <AppBadge
          :variant="state.registration.status === 'approved' ? 'accent' : 'neutral'"
          :label="receiptMeta.label"
        />
      </div>

      <ol class="m-0 space-y-1 pl-5 text-[length:var(--text-sm)] text-ink-2">
        <li v-for="(tip, idx) in receiptMeta.tips" :key="idx">{{ tip }}</li>
      </ol>

      <div class="flex flex-wrap items-center gap-[var(--space-1)]">
        <AppButton
          v-if="state.team"
          variant="secondary"
          size="sm"
          data-testid="signup-go-team-btn"
          @click="emit('navigate', 'team')"
        >
          查看队伍「{{ state.team.name }}」{{ state.team.matching ? ' · 匹配中' : '' }}
        </AppButton>
        <AppButton
          v-if="state.registration.status === 'approved'"
          size="sm"
          @click="emit('navigate', 'workstation')"
        >
          进入赛事工作台
        </AppButton>
        <template v-if="state.canCancel">
          <AppButton
            v-if="!confirmCancel"
            variant="danger"
            size="sm"
            data-testid="signup-cancel-btn"
            @click="confirmCancel = true"
          >
            取消报名
          </AppButton>
          <div v-else class="flex items-center gap-1.5">
            <AppButton
              variant="danger"
              size="sm"
              :loading="cancelling"
              data-testid="signup-cancel-confirm-btn"
              @click="handleCancelSignup"
            >
              确认取消报名
            </AppButton>
            <AppButton variant="ghost" size="sm" @click="confirmCancel = false">保留</AppButton>
          </div>
        </template>
      </div>
    </section>

    <!-- 非可编辑状态说明 -->
    <section
      v-else-if="state && !isStaff && !state.editable"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-2"
    >
      <template v-if="state.team && !state.team.captain">
        你当前已在队伍「{{ state.team.name }}」中，由队长统一修改队伍报名配置；可前往「我的队伍」切换你的干员或调整入队设置。
      </template>
      <template v-else-if="state.phase === 'upcoming'">
        2026 年 12 月 3 日 00:00（北京时间）开放报名，届时刷新即可提交。
      </template>
      <template v-else>
        当前处于非可编辑阶段（报名已截止或赛事已开赛），无法新建或修改报名信息。
      </template>
    </section>

    <!-- 报名表单 -->
    <section
      v-if="formVisible"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]"
    >
      <form class="space-y-[var(--space-2)]" @submit.prevent="handleSubmit">
        <div class="space-y-1">
          <span class="block text-[length:var(--text-sm)] font-semibold text-ink-1">队伍名称</span>
          <span class="block text-[length:var(--text-xs)] text-ink-3">1–32 字，留空则默认使用你的平台昵称。</span>
          <input
            v-model="teamName"
            type="text"
            maxlength="32"
            placeholder="留空使用平台昵称"
            data-testid="signup-team-name-input"
            class="h-10 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
        </div>

        <div class="space-y-1">
          <span class="block text-[length:var(--text-sm)] font-semibold text-ink-1">队伍人数</span>
          <div class="grid gap-[var(--space-1)] sm:grid-cols-3">
            <button
              v-for="item in TEAM_SIZES"
              :key="item.value"
              type="button"
              :data-testid="`signup-size-${item.value}`"
              class="flex flex-col items-start rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-colors cursor-pointer"
              :class="
                teamSize === item.value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
              "
              @click="teamSize = item.value"
            >
              <span class="font-semibold text-[length:var(--text-sm)]">{{ item.value }}</span>
              <span class="text-[length:var(--text-xs)] text-ink-3">{{ item.desc }}</span>
            </button>
          </div>
        </div>

        <div class="space-y-1">
          <span class="block text-[length:var(--text-sm)] font-semibold text-ink-1">选择干员（开赛后锁定，队内不可重复）</span>
          <div class="grid gap-[var(--space-1)] sm:grid-cols-2 lg:grid-cols-4">
            <button
              v-for="op in OPERATORS"
              :key="op.name"
              type="button"
              :data-testid="`signup-op-${op.name}`"
              class="flex items-center gap-2 rounded-[var(--radius-sm)] border p-2 text-left transition-colors cursor-pointer"
              :class="
                selectedOperator === op.name
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line bg-canvas text-ink-1 hover:bg-subtle'
              "
              @click="selectedOperator = op.name"
            >
              <span
                class="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] font-bold text-[length:var(--text-sm)]"
                :class="selectedOperator === op.name ? 'bg-accent text-accent-ink' : 'bg-subtle text-ink-1'"
              >
                {{ op.glyph }}
              </span>
              <div class="min-w-0">
                <div class="font-semibold text-[length:var(--text-sm)]">{{ op.name }}</div>
                <div class="truncate text-[length:var(--text-xs)] text-ink-3">{{ op.desc }}</div>
              </div>
            </button>
          </div>
        </div>

        <div v-if="teamSize !== '单人'" class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] space-y-1.5">
          <label class="flex cursor-pointer items-center gap-2 text-[length:var(--text-sm)] text-ink-1">
            <input v-model="matching" type="checkbox" class="size-4 accent-accent" />
            <span>允许随机匹配（关闭后可在「我的队伍」按 UID 邀请或发布招募）</span>
          </label>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
            提交报名后，双人/三人队队长可前往「我的队伍」邀请好友，或在「组队大厅」发布招募。
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-[var(--space-1)]">
          <AppButton type="submit" :loading="saving" data-testid="signup-submit-btn">
            {{ state?.registration ? '保存报名修改' : '提交报名' }}
          </AppButton>
        </div>
      </form>
    </section>
  </div>
</template>
