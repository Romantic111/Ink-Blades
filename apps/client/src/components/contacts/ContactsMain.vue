<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import {
  ArrowLeft,
  Camera,
  Check,
  MessageSquare,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useContactsStore, type ContactsSection } from '@/stores/contacts';
import { useNotificationsStore } from '@/stores/notifications';

const emit = defineEmits<{
  openDm: [uid: number];
  openGroup: [groupId: number];
  openMoments: [uid: number];
  openCreateGroup: [];
}>();

const store = useContactsStore();
const notifications = useNotificationsStore();
const directUidInput = ref('');
const actionMessage = ref('');
const confirmRemoveUid = ref<number | null>(null);
const mobileNewCat = ref('');

const mobileSections: Array<{ key: ContactsSection; label: string }> = [
  { key: 'friends', label: '好友' },
  { key: 'requests', label: '新朋友' },
  { key: 'groups', label: '群聊' },
  { key: 'discover', label: '找人' },
];

async function handleDirectAdd(): Promise<void> {
  const uid = Number(directUidInput.value.trim());
  if (!Number.isSafeInteger(uid) || uid < 1) {
    actionMessage.value = '请输入有效的数字 UID。';
    return;
  }
  actionMessage.value = '';
  try {
    await store.sendFriendRequest(uid);
    directUidInput.value = '';
    actionMessage.value = `已向 UID #${uid} 发送好友申请。`;
  } catch (err) {
    actionMessage.value = err instanceof Error ? err.message : '发送好友申请失败。';
  }
}

async function handleRemoveFriend(uid: number): Promise<void> {
  if (confirmRemoveUid.value !== uid) {
    confirmRemoveUid.value = uid;
    return;
  }
  await store.removeFriend(uid);
  confirmRemoveUid.value = null;
}

async function handleMobileCreateCat(): Promise<void> {
  const name = mobileNewCat.value.trim();
  if (!name) return;
  await store.createCategory(name);
  mobileNewCat.value = '';
}

function handleCategorySelectChange(event: Event): void {
  const v = (event.target as HTMLSelectElement).value;
  store.selectedCategoryId = v === 'all' || v === 'uncategorized' ? v : Number(v);
}

async function handleFriendCategoryChange(uid: number, event: Event): Promise<void> {
  const val = (event.target as HTMLSelectElement).value;
  await store.moveFriendCategory(uid, val ? Number(val) : null);
}

watch(
  () => store.activeSection,
  (sec) => {
    if (sec === 'requests' && notifications.friendUnread > 0) {
      void notifications.markCategoryRead('friend');
    }
  }
);

onMounted(() => {
  if (store.activeSection === 'requests' && notifications.friendUnread > 0) {
    void notifications.markCategoryRead('friend');
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏 -->
    <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          v-if="store.selectedProfile"
          variant="ghost"
          size="sm"
          @click="store.closeProfile()"
        >
          <ArrowLeft class="size-4" />
          <span>返回</span>
        </AppButton>
        <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
          <template v-if="store.selectedProfile">用户档案</template>
          <template v-else-if="store.activeSection === 'requests'">新朋友与群聊邀请</template>
          <template v-else-if="store.activeSection === 'groups'">已加入群聊</template>
          <template v-else-if="store.activeSection === 'discover'">找人 / 添加好友</template>
          <template v-else>好友通讯录</template>
        </h2>
      </div>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          @click="emit('openCreateGroup')"
        >
          <Plus class="size-4" />
          <span>建群</span>
        </AppButton>
        <AppButton
          size="sm"
          @click="
            store.closeProfile();
            store.activeSection = 'discover';
          "
        >
          <UserPlus class="size-4" />
          <span>加好友</span>
        </AppButton>
      </div>
    </div>

    <!-- 移动端导航条 (< 768px) -->
    <div class="flex md:hidden shrink-0 items-center gap-1 border-b border-line bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <button
        v-for="sec in mobileSections"
        :key="sec.key"
        type="button"
        class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="
          store.activeSection === sec.key && !store.selectedProfile
            ? 'bg-accent-soft text-accent'
            : 'text-ink-2'
        "
        @click="
          store.closeProfile();
          store.activeSection = sec.key;
        "
      >
        <span>{{ sec.label }}</span>
        <AppBadge v-if="sec.key === 'requests' && store.pendingCount > 0" :count="store.pendingCount" />
        <AppBadge v-else-if="sec.key === 'requests' && notifications.friendUnread > 0" variant="dot" />
      </button>
    </div>

    <!-- 主内容区 -->
    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
      <div class="mx-auto max-w-3xl space-y-[var(--space-2)]">
        <p v-if="store.error" class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent">
          {{ store.error }}
        </p>

        <!-- 用户档案详情 -->
        <div
          v-if="store.selectedProfile"
          class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-3)]"
          data-testid="contacts-profile-card"
        >
          <div class="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
            <div class="flex items-center gap-[var(--space-2)]">
              <AppAvatar
                size="lg"
                :src="store.selectedProfile.hasAvatar ? `/api/platform/avatar/${store.selectedProfile.uid}` : null"
                :has-image="store.selectedProfile.hasAvatar"
                :name="store.selectedProfile.nickname"
              />
              <div>
                <div class="flex items-center gap-1.5">
                  <h3 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
                    {{ store.selectedProfile.nickname }}
                  </h3>
                  <AppBadge variant="accent" :label="'Lv' + store.selectedProfile.level" />
                </div>
                <p class="mt-0.5 mb-0 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                  UID #{{ store.selectedProfile.uid }}
                </p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-[var(--space-1)]">
              <AppButton
                :variant="store.selectedProfile.following ? 'secondary' : 'ghost'"
                size="sm"
                @click="store.toggleFollowProfile(store.selectedProfile.uid, store.selectedProfile.following)"
              >
                <UserCheck v-if="store.selectedProfile.following" class="size-4 text-accent" />
                <UserPlus v-else class="size-4" />
                <span>{{ store.selectedProfile.following ? '已关注' : '关注' }}</span>
              </AppButton>

              <template v-if="store.selectedProfile.friendState === 'friends'">
                <AppButton size="sm" @click="emit('openDm', store.selectedProfile.uid)">
                  <MessageSquare class="size-4" />
                  <span>发消息</span>
                </AppButton>
                <AppButton variant="secondary" size="sm" @click="emit('openMoments', store.selectedProfile.uid)">
                  <Camera class="size-4" />
                  <span>Ta的朋友圈</span>
                </AppButton>
              </template>
              <AppButton
                v-else-if="store.selectedProfile.friendState === 'incoming'"
                size="sm"
                @click="store.acceptFriendRequest(store.selectedProfile.uid)"
              >
                <Check class="size-4" />
                <span>接受好友请求</span>
              </AppButton>
              <AppButton
                v-else-if="store.selectedProfile.friendState === 'outgoing'"
                variant="secondary"
                size="sm"
                disabled
              >
                已发送好友申请
              </AppButton>
              <AppButton
                v-else
                size="sm"
                @click="store.sendFriendRequest(store.selectedProfile.uid)"
              >
                <UserPlus class="size-4" />
                <span>加为好友</span>
              </AppButton>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-[var(--space-2)] border-t border-line pt-[var(--space-2)] text-center">
            <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-2)]">
              <div class="text-[length:var(--text-lg)] font-bold text-ink-1">{{ store.selectedProfile.postsCount }}</div>
              <div class="text-[length:var(--text-xs)] text-ink-3">公开动态</div>
            </div>
            <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-2)]">
              <div class="text-[length:var(--text-lg)] font-bold text-ink-1">{{ store.selectedProfile.followersCount }}</div>
              <div class="text-[length:var(--text-xs)] text-ink-3">粉丝</div>
            </div>
            <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-2)]">
              <div class="text-[length:var(--text-lg)] font-bold text-ink-1">{{ store.selectedProfile.followingCount }}</div>
              <div class="text-[length:var(--text-xs)] text-ink-3">关注</div>
            </div>
          </div>
        </div>

        <!-- 1. 好友列表 -->
        <template v-else-if="store.activeSection === 'friends'">
          <!-- 移动端分组筛选与快速建组 -->
          <div class="flex md:hidden flex-wrap items-center gap-1.5">
            <select
              :value="String(store.selectedCategoryId)"
              aria-label="选择好友分组"
              class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
              @change="handleCategorySelectChange"
            >
              <option value="all">全部分组 ({{ store.acceptedFriends.length }})</option>
              <option value="uncategorized">未分组</option>
              <option v-for="c in store.categories" :key="c.id" :value="String(c.id)">
                {{ c.name }}
              </option>
            </select>
            <form class="flex flex-1 items-center gap-1" @submit.prevent="handleMobileCreateCat">
              <input
                v-model="mobileNewCat"
                type="text"
                maxlength="16"
                placeholder="新建分组..."
                class="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
              />
              <AppButton type="submit" variant="secondary" size="sm">建组</AppButton>
            </form>
          </div>

          <p
            v-if="!store.filteredFriends.length"
            class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
          >
            当前分组暂无双向好友，点击右上角「加好友」按 UID 或昵称搜索添加。
          </p>

          <div v-else class="space-y-[var(--space-1)]">
            <div
              v-for="fr in store.filteredFriends"
              :key="fr.uid"
              class="flex flex-wrap items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm"
              :data-testid="`friend-row-${fr.uid}`"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-[var(--space-2)] text-left cursor-pointer"
                @click="store.loadProfile(fr.uid)"
              >
                <AppAvatar
                  size="md"
                  :src="fr.hasAvatar ? `/api/platform/avatar/${fr.uid}` : null"
                  :has-image="fr.hasAvatar"
                  :name="fr.nickname"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate font-semibold text-[length:var(--text-base)] text-ink-1">{{ fr.nickname }}</span>
                    <AppBadge variant="neutral" :label="'Lv' + fr.level" />
                  </div>
                  <span class="text-[length:var(--text-xs)] text-ink-3">#{{ fr.uid }}</span>
                </div>
              </button>

              <div class="flex flex-wrap items-center gap-[var(--space-1)]">
                <select
                  :value="fr.categoryId ?? ''"
                  aria-label="移动好友分组"
                  :data-testid="`friend-category-select-${fr.uid}`"
                  class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
                  @change="handleFriendCategoryChange(fr.uid, $event)"
                >
                  <option value="">未分组</option>
                  <option v-for="c in store.categories" :key="c.id" :value="String(c.id)">
                    {{ c.name }}
                  </option>
                </select>

                <AppButton size="sm" :data-testid="`friend-dm-btn-${fr.uid}`" @click="emit('openDm', fr.uid)">
                  <MessageSquare class="size-3.5" />
                  <span>发消息</span>
                </AppButton>

                <AppButton variant="secondary" size="sm" @click="emit('openMoments', fr.uid)">
                  <Camera class="size-3.5" />
                  <span>朋友圈</span>
                </AppButton>

                <AppButton
                  :variant="confirmRemoveUid === fr.uid ? 'danger' : 'ghost'"
                  size="sm"
                  @click="handleRemoveFriend(fr.uid)"
                >
                  <UserMinus class="size-3.5" />
                  <span>{{ confirmRemoveUid === fr.uid ? '确认删除' : '删除' }}</span>
                </AppButton>
              </div>
            </div>
          </div>
        </template>

        <!-- 2. 新的朋友与群邀请 -->
        <template v-else-if="store.activeSection === 'requests'">
          <section class="space-y-[var(--space-1)]">
            <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-2">
              收到的好友申请（{{ store.incomingRequests.length }}）
            </h3>
            <p v-if="!store.incomingRequests.length" class="m-0 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-3">
              暂无待处理的好友申请。
            </p>
            <div
              v-for="req in store.incomingRequests"
              :key="`in:${req.uid}`"
              class="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
              :data-testid="`incoming-friend-req-${req.uid}`"
            >
              <div class="flex items-center gap-[var(--space-1)]">
                <AppAvatar
                  size="md"
                  :src="req.hasAvatar ? `/api/platform/avatar/${req.uid}` : null"
                  :has-image="req.hasAvatar"
                  :name="req.nickname"
                />
                <div>
                  <div class="font-semibold text-[length:var(--text-base)]">{{ req.nickname }}</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">#{{ req.uid }} · Lv{{ req.level }}</div>
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <AppButton size="sm" :data-testid="`accept-friend-btn-${req.uid}`" @click="store.acceptFriendRequest(req.uid)">
                  <Check class="size-3.5" />
                  <span>同意</span>
                </AppButton>
                <AppButton variant="secondary" size="sm" @click="store.removeFriend(req.uid)">
                  <X class="size-3.5" />
                  <span>拒绝</span>
                </AppButton>
              </div>
            </div>
          </section>

          <section class="space-y-[var(--space-1)]">
            <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-2">
              待处理群聊邀请（{{ store.invitations.length }}）
            </h3>
            <p v-if="!store.invitations.length" class="m-0 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-3">
              暂无待处理的群聊邀请。
            </p>
            <div
              v-for="inv in store.invitations"
              :key="`ginv:${inv.id}`"
              class="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
            >
              <div>
                <div class="font-semibold text-[length:var(--text-base)]">{{ inv.name }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">{{ inv.inviter }} 邀请你加入</div>
              </div>
              <div class="flex items-center gap-1.5">
                <AppButton size="sm" @click="store.respondGroupInvitation(inv.id, 'accept')">接受</AppButton>
                <AppButton variant="secondary" size="sm" @click="store.respondGroupInvitation(inv.id, 'decline')">忽略</AppButton>
              </div>
            </div>
          </section>

          <section v-if="store.outgoingRequests.length" class="space-y-[var(--space-1)]">
            <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-2">
              我发出的申请（{{ store.outgoingRequests.length }}）
            </h3>
            <div
              v-for="out in store.outgoingRequests"
              :key="`out:${out.uid}`"
              class="flex items-center justify-between rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
            >
              <span class="text-[length:var(--text-sm)]">{{ out.nickname }} (#{{ out.uid }}) · 等待对方验证</span>
              <AppButton variant="ghost" size="sm" @click="store.removeFriend(out.uid)">撤回申请</AppButton>
            </div>
          </section>
        </template>

        <!-- 3. 我的群聊目录 -->
        <template v-else-if="store.activeSection === 'groups'">
          <p v-if="!store.groups.length" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
            尚未加入任何群聊。
          </p>
          <div v-else class="grid grid-cols-1 gap-[var(--space-2)] sm:grid-cols-2">
            <div
              v-for="g in store.groups"
              :key="g.id"
              class="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm"
            >
              <div class="flex min-w-0 items-center gap-[var(--space-1)]">
                <AppAvatar
                  size="md"
                  :src="g.hasAvatar ? `/api/groups/avatar?id=${g.id}` : null"
                  :has-image="g.hasAvatar"
                  :name="g.name"
                />
                <div class="min-w-0">
                  <div class="truncate font-semibold text-[length:var(--text-base)]">{{ g.remark || g.name }}</div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">{{ g.memberCount }} 人 · 群号 #{{ g.groupNo ?? g.id }}</div>
                </div>
              </div>
              <AppButton size="sm" @click="emit('openGroup', g.id)">进入群聊</AppButton>
            </div>
          </div>
        </template>

        <!-- 4. 找人 / 添加好友 -->
        <template v-else>
          <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-[var(--space-2)]">
            <form class="flex items-center gap-[var(--space-1)]" @submit.prevent="store.searchUsers()">
              <div class="relative flex-1">
                <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
                <input
                  v-model="store.searchQuery"
                  type="search"
                  placeholder="搜索用户昵称或 UID..."
                  data-testid="contacts-search-user-input"
                  class="h-10 w-full rounded-[var(--radius-sm)] border border-line bg-canvas pl-9 pr-3 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
                />
              </div>
              <AppButton type="submit" :loading="store.searching" data-testid="contacts-search-user-btn">
                搜索用户
              </AppButton>
            </form>

            <form class="flex items-center gap-[var(--space-1)] border-t border-line pt-[var(--space-2)]" @submit.prevent="handleDirectAdd">
              <input
                v-model="directUidInput"
                type="text"
                inputmode="numeric"
                placeholder="或直接输入对方 UID 发送好友申请..."
                class="h-9 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-3 text-[length:var(--text-sm)] text-ink-1 focus-visible:outline-2 focus-visible:outline-accent"
              />
              <AppButton type="submit" variant="secondary" size="sm">按 UID 添加</AppButton>
            </form>

            <p v-if="actionMessage" class="m-0 text-[length:var(--text-xs)] text-accent">{{ actionMessage }}</p>
          </div>

          <div v-if="store.searchResults.length" class="space-y-[var(--space-1)]">
            <div
              v-for="u in store.searchResults"
              :key="u.uid"
              class="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-[var(--space-1)] text-left cursor-pointer"
                @click="store.loadProfile(u.uid)"
              >
                <AppAvatar
                  size="md"
                  :src="u.hasAvatar ? `/api/platform/avatar/${u.uid}` : null"
                  :has-image="u.hasAvatar"
                  :name="u.nickname"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate font-semibold">{{ u.nickname }}</span>
                    <AppBadge variant="neutral" :label="'Lv' + u.level" />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3">#{{ u.uid }} · {{ u.followersCount }} 粉丝</div>
                </div>
              </button>
              <div class="flex items-center gap-1.5">
                <AppButton variant="ghost" size="sm" @click="store.loadProfile(u.uid)">
                  <Users class="size-3.5" />
                  <span>档案</span>
                </AppButton>
                <AppButton size="sm" @click="store.sendFriendRequest(u.uid)">
                  <UserPlus class="size-3.5" />
                  <span>加好友</span>
                </AppButton>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
