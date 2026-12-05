<script setup lang="ts">
import { Lock, Plus, RefreshCw, Search, User, Users } from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useMomentsStore } from '@/stores/moments';

defineEmits<{
  openComposer: [];
}>();

const store = useMomentsStore();

function handleSearch(): void {
  void store.loadTimeline();
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex items-center gap-[var(--space-1)] border-b border-line p-[var(--space-2)]">
      <form class="relative flex-1" @submit.prevent="handleSearch">
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <input
          v-model="store.searchQuery"
          type="search"
          placeholder="搜索好友朋友圈..."
          class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          @search="handleSearch"
        />
      </form>
      <AppButton
        size="sm"
        aria-label="发朋友圈"
        title="发朋友圈"
        @click="$emit('openComposer')"
      >
        <Plus class="size-4" />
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

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-2)]">
      <!-- 隐私作用域说明卡片 -->
      <div class="rounded-[var(--radius-md)] border border-line bg-canvas p-[var(--space-2)] space-y-1">
        <div class="flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-accent">
          <Lock class="size-3.5" />
          <span>私人空间 · 仅双向好友</span>
        </div>
        <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
          已连接 {{ store.friendCount }} 位双向好友，与公开广场完全隔离，不可转发扩散。
        </p>
      </div>

      <!-- 视角筛选 -->
      <section class="space-y-0.5">
        <button
          type="button"
          class="flex w-full items-center gap-[var(--space-1)] rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
          :class="store.filterMode === 'all' ? 'bg-accent-soft text-accent' : 'text-ink-1 hover:bg-subtle'"
          @click="store.selectFilter('all')"
        >
          <Users class="size-4 shrink-0" />
          <span>全部好友动态</span>
        </button>

        <button
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
          :class="store.filterMode === 'mine' ? 'bg-accent-soft text-accent' : 'text-ink-1 hover:bg-subtle'"
          data-testid="moments-filter-mine"
          @click="store.selectFilter('mine')"
        >
          <span class="flex items-center gap-[var(--space-1)]">
            <User class="size-4 shrink-0" />
            <span>仅看我自己</span>
          </span>
          <AppBadge variant="neutral" :label="String(store.myMomentsCount)" />
        </button>
      </section>

      <!-- 按好友筛选 -->
      <section class="space-y-[var(--space-1)]">
        <h2 class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] font-semibold text-ink-3">
          好友列表（{{ store.friendSummaries.length }}）
        </h2>
        <p v-if="!store.friendSummaries.length" class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
          暂无已确认的双向好友
        </p>
        <div v-else class="space-y-0.5">
          <button
            v-for="fr in store.friendSummaries"
            :key="fr.uid"
            type="button"
            class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-1)] text-left text-[length:var(--text-sm)] transition-colors cursor-pointer"
            :class="
              store.filterMode === 'friend' && store.selectedFriendUid === fr.uid
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-2 hover:bg-subtle hover:text-ink-1'
            "
            :data-testid="`moments-friend-filter-${fr.uid}`"
            @click="store.selectFilter('friend', fr.uid)"
          >
            <span class="flex min-w-0 items-center gap-[var(--space-1)]">
              <AppAvatar
                size="sm"
                :src="fr.hasAvatar ? `/api/platform/avatar/${fr.uid}` : null"
                :has-image="fr.hasAvatar"
                :name="fr.nickname"
              />
              <span class="truncate">{{ fr.nickname }}</span>
            </span>
            <AppBadge v-if="fr.postCount > 0" variant="neutral" :label="String(fr.postCount)" />
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
