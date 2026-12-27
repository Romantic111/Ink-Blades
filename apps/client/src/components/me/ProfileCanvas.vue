<script setup lang="ts">
/**
 * 统一画报式个人/好友主页画布（去框化细线排版，替换原有多个零散套娃小窗口）
 */
import { computed, nextTick, ref, watch } from 'vue';
import { z } from 'zod';
import {
  Award,
  Camera,
  Check,
  ChevronRight,
  MessageSquare,
  MessageSquareText,
  Palette,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-vue-next';
import { apiRequest } from '@/adapters/http';
import type { FriendCategory, UserProfile } from '@/api/schemas';
import { useTools } from '@/api/tools';
import { useAuthStore } from '@/stores/auth';
import { useProfileModalStore } from '@/stores/profileModal';
import { useToastStore } from '@/stores/toast';
import CommunityHub from '@/components/CommunityHub.vue';
import HoloPassCard from '@/components/motion/HoloPassCard.vue';
import InkGlassProgress from '@/components/motion/InkGlassProgress.vue';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import NumberTicker from '@/components/ui/NumberTicker.vue';
import StampCard from '@/components/ui/StampCard.vue';

const props = withDefaults(
  defineProps<{
    uid: number;
    nickname: string;
    hasAvatar: boolean;
    avatarVersion?: number;
    level?: number;
    xp?: number;
    roleLabel?: string;
    qq?: string;
    isSelf?: boolean;
    profile: UserProfile | null;
    friendCount?: number;
    avatarBusy?: boolean;
    avatarMessage?: string;
    nicknameBusy?: boolean;
    nicknameMessage?: string;
    nicknameError?: boolean;
    friendCategoryId?: number | null;
    categories?: FriendCategory[];
    momentsThumbs?: string[];
    momentsSnippet?: string;
    loadingMoments?: boolean;
  }>(),
  {
    avatarVersion: 0,
    level: undefined,
    xp: undefined,
    roleLabel: '',
    qq: '',
    isSelf: false,
    friendCount: 0,
    avatarBusy: false,
    avatarMessage: '',
    nicknameBusy: false,
    nicknameMessage: '',
    nicknameError: false,
    friendCategoryId: null,
    categories: () => [],
    momentsThumbs: () => [],
    momentsSnippet: '',
    loadingMoments: false,
  }
);

const emit = defineEmits<{
  uploadAvatar: [file: File];
  clearAvatar: [];
  saveNickname: [nextName: string];
  openPortfolio: [];
  openDm: [];
  openMoments: [];
  addFriend: [];
  acceptFriend: [];
  toggleFollow: [];
  changeCategory: [categoryId: number | null];
  removeFriend: [];
}>();

// 与后端 /api/tools 名片装饰接口保持完全兼容
const showcaseMedalSchema = z.object({ id: z.number(), label: z.string() });
const showcasePostSchema = z.object({ id: z.number(), body: z.string() });
const showcaseSchema = z.object({
  signature: z.string(),
  background: z.string(),
  frame: z.string(),
  theme: z.string(),
  tags: z.string(),
  motto: z.string(),
  badges: showcaseMedalSchema.array(),
  featured: showcasePostSchema.optional(),
  medals: showcaseMedalSchema.array().optional(),
  posts: showcasePostSchema.array().optional(),
  memory: z.string().optional(),
  stats: z.object({
    posts: z.number(),
    likes: z.number(),
    fans: z.number(),
    works: z.number(),
    best: z.number().nullable(),
  }),
});

const showcase = ref<z.infer<typeof showcaseSchema> | null>(null);
const { send, busy: decorateBusy, message: decorateMessage } = useTools(showcaseSchema);

const auth = useAuthStore();
const profileModal = useProfileModalStore();
const toast = useToastStore();

interface WallItem {
  id: number;
  owner: number;
  target: number;
  nickname: string;
  body: string;
  updated: number;
}
const wallItems = ref<WallItem[]>([]);
const wallLoading = ref(false);
const wallBusy = ref(false);
const wallDraft = ref('');
const wallError = ref('');

async function loadWallMessages(): Promise<void> {
  if (!props.uid) return;
  wallLoading.value = true;
  wallError.value = '';
  try {
    const res = await apiRequest('/api/tools', {
      method: 'POST',
      body: { op: 'hub', action: 'list', uid: props.uid },
      schema: z.object({ cards: z.array(z.any()).default([]) }),
      retries: 0,
      timeoutMs: 15000,
    });
    wallItems.value = (res.cards || [])
      .filter((c: Record<string, unknown>) => c.kind === 'wall' && Number(c.target) === props.uid)
      .map((c: Record<string, unknown>) => ({
        id: Number(c.id),
        owner: Number(c.owner),
        target: Number(c.target),
        nickname: String(c.nickname || `#${c.owner}`),
        body: String(c.body || ''),
        updated: Number(c.updated || 0),
      }));
  } catch (err) {
    wallError.value = err instanceof Error ? err.message : '加载留言板失败。';
  } finally {
    wallLoading.value = false;
  }
}

async function submitWallMessage(): Promise<void> {
  const body = wallDraft.value.trim();
  if (!body || wallBusy.value || props.isSelf) return;
  wallBusy.value = true;
  wallError.value = '';
  try {
    await apiRequest('/api/tools', {
      method: 'POST',
      body: { op: 'hub', action: 'wall', uid: props.uid, target: props.uid, body },
      schema: z.record(z.string(), z.any()),
      retries: 0,
      timeoutMs: 15000,
    });
    wallDraft.value = '';
    await loadWallMessages();
  } catch (err) {
    wallError.value = err instanceof Error ? err.message : '发送留言失败。';
  } finally {
    wallBusy.value = false;
  }
}

async function deleteWallMessage(id: number): Promise<void> {
  if (wallBusy.value) return;
  wallBusy.value = true;
  wallError.value = '';
  try {
    await apiRequest('/api/tools', {
      method: 'POST',
      body: { op: 'hub', action: 'delete', uid: props.uid, target: id },
      schema: z.record(z.string(), z.any()),
      retries: 0,
      timeoutMs: 15000,
    });
    wallItems.value = wallItems.value.filter((item) => item.id !== id);
  } catch (err) {
    wallError.value = err instanceof Error ? err.message : '删除留言失败。';
  } finally {
    wallBusy.value = false;
  }
}

function formatWallTime(ts: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const themes = ['朱砂', '青竹', '玄墨', '琥珀'] as const;
const frames = ['', '金环', '朱红'] as const;
const editingDecorate = ref(false);
const decorateForm = ref({
  theme: '朱砂',
  signature: '',
  background: '',
  frame: '',
  tags: '',
  motto: '',
  memory: '',
  pinned: 0,
  medals: [] as number[],
});

const fileInputRef = ref<HTMLInputElement | null>(null);
const nicknameEditing = ref(false);
const nicknameDraft = ref('');
const nicknameInputRef = ref<HTMLInputElement | null>(null);
const confirmRemoveFriend = ref(false);
const featuredExpanded = ref(false);

const avatarSrc = computed(() =>
  props.hasAvatar
    ? `/api/platform/avatar/${props.uid}${props.avatarVersion ? `?v=${props.avatarVersion}` : ''}`
    : null
);

const activeTheme = computed(() =>
  editingDecorate.value ? decorateForm.value.theme : showcase.value?.theme || '朱砂'
);

const parsedTags = computed(() =>
  (showcase.value?.tags ?? '')
    .split(/[，,、\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
);

const xpPercent = computed(() => {
  if (props.xp === undefined) return 0;
  if ((props.level ?? 1) >= 99) return 100;
  return props.xp % 100;
});

const nicknameCharCount = computed(() => Array.from(nicknameDraft.value.trim()).length);

const medalsList = computed(() => props.profile?.medals ?? []);
const archiveWorksList = computed(() => props.profile?.archiveWorks ?? []);

const statItems = computed(() => {
  const s = showcase.value?.stats;
  const items: Array<{ label: string; value: string | number }> = [
    { label: '公开动态', value: props.profile?.postsCount ?? s?.posts ?? 0 },
    { label: '获赞', value: s?.likes ?? 0 },
    { label: '粉丝', value: props.profile?.followersCount ?? s?.fans ?? 0 },
    { label: '关注', value: props.profile?.followingCount ?? 0 },
  ];
  if (props.isSelf) {
    items.push({ label: '好友', value: props.friendCount ?? 0 });
  }
  items.push({ label: '合格设计', value: s?.works ?? 0 });
  if (s?.best != null) {
    items.push({ label: '单稿最高', value: s.best });
  }
  return items;
});

function syncDecorateForm(): void {
  const p = showcase.value;
  if (!p) return;
  decorateForm.value = {
    theme: p.theme || '朱砂',
    signature: p.signature || '',
    background: p.background || '',
    frame: p.frame || '',
    tags: p.tags || '',
    motto: p.motto || '',
    memory: p.memory || '',
    pinned: p.featured?.id || 0,
    medals: p.badges.map((m) => m.id),
  };
}

async function loadShowcase(save = false): Promise<void> {
  if (save) {
    try {
      await apiRequest('/api/tools', {
        method: 'POST',
        body: {
          op: 'hub',
          action: 'profile',
          uid: props.uid,
          title: decorateForm.value.signature,
          body: decorateForm.value.background,
          tag: decorateForm.value.frame,
        },
        schema: z.record(z.string(), z.any()),
        retries: 0,
        timeoutMs: 32000,
      });
    } catch {
      // 签名/背景/头像框保存失败时继续尝试保存名片主体并由 useTools 提示
    }
  }
  const result = await send(
    save ? { op: 'decorate', uid: props.uid, ...decorateForm.value } : { op: 'profile', uid: props.uid },
    save ? '主页装扮已保存' : ''
  );
  if (result) {
    showcase.value = result;
    syncDecorateForm();
    if (save) {
      editingDecorate.value = false;
      toast.push({
        title: '主页装扮已保存',
        body: '新的氛围色调与个性签名已立即生效',
        tone: 'success',
      });
    }
  }
}

function toggleDecorateEditor(): void {
  syncDecorateForm();
  editingDecorate.value = !editingDecorate.value;
}

async function openNicknameEditor(): Promise<void> {
  nicknameDraft.value = props.nickname;
  nicknameEditing.value = true;
  await nextTick();
  nicknameInputRef.value?.focus();
  nicknameInputRef.value?.select();
}

function submitNickname(): void {
  const nextName = nicknameDraft.value.trim();
  if (!nextName || nextName === props.nickname || props.nicknameBusy) return;
  emit('saveNickname', nextName);
}

function onAvatarFilePicked(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) {
    emit('uploadAvatar', file);
  }
}

function handleCategoryChange(event: Event): void {
  const val = (event.target as HTMLSelectElement).value;
  emit('changeCategory', val ? Number(val) : null);
}

function handleRemoveFriendClick(): void {
  if (!confirmRemoveFriend.value) {
    confirmRemoveFriend.value = true;
    return;
  }
  confirmRemoveFriend.value = false;
  emit('removeFriend');
}

function avatarFrameClass(frame?: string): string {
  if (frame === '朱红') return 'ring-2 ring-accent';
  if (frame === '金环') return 'ring-2 ring-[var(--profile-amber)]';
  return '';
}

watch(
  () => props.nickname,
  (val) => {
    if (!nicknameEditing.value) {
      nicknameDraft.value = val;
    } else if (val === nicknameDraft.value.trim() && !props.nicknameError) {
      nicknameEditing.value = false;
    }
  }
);

watch(
  () => props.uid,
  () => {
    showcase.value = null;
    editingDecorate.value = false;
    nicknameEditing.value = false;
    confirmRemoveFriend.value = false;
    featuredExpanded.value = false;
    wallDraft.value = '';
    wallError.value = '';
    void loadShowcase(false);
    void loadWallMessages();
  },
  { immediate: true }
);
</script>

<template>
  <article
    class="profile-canvas overflow-hidden rounded-[var(--radius-md)] border border-hairline bg-surface shadow-sm"
    :data-theme="activeTheme"
    :data-testid="isSelf ? 'self-profile-canvas' : 'contacts-profile-card'"
  >
    <!-- 顶部封面带与全息通行证身份区（桌面悬停呈现全息/金箔微光，移动端零干扰） -->
    <HoloPassCard intensity="subtle" class="rounded-t-[var(--radius-md)]">
    <div class="relative h-24 sm:h-28 w-full overflow-hidden border-b border-hairline bg-well">
      <img
        v-if="showcase?.background"
        :src="showcase.background"
        referrerpolicy="no-referrer"
        alt=""
        class="h-full w-full object-cover"
      />
      <div
        v-else
        class="profile-banner-tint h-full w-full"
        aria-hidden="true"
      />
      <div
        class="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-surface to-transparent"
        aria-hidden="true"
      />
    </div>

    <!-- 身份头区（仅头像上移叠压封面底边，右侧按钮保持在封面下方避免压字） -->
    <header class="px-4 sm:px-6 pb-5">
      <div class="flex flex-wrap items-start justify-between gap-3 pt-3">
        <!-- 头像与换头像触发 -->
        <div class="relative shrink-0 -mt-12 sm:-mt-14">
          <div class="rounded-[var(--radius-full)] bg-surface p-1 shadow-sm" :class="avatarFrameClass(showcase?.frame)">
            <AppAvatar
              size="lg"
              :src="avatarSrc"
              :has-image="hasAvatar"
              :name="nickname"
            />
          </div>
          <template v-if="isSelf">
            <input
              ref="fileInputRef"
              type="file"
              accept="image/*"
              data-testid="me-avatar-input"
              class="hidden"
              @change="onAvatarFilePicked"
            />
            <button
              type="button"
              :disabled="avatarBusy"
              aria-label="更换头像"
              title="更换头像"
              data-testid="me-upload-avatar-btn"
              class="absolute right-0 bottom-0 flex size-7 cursor-pointer items-center justify-center rounded-[var(--radius-full)] border border-hairline bg-surface text-ink-1 shadow-sm transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
              @click="fileInputRef?.click()"
            >
              <Camera class="size-3.5" />
            </button>
          </template>
        </div>

        <!-- 顶栏右侧主动作区 -->
        <div class="flex flex-wrap items-center gap-1.5 pt-2">
          <template v-if="isSelf">
            <AppButton
              v-if="hasAvatar"
              variant="ghost"
              size="sm"
              :disabled="avatarBusy"
              @click="emit('clearAvatar')"
            >
              <Trash2 class="size-3.5" />
              <span>默认头像</span>
            </AppButton>
            <AppButton
              v-if="showcase?.medals"
              :variant="editingDecorate ? 'primary' : 'secondary'"
              size="sm"
              @click="toggleDecorateEditor"
            >
              <Palette class="size-3.5" />
              <span>{{ editingDecorate ? '收起装扮' : '装扮主页' }}</span>
            </AppButton>
          </template>
          <template v-else-if="profile">
            <AppButton
              v-if="profile.friendState === 'friends'"
              size="sm"
              :data-testid="`friend-dm-btn-${uid}`"
              @click="emit('openDm')"
            >
              <MessageSquare class="size-3.5" />
              <span>发消息</span>
            </AppButton>
            <AppButton
              v-else-if="profile.friendState === 'incoming'"
              size="sm"
              @click="emit('acceptFriend')"
            >
              <Check class="size-3.5" />
              <span>通过申请</span>
            </AppButton>
            <span
              v-else-if="profile.friendState === 'outgoing'"
              class="rounded-[var(--radius-sm)] border border-hairline bg-well px-2.5 py-1 text-[length:var(--text-xs)] text-ink-3"
            >
              已发送申请
            </span>
            <AppButton
              v-else
              size="sm"
              @click="emit('addFriend')"
            >
              <UserPlus class="size-3.5" />
              <span>加好友</span>
            </AppButton>

            <AppButton
              :variant="profile.following ? 'secondary' : 'ghost'"
              size="sm"
              @click="emit('toggleFollow')"
            >
              <UserCheck v-if="profile.following" class="size-3.5 text-accent" />
              <UserPlus v-else class="size-3.5" />
              <span>{{ profile.following ? '已关注' : '关注' }}</span>
            </AppButton>
          </template>

          <CommunityHub :uid="uid" compact label="完整设计履历" />
        </div>
      </div>

      <!-- 昵称、等级、UID 与宣言 -->
      <div class="mt-3 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="m-0 font-[family-name:var(--font-serif)] text-[length:var(--text-xl)] font-bold tracking-tight text-ink-1">
            {{ nickname }}
          </h2>
          <button
            v-if="isSelf"
            type="button"
            class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-well px-1.5 text-[11px] font-medium text-ink-2 transition-colors hover:border-accent/50 hover:text-accent"
            :aria-expanded="nicknameEditing"
            :disabled="nicknameBusy"
            aria-label="修改昵称"
            data-testid="me-edit-nickname-btn"
            @click="nicknameEditing ? (nicknameEditing = false) : openNicknameEditor()"
          >
            <X v-if="nicknameEditing" class="size-3" />
            <Pencil v-else class="size-3" />
            <span>{{ nicknameEditing ? '取消' : '改名' }}</span>
          </button>
          <AppBadge v-if="level !== undefined" variant="accent" :label="`Lv${level}`" />
          <AppBadge v-if="roleLabel" variant="neutral" :label="roleLabel" />
        </div>

        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
          <span>UID #{{ uid }}</span>
          <span v-if="isSelf && qq">QQ {{ qq }}</span>
          <span v-if="isSelf && xp !== undefined">
            XP {{ xp }}（{{ (level ?? 1) >= 99 ? '已满级' : `${xpPercent}/100` }}）
          </span>
        </div>

        <p v-if="showcase?.signature || showcase?.motto" class="m-0 text-[length:var(--text-sm)] leading-relaxed text-ink-2 break-words">
          {{ [showcase?.signature, showcase?.motto].filter(Boolean).join(' · ') }}
        </p>

        <!-- 佩戴勋章与设计标签（极简克制胶囊） -->
        <div v-if="showcase?.badges.length || parsedTags.length" class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span
            v-for="m in showcase?.badges ?? []"
            :key="m.id"
            class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-accent"
          >
            <Sparkles class="size-3" />
            <span>{{ m.label }}</span>
          </span>
          <span
            v-for="(tag, idx) in parsedTags"
            :key="idx"
            class="inline-flex items-center rounded-[var(--radius-sm)] border border-hairline bg-well px-2 py-0.5 text-[length:var(--text-xs)] text-ink-2"
          >
            # {{ tag }}
          </span>
        </div>

        <!-- 状态反馈 -->
        <p v-if="avatarMessage" class="m-0 text-[length:var(--text-xs)] text-accent" data-testid="me-avatar-status">
          {{ avatarMessage }}
        </p>
        <p
          v-if="nicknameMessage"
          role="status"
          class="m-0 text-[length:var(--text-xs)]"
          :class="nicknameError ? 'text-accent' : 'text-ink-2'"
        >
          {{ nicknameMessage }}
        </p>
        <p v-if="decorateMessage" role="status" class="m-0 text-[length:var(--text-xs)] text-accent">
          {{ decorateMessage }}
        </p>

        <!-- 个人内联改名输入行 -->
        <form
          v-if="isSelf && nicknameEditing"
          class="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-hairline bg-well p-2.5"
          @submit.prevent="submitNickname"
          @keydown.escape.prevent="nicknameEditing = false"
        >
          <input
            ref="nicknameInputRef"
            v-model="nicknameDraft"
            type="text"
            maxlength="24"
            required
            :disabled="nicknameBusy"
            placeholder="输入 1–24 字新昵称（不能纯数字）"
            aria-label="新昵称"
            class="h-8 min-w-[180px] flex-1 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-sm)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <span class="text-[11px] font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
            {{ nicknameCharCount }}/24
          </span>
          <AppButton
            type="submit"
            size="sm"
            :loading="nicknameBusy"
            :disabled="!nicknameDraft.trim() || nicknameDraft.trim() === nickname"
          >
            保存
          </AppButton>
          <AppButton type="button" variant="ghost" size="sm" @click="nicknameEditing = false">
            取消
          </AppButton>
        </form>
      </div>
    </header>
    </HoloPassCard>

    <!-- 一体化无框统计横条（合并去重） -->
    <section class="border-t border-hairline bg-well/40" aria-label="设计数据概览">
      <div class="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-x-6 gap-y-3 px-4 sm:px-6 py-3.5">
        <div v-for="stat in statItems" :key="stat.label" class="min-w-[56px]">
          <div class="text-[length:var(--text-md)] font-bold text-ink-1 font-[family-name:var(--font-mono)] tabular-nums">
            <NumberTicker
              v-if="typeof stat.value === 'number'"
              :value="stat.value"
              :decimals="Number.isInteger(stat.value) ? 0 : 1"
            />
            <template v-else>{{ stat.value }}</template>
          </div>
          <div class="text-[11px] text-ink-3">{{ stat.label }}</div>
        </div>
      </div>
      <!-- 双风格宣纸水墨 / 液态玻璃等级经验进度条（仅本人展示） -->
      <div v-if="isSelf && xp !== undefined" class="px-4 sm:px-6 pb-3.5">
        <InkGlassProgress
          :value="xpPercent"
          :max="100"
          :label="`等级进度 · Lv${level ?? 1}`"
          :hint="(level ?? 1) >= 99 ? '已满级' : `${xpPercent} / 100 XP`"
          size="sm"
          aria-label="个人等级经验进度"
        />
      </div>
    </section>

    <!-- 页内「装扮主页」编辑面板 -->
    <form
      v-if="isSelf && editingDecorate"
      class="border-t border-hairline bg-well/60 p-4 sm:p-6 space-y-4"
      @submit.prevent="loadShowcase(true)"
    >
      <div class="flex items-center justify-between">
        <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-1">主页装扮与展示设置</h3>
        <span class="text-[11px] text-ink-3">实时预览氛围色调</span>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>氛围色调</span>
          <div class="flex flex-wrap gap-1.5 pt-0.5">
            <button
              v-for="t in themes"
              :key="t"
              type="button"
              class="cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-xs)] transition-colors"
              :class="decorateForm.theme === t ? 'border-accent bg-accent-soft text-accent font-semibold' : 'border-hairline bg-surface text-ink-2 hover:text-ink-1'"
              @click="decorateForm.theme = t"
            >
              {{ t }}
            </button>
          </div>
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>置顶广场作品</span>
          <select
            v-model="decorateForm.pinned"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          >
            <option :value="0">不置顶</option>
            <option v-for="p in showcase?.posts ?? []" :key="p.id" :value="p.id">
              {{ p.body || `图片作品 ${p.id}` }}
            </option>
          </select>
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>个人签名</span>
          <input
            v-model="decorateForm.signature"
            type="text"
            maxlength="80"
            placeholder="展示在个人主页头部的签名..."
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          />
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>头像框样式</span>
          <select
            v-model="decorateForm.frame"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          >
            <option v-for="fr in frames" :key="fr || 'default'" :value="fr">
              {{ fr || '默认边框' }}
            </option>
          </select>
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2 sm:col-span-2">
          <span>封面背景图 HTTPS 地址</span>
          <input
            v-model="decorateForm.background"
            type="url"
            maxlength="400"
            placeholder="可选，粘贴可信图床 HTTPS 链接作为顶部封面背景"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          />
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>个人宣言</span>
          <input
            v-model="decorateForm.motto"
            type="text"
            maxlength="100"
            placeholder="一句话介绍你的设计理念..."
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          />
        </label>

        <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
          <span>设计标签（逗号分隔）</span>
          <input
            v-model="decorateForm.tags"
            type="text"
            maxlength="60"
            placeholder="机制流，史实党"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
          />
        </label>
      </div>

      <div v-if="showcase?.medals?.length" class="space-y-1.5 text-[length:var(--text-xs)] text-ink-2">
        <span>佩戴勋章（按勾选顺序展示，最多 3 枚）</span>
        <div class="flex flex-wrap gap-2">
          <label
            v-for="m in showcase.medals"
            :key="m.id"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 py-1 text-ink-1"
          >
            <input
              v-model="decorateForm.medals"
              type="checkbox"
              :value="m.id"
              :disabled="decorateForm.medals.length >= 3 && !decorateForm.medals.includes(m.id)"
            />
            <span>{{ m.label }}</span>
            <span v-if="decorateForm.medals.includes(m.id)" class="text-[11px] font-bold text-accent">
              {{ decorateForm.medals.indexOf(m.id) + 1 }}
            </span>
          </label>
        </div>
      </div>

      <label class="block space-y-1 text-[length:var(--text-xs)] text-ink-2">
        <span>貂蝉记忆（自愿填写，仅自己可见，在公共聊天 @ 貂蝉 时生效）</span>
        <input
          v-model="decorateForm.memory"
          type="text"
          maxlength="160"
          placeholder="例如：叫我阿墨，喜欢短技能，点评时直接挑毛病（清空保存即删除）"
          class="h-9 w-full rounded-[var(--radius-sm)] border border-hairline bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
        />
      </label>

      <div class="flex justify-end gap-2">
        <AppButton type="button" variant="ghost" size="sm" @click="editingDecorate = false">取消</AppButton>
        <AppButton type="submit" size="sm" :loading="decorateBusy">保存主页</AppButton>
      </div>
    </form>

    <!-- 细线分区内容流（告别多卡片套娃） -->
    <div class="divide-y divide-hairline border-t border-hairline">
      <!-- 1. 置顶代表作 -->
      <section v-if="showcase?.featured" class="px-4 sm:px-6 py-4 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <h3 class="m-0 text-[length:var(--text-xs)] font-semibold text-ink-3">置顶代表作</h3>
          <button
            v-if="(showcase.featured.body || '').length > 120"
            type="button"
            class="cursor-pointer text-[11px] text-accent hover:underline"
            @click="featuredExpanded = !featuredExpanded"
          >
            {{ featuredExpanded ? '收起' : '展开全文' }}
          </button>
        </div>
        <blockquote class="m-0 border-l-2 border-accent pl-3 text-[length:var(--text-sm)] leading-relaxed text-ink-1 whitespace-pre-wrap break-words" :class="!featuredExpanded ? 'line-clamp-3' : ''">
          {{ showcase.featured.body || '图片作品' }}
        </blockquote>
      </section>

      <!-- 2. 荣誉勋章（单层网格，无多余套娃边界） -->
      <section class="px-4 sm:px-6 py-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <Award class="size-3.5 text-accent" />
            <span>荣誉勋章（{{ medalsList.length }}）</span>
          </h3>
          <button
            v-if="isSelf"
            type="button"
            class="cursor-pointer text-[length:var(--text-xs)] font-medium text-accent hover:underline"
            data-testid="me-goto-portfolio-btn"
            @click="emit('openPortfolio')"
          >
            管理作品集与勋章 →
          </button>
        </div>

        <div v-if="medalsList.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StampCard
            v-for="medal in medalsList.slice(0, 8)"
            :key="medal.code"
            as="article"
            compact
            :selected="medal.tier === 'special'"
            :aria-label="`${medal.label}${medal.seasonName ? `，${medal.seasonName}` : ''}`"
          >
            <div class="flex items-start gap-2.5">
              <div class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-accent">
                <Sparkles v-if="medal.tier === 'special'" class="size-3.5" />
                <Trophy v-else class="size-3.5" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="truncate text-[length:var(--text-sm)] font-bold font-[family-name:var(--font-serif)] text-ink-1">
                  {{ medal.label }}
                </div>
                <p v-if="medal.seasonName || medal.reason" class="m-0 mt-0.5 text-[11px] leading-snug text-ink-3">
                  {{ [medal.seasonName, medal.reason].filter(Boolean).join(' · ') }}
                </p>
              </div>
            </div>
          </StampCard>
        </div>
        <p v-else class="m-0 text-[length:var(--text-xs)] text-ink-3">
          暂无荣誉勋章{{ isSelf ? '，参赛并在广场分享作品可点亮。' : '。' }}
        </p>
      </section>

      <!-- 3. 荣誉殿堂入选作品 -->
      <section v-if="archiveWorksList.length" class="px-4 sm:px-6 py-4 space-y-2" aria-label="荣誉殿堂作品">
        <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
          <Trophy class="size-3.5 text-accent" />
          <span>荣誉殿堂作品（{{ archiveWorksList.length }}）</span>
        </h3>
        <ul class="m-0 divide-y divide-hairline list-none p-0">
          <li
            v-for="work in archiveWorksList"
            :key="work.id"
            class="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
          >
            <div class="min-w-0">
              <span class="font-semibold text-[length:var(--text-sm)] text-ink-1">
                {{ work.workTitle || work.awardTitle || work.seasonName }}
              </span>
              <span class="ml-2 text-[length:var(--text-xs)] text-ink-3">
                {{ [work.seasonName, work.rankLabel, work.awardTitle === work.workTitle ? null : work.awardTitle].filter(Boolean).join(' · ') }}
              </span>
            </div>
            <span v-if="work.score != null" class="shrink-0 font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] font-semibold text-accent">
              {{ work.score }} 分
            </span>
          </li>
        </ul>
      </section>

      <!-- 3.5 原生内联留言板（无需打开设计社区弹窗即可读/发/删留言） -->
      <section class="px-4 sm:px-6 py-4 space-y-2.5" aria-label="留言板" data-testid="profile-guestbook">
        <div class="flex items-center justify-between">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <MessageSquareText class="size-3.5 text-accent" />
            <span>留言板（{{ wallItems.length }}）</span>
          </h3>
        </div>

        <p v-if="wallError" class="m-0 text-[length:var(--text-xs)] text-accent">{{ wallError }}</p>

        <ShimmerSkeleton
          v-if="wallLoading && !wallItems.length"
          variant="comments"
          :count="2"
          label="正在加载留言板"
        />
        <ul v-else-if="wallItems.length" class="m-0 list-none divide-y divide-hairline p-0">
          <li
            v-for="item in wallItems"
            :key="item.id"
            class="flex items-start justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5 text-[length:var(--text-xs)]"
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  class="cursor-pointer font-semibold text-ink-1 hover:text-accent hover:underline"
                  @click="profileModal.open(item.owner)"
                >
                  {{ item.nickname }}
                </button>
                <span class="text-ink-3">{{ formatWallTime(item.updated) }}</span>
              </div>
              <p class="m-0 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-ink-1">{{ item.body }}</p>
            </div>
            <button
              v-if="isSelf || item.owner === auth.user?.uid"
              type="button"
              :disabled="wallBusy"
              class="shrink-0 cursor-pointer rounded-[var(--radius-sm)] px-1.5 py-0.5 text-ink-3 transition-colors hover:bg-subtle hover:text-accent disabled:opacity-50"
              aria-label="删除留言"
              @click="deleteWallMessage(item.id)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </li>
        </ul>
        <p v-else-if="!wallLoading" class="m-0 text-[length:var(--text-xs)] text-ink-3">
          {{ isSelf ? '还没有好友给你留言。' : '还没有人在这里留过言，写一句打个招呼吧。' }}
        </p>

        <form v-if="!isSelf" class="flex items-center gap-2 pt-1" @submit.prevent="submitWallMessage">
          <input
            v-model="wallDraft"
            type="text"
            maxlength="500"
            placeholder="给作者留一句话..."
            data-testid="profile-wall-input"
            class="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent"
          />
          <AppButton type="submit" size="sm" :disabled="wallBusy || !wallDraft.trim()" data-testid="profile-wall-submit">
            <Send class="size-3.5" />
            <span>留言</span>
          </AppButton>
        </form>
      </section>

      <!-- 4. 好友朋友圈预览（仅对好友展示） -->
      <button
        v-if="!isSelf && profile?.friendState === 'friends'"
        type="button"
        class="flex w-full cursor-pointer items-center gap-3 px-4 sm:px-6 py-3.5 text-left transition-colors hover:bg-subtle"
        data-testid="profile-moments-row"
        @click="emit('openMoments')"
      >
        <span class="w-16 shrink-0 text-[length:var(--text-xs)] font-semibold text-ink-2">朋友圈</span>
        <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          <template v-if="momentsThumbs.length">
            <AppMediaImage
              v-for="thumb in momentsThumbs"
              :key="thumb"
              :src="thumb"
              alt="朋友圈照片"
              img-class="size-11 shrink-0 rounded-[var(--radius-sm)] border border-hairline object-cover"
            />
          </template>
          <div v-else-if="loadingMoments" class="flex items-center gap-1.5" aria-busy="true" aria-label="正在加载朋友圈预览">
            <span v-for="n in 3" :key="n" class="ib-shimmer size-11 shrink-0 rounded-[var(--radius-sm)]" />
          </div>
          <span v-else class="truncate text-[length:var(--text-xs)] text-ink-3">
            {{ momentsSnippet || '查看 Ta 的朋友圈动态' }}
          </span>
        </div>
        <ChevronRight class="size-4 shrink-0 text-ink-3" />
      </button>

      <!-- 5. 好友关系管理行（仅对好友展示） -->
      <div
        v-if="!isSelf && profile?.friendState === 'friends'"
        class="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 text-[length:var(--text-xs)]"
      >
        <div class="flex items-center gap-2">
          <span class="text-ink-3">好友分组</span>
          <select
            :value="friendCategoryId ?? ''"
            aria-label="移动好友分组"
            :data-testid="`friend-category-select-${uid}`"
            class="h-8 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
            @change="handleCategoryChange"
          >
            <option value="">未分组</option>
            <option v-for="c in categories" :key="c.id" :value="String(c.id)">
              {{ c.name }}
            </option>
          </select>
        </div>

        <AppButton
          :variant="confirmRemoveFriend ? 'danger' : 'ghost'"
          size="sm"
          @click="handleRemoveFriendClick"
        >
          <UserMinus class="size-3.5" />
          <span>{{ confirmRemoveFriend ? '确认删除好友' : '删除好友' }}</span>
        </AppButton>
      </div>
    </div>
  </article>
</template>

<style scoped>
.profile-canvas {
  --banner-tint: var(--accent);
}
.profile-canvas[data-theme='青竹'] {
  --banner-tint: var(--profile-jade);
}
.profile-canvas[data-theme='玄墨'] {
  --banner-tint: var(--ink-1);
}
.profile-canvas[data-theme='琥珀'] {
  --banner-tint: var(--profile-amber);
}
.profile-banner-tint {
  background: linear-gradient(180deg, color-mix(in oklab, var(--banner-tint) 10%, transparent) 0%, transparent 100%);
  border-top: 2px solid color-mix(in oklab, var(--banner-tint) 45%, transparent);
}
</style>
