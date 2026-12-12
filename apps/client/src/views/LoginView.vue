<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { Check, Copy, Download, Monitor, Plus, Server, Smartphone, X } from 'lucide-vue-next';
import { setDesktopWindowMode } from '@/adapters/desktop';
import { checkDesktopAccount, DuplicateDesktopLogin, focusExistingDesktopAccount } from '@/adapters/desktopSession';
import { DEFAULT_SERVER_URL, setApiBaseUrl } from '@/adapters/http';
import { isTauri } from '@/adapters/runtime';
import PixelToggle from '@/components/leibox/pixel-toggle/PixelToggle.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import { platformApi } from '@/api/client';
import { loginInputSchema, registerInputSchema } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { useUpdaterStore } from '@/stores/updater';

const router = useRouter();
const auth = useAuthStore();
const theme = useThemeStore();
const updaterStore = useUpdaterStore();
const duplicateAccount = ref<string | null>(null);
const duplicateDialog = ref<HTMLDialogElement | null>(null);

function showExistingAccount(): void {
  if (duplicateAccount.value) focusExistingDesktopAccount(duplicateAccount.value);
  duplicateDialog.value?.close();
}

async function showLoginError(error: unknown): Promise<void> {
  if (error instanceof DuplicateDesktopLogin) {
    duplicateAccount.value = error.account;
    await nextTick();
    if (duplicateDialog.value && !duplicateDialog.value.open) duplicateDialog.value.showModal();
    return;
  }
  submitError.value = error instanceof Error ? error.message : '操作失败，请稍后重试。';
}
const isWebBrowser = !isTauri();

const pixelThemeOptions = computed(() => ({
  checked: theme.resolvedTheme === 'light',
  sound: false,
  onCheckedChange: (nextLight: boolean) => {
    if (nextLight !== (theme.resolvedTheme === 'light')) {
      void theme.toggleQuickTheme();
    }
  },
}));

const mode = ref<'login' | 'register' | 'recover'>('login');
const manualAccountMode = ref(false);
const manageAccountsMode = ref(false);
const qq = ref('');
const nickname = ref('');
const password = ref('');
const remember = ref(true);
const serverUrl = ref(auth.serverUrl);
const showServerConfig = ref(false);
const submitError = ref('');
const fieldErrors = ref<{ qq?: string; nickname?: string; password?: string }>({});

const recoverCode = ref('');
const recoverNewPassword = ref('');
const recoverConfirmPassword = ref('');
const recoverBusy = ref(false);
const recoverError = ref('');
const recoverCopied = ref(false);
const recoverSuccess = ref<{ method: 'recovery_code' | 'reset_token'; newRecoveryCode: string | null } | null>(null);

const isRegister = computed(() => mode.value === 'register');
const isRecover = computed(() => mode.value === 'recover');
const showAccountPicker = computed(
  () => !isRegister.value && !isRecover.value && !manualAccountMode.value && auth.savedAccounts.length > 0
);

watch(
  () => auth.serverUrl,
  (next) => {
    if (next) serverUrl.value = next;
  }
);

watchEffect(() => {
  if (!qq.value) {
    qq.value = auth.rememberedQq || auth.savedAccounts[0]?.qq || '';
  }
});

function selectSavedAccount(accQq: string): void {
  qq.value = accQq;
  manualAccountMode.value = false;
  submitError.value = '';
  delete fieldErrors.value.qq;
}

function enterManualAccountMode(): void {
  manualAccountMode.value = true;
  manageAccountsMode.value = false;
  qq.value = '';
  password.value = '';
  submitError.value = '';
}

function validateField(field: 'qq' | 'nickname' | 'password'): void {
  const schema = isRegister.value ? registerInputSchema : loginInputSchema;
  const parsed = schema.safeParse({
    qq: qq.value,
    nickname: nickname.value,
    password: password.value,
    remember: remember.value,
  });
  if (parsed.success) {
    delete fieldErrors.value[field];
    return;
  }
  const issue = parsed.error.issues.find((i) => i.path[0] === field);
  if (issue) {
    fieldErrors.value[field] = issue.message;
  } else {
    delete fieldErrors.value[field];
  }
}

function toggleMode(): void {
  if (isRecover.value || isRegister.value) {
    mode.value = 'login';
  } else {
    mode.value = 'register';
  }
  manageAccountsMode.value = false;
  submitError.value = '';
  recoverError.value = '';
  recoverSuccess.value = null;
  fieldErrors.value = {};
}

function enterRecoverMode(): void {
  mode.value = 'recover';
  manageAccountsMode.value = false;
  submitError.value = '';
  recoverError.value = '';
  recoverSuccess.value = null;
  recoverCopied.value = false;
  recoverCode.value = '';
  recoverNewPassword.value = '';
  recoverConfirmPassword.value = '';
  fieldErrors.value = {};
}

function exitRecoverToLogin(): void {
  mode.value = 'login';
  manualAccountMode.value = true;
  password.value = '';
  submitError.value = '';
  recoverError.value = '';
  recoverSuccess.value = null;
}

async function copyRotatedCode(): Promise<void> {
  if (!recoverSuccess.value?.newRecoveryCode) return;
  try {
    await navigator.clipboard?.writeText(recoverSuccess.value.newRecoveryCode);
    recoverCopied.value = true;
  } catch {
    recoverError.value = '自动复制失败，请手动选中新恢复码保存。';
  }
}

async function onRecoverSubmit(): Promise<void> {
  recoverError.value = '';
  const trimmedQq = qq.value.trim();
  const normalizedCode = recoverCode.value.replace(/[\s-]+/g, '').toUpperCase();
  if (!/^[1-9][0-9]{4,19}$/.test(trimmedQq)) {
    recoverError.value = '请输入正确的 5–20 位 QQ 号。';
    return;
  }
  if (normalizedCode.length < 8) {
    recoverError.value = '请输入完整的账号恢复码或临时重置码。';
    return;
  }
  if (recoverNewPassword.value.length < 8 || recoverNewPassword.value.length > 128) {
    recoverError.value = '新密码须为 8–128 位字符。';
    return;
  }
  if (recoverNewPassword.value !== recoverConfirmPassword.value) {
    recoverError.value = '两次输入的新密码不一致。';
    return;
  }

  recoverBusy.value = true;
  try {
    await setApiBaseUrl(serverUrl.value);
    const res = await platformApi.recoverPassword({
      qq: trimmedQq,
      code: recoverCode.value.trim(),
      newPassword: recoverNewPassword.value,
    });
    recoverSuccess.value = {
      method: res.method,
      newRecoveryCode: res.newRecoveryCode ?? null,
    };
    recoverCode.value = '';
    recoverNewPassword.value = '';
    recoverConfirmPassword.value = '';
    password.value = '';
  } catch (err) {
    recoverError.value = err instanceof Error ? err.message : '找回密码失败，请核对校验码后重试。';
  } finally {
    recoverBusy.value = false;
  }
}

async function onSubmit(): Promise<void> {
  submitError.value = '';
  fieldErrors.value = {};

  if (!isRegister.value && !password.value && /^[1-9][0-9]{4,19}$/.test(qq.value.trim())) {
    try {
      await checkDesktopAccount(serverUrl.value, qq.value.trim());
    } catch (error) {
      await showLoginError(error);
      return;
    }
  }

  const schema = isRegister.value ? registerInputSchema : loginInputSchema;
  const parsed = schema.safeParse({
    qq: qq.value,
    nickname: nickname.value,
    password: password.value,
    remember: remember.value,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as 'qq' | 'nickname' | 'password';
      if (key && !fieldErrors.value[key]) {
        fieldErrors.value[key] = issue.message;
      }
    }
    return;
  }

  try {
    if (isRegister.value) {
      const reg = parsed.data as { qq: string; nickname: string; password: string; remember: boolean };
      await auth.register({
        qq: reg.qq,
        nickname: reg.nickname,
        password: reg.password,
        remember: reg.remember,
        serverUrl: serverUrl.value,
      });
    } else {
      await auth.login({
        qq: parsed.data.qq,
        password: parsed.data.password,
        remember: parsed.data.remember,
        serverUrl: serverUrl.value,
      });
    }
    await router.replace({ name: 'workspace' });
  } catch (error) {
    await showLoginError(error);
  }
}

onMounted(async () => {
  await Promise.all([setDesktopWindowMode('login'), auth.loadSavedAccounts()]);
  void updaterStore.checkAndAutoApplyOnStartup();
});
</script>

<template>
  <dialog v-if="duplicateAccount" ref="duplicateDialog" aria-labelledby="duplicate-desktop-login-title"
    class="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[var(--radius-md)] border border-line bg-surface p-5 text-ink-1 shadow-lg backdrop:bg-ink-1/30"
    @close="duplicateAccount = null">
    <h2 id="duplicate-desktop-login-title" class="m-0 text-base font-semibold">重复登录</h2>
    <p class="mb-4 mt-2 text-sm text-ink-2">这个账号已经在另一个 Ink &amp; Blades 窗口登录。</p>
    <div class="flex justify-end gap-2">
      <AppButton variant="secondary" @click="duplicateDialog?.close()">取消</AppButton>
      <AppButton @click="showExistingAccount">打开已登录窗口</AppButton>
    </div>
  </dialog>
  <!-- P9 QQ 式紧凑登录小窗：居中小窗卡片、极简顶部操作、记住头像选号 + 自动登录 -->
  <div class="flex min-h-full items-center justify-center overflow-y-auto bg-canvas px-[var(--space-2)] py-[var(--space-2)]">
    <div
      class="my-auto flex w-full max-w-[400px] flex-col rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-md"
      data-testid="login-compact-window"
    >
      <!-- 顶部栏（左品牌标，右：注册账号 / 服务器设置 / 主题） -->
      <header class="flex items-center justify-between gap-[var(--space-1)]">
        <div class="flex items-center gap-1.5">
          <AppBrandLogo size="sm" />
          <span class="text-[length:var(--text-sm)] font-semibold text-ink-2">Ink &amp; Blades</span>
        </div>
        <div class="flex items-center gap-[var(--space-1)]">
          <button
            type="button"
            class="px-1.5 py-1 text-[length:var(--text-xs)] font-medium text-ink-2 hover:text-accent cursor-pointer"
            data-testid="login-toggle-mode-btn"
            @click="toggleMode"
          >
            {{ isRegister || isRecover ? '返回登录' : '注册账号' }}
          </button>
          <AppButton
            variant="ghost"
            size="sm"
            aria-label="配置服务器地址"
            @click="showServerConfig = !showServerConfig"
          >
            <Server class="size-3.5" />
          </AppButton>
          <div
            class="w-[54px] shrink-0"
            :title="theme.resolvedTheme === 'dark' ? '切换浅色模式' : '切换暗色模式'"
            data-testid="login-theme-toggle"
          >
            <PixelToggle :options="pixelThemeOptions" />
          </div>
        </div>
      </header>

      <!-- P9 居中标题 -->
      <h1 class="mt-[var(--space-3)] mb-0 text-center text-[length:var(--text-lg)] font-bold text-ink-1">
        <template v-if="isRegister">注册新账号</template>
        <template v-else-if="isRecover">找回账号密码</template>
        <template v-else-if="showAccountPicker">选择账号登录</template>
        <template v-else>账号登录</template>
      </h1>

      <!-- P9 已记住账号圆形头像切换区 -->
      <div
        v-if="showAccountPicker"
        class="mt-[var(--space-3)] flex flex-wrap items-start justify-center gap-[var(--space-3)]"
        data-testid="login-saved-accounts"
      >
        <div
          v-for="acc in auth.savedAccounts.slice(0, 3)"
          :key="acc.qq"
          class="relative flex w-20 flex-col items-center gap-1 text-center"
        >
          <button
            v-if="manageAccountsMode"
            type="button"
            class="absolute -top-1 right-2 z-10 flex size-5 items-center justify-center rounded-[var(--radius-full)] border border-line bg-surface text-ink-2 hover:text-accent cursor-pointer"
            :aria-label="`移除记住账号 ${acc.nickname}`"
            @click="auth.removeSavedAccount(acc.qq)"
          >
            <X class="size-3" />
          </button>

          <button
            type="button"
            class="relative rounded-[var(--radius-full)] p-0.5 transition-transform hover:scale-105 cursor-pointer"
            :class="qq === acc.qq ? 'ring-2 ring-accent' : ''"
            :data-testid="`saved-account-${acc.qq}`"
            @click="selectSavedAccount(acc.qq)"
          >
            <AppAvatar
              size="lg"
              :src="acc.hasAvatar ? `/api/platform/avatar/${acc.uid}` : null"
              :has-image="acc.hasAvatar"
              :name="acc.nickname"
            />
            <span
              v-if="qq === acc.qq"
              class="absolute -right-0.5 bottom-0 flex size-5 items-center justify-center rounded-[var(--radius-full)] bg-accent text-accent-ink shadow-sm"
            >
              <Check class="size-3" />
            </span>
          </button>

          <span class="max-w-full truncate text-[length:var(--text-sm)] font-medium text-ink-1">
            {{ acc.nickname }}
          </span>
          <span class="max-w-full truncate text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
            {{ acc.qq }}
          </span>
        </div>

        <button
          type="button"
          class="flex w-20 flex-col items-center gap-1 text-center text-ink-2 hover:text-accent cursor-pointer"
          data-testid="login-other-account-btn"
          @click="enterManualAccountMode"
        >
          <span class="flex size-12 items-center justify-center rounded-[var(--radius-full)] border border-line bg-subtle">
            <Plus class="size-5" />
          </span>
          <span class="text-[length:var(--text-xs)]">添加账号</span>
        </button>
      </div>

      <!-- 表单区 -->
      <form v-if="!isRecover" class="mt-[var(--space-3)] flex flex-col gap-[var(--space-2)]" novalidate @submit.prevent="onSubmit">
        <div v-show="!showAccountPicker">
          <AppInput
            v-model="qq"
            name="qq"
            label="QQ 号"
            type="text"
            inputmode="numeric"
            autocomplete="username"
            enterkeyhint="next"
            placeholder="请输入 5–20 位 QQ 号"
            required
            :error="fieldErrors.qq"
            @blur="validateField('qq')"
          />
        </div>

        <AppInput
          v-if="isRegister"
          v-model="nickname"
          name="nickname"
          label="社区昵称"
          type="text"
          autocomplete="nickname"
          enterkeyhint="next"
          placeholder="1–24 字，不能为纯数字"
          :maxlength="24"
          required
          :error="fieldErrors.nickname"
          @blur="validateField('nickname')"
        />

        <AppInput
          v-model="password"
          name="password"
          label="密码"
          type="password"
          :autocomplete="isRegister ? 'new-password' : 'current-password'"
          enterkeyhint="done"
          placeholder="请输入密码（8–128 位）"
          required
          :error="fieldErrors.password"
          @blur="validateField('password')"
        />

        <!-- 服务器地址折叠项 -->
        <div v-if="showServerConfig" class="rounded-[var(--radius-sm)] border border-line bg-subtle p-[var(--space-2)] space-y-[var(--space-1)]">
          <AppInput
            v-model="serverUrl"
            name="serverUrl"
            label="服务器地址"
            type="url"
            inputmode="url"
            :placeholder="DEFAULT_SERVER_URL"
          />
          <div class="flex items-center justify-between gap-2 text-[length:var(--text-xs)] text-ink-3">
            <span class="truncate">当前连接：{{ serverUrl }}</span>
            <button
              type="button"
              class="shrink-0 text-accent hover:underline cursor-pointer"
              @click="serverUrl = DEFAULT_SERVER_URL"
            >
              恢复默认
            </button>
          </div>
        </div>

        <label class="flex items-center justify-center gap-1.5 pt-[var(--space-half)] text-[length:var(--text-xs)] text-ink-2 select-none cursor-pointer">
          <input v-model="remember" type="checkbox" class="size-3.5 rounded-[var(--radius-sm)]" />
          <span>自动登录</span>
        </label>

        <p
          v-if="submitError"
          role="alert"
          class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-center text-[length:var(--text-xs)] text-accent"
        >
          {{ submitError }}
        </p>

        <AppButton type="submit" size="lg" block :loading="auth.loading">
          {{ isRegister ? '注册并登录' : '登录' }}
        </AppButton>
      </form>

      <!-- 免手机/邮箱找回密码表单 -->
      <div v-else class="mt-[var(--space-2)] flex flex-col gap-[var(--space-2)]" data-testid="login-recover-panel">
        <template v-if="!recoverSuccess">
          <form class="flex flex-col gap-[var(--space-2)]" novalidate @submit.prevent="onRecoverSubmit">
            <AppInput
              v-model="qq"
              name="recoverQq"
              label="QQ 号"
              type="text"
              inputmode="numeric"
              placeholder="输入需要找回的 QQ 号"
              required
              data-testid="recover-qq-input"
            />
            <AppInput
              v-model="recoverCode"
              name="recoverCode"
              label="账号恢复码或临时重置码"
              type="text"
              autocomplete="off"
              placeholder="INK-XXXX-XXXX-XXXX 或 RST-XXXX-XXXX"
              required
              data-testid="recover-code-input"
            />
            <AppInput
              v-model="recoverNewPassword"
              name="recoverNewPassword"
              label="新密码（8–128 位）"
              type="password"
              autocomplete="new-password"
              placeholder="设置新的登录密码"
              required
              data-testid="recover-new-password"
            />
            <AppInput
              v-model="recoverConfirmPassword"
              name="recoverConfirmPassword"
              label="确认新密码"
              type="password"
              autocomplete="new-password"
              placeholder="再次输入新密码"
              required
              data-testid="recover-confirm-password"
            />

            <p class="m-0 text-[length:var(--text-xs)] leading-relaxed text-ink-3">
              没有提前保存恢复码？可在 QQ 群联系版主或管理员为你签发 15 分钟重置码。
            </p>

            <p
              v-if="recoverError"
              role="alert"
              data-testid="recover-error"
              class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-center text-[length:var(--text-xs)] text-accent"
            >
              {{ recoverError }}
            </p>

            <AppButton type="submit" size="lg" block :loading="recoverBusy" data-testid="recover-submit-btn">
              确认重置密码
            </AppButton>
          </form>
        </template>

        <div
          v-else
          class="space-y-2 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)]"
          data-testid="recover-success-panel"
        >
          <p class="m-0 text-center text-[length:var(--text-sm)] font-semibold text-ink-1">
            密码重置成功，旧设备登录状态已全部下线
          </p>
          <template v-if="recoverSuccess.newRecoveryCode">
            <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
              系统已自动为你换发新的一次性恢复码（原恢复码已失效），请立即复制保存：
            </p>
            <div class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 py-1.5">
              <code
                class="select-all font-mono text-[length:var(--text-sm)] font-bold text-ink-1"
                data-testid="recover-rotated-code"
              >
                {{ recoverSuccess.newRecoveryCode }}
              </code>
              <button
                type="button"
                class="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[length:var(--text-xs)] font-medium text-accent hover:underline"
                @click="copyRotatedCode"
              >
                <Check v-if="recoverCopied" class="size-3.5" />
                <Copy v-else class="size-3.5" />
                <span>{{ recoverCopied ? '已复制' : '复制' }}</span>
              </button>
            </div>
          </template>
          <p v-else class="m-0 text-center text-[length:var(--text-xs)] text-ink-2">
            登录后建议前往「设置 -> 账号安全」生成一份个人恢复码备用。
          </p>
          <AppButton type="button" size="lg" block data-testid="recover-go-login-btn" @click="exitRecoverToLogin">
            返回登录
          </AppButton>
        </div>
      </div>

      <!-- P9 底部辅链：其他登录方式 | 账号管理 | 忘记密码 -->
      <footer
        v-if="!isRegister && !isRecover"
        class="mt-[var(--space-2)] flex flex-wrap items-center justify-center gap-3 text-[length:var(--text-xs)] text-accent"
      >
        <button
          type="button"
          class="hover:underline cursor-pointer"
          @click="manualAccountMode ? (manualAccountMode = false) : enterManualAccountMode()"
        >
          {{ manualAccountMode && auth.savedAccounts.length ? '返回头像选号' : '切换其他账号' }}
        </button>
        <template v-if="auth.savedAccounts.length">
          <span class="text-line">|</span>
          <button
            type="button"
            class="hover:underline cursor-pointer"
            @click="manageAccountsMode = !manageAccountsMode"
          >
            {{ manageAccountsMode ? '完成管理' : '账号管理' }}
          </button>
        </template>
        <span class="text-line">|</span>
        <button
          type="button"
          class="hover:underline cursor-pointer"
          data-testid="login-forgot-password-btn"
          @click="enterRecoverMode"
        >
          忘记密码
        </button>
      </footer>

      <!-- 网页端专属：PC 与 Android 客户端快速下载入口 -->
      <section
        v-if="isWebBrowser"
        class="mt-[var(--space-2)] border-t border-line pt-[var(--space-2)]"
        data-testid="login-client-downloads"
      >
        <div class="mb-1.5 flex items-center justify-center gap-1 text-[length:var(--text-xs)] text-ink-3">
          <Download class="size-3.5 text-accent" />
          <span>下载客户端</span>
        </div>
        <div class="grid grid-cols-2 gap-[var(--space-1)]">
          <a
            :href="updaterStore.resolvedDownloads.windowsExe || updaterStore.resolvedDownloads.windowsMsi || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.windowsExe || updaterStore.resolvedDownloads.windowsMsi)"
              download
            class="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline transition-colors hover:border-accent hover:text-accent"
            data-testid="login-download-pc"
          >
            <Monitor class="size-3.5 text-accent" />
            <span>{{ updaterStore.resolvedDownloads.windowsExe || updaterStore.resolvedDownloads.windowsMsi ? 'Windows PC' : 'Windows 端暂未上线' }}</span>
          </a>
          <a
            :href="updaterStore.resolvedDownloads.androidApk || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.androidApk)"
              download
            class="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline transition-colors hover:border-accent hover:text-accent"
            data-testid="login-download-android"
          >
            <Smartphone class="size-3.5 text-accent" />
            <span>{{ updaterStore.resolvedDownloads.androidApk ? 'Android APK' : 'Android 端暂未上线' }}</span>
          </a>
        </div>
      </section>
    </div>
  </div>
</template>
