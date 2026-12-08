/**
 * 全局高清卡图与大图灯箱状态（支持多图翻页、缩放与一键保存原图）
 */
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

export interface LightboxImageItem {
  src: string;
  title?: string;
  filename?: string;
}

export const useLightboxStore = defineStore('lightbox', () => {
  const items = ref<LightboxImageItem[]>([]);
  const index = ref(0);

  const isOpen = computed(() => items.value.length > 0);
  const currentItem = computed<LightboxImageItem | null>(() => items.value[index.value] ?? null);

  function open(input: string | LightboxImageItem | LightboxImageItem[], startIndex = 0): void {
    const list = Array.isArray(input)
      ? input
      : [typeof input === 'string' ? { src: input } : input];
    const clean = list.filter((it) => Boolean(it?.src));
    if (!clean.length) return;
    items.value = clean;
    index.value = Math.min(clean.length - 1, Math.max(0, startIndex));
  }

  function close(): void {
    items.value = [];
    index.value = 0;
  }

  function prev(): void {
    if (items.value.length <= 1) return;
    index.value = (index.value - 1 + items.value.length) % items.value.length;
  }

  function next(): void {
    if (items.value.length <= 1) return;
    index.value = (index.value + 1) % items.value.length;
  }

  return {
    items,
    index,
    isOpen,
    currentItem,
    open,
    close,
    prev,
    next,
  };
});
