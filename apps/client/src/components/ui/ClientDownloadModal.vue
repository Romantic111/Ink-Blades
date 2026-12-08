<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue';
import { Download, Monitor, Smartphone, X } from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import { useUpdaterStore } from '@/stores/updater';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const updaterStore = useUpdaterStore();
watch(() => props.open, open => {
  if (open && !updaterStore.checking) void updaterStore.checkForUpdate(true);
});

function handleKeydown(event: KeyboardEvent): void {
  if (props.open && event.key === 'Escape') {
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/60 p-[var(--space-2)] backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="client-download-modal-title"
    data-testid="client-download-modal"
    @click.self="emit('close')"
  >
    <div class="w-full max-w-lg rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-ink-1 shadow-lg">
      <header class="flex items-start justify-between gap-[var(--space-2)] border-b border-line pb-[var(--space-2)]">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <h2
              id="client-download-modal-title"
              class="m-0 text-[length:var(--text-md)] font-bold text-ink-1"
            >
              下载 Ink &amp; Blades 客户端
            </h2>
            <AppBadge variant="neutral" :label="`UI v${updaterStore.currentUiVersion}`" />
          </div>
          <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
            安装后支持启动自动静默热更新，后续界面更新无需重新下载安装包。
          </p>
        </div>
        <button
          type="button"
          class="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-subtle hover:text-ink-1 cursor-pointer"
          aria-label="关闭下载窗口"
          data-testid="client-download-modal-close"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </header>

      <div class="mt-[var(--space-2)] space-y-[var(--space-2)]">
        <!-- Windows PC 客户端卡片 -->
        <section class="flex flex-col gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] sm:flex-row sm:items-center sm:justify-between">
          <div class="flex min-w-0 items-start gap-2.5">
            <span class="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
              <Monitor class="size-5" />
            </span>
            <div class="min-w-0 space-y-0.5">
              <div class="font-semibold text-[length:var(--text-sm)] text-ink-1">Windows PC 客户端 <AppBadge v-if="updaterStore.resolvedDownloads.windowsVersion" variant="neutral" :label="`v${updaterStore.resolvedDownloads.windowsVersion}`" /></div>
              <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
                Windows 10/11 (x64) · 支持系统托盘、独立聊天窗与自动静默热更新
              </p>
            </div>
          </div>

          <div class="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
            <a
              :href="updaterStore.resolvedDownloads.windowsExe || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.windowsExe)"
              download
              class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-accent px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)] font-semibold text-accent-ink no-underline transition-opacity hover:opacity-90"
              data-testid="download-modal-windows-exe"
            >
              <Download class="size-3.5" />
              <span>{{ updaterStore.resolvedDownloads.windowsExe ? '下载 Windows 安装包 (.exe)' : 'Windows EXE 暂未提供' }}</span>
            </a>
            <a
              v-if="updaterStore.resolvedDownloads.windowsMsi"
              :href="updaterStore.resolvedDownloads.windowsMsi || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.windowsMsi)"
              download
              class="text-[length:var(--text-xs)] text-ink-2 underline-offset-2 hover:text-accent hover:underline"
              data-testid="download-modal-windows-msi"
            >
              MSI 企业版安装包
            </a>
          </div>
        </section>

        <!-- Android 客户端卡片 -->
        <section class="flex flex-col gap-[var(--space-1)] rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] sm:flex-row sm:items-center sm:justify-between">
          <div class="flex min-w-0 items-start gap-2.5">
            <span class="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
              <Smartphone class="size-5" />
            </span>
            <div class="min-w-0 space-y-0.5">
              <div class="font-semibold text-[length:var(--text-sm)] text-ink-1">Android 手机客户端 <AppBadge v-if="updaterStore.resolvedDownloads.androidVersion" variant="neutral" :label="`v${updaterStore.resolvedDownloads.androidVersion}`" /></div>
              <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
                Android 7.0+ (ARM64 / ARMv7 通用) · 同步支持启动自动静默热更新
              </p>
            </div>
          </div>

          <div class="flex shrink-0 items-center">
            <a
              :href="updaterStore.resolvedDownloads.androidApk || undefined"
              :aria-disabled="!(updaterStore.resolvedDownloads.androidApk)"
              download
              class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-1.5 text-[length:var(--text-xs)] font-semibold text-accent no-underline transition-colors hover:bg-accent hover:text-accent-ink"
              data-testid="download-modal-android-apk"
            >
              <Download class="size-3.5" />
              <span>{{ updaterStore.resolvedDownloads.androidApk ? '下载 Android 安装包 (.apk)' : 'Android APK 暂未提供' }}</span>
            </a>
          </div>
        </section>
      </div>

    </div>
  </div>
</template>
