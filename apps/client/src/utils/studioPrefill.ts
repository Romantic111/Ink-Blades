/**
 * 社区内容（广场帖子 / 荣誉殿堂 / 个人作品集）一键带稿跳转设计工坊的轻量桥接状态
 */
import { ref } from 'vue';

export interface StudioPrefillSkill {
  name: string;
  body: string;
}

export interface StudioPrefillPayload {
  sourceLabel: string;
  generalName?: string;
  title?: string;
  faction?: string;
  hp?: string;
  designer?: string;
  quote?: string;
  skills?: StudioPrefillSkill[];
  rawText?: string;
}

const pendingPrefill = ref<StudioPrefillPayload | null>(null);
const prefillVersion = ref(0);

export const STUDIO_OPEN_PREFILL_EVENT = 'ink-blades-open-studio-prefill';

/** 写入待载入稿件并通知主工作区切换至设计工坊 */
export function openStudioWithPrefill(payload: StudioPrefillPayload): void {
  pendingPrefill.value = payload;
  prefillVersion.value += 1;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(STUDIO_OPEN_PREFILL_EVENT, {
        detail: { sourceLabel: payload.sourceLabel },
      }),
    );
  }
}

/** 获取并消费最新待载入稿件 */
export function consumeStudioPrefill(): StudioPrefillPayload | null {
  const current = pendingPrefill.value;
  pendingPrefill.value = null;
  return current;
}

/** 供 Studio.vue 响应式监听新投递的稿件 */
export function useStudioPrefillSignal() {
  return {
    pendingPrefill,
    prefillVersion,
    consumeStudioPrefill,
  };
}
