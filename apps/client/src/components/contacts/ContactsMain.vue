<script setup lang="ts">
import CommunityHub from '@/components/CommunityHub.vue';
import { computed, onMounted, ref, watch } from 'vue';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import ProfileShowcase from '@/components/me/ProfileShowcase.vue';
import ProfileArchiveWorks from '@/components/me/ProfileArchiveWorks.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import { useContactsStore, type ContactsSection } from '@/stores/contacts';
import { useNotificationsStore } from '@/stores/notifications';
import { CONTACT_INDEX_LETTERS, groupFriendsAlphabetically } from '@/utils/contactSort';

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
const profileMomentsThumbs = ref<string[]>([]);
const profileMomentsSnippet = ref('');
const loadingProfileMoments = ref(false);

const mobileSections: Array<{ key: ContactsSection; label: string }> = [
  { key: 'friends', label: '好友' },
  { key: 'requests', label: '新朋友' },
  { key: 'groups', label: '群聊' },
  { key: 'discover', label: '找人' },
];

const groupedFriends = computed(() => groupFriendsAlphabetically(store.filteredFriends));
const presentLetters = computed(() => new Set(groupedFriends.value.map((g) => g.letter)));

function medalTierTone(tier: string): string {
  if (tier === 'gold' || tier === 'special') {
    return 'border-accent/55 bg-accent-soft text-accent shadow-sm';
  }
  if (tier === 'judge' || tier === 'featured') {
    return 'border-accent/35 bg-well text-ink-1';
  }
  return 'border-hairline bg-well text-ink-2';
}

function scrollToLetter(letter: string): void {
  const target = document.getElementById(`contact-letter-${letter}`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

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
  () => store.selectedProfile,
  async (profile) => {
    confirmRemoveUid.value = null;
    profileMomentsThumbs.value = [];
    profileMomentsSnippet.value = '';
    if (!profile || profile.friendState !== 'friends') return;
    loadingProfileMoments.value = true;
    try {
      const res = await platformApi.getMomentsTimeline({ author: profile.uid });
      const thumbs: string[] = [];
      for (const post of res.posts) {
        for (const img of post.images) {
          thumbs.push(img);
          if (thumbs.length >= 4) break;
        }
        if (thumbs.length >= 4) break;
      }
      profileMomentsThumbs.value = thumbs;
      const latestText = res.posts.find((p) => p.body.trim())?.body.trim() ?? '';
      profileMomentsSnippet.value = latestText;
    } catch {
      profileMomentsThumbs.value = [];
    } finally {
      loadingProfileMoments.value = false;
    }
  },
  { immediate: true }
);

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
          aria-label="返回通讯录"
          @click="store.closeProfile()"
        >
          <ArrowLeft class="size-4" />
        </AppButton>
        <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
          <template v-if="store.selectedProfile">朋友资料</template>
          <template v-else-if="store.activeSection === 'requests'">新朋友与群聊邀请</template>
          <template v-else-if="store.activeSection === 'groups'">已加入群聊</template>
          <template v-else-if="store.activeSection === 'discover'">找人 / 添加好友</template>
          <template v-else>通讯录</template>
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

    <!-- 移动端凹陷分段导航条 (< 768px) -->
    <div class="flex md:hidden shrink-0 border-b border-hairline bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <div class="grid w-full grid-cols-4 items-center gap-0.5 rounded-[var(--radius-md)] bg-well p-1">
        <button
          v-for="sec in mobileSections"
          :key="sec.key"
          type="button"
          class="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[length:var(--text-xs)] font-medium transition-all cursor-pointer"
          :class="
            store.activeSection === sec.key && !store.selectedProfile
              ? 'bg-surface text-accent font-semibold shadow-sm'
              : 'text-ink-2 hover:text-ink-1'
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
    </div>

    <!-- 主内容区（P3 右侧字母索引 + 内容滚动区） -->
    <div class="mobile-dock-scroll relative min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
      <div class="mx-auto max-w-2xl space-y-[var(--space-2)]">
        <p v-if="store.error" class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent">
          {{ store.error }}
        </p>

        <!-- P2：微信式朋友资料页（顶部头像+昵称、公开荣誉勋章墙、朋友资料/标签、朋友圈照片墙入口、底部发消息） -->
        <template v-if="store.selectedProfile">
          <Transition name="ib-fade-slide" mode="out-in" appear>
            <div
              :key="store.selectedProfile.uid"
              class="space-y-[var(--space-2)]"
              data-testid="contacts-profile-card"
            >
              <section class="rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-3)] shadow-sm">
                <div class="flex items-center gap-[var(--space-2)]">
                  <AppAvatar
                    size="lg"
                    :src="store.selectedProfile.hasAvatar ? `/api/platform/avatar/${store.selectedProfile.uid}` : null"
                    :has-image="store.selectedProfile.hasAvatar"
                    :name="store.selectedProfile.nickname"
                  />
                  <div class="min-w-0 space-y-0.5">
                    <h3 class="m-0 truncate text-[length:var(--text-lg)] font-bold text-ink-1">
                      {{ store.selectedProfile.nickname }}
                    </h3>
                    <p class="m-0 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                      账号 UID：{{ store.selectedProfile.uid }}
                    </p>
                  </div>
                </div>
                <section v-if="store.selectedProfile.medals.length" aria-label="荣誉勋章" class="mt-3.5 border-t border-hairline pt-3.5 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <h4 class="m-0 flex items-center gap-1.5 text-[length:var(--text-sm)] font-semibold text-ink-1">
                      <Award class="size-4 text-accent" />
                      <span>荣誉勋章</span>
                    </h4>
                    <span class="rounded-[var(--radius-full)] bg-well px-1.5 py-0.5 text-[11px] font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                      {{ store.selectedProfile.medals.length }}
                    </span>
                  </div>
                  <ul class="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
                    <li
                      v-for="(medal, idx) in store.selectedProfile.medals"
                      :key="medal.id"
                      :style="{ '--stagger-index': idx }"
                      class="ib-medal-card flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-2.5"
                      :class="medalTierTone(medal.tier)"
                    >
                      <div class="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-surface/85 text-accent shadow-sm">
                        <Sparkles v-if="medal.tier === 'special'" class="size-3.5" />
                        <Trophy v-else-if="medal.tier === 'gold' || medal.tier === 'silver' || medal.tier === 'bronze'" class="size-3.5" />
                        <Award v-else class="size-3.5" />
                      </div>
                      <div class="min-w-0 flex-1 space-y-0.5">
                        <div class="truncate text-[length:var(--text-sm)] font-bold font-[family-name:var(--font-serif)]">
                          {{ medal.label }}
                        </div>
                        <p v-if="medal.seasonName || medal.reason" class="m-0 text-[11px] leading-snug opacity-85">
                          {{ [medal.seasonName, medal.reason].filter(Boolean).join(' · ') }}
                        </p>
                      </div>
                    </li>
                  </ul>
                </section>
              </section>

          <CommunityHub v-if="store.selectedProfile.uid" :key="store.selectedProfile.uid" :uid="store.selectedProfile.uid" />
    <ProfileShowcase v-if="store.selectedProfile.uid" :key="store.selectedProfile.uid" :uid="store.selectedProfile.uid" />
          <ProfileArchiveWorks :works="store.selectedProfile.archiveWorks" />

          <section class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-line shadow-sm">
            <!-- 分组标签与关注关系 -->
            <div class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]">
              <span class="w-20 shrink-0 text-[length:var(--text-sm)] text-ink-1">朋友分组</span>
              <div class="flex flex-1 flex-wrap items-center justify-between gap-2">
                <select
                  v-if="store.selectedProfile.friendState === 'friends'"
                  :value="store.acceptedFriends.find((f) => f.uid === store.selectedProfile?.uid)?.categoryId ?? ''"
                  aria-label="移动好友分组"
                  :data-testid="`friend-category-select-${store.selectedProfile.uid}`"
                  class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
                  @change="handleFriendCategoryChange(store.selectedProfile.uid, $event)"
                >
                  <option value="">未分组</option>
                  <option v-for="c in store.categories" :key="c.id" :value="String(c.id)">
                    {{ c.name }}
                  </option>
                </select>
                <span v-else class="text-[length:var(--text-sm)] text-ink-3">还不是好友</span>

                <div class="flex items-center gap-1.5">
                  <AppButton
                    :variant="store.selectedProfile.following ? 'secondary' : 'ghost'"
                    size="sm"
                    @click="store.toggleFollowProfile(store.selectedProfile.uid, store.selectedProfile.following)"
                  >
                    <UserCheck v-if="store.selectedProfile.following" class="size-3.5 text-accent" />
                    <UserPlus v-else class="size-3.5" />
                    <span>{{ store.selectedProfile.following ? '已关注' : '关注' }}</span>
                  </AppButton>
                  <AppButton
                    v-if="store.selectedProfile.friendState === 'friends'"
                    :variant="confirmRemoveUid === store.selectedProfile.uid ? 'danger' : 'ghost'"
                    size="sm"
                    @click="handleRemoveFriend(store.selectedProfile.uid)"
                  >
                    <UserMinus class="size-3.5" />
                    <span>{{ confirmRemoveUid === store.selectedProfile.uid ? '确认删除' : '删除' }}</span>
                  </AppButton>
                </div>
              </div>
            </div>

            <!-- P2 朋友圈照片横排预览入口 -->
            <button
              v-if="store.selectedProfile.friendState === 'friends'"
              type="button"
              class="flex w-full items-center gap-[var(--space-2)] px-[var(--space-3)] py-[var(--space-2)] text-left hover:bg-subtle transition-colors cursor-pointer"
              data-testid="profile-moments-row"
              @click="emit('openMoments', store.selectedProfile.uid)"
            >
              <span class="w-20 shrink-0 text-[length:var(--text-sm)] text-ink-1">朋友圈</span>
              <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                <template v-if="profileMomentsThumbs.length">
                  <AppMediaImage
                    v-for="thumb in profileMomentsThumbs"
                    :key="thumb"
                    :src="thumb"
                    alt="朋友圈照片"
                    img-class="size-12 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
                  />
                </template>
                <span v-else-if="loadingProfileMoments" class="text-[length:var(--text-xs)] text-ink-3">
                  加载中...
                </span>
                <span v-else class="truncate text-[length:var(--text-xs)] text-ink-3">
                  {{ profileMomentsSnippet || '去看看 Ta 的朋友圈' }}
                </span>
              </div>
              <ChevronRight class="size-4 shrink-0 text-ink-3" />
            </button>

            <!-- 公开动态统计摘要 -->
            <div class="flex items-center justify-between px-[var(--space-3)] py-[var(--space-2)] text-[length:var(--text-sm)]">
              <span class="w-20 shrink-0 text-ink-1">社区资料</span>
              <span class="flex-1 text-[length:var(--text-xs)] text-ink-2">
                公开动态 {{ store.selectedProfile.postsCount }} · 粉丝 {{ store.selectedProfile.followersCount }} · 关注 {{ store.selectedProfile.followingCount }}
              </span>
            </div>
          </section>

          <!-- P2 底部居中操作栏 -->
          <section class="overflow-hidden rounded-[var(--radius-md)] border border-hairline bg-surface divide-y divide-hairline shadow-sm">
            <template v-if="store.selectedProfile.friendState === 'friends'">
              <button
                type="button"
                class="flex w-full items-center justify-center gap-2 py-[var(--space-2)] text-[length:var(--text-base)] font-medium text-ink-1 hover:bg-subtle cursor-pointer"
                :data-testid="`friend-dm-btn-${store.selectedProfile.uid}`"
                @click="emit('openDm', store.selectedProfile.uid)"
              >
                <MessageSquare class="size-4 text-accent" />
                <span>发消息</span>
              </button>
            </template>
            <button
              v-else-if="store.selectedProfile.friendState === 'incoming'"
              type="button"
              class="flex w-full items-center justify-center gap-2 py-[var(--space-2)] text-[length:var(--text-base)] font-medium text-accent hover:bg-subtle cursor-pointer"
              @click="store.acceptFriendRequest(store.selectedProfile.uid)"
            >
              <Check class="size-4" />
              <span>通过好友验证</span>
            </button>
            <div
              v-else-if="store.selectedProfile.friendState === 'outgoing'"
              class="py-[var(--space-2)] text-center text-[length:var(--text-sm)] text-ink-3"
            >
              已发送好友申请，等待对方通过
            </div>
            <button
              v-else
              type="button"
              class="flex w-full items-center justify-center gap-2 py-[var(--space-2)] text-[length:var(--text-base)] font-medium text-accent hover:bg-subtle cursor-pointer"
              @click="store.sendFriendRequest(store.selectedProfile.uid)"
            >
              <UserPlus class="size-4" />
              <span>添加到通讯录</span>
            </button>
          </section>
            </div>
          </Transition>
        </template>

        <!-- P3：微信式 A–Z 字母分组通讯录列表（无等级、无杂乱标签，右侧附字母快跳条） -->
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
            v-if="!groupedFriends.length"
            class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
          >
            这个分组还没有好友，点右上角「加好友」找找认识的人吧。
          </p>

          <div v-else class="pr-6 space-y-[var(--space-2)]" data-testid="contacts-alpha-list">
            <section
              v-for="group in groupedFriends"
              :id="`contact-letter-${group.letter}`"
              :key="group.letter"
              class="space-y-1"
            >
              <div class="px-1 text-[length:var(--text-xs)] font-semibold text-ink-3">
                {{ group.letter }}
              </div>
              <div class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface divide-y divide-line shadow-sm">
                <button
                  v-for="fr in group.items"
                  :key="fr.uid"
                  type="button"
                  class="flex w-full items-center gap-[var(--space-2)] px-[var(--space-2)] py-[var(--space-1)] text-left hover:bg-subtle transition-colors cursor-pointer"
                  :data-testid="`friend-row-${fr.uid}`"
                  @click="store.loadProfile(fr.uid)"
                >
                  <AppAvatar
                    size="md"
                    :src="fr.hasAvatar ? `/api/platform/avatar/${fr.uid}` : null"
                    :has-image="fr.hasAvatar"
                    :name="fr.nickname"
                  />
                  <span class="truncate text-[length:var(--text-base)] font-medium text-ink-1">
                    {{ fr.nickname }}
                  </span>
                </button>
              </div>
            </section>
          </div>

          <!-- 右侧 A–Z 字母索引条 -->
          <div
            v-if="groupedFriends.length"
            class="fixed right-2 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-0.5 rounded-[var(--radius-full)] bg-surface/85 px-1 py-1.5 border border-line shadow-sm"
            data-testid="contacts-alpha-index"
          >
            <button
              v-for="letter in CONTACT_INDEX_LETTERS"
              :key="letter"
              type="button"
              :disabled="!presentLetters.has(letter)"
              class="flex size-4 items-center justify-center rounded-[var(--radius-full)] text-[10px] leading-none transition-colors"
              :class="
                presentLetters.has(letter)
                  ? 'text-ink-1 font-semibold hover:bg-accent hover:text-accent-ink cursor-pointer'
                  : 'text-ink-3/50 cursor-default'
              "
              @click="scrollToLetter(letter)"
            >
              {{ letter }}
            </button>
          </div>
        </template>

        <!-- 2. 新的朋友与群邀请 -->
        <template v-else-if="store.activeSection === 'requests'">
          <section class="space-y-[var(--space-1)]">
            <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-2">
              收到的好友申请（{{ store.incomingRequests.length }}）
            </h3>
            <p v-if="!store.incomingRequests.length" class="m-0 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-[length:var(--text-sm)] text-ink-3">
              暂时没有新的好友申请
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
                  <div class="text-[length:var(--text-xs)] text-ink-3">#{{ req.uid }}</div>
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
              暂时没有群聊邀请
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
            还没加入群聊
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
                  <div class="truncate font-semibold text-[length:var(--text-base)]">{{ u.nickname }}</div>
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
