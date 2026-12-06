<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Camera, Lock, RefreshCw, X } from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import MomentsComposerDialog from './MomentsComposerDialog.vue';
import MomentsPostCard from './MomentsPostCard.vue';
import { useMomentsStore } from '@/stores/moments';

const store = useMomentsStore();

const composerOpen = ref(false);
const lightboxRef = ref<HTMLDialogElement | null>(null);
const lightboxSrc = ref('');

function openComposer(): void {
  composerOpen.value = true;
}

function openLightbox(src: string): void {
  lightboxSrc.value = src;
  const dialog = lightboxRef.value;
  if (dialog && !dialog.open) {
    dialog.showModal();
  }
}

function closeLightbox(): void {
  lightboxRef.value?.close();
}

onMounted(async () => {
  const dialog = lightboxRef.value;
  if (dialog && !('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) closeLightbox();
    });
  }

  await Promise.all([store.loadSummary(), store.loadTimeline()]);
});

defineExpose({ openComposer });
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏 -->
    <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <div class="flex min-w-0 items-center gap-[var(--space-1)]">
        <Lock class="size-4 shrink-0 text-accent" />
        <h2 class="m-0 truncate text-[length:var(--text-md)] font-semibold text-ink-1">
          <template v-if="store.filterMode === 'mine'">我的朋友圈</template>
          <template v-else-if="store.filterMode === 'friend'">
            {{ store.friendSummaries.find((f) => f.uid === store.selectedFriendUid)?.nickname ?? '好友' }}的朋友圈
          </template>
          <template v-else>好友朋友圈</template>
        </h2>
        <span class="hidden sm:inline rounded-[var(--radius-sm)] bg-subtle px-2 py-0.5 text-[length:var(--text-xs)] text-ink-3">
          仅双向好友可见
        </span>
      </div>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton size="sm" data-testid="moments-open-composer-btn" @click="openComposer">
          <Camera class="size-4" />
          <span>发朋友圈</span>
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          aria-label="刷新朋友圈"
          :loading="store.loading"
          @click="store.loadTimeline(); store.loadSummary()"
        >
          <RefreshCw class="size-4" />
        </AppButton>
      </div>
    </div>

    <!-- 移动端筛选快捷栏（< 768px） -->
    <div class="flex md:hidden shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <button
        type="button"
        class="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="store.filterMode === 'all' ? 'bg-accent-soft text-accent' : 'text-ink-2'"
        @click="store.selectFilter('all')"
      >
        全部好友
      </button>
      <button
        type="button"
        class="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="store.filterMode === 'mine' ? 'bg-accent-soft text-accent' : 'text-ink-2'"
        @click="store.selectFilter('mine')"
      >
        仅看自己
      </button>
      <button
        v-for="fr in store.friendSummaries"
        :key="fr.uid"
        type="button"
        class="shrink-0 rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-xs)] cursor-pointer"
        :class="
          store.filterMode === 'friend' && store.selectedFriendUid === fr.uid
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-line bg-canvas text-ink-2'
        "
        @click="store.selectFilter('friend', fr.uid)"
      >
        {{ fr.nickname }}
      </button>
    </div>

    <!-- 时间线主体 -->
    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
      <div class="mx-auto max-w-2xl space-y-[var(--space-2)]">
        <p
          v-if="store.error"
          class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent"
        >
          {{ store.error }}
        </p>

        <p v-if="store.loading && !store.posts.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
          正在加载私人朋友圈...
        </p>

        <div
          v-else-if="!store.posts.length"
          class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center space-y-[var(--space-2)]"
        >
          <p class="m-0 text-[length:var(--text-sm)] text-ink-3">
            当前范围内暂无好友朋友圈，发一条只给双向好友看的动态吧。
          </p>
          <AppButton size="sm" @click="openComposer">发一条朋友圈</AppButton>
        </div>

        <template v-else>
          <div class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-line shadow-sm">
            <MomentsPostCard
              v-for="post in store.posts"
              :key="post.id"
              :post="post"
              @preview-image="openLightbox"
            />
          </div>

          <div v-if="store.hasMore" class="flex justify-center py-[var(--space-2)]">
            <AppButton variant="secondary" :loading="store.loadingMore" @click="store.loadMore()">
              加载更早朋友圈
            </AppButton>
          </div>
        </template>
      </div>
    </div>

    <MomentsComposerDialog
      v-model:open="composerOpen"
      :on-publish="store.publishMoment"
    />

    <dialog
      ref="lightboxRef"
      closedby="any"
      aria-label="朋友圈大图预览"
      class="m-auto max-h-[90vh] max-w-[92vw] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-1)] shadow-lg"
    >
      <div class="relative">
        <button
          type="button"
          class="absolute top-2 right-2 z-10 inline-flex size-8 items-center justify-center rounded-[var(--radius-full)] bg-surface/90 border border-line text-ink-1 cursor-pointer"
          aria-label="关闭大图"
          @click="closeLightbox"
        >
          <X class="size-4" />
        </button>
        <AppMediaImage
          v-if="lightboxSrc"
          :src="lightboxSrc"
          alt="大图预览"
          img-class="max-h-[84vh] max-w-[88vw] rounded-[var(--radius-sm)] object-contain"
        />
      </div>
    </dialog>
  </div>
</template>
