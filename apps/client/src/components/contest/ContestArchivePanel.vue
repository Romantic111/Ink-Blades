<script setup lang="ts">
/**
 * 多届赛事框架与历届获奖作品档案馆（版主可在页面内直接编辑届次信息与荣誉殿堂作品）
 */
import { computed, onMounted, ref, watch } from 'vue';
import { Archive, Award, Calendar, Check, Pencil, Plus, Sparkles, Trash2, Trophy, X } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { ContestArchiveEntry, ContestSeason } from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{
  seasonId?: number | null;
}>();

const emit = defineEmits<{
  selectSeason: [id: number];
  enterActiveSjd: [];
  seasonsChanged: [];
}>();

const auth = useAuthStore();
const isOwner = computed(() => auth.user?.role === 'admin');

const seasons = ref<ContestSeason[]>([]);
const selectedId = ref<number | null>(props.seasonId ?? null);
const entries = ref<ContestArchiveEntry[]>([]);
const loadingList = ref(false);
const loadingEntries = ref(false);
const errorMsg = ref('');
const selectedAwardFilter = ref('全部');

const factions: Array<'魏' | '蜀' | '吴' | '群' | '神' | '晋'> = ['魏', '蜀', '吴', '群', '神', '晋'];

// 编辑届次弹窗状态
const seasonEditorOpen = ref(false);
const seasonSaving = ref(false);
const seasonFormError = ref('');
const editSeasonName = ref('');
const editSeasonSubtitle = ref('');
const editSeasonStatus = ref<ContestSeason['status']>('archived');
const editSeasonStartDate = ref('');
const editSeasonEndDate = ref('');
const editSeasonTheme = ref('');
const editSeasonRules = ref('');
const editSeasonChampion = ref('');

// 新增/编辑荣誉殿堂作品弹窗状态
const entryEditorOpen = ref(false);
const entrySaving = ref(false);
const entryFormError = ref('');
const editingEntryId = ref<number | null>(null);
const editEntryRank = ref('第1名');
const editEntryAward = ref('');
const editEntryWorkTitle = ref('');
const editEntryAuthorName = ref('');
const editEntryAuthorUid = ref('');
const editEntryFaction = ref('群');
const editEntryScore = ref('');
const editEntrySummary = ref('');

const activeSeason = computed(() => seasons.value.find((s) => s.id === selectedId.value) ?? seasons.value[0] ?? null);

// 提取当前届次内出现过的所有命题/奖项分类，供快速筛选
const awardCategories = computed(() => {
  const seen = new Set<string>();
  for (const e of entries.value) {
    if (e.awardTitle) seen.add(e.awardTitle);
  }
  return Array.from(seen);
});

const filteredEntries = computed(() => {
  if (selectedAwardFilter.value === '全部') return entries.value;
  return entries.value.filter((e) => e.awardTitle === selectedAwardFilter.value);
});

function statusLabel(status: ContestSeason['status']): string {
  if (status === 'active') return '进行中';
  if (status === 'upcoming') return '筹备中';
  return '已归档';
}

async function loadSeasons(): Promise<void> {
  loadingList.value = true;
  errorMsg.value = '';
  try {
    const res = await platformApi.getSeasons();
    seasons.value = res.seasons;
    if (!selectedId.value || !res.seasons.some((s) => s.id === selectedId.value)) {
      selectedId.value = props.seasonId && res.seasons.some((s) => s.id === props.seasonId)
        ? props.seasonId
        : (res.seasons[0]?.id ?? null);
    }
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载赛事列表失败。';
  } finally {
    loadingList.value = false;
  }
}

async function loadArchives(id: number): Promise<void> {
  loadingEntries.value = true;
  errorMsg.value = '';
  try {
    const res = await platformApi.getSeasonArchives(id);
    entries.value = res.entries;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载归档作品失败。';
  } finally {
    loadingEntries.value = false;
  }
}

function chooseSeason(id: number): void {
  selectedId.value = id;
  emit('selectSeason', id);
}

function openSeasonEditor(): void {
  if (!activeSeason.value) return;
  const s = activeSeason.value;
  editSeasonName.value = s.name;
  editSeasonSubtitle.value = s.subtitle;
  editSeasonStatus.value = s.status;
  editSeasonStartDate.value = s.startDate;
  editSeasonEndDate.value = s.endDate;
  editSeasonTheme.value = s.theme;
  editSeasonRules.value = s.rulesSummary;
  editSeasonChampion.value = s.championSummary;
  seasonFormError.value = '';
  seasonEditorOpen.value = true;
}

async function saveSeasonEditor(): Promise<void> {
  if (!activeSeason.value) return;
  if (!editSeasonName.value.trim()) {
    seasonFormError.value = '赛事名称不能为空。';
    return;
  }
  seasonSaving.value = true;
  seasonFormError.value = '';
  try {
    await platformApi.updateAdminSeason({
      id: activeSeason.value.id,
      name: editSeasonName.value.trim(),
      subtitle: editSeasonSubtitle.value.trim(),
      status: editSeasonStatus.value,
      startDate: editSeasonStartDate.value.trim(),
      endDate: editSeasonEndDate.value.trim(),
      theme: editSeasonTheme.value.trim(),
      rulesSummary: editSeasonRules.value.trim(),
      championSummary: editSeasonChampion.value.trim(),
    });
    seasonEditorOpen.value = false;
    await loadSeasons();
    emit('seasonsChanged');
  } catch (err) {
    seasonFormError.value = err instanceof Error ? err.message : '保存届次信息失败。';
  } finally {
    seasonSaving.value = false;
  }
}

function openCreateEntry(): void {
  editingEntryId.value = null;
  editEntryRank.value = '第1名';
  editEntryAward.value = selectedAwardFilter.value !== '全部' ? selectedAwardFilter.value : '';
  editEntryWorkTitle.value = '';
  editEntryAuthorName.value = '';
  editEntryAuthorUid.value = '';
  editEntryFaction.value = '群';
  editEntryScore.value = '';
  editEntrySummary.value = '';
  entryFormError.value = '';
  entryEditorOpen.value = true;
}

function openEditEntry(entry: ContestArchiveEntry): void {
  editingEntryId.value = entry.id;
  editEntryRank.value = entry.rankLabel;
  editEntryAward.value = entry.awardTitle;
  editEntryWorkTitle.value = entry.workTitle;
  editEntryAuthorName.value = entry.authorName;
  editEntryAuthorUid.value = entry.authorUid ? String(entry.authorUid) : '';
  editEntryFaction.value = entry.faction || '群';
  editEntryScore.value = entry.score || '';
  editEntrySummary.value = entry.summary || '';
  entryFormError.value = '';
  entryEditorOpen.value = true;
}

async function saveEntryEditor(): Promise<void> {
  if (!activeSeason.value) return;
  if (!editEntryWorkTitle.value.trim() || !editEntryAuthorName.value.trim()) {
    entryFormError.value = '请填写作品名与作者昵称。';
    return;
  }
  const uidText = editEntryAuthorUid.value.trim();
  const parsedUid = uidText ? Number(uidText) : null;
  if (uidText && (!Number.isInteger(parsedUid) || (parsedUid ?? 0) <= 0)) {
    entryFormError.value = '作者 UID 须为正整数或留空。';
    return;
  }
  entrySaving.value = true;
  entryFormError.value = '';
  try {
    if (editingEntryId.value !== null) {
      await platformApi.updateAdminArchiveEntry({
        id: editingEntryId.value,
        rankLabel: editEntryRank.value.trim() || '优秀奖',
        awardTitle: editEntryAward.value.trim() || '获奖作品',
        authorName: editEntryAuthorName.value.trim(),
        authorUid: parsedUid,
        workTitle: editEntryWorkTitle.value.trim(),
        faction: editEntryFaction.value,
        score: editEntryScore.value.trim(),
        summary: editEntrySummary.value.trim(),
      });
    } else {
      await platformApi.addAdminArchiveEntry({
        seasonId: activeSeason.value.id,
        rankLabel: editEntryRank.value.trim() || '优秀奖',
        awardTitle: editEntryAward.value.trim() || '获奖作品',
        authorName: editEntryAuthorName.value.trim(),
        ...(parsedUid ? { authorUid: parsedUid } : {}),
        workTitle: editEntryWorkTitle.value.trim(),
        faction: editEntryFaction.value,
        score: editEntryScore.value.trim(),
        summary: editEntrySummary.value.trim(),
      });
    }
    entryEditorOpen.value = false;
    await Promise.all([loadArchives(activeSeason.value.id), loadSeasons()]);
    emit('seasonsChanged');
  } catch (err) {
    entryFormError.value = err instanceof Error ? err.message : '保存归档作品失败。';
  } finally {
    entrySaving.value = false;
  }
}

async function handleDeleteEntry(entry: ContestArchiveEntry): Promise<void> {
  if (!activeSeason.value) return;
  if (typeof window !== 'undefined' && !window.confirm(`确定移除荣誉殿堂作品「${entry.workTitle}」吗？`)) {
    return;
  }
  try {
    await platformApi.deleteAdminArchiveEntry(entry.id);
    await Promise.all([loadArchives(activeSeason.value.id), loadSeasons()]);
    emit('seasonsChanged');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '删除归档作品失败。';
  }
}

watch(
  () => props.seasonId,
  (val) => {
    if (val && val !== selectedId.value) {
      selectedId.value = val;
    }
  }
);

watch(
  () => activeSeason.value?.id,
  (id) => {
    selectedAwardFilter.value = '全部';
    if (id) {
      void loadArchives(id);
    }
  },
  { immediate: true }
);

onMounted(() => {
  void loadSeasons();
});
</script>

<template>
  <div class="space-y-[var(--space-3)]" data-testid="contest-archive-panel">
    <!-- 顶部横幅与多届赛事卡片切换 -->
    <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Archive class="size-5 text-accent" />
          <div>
            <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">多届赛事与历届档案馆</h2>
            <p class="m-0 text-[length:var(--text-xs)] text-ink-3">
              每届主题赛季规则、赛况总结与获奖优秀 DIY 武将归档留存
            </p>
          </div>
        </div>
        <AppButton
          v-if="activeSeason?.slug === 's1-sjd-action'"
          size="sm"
          @click="emit('enterActiveSjd')"
        >
          <Trophy class="size-3.5" />
          <span>回到三角D行动赛区</span>
        </AppButton>
      </div>

      <p v-if="errorMsg" class="m-0 rounded-[var(--radius-sm)] bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] text-accent">
        {{ errorMsg }}
      </p>

      <p v-if="loadingList && !seasons.length" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
        加载赛事列表...
      </p>
      <div v-else class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="s in seasons"
          :key="s.id"
          type="button"
          class="flex cursor-pointer flex-col justify-between gap-1.5 rounded-[var(--radius-sm)] border p-3 text-left transition-colors"
          :class="
            activeSeason?.id === s.id
              ? 'border-accent bg-accent-soft'
              : 'border-line bg-canvas hover:border-ink-3'
          "
          :data-testid="`contest-season-card-${s.id}`"
          @click="chooseSeason(s.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-[length:var(--text-sm)] font-bold text-ink-1">{{ s.name }}</span>
            <AppBadge :variant="s.status === 'active' ? 'accent' : 'neutral'" :label="statusLabel(s.status)" />
          </div>
          <p v-if="s.subtitle" class="m-0 truncate text-[length:var(--text-xs)] text-ink-2">{{ s.subtitle }}</p>
          <div class="flex items-center justify-between text-[11px] text-ink-3">
            <span class="inline-flex items-center gap-1">
              <Calendar class="size-3" />
              {{ s.startDate || '待定' }}{{ s.endDate ? ` ~ ${s.endDate}` : '' }}
            </span>
            <span>归档 {{ s.archiveCount }} 件</span>
          </div>
        </button>
      </div>
    </section>

    <!-- 当前选定届次详情 + 获奖作品墙 -->
    <template v-if="activeSeason">
      <section class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Trophy class="size-4 text-accent" />
            <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">{{ activeSeason.name }}</h3>
            <AppBadge :variant="activeSeason.status === 'active' ? 'accent' : 'neutral'" :label="statusLabel(activeSeason.status)" />
          </div>
          <div class="flex items-center gap-2">
            <span class="text-[length:var(--text-xs)] text-ink-3">{{ activeSeason.subtitle }}</span>
            <AppButton
              v-if="isOwner"
              variant="ghost"
              size="sm"
              data-testid="contest-season-edit-btn"
              @click="openSeasonEditor"
            >
              <Pencil class="size-3.5" />
              <span>编辑本届信息</span>
            </AppButton>
          </div>
        </div>
        <p v-if="activeSeason.theme" class="m-0 text-[length:var(--text-sm)] text-ink-1">{{ activeSeason.theme }}</p>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="rounded-[var(--radius-sm)] bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-2">
            <div class="font-semibold text-ink-1">赛制概述</div>
            <p class="m-0 mt-1 leading-relaxed">{{ activeSeason.rulesSummary || '待补充' }}</p>
          </div>
          <div class="rounded-[var(--radius-sm)] bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-2">
            <div class="font-semibold text-ink-1">冠军与荣誉战报</div>
            <p class="m-0 mt-1 leading-relaxed">{{ activeSeason.championSummary || '暂未录入战报' }}</p>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <Award class="size-4 text-accent" />
            <span>获奖与精选归档作品（{{ filteredEntries.length }}<template v-if="selectedAwardFilter !== '全部'"> / {{ entries.length }}</template>）</span>
          </h3>
          <AppButton
            v-if="isOwner"
            size="sm"
            variant="secondary"
            data-testid="contest-archive-create-btn"
            @click="openCreateEntry"
          >
            <Plus class="size-3.5" />
            <span>新增作品</span>
          </AppButton>
        </div>

        <!-- 按赛题/奖项筛选 -->
        <div v-if="awardCategories.length >= 2" class="flex flex-wrap items-center gap-1.5 px-1">
          <button
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-xs)] transition-colors"
            :class="
              selectedAwardFilter === '全部'
                ? 'border-accent bg-accent-soft text-accent font-semibold'
                : 'border-line bg-surface text-ink-2 hover:text-ink-1'
            "
            @click="selectedAwardFilter = '全部'"
          >
            全部（{{ entries.length }}）
          </button>
          <button
            v-for="cat in awardCategories"
            :key="cat"
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-xs)] transition-colors"
            :class="
              selectedAwardFilter === cat
                ? 'border-accent bg-accent-soft text-accent font-semibold'
                : 'border-line bg-surface text-ink-2 hover:text-ink-1'
            "
            @click="selectedAwardFilter = cat"
          >
            {{ cat }}
          </button>
        </div>

        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
          <p v-if="loadingEntries" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
            加载归档作品中...
          </p>
          <p v-else-if="!filteredEntries.length" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
            本届赛事暂无归档获奖作品，版主可直接点击右上角「新增作品」或前往管理后台录入。
          </p>
          <div v-else class="grid gap-2 sm:grid-cols-2">
            <article
              v-for="entry in filteredEntries"
              :key="entry.id"
              class="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas p-3"
              :data-testid="`contest-archive-entry-${entry.id}`"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex min-w-0 flex-wrap items-center gap-1.5">
                  <AppBadge variant="accent" :label="entry.rankLabel" />
                  <span class="text-[length:var(--text-sm)] font-bold text-ink-1">{{ entry.workTitle }}</span>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <AppBadge variant="neutral" :label="entry.faction" />
                  <template v-if="isOwner">
                    <button
                      type="button"
                      title="编辑此归档作品"
                      class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:bg-subtle hover:text-ink-1"
                      :data-testid="`contest-archive-edit-${entry.id}`"
                      @click="openEditEntry(entry)"
                    >
                      <Pencil class="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="删除此归档作品"
                      class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:bg-subtle hover:text-accent"
                      :data-testid="`contest-archive-delete-${entry.id}`"
                      @click="handleDeleteEntry(entry)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </template>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 text-[length:var(--text-xs)] text-ink-2">
                <span class="inline-flex items-center gap-1">
                  <Sparkles class="size-3 text-accent" />
                  {{ entry.awardTitle }}
                </span>
                <span>· 作者：{{ entry.authorName }}</span>
                <span v-if="entry.score" class="text-accent font-semibold">· {{ entry.score }}</span>
              </div>
              <p v-if="entry.summary" class="m-0 text-[length:var(--text-xs)] leading-relaxed text-ink-2">
                {{ entry.summary }}
              </p>
            </article>
          </div>
        </div>
      </section>
    </template>

    <!-- 编辑届次信息弹窗 -->
    <div
      v-if="seasonEditorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      data-testid="contest-season-edit-dialog"
      @click.self="seasonEditorOpen = false"
    >
      <form
        class="w-full max-w-xl space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-lg"
        @submit.prevent="saveSeasonEditor"
      >
        <div class="flex items-center justify-between">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">编辑赛事届次信息</h3>
          <button type="button" class="cursor-pointer text-ink-3 hover:text-ink-1" @click="seasonEditorOpen = false">
            <X class="size-4" />
          </button>
        </div>

        <p v-if="seasonFormError" class="m-0 rounded-[var(--radius-sm)] bg-accent-soft px-2.5 py-1.5 text-[length:var(--text-xs)] text-accent">
          {{ seasonFormError }}
        </p>

        <div class="grid gap-2 sm:grid-cols-2">
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">赛事名称 *</span>
            <input v-model="editSeasonName" type="text" maxlength="50" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">副标题</span>
            <input v-model="editSeasonSubtitle" type="text" maxlength="80" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">届次状态</span>
            <select v-model="editSeasonStatus" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1">
              <option value="upcoming">筹备中</option>
              <option value="active">进行中</option>
              <option value="archived">已归档</option>
            </select>
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">开始日期</span>
              <input v-model="editSeasonStartDate" type="text" maxlength="30" placeholder="2025-02-07" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
            </label>
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">结束日期</span>
              <input v-model="editSeasonEndDate" type="text" maxlength="30" placeholder="2025-04-21" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
            </label>
          </div>
        </div>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">主题简介</span>
          <input v-model="editSeasonTheme" type="text" maxlength="240" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
        </label>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">赛制概述</span>
          <textarea v-model="editSeasonRules" rows="2" maxlength="500" class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2 text-[length:var(--text-xs)] text-ink-1" />
        </label>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">冠军与荣誉战报</span>
          <textarea v-model="editSeasonChampion" rows="2" maxlength="240" class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2 text-[length:var(--text-xs)] text-ink-1" />
        </label>

        <div class="flex justify-end gap-2">
          <AppButton variant="ghost" size="sm" type="button" @click="seasonEditorOpen = false">取消</AppButton>
          <AppButton type="submit" size="sm" :loading="seasonSaving" data-testid="contest-season-save-btn">
            <Check class="size-3.5" />
            <span>保存届次信息</span>
          </AppButton>
        </div>
      </form>
    </div>

    <!-- 新增/编辑荣誉殿堂作品弹窗 -->
    <div
      v-if="entryEditorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      data-testid="contest-archive-edit-dialog"
      @click.self="entryEditorOpen = false"
    >
      <form
        class="w-full max-w-xl space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-lg"
        @submit.prevent="saveEntryEditor"
      >
        <div class="flex items-center justify-between">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            {{ editingEntryId !== null ? '编辑荣誉殿堂作品' : '新增荣誉殿堂作品' }}
          </h3>
          <button type="button" class="cursor-pointer text-ink-3 hover:text-ink-1" @click="entryEditorOpen = false">
            <X class="size-4" />
          </button>
        </div>

        <p v-if="entryFormError" class="m-0 rounded-[var(--radius-sm)] bg-accent-soft px-2.5 py-1.5 text-[length:var(--text-xs)] text-accent">
          {{ entryFormError }}
        </p>

        <div class="grid gap-2 sm:grid-cols-2">
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">名次标签</span>
            <input v-model="editEntryRank" type="text" maxlength="20" placeholder="第1名 / 并列第3名" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">赛题 / 奖项分类</span>
            <input v-model="editEntryAward" type="text" maxlength="40" placeholder="如：齐文宣帝 · 高洋" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">获奖作品名 *</span>
            <input v-model="editEntryWorkTitle" type="text" maxlength="60" placeholder="武将名或作品称号" data-testid="contest-archive-work-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">作者昵称 *</span>
            <input v-model="editEntryAuthorName" type="text" maxlength="30" placeholder="作者圈名/昵称" data-testid="contest-archive-author-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">势力</span>
              <select v-model="editEntryFaction" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1">
                <option v-for="f in factions" :key="f" :value="f">{{ f }}</option>
              </select>
            </label>
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">总分 / 评分</span>
              <input v-model="editEntryScore" type="text" maxlength="20" placeholder="如：24.5分" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
            </label>
          </div>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">作者 UID（选填）</span>
            <input v-model="editEntryAuthorUid" type="text" placeholder="留空则不绑定站内账号" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
        </div>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">作品摘要 / 评委短评</span>
          <textarea v-model="editEntrySummary" rows="3" maxlength="500" placeholder="体力、技能概要、分项打分或评委短评..." class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2 text-[length:var(--text-xs)] text-ink-1" />
        </label>

        <div class="flex justify-end gap-2">
          <AppButton variant="ghost" size="sm" type="button" @click="entryEditorOpen = false">取消</AppButton>
          <AppButton type="submit" size="sm" :loading="entrySaving" data-testid="contest-archive-save-btn">
            <Check class="size-3.5" />
            <span>{{ editingEntryId !== null ? '保存修改' : '添加归档' }}</span>
          </AppButton>
        </div>
      </form>
    </div>
  </div>
</template>
