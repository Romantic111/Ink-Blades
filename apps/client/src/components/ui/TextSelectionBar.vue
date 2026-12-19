<script setup lang="ts">
/**
 * 划词悬浮高亮与技能批注浮条（灵感源自 LeiBox notes-text-color）
 * 划选任意技能/长文片段即在选区上方弹出工具条：支持三色非破坏性高亮摘录（支持点击跳回）、复制摘录与一键带引用写批注。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { BookmarkCheck, Check, Copy, Highlighter, MessageSquarePlus, X } from 'lucide-vue-next';

export type SelectionHighlightTone = 'accent' | 'jade' | 'amber';

interface SavedSnippet {
  id: number;
  text: string;
  tone: SelectionHighlightTone;
  range: Range;
}

const props = withDefaults(
  defineProps<{
    canAnnotate?: boolean;
    annotateLabel?: string;
  }>(),
  {
    canAnnotate: false,
    annotateLabel: '写技能批注',
  },
);

const emit = defineEmits<{
  (e: 'annotate', selectedText: string): void;
}>();

const containerRef = ref<HTMLElement | null>(null);
const barVisible = ref(false);
const barX = ref(0);
const barY = ref(0);
const selectedText = ref('');
const copied = ref(false);
const savedSnippets = ref<SavedSnippet[]>([]);

let activeRange: Range | null = null;
let snippetSeq = 1;
let copyTimer = 0;

// 同步至原生 CSS Custom Highlight API（不修改 Vue 管理的 DOM 节点，零 VDOM 冲突）
function syncCssHighlights(): void {
  if (typeof window === 'undefined') return;
  const registry = (window.CSS as unknown as { highlights?: Map<string, unknown> })?.highlights;
  const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !HighlightCtor) return;

  const tones: SelectionHighlightTone[] = ['accent', 'jade', 'amber'];
  for (const tone of tones) {
    const key = `ib-note-${tone}`;
    const ranges = savedSnippets.value
      .filter((s) => s.tone === tone)
      .map((s) => s.range);
    if (ranges.length) {
      try {
        registry.set(key, new HighlightCtor(...ranges));
      } catch {
        // 忽略无效选区异常
      }
    } else {
      registry.delete(key);
    }
  }
}

function hideBar(): void {
  barVisible.value = false;
  selectedText.value = '';
  activeRange = null;
}

function readSelection(): void {
  const root = containerRef.value;
  if (!root || typeof window === 'undefined') return;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    hideBar();
    return;
  }
  const text = sel.toString().trim();
  if (text.length < 2) {
    hideBar();
    return;
  }
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) {
    hideBar();
    return;
  }
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) {
    hideBar();
    return;
  }
  activeRange = range.cloneRange();
  selectedText.value = text;
  const centerX = rect.left + rect.width / 2;
  barX.value = Math.max(120, Math.min(window.innerWidth - 120, centerX));
  barY.value = Math.max(52, rect.top - 10);
  barVisible.value = true;
}

function addHighlight(tone: SelectionHighlightTone): void {
  if (!activeRange || !selectedText.value) return;
  savedSnippets.value = [
    ...savedSnippets.value.slice(-5),
    {
      id: snippetSeq++,
      text: selectedText.value.slice(0, 64),
      tone,
      range: activeRange.cloneRange(),
    },
  ];
  syncCssHighlights();
  window.getSelection()?.removeAllRanges();
  hideBar();
}

function removeSnippet(id: number): void {
  savedSnippets.value = savedSnippets.value.filter((s) => s.id !== id);
  syncCssHighlights();
}

function jumpToSnippet(snippet: SavedSnippet): void {
  const node = snippet.range.startContainer;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function copySelected(): Promise<void> {
  if (!selectedText.value || typeof navigator === 'undefined') return;
  try {
    await navigator.clipboard?.writeText(selectedText.value);
    copied.value = true;
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copied.value = false;
      hideBar();
    }, 800);
  } catch {
    hideBar();
  }
}

function triggerAnnotate(): void {
  if (!selectedText.value) return;
  const quote = selectedText.value.slice(0, 80);
  window.getSelection()?.removeAllRanges();
  hideBar();
  emit('annotate', quote);
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!barVisible.value) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('[data-ib-selection-bar]')) return;
  if (containerRef.value?.contains(target)) return;
  hideBar();
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && barVisible.value) {
    hideBar();
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', onDocumentPointerDown);
    document.addEventListener('keydown', onDocumentKeyDown);
  }
});

onBeforeUnmount(() => {
  window.clearTimeout(copyTimer);
  savedSnippets.value = [];
  syncCssHighlights();
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onDocumentPointerDown);
    document.removeEventListener('keydown', onDocumentKeyDown);
  }
});
</script>

<template>
  <div
    ref="containerRef"
    class="ib-selection-scope"
    @mouseup="readSelection"
    @keyup="readSelection"
  >
    <slot />

    <!-- 本地划词重点摘录条（点击可快速跳回高亮位置） -->
    <div
      v-if="savedSnippets.length"
      class="mt-2 flex flex-wrap items-center gap-1.5"
      data-testid="selection-highlights-strip"
    >
      <span class="inline-flex items-center gap-1 text-[11px] text-ink-3">
        <BookmarkCheck class="size-3 text-accent" />
        <span>已划重点</span>
      </span>
      <span
        v-for="item in savedSnippets"
        :key="item.id"
        class="ib-highlight-chip inline-flex max-w-56 items-center gap-1 rounded-[var(--radius-full)] border px-2 py-0.5 text-[11px]"
        :class="`ib-highlight-chip--${item.tone}`"
      >
        <button
          type="button"
          class="cursor-pointer truncate text-left hover:underline"
          :title="`定位到：${item.text}`"
          @click="jumpToSnippet(item)"
        >
          「{{ item.text }}」
        </button>
        <button
          type="button"
          class="shrink-0 cursor-pointer opacity-70 hover:opacity-100"
          aria-label="取消高亮"
          @click="removeSnippet(item.id)"
        >
          <X class="size-3" />
        </button>
      </span>
    </div>

    <!-- 选区上方悬浮工具条 -->
    <Teleport to="body">
      <div
        v-if="barVisible"
        data-ib-selection-bar
        data-testid="text-selection-bar"
        class="ib-selection-bar fixed z-50 flex items-center gap-1 rounded-[var(--radius-full)] border border-line bg-surface px-2 py-1 text-[length:var(--text-xs)] text-ink-1 shadow-lg"
        :style="{ left: `${barX}px`, top: `${barY}px` }"
        @mousedown.prevent
      >
        <span class="inline-flex items-center gap-1 pr-1 text-[11px] text-ink-3">
          <Highlighter class="size-3" />
        </span>
        <button
          type="button"
          class="ib-tone-dot ib-tone-dot--accent"
          title="强调色高亮"
          aria-label="强调色高亮"
          @click="addHighlight('accent')"
        />
        <button
          type="button"
          class="ib-tone-dot ib-tone-dot--jade"
          title="青玉色高亮"
          aria-label="青玉色高亮"
          @click="addHighlight('jade')"
        />
        <button
          type="button"
          class="ib-tone-dot ib-tone-dot--amber"
          title="琥珀色高亮"
          aria-label="琥珀色高亮"
          @click="addHighlight('amber')"
        />

        <span class="mx-0.5 h-3.5 w-px bg-hairline" aria-hidden="true" />

        <button
          v-if="canAnnotate"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 font-semibold text-accent hover:bg-accent hover:text-accent-ink transition-colors"
          data-testid="selection-annotate-btn"
          @click="triggerAnnotate"
        >
          <MessageSquarePlus class="size-3" />
          <span>{{ annotateLabel }}</span>
        </button>

        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-full)] px-2 py-0.5 text-ink-2 hover:bg-subtle hover:text-ink-1 transition-colors"
          @click="copySelected"
        >
          <Check v-if="copied" class="size-3 text-accent" />
          <Copy v-else class="size-3" />
          <span>{{ copied ? '已复制' : '摘录' }}</span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.ib-selection-bar {
  transform: translate(-50%, -100%);
  animation: ib-sel-pop 140ms var(--ease-snappy);
}

@keyframes ib-sel-pop {
  from {
    opacity: 0;
    transform: translate(-50%, calc(-100% + 5px)) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -100%) scale(1);
  }
}

.ib-tone-dot {
  width: 16px;
  height: 16px;
  border-radius: var(--radius-full);
  border: 1.5px solid var(--surface);
  box-shadow: 0 0 0 1px var(--neutral-3);
  cursor: pointer;
  transition: transform 140ms var(--ease-spring);
}

.ib-tone-dot:hover {
  transform: scale(1.18);
}

.ib-tone-dot--accent {
  background-color: var(--accent);
}

.ib-tone-dot--jade {
  background-color: var(--profile-jade);
}

.ib-tone-dot--amber {
  background-color: var(--profile-amber);
}

.ib-highlight-chip--accent {
  border-color: color-mix(in oklab, var(--accent) 40%, transparent);
  background-color: var(--accent-soft);
  color: var(--accent);
}

.ib-highlight-chip--jade {
  border-color: color-mix(in oklab, var(--profile-jade) 40%, transparent);
  background-color: color-mix(in oklab, var(--profile-jade) 14%, transparent);
  color: var(--profile-jade);
}

.ib-highlight-chip--amber {
  border-color: color-mix(in oklab, var(--profile-amber) 42%, transparent);
  background-color: color-mix(in oklab, var(--profile-amber) 14%, transparent);
  color: var(--profile-amber);
}

@media (prefers-reduced-motion: reduce) {
  .ib-selection-bar {
    animation: none;
  }
}
</style>
