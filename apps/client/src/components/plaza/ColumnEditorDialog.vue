<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { BookOpen, ImagePlus, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import type { ColumnItem } from '@/api/schemas';
import { compressImageToJpeg } from '@/utils/imageCompress';

const props = defineProps<{
  open: boolean;
  editing?: ColumnItem | null;
  onCreate: (payload: { title: string; description: string; cover?: string | null }) => Promise<number>;
  onUpdate: (payload: { id: number; title: string; description: string; cover?: string | null }) => Promise<void>;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);
const title = ref('');
const description = ref('');
const coverBase64 = ref<string | null | undefined>(undefined);
const coverPreview = ref<string | null>(null);
const submitting = ref(false);
const errorText = ref('');

function closeModal(): void {
  emit('update:open', false);
}

async function handlePickCover(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  errorText.value = '';
  try {
    const compressed = await compressImageToJpeg(file, { maxLongEdge: 1920, quality: 0.85 });
    coverBase64.value = compressed.base64;
    coverPreview.value = compressed.dataUrl;
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '封面图压缩失败。';
  }
}

async function handleSubmit(): Promise<void> {
  const cleanTitle = title.value.trim();
  if (!cleanTitle) {
    errorText.value = '请填写专栏标题。';
    return;
  }
  submitting.value = true;
  errorText.value = '';
  try {
    if (props.editing) {
      await props.onUpdate({
        id: props.editing.id,
        title: cleanTitle,
        description: description.value.trim(),
        ...(coverBase64.value !== undefined ? { cover: coverBase64.value } : {}),
      });
    } else {
      await props.onCreate({
        title: cleanTitle,
        description: description.value.trim(),
        cover: coverBase64.value ?? null,
      });
    }
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '保存专栏失败。';
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.open, props.editing?.id] as const,
  ([next]) => {
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (next) {
      title.value = props.editing?.title ?? '';
      description.value = props.editing?.description ?? '';
      coverBase64.value = undefined;
      coverPreview.value = null;
      errorText.value = '';
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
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
    aria-labelledby="column-editor-title"
    class="m-auto w-[min(92vw,460px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <BookOpen class="size-5 text-accent" />
        <h1 id="column-editor-title" class="m-0 text-[length:var(--text-md)] font-semibold">
          {{ editing ? '编辑专栏' : '新建作者专栏' }}
        </h1>
      </div>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭专栏弹窗"
        @click="closeModal"
      >
        <X class="size-4" />
      </button>
    </div>

    <form class="space-y-[var(--space-2)] p-[var(--space-2)]" @submit.prevent="handleSubmit">
      <AppInput
        v-model="title"
        label="专栏标题"
        placeholder="例如：身份局武将设计手札"
        data-testid="column-title-input"
        autofocus
      />

      <div class="space-y-[var(--space-1)]">
        <label class="block text-[length:var(--text-sm)] font-medium text-ink-1">专栏简介</label>
        <textarea
          v-model="description"
          rows="3"
          maxlength="300"
          placeholder="介绍这个专栏收录的文章方向（最多 300 字）..."
          class="w-full resize-none rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-1)] text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
        />
      </div>

      <div class="space-y-[var(--space-1)]">
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          class="hidden"
          @change="handlePickCover"
        />
        <div class="flex items-center justify-between">
          <AppButton type="button" variant="secondary" size="sm" @click="fileInputRef?.click()">
            <ImagePlus class="size-4" />
            <span>{{ coverPreview ? '更换封面' : '上传专栏封面' }}</span>
          </AppButton>
          <button
            v-if="editing?.hasCover || coverPreview"
            type="button"
            class="text-[length:var(--text-xs)] text-ink-3 hover:text-accent cursor-pointer"
            @click="
              coverBase64 = null;
              coverPreview = null;
            "
          >
            清除封面
          </button>
        </div>
        <img
          v-if="coverPreview"
          :src="coverPreview"
          alt="专栏封面预览"
          class="h-28 w-full rounded-[var(--radius-sm)] border border-line object-cover"
        />
      </div>

      <p
        v-if="errorText"
        class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-accent"
      >
        {{ errorText }}
      </p>

      <div class="flex items-center justify-end gap-[var(--space-1)]">
        <AppButton type="button" variant="secondary" @click="closeModal">取消</AppButton>
        <AppButton type="submit" :loading="submitting" data-testid="column-submit-btn">
          {{ editing ? '保存修改' : '立即创建' }}
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
