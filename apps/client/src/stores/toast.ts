/**
 * 全站流体通知岛 / 纸卡堆栈状态管理（对应 08-rm16-01 & 08-rm16-02）
 * 特性：
 * - 悬停或键盘聚焦时暂停自动倒计时，符合无障碍规范
 * - 优先通过 ariaNotify() 播报，并保留 aria-live 兜底区域
 * - 自动去重短时间内的重复提醒，最多同时堆叠 4 条
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';

export type ToastTone = 'info' | 'success' | 'accent' | 'warn';

export interface ToastNotice {
  id: number;
  title: string;
  body?: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs: number;
  createdAt: number;
}

export interface PushToastInput {
  title: string;
  body?: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  /** 自动消失时长（毫秒）；传 0 表示常驻直至手动关闭 */
  durationMs?: number;
}

const MAX_VISIBLE = 4;
const DEDUPE_WINDOW_MS = 1200;

interface TimerState {
  handle: ReturnType<typeof setTimeout> | null;
  remainingMs: number;
  startedAt: number;
}

export const useToastStore = defineStore('toast', () => {
  const items = ref<ToastNotice[]>([]);
  const liveAnnouncement = ref('');
  const paused = ref(false);

  let nextId = 1;
  const timers = new Map<number, TimerState>();

  function clearTimer(id: number): void {
    const state = timers.get(id);
    if (state?.handle) {
      clearTimeout(state.handle);
      state.handle = null;
    }
    timers.delete(id);
  }

  function armTimer(id: number, ms: number): void {
    if (ms <= 0) return;
    const prev = timers.get(id);
    if (prev?.handle) clearTimeout(prev.handle);
    if (paused.value) {
      timers.set(id, { handle: null, remainingMs: ms, startedAt: Date.now() });
      return;
    }
    const startedAt = Date.now();
    const handle = setTimeout(() => {
      dismiss(id);
    }, ms);
    timers.set(id, { handle, remainingMs: ms, startedAt });
  }

  function announce(notice: ToastNotice): void {
    const parts = [notice.title, notice.body].filter(Boolean);
    if (notice.actionLabel) {
      parts.push('包含快捷操作');
    }
    const text = parts.join('，');
    liveAnnouncement.value = text;
    if (typeof document !== 'undefined') {
      const docWithNotify = document as Document & { ariaNotify?: (msg: string) => void };
      if (typeof docWithNotify.ariaNotify === 'function') {
        try {
          docWithNotify.ariaNotify(text);
        } catch {
          // 回退至页面内置 aria-live 区域
        }
      }
    }
  }

  function push(input: PushToastInput): number {
    const title = input.title.trim();
    if (!title) return 0;
    const body = input.body?.trim() || undefined;
    const now = Date.now();

    // 防止短时间连续重复触发同一提醒
    const dup = items.value.find(
      (item) =>
        item.title === title &&
        item.body === body &&
        now - item.createdAt < DEDUPE_WINDOW_MS,
    );
    if (dup) {
      if (dup.durationMs > 0) {
        armTimer(dup.id, dup.durationMs);
      }
      return dup.id;
    }

    const durationMs = input.durationMs ?? 3800;
    const notice: ToastNotice = {
      id: nextId++,
      title,
      body,
      tone: input.tone ?? 'info',
      actionLabel: input.actionLabel,
      onAction: input.onAction,
      durationMs,
      createdAt: now,
    };

    const next = [notice, ...items.value];
    while (next.length > MAX_VISIBLE) {
      const dropped = next.pop();
      if (dropped) clearTimer(dropped.id);
    }
    items.value = next;

    if (durationMs > 0) {
      armTimer(notice.id, durationMs);
    }
    announce(notice);
    return notice.id;
  }

  function dismiss(id: number): void {
    clearTimer(id);
    items.value = items.value.filter((item) => item.id !== id);
  }

  function clear(): void {
    for (const id of Array.from(timers.keys())) {
      clearTimer(id);
    }
    items.value = [];
  }

  function pauseAll(): void {
    if (paused.value) return;
    paused.value = true;
    const now = Date.now();
    for (const [id, state] of timers.entries()) {
      if (state.handle) {
        clearTimeout(state.handle);
        state.handle = null;
        const elapsed = Math.max(0, now - state.startedAt);
        state.remainingMs = Math.max(400, state.remainingMs - elapsed);
        timers.set(id, state);
      }
    }
  }

  function resumeAll(): void {
    if (!paused.value) return;
    paused.value = false;
    for (const [id, state] of timers.entries()) {
      if (!state.handle && state.remainingMs > 0) {
        armTimer(id, state.remainingMs);
      }
    }
  }

  return {
    items,
    liveAnnouncement,
    paused,
    push,
    dismiss,
    clear,
    pauseAll,
    resumeAll,
  };
});
