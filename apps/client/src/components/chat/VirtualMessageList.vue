<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';
import { ArrowDown } from 'lucide-vue-next';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBubble from '@/components/ui/AppBubble.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppContextMenu, { type ContextMenuEntry } from '@/components/ui/AppContextMenu.vue';
import DesignerHoverCard from '@/components/ui/DesignerHoverCard.vue';
import type { ChatBubbleMessage } from '@/stores/conversations';
import { useProfileModalStore } from '@/stores/profileModal';

const profileModal = useProfileModalStore();

const props = withDefaults(
  defineProps<{
    messages: ChatBubbleMessage[];
    conversationKey: string;
    conversationType?: 'public' | 'group' | 'dm';
    pinnedIds?: Set<number>;
    hasMoreOlder?: boolean;
    loadingOlder?: boolean;
    loading?: boolean;
    canRecall: (msg: ChatBubbleMessage) => boolean;
    onLoadOlder?: () => Promise<number>;
  }>(),
  {
    conversationType: 'public',
    pinnedIds: () => new Set<number>(),
    hasMoreOlder: false,
    loadingOlder: false,
    loading: false,
    onLoadOlder: undefined,
  }
);

const emit = defineEmits<{
  recall: [msgId: number];
  mention: [msg: ChatBubbleMessage];
  quote: [msg: ChatBubbleMessage];
  pin: [msg: ChatBubbleMessage];
  previewImage: [payload: { src: string; filename: string }];
}>();

type VirtualRow =
  | { kind: 'divider'; key: string; label: string }
  | { kind: 'message'; key: string; msg: ChatBubbleMessage };

const scrollContainerRef = ref<HTMLElement | null>(null);
const isAtBottom = ref(true);
const pendingBelowCount = ref(0);
const highlightedMsgId = ref<number | null>(null);
let highlightTimer: number | null = null;
let prevCount = 0;
let prevLastId = 0;
let prevConvKey = '';

function formatTimeDivider(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const clock = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(date, now)) return clock;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return `昨天 ${clock}`;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${clock}`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

const rows = computed<VirtualRow[]>(() => {
  const list: VirtualRow[] = [];
  let lastDayKey = '';
  let lastMsgTs = 0;
  for (const msg of props.messages) {
    const d = new Date(msg.posted);
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const gapExceeded = lastMsgTs > 0 && msg.posted - lastMsgTs > 5 * 60 * 1000;
    if (dayKey !== lastDayKey || gapExceeded) {
      lastDayKey = dayKey;
      list.push({
        kind: 'divider',
        key: `div:${msg.id}`,
        label: formatTimeDivider(msg.posted),
      });
    }
    lastMsgTs = msg.posted;
    list.push({
      kind: 'message',
      key: `msg:${msg.id}`,
      msg,
    });
  }
  return list;
});

const virtualizerOptions = computed(() => ({
  count: rows.value.length,
  getScrollElement: () => scrollContainerRef.value,
  estimateSize: (index: number) => (rows.value[index]?.kind === 'divider' ? 36 : 86),
  overscan: 8,
  getItemKey: (index: number) => rows.value[index]?.key ?? index,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

function measureEl(el: unknown): void {
  if (el instanceof HTMLElement) {
    virtualizer.value.measureElement(el);
  }
}

function handleScroll(): void {
  const el = scrollContainerRef.value;
  if (!el) return;
  const distToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
  isAtBottom.value = distToBottom <= 100;
  if (isAtBottom.value) {
    pendingBelowCount.value = 0;
  }
}

async function scrollToBottom(smooth = false): Promise<void> {
  await nextTick();
  const count = rows.value.length;
  if (count > 0) {
    virtualizer.value.scrollToIndex(count - 1, {
      align: 'end',
      behavior: smooth ? 'smooth' : 'auto',
    });
  }
  const el = scrollContainerRef.value;
  if (el) {
    el.scrollTop = el.scrollHeight;
  }
  pendingBelowCount.value = 0;
  isAtBottom.value = true;
}

async function handleLoadOlder(): Promise<void> {
  if (!props.onLoadOlder) return;
  const el = scrollContainerRef.value;
  const prevScrollHeight = el?.scrollHeight ?? 0;
  const prevScrollTop = el?.scrollTop ?? 0;
  const added = await props.onLoadOlder();
  if (added > 0 && el) {
    await nextTick();
    const diff = el.scrollHeight - prevScrollHeight;
    if (diff > 0) {
      el.scrollTop = prevScrollTop + diff;
    }
  }
}

watch(
  () => [props.conversationKey, props.messages.length, props.messages.at(-1)?.id ?? 0] as const,
  async ([convKey, count, lastId]) => {
    const switched = convKey !== prevConvKey;
    const isInitialFill = prevCount === 0 && count > 0;
    const appendedNew = !switched && lastId > prevLastId && count > prevCount;

    if (switched || isInitialFill) {
      prevConvKey = convKey;
      prevCount = count;
      prevLastId = lastId;
      pendingBelowCount.value = 0;
      await scrollToBottom(false);
      return;
    }

    if (appendedNew) {
      const added = count - prevCount;
      const newestMsg = props.messages.at(-1);
      if (isAtBottom.value || newestMsg?.mine) {
        await scrollToBottom(true);
      } else {
        pendingBelowCount.value += added;
      }
    }

    prevConvKey = convKey;
    prevCount = count;
    prevLastId = lastId;
  },
  { flush: 'post' }
);

async function scrollToMessage(msgId: number): Promise<boolean> {
  const conversationKey = props.conversationKey;
  await nextTick();
  let idx = rows.value.findIndex((r) => r.kind === 'message' && r.msg.id === msgId);
  while (idx < 0 && props.conversationKey === conversationKey && props.hasMoreOlder && props.onLoadOlder) {
    const oldestId = props.messages[0]?.id;
    if (oldestId == null || msgId >= oldestId) break;
    try {
      if (!(await props.onLoadOlder())) return false;
    } catch {
      return false;
    }
    await nextTick();
    if (props.messages[0]?.id === oldestId) return false;
    idx = rows.value.findIndex((r) => r.kind === 'message' && r.msg.id === msgId);
  }
  if (props.conversationKey !== conversationKey) return false;
  if (idx >= 0) {
    virtualizer.value.scrollToIndex(idx, { align: 'center', behavior: 'smooth' });
    highlightedMsgId.value = msgId;
    if (highlightTimer !== null) window.clearTimeout(highlightTimer);
    highlightTimer = window.setTimeout(() => {
      highlightedMsgId.value = null;
      highlightTimer = null;
    }, 2200);
    return true;
  }
  return false;
}

function buildMessageMenu(msg: ChatBubbleMessage): ContextMenuEntry[] {
  if (msg.recalled) return [];
  const entries: ContextMenuEntry[] = [
    {
      id: `quote-${msg.id}`,
      label: '引用回复',
      action: () => emit('quote', msg),
    },
    {
      id: `copy-${msg.id}`,
      label: '复制消息内容',
      action: () => {
        if (msg.body) void navigator.clipboard?.writeText(msg.body);
      },
    },
  ];
  if (!msg.mine && props.conversationType !== 'dm') {
    entries.push({
      id: `mention-${msg.id}`,
      label: `@ ${msg.sender}`,
      action: () => emit('mention', msg),
    });
  }
  entries.push({
    id: `pin-${msg.id}`,
    label: props.pinnedIds.has(msg.id) ? '取消置顶消息' : '置顶消息',
    action: () => emit('pin', msg),
  });
  if (props.canRecall(msg)) {
    entries.push(
      { kind: 'separator', id: `sep-${msg.id}` },
      {
        id: `recall-${msg.id}`,
        label: '撤回此条消息',
        danger: true,
        action: () => emit('recall', msg.id),
      },
    );
  }
  return entries;
}

defineExpose({
  scrollToBottom,
  scrollToMessage,
});
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <div
      ref="scrollContainerRef"
      class="min-h-0 flex-1 overflow-y-auto px-[var(--space-2)] py-[var(--space-2)]"
      data-testid="virtual-message-scroller"
      @scroll="handleScroll"
    >
      <!-- 顶部加载更多历史按钮 / 顶部扫光占位 -->
      <div v-if="hasMoreOlder" class="mb-[var(--space-2)] flex flex-col items-center gap-2">
        <ShimmerSkeleton
          v-if="loadingOlder"
          variant="messages"
          :count="2"
          label="正在加载更早消息"
        />
        <AppButton
          v-else
          variant="ghost"
          size="sm"
          @click="handleLoadOlder"
        >
          <span>加载更早消息</span>
        </AppButton>
      </div>

      <ShimmerSkeleton
        v-if="loading && !messages.length"
        variant="messages"
        :count="5"
        label="正在加载聊天消息"
      />
      <p
        v-else-if="!messages.length"
        class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
      >
        还没有消息，打个招呼吧
      </p>

      <!-- @tanstack/vue-virtual 虚拟列表容器 -->
      <div
        v-else
        class="relative w-full"
        :style="{ height: `${totalSize}px` }"
        data-testid="virtual-message-list"
      >
        <div
          v-for="vItem in virtualItems"
          :key="String(vItem.key)"
          :ref="measureEl"
          :data-index="vItem.index"
          class="absolute top-0 left-0 w-full pb-[var(--space-2)]"
          :style="{ transform: `translateY(${vItem.start}px)` }"
        >
          <template v-if="rows[vItem.index]?.kind === 'divider'">
            <div class="flex justify-center py-[var(--space-half)]">
              <span class="rounded-[var(--radius-sm)] bg-subtle px-[var(--space-2)] py-[var(--space-half)] text-[length:var(--text-xs)] text-ink-3">
                {{ (rows[vItem.index] as Extract<VirtualRow, { kind: 'divider' }>).label }}
              </span>
            </div>
          </template>
          <template v-else-if="rows[vItem.index]?.kind === 'message'">
            <AppContextMenu :items="buildMessageMenu((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg)">
              <div>
                <AppBubble
                  :sender="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.sender"
                  :body="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.body"
                  :time="formatClock((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.posted)"
                  :mine="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.mine"
                  :show-header="conversationType !== 'dm'"
                  :recalled="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.recalled"
                  :can-recall="canRecall((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg)"
                  :can-pin="!(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.recalled"
                  :pinned="pinnedIds.has((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.id)"
                  :highlighted="highlightedMsgId === (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.id"
                  :mentions-me="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.mentionsMe"
                  :sender-clickable="Boolean((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid)"
                  :receipt-label="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.receiptLabel"
                  :read-by-names="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.readByNames"
                  @recall="emit('recall', (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.id)"
                  @mention="emit('mention', (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg)"
                  @quote="emit('quote', (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg)"
                  @pin="emit('pin', (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg)"
                  @click-sender="
                    (rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid &&
                      profileModal.open((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid!)
                  "
                  @jump-to-message="scrollToMessage($event)"
                  @preview-image="emit('previewImage', $event)"
                >
                  <template #avatar>
                    <DesignerHoverCard
                      v-if="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid"
                      :uid="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid"
                      :nickname="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.sender"
                      :has-avatar="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.hasAvatar"
                    >
                      <button
                        type="button"
                        class="shrink-0 cursor-pointer rounded-[var(--radius-full)] focus-visible:outline-2 focus-visible:outline-accent"
                        aria-label="查看发送者主页"
                        @click.stop="profileModal.open((rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.uid!)"
                      >
                        <AppAvatar
                          size="sm"
                          :src="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.avatarPath"
                          :has-image="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.hasAvatar"
                          :name="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.sender"
                        />
                      </button>
                    </DesignerHoverCard>
                    <AppAvatar
                      v-else
                      size="sm"
                      :src="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.avatarPath"
                      :has-image="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.hasAvatar"
                      :name="(rows[vItem.index] as Extract<VirtualRow, { kind: 'message' }>).msg.sender"
                    />
                  </template>
                </AppBubble>
              </div>
            </AppContextMenu>
          </template>
        </div>
      </div>
    </div>

    <!-- 回到底部悬浮按钮 -->
    <button
      v-if="!isAtBottom && messages.length > 0"
      type="button"
      class="absolute right-[var(--space-2)] bottom-[var(--space-2)] inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border border-line bg-surface px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] font-medium text-ink-1 shadow-md hover:bg-subtle cursor-pointer"
      @click="scrollToBottom(true)"
    >
      <ArrowDown class="size-3.5 text-accent" />
      <span>{{ pendingBelowCount > 0 ? `${pendingBelowCount} 条新消息` : '回到底部' }}</span>
    </button>
  </div>
</template>
