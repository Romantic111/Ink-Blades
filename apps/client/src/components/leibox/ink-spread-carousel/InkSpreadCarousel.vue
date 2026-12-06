<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import { mountInkSpreadCarousel, type InkSpreadCarouselOptions } from "./InkSpreadCarouselEngine.js";
import type { MotionController } from "./motion-runtime";
const props = defineProps<{ options?: InkSpreadCarouselOptions }>();
const host = ref<HTMLDivElement | null>(null);
let controller: MotionController | undefined;
onMounted(() => { controller = mountInkSpreadCarousel(host.value!, props.options); });
watch(() => props.options, value => controller?.update(value ?? {}), { deep: true });
onBeforeUnmount(() => controller?.destroy());
</script>

<template><div ref="host" data-motion-component="ink-spread-carousel" /></template>
