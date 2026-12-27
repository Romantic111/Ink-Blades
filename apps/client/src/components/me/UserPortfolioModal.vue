<script setup lang="ts">
/**
 * 全站统一「点人直达主页」弹窗（含「个人主页」ProfileCanvas 与「作品集与勋章」双 Tab）
 */
import { computed, ref, watch } from 'vue';
import { Award, User, X } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { UserProfile } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { useContactsStore } from '@/stores/contacts';
import { useProfileModalStore } from '@/stores/profileModal';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import MePortfolioPanel from './MePortfolioPanel.vue';
import ProfileCanvas from './ProfileCanvas.vue';

const props = withDefaults(
  defineProps<{
    uid?: number | null;
  }>(),
  {
    uid: null,
  }
);

const emit = defineEmits<{
  close: [];
  openDm: [uid: number];
  openMoments: [uid: number];
}>();

const auth = useAuthStore();
const contacts = useContactsStore();
const profileModal = useProfileModalStore();

const effectiveUid = computed(() => props.uid ?? profileModal.uid);
const isSelf = computed(() => Boolean(effectiveUid.value && auth.user?.uid === effectiveUid.value));

const loadingProfile = ref(false);
const profileError = ref('');
const targetProfile = ref<UserProfile | null>(null);
const momentsThumbs = ref<string[]>([]);
const momentsSnippet = ref('');
const loadingMoments = ref(false);

const friendRecord = computed(() =>
  contacts.friends.find((f) => f.uid === effectiveUid.value) ?? null
);

async function loadTargetProfile(targetUid: number): Promise<void> {
  loadingProfile.value = true;
  profileError.value = '';
  momentsThumbs.value = [];
  momentsSnippet.value = '';
  try {
    const res = await platformApi.getUserProfile(targetUid);
    targetProfile.value = res.profile;
    if (res.profile.friendState === 'friends' && targetUid !== auth.user?.uid) {
      loadingMoments.value = true;
      try {
        const mRes = await platformApi.getMomentsTimeline({ author: targetUid });
        const thumbs: string[] = [];
        for (const post of mRes.posts) {
          for (const img of post.images) {
            if (thumbs.length < 4) thumbs.push(img);
          }
          if (!momentsSnippet.value && post.body) {
            momentsSnippet.value = post.body;
          }
          if (thumbs.length >= 4 && momentsSnippet.value) break;
        }
        momentsThumbs.value = thumbs;
      } catch {
        // 朋友圈预览加载失败不阻断主页展示
      } finally {
        loadingMoments.value = false;
      }
    }
  } catch (err) {
    targetProfile.value = null;
    profileError.value = err instanceof Error ? err.message : '加载用户主页失败。';
  } finally {
    loadingProfile.value = false;
  }
}

function handleClose(): void {
  profileModal.close();
  emit('close');
}

function handleOpenDm(): void {
  if (!effectiveUid.value) return;
  const targetUid = effectiveUid.value;
  handleClose();
  emit('openDm', targetUid);
}

function handleOpenMoments(): void {
  if (!effectiveUid.value) return;
  const targetUid = effectiveUid.value;
  handleClose();
  emit('openMoments', targetUid);
}

async function handleAddFriend(): Promise<void> {
  if (!effectiveUid.value) return;
  await contacts.sendFriendRequest(effectiveUid.value);
  await loadTargetProfile(effectiveUid.value);
}

async function handleAcceptFriend(): Promise<void> {
  if (!effectiveUid.value) return;
  await contacts.acceptFriendRequest(effectiveUid.value);
  await loadTargetProfile(effectiveUid.value);
}

async function handleToggleFollow(): Promise<void> {
  if (!effectiveUid.value || !targetProfile.value) return;
  await contacts.toggleFollowProfile(effectiveUid.value, targetProfile.value.following);
  await loadTargetProfile(effectiveUid.value);
}

async function handleChangeCategory(categoryId: number | null): Promise<void> {
  if (!effectiveUid.value) return;
  await contacts.moveFriendCategory(effectiveUid.value, categoryId);
}

async function handleRemoveFriend(): Promise<void> {
  if (!effectiveUid.value) return;
  await contacts.removeFriend(effectiveUid.value);
  await loadTargetProfile(effectiveUid.value);
}

watch(
  effectiveUid,
  (uid) => {
    if (uid) {
      void loadTargetProfile(uid);
    } else {
      targetProfile.value = null;
      profileError.value = '';
    }
  },
  { immediate: true }
);
</script>

<template>
  <div
    v-if="effectiveUid"
    class="community-sheet fixed inset-0 z-40 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
    role="dialog"
    aria-modal="true"
    aria-label="设计师个人主页"
    data-testid="user-portfolio-modal"
    @click.self="handleClose"
  >
    <div class="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-canvas shadow-lg">
      <div class="flex min-h-[52px] shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-3 md:px-[var(--space-3)]">
        <div class="flex items-center gap-3 min-w-0">
          <span class="hidden sm:block truncate text-[length:var(--text-md)] font-bold text-ink-1">
            {{ targetProfile?.nickname || (isSelf ? auth.user?.nickname : '') || `UID #${effectiveUid}` }}
          </span>
          <div class="inline-flex whitespace-nowrap rounded-[var(--radius-sm)] border border-hairline bg-well p-0.5 text-[length:var(--text-xs)]">
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 font-medium transition-colors"
              :class="profileModal.activeTab === 'profile' ? 'bg-surface text-accent shadow-sm' : 'text-ink-2 hover:text-ink-1'"
              data-testid="profile-modal-tab-profile"
              @click="profileModal.activeTab = 'profile'"
            >
              <User class="size-3.5" />
              <span>个人主页</span>
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 font-medium transition-colors"
              :class="profileModal.activeTab === 'portfolio' ? 'bg-surface text-accent shadow-sm' : 'text-ink-2 hover:text-ink-1'"
              data-testid="profile-modal-tab-portfolio"
              @click="profileModal.activeTab = 'portfolio'"
            >
              <Award class="size-3.5" />
              <span>作品集与勋章</span>
            </button>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
          aria-label="关闭主页"
          @click="handleClose"
        >
          <X class="size-4" />
        </button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-3)]">
        <template v-if="profileModal.activeTab === 'profile'">
          <ShimmerSkeleton
            v-if="loadingProfile && !targetProfile"
            variant="profile"
            label="正在加载设计师主页"
          />
          <div v-else-if="profileError" class="py-10 text-center space-y-2">
            <p class="m-0 text-[length:var(--text-sm)] text-accent">{{ profileError }}</p>
          </div>
          <ProfileCanvas
            v-else-if="targetProfile || isSelf"
            :uid="effectiveUid"
            :nickname="targetProfile?.nickname || auth.user?.nickname || ''"
            :has-avatar="targetProfile?.hasAvatar ?? auth.user?.hasAvatar ?? false"
            :avatar-version="isSelf ? auth.avatarVersion : 0"
            :level="targetProfile?.level ?? auth.user?.level"
            :xp="isSelf ? auth.user?.xp : undefined"
            :is-self="isSelf"
            :profile="targetProfile"
            :friend-count="contacts.friends.length"
            :friend-category-id="friendRecord?.categoryId ?? null"
            :categories="contacts.categories"
            :moments-thumbs="momentsThumbs"
            :moments-snippet="momentsSnippet"
            :loading-moments="loadingMoments"
            @open-portfolio="profileModal.activeTab = 'portfolio'"
            @open-dm="handleOpenDm"
            @open-moments="handleOpenMoments"
            @add-friend="handleAddFriend"
            @accept-friend="handleAcceptFriend"
            @toggle-follow="handleToggleFollow"
            @change-category="handleChangeCategory"
            @remove-friend="handleRemoveFriend"
          />
        </template>

        <MePortfolioPanel
          v-else
          :uid="effectiveUid"
          :editable="isSelf"
        />
      </div>
    </div>
  </div>
</template>
