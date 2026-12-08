<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { Check, Download, Monitor, Plus, Server, Smartphone, X } from 'lucide-vue-next';
import { setDesktopWindowMode } from '@/adapters/desktop';
import { DEFAULT_SERVER_URL } from '@/adapters/http';
import { isTauri } from '@/adapters/runtime';
import PixelToggle from '@/components/leibox/pixel-toggle/PixelToggle.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import { loginInputSchema, registerInputSchema } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';
import { useUpdaterStore } from '@/stores/updater';

const router = useRouter();
const auth = useAuthStore();
const theme = useThemeStore();
const updaterStore = useUpdaterStore();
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

const mode = ref<'login' | 'register'>('login');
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

const isRegister = computed(() => mode.value === 'register');
const showAccountPicker = computed(
  () => !isRegister.value && !manualAccountMode.value && auth.savedAccounts.length > 0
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
  mode.value = isRegister.value ? 'login' : 'register';
  manageAccountsMode.value = false;
  submitError.value = '';
  fieldErrors.value = {};
}

async function onSubmit(): Promise<void> {
  submitError.value = '';
  fieldErrors.value = {};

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
    submitError.value = error instanceof Error ? error.message : '操作失败，请稍后重试。';
  }
}

onMounted(async () => {
  await Promise.all([setDesktopWindowMode('login'), auth.loadSavedAccounts()]);
  void updaterStore.checkAndAutoApplyOnStartup();
});
</script>

<template>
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
            {{ isRegister ? '返回登录' : '注册账号' }}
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
      <form class="mt-[var(--space-3)] flex flex-col gap-[var(--space-2)]" novalidate @submit.prevent="onSubmit">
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
            label="后端服务地址"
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
              恢复线上默认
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

      <!-- P9 底部辅链：其他登录方式 | 账号管理 -->
      <footer
        v-if="!isRegister"
        class="mt-[var(--space-2)] flex items-center justify-center gap-3 text-[length:var(--text-xs)] text-accent"
      >
        <button
          type="button"
          class="hover:underline cursor-pointer"
          @click="manualAccountMode ? (manualAccountMode = false) : enterManualAccountMode()"
        >
          {{ manualAccountMode && auth.savedAccounts.length ? '返回头像选号' : '其他登录方式' }}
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
      </footer>

      <!-- 网页端专属：PC 与 Android 客户端快速下载入口 -->
      <section
        v-if="isWebBrowser"
        class="mt-[var(--space-2)] border-t border-line pt-[var(--space-2)]"
        data-testid="login-client-downloads"
      >
        <div class="mb-1.5 flex items-center justify-center gap-1 text-[length:var(--text-xs)] text-ink-3">
          <Download class="size-3.5 text-accent" />
          <span>客户端下载（支持自动静默热更新）</span>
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
            <span>{{ updaterStore.resolvedDownloads.windowsExe || updaterStore.resolvedDownloads.windowsMsi ? 'Windows PC' : 'Windows 安装包暂未提供' }}</span>
          </a>
          <a
            :href="updaterStore.resolvedDownloads.androidApk || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.androidApk)"
              download
            class="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-1.5 text-[length:var(--text-xs)] font-medium text-ink-1 no-underline transition-colors hover:border-accent hover:text-accent"
            data-testid="login-download-android"
          >
            <Smartphone class="size-3.5 text-accent" />
            <span>{{ updaterStore.resolvedDownloads.androidApk ? 'Android APK' : 'Android 安装包暂未提供' }}</span>
          </a>
        </div>
      </section>
    </div>
  </div>
</template>
