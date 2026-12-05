<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { Moon, Server, Sun } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import { loginInputSchema, registerInputSchema } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

const router = useRouter();
const auth = useAuthStore();
const theme = useThemeStore();

const mode = ref<'login' | 'register'>('login');
const qq = ref('');
const nickname = ref('');
const password = ref('');
const remember = ref(true);
const serverUrl = ref(auth.serverUrl);
const showServerConfig = ref(false);
const submitError = ref('');
const fieldErrors = ref<{ qq?: string; nickname?: string; password?: string }>({});

watchEffect(() => {
  if (!qq.value && auth.rememberedQq) {
    qq.value = auth.rememberedQq;
  }
});

const isRegister = computed(() => mode.value === 'register');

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
  const issue = parsed.error.issues.find(i => i.path[0] === field);
  if (issue) {
    fieldErrors.value[field] = issue.message;
  } else {
    delete fieldErrors.value[field];
  }
}

function toggleMode(): void {
  mode.value = isRegister.value ? 'login' : 'register';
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
</script>

<template>
  <div class="flex min-h-full flex-col justify-center bg-canvas px-[var(--space-2)] py-[var(--space-4)]">
    <div class="mx-auto w-full max-w-[420px] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-md">
      <!-- 顶部品牌与主题切换 -->
      <header class="flex items-center justify-between gap-[var(--space-2)] pb-[var(--space-3)] border-b border-line">
        <div class="flex items-center gap-[var(--space-1)]">
          <span class="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] bg-accent text-accent-ink font-bold text-[length:var(--text-md)]">
            墨
          </span>
          <div>
            <h1 class="m-0 text-[length:var(--text-lg)] leading-[var(--leading-lg)] font-bold text-ink-1">
              Ink &amp; Blades
            </h1>
            <p class="m-0 text-[length:var(--text-xs)] leading-[var(--leading-xs)] text-ink-3">
              三国杀 DIY 社区 · 双端客户端
            </p>
          </div>
        </div>
        <div class="flex items-center gap-[var(--space-1)]">
          <AppButton
            variant="ghost"
            size="sm"
            aria-label="配置服务器地址"
            @click="showServerConfig = !showServerConfig"
          >
            <Server class="size-4" />
          </AppButton>
          <AppButton
            variant="ghost"
            size="sm"
            :aria-label="theme.resolvedTheme === 'dark' ? '切换浅色模式' : '切换暗色模式'"
            @click="theme.toggleQuickTheme()"
          >
            <Sun v-if="theme.resolvedTheme === 'dark'" class="size-4" />
            <Moon v-else class="size-4" />
          </AppButton>
        </div>
      </header>

      <!-- 模式切换标题 -->
      <div class="mt-[var(--space-3)] flex items-baseline justify-between">
        <h2 class="m-0 text-[length:var(--text-md)] leading-[var(--leading-md)] font-semibold text-ink-1">
          {{ isRegister ? '注册新账号' : '账号登录' }}
        </h2>
        <button
          type="button"
          class="text-[length:var(--text-sm)] font-medium text-accent hover:underline cursor-pointer"
          @click="toggleMode"
        >
          {{ isRegister ? '已有账号？去登录' : '注册新账号' }}
        </button>
      </div>

      <!-- 表单（严格遵循无障碍与自动填充规范） -->
      <form class="mt-[var(--space-2)] flex flex-col gap-[var(--space-2)]" novalidate @submit.prevent="onSubmit">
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
          placeholder="请输入 8–128 位密码"
          required
          :error="fieldErrors.password"
          @blur="validateField('password')"
        />

        <!-- 服务器地址折叠项 -->
        <div v-if="showServerConfig" class="rounded-[var(--radius-sm)] border border-line bg-subtle p-[var(--space-2)]">
          <AppInput
            v-model="serverUrl"
            name="serverUrl"
            label="后端服务地址"
            type="url"
            inputmode="url"
            placeholder="http://127.0.0.1:8765"
          />
          <p class="mt-[var(--space-1)] mb-0 text-[length:var(--text-xs)] text-ink-3">
            当前连接：{{ serverUrl }}
          </p>
        </div>

        <label class="flex items-center gap-[var(--space-1)] text-[length:var(--text-sm)] text-ink-2 select-none cursor-pointer">
          <input v-model="remember" type="checkbox" class="size-4 rounded-[var(--radius-sm)]" />
          <span>记住登录状态（30 天 Bearer 令牌持久化）</span>
        </label>

        <p
          v-if="submitError"
          role="alert"
          class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-sm)] text-accent"
        >
          {{ submitError }}
        </p>

        <AppButton type="submit" size="lg" block :loading="auth.loading">
          {{ isRegister ? '注册并进入 Ink & Blades' : '登录 Ink & Blades' }}
        </AppButton>
      </form>
    </div>
  </div>
</template>
