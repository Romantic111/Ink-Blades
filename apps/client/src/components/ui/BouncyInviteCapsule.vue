<script setup lang="ts">
/**
 * 待处理申请与邀请弹性收纳胶囊（灵感源自 LeiBox bouncy-access）
 * 收起态为一行紧凑堆叠头像胶囊，点击后弹簧展开明细审批列表，支持双风格全 Token 配色。
 */
import { computed, ref, watch } from 'vue';
import { Check, ChevronDown, X } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';

export interface BouncyInviteItem {
  id: string | number;
  name: string;
  subtitle: string;
  badge?: string;
  avatarSrc?: string | null;
  hasAvatar?: boolean;
  busy?: boolean;
}

const props = withDefaults(
  defineProps<{
    title: string;
    items: BouncyInviteItem[];
    acceptLabel?: string;
    declineLabel?: string;
    defaultExpanded?: boolean;
  }>(),
  {
    acceptLabel: '接受',
    declineLabel: '忽略',
    defaultExpanded: false,
  },
);

const emit = defineEmits<{
  (e: 'accept', id: string | number): void;
  (e: 'decline', id: string | number): void;
}>();

const expanded = ref(props.defaultExpanded);
const previewItems = computed(() => props.items.slice(0, 3));

watch(
  () => props.items.length,
  (len) => {
    if (len === 0) expanded.value = false;
  },
);
</script>

<template>
  <div
    v-if="items.length"
    class="ib-bouncy-capsule overflow-hidden rounded-[var(--radius-md)] border border-accent/45 bg-accent-soft/75 transition-shadow"
    :data-expanded="String(expanded)"
    data-testid="bouncy-invite-capsule"
  >
    <!-- 紧凑折叠触发栏：堆叠头像 + 数量徽章 -->
    <button
      type="button"
      class="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-accent-soft"
      :aria-expanded="expanded"
      data-testid="bouncy-invite-trigger"
      @click="expanded = !expanded"
    >
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex -space-x-2" aria-hidden="true">
          <div
            v-for="item in previewItems"
            :key="`av:${item.id}`"
            class="rounded-[var(--radius-full)] ring-2 ring-surface"
          >
            <AppAvatar
              size="sm"
              :src="item.avatarSrc ?? null"
              :has-image="Boolean(item.hasAvatar)"
              :name="item.name"
            />
          </div>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="truncate text-[length:var(--text-xs)] font-bold text-accent">
              {{ title }}
            </span>
            <span class="shrink-0 rounded-[var(--radius-full)] bg-accent px-1.5 py-0.5 text-[10px] leading-none font-bold text-accent-ink tabular-nums">
              {{ items.length }}
            </span>
          </div>
          <p class="m-0 truncate text-[11px] text-ink-2">
            {{ expanded ? '点击收起待办列表' : `${items[0]?.name}${items.length > 1 ? ` 等 ${items.length} 条待处理` : ' 发来申请'}` }}
          </p>
        </div>
      </div>

      <ChevronDown
        class="size-4 shrink-0 text-accent transition-transform duration-250"
        :class="expanded ? 'rotate-180' : ''"
        aria-hidden="true"
      />
    </button>

    <!-- 弹簧展开明细列表 -->
    <div class="ib-bouncy-body" :class="expanded ? 'ib-bouncy-body--open' : ''">
      <div class="min-h-0 overflow-hidden">
        <div class="space-y-1.5 border-t border-accent/25 bg-surface/85 p-2">
          <div
            v-for="(item, idx) in items"
            :key="item.id"
            class="ib-bouncy-row rounded-[var(--radius-sm)] border border-hairline bg-canvas p-2 space-y-1.5"
            :style="{ '--stagger': String(idx) }"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-[length:var(--text-xs)] font-semibold text-ink-1">
                {{ item.name }}
              </span>
              <span v-if="item.badge" class="shrink-0 text-[10px] text-ink-3 font-[family-name:var(--font-mono)]">
                {{ item.badge }}
              </span>
            </div>
            <p class="m-0 text-[length:var(--text-xs)] text-ink-2 break-words">
              {{ item.subtitle }}
            </p>
            <div class="flex items-center gap-1.5">
              <AppButton
                size="sm"
                class="h-7 px-2.5 text-[length:var(--text-xs)]"
                :loading="item.busy"
                @click="emit('accept', item.id)"
              >
                <Check class="size-3.5" />
                <span>{{ acceptLabel }}</span>
              </AppButton>
              <AppButton
                variant="secondary"
                size="sm"
                class="h-7 px-2.5 text-[length:var(--text-xs)]"
                :disabled="item.busy"
                @click="emit('decline', item.id)"
              >
                <X class="size-3.5" />
                <span>{{ declineLabel }}</span>
              </AppButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ib-bouncy-body {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 300ms var(--ease-spring);
}

.ib-bouncy-body--open {
  grid-template-rows: 1fr;
}

.ib-bouncy-body--open .ib-bouncy-row {
  animation: ib-bouncy-in 240ms var(--ease-spring) backwards;
  animation-delay: min(calc(var(--stagger, 0) * 35ms), 180ms);
}

@keyframes ib-bouncy-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ib-bouncy-body {
    transition: none;
  }

  .ib-bouncy-body--open .ib-bouncy-row {
    animation: none;
  }
}
</style>
