<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { Bell, X } from 'lucide-vue-next';
import NotificationsList from './NotificationsList.vue';
import type { NotificationItem } from '@/api/schemas';
import { useNotificationsStore } from '@/stores/notifications';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  navigate: [item: NotificationItem];
}>();

const store = useNotificationsStore();
const dialogRef = ref<HTMLDialogElement | null>(null);

function closeDrawer(): void {
  emit('update:open', false);
}

function handleNavigate(item: NotificationItem): void {
  closeDrawer();
  emit('navigate', item);
}

watch(
  () => props.open,
  (next) => {
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (next) {
      void store.loadNotifications();
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }
);

onMounted(() => {
  const dialog = dialogRef.value;
  if (!dialog) return;
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) closeDrawer();
    });
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    closedby="any"
    aria-labelledby="notifications-drawer-title"
    class="mr-0 ml-auto my-0 h-full max-h-none w-[min(100vw,420px)] border-l border-line bg-surface p-0 text-ink-1 shadow-lg"
    @close="closeDrawer"
  >
    <div class="flex h-full flex-col">
      <div class="flex shrink-0 items-center justify-between border-b border-line px-[var(--space-2)] py-[var(--space-2)]">
        <div class="flex items-center gap-[var(--space-1)]">
          <Bell class="size-5 text-accent" />
          <h1 id="notifications-drawer-title" class="m-0 text-[length:var(--text-md)] font-semibold">
            通知中心
          </h1>
        </div>
        <button
          type="button"
          class="inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink-1 cursor-pointer"
          aria-label="关闭通知中心"
          autofocus
          @click="closeDrawer"
        >
          <X class="size-4" />
        </button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
        <NotificationsList @navigate="handleNavigate" />
      </div>
    </div>
  </dialog>
</template>
