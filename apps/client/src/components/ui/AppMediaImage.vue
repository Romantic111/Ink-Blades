<script setup lang="ts">
import { ref, watch } from 'vue';
import { fetchAuthorizedMedia } from '@/adapters/media';

const props = withDefaults(
  defineProps<{
    src: string;
    alt?: string;
    imgClass?: string;
  }>(),
  {
    alt: '动态图片',
    imgClass: 'size-full object-cover',
  }
);

const resolvedUrl = ref<string | null>(null);
const loading = ref(true);

watch(
  () => props.src,
  async (src, _prev, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    loading.value = true;
    resolvedUrl.value = null;
    if (!src) {
      loading.value = false;
      return;
    }
    const url = await fetchAuthorizedMedia(src);
    if (active) {
      resolvedUrl.value = url;
      loading.value = false;
    }
  },
  { immediate: true }
);
</script>

<template>
  <img
    v-if="resolvedUrl"
    :src="resolvedUrl"
    :alt="alt"
    :class="imgClass"
    @error="resolvedUrl = null"
  />
  <div
    v-else-if="loading"
    role="status"
    aria-busy="true"
    aria-label="正在加载图片"
    class="ib-shimmer size-full min-h-12"
  />
  <div
    v-else
    class="flex size-full min-h-12 items-center justify-center bg-subtle text-[length:var(--text-xs)] text-ink-3"
  >
    不可用
  </div>
</template>
