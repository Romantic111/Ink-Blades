<script setup lang="ts">
/**
 * 多届赛事框架与历届获奖作品档案馆（版主可在页面内直接编辑届次信息与荣誉殿堂作品）
 */
import { computed, onMounted, ref, watch } from 'vue';
import { Archive, Award, Calendar, Check, Crown, Layers, PenTool, Pencil, Plus, Trash2, Trophy, Users, X } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import { hydratePref, readSyncPref, savePref } from '@/utils/viewPrefs';
import { openStudioWithPrefill } from '@/utils/studioPrefill';
import type {
  ContestArchiveEntry,
  ContestArchiveSkill,
  ContestSeason,
  DesignerLeaderboardItem,
  DesignerLeaderboardResponse,
} from '@/api/schemas';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import DesignerHoverCard from '@/components/ui/DesignerHoverCard.vue';
import StackedMetaPills, { type StackedMetaItem } from '@/components/ui/StackedMetaPills.vue';
import TextSelectionBar from '@/components/ui/TextSelectionBar.vue';
import ViewModeMorphToggle, { type CollectionViewMode } from '@/components/ui/ViewModeMorphToggle.vue';
import { useLayoutMorph } from '@/composables/useLayoutMorph';
import { useAuthStore } from '@/stores/auth';
import { useProfileModalStore } from '@/stores/profileModal';

const props = defineProps<{
  seasonId?: number | null;
}>();

const emit = defineEmits<{
  selectSeason: [id: number];
  enterActiveSjd: [];
  seasonsChanged: [];
}>();

const auth = useAuthStore();
const profileModal = useProfileModalStore();
const isOwner = computed(() => auth.user?.role === 'admin');

const seasons = ref<ContestSeason[]>([]);
const selectedId = ref<number | null>(props.seasonId ?? null);
const entries = ref<ContestArchiveEntry[]>([]);
const loadingList = ref(false);
const loadingEntries = ref(false);
const errorMsg = ref('');
const ARCHIVE_VIEW_MODE_KEY = 'ink-blades-archive-view-mode';
const ARCHIVE_SUBVIEW_KEY = 'ink-blades-archive-subview';
const VIEW_MODE_OPTIONS = ['cards', 'list'] as const;
const SUBVIEW_OPTIONS = ['archive', 'leaderboard'] as const;

const selectedRound = ref('全部');
const archiveGridRef = ref<HTMLElement | null>(null);
const archiveViewMode = ref<CollectionViewMode>(
  readSyncPref(ARCHIVE_VIEW_MODE_KEY, VIEW_MODE_OPTIONS, 'cards'),
);
const expandedArchiveIds = ref<Set<number>>(new Set());
const { morph: morphArchiveLayout } = useLayoutMorph(archiveGridRef);

function handleArchiveViewChange(next: CollectionViewMode): void {
  savePref(ARCHIVE_VIEW_MODE_KEY, next);
  void morphArchiveLayout(() => {
    archiveViewMode.value = next;
  });
}

function toggleArchiveRowExpand(id: number): void {
  const next = new Set(expandedArchiveIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expandedArchiveIds.value = next;
}

const ZH_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const ZH_DIGIT_MAP: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

function toChineseRound(num: number): string {
  const n = Math.max(1, Math.trunc(num));
  if (n < 10) return `第${ZH_DIGITS[n]}轮`;
  if (n < 20) return `第十${n % 10 ? ZH_DIGITS[n % 10] : ''}轮`;
  if (n < 100) return `第${ZH_DIGITS[Math.floor(n / 10)]}十${n % 10 ? ZH_DIGITS[n % 10] : ''}轮`;
  return `第${n}轮`;
}

function parseChineseInt(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '十') return 10;
  const tenIdx = raw.indexOf('十');
  if (tenIdx >= 0) {
    const left = raw.slice(0, tenIdx);
    const right = raw.slice(tenIdx + 1);
    const tens = left ? (ZH_DIGIT_MAP[left] ?? NaN) : 1;
    const ones = right ? (ZH_DIGIT_MAP[right] ?? NaN) : 0;
    const val = tens * 10 + ones;
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  const single = ZH_DIGIT_MAP[raw];
  return single ? single : null;
}

/** 将「第X局 · 第Y轮 / 第Y轮」统一归并为「第一轮、第二轮…」，保留非数字轮次（如多赛道/高洋） */
function normalizeRoundLabel(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  const match = cleaned.match(/^(?:第\s*[0-9一二三四五六七八九十]+\s*局\s*[·・.\-—\s]*)?第\s*([0-9一二三四五六七八九十]+)\s*轮$/);
  if (match) {
    const num = parseChineseInt(match[1]);
    if (num) return toChineseRound(num);
  }
  return cleaned;
}

function roundOrderKey(label: string): number {
  const match = label.match(/^第([0-9一二三四五六七八九十]+)轮$/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  return parseChineseInt(match[1]) ?? Number.MAX_SAFE_INTEGER;
}

function buildEntryMetaPills(entry: ContestArchiveEntry): StackedMetaItem[] {
  const pills: StackedMetaItem[] = [];
  const roundLabel = normalizeRoundLabel(entry.awardTitle);
  if (roundLabel) {
    pills.push({ id: `round-${entry.id}`, label: roundLabel, tone: 'brass' });
  }
  if (entry.title) {
    pills.push({ id: `title-${entry.id}`, label: `称号：${entry.title}` });
  }
  pills.push({ id: `hp-${entry.id}`, label: `血量 ${formatArchiveHp(entry.hp)}` });
  if (entry.score) {
    pills.push({ id: `score-${entry.id}`, label: `总分 ${entry.score}`, tone: 'accent' });
  }
  return pills;
}
const viewMode = ref<'archive' | 'leaderboard'>(
  readSyncPref(ARCHIVE_SUBVIEW_KEY, SUBVIEW_OPTIONS, 'archive'),
);
const leaderboardData = ref<DesignerLeaderboardResponse | null>(null);
const loadingLeaderboard = ref(false);
const pendingRoundAfterSwitch = ref<string | null>(null);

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
const editEntryRound = ref('');
const editEntryWorkTitle = ref('');
const editEntryTitle = ref('');
const editEntryHp = ref('');
const editEntryAuthorName = ref('');
const editEntryAuthorUid = ref('');
const editEntryScore = ref('');
const editEntrySkills = ref<ContestArchiveSkill[]>([{ name: '', desc: '' }]);

const activeSeason = computed(() => seasons.value.find((s) => s.id === selectedId.value) ?? seasons.value[0] ?? null);

// 统计当前届次内出现的所有比赛轮次及其作品数量（统一归并「第X局 · 第Y轮」为「第一轮、第二轮…」并按轮次排序）
const roundOptions = computed(() => {
  const counts = new Map<string, number>();
  for (const e of entries.value) {
    const label = normalizeRoundLabel(e.awardTitle);
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, count], idx) => ({ label, count, idx }))
    .sort((a, b) => {
      const ka = roundOrderKey(a.label);
      const kb = roundOrderKey(b.label);
      if (ka !== kb) return ka - kb;
      return a.idx - b.idx;
    })
    .map(({ label, count }) => ({ label, count }));
});

const filteredEntries = computed(() => {
  if (selectedRound.value === '全部') return entries.value;
  return entries.value.filter((e) => normalizeRoundLabel(e.awardTitle) === selectedRound.value);
});

function statusLabel(status: ContestSeason['status']): string {
  if (status === 'active') return '进行中';
  if (status === 'upcoming') return '筹备中';
  return '已归档';
}

function formatArchiveHp(rawHp: string): string {
  const cleaned = rawHp.trim();
  if (!cleaned) return '—';
  const match = cleaned.match(/^([^/\\]+)\s*[/\\]\s*([^/\\]+)$/);
  if (match && match[1].trim() === match[2].trim()) {
    return match[1].trim();
  }
  return cleaned;
}

function openArchiveInStudio(entry: ContestArchiveEntry): void {
  const skills = entry.skills
    .map((s) => ({ name: s.name.trim(), body: s.desc.trim() }))
    .filter((s) => s.name || s.body);
  openStudioWithPrefill({
    sourceLabel: `荣誉殿堂 · ${entry.workTitle}`,
    generalName: entry.workTitle,
    title: entry.title || normalizeRoundLabel(entry.awardTitle),
    faction: entry.faction || '群',
    hp: formatArchiveHp(entry.hp) === '—' ? '4' : formatArchiveHp(entry.hp),
    designer: entry.authorName && entry.authorName !== '待补充' ? entry.authorName : '',
    skills: skills.length ? skills : undefined,
    rawText: skills.length ? undefined : entry.summary,
  });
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
    const targetRound = pendingRoundAfterSwitch.value;
    pendingRoundAfterSwitch.value = null;
    if (targetRound && res.entries.some((e) => normalizeRoundLabel(e.awardTitle) === targetRound)) {
      selectedRound.value = targetRound;
    } else if (selectedRound.value !== '全部' && !res.entries.some((e) => normalizeRoundLabel(e.awardTitle) === selectedRound.value)) {
      selectedRound.value = '全部';
    }
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载归档作品失败。';
  } finally {
    loadingEntries.value = false;
  }
}

async function loadLeaderboard(): Promise<void> {
  loadingLeaderboard.value = true;
  errorMsg.value = '';
  try {
    leaderboardData.value = await platformApi.getSeasonLeaderboard();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载设计师荣誉榜失败。';
  } finally {
    loadingLeaderboard.value = false;
  }
}

function switchView(mode: 'archive' | 'leaderboard'): void {
  viewMode.value = mode;
  savePref(ARCHIVE_SUBVIEW_KEY, mode);
  if (mode === 'leaderboard') {
    void loadLeaderboard();
  }
}

function jumpToWork(work: DesignerLeaderboardItem['works'][number]): void {
  viewMode.value = 'archive';
  const targetRound = normalizeRoundLabel(work.round);
  if (selectedId.value === work.seasonId) {
    selectedRound.value = targetRound && entries.value.some((e) => normalizeRoundLabel(e.awardTitle) === targetRound)
      ? targetRound
      : '全部';
    return;
  }
  pendingRoundAfterSwitch.value = targetRound || null;
  selectedId.value = work.seasonId;
  emit('selectSeason', work.seasonId);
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
    await Promise.all([loadSeasons(), ...(leaderboardData.value ? [loadLeaderboard()] : [])]);
    emit('seasonsChanged');
  } catch (err) {
    seasonFormError.value = err instanceof Error ? err.message : '保存届次信息失败。';
  } finally {
    seasonSaving.value = false;
  }
}

function addSkillBox(): void {
  if (editEntrySkills.value.length >= 12) return;
  editEntrySkills.value.push({ name: '', desc: '' });
}

function removeSkillBox(index: number): void {
  if (editEntrySkills.value.length <= 1) {
    editEntrySkills.value = [{ name: '', desc: '' }];
    return;
  }
  editEntrySkills.value.splice(index, 1);
}

function openCreateEntry(): void {
  editingEntryId.value = null;
  editEntryRound.value = selectedRound.value !== '全部' ? selectedRound.value : '';
  editEntryWorkTitle.value = '';
  editEntryTitle.value = '';
  editEntryHp.value = '';
  editEntryAuthorName.value = '';
  editEntryAuthorUid.value = '';
  editEntryScore.value = '';
  editEntrySkills.value = [{ name: '', desc: '' }];
  entryFormError.value = '';
  entryEditorOpen.value = true;
}

function openEditEntry(entry: ContestArchiveEntry): void {
  editingEntryId.value = entry.id;
  editEntryRound.value = entry.awardTitle || '';
  editEntryWorkTitle.value = entry.workTitle;
  editEntryTitle.value = entry.title || '';
  editEntryHp.value = entry.hp || '';
  editEntryAuthorName.value = entry.authorName;
  editEntryAuthorUid.value = entry.authorUid ? String(entry.authorUid) : '';
  editEntryScore.value = entry.score || '';
  editEntrySkills.value = entry.skills.length
    ? entry.skills.map((s) => ({ name: s.name, desc: s.desc }))
    : [{ name: '', desc: entry.summary || '' }];
  entryFormError.value = '';
  entryEditorOpen.value = true;
}

async function saveEntryEditor(): Promise<void> {
  if (!activeSeason.value) return;
  if (!editEntryWorkTitle.value.trim() || !editEntryAuthorName.value.trim()) {
    entryFormError.value = '请填写武将名与 Des。';
    return;
  }
  const uidText = editEntryAuthorUid.value.trim();
  const parsedUid = uidText ? Number(uidText) : null;
  if (uidText && (!Number.isInteger(parsedUid) || (parsedUid ?? 0) <= 0)) {
    entryFormError.value = '作者 UID 须为正整数或留空。';
    return;
  }
  const cleanedSkills = editEntrySkills.value
    .map((s) => ({ name: s.name.trim(), desc: s.desc.trim() }))
    .filter((s) => s.name || s.desc);

  entrySaving.value = true;
  entryFormError.value = '';
  try {
    if (editingEntryId.value !== null) {
      await platformApi.updateAdminArchiveEntry({
        id: editingEntryId.value,
        awardTitle: editEntryRound.value.trim(),
        workTitle: editEntryWorkTitle.value.trim(),
        title: editEntryTitle.value.trim(),
        hp: editEntryHp.value.trim(),
        authorName: editEntryAuthorName.value.trim(),
        authorUid: parsedUid,
        score: editEntryScore.value.trim(),
        skills: cleanedSkills,
      });
    } else {
      await platformApi.addAdminArchiveEntry({
        seasonId: activeSeason.value.id,
        rankLabel: '',
        awardTitle: editEntryRound.value.trim(),
        workTitle: editEntryWorkTitle.value.trim(),
        title: editEntryTitle.value.trim(),
        hp: editEntryHp.value.trim(),
        authorName: editEntryAuthorName.value.trim(),
        ...(parsedUid ? { authorUid: parsedUid } : {}),
        score: editEntryScore.value.trim(),
        skills: cleanedSkills,
      });
    }
    entryEditorOpen.value = false;
    await Promise.all([
      loadArchives(activeSeason.value.id),
      loadSeasons(),
      ...(leaderboardData.value ? [loadLeaderboard()] : []),
    ]);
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
    await Promise.all([
      loadArchives(activeSeason.value.id),
      loadSeasons(),
      ...(leaderboardData.value ? [loadLeaderboard()] : []),
    ]);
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
    selectedRound.value = '全部';
    if (id) {
      void loadArchives(id);
    }
  },
  { immediate: true }
);

onMounted(() => {
  void hydratePref(ARCHIVE_VIEW_MODE_KEY, VIEW_MODE_OPTIONS, (saved) => {
    archiveViewMode.value = saved;
  });
  void hydratePref(ARCHIVE_SUBVIEW_KEY, SUBVIEW_OPTIONS, (saved) => {
    viewMode.value = saved;
    if (saved === 'leaderboard') void loadLeaderboard();
  });
  void loadSeasons();
  if (viewMode.value === 'leaderboard') {
    void loadLeaderboard();
  }
});
</script>

<template>
  <div class="space-y-[var(--space-3)]" data-testid="contest-archive-panel">
    <!-- 顶部横幅、视图切换与多届赛事卡片切换 -->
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
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-[var(--radius-sm)] border border-line bg-canvas p-0.5">
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
              :class="viewMode === 'archive' ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink-1'"
              data-testid="archive-tab-works"
              @click="switchView('archive')"
            >
              <Archive class="size-3.5" />
              <span>历届作品档案</span>
            </button>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-xs)] font-medium transition-colors"
              :class="viewMode === 'leaderboard' ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink-1'"
              data-testid="archive-tab-leaderboard"
              @click="switchView('leaderboard')"
            >
              <Crown class="size-3.5" />
              <span>设计师荣誉榜</span>
            </button>
          </div>
          <AppButton
            v-if="viewMode === 'archive' && activeSeason?.slug === 's1-sjd-action'"
            size="sm"
            @click="emit('enterActiveSjd')"
          >
            <Trophy class="size-3.5" />
            <span>回到三角D行动赛区</span>
          </AppButton>
        </div>
      </div>

      <p v-if="errorMsg" class="m-0 rounded-[var(--radius-sm)] bg-accent-soft px-3 py-2 text-[length:var(--text-xs)] text-accent">
        {{ errorMsg }}
      </p>

      <template v-if="viewMode === 'archive'">
        <ShimmerSkeleton
          v-if="loadingList && !seasons.length"
          variant="cards"
          :count="3"
          label="正在加载历届赛事列表"
        />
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
      </template>
    </section>

    <!-- 跨届设计师荣誉榜 -->
    <section
      v-if="viewMode === 'leaderboard'"
      class="space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]"
      data-testid="contest-designer-leaderboard"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Crown class="size-4 text-accent" />
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">跨届设计师荣誉榜</h3>
        </div>
        <div v-if="leaderboardData" class="flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
          <span class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5">
            <Users class="size-3 text-accent" />
            上榜设计师 {{ leaderboardData.totalDesigners }} 位
          </span>
          <span class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5">
            <Award class="size-3 text-accent" />
            已计入作品 {{ leaderboardData.countedEntries }} / {{ leaderboardData.totalEntries }} 件
          </span>
          <span class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 py-0.5">
            <Layers class="size-3 text-accent" />
            关联届次 {{ leaderboardData.totalSeasons }} 届
          </span>
        </div>
      </div>

      <p class="m-0 rounded-[var(--radius-sm)] bg-canvas px-3 py-2 text-[length:var(--text-xs)] text-ink-2">
        按设计师在所有届次（如「第一届 · 旌旗」「第二届 · 三角D行动」及后续赛事）进入荣誉殿堂的累计次数由高到低排序；后续新届次归档作品将自动累加次数。
        <span v-if="leaderboardData && leaderboardData.unattributedCount > 0" class="text-ink-3">
          （另有 {{ leaderboardData.unattributedCount }} 件待补充署名的作品暂未计入个人排行）
        </span>
      </p>

      <ShimmerSkeleton
        v-if="loadingLeaderboard && !leaderboardData"
        variant="leaderboard"
        :count="6"
        label="正在汇总跨届设计师荣誉榜"
      />
      <p
        v-else-if="!leaderboardData || !leaderboardData.leaderboard.length"
        class="m-0 py-6 text-center text-[length:var(--text-xs)] text-ink-3"
      >
        暂无设计师荣誉榜记录。
      </p>
      <div v-else class="space-y-2">
        <article
          v-for="item in leaderboardData.leaderboard"
          :key="`${item.rank}-${item.authorName}`"
          class="space-y-2 rounded-[var(--radius-sm)] border p-3 transition-colors"
          :class="item.rank <= 3 ? 'border-accent/50 bg-accent-soft/40' : 'border-line bg-canvas'"
          :data-testid="`leaderboard-item-${item.rank}-${item.authorName}`"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex min-w-12 items-center justify-center gap-1 rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] font-bold"
                :class="
                  item.rank === 1
                    ? 'border-accent bg-accent text-accent-ink'
                    : item.rank <= 3
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-2'
                "
              >
                <Trophy v-if="item.rank <= 3" class="size-3" />
                <span>#{{ item.rank }}</span>
              </span>
              <DesignerHoverCard
                v-if="item.authorUid"
                :uid="item.authorUid"
                :nickname="item.authorName"
              >
                <button
                  type="button"
                  class="cursor-pointer text-[length:var(--text-sm)] font-bold text-ink-1 hover:text-accent hover:underline"
                  @click.stop="profileModal.open(item.authorUid)"
                >
                  {{ item.authorName }}
                </button>
              </DesignerHoverCard>
              <span v-else class="text-[length:var(--text-sm)] font-bold text-ink-1">{{ item.authorName }}</span>
              <button
                v-if="item.authorUid"
                type="button"
                class="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink-3 hover:border-accent hover:text-accent"
                @click.stop="profileModal.open(item.authorUid)"
              >
                UID {{ item.authorUid }}
              </button>
              <AppBadge
                v-if="item.seasonCount > 1"
                variant="accent"
                :label="`横跨 ${item.seasonCount} 届`"
              />
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div class="flex flex-wrap items-center gap-1">
                <span
                  v-for="sec in item.seasons"
                  :key="sec.seasonId"
                  class="rounded-[var(--radius-sm)] border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-2"
                >
                  {{ sec.seasonName }} ×{{ sec.count }}
                </span>
              </div>
              <span class="rounded-[var(--radius-sm)] border border-accent/40 bg-accent-soft px-2.5 py-0.5 text-[length:var(--text-xs)] font-bold text-accent">
                {{ item.totalCount }} 次入殿
              </span>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="work in item.works"
              :key="work.id"
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-2 transition-colors hover:border-accent hover:text-accent"
              :title="`${work.seasonName}${work.round ? ` · ${normalizeRoundLabel(work.round)}` : ''}（点击查看对应武将）`"
              @click="jumpToWork(work)"
            >
              <span class="font-medium text-ink-1">{{ work.workTitle }}</span>
              <span v-if="work.round" class="text-ink-3">· {{ normalizeRoundLabel(work.round) }}</span>
              <span v-if="work.score" class="text-accent">({{ work.score }})</span>
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- 当前选定届次详情 + 荣誉殿堂作品 -->
    <template v-else-if="activeSeason">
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
            <p class="m-0 mt-1 whitespace-pre-line leading-relaxed">{{ activeSeason.rulesSummary || '待补充' }}</p>
          </div>
          <div class="rounded-[var(--radius-sm)] bg-canvas p-2.5 text-[length:var(--text-xs)] text-ink-2">
            <div class="font-semibold text-ink-1">冠军与荣誉战报</div>
            <p class="m-0 mt-1 whitespace-pre-line leading-relaxed">{{ activeSeason.championSummary || '暂未录入战报' }}</p>
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3 px-1">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <Award class="size-4 text-accent" />
            <span>
              荣誉殿堂作品（{{ filteredEntries.length }}<template v-if="selectedRound !== '全部'"> / {{ entries.length }}</template>）
            </span>
          </h3>
          <div class="flex items-center gap-2">
            <ViewModeMorphToggle
              :model-value="archiveViewMode"
              cards-label="卡片"
              list-label="列表"
              aria-label="切换荣誉殿堂作品布局"
              @update:model-value="handleArchiveViewChange"
            />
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
        </div>

        <!-- 按比赛轮次筛选 -->
        <div
          v-if="roundOptions.length >= 2"
          class="flex flex-wrap items-center gap-2 px-1"
          data-testid="contest-archive-round-filter"
        >
          <button
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-xs)] transition-colors"
            :class="
              selectedRound === '全部'
                ? 'border-accent bg-accent-soft text-accent font-semibold'
                : 'border-line bg-surface text-ink-2 hover:text-ink-1'
            "
            @click="selectedRound = '全部'"
          >
            全部（{{ entries.length }}）
          </button>
          <button
            v-for="opt in roundOptions"
            :key="opt.label"
            type="button"
            class="cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-xs)] transition-colors"
            :class="
              selectedRound === opt.label
                ? 'border-accent bg-accent-soft text-accent font-semibold'
                : 'border-line bg-surface text-ink-2 hover:text-ink-1'
            "
            :data-testid="`contest-archive-round-${opt.label}`"
            @click="selectedRound = opt.label"
          >
            {{ opt.label }}（{{ opt.count }}）
          </button>
        </div>

        <div class="rounded-[var(--radius-md)] border border-line bg-surface p-3.5 sm:p-4">
          <ShimmerSkeleton
            v-if="loadingEntries"
            variant="cards"
            :count="4"
            label="正在加载归档作品"
          />
          <p v-else-if="!filteredEntries.length" class="m-0 py-4 text-center text-[length:var(--text-xs)] text-ink-3">
            当前筛选条件下暂无归档作品，版主可直接点击右上角「新增作品」或前往管理后台录入。
          </p>
          <div
            v-else
            ref="archiveGridRef"
            class="grid"
            :class="archiveViewMode === 'list' ? 'grid-cols-1 gap-3' : 'gap-4 lg:grid-cols-2'"
          >
            <article
              v-for="entry in filteredEntries"
              :key="entry.id"
              :data-morph-id="`archive-${entry.id}`"
              class="space-y-3 rounded-[var(--radius-sm)] border border-line bg-canvas"
              :class="archiveViewMode === 'list' ? 'px-4 py-3.5' : 'p-4'"
              :data-testid="`contest-archive-entry-${entry.id}`"
            >
              <div
                class="flex items-start justify-between gap-3"
                :class="archiveViewMode === 'cards' || expandedArchiveIds.has(entry.id) ? 'border-b border-line pb-3' : ''"
              >
                <div class="min-w-0 flex-1 space-y-2.5">
                  <div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5 text-[length:var(--text-xs)] text-ink-2">
                    <span class="text-[length:var(--text-base)] font-bold font-[family-name:var(--heading-font)] text-ink-1">
                      {{ entry.workTitle }}
                    </span>
                    <span>
                      <strong class="text-ink-3 font-medium">Des：</strong>
                      <DesignerHoverCard
                        v-if="entry.authorUid"
                        :uid="entry.authorUid"
                        :nickname="entry.authorName"
                      >
                        <button
                          type="button"
                          class="cursor-pointer font-medium text-ink-1 hover:text-accent hover:underline"
                          @click.stop="profileModal.open(entry.authorUid)"
                        >
                          {{ entry.authorName }}
                        </button>
                      </DesignerHoverCard>
                      <template v-else>{{ entry.authorName }}</template>
                    </span>
                    <button
                      v-if="archiveViewMode === 'list'"
                      type="button"
                      class="ml-auto cursor-pointer rounded-[var(--radius-sm)] px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-accent hover:bg-accent-soft transition-colors"
                      @click="toggleArchiveRowExpand(entry.id)"
                    >
                      {{ expandedArchiveIds.has(entry.id) ? '收起技能' : `展开技能 (${entry.skills.length || 1})` }}
                    </button>
                  </div>
                  <StackedMetaPills
                    :items="buildEntryMetaPills(entry)"
                    :gap="10"
                    :aria-label="`${entry.workTitle} 作品属性标签`"
                  />
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="将此作品一键带入设计工坊制卡"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2 py-1 text-[11px] font-medium text-accent transition-colors hover:border-accent hover:bg-accent-soft"
                    :data-testid="`contest-archive-studio-${entry.id}`"
                    @click="openArchiveInStudio(entry)"
                  >
                    <PenTool class="size-3" aria-hidden="true" />
                    <span>工坊制卡</span>
                  </button>
                  <template v-if="isOwner">
                    <button
                      type="button"
                      title="编辑此作品"
                      class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:bg-subtle hover:text-ink-1"
                      :data-testid="`contest-archive-edit-${entry.id}`"
                      @click="openEditEntry(entry)"
                    >
                      <Pencil class="size-3.5" />
                    </button>
                    <button
                      type="button"
                      title="删除此作品"
                      class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:bg-subtle hover:text-accent"
                      :data-testid="`contest-archive-delete-${entry.id}`"
                      @click="handleDeleteEntry(entry)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </template>
                </div>
              </div>

              <!-- 独立技能框列表（支持划词高亮与摘录） -->
              <TextSelectionBar v-if="archiveViewMode === 'cards' || expandedArchiveIds.has(entry.id)">
                <div v-if="entry.skills.length" class="space-y-2">
                  <div
                    v-for="(skill, idx) in entry.skills"
                    :key="idx"
                    class="space-y-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2.5 py-2"
                    :data-testid="`contest-archive-skill-${entry.id}-${idx}`"
                  >
                    <div v-if="skill.name" class="text-[length:var(--text-xs)] font-bold text-accent">
                      【{{ skill.name }}】
                    </div>
                    <p v-if="skill.desc" class="m-0 whitespace-pre-line text-[length:var(--text-xs)] leading-relaxed text-ink-2">
                      {{ skill.desc }}
                    </p>
                  </div>
                </div>
                <div
                  v-else-if="entry.summary"
                  class="rounded-[var(--radius-sm)] border border-line bg-surface px-2.5 py-2"
                >
                  <p class="m-0 whitespace-pre-line text-[length:var(--text-xs)] leading-relaxed text-ink-2">
                    {{ entry.summary }}
                  </p>
                </div>
              </TextSelectionBar>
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
        class="max-h-[85vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-lg"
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
          <label class="block space-y-1 sm:col-span-2">
            <span class="block text-[length:var(--text-xs)] text-ink-2">比赛轮次</span>
            <input v-model="editEntryRound" type="text" maxlength="40" placeholder="如：多赛道 / 东方不败（选填，用于轮次筛选）" data-testid="contest-archive-round-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">武将名 *</span>
            <input v-model="editEntryWorkTitle" type="text" maxlength="60" placeholder="如：高洋" data-testid="contest-archive-work-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">称号</span>
            <input v-model="editEntryTitle" type="text" maxlength="40" placeholder="如：金戈射虎（没有可留空）" data-testid="contest-archive-title-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">血量</span>
            <input v-model="editEntryHp" type="text" maxlength="16" placeholder="如：4 或 4/9" data-testid="contest-archive-hp-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">Des *</span>
            <input v-model="editEntryAuthorName" type="text" maxlength="30" placeholder="设计者圈名/昵称" data-testid="contest-archive-author-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">总分</span>
            <input v-model="editEntryScore" type="text" maxlength="20" placeholder="如：24.5" data-testid="contest-archive-score-input" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">作者 UID（选填）</span>
            <span class="block text-xs text-ink-3">绑定后在该用户主页展示，作者改昵称也会保留关联。</span>
            <input v-model="editEntryAuthorUid" type="text" placeholder="留空则不绑定站内账号" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1" />
          </label>
        </div>

        <!-- 独立技能框列表编辑 -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[length:var(--text-xs)] font-semibold text-ink-2">技能列表（独立技能框）</span>
            <AppButton
              type="button"
              variant="ghost"
              size="sm"
              :disabled="editEntrySkills.length >= 12"
              data-testid="contest-archive-add-skill-btn"
              @click="addSkillBox"
            >
              <Plus class="size-3.5" />
              <span>添加技能</span>
            </AppButton>
          </div>

          <div
            v-for="(skill, idx) in editEntrySkills"
            :key="idx"
            class="space-y-2 rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5"
            :data-testid="`contest-archive-skill-editor-${idx}`"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-semibold text-ink-3">技能 {{ idx + 1 }}</span>
              <button
                type="button"
                title="移除此技能"
                class="cursor-pointer rounded-[var(--radius-sm)] p-1 text-ink-3 hover:bg-subtle hover:text-accent"
                @click="removeSkillBox(idx)"
              >
                <Trash2 class="size-3.5" />
              </button>
            </div>
            <input
              v-model="skill.name"
              type="text"
              maxlength="40"
              placeholder="技能名（如：景深）"
              class="h-8 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-2.5 text-[length:var(--text-xs)] text-ink-1"
            />
            <textarea
              v-model="skill.desc"
              rows="3"
              maxlength="1500"
              placeholder="技能描述文本..."
              class="w-full rounded-[var(--radius-sm)] border border-line bg-surface p-2 text-[length:var(--text-xs)] leading-relaxed text-ink-1"
            />
          </div>
        </div>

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
