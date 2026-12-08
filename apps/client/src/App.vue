<script setup lang="ts">
import { onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useContactsStore } from '@/stores/contacts';
import { useConversationsStore } from '@/stores/conversations';
import { useMomentsStore } from '@/stores/moments';
import { useNotificationsStore } from '@/stores/notifications';
import { usePlazaStore } from '@/stores/plaza';
import { useDesktopStore } from '@/stores/desktop';
import { useThemeStore } from '@/stores/theme';

const theme = useThemeStore();
const desktop = useDesktopStore();
const auth = useAuthStore();
const router = useRouter();

watch(() => auth.user, (user, previous) => {
  if (user || !previous) return;
  useConversationsStore().reset();
  useContactsStore().reset();
  useMomentsStore().reset();
  useNotificationsStore().reset();
  usePlazaStore().reset();
  if (router.currentRoute.value.meta.requiresAuth) void router.replace({ name: 'login' });
});

onMounted(() => {
  void theme.initTheme();
  void desktop.initDesktopSettings();
});
</script>

<template>
  <RouterView />
</template>
