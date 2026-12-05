<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { ImagePlus, Lock, Send, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import { compressImageToJpeg } from '@/utils/imageCompress';

const props = defineProps<{
  open: boolean;
  onPublish: (payload: { body: string; images: string[] }) => Promise<number>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

interface DraftImage {
  base64: string;
  dataUrl: string;
  info: string;
}

const dialogRef = ref<HTMLDialogElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const body = ref('');
const draftImages = ref<DraftImage[]>([]);
const compressing = ref(false);
const publishing = ref(false);
const errorText = ref('');

function closeModal(): void {
  emit('update:open', false);
}

async function handlePickImages(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;

  const remaining = 9 - draftImages.value.length;
  if (remaining <= 0) {
    errorText.value = '最多只能上传 9 张图片。';
    return;
  }

  compressing.value = true;
  errorText.value = '';
  try {
    for (const file of files.slice(0, remaining)) {
      const res = await compressImageToJpeg(file, { maxLongEdge: 1920, quality: 0.85 });
      const kb = Math.max(1, Math.round(res.compressedBytes / 1024));
      draftImages.value.push({
        base64: res.base64,
        dataUrl: res.dataUrl,
        info: `${res.width}x${res.height} · ${kb}KB`,
      });
    }
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '图片压缩失败。';
  } finally {
    compressing.value = false;
  }
}

function removeImage(index: number): void {
  draftImages.value = draftImages.value.filter((_, idx) => idx !== index);
}

async function handleSubmit(): Promise<void> {
  const text = body.value.trim();
  if (!text && !draftImages.value.length) {
    errorText.value = '请填写朋友圈文字或上传至少 1 张图片。';
    return;
  }
  publishing.value = true;
  errorText.value = '';
  try {
    await props.onPublish({
      body: text,
      images: draftImages.value.map((i) => i.base64),
    });
    body.value = '';
    draftImages.value = [];
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '发布朋友圈失败。';
  } finally {
    publishing.value = false;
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
    aria-labelledby="moments-composer-title"
    class="m-auto w-[min(94vw,520px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <h1 id="moments-composer-title" class="m-0 text-[length:var(--text-md)] font-semibold">
          发朋友圈
        </h1>
        <span class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-accent">
          <Lock class="size-3" />
          <span>仅双向好友可见</span>
        </span>
      </div>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭发朋友圈弹窗"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
    </div>

    <form class="space-y-[var(--space-2)] p-[var(--space-2)]" @submit.prevent="handleSubmit">
      <textarea
        v-model="body"
        rows="4"
        maxlength="3000"
        autofocus
        placeholder="记录日常或只分享给双向好友看的内容（不会进入公开广场）..."
        data-testid="moments-composer-textarea"
        class="w-full resize-y rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
      />

      <div class="space-y-[var(--space-1)]">
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          multiple
          data-testid="moments-image-file-input"
          class="hidden"
          @change="handlePickImages"
        />
        <div class="flex items-center justify-between">
          <AppButton
            type="button"
            variant="secondary"
            size="sm"
            :loading="compressing"
            :disabled="draftImages.length >= 9"
            @click="fileInputRef?.click()"
          >
            <ImagePlus class="size-4" />
            <span>添加图片 ({{ draftImages.length }}/9)</span>
          </AppButton>
          <span class="text-[length:var(--text-xs)] text-ink-3">
            上传前压缩（长边 ≤ 1920 / JPEG 0.85）
          </span>
        </div>

        <div v-if="draftImages.length" class="grid grid-cols-3 gap-[var(--space-1)]">
          <div
            v-for="(img, idx) in draftImages"
            :key="idx"
            class="relative overflow-hidden rounded-[var(--radius-sm)] border border-line bg-canvas"
            data-testid="moments-compressed-preview"
          >
            <img :src="img.dataUrl" :alt="`待上传图片 ${idx + 1}`" class="h-24 w-full object-cover" />
            <span class="block truncate px-1 py-0.5 text-[length:var(--text-xs)] text-ink-2">
              {{ img.info }}
            </span>
            <button
              type="button"
              class="absolute top-1 right-1 inline-flex size-5 items-center justify-center rounded-[var(--radius-full)] bg-accent text-accent-ink cursor-pointer"
              aria-label="删除该图片"
              @click="removeImage(idx)"
            >
              <X class="size-3" />
            </button>
          </div>
        </div>
      </div>

      <p
        v-if="errorText"
        class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-accent"
      >
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-[var(--space-1)] pt-[var(--space-1)]">
        <AppButton type="button" variant="secondary" @click="closeModal">取消</AppButton>
        <AppButton
          type="submit"
          :loading="publishing"
          :disabled="compressing"
          data-testid="moments-submit-btn"
        >
          <Send class="size-4" />
          <span>发布朋友圈</span>
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
