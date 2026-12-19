<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  Compass,
  Heart,
  MessageCircle,
  RefreshCw,
  Settings,
} from 'lucide-vue-next';
import AppButton from '@/components/ui/AppButton.vue';
import MePortfolioPanel from './MePortfolioPanel.vue';
import MySubmissions from './MySubmissions.vue';
import ProfileCanvas from './ProfileCanvas.vue';
import { platformApi } from '@/api/client';
import type { FeedPost, UserProfile } from '@/api/schemas';
import { useAuthStore } from '@/stores/auth';
import { compressImageToAvatarPng } from '@/utils/imageCompress';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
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

const profile = ref<UserProfile | null>(null);
const friendCount = ref(0);
const loadingOverview = ref(false);
const avatarBusy = ref(false);
const avatarMessage = ref('');
const nicknameBusy = ref(false);
const nicknameError = ref(false);
const nicknameMessage = ref('');

async function handleSaveNickname(nextName: string): Promise<void> {
  if (nicknameBusy.value || !auth.user) return;
  nicknameBusy.value = true;
  nicknameError.value = false;
  nicknameMessage.value = '';
  try {
    await auth.updateNickname(nextName);
    nicknameMessage.value = '昵称已更新。';
  } catch (error) {
    nicknameError.value = true;
    nicknameMessage.value = error instanceof Error ? error.message : '修改昵称失败。';
  } finally {
    nicknameBusy.value = false;
  }
}

const ME_POST_TAB_KEY = 'ink-blades-me-post-tab';
const ME_POST_TABS = ['blog', 'bookmarks'] as const;

const postSubTab = ref<'blog' | 'bookmarks'>(
  readSyncPref(ME_POST_TAB_KEY, ME_POST_TABS, 'blog'),
);
watch(postSubTab, (next) => {
  savePref(ME_POST_TAB_KEY, next);
});
void hydratePref(ME_POST_TAB_KEY, ME_POST_TABS, (saved) => {
  postSubTab.value = saved;
});
const myPosts = ref<FeedPost[]>([]);
const loadingPosts = ref(false);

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
  { key: 'profile', label: '个人主页' },
  { key: 'submissions', label: '我的投稿' },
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

async function handleAvatarUpload(file: File): Promise<void> {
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
        <template v-else-if="section === 'submissions'">我的投稿</template>
        <template v-else-if="section === 'my-posts'">我的动态与收藏</template>
        <template v-else>个人主页</template>
      </h2>

      <div class="flex items-center gap-[var(--space-1)]">
        <AppButton
          variant="secondary"
          size="sm"
          class="md:hidden"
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

    <!-- 移动端凹陷分段导航条 (< 768px) -->
    <div class="flex md:hidden shrink-0 border-b border-hairline bg-surface px-[var(--space-2)] py-[var(--space-1)]">
      <div class="grid w-full grid-cols-4 items-center gap-0.5 rounded-[var(--radius-md)] bg-well p-1">
        <button
          v-for="item in mobileSections"
          :key="item.key"
          type="button"
          class="min-h-[32px] rounded-[var(--radius-sm)] px-2 py-1 text-center text-[length:var(--text-xs)] font-medium transition-all cursor-pointer"
          :class="section === item.key ? 'bg-surface text-accent font-semibold shadow-sm' : 'text-ink-2 hover:text-ink-1'"
          @click="emit('update:section', item.key)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="mobile-dock-scroll min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="mx-auto max-w-4xl space-y-[var(--space-2)]">
        <!-- 1. 画报式个人主页 -->
        <ProfileCanvas
          v-if="section === 'profile' && auth.user"
          :uid="auth.user.uid"
          :nickname="auth.user.nickname"
          :has-avatar="auth.user.hasAvatar"
          :avatar-version="auth.avatarVersion"
          :level="auth.user.level"
          :xp="auth.user.xp"
          :role-label="roleLabel"
          :qq="auth.user.qq"
          is-self
          :profile="profile"
          :friend-count="friendCount"
          :avatar-busy="avatarBusy"
          :avatar-message="avatarMessage"
          :nickname-busy="nicknameBusy"
          :nickname-message="nicknameMessage"
          :nickname-error="nicknameError"
          @upload-avatar="handleAvatarUpload"
          @clear-avatar="handleClearAvatar"
          @save-nickname="handleSaveNickname"
          @open-portfolio="emit('update:section', 'portfolio')"
        />

        <!-- 2. 作品集与荣誉勋章 -->
        <MePortfolioPanel v-else-if="section === 'portfolio'" />
        <MySubmissions v-else-if="section === 'submissions'" />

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
