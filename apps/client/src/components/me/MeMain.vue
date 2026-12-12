<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  Award,
  Camera,
  Compass,
  Heart,
  LogOut,
  MessageCircle,
  RefreshCw,
  Settings,
  Trash2,
  Trophy,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppInput from '@/components/ui/AppInput.vue';
import MePortfolioPanel from './MePortfolioPanel.vue';
import { platformApi } from '@/api/client';
import type { FeedPost, UserProfile } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { compressImageToAvatarPng } from '@/utils/imageCompress';
import type { MeSection } from './MeSidebar.vue';

const props = defineProps<{
  section: MeSection;
}>();

const emit = defineEmits<{
  'update:section': [value: MeSection];
  logout: [];
  openPlaza: [scope: 'blog' | 'bookmarks'];
  openSettings: [];
}>();

const auth = useAuthStore();

const fileInputRef = ref<HTMLInputElement | null>(null);
const profile = ref<UserProfile | null>(null);
const previewMedals = computed(() => profile.value?.medals ?? []);
const friendCount = ref(0);
const myMomentsCount = ref(0);
const loadingOverview = ref(false);
const avatarBusy = ref(false);
const avatarMessage = ref('');
const nickname = ref('');
const nicknameBusy = ref(false);
const nicknameMessage = ref('');
watch(() => auth.user?.nickname, (value) => { nickname.value = value ?? ''; }, { immediate: true });

async function saveNickname() {
  if (nicknameBusy.value || !auth.user) return;
  nicknameBusy.value = true;
  nicknameMessage.value = '';
  try {
    await auth.updateNickname(nickname.value);
    nickname.value = auth.user?.nickname ?? '';
    nicknameMessage.value = '昵称已更新。';
  } catch (error) {
    nicknameMessage.value = error instanceof Error ? error.message : '修改昵称失败。';
  } finally {
    nicknameBusy.value = false;
  }
}

const postSubTab = ref<'blog' | 'bookmarks'>('blog');
const myPosts = ref<FeedPost[]>([]);
const loadingPosts = ref(false);

const avatarSrc = computed(() =>
  auth.user?.hasAvatar && auth.user?.uid
    ? `/api/platform/avatar/${auth.user.uid}?v=${auth.avatarVersion}`
    : null
);

const xpPercent = computed(() => {
  const xp = auth.user?.xp ?? 0;
  if ((auth.user?.level ?? 1) >= 99) return 100;
  return xp % 100;
});

const roleLabel = computed(() => {
  if (auth.user?.role === 'admin') return '版主';
  if (auth.user?.isModerator) return '管理员';
  switch (auth.user?.role) {
    case 'judge':
      return '评审评委';
    case 'player':
      return '参赛选手';
    default:
      return '社区成员';
  }
});

const mobileSections: Array<{ key: MeSection; label: string }> = [
  { key: 'profile', label: '个人资料' },
  { key: 'portfolio', label: '作品集' },
  { key: 'my-posts', label: '我的动态' },
];

async function loadOverview(): Promise<void> {
  if (!auth.user) return;
  loadingOverview.value = true;
  try {
    const [profRes, momRes] = await Promise.all([
      platformApi.getUserProfile(auth.user.uid),
      platformApi.getMomentsSummary(),
    ]);
    profile.value = profRes.profile;
    friendCount.value = momRes.friendCount;
    myMomentsCount.value = momRes.myMomentsCount;
  } finally {
    loadingOverview.value = false;
  }
}

async function loadMyPosts(): Promise<void> {
  if (!auth.user) return;
  loadingPosts.value = true;
  try {
    const res =
      postSubTab.value === 'blog'
        ? await platformApi.getFeed({ scope: 'blog', author: auth.user.uid })
        : await platformApi.getFeed({ scope: 'bookmarks' });
    myPosts.value = res.posts;
  } finally {
    loadingPosts.value = false;
  }
}

async function handleAvatarChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  avatarBusy.value = true;
  avatarMessage.value = '';
  try {
    const { base64 } = await compressImageToAvatarPng(file);
    await platformApi.uploadAvatar(base64);
    await auth.refreshSession();
    await loadOverview();
    avatarMessage.value = '头像换好了';
  } catch (err) {
    avatarMessage.value = err instanceof Error ? err.message : '头像上传失败。';
  } finally {
    avatarBusy.value = false;
  }
}

async function handleClearAvatar(): Promise<void> {
  avatarBusy.value = true;
  avatarMessage.value = '';
  try {
    await platformApi.uploadAvatar(null);
    await auth.refreshSession();
    await loadOverview();
    avatarMessage.value = '已恢复默认字母头像。';
  } catch (err) {
    avatarMessage.value = err instanceof Error ? err.message : '清除头像失败。';
  } finally {
    avatarBusy.value = false;
  }
}

watch(
  () => [props.section, postSubTab.value] as const,
  ([sec]) => {
    if (sec === 'my-posts') {
      void loadMyPosts();
    }
  }
);

onMounted(() => {
  void loadOverview();
  if (props.section === 'my-posts') {
    void loadMyPosts();
  }
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas">
    <!-- 顶部栏 -->
    <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)]">
      <h2 class="m-0 text-[length:var(--text-md)] font-semibold text-ink-1">
        <template v-if="section === 'portfolio'">作品集与荣誉勋章</template>
        <template v-else-if="section === 'my-posts'">我的动态与收藏</template>
        <template v-else>个人资料</template>
      </h2>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          data-testid="me-header-settings-btn"
          @click="emit('openSettings')"
        >
          <Settings class="size-4" />
          <span>设置</span>
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          aria-label="刷新当前面板"
          :loading="loadingOverview"
          @click="loadOverview()"
        >
          <RefreshCw class="size-4" />
        </AppButton>
      </div>
    </div>

    <!-- 移动端导航条 (< 768px) -->
    <div class="flex md:hidden shrink-0 items-center gap-1 border-b border-line bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <button
        v-for="item in mobileSections"
        :key="item.key"
        type="button"
        class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[length:var(--text-xs)] font-medium cursor-pointer"
        :class="section === item.key ? 'bg-accent-soft text-accent' : 'text-ink-2'"
        @click="emit('update:section', item.key)"
      >
        <span>{{ item.label }}</span>
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
      <div class="mx-auto max-w-3xl space-y-[var(--space-2)]">
        <!-- 1. 个人资料 -->
        <template v-if="section === 'profile' && auth.user">
          <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-[var(--space-2)]">
            <div class="flex flex-wrap items-center justify-between gap-[var(--space-2)]">
              <div class="flex items-center gap-[var(--space-2)]">
                <AppAvatar
                  size="lg"
                  :src="avatarSrc"
                  :has-image="auth.user.hasAvatar"
                  :name="auth.user.nickname"
                />
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <h3 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
                      {{ auth.user.nickname }}
                    </h3>
                    <AppBadge variant="accent" :label="'Lv' + auth.user.level" />
                    <AppBadge variant="neutral" :label="roleLabel" />
                  </div>
                  <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
                    UID #{{ auth.user.uid }} · QQ {{ auth.user.qq }}
                  </div>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-[var(--space-1)]">
                <input
                  ref="fileInputRef"
                  type="file"
                  accept="image/*"
                  data-testid="me-avatar-input"
                  class="hidden"
                  @change="handleAvatarChange"
                />
                <AppButton
                  variant="secondary"
                  size="sm"
                  :loading="avatarBusy"
                  data-testid="me-upload-avatar-btn"
                  @click="fileInputRef?.click()"
                >
                  <Camera class="size-4" />
                  <span>更换头像</span>
                </AppButton>
                <AppButton
                  v-if="auth.user.hasAvatar"
                  variant="ghost"
                  size="sm"
                  :disabled="avatarBusy"
                  @click="handleClearAvatar"
                >
                  <Trash2 class="size-4" />
                  <span>清除</span>
                </AppButton>
              </div>
            </div>

            <p v-if="avatarMessage" class="m-0 text-[length:var(--text-xs)] text-accent" data-testid="me-avatar-status">
              {{ avatarMessage }}
            </p>
            <form class="flex flex-wrap items-end gap-2" @submit.prevent="saveNickname">
              <AppInput v-model="nickname" label="修改昵称" autocomplete="nickname" required :disabled="nicknameBusy" />
              <AppButton type="submit" size="sm" :loading="nicknameBusy" :disabled="!nickname.trim() || nickname === auth.user.nickname">保存昵称</AppButton>
            </form>
            <p v-if="nicknameMessage" class="m-0 text-sm text-accent" role="status">{{ nicknameMessage }}</p>

            <!-- 经验进度条 -->
            <div class="space-y-1">
              <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-2">
                <span>成长经验（XP {{ auth.user.xp }}）</span>
                <span>{{ auth.user.level >= 99 ? '已满级' : `${xpPercent} / 100` }}</span>
              </div>
              <div class="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-subtle">
                <div class="h-full bg-accent transition-all" :style="{ width: `${xpPercent}%` }" />
              </div>
            </div>

            <!-- 社区统计网格 -->
            <div class="grid grid-cols-3 gap-[var(--space-1)] pt-[var(--space-1)] sm:grid-cols-6">
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.postsCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">公开动态</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.followersCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">粉丝</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.followingCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">关注</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ profile?.bookmarksCount ?? 0 }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">收藏</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ friendCount }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">好友</div>
              </div>
              <div class="rounded-[var(--radius-sm)] bg-canvas p-[var(--space-1)] text-center">
                <div class="text-[length:var(--text-md)] font-bold text-ink-1">{{ myMomentsCount }}</div>
                <div class="text-[length:var(--text-xs)] text-ink-3">朋友圈</div>
              </div>
            </div>

            <div class="flex justify-end pt-[var(--space-1)]">
              <AppButton variant="danger" size="sm" @click="emit('logout')">
                <LogOut class="size-4" />
                <span>退出当前账号</span>
              </AppButton>
            </div>
          </section>

          <!-- 荣誉勋章摘要卡 -->
          <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-sm space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-semibold text-ink-1">
                <Award class="size-4 text-accent" />
                <span>荣誉勋章（{{ previewMedals.length }}）</span>
              </div>
              <AppButton variant="secondary" size="sm" data-testid="me-goto-portfolio-btn" @click="emit('update:section', 'portfolio')">
                打开作品集与勋章墙
              </AppButton>
            </div>
            <div v-if="previewMedals.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="m in previewMedals.slice(0, 6)"
                :key="m.code"
                class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-accent/40 bg-accent-soft px-2 py-1 text-[length:var(--text-xs)] font-medium text-accent"
              >
                <Trophy class="size-3" />
                <span>{{ m.label }}</span>
              </span>
            </div>
            <p v-else class="m-0 text-[length:var(--text-xs)] text-ink-3">
              暂无获奖勋章，可在「作品集与勋章」中沉淀你的 DIY 武将设计图鉴。
            </p>
          </section>
        </template>

        <!-- 2. 作品集与荣誉勋章 -->
        <MePortfolioPanel v-else-if="section === 'portfolio'" />

        <!-- 3. 我的动态与收藏 -->
        <section v-else class="space-y-[var(--space-2)]">
          <div class="flex flex-wrap items-center justify-between gap-[var(--space-1)]">
            <div class="flex items-center gap-1">
              <AppButton
                :variant="postSubTab === 'blog' ? 'primary' : 'secondary'"
                size="sm"
                @click="postSubTab = 'blog'"
              >
                我的公开动态
              </AppButton>
              <AppButton
                :variant="postSubTab === 'bookmarks' ? 'primary' : 'secondary'"
                size="sm"
                @click="postSubTab = 'bookmarks'"
              >
                我的收藏
              </AppButton>
            </div>
            <AppButton variant="ghost" size="sm" @click="emit('openPlaza', postSubTab)">
              <Compass class="size-4" />
              <span>前往公开广场查看</span>
            </AppButton>
          </div>

          <p v-if="loadingPosts" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
            正在加载...
          </p>
          <p
            v-else-if="!myPosts.length"
            class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
          >
            {{ postSubTab === 'blog' ? '还没发过帖子' : '还没收藏过帖子' }}
          </p>
          <div v-else class="space-y-[var(--space-1)]">
            <div
              v-for="p in myPosts"
              :key="p.id"
              class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm space-y-[var(--space-1)]"
            >
              <div class="flex items-center justify-between text-[length:var(--text-xs)] text-ink-3">
                <span>{{ new Date(p.posted).toLocaleString('zh-CN') }}</span>
                <div class="flex items-center gap-3">
                  <span class="inline-flex items-center gap-1"><Heart class="size-3.5" /> {{ p.likes }}</span>
                  <span class="inline-flex items-center gap-1"><MessageCircle class="size-3.5" /> {{ p.comments }}</span>
                </div>
              </div>
              <p class="m-0 whitespace-pre-wrap text-[length:var(--text-base)] text-ink-1">
                {{ p.body || '[图片动态]' }}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
