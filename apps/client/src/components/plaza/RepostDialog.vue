<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { Repeat2, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import type { FeedPost } from '@/api/schemas';

const props = defineProps<{
  open: boolean;
  sourcePost: FeedPost | null;
  onRepost: (sourcePostId: number, comment: string) => Promise<number>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const comment = ref('');
const submitting = ref(false);
const errorText = ref('');

function closeModal(): void {
  emit('update:open', false);
}

async function handleSubmit(): Promise<void> {
  if (!props.sourcePost) return;
  submitting.value = true;
  errorText.value = '';
  try {
    await props.onRepost(props.sourcePost.id, comment.value.trim());
    comment.value = '';
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '转发失败。';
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
    aria-labelledby="repost-dialog-title"
    class="m-auto w-[min(92vw,480px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <Repeat2 class="size-5 text-accent" />
        <h1 id="repost-dialog-title" class="m-0 text-[length:var(--text-md)] font-semibold">
          转发到公开广场
        </h1>
      </div>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭转发弹窗"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
    </div>

    <form v-if="sourcePost" class="space-y-[var(--space-2)] p-[var(--space-2)]" @submit.prevent="handleSubmit">
      <textarea
        v-model="comment"
        rows="3"
        maxlength="1000"
        autofocus
        placeholder="写一句转发评语（可选，支持 #话题#）..."
        data-testid="repost-comment-input"
        class="w-full resize-none rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
      />

      <div class="rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)]">
        <p class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-2">
          原帖 · @{{ sourcePost.nickname }} (#{{ sourcePost.uid }})
        </p>
        <p class="mt-[var(--space-half)] mb-0 text-[length:var(--text-sm)] text-ink-2 line-clamp-3">
          {{ sourcePost.body || '[图片动态]' }}
        </p>
      </div>

      <p
        v-if="errorText"
        class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-accent"
      >
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-[var(--space-1)]">
        <AppButton type="button" variant="secondary" @click="closeModal">取消</AppButton>
        <AppButton type="submit" :loading="submitting" data-testid="repost-submit-btn">
          确认转发
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
