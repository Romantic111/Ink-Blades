<script setup lang="ts">
/**
 * 设计师悬停名片卡（基于 reka-ui HoverCard）
 * 悬停任意作者头像或昵称时延迟懒加载精简主页（带 60 秒内存缓存），双风格自适应。
 */
import { computed, ref } from 'vue';
import {
  HoverCardContent,
  HoverCardPortal,
  HoverCardRoot,
  HoverCardTrigger,
} from 'reka-ui';
import { Award, ExternalLink, Sparkles, Trophy, UserCheck, UserPlus } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { UserProfile } from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { useProfileModalStore } from '@/stores/profileModal';

const CACHE_TTL_MS = 60_000;
const profileCache = new Map<number, { data: UserProfile; ts: number }>();

const props = withDefaults(
  defineProps<{
    uid: number | null | undefined;
    nickname?: string;
    hasAvatar?: boolean;
    openDelay?: number;
  }>(),
  {
    nickname: '',
    hasAvatar: false,
    openDelay: 320,
  },
);

const auth = useAuthStore();
const profileModal = useProfileModalStore();

const open = ref(false);
const loading = ref(false);
const followBusy = ref(false);
const profile = ref<UserProfile | null>(null);
const loadFailed = ref(false);

const validUid = computed(() =>
  typeof props.uid === 'number' && Number.isFinite(props.uid) && props.uid > 0 ? props.uid : null,
);
const isSelf = computed(() => validUid.value !== null && auth.user?.uid === validUid.value);

const displayName = computed(() => profile.value?.nickname || props.nickname || (validUid.value ? `用户 #${validUid.value}` : '设计师'));
const displayHasAvatar = computed(() =>
  profile.value ? Boolean(profile.value.hasAvatar) : Boolean(props.hasAvatar),
);
const avatarSrc = computed(() =>
  validUid.value && displayHasAvatar.value ? `/api/platform/avatar/${validUid.value}` : null,
);

async function ensureLoaded(): Promise<void> {
  const uid = validUid.value;
  if (!uid) return;
  const cached = profileCache.get(uid);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    profile.value = cached.data;
    loadFailed.value = false;
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    const res = await platformApi.getUserProfile(uid);
    profile.value = res.profile;
    profileCache.set(uid, { data: res.profile, ts: Date.now() });
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

function handleOpenChange(next: boolean): void {
  open.value = next;
  if (next) {
    void ensureLoaded();
  }
}

async function handleToggleFollow(): Promise<void> {
  const uid = validUid.value;
  if (!uid || !profile.value || isSelf.value || followBusy.value) return;
  followBusy.value = true;
  try {
    const targetNext = !profile.value.following;
    await platformApi.toggleFollow(uid, targetNext);
    const updated: UserProfile = {
      ...profile.value,
      following: targetNext,
      followersCount: Math.max(0, profile.value.followersCount + (targetNext ? 1 : -1)),
    };
    profile.value = updated;
    profileCache.set(uid, { data: updated, ts: Date.now() });
  } finally {
    followBusy.value = false;
  }
}

function handleOpenFullProfile(): void {
  const uid = validUid.value;
  if (!uid) return;
  open.value = false;
  profileModal.open(uid);
}
</script>

<template>
  <HoverCardRoot
    v-if="validUid"
    :open="open"
    :open-delay="openDelay"
    :close-delay="180"
    @update:open="handleOpenChange"
  >
    <HoverCardTrigger as-child>
      <slot />
    </HoverCardTrigger>
    <HoverCardPortal>
      <HoverCardContent
        side="top"
        align="start"
        :side-offset="8"
        :collision-padding="12"
        class="ib-hover-card z-50 w-72 rounded-[var(--radius-md)] border border-line bg-surface p-3 text-ink-1 shadow-lg outline-none"
      >
        <div class="space-y-2.5">
          <!-- 头部头像与等级 -->
          <div class="flex items-center gap-2.5">
            <AppAvatar
              size="md"
              :src="avatarSrc"
              :has-image="displayHasAvatar"
              :name="displayName"
            />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="truncate text-[length:var(--text-sm)] font-bold text-ink-1">
                  {{ displayName }}
                </span>
                <span
                  v-if="profile"
                  class="shrink-0 rounded-[var(--radius-sm)] bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent"
                >
                  Lv{{ profile.level }}
                </span>
              </div>
              <div class="text-[11px] text-ink-3 font-[family-name:var(--font-mono)]">
                UID #{{ validUid }}
              </div>
            </div>
          </div>

          <!-- 核心数据 -->
          <ShimmerSkeleton
            v-if="loading && !profile"
            variant="hovercard"
            label="正在加载设计师名片"
          />
          <div v-else-if="loadFailed && !profile" class="py-1 text-[length:var(--text-xs)] text-ink-3">
            暂时无法拉取完整名片，可直接进入主页查看。
          </div>
          <template v-else-if="profile">
            <div class="grid grid-cols-3 gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-canvas p-1.5 text-center">
              <div>
                <div class="text-[length:var(--text-sm)] font-bold tabular-nums text-ink-1">
                  {{ profile.postsCount }}
                </div>
                <div class="text-[10px] text-ink-3">广场作品</div>
              </div>
              <div>
                <div class="text-[length:var(--text-sm)] font-bold tabular-nums text-ink-1">
                  {{ profile.followersCount }}
                </div>
                <div class="text-[10px] text-ink-3">粉丝</div>
              </div>
              <div>
                <div class="text-[length:var(--text-sm)] font-bold tabular-nums text-accent">
                  {{ profile.archiveWorks.length }}
                </div>
                <div class="text-[10px] text-ink-3">荣誉殿堂</div>
              </div>
            </div>

            <!-- 代表勋章（最多 2 枚） -->
            <div v-if="profile.medals.length" class="flex flex-wrap gap-1">
              <span
                v-for="medal in profile.medals.slice(0, 2)"
                :key="medal.code"
                class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-accent-soft/70 px-1.5 py-0.5 text-[11px] font-medium text-accent"
              >
                <Sparkles v-if="medal.tier === 'special'" class="size-3" />
                <Award v-else class="size-3" />
                <span>{{ medal.label }}</span>
              </span>
              <span
                v-if="profile.medals.length > 2"
                class="inline-flex items-center rounded-[var(--radius-sm)] bg-subtle px-1.5 py-0.5 text-[10px] text-ink-3"
              >
                +{{ profile.medals.length - 2 }}
              </span>
            </div>

            <!-- 最近入殿作品速览 -->
            <div
              v-if="profile.archiveWorks.length"
              class="flex items-center gap-1.5 truncate rounded-[var(--radius-sm)] bg-subtle px-2 py-1 text-[11px] text-ink-2"
            >
              <Trophy class="size-3 shrink-0 text-accent" />
              <span class="truncate">
                代表入殿：{{ profile.archiveWorks[0]?.workTitle || profile.archiveWorks[0]?.seasonName }}
              </span>
            </div>
          </template>

          <!-- 操作条 -->
          <div class="flex items-center gap-1.5 pt-0.5">
            <AppButton
              v-if="profile && !isSelf"
              :variant="profile.following ? 'secondary' : 'primary'"
              size="sm"
              class="flex-1"
              :loading="followBusy"
              @click="handleToggleFollow"
            >
              <UserCheck v-if="profile.following" class="size-3.5" />
              <UserPlus v-else class="size-3.5" />
              <span>{{ profile.following ? '已关注' : '关注' }}</span>
            </AppButton>
            <AppButton
              variant="secondary"
              size="sm"
              class="flex-1"
              @click="handleOpenFullProfile"
            >
              <ExternalLink class="size-3.5" />
              <span>完整主页</span>
            </AppButton>
          </div>
        </div>
      </HoverCardContent>
    </HoverCardPortal>
  </HoverCardRoot>
  <slot v-else />
</template>

<style scoped>
.ib-hover-card {
  animation: ib-hover-pop 160ms var(--ease-snappy);
}

@keyframes ib-hover-pop {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ib-hover-card {
    animation: none;
  }
}
</style>
