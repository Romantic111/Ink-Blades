<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { Flag, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';

const props = defineProps<{
  open: boolean;
  target: { targetType: 'post' | 'comment'; targetId: number; preview: string } | null;
  onReport: (payload: {
    targetType: 'post' | 'comment';
    targetId: number;
    reason: string;
    detail?: string;
  }) => Promise<void>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const presetReasons = ['垃圾广告', '恶意引战', '违规侵权', '不实信息', '其他'];

const dialogRef = ref<HTMLDialogElement | null>(null);
const selectedReason = ref('垃圾广告');
const detail = ref('');
const submitting = ref(false);
const errorText = ref('');

function closeModal(): void {
  emit('update:open', false);
}

async function handleSubmit(): Promise<void> {
  if (!props.target) return;
  submitting.value = true;
  errorText.value = '';
  try {
    await props.onReport({
      targetType: props.target.targetType,
      targetId: props.target.targetId,
      reason: selectedReason.value,
      detail: detail.value.trim(),
    });
    detail.value = '';
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '提交举报失败。';
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.open,
  (next) => {
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (next && !dialog.open) {
      selectedReason.value = '垃圾广告';
      detail.value = '';
      errorText.value = '';
      dialog.showModal();
    } else if (!next && dialog.open) {
      dialog.close();
    }
  }
);

onMounted(() => {
  const dialog = dialogRef.value;
  if (!dialog) return;
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) closeModal();
    });
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="any"
    aria-labelledby="report-dialog-title"
    class="m-auto w-[min(92vw,440px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <Flag class="size-5 text-accent" />
        <h1 id="report-dialog-title" class="m-0 text-[length:var(--text-md)] font-semibold">
          举报{{ target?.targetType === 'comment' ? '评论' : '动态' }}
        </h1>
      </div>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭举报弹窗"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
    </div>

    <form class="space-y-[var(--space-2)] p-[var(--space-2)]" @submit.prevent="handleSubmit">
      <p
        v-if="target?.preview"
        class="m-0 rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-1)] text-[length:var(--text-xs)] text-ink-2 line-clamp-2"
      >
        {{ target.preview }}
      </p>

      <div class="space-y-[var(--space-1)]">
        <span class="block text-[length:var(--text-sm)] font-medium">选择举报原因</span>
        <div class="flex flex-wrap gap-[var(--space-1)]">
          <button
            v-for="reason in presetReasons"
            :key="reason"
            type="button"
            class="rounded-[var(--radius-sm)] border px-[var(--space-2)] py-[var(--space-half)] text-[length:var(--text-sm)] transition-colors cursor-pointer"
            :class="
              selectedReason === reason
                ? 'border-accent bg-accent-soft text-accent font-medium'
                : 'border-line bg-canvas text-ink-2 hover:text-ink-1'
            "
            @click="selectedReason = reason"
          >
            {{ reason }}
          </button>
        </div>
      </div>

      <textarea
        v-model="detail"
        rows="3"
        maxlength="300"
        autofocus
        placeholder="补充说明具体问题（可选，最多 300 字）..."
        class="w-full resize-none rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-1)] text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
      />

      <p
        v-if="errorText"
        class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-accent"
      >
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-[var(--space-1)]">
        <AppButton type="button" variant="secondary" @click="closeModal">取消</AppButton>
        <AppButton type="submit" :loading="submitting" data-testid="report-submit-btn">
          提交举报
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
