<script setup lang="ts">
import { onMounted } from 'vue';
import { useThemeStore } from '@/stores/theme';

const theme = useThemeStore();

onMounted(() => {
  void theme.initTheme();
});
</script>

<template>
  <RouterView />
</template>
