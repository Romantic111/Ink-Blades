<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  ArrowRightLeft,
  Check,
  LogOut,
  RefreshCw,
  Shield,
  Shuffle,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { ContestTeam, TeamInvitation } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';

const OPERATORS = ['威龙', '骇爪', '乌鲁鲁', '蜂医'] as const;

const auth = useAuthStore();
const loading = ref(false);
const busy = ref(false);
const editable = ref(false);
const team = ref<ContestTeam | null>(null);
const invitations = ref<TeamInvitation[]>([]);
const statusMessage = ref('');
const errorText = ref('');

const selectedOperator = ref<string>(OPERATORS[0]);
const inviteUids = ref<string[]>(['', '']);
const inviteOperators = reactive<Record<number, string>>({});
const confirmTransferUid = ref<number | null>(null);
const confirmRemoveUid = ref<number | null>(null);
const confirmLeaveOrDisband = ref(false);
const confirmMatch = ref(false);

const myMember = computed(() =>
  team.value?.members.find((m) => m.uid === auth.user?.uid) ?? null
);

const takenOperators = computed(() => {
  const set = new Set<string>();
  if (!team.value || !auth.user) return set;
  for (const m of team.value.members) {
    if (m.uid !== auth.user.uid) set.add(m.operator);
  }
  return set;
});

const emptySlots = computed(() => {
  if (!team.value) return 0;
  return Math.max(0, team.value.size - team.value.members.length);
});

function resetConfirmStates(): void {
  confirmTransferUid.value = null;
  confirmRemoveUid.value = null;
  confirmLeaveOrDisband.value = false;
  confirmMatch.value = false;
}

/** 从真实接口加载我的队伍与待处理邀请 */
async function loadTeam(): Promise<void> {
  loading.value = true;
  errorText.value = '';
  try {
    const res = await platformApi.getMyTeam();
    editable.value = res.editable;
    team.value = res.team;
    invitations.value = res.invitations;
    if (res.team && auth.user) {
      const mine = res.team.members.find((m) => m.uid === auth.user?.uid);
      if (mine) selectedOperator.value = mine.operator;
      const slots = Math.max(0, res.team.size - res.team.members.length);
      inviteUids.value = Array.from({ length: slots }, (_, idx) => inviteUids.value[idx] ?? '');
    }
    for (const inv of res.invitations) {
      if (!inviteOperators[inv.id]) {
        inviteOperators[inv.id] = OPERATORS[0];
      }
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '加载队伍信息失败。';
  } finally {
    loading.value = false;
  }
}

async function runAction(
  fn: () => Promise<unknown>,
  okMsg: string
): Promise<void> {
  busy.value = true;
  errorText.value = '';
  statusMessage.value = '';
  try {
    await fn();
    resetConfirmStates();
    await loadTeam();
    statusMessage.value = okMsg;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '操作失败，请稍后重试。';
  } finally {
    busy.value = false;
  }
}

async function handleTransferCaptain(targetUid: number): Promise<void> {
  if (!team.value) return;
  if (confirmTransferUid.value !== targetUid) {
    resetConfirmStates();
    confirmTransferUid.value = targetUid;
    return;
  }
  const currentTeamId = team.value.id;
  await runAction(
    () => platformApi.teamAction({ action: 'transfer', team: currentTeamId, uid: targetUid }),
    '已转让队长。'
  );
}

async function handleRemoveMember(targetUid: number): Promise<void> {
  if (confirmRemoveUid.value !== targetUid) {
    resetConfirmStates();
    confirmRemoveUid.value = targetUid;
    return;
  }
  await runAction(
    () => platformApi.teamAction({ action: 'remove', uid: targetUid }),
    '已将该成员移出队伍。'
  );
}

async function handleLeaveOrDisband(): Promise<void> {
  if (!team.value) return;
  if (!confirmLeaveOrDisband.value) {
    resetConfirmStates();
    confirmLeaveOrDisband.value = true;
    return;
  }
  const soloCaptain = team.value.captain && team.value.members.length === 1;
  const currentTeamId = team.value.id;
  await runAction(
    () => platformApi.teamAction({ action: soloCaptain ? 'disband' : 'leave', team: currentTeamId }),
    soloCaptain ? '已解散并退出队伍。' : '已退出队伍。'
  );
}

async function handleSaveOperator(): Promise<void> {
  await runAction(
    () => platformApi.teamAction({ action: 'operator', operator: selectedOperator.value }),
    '参赛干员已更新。'
  );
}

async function handleSendInvites(): Promise<void> {
  const uids = inviteUids.value.map((v) => v.trim()).filter(Boolean);
  if (!uids.length) {
    errorText.value = '请至少填写一位队友的平台 UID。';
    return;
  }
  await runAction(
    async () => {
      await platformApi.teamAction({ action: 'invite', uids });
      inviteUids.value = inviteUids.value.map(() => '');
    },
    '入队邀请已发送。'
  );
}

async function handleEnableMatch(): Promise<void> {
  if (!confirmMatch.value) {
    resetConfirmStates();
    confirmMatch.value = true;
    return;
  }
  await runAction(
    () => platformApi.teamAction({ action: 'match' }),
    '已开启随机匹配。'
  );
}

async function handleAcceptInvitation(teamId: number): Promise<void> {
  const op = inviteOperators[teamId] || OPERATORS[0];
  await runAction(
    () => platformApi.teamAction({ action: 'accept', team: teamId, operator: op }),
    '已加入队伍。'
  );
}

async function handleDeclineInvitation(teamId: number): Promise<void> {
  await runAction(
    () => platformApi.teamAction({ action: 'decline', team: teamId }),
    '已拒绝该邀请。'
  );
}

onMounted(() => {
  void loadTeam();
});

defineExpose({ loadTeam });
</script>

<template>
  <div class="space-y-[var(--space-2)]" data-testid="me-team-panel">
    <p
      v-if="errorText"
      class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
      data-testid="team-error-msg"
    >
      {{ errorText }}
    </p>
    <p
      v-if="statusMessage"
      class="m-0 rounded-[var(--radius-sm)] border border-line bg-surface p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
      data-testid="team-status-msg"
    >
      {{ statusMessage }}
    </p>

    <!-- 1. 当前队伍概览 -->
    <section
      v-if="loading && !team && !invitations.length"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
    >
      正在加载我的队伍...
    </section>

    <section
      v-else-if="!team"
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-1)]"
      data-testid="team-empty-card"
    >
      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-md)] font-semibold text-ink-1">
          <Users class="size-4 text-accent" />
          <span>尚未加入队伍</span>
        </h3>
        <AppButton variant="ghost" size="sm" :loading="loading" @click="loadTeam()">
          <RefreshCw class="size-4" />
        </AppButton>
      </div>
      <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
        你可以在官网赛事报名入口创建自己的队伍，或在下方接受其他队长的入队邀请。
      </p>
    </section>

    <section
      v-else
      class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-2)]"
      data-testid="team-active-card"
    >
      <div class="flex flex-wrap items-center justify-between gap-[var(--space-1)]">
        <div class="flex flex-wrap items-center gap-1.5">
          <Shield class="size-4 text-accent" />
          <h3 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
            {{ team.name }}
          </h3>
          <AppBadge variant="neutral" :label="`${team.members.length} / ${team.size} 人`" />
          <AppBadge v-if="team.matching" variant="accent" label="随机匹配中" />
        </div>

        <AppButton variant="ghost" size="sm" :loading="loading" aria-label="刷新队伍" @click="loadTeam()">
          <RefreshCw class="size-4" />
        </AppButton>
      </div>

      <!-- 成员列表 -->
      <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-sm)] border border-line bg-canvas">
        <div
          v-for="member in team.members"
          :key="member.uid"
          class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-2)] py-[var(--space-2)]"
          :data-testid="`team-member-row-${member.uid}`"
        >
          <div class="min-w-0 space-y-0.5">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-semibold text-[length:var(--text-base)] text-ink-1">{{ member.nickname }}</span>
              <AppBadge variant="neutral" :label="member.operator" />
              <AppBadge v-if="member.captain" variant="accent" label="队长" />
            </div>
            <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
              UID {{ member.uid }}
            </div>
          </div>

          <div v-if="editable && team.captain && !member.captain" class="flex flex-wrap items-center gap-1.5">
            <AppButton
              v-if="confirmTransferUid === member.uid"
              variant="secondary"
              size="sm"
              :disabled="busy"
              @click="confirmTransferUid = null"
            >
              取消
            </AppButton>
            <AppButton
              :variant="confirmTransferUid === member.uid ? 'primary' : 'secondary'"
              size="sm"
              :loading="busy"
              :data-testid="`team-transfer-btn-${member.uid}`"
              @click="handleTransferCaptain(member.uid)"
            >
              <ArrowRightLeft class="size-3.5" />
              <span>{{ confirmTransferUid === member.uid ? '确认转让' : '转让队长' }}</span>
            </AppButton>

            <AppButton
              v-if="confirmRemoveUid === member.uid"
              variant="secondary"
              size="sm"
              :disabled="busy"
              @click="confirmRemoveUid = null"
            >
              取消
            </AppButton>
            <AppButton
              :variant="confirmRemoveUid === member.uid ? 'danger' : 'ghost'"
              size="sm"
              :loading="busy"
              :data-testid="`team-remove-btn-${member.uid}`"
              @click="handleRemoveMember(member.uid)"
            >
              <UserMinus class="size-3.5" />
              <span>{{ confirmRemoveUid === member.uid ? '确认移出' : '移出队伍' }}</span>
            </AppButton>
          </div>
        </div>
      </div>

      <!-- 退队 / 解散控制（与网页 community.js 完全对齐） -->
      <div v-if="editable" class="flex flex-wrap items-center justify-between gap-2 pt-[var(--space-half)]">
        <div v-if="!team.captain || team.members.length === 1" class="flex flex-wrap items-center gap-1.5">
          <AppButton
            v-if="confirmLeaveOrDisband"
            variant="secondary"
            size="sm"
            :disabled="busy"
            @click="confirmLeaveOrDisband = false"
          >
            取消
          </AppButton>
          <AppButton
            variant="danger"
            size="sm"
            :loading="busy"
            :data-testid="team.captain ? 'team-disband-btn' : 'team-leave-btn'"
            @click="handleLeaveOrDisband"
          >
            <LogOut class="size-3.5" />
            <span>
              <template v-if="team.captain">
                {{ confirmLeaveOrDisband ? '确认解散' : '解散并退出队伍' }}
              </template>
              <template v-else>
                {{ confirmLeaveOrDisband ? '确认退出' : '退出队伍' }}
              </template>
            </span>
          </AppButton>
        </div>
        <p
          v-else
          class="m-0 text-[length:var(--text-xs)] text-ink-3"
          data-testid="team-captain-leave-hint"
        >
          队长如需退出，请先将队长转让给一位队友。
        </p>

        <!-- 切换我的参赛干员 -->
        <div v-if="myMember" class="flex flex-wrap items-center gap-1.5">
          <select
            v-model="selectedOperator"
            aria-label="我的参赛干员"
            data-testid="team-operator-select"
            class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
          >
            <option v-for="op in OPERATORS" :key="op" :value="op">
              {{ takenOperators.has(op) ? `${op}（已被队友选用）` : op }}
            </option>
          </select>
          <AppButton size="sm" variant="secondary" :loading="busy" @click="handleSaveOperator">
            保存干员
          </AppButton>
        </div>
      </div>

      <!-- 已发出邀请 -->
      <div v-if="team.outgoing.length" class="space-y-1 border-t border-line pt-[var(--space-2)]">
        <div class="text-[length:var(--text-xs)] text-ink-3">已发出、等待接受的邀请</div>
        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="out in team.outgoing"
            :key="out.uid"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5 text-[length:var(--text-xs)] text-ink-2 font-[family-name:var(--font-mono)]"
          >
            {{ out.nickname }} · UID {{ out.uid }}
          </span>
        </div>
      </div>

      <!-- 队长邀请队友与随机匹配 -->
      <div
        v-if="editable && team.captain && emptySlots > 0"
        class="space-y-[var(--space-1)] border-t border-line pt-[var(--space-2)]"
      >
        <div class="text-[length:var(--text-xs)] font-semibold text-ink-2">
          邀请队友（空位 {{ emptySlots }} 人）
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <input
            v-for="idx in emptySlots"
            :key="idx"
            v-model="inviteUids[idx - 1]"
            type="text"
            inputmode="numeric"
            :placeholder="`队友 ${idx} UID（4–14位）`"
            class="h-8 w-44 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <AppButton size="sm" :loading="busy" @click="handleSendInvites">
            <UserPlus class="size-3.5" />
            <span>发送入队邀请</span>
          </AppButton>
          <AppButton
            v-if="!team.matching"
            variant="secondary"
            size="sm"
            :loading="busy"
            @click="handleEnableMatch"
          >
            <Shuffle class="size-3.5" />
            <span>{{ confirmMatch ? '确认开启匹配' : '开启随机匹配' }}</span>
          </AppButton>
        </div>
      </div>
    </section>

    <!-- 2. 收到的队伍邀请 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-1)]">
      <div class="flex items-center justify-between">
        <h3 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
          收到的队伍邀请
        </h3>
        <AppBadge :variant="invitations.length ? 'accent' : 'neutral'" :label="String(invitations.length)" />
      </div>

      <p v-if="!invitations.length" class="m-0 text-[length:var(--text-sm)] text-ink-3">
        暂无待处理的队伍邀请。
      </p>

      <div v-else class="space-y-[var(--space-1)]">
        <div
          v-for="inv in invitations"
          :key="inv.id"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]"
          :data-testid="`team-invite-card-${inv.id}`"
        >
          <p class="m-0 text-[length:var(--text-sm)] text-ink-1">
            <strong>{{ inv.nickname }}</strong> 邀请你加入队伍「{{ inv.name }}」
          </p>

          <div v-if="editable" class="flex flex-wrap items-center gap-1.5">
            <template v-if="!team">
              <select
                v-model="inviteOperators[inv.id]"
                aria-label="接受邀请时选择干员"
                class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
              >
                <option v-for="op in OPERATORS" :key="op" :value="op">{{ op }}</option>
              </select>
              <AppButton size="sm" :loading="busy" @click="handleAcceptInvitation(inv.id)">
                <Check class="size-3.5" />
                <span>接受邀请</span>
              </AppButton>
            </template>
            <span v-else class="text-[length:var(--text-xs)] text-ink-3">
              已有所属队伍，无法同时加入
            </span>
            <AppButton variant="danger" size="sm" :loading="busy" @click="handleDeclineInvitation(inv.id)">
              <X class="size-3.5" />
              <span>拒绝</span>
            </AppButton>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
