<script setup lang="ts">
/**
 * 账号安全设置卡片：自助修改密码、查看在线设备并一键下线其他设备
 */
import { onMounted, ref } from 'vue';
import { Check, Copy, Download, KeyRound, Laptop, LogOut, RefreshCw, ShieldCheck, Smartphone } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { AccountSessionItem, RecoveryCodeStatus } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';

const currentPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const revokeOthersOnPwd = ref(true);
const pwdBusy = ref(false);
const pwdMessage = ref('');
const pwdError = ref('');

const sessions = ref<AccountSessionItem[]>([]);
const sessionsLoading = ref(false);
const revokeBusyDigest = ref<string | null>(null);
const revokeAllBusy = ref(false);
const sessionNotice = ref('');

const recoveryStatus = ref<RecoveryCodeStatus | null>(null);
const recoveryLoading = ref(false);
const recoveryBusy = ref(false);
const freshRecoveryCode = ref('');
const recoveryCopied = ref(false);
const recoveryError = ref('');

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function loadSessions(): Promise<void> {
  sessionsLoading.value = true;
  sessionNotice.value = '';
  try {
    const res = await platformApi.getAccountSessions();
    sessions.value = res.sessions;
  } catch (err) {
    sessionNotice.value = err instanceof Error ? err.message : '加载登录设备列表失败。';
  } finally {
    sessionsLoading.value = false;
  }
}

async function handleChangePassword(): Promise<void> {
  pwdError.value = '';
  pwdMessage.value = '';
  if (!currentPassword.value || !newPassword.value) {
    pwdError.value = '请填写当前密码与新密码。';
    return;
  }
  if (newPassword.value.length < 8 || newPassword.value.length > 128) {
    pwdError.value = '新密码长度需在 8–128 位之间。';
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    pwdError.value = '两次输入的新密码不一致。';
    return;
  }
  pwdBusy.value = true;
  try {
    const res = await platformApi.changePassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      revokeOthers: revokeOthersOnPwd.value,
    });
    currentPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
    pwdMessage.value =
      res.revokedCount > 0
        ? `密码修改成功，已同时下线 ${res.revokedCount} 台其他设备。`
        : '密码修改成功，下次请使用新密码登录。';
    await loadSessions();
  } catch (err) {
    pwdError.value = err instanceof Error ? err.message : '修改密码失败。';
  } finally {
    pwdBusy.value = false;
  }
}

async function handleRevokeOne(digest: string): Promise<void> {
  revokeBusyDigest.value = digest;
  sessionNotice.value = '';
  try {
    await platformApi.revokeAccountSession({ digest });
    sessions.value = sessions.value.filter((s) => s.digest !== digest);
    sessionNotice.value = '已强制下线该设备。';
  } catch (err) {
    sessionNotice.value = err instanceof Error ? err.message : '下线设备失败。';
  } finally {
    revokeBusyDigest.value = null;
  }
}

async function handleRevokeOthers(): Promise<void> {
  revokeAllBusy.value = true;
  sessionNotice.value = '';
  try {
    const res = await platformApi.revokeAccountSession({ others: true });
    const count = Number((res as { revokedCount?: number }).revokedCount || 0);
    await loadSessions();
    sessionNotice.value = count > 0 ? `已下线 ${count} 台其他设备。` : '当前没有其他在线设备。';
  } catch (err) {
    sessionNotice.value = err instanceof Error ? err.message : '下线其他设备失败。';
  } finally {
    revokeAllBusy.value = false;
  }
}

async function loadRecoveryStatus(): Promise<void> {
  recoveryLoading.value = true;
  recoveryError.value = '';
  try {
    recoveryStatus.value = await platformApi.getRecoveryCodeStatus();
  } catch (err) {
    recoveryError.value = err instanceof Error ? err.message : '加载恢复码状态失败。';
  } finally {
    recoveryLoading.value = false;
  }
}

async function handleGenerateRecoveryCode(): Promise<void> {
  recoveryBusy.value = true;
  recoveryError.value = '';
  recoveryCopied.value = false;
  try {
    const res = await platformApi.generateRecoveryCode();
    freshRecoveryCode.value = res.code;
    recoveryStatus.value = {
      enabled: true,
      hint: res.hint,
      createdAt: recoveryStatus.value?.createdAt ?? res.rotatedAt,
      rotatedAt: res.rotatedAt,
    };
  } catch (err) {
    recoveryError.value = err instanceof Error ? err.message : '生成恢复码失败。';
  } finally {
    recoveryBusy.value = false;
  }
}

async function copyRecoveryCode(): Promise<void> {
  if (!freshRecoveryCode.value) return;
  try {
    await navigator.clipboard?.writeText(freshRecoveryCode.value);
    recoveryCopied.value = true;
  } catch {
    recoveryError.value = '自动复制失败，请手动选中恢复码复制保存。';
  }
}

function downloadRecoveryCode(): void {
  if (!freshRecoveryCode.value) return;
  const text = [
    'Ink & Blades 一次性账号恢复码（请离线妥善保存，切勿泄露给他人）',
    '',
    `恢复码：${freshRecoveryCode.value}`,
    `生成时间：${new Date().toLocaleString('zh-CN')}`,
    '',
    '使用说明：忘记密码时可在登录页点击「忘记密码」凭 QQ 号与恢复码重置密码；每次使用后将自动作废并换发新的恢复码。',
  ].join('\r\n');
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ink-blades-recovery-code.txt';
  link.click();
  URL.revokeObjectURL(url);
}

onMounted(() => {
  void Promise.all([loadSessions(), loadRecoveryStatus()]);
});
</script>

<template>
  <div class="space-y-[var(--space-3)]" data-testid="account-security-section">
    <!-- 自助修改密码 -->
    <section class="space-y-1.5">
      <h3 class="m-0 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">账号密码与安全</h3>
      <form
        class="space-y-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]"
        data-testid="settings-change-password-form"
        @submit.prevent="handleChangePassword"
      >
        <div class="flex items-center gap-2 text-[length:var(--text-sm)] font-semibold text-ink-1">
          <KeyRound class="size-4 text-accent" />
          <span>修改登录密码</span>
        </div>

        <div class="grid gap-[var(--space-2)] sm:grid-cols-3">
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">当前密码</span>
            <input
              v-model="currentPassword"
              type="password"
              autocomplete="current-password"
              placeholder="输入当前密码"
              data-testid="settings-current-password"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">新密码（8 位以上）</span>
            <input
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
              placeholder="输入新密码"
              data-testid="settings-new-password"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">确认新密码</span>
            <input
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              placeholder="再次输入新密码"
              data-testid="settings-confirm-password"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="inline-flex cursor-pointer items-center gap-2 text-[length:var(--text-xs)] text-ink-2">
            <input v-model="revokeOthersOnPwd" type="checkbox" class="accent-accent" />
            <span>改密后自动下线其他已登录设备</span>
          </label>
          <AppButton type="submit" size="sm" :loading="pwdBusy" data-testid="settings-save-password-btn">
            <ShieldCheck class="size-3.5" />
            <span>保存新密码</span>
          </AppButton>
        </div>

        <p v-if="pwdError" class="m-0 text-[length:var(--text-xs)] text-accent" data-testid="settings-pwd-error">
          {{ pwdError }}
        </p>
        <p v-if="pwdMessage" class="m-0 text-[length:var(--text-xs)] text-accent" data-testid="settings-pwd-success">
          {{ pwdMessage }}
        </p>
      </form>
    </section>

    <!-- 账号恢复码（免手机/邮箱自助找回密码） -->
    <section class="space-y-1.5" data-testid="settings-recovery-code-section">
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">账号恢复码（免手机/邮箱找回）</h3>
        <AppBadge
          :variant="recoveryStatus?.enabled ? 'accent' : 'neutral'"
          :label="recoveryLoading ? '检查中...' : recoveryStatus?.enabled ? `已启用 ${recoveryStatus.hint}` : '尚未生成'"
        />
      </div>

      <div class="space-y-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="space-y-0.5 text-[length:var(--text-xs)] text-ink-2">
            <p class="m-0 text-[length:var(--text-sm)] font-medium text-ink-1">一次性账号恢复码</p>
            <p class="m-0">忘记密码时可在登录页自助重设密码；每次使用后会自动轮换新恢复码，旧码立即失效。</p>
          </div>
          <AppButton
            size="sm"
            variant="secondary"
            :loading="recoveryBusy"
            data-testid="settings-generate-recovery-btn"
            @click="handleGenerateRecoveryCode"
          >
            <KeyRound class="size-3.5" />
            <span>{{ recoveryStatus?.enabled ? '重新生成恢复码' : '生成账号恢复码' }}</span>
          </AppButton>
        </div>

        <div
          v-if="freshRecoveryCode"
          class="space-y-2 rounded-[var(--radius-sm)] border border-accent bg-canvas p-[var(--space-2)]"
          data-testid="settings-recovery-code-box"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <code
              class="select-all font-mono text-[length:var(--text-sm)] font-bold tracking-wider text-ink-1"
              data-testid="settings-recovery-code-value"
            >
              {{ freshRecoveryCode }}
            </code>
            <div class="flex items-center gap-1.5">
              <AppButton variant="ghost" size="sm" data-testid="settings-copy-recovery-btn" @click="copyRecoveryCode">
                <Check v-if="recoveryCopied" class="size-3.5 text-accent" />
                <Copy v-else class="size-3.5" />
                <span>{{ recoveryCopied ? '已复制' : '复制' }}</span>
              </AppButton>
              <AppButton variant="ghost" size="sm" @click="downloadRecoveryCode">
                <Download class="size-3.5" />
                <span>保存 txt</span>
              </AppButton>
            </div>
          </div>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
            仅本次明文展示，请立即复制或下载保存到本地备忘；刷新页面后将只保留脱敏提示。
          </p>
        </div>

        <p v-if="recoveryError" class="m-0 text-[length:var(--text-xs)] text-accent">
          {{ recoveryError }}
        </p>
      </div>
    </section>

    <!-- 登录设备管理 -->
    <section class="space-y-1.5">
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">
          已登录设备（{{ sessions.length }}）
        </h3>
        <div class="flex items-center gap-1.5">
          <AppButton variant="ghost" size="sm" :loading="sessionsLoading" @click="loadSessions">
            <RefreshCw class="size-3.5" />
            <span>刷新</span>
          </AppButton>
          <AppButton
            v-if="sessions.filter((s) => !s.isCurrent).length > 0"
            variant="secondary"
            size="sm"
            :loading="revokeAllBusy"
            data-testid="settings-revoke-other-sessions-btn"
            @click="handleRevokeOthers"
          >
            <LogOut class="size-3.5" />
            <span>下线其他设备</span>
          </AppButton>
        </div>
      </div>

      <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface" data-testid="settings-sessions-list">
        <div v-if="!sessions.length && sessionsLoading" class="p-[var(--space-2)]">
          <ShimmerSkeleton variant="rows" :count="2" compact label="正在加载登录设备" />
        </div>
        <div
          v-else-if="!sessions.length"
          class="px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3"
        >
          暂无活跃登录会话
        </div>
        <div
          v-for="sess in sessions"
          :key="sess.digest"
          class="flex flex-wrap items-center justify-between gap-3 px-[var(--space-3)] py-[var(--space-2)]"
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <Smartphone v-if="sess.platform === 'android'" class="size-4 shrink-0 text-accent" />
            <Laptop v-else class="size-4 shrink-0 text-ink-2" />
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="truncate text-[length:var(--text-sm)] font-medium text-ink-1">
                  {{ sess.deviceLabel }}
                </span>
                <AppBadge v-if="sess.isCurrent" variant="accent" label="当前设备" />
              </div>
              <div class="text-[length:var(--text-xs)] text-ink-3">
                最近活跃：{{ formatTime(sess.lastSeenAt) }}
                <template v-if="sess.ip"> · {{ sess.ip }}</template>
              </div>
            </div>
          </div>

          <AppButton
            v-if="!sess.isCurrent"
            variant="ghost"
            size="sm"
            :loading="revokeBusyDigest === sess.digest"
            :data-testid="`settings-revoke-session-${sess.digest.slice(0, 8)}`"
            @click="handleRevokeOne(sess.digest)"
          >
            下线
          </AppButton>
        </div>
      </div>
      <p v-if="sessionNotice" class="m-0 px-1 text-[length:var(--text-xs)] text-accent">
        {{ sessionNotice }}
      </p>
    </section>
  </div>
</template>
