<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ArrowLeft,
  BookOpen,
  Edit3,
  Heart,
  MessageCircle,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-vue-next';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import ColumnEditorDialog from './ColumnEditorDialog.vue';
import type { ColumnItem, FeedPost } from '@/api/schemas';
import { platformApi } from '@/api/client';
import { usePlazaStore } from '@/stores/plaza';
import { useAuthStore } from '@/stores/auth';

const emit = defineEmits<{
  openPost: [postId: number];
}>();

const store = usePlazaStore();
const auth = useAuthStore();

const editorOpen = ref(false);
const editingCol = ref<ColumnItem | null>(null);
const confirmDeleteCol = ref(false);
const myPublicPosts = ref<FeedPost[]>([]);
const showAddArticle = ref(false);
const loadingMyPosts = ref(false);

const includedSet = computed(() => new Set(store.activeColumnArticles.map((a) => a.id)));

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function openCreate(): void {
  editingCol.value = null;
  editorOpen.value = true;
}

function openEdit(col: ColumnItem): void {
  editingCol.value = col;
  editorOpen.value = true;
}

async function switchColumnsScope(scope: 'all' | 'mine'): Promise<void> {
  store.columnsScope = scope;
  store.closeColumnDetail();
  await store.loadColumns();
}

async function openAddArticlePanel(): Promise<void> {
  showAddArticle.value = !showAddArticle.value;
  if (!showAddArticle.value || !auth.user) return;
  loadingMyPosts.value = true;
  try {
    const res = await platformApi.getFeed({ scope: 'blog', author: auth.user.uid });
    myPublicPosts.value = res.posts.filter((p) => p.scope === 'blog');
  } finally {
    loadingMyPosts.value = false;
  }
}

async function handleDeleteColumn(colId: number): Promise<void> {
  if (!confirmDeleteCol.value) {
    confirmDeleteCol.value = true;
    return;
  }
  await store.removeColumn(colId);
  confirmDeleteCol.value = false;
}
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <!-- 专栏详情视图 -->
    <template v-if="store.activeColumnDetail">
      <div class="hidden md:flex items-center justify-between gap-[var(--space-1)]">
        <AppButton variant="ghost" size="sm" @click="store.closeColumnDetail()">
          <ArrowLeft class="size-4" />
          <span>返回专栏列表</span>
        </AppButton>

        <div v-if="store.activeColumnDetail.mine" class="flex items-center gap-[var(--space-1)]">
          <AppButton variant="secondary" size="sm" @click="openEdit(store.activeColumnDetail)">
            <Edit3 class="size-3.5" />
            <span>编辑</span>
          </AppButton>
          <AppButton
            v-if="confirmDeleteCol"
            variant="secondary"
            size="sm"
            @click="confirmDeleteCol = false"
          >
            取消
          </AppButton>
          <AppButton
            :variant="confirmDeleteCol ? 'danger' : 'ghost'"
            size="sm"
            @click="handleDeleteColumn(store.activeColumnDetail.id)"
          >
            <Trash2 class="size-3.5" />
            <span>{{ confirmDeleteCol ? '确认删除专栏' : '删除' }}</span>
          </AppButton>
        </div>
      </div>

      <!-- 专栏简介头卡 -->
      <div class="overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-sm">
        <div v-if="store.activeColumnDetail.hasCover" class="h-44 w-full overflow-hidden border-b border-line bg-subtle">
          <AppMediaImage :src="`/api/columns/cover?id=${store.activeColumnDetail.id}`" alt="专栏封面" />
        </div>
        <div class="p-[var(--space-2)] space-y-[var(--space-2)]">
          <div class="flex flex-wrap items-start justify-between gap-[var(--space-2)]">
            <div class="min-w-0 flex-[1_1_12rem]">
              <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
                {{ store.activeColumnDetail.title }}
              </h2>
              <p class="mt-[var(--space-half)] mb-0 text-[length:var(--text-sm)] text-ink-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {{ store.activeColumnDetail.description || '作者还没写简介' }}
              </p>
            </div>
            <AppButton
              v-if="!store.activeColumnDetail.mine"
              :variant="store.activeColumnDetail.following ? 'secondary' : 'primary'"
              size="sm"
              class="shrink-0 whitespace-nowrap"
              @click="store.toggleFollow(store.activeColumnDetail.uid, Boolean(store.activeColumnDetail.following))"
            >
              <UserCheck v-if="store.activeColumnDetail.following" class="size-3.5 shrink-0" />
              <UserPlus v-else class="size-3.5 shrink-0" />
              <span>{{ store.activeColumnDetail.following ? '已关注作者' : '关注作者' }}</span>
            </AppButton>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-[var(--space-2)] border-t border-line pt-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3">
            <div class="flex items-center gap-[var(--space-1)]">
              <AppAvatar
                size="sm"
                :src="store.activeColumnDetail.hasAvatar ? `/api/platform/avatar/${store.activeColumnDetail.uid}` : null"
                :has-image="store.activeColumnDetail.hasAvatar"
                :name="store.activeColumnDetail.nickname"
              />
              <span class="font-medium text-ink-1">{{ store.activeColumnDetail.nickname }}</span>
              <AppBadge variant="neutral" :label="'Lv' + store.activeColumnDetail.level" />
            </div>
            <span>
              {{ store.activeColumnDetail.articleCount }} 篇文章 · {{ store.activeColumnDetail.totalLikes }} 次获赞 · 更新于 {{ formatDate(store.activeColumnDetail.updatedAt) }}
            </span>
          </div>
        </div>
      </div>

      <!-- 专栏作者收录公开文章管理 -->
      <div v-if="store.activeColumnDetail.mine" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] space-y-[var(--space-1)]">
        <div class="flex items-center justify-between">
          <span class="text-[length:var(--text-sm)] font-semibold">专栏文章管理</span>
          <AppButton variant="secondary" size="sm" @click="openAddArticlePanel">
            <Plus class="size-3.5" />
            <span>{{ showAddArticle ? '收起收录列表' : '收录公开文章' }}</span>
          </AppButton>
        </div>

        <div v-if="showAddArticle" class="space-y-[var(--space-1)] border-t border-line pt-[var(--space-1)]">
          <p v-if="loadingMyPosts" class="m-0 text-[length:var(--text-xs)] text-ink-3">正在加载你发布的公开文章...</p>
          <p v-else-if="!myPublicPosts.length" class="m-0 text-[length:var(--text-xs)] text-ink-3">你还没在广场发过帖子</p>
          <div
            v-for="mp in myPublicPosts"
            :key="mp.id"
            class="flex items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-sm)] bg-canvas px-[var(--space-2)] py-[var(--space-1)]"
          >
            <span class="truncate text-[length:var(--text-sm)] text-ink-1">{{ mp.body || '[图片文章]' }}</span>
            <AppButton
              :variant="includedSet.has(mp.id) ? 'secondary' : 'primary'"
              size="sm"
              @click="store.toggleColumnItem(store.activeColumnDetail.id, mp.id, includedSet.has(mp.id) ? 'remove' : 'add')"
            >
              {{ includedSet.has(mp.id) ? '移出' : '收录' }}
            </AppButton>
          </div>
        </div>
      </div>

      <!-- 专栏文章目录 -->
      <div class="space-y-[var(--space-1)]">
        <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-2">
          收录文章目录（{{ store.activeColumnArticles.length }}）
        </h3>
        <p v-if="store.loadingColumnDetail" class="py-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
          正在加载目录...
        </p>
        <p v-else-if="!store.activeColumnArticles.length" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] text-center text-[length:var(--text-sm)] text-ink-3">
          这个专栏还没收录文章
        </p>
        <div
          v-for="(art, idx) in store.activeColumnArticles"
          :key="art.id"
          class="flex items-start justify-between gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] shadow-sm"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 items-start gap-[var(--space-2)] text-left cursor-pointer"
            @click="emit('openPost', art.id)"
          >
            <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-accent-soft text-[length:var(--text-xs)] font-bold text-accent">
              {{ idx + 1 }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="m-0 text-[length:var(--text-base)] text-ink-1 line-clamp-2">{{ art.body || '[图片文章]' }}</p>
              <div class="mt-[var(--space-half)] flex items-center gap-[var(--space-2)] text-[length:var(--text-xs)] text-ink-3">
                <span>{{ formatDate(art.posted) }}</span>
                <span class="inline-flex items-center gap-0.5"><Heart class="size-3" /> {{ art.likes }}</span>
                <span class="inline-flex items-center gap-0.5"><MessageCircle class="size-3" /> {{ art.comments }}</span>
              </div>
            </div>
          </button>
          <div v-if="art.thumb" class="size-16 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-line">
            <AppMediaImage :src="art.thumb" alt="文章缩略图" />
          </div>
          <AppButton
            v-if="store.activeColumnDetail.mine"
            variant="ghost"
            size="sm"
            @click="store.toggleColumnItem(store.activeColumnDetail.id, art.id, 'remove')"
          >
            移出
          </AppButton>
        </div>
      </div>
    </template>

    <!-- 专栏列表视图 -->
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-[var(--space-1)]">
        <div class="flex items-center gap-[var(--space-1)]">
          <AppButton
            :variant="store.columnsScope === 'all' ? 'primary' : 'secondary'"
            size="sm"
            @click="switchColumnsScope('all')"
          >
            全部专栏
          </AppButton>
          <AppButton
            :variant="store.columnsScope === 'mine' ? 'primary' : 'secondary'"
            size="sm"
            @click="switchColumnsScope('mine')"
          >
            我的专栏
          </AppButton>
        </div>

        <AppButton size="sm" data-testid="create-column-btn" @click="openCreate">
          <Plus class="size-4" />
          <span>新建专栏</span>
        </AppButton>
      </div>

      <p v-if="store.loadingColumns && !store.columns.length" class="py-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
        正在加载专栏目录...
      </p>
      <p
        v-else-if="!store.columns.length"
        class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3"
      >
        还没有专栏，点右上角建一个吧。
      </p>

      <div v-else class="grid grid-cols-1 gap-[var(--space-2)] lg:grid-cols-2">
        <button
          v-for="col in store.columns"
          :key="col.id"
          type="button"
          class="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface text-left shadow-sm transition-colors hover:border-accent cursor-pointer"
          :data-testid="`column-card-${col.id}`"
          @click="store.loadColumnDetail(col.id)"
        >
          <div v-if="col.hasCover" class="h-32 w-full overflow-hidden border-b border-line bg-subtle">
            <AppMediaImage :src="`/api/columns/cover?id=${col.id}`" alt="专栏封面" />
          </div>
          <div class="flex flex-1 flex-col justify-between p-[var(--space-2)] space-y-[var(--space-2)]">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 font-semibold text-[length:var(--text-md)] text-ink-1">
                  <BookOpen class="size-4 shrink-0 text-accent" />
                  <span class="truncate">{{ col.title }}</span>
                </span>
                <AppBadge v-if="col.mine" variant="accent" label="我的" />
              </div>
              <p class="mt-[var(--space-1)] mb-0 text-[length:var(--text-sm)] text-ink-2 line-clamp-2">
                {{ col.description || '作者还没写简介' }}
              </p>
            </div>
            <div class="flex items-center justify-between border-t border-line pt-[var(--space-1)] text-[length:var(--text-xs)] text-ink-3">
              <span>{{ col.nickname }} · {{ col.articleCount }} 篇</span>
              <span>{{ col.totalLikes }} 赞</span>
            </div>
          </div>
        </button>
      </div>
    </template>

    <ColumnEditorDialog
      v-model:open="editorOpen"
      :editing="editingCol"
      :on-create="store.createColumn"
      :on-update="store.updateColumn"
    />
  </div>
</template>
