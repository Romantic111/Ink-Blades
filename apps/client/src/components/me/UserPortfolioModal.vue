<script setup lang="ts">
/**
 * 访客查看他人作品集与荣誉勋章墙弹窗
 */
import { X } from 'lucide-vue-next';
import MePortfolioPanel from './MePortfolioPanel.vue';

defineProps<{
  uid: number | null;
}>();

const emit = defineEmits<{
  close: [];
}>();
</script>

<template>
  <div
    v-if="uid"
    class="fixed inset-0 z-40 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
    role="dialog"
    aria-modal="true"
    aria-label="作者作品集与勋章"
    data-testid="user-portfolio-modal"
    @click.self="emit('close')"
  >
    <div class="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-canvas shadow-lg">
      <div class="flex h-12 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-3)]">
        <span class="text-[length:var(--text-md)] font-bold text-ink-1">个人作品集与荣誉勋章</span>
        <button
          type="button"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
          aria-label="关闭作品集"
          @click="emit('close')"
        >
          <X class="size-4" />
        </button>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-3)]">
        <MePortfolioPanel :uid="uid" :editable="false" />
      </div>
    </div>
  </div>
</template>
