<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  Folder,
  FolderPlus,
  MessageSquareMore,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-vue-next';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import BouncyInviteCapsule, { type BouncyInviteItem } from '@/components/ui/BouncyInviteCapsule.vue';
import { useContactsStore, type ContactsSection } from '@/stores/contacts';
import { useNotificationsStore } from '@/stores/notifications';

const store = useContactsStore();
const notifications = useNotificationsStore();

const incomingCapsuleItems = computed<BouncyInviteItem[]>(() =>
  store.incomingRequests.map((req) => ({
    id: req.uid,
    name: req.nickname,
    subtitle: '请求添加你为好友',
    badge: `#${req.uid}`,
    avatarSrc: req.hasAvatar ? `/api/platform/avatar/${req.uid}` : null,
    hasAvatar: Boolean(req.hasAvatar),
  })),
);

const newCategoryName = ref('');
const showNewCategory = ref(false);
const renamingId = ref<number | null>(null);
const renameDraft = ref('');
const catError = ref('');

const sections: Array<{ key: ContactsSection; label: string }> = [
  { key: 'friends', label: '我的好友' },
  { key: 'requests', label: '新朋友与邀请' },
  { key: 'groups', label: '已加入群聊' },
  { key: 'discover', label: '找人 / 添加好友' },
];

function selectSection(section: ContactsSection): void {
  store.activeSection = section;
  store.closeProfile();
}

function selectCategory(cat: number | 'all' | 'uncategorized'): void {
  store.activeSection = 'friends';
  store.selectedCategoryId = cat;
  store.closeProfile();
}

async function handleCreateCategory(): Promise<void> {
  const name = newCategoryName.value.trim();
  if (!name) return;
  catError.value = '';
  try {
    await store.createCategory(name);
    newCategoryName.value = '';
    showNewCategory.value = false;
  } catch (err) {
    catError.value = err instanceof Error ? err.message : '创建分组失败。';
  }
}

async function handleRenameCategory(catId: number): Promise<void> {
  const name = renameDraft.value.trim();
  if (!name) return;
  catError.value = '';
  try {
    await store.renameCategory(catId, name);
    renamingId.value = null;
  } catch (err) {
    catError.value = err instanceof Error ? err.message : '重命名分组失败。';
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- 顶部本地过滤与刷新（统一 h-14 高度对齐全站各模块） -->
    <div class="flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-2.5">
      <div class="relative flex-1">
        <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
        <input
          v-model="store.filterQuery"
          type="search"
          placeholder="筛选好友昵称或 UID..."
          class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
        />
      </div>
      <AppButton
        variant="ghost"
        size="sm"
        class="size-9 shrink-0 px-0"
        aria-label="刷新通讯录"
        :loading="store.loading"
        @click="store.loadContacts()"
      >
        <RefreshCw class="size-4" aria-hidden="true" />
      </AppButton>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] space-y-[var(--space-3)]">
      <!-- 好友申请弹性收纳胶囊（有待处理好友请求时置顶折叠提示） -->
      <BouncyInviteCapsule
        v-if="incomingCapsuleItems.length"
        title="新朋友申请"
        :items="incomingCapsuleItems"
        accept-label="同意"
        decline-label="忽略"
        @accept="store.acceptFriendRequest(Number($event))"
        @decline="store.removeFriend(Number($event))"
      />

      <!-- 主功能入口 -->
      <section class="space-y-0.5">
        <button
          v-for="sec in sections"
          :key="sec.key"
          type="button"
          :aria-current="store.activeSection === sec.key && !store.selectedProfile ? 'page' : undefined"
          class="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-[length:var(--text-sm)] font-medium transition-colors cursor-pointer"
          :class="
            store.activeSection === sec.key && !store.selectedProfile
              ? 'bg-accent-soft text-accent font-semibold'
              : 'text-ink-1 hover:bg-subtle'
          "
          :data-testid="`contacts-nav-${sec.key}`"
          @click="selectSection(sec.key)"
        >
          <span class="flex items-center gap-2">
            <UserCheck v-if="sec.key === 'friends'" class="size-4 shrink-0" />
            <UserPlus v-else-if="sec.key === 'requests'" class="size-4 shrink-0" />
            <MessageSquareMore v-else-if="sec.key === 'groups'" class="size-4 shrink-0" />
            <Users v-else class="size-4 shrink-0" />
            <span>{{ sec.label }}</span>
          </span>
          <AppBadge
            v-if="sec.key === 'requests' && store.pendingCount > 0"
            :count="store.pendingCount"
          />
          <AppBadge
            v-else-if="sec.key === 'requests' && notifications.friendUnread > 0"
            variant="dot"
          />
          <AppBadge
            v-else-if="sec.key === 'friends'"
            variant="neutral"
            :label="String(store.acceptedFriends.length)"
          />
          <AppBadge
            v-else-if="sec.key === 'groups'"
            variant="neutral"
            :label="String(store.groups.length)"
          />
        </button>
      </section>

      <!-- 好友分组管理 -->
      <section class="space-y-[var(--space-1)]">
        <div class="flex items-center justify-between px-[var(--space-1)]">
          <h2 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-3">
            好友分组
          </h2>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[length:var(--text-xs)] text-accent hover:bg-accent-soft cursor-pointer"
            data-testid="contacts-new-category-btn"
            @click="showNewCategory = !showNewCategory"
          >
            <FolderPlus class="size-3.5" />
            <span>新建分组</span>
          </button>
        </div>

        <form v-if="showNewCategory" class="flex items-center gap-1" @submit.prevent="handleCreateCategory">
          <input
            v-model="newCategoryName"
            type="text"
            maxlength="16"
            placeholder="分组名称（1-16字）"
            data-testid="contacts-category-input"
            class="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <AppButton type="submit" size="sm" data-testid="contacts-category-submit">创建</AppButton>
        </form>
        <p v-if="catError" class="m-0 px-[var(--space-1)] text-[length:var(--text-xs)] text-accent">{{ catError }}</p>

        <div class="space-y-0.5">
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-half)] text-left text-[length:var(--text-xs)] transition-colors cursor-pointer"
            :class="
              store.activeSection === 'friends' && store.selectedCategoryId === 'all'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-2 hover:bg-subtle'
            "
            @click="selectCategory('all')"
          >
            <Folder class="size-3.5" />
            <span>全部好友</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-half)] text-left text-[length:var(--text-xs)] transition-colors cursor-pointer"
            :class="
              store.activeSection === 'friends' && store.selectedCategoryId === 'uncategorized'
                ? 'bg-accent-soft text-accent font-medium'
                : 'text-ink-2 hover:bg-subtle'
            "
            @click="selectCategory('uncategorized')"
          >
            <Folder class="size-3.5" />
            <span>未分组好友</span>
          </button>

          <div
            v-for="cat in store.categories"
            :key="cat.id"
            class="group flex items-center justify-between gap-1 rounded-[var(--radius-sm)] px-[var(--space-2)] py-[var(--space-half)]"
            :class="
              store.activeSection === 'friends' && store.selectedCategoryId === cat.id
                ? 'bg-accent-soft text-accent'
                : 'text-ink-2 hover:bg-subtle'
            "
          >
            <form
              v-if="renamingId === cat.id"
              class="flex flex-1 items-center gap-1"
              @submit.prevent="handleRenameCategory(cat.id)"
            >
              <input
                v-model="renameDraft"
                type="text"
                maxlength="16"
                class="h-7 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line bg-surface px-1.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <button type="submit" class="text-[length:var(--text-xs)] text-accent cursor-pointer">保存</button>
            </form>
            <template v-else>
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 text-left text-[length:var(--text-xs)] cursor-pointer"
                @click="selectCategory(cat.id)"
              >
                <Folder class="size-3.5 shrink-0" />
                <span class="truncate">{{ cat.name }}</span>
              </button>
              <div class="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                <button
                  type="button"
                  aria-label="重命名分组"
                  class="text-ink-3 hover:text-ink-1 cursor-pointer"
                  @click="
                    renamingId = cat.id;
                    renameDraft = cat.name;
                  "
                >
                  <Pencil class="size-3" />
                </button>
                <button
                  type="button"
                  aria-label="删除分组"
                  class="text-ink-3 hover:text-accent cursor-pointer"
                  @click="store.deleteCategory(cat.id)"
                >
                  <Trash2 class="size-3" />
                </button>
              </div>
            </template>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
