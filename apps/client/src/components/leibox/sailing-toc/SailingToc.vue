<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import { mountSailingToc, type SailingTocOptions } from "./SailingTocEngine.js";
import type { MotionController } from "./motion-runtime";
const props = defineProps<{ options?: SailingTocOptions }>();
const host = ref<HTMLDivElement | null>(null);
let controller: MotionController | undefined;
onMounted(() => { controller = mountSailingToc(host.value!, props.options); });
watch(() => props.options, value => controller?.update(value ?? {}), { deep: true });
onBeforeUnmount(() => controller?.destroy());
</script>

<template><div ref="host" data-motion-component="sailing-toc" /></template>
