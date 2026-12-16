<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { BookOpen, Hash, ImagePlus, Send, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import SgsLintPanel from '@/components/diy/SgsLintPanel.vue';
import type { ColumnItem, PlazaTopic } from '@/api/schemas';
import { compressImageToJpeg } from '@/utils/imageCompress';

const props = defineProps<{
  open: boolean;
  myColumns: ColumnItem[];
  hotTopics: PlazaTopic[];
  onPublish: (payload: {
    body: string;
    images: string[];
    topics: string[];
    columnId?: number | null;
  }) => Promise<number>;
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
const customTopicInput = ref('');
const selectedTopics = ref<string[]>([]);
const selectedColumnId = ref<string>('');
const draftImages = ref<DraftImage[]>([]);
const compressing = ref(false);
const publishing = ref(false);
const errorText = ref('');

function closeModal(): void {
  emit('update:open', false);
}

function addTopic(raw: string): void {
  const clean = raw.trim().replace(/^#+|#+$/g, '').replace(/[\s#]/g, '');
  if (!clean || Array.from(clean).length > 20) return;
  if (!selectedTopics.value.includes(clean) && selectedTopics.value.length < 5) {
    selectedTopics.value = [...selectedTopics.value, clean];
  }
}

function removeTopic(name: string): void {
  selectedTopics.value = selectedTopics.value.filter((t) => t !== name);
}

function handleAddTopicInput(): void {
  if (!customTopicInput.value.trim()) return;
  addTopic(customTopicInput.value);
  customTopicInput.value = '';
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
    errorText.value = '请填写动态内容或上传至少 1 张图片。';
    return;
  }
  publishing.value = true;
  errorText.value = '';
  try {
    await props.onPublish({
      body: text,
      images: draftImages.value.map((i) => i.base64),
      topics: selectedTopics.value,
      columnId: selectedColumnId.value ? Number(selectedColumnId.value) : null,
    });
    body.value = '';
    selectedTopics.value = [];
    selectedColumnId.value = '';
    draftImages.value = [];
    closeModal();
  } catch (err) {
    errorText.value = err instanceof Error ? err.message : '发布动态失败。';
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
    aria-labelledby="post-composer-title"
    class="m-auto w-[min(94vw,560px)] rounded-[var(--radius-md)] border border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeModal"
  >
    <div class="flex items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
      <h1 id="post-composer-title" class="m-0 text-[length:var(--text-md)] font-semibold">
        发布广场动态
      </h1>
      <button
        type="button"
        class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
        aria-label="关闭发帖弹窗"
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
        placeholder="聊聊你的武将设计、脑洞或战报，输入 #话题# 会自动打标签..."
        data-testid="post-composer-textarea"
        class="w-full resize-y rounded-[var(--radius-sm)] border border-line bg-canvas p-[var(--space-2)] text-[length:var(--text-base)] leading-[var(--leading-base)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
      />

      <SgsLintPanel :text="body" @apply-fix="body = $event" />

      <!-- 话题标签设置 -->
      <div class="space-y-[var(--space-1)]">
        <div class="flex items-center gap-[var(--space-1)]">
          <div class="relative flex-1">
            <Hash class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              v-model="customTopicInput"
              type="text"
              maxlength="20"
              placeholder="添加话题标签（最多 5 个）..."
              data-testid="post-topic-input"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-8 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
              @keydown.enter.prevent="handleAddTopicInput"
            />
          </div>
          <AppButton type="button" variant="secondary" size="sm" @click="handleAddTopicInput">
            添加话题
          </AppButton>
        </div>

        <div v-if="selectedTopics.length" class="flex flex-wrap gap-1.5">
          <button
            v-for="t in selectedTopics"
            :key="t"
            type="button"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-accent-soft px-[var(--space-1)] py-[var(--space-half)] text-[length:var(--text-xs)] font-medium text-accent cursor-pointer"
            @click="removeTopic(t)"
          >
            <span>#{{ t }}#</span>
            <X class="size-3" />
          </button>
        </div>

        <div v-if="hotTopics.length" class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)] text-ink-3">
          <span>热门话题：</span>
          <button
            v-for="ht in hotTopics.slice(0, 6)"
            :key="ht.id"
            type="button"
            class="rounded-[var(--radius-sm)] border border-line bg-canvas px-1.5 py-0.5 text-ink-2 hover:border-accent hover:text-accent cursor-pointer"
            @click="addTopic(ht.name)"
          >
            #{{ ht.name }}#
          </button>
        </div>
      </div>

      <!-- 专栏收录选择（仅自己创建的专栏） -->
      <div v-if="myColumns.length" class="flex items-center gap-[var(--space-1)]">
        <BookOpen class="size-4 shrink-0 text-ink-2" />
        <select
          v-model="selectedColumnId"
          aria-label="收录到我的专栏"
          class="h-9 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-[var(--space-1)] text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <option value="">不收入专栏</option>
          <option v-for="col in myColumns" :key="col.id" :value="String(col.id)">
            收录到专栏：{{ col.title }}
          </option>
        </select>
      </div>

      <!-- 图片上传（自动压缩至长边 1920 / JPEG 0.85） -->
      <div class="space-y-[var(--space-1)]">
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*"
          multiple
          data-testid="post-image-file-input"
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
            <span>上传配图 ({{ draftImages.length }}/9)</span>
          </AppButton>
          <span class="text-[length:var(--text-xs)] text-ink-3">
            图片会自动压缩，最多 9 张
          </span>
        </div>

        <div v-if="draftImages.length" class="grid grid-cols-3 gap-[var(--space-1)]">
          <div
            v-for="(img, idx) in draftImages"
            :key="idx"
            class="relative overflow-hidden rounded-[var(--radius-sm)] border border-line bg-canvas"
            data-testid="post-compressed-preview"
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
          data-testid="post-submit-btn"
        >
          <Send class="size-4" />
          <span>立即发布</span>
        </AppButton>
      </div>
    </form>
  </dialog>
</template>
