<script setup lang="ts">
import EventQueue from './EventQueue.vue';
import CommunityHub from '@/components/CommunityHub.vue';
/**
 * 站内管理后台主面板：举报处理、帖子置顶加精删帖、用户禁言封禁授勋、全站公告与多届赛事档案维护
 */
import { computed, onMounted, ref, watch } from 'vue';
import {
  Award,
  Ban,
  Check,
  Copy,
  Flame,
  KeyRound,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type {
  AdminOverview,
  AdminPostItem,
  FeaturedSection,
  AdminReportItem,
  AdminUserItem,
  ContestArchiveEntry,
  ContestArchiveSkill,
  ContestSeason,
  IssueResetCodeResponse,
  SiteAnnouncement,
} from '@/api/schemas';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import NumberTicker from '@/components/ui/NumberTicker.vue';
import SlidingSegmentedTabs, { type SegmentedTabItem } from '@/components/ui/SlidingSegmentedTabs.vue';
import AdminBotSettings from './AdminBotSettings.vue';
import { useAuthStore } from '@/stores/auth';
import type { AdminSection } from './AdminSidebar.vue';

const props = defineProps<{
  section: AdminSection;
}>();

const emit = defineEmits<{
  'update:section': [value: AdminSection];
  announcementsChanged: [];
  seasonsChanged: [];
}>();

const auth = useAuthStore();
const isOwner = computed(() => auth.user?.role === 'admin');
const botSettingsPanel = ref<InstanceType<typeof AdminBotSettings> | null>(null);

const SECTION_TITLES: Record<AdminSection, string> = {
  reports: '举报工单',
  posts: '帖子管控',
  users: '用户与管理员',
  announcements: '全站公告',
  seasons: '多届赛事管理',
  bot: 'AI 机器人',
};
const sectionTitle = computed(() => SECTION_TITLES[props.section] ?? '站内管理后台');

const overview = ref<AdminOverview | null>(null);
const reports = ref<AdminReportItem[]>([]);
const reportStatus = ref<'pending' | 'reviewed' | 'dismissed' | 'all'>('pending');
const posts = ref<AdminPostItem[]>([]);
const featuredSections = ref<FeaturedSection[]>([]);
const sectionName = ref('');
const editingSection = ref<number | null>(null);
const savingSection = ref(false);
const pinnedPostsCount = ref(0);
const maxPinnedPosts = ref(3);
const postQuery = ref('');
const users = ref<AdminUserItem[]>([]);
const userQuery = ref('');
const announcements = ref<SiteAnnouncement[]>([]);
const seasons = ref<ContestSeason[]>([]);
const selectedSeasonId = ref<number | null>(null);
const seasonEntries = ref<ContestArchiveEntry[]>([]);

const loading = ref(false);
const notice = ref('');

// 公告表单
const annTitle = ref('');
const annBody = ref('');
const annLevel = ref<'info' | 'warning' | 'contest'>('info');

// 授勋表单弹窗
const medalTarget = ref<AdminUserItem | null>(null);
const medalLabel = ref('冠军选手');
const medalTier = ref<'gold' | 'silver' | 'bronze' | 'judge' | 'featured' | 'special'>('gold');
const medalSeason = ref('第二届 · 三角D行动');
const medalReason = ref('');

// 禁言表单
const muteReason = ref('请遵守社区交流规范');
const muteHours = ref(24);

// 临时密码重置码弹窗
const resetCodeResult = ref<IssueResetCodeResponse | null>(null);
const resetCodeCopied = ref(false);

// 新建赛事表单
const seasonName = ref('');
const seasonSubtitle = ref('');
const seasonTheme = ref('');
const seasonStatus = ref<'upcoming' | 'active' | 'archived'>('upcoming');
const seasonStartDate = ref('');
const seasonEndDate = ref('');

// 编辑当前选中届次信息表单
const editSeasonName = ref('');
const editSeasonSubtitle = ref('');
const editSeasonTheme = ref('');
const editSeasonStatus = ref<'upcoming' | 'active' | 'archived'>('upcoming');
const editSeasonStartDate = ref('');
const editSeasonEndDate = ref('');
const editSeasonRulesSummary = ref('');
const editSeasonChampionSummary = ref('');

// 归档获奖作品表单（支持新增与编辑）
const editingArchiveId = ref<number | null>(null);
const arcRound = ref('');
const arcWorkTitle = ref('');
const arcTitle = ref('');
const arcHp = ref('');
const arcAuthorName = ref('');
const arcAuthorUid = ref('');
const arcScore = ref('');
const arcSkills = ref<ContestArchiveSkill[]>([{ name: '', desc: '' }]);

const allMobileTabs: Array<{ key: AdminSection; label: string; ownerOnly?: boolean }> = [
  { key: 'reports', label: '举报' },
  { key: 'posts', label: '帖子' },
  { key: 'users', label: '用户' },
  { key: 'announcements', label: '公告', ownerOnly: true },
  { key: 'seasons', label: '赛事', ownerOnly: true },
  { key: 'bot', label: 'AI 机器人', ownerOnly: true },
];
const mobileTabs = computed(() => allMobileTabs.filter((t) => !t.ownerOnly || isOwner.value));

async function loadOverview(): Promise<void> {
  overview.value = await platformApi.getAdminOverview();
}

async function loadReports(): Promise<void> {
  loading.value = true;
  try {
    const res = await platformApi.getAdminReports(reportStatus.value);
    reports.value = res.reports;
  } finally {
    loading.value = false;
  }
}

async function loadPosts(): Promise<void> {
  loading.value = true;
  try {
    const res = await platformApi.getAdminPosts(postQuery.value);
    posts.value = res.posts;
    featuredSections.value = res.sections;
    pinnedPostsCount.value = res.pinnedCount;
    maxPinnedPosts.value = res.maxPinned;
  } finally {
    loading.value = false;
  }
}

async function loadUsers(): Promise<void> {
  loading.value = true;
  try {
    const res = await platformApi.getAdminUsers(userQuery.value);
    users.value = res.users;
  } finally {
    loading.value = false;
  }
}

async function loadAnnouncements(): Promise<void> {
  loading.value = true;
  try {
    const res = await platformApi.getAdminAnnouncements();
    announcements.value = res.announcements;
  } finally {
    loading.value = false;
  }
}

async function loadSeasons(): Promise<void> {
  loading.value = true;
  try {
    const res = await platformApi.getSeasons();
    seasons.value = res.seasons;
    if (!selectedSeasonId.value || !res.seasons.some((s) => s.id === selectedSeasonId.value)) {
      selectedSeasonId.value = res.seasons[0]?.id ?? null;
    }
    if (selectedSeasonId.value) {
      const arc = await platformApi.getSeasonArchives(selectedSeasonId.value);
      seasonEntries.value = arc.entries;
    }
  } finally {
    loading.value = false;
  }
}

async function loadCurrentTab(): Promise<void> {
  notice.value = '';
  await loadOverview().catch(() => {});
  if (props.section === 'reports') await loadReports();
  else if (props.section === 'posts') await loadPosts();
  else if (props.section === 'users') await loadUsers();
  else if (props.section === 'announcements') await loadAnnouncements();
  else if (props.section === 'seasons') await loadSeasons();
}

async function handleResolveReport(id: number, action: 'dismiss' | 'reviewed' | 'delete_target'): Promise<void> {
  await platformApi.resolveAdminReport({ id, action });
  notice.value = action === 'delete_target' ? '已删除违规内容并标记工单完成' : '工单状态已更新';
  await Promise.all([loadOverview(), loadReports()]);
}

function editFeaturedSection(event: Event): void {
  const id = Number((event.target as HTMLSelectElement).value);
  const section = featuredSections.value.find(item => item.id === id);
  editingSection.value = section?.id ?? null;
  sectionName.value = section?.name ?? '';
}

async function saveFeaturedSection(): Promise<void> {
  if (savingSection.value || !sectionName.value.trim()) return;
  savingSection.value = true;
  notice.value = '';
  try {
    await platformApi.saveFeaturedSection({ id: editingSection.value ?? undefined, name: sectionName.value });
    editingSection.value = null;
    sectionName.value = '';
    notice.value = '精华板块已保存。';
    await loadPosts();
  } catch (err) {
    notice.value = err instanceof Error ? err.message : '保存精华板块失败。';
  } finally {
    savingSection.value = false;
  }
}

async function handleModeratePost(postId: number, action: 'pin' | 'unpin' | 'feature' | 'unfeature' | 'delete', sectionId?: number | null): Promise<void> {
  notice.value = '';
  try {
    await platformApi.moderateAdminPost({ postId, action, sectionId });
    notice.value = action === 'delete' ? '动态已删除' : '帖子标记已更新';
    await Promise.all([loadOverview(), loadPosts()]);
  } catch (err) {
    notice.value = err instanceof Error ? err.message : '操作帖子失败。';
  }
}

async function handleModerateUser(uid: number, action: 'mute' | 'unmute' | 'ban' | 'unban'): Promise<void> {
  notice.value = '';
  try {
    await platformApi.moderateAdminUser({
      uid,
      action,
      hours: muteHours.value,
      reason: muteReason.value.trim(),
    });
    notice.value = '用户状态已更新';
    await Promise.all([loadOverview(), loadUsers()]);
  } catch (err) {
    notice.value = err instanceof Error ? err.message : '操作用户状态失败。';
  }
}

async function handleToggleModerator(u: AdminUserItem): Promise<void> {
  notice.value = '';
  try {
    await platformApi.setAdminModerator({ uid: u.uid, grant: !u.isModerator });
    notice.value = u.isModerator ? `已收回 ${u.nickname} 的管理员权限` : `已任命 ${u.nickname} 为平台管理员`;
    await Promise.all([loadOverview(), loadUsers()]);
  } catch (err) {
    notice.value = err instanceof Error ? err.message : '变更管理员权限失败。';
  }
}

async function handleIssueResetCode(u: AdminUserItem): Promise<void> {
  notice.value = '';
  resetCodeCopied.value = false;
  try {
    resetCodeResult.value = await platformApi.issueAdminResetCode(u.uid);
    notice.value = `已为 ${u.nickname} 生成 15 分钟一次性密码重置码`;
  } catch (err) {
    notice.value = err instanceof Error ? err.message : '签发密码重置码失败。';
  }
}

async function copyResetCodeMessage(): Promise<void> {
  if (!resetCodeResult.value) return;
  const text = `Ink & Blades 临时密码重置码：${resetCodeResult.value.code}（15 分钟内有效，仅可使用一次）。请在登录页点击「忘记密码」填入 QQ 号（${resetCodeResult.value.qq}）与该重置码完成重设。`;
  try {
    await navigator.clipboard?.writeText(text);
    resetCodeCopied.value = true;
  } catch {
    notice.value = '自动复制失败，请手动复制重置码发送给用户。';
  }
}

async function handleGrantMedal(): Promise<void> {
  if (!medalTarget.value || !medalLabel.value.trim()) return;
  await platformApi.grantAdminMedal({
    uid: medalTarget.value.uid,
    label: medalLabel.value.trim(),
    tier: medalTier.value,
    seasonName: medalSeason.value.trim() || '第二届 · 三角D行动',
    reason: medalReason.value.trim(),
  });
  notice.value = `已向 ${medalTarget.value.nickname} 颁发勋章「${medalLabel.value.trim()}」`;
  medalTarget.value = null;
  medalReason.value = '';
  await Promise.all([loadOverview(), loadUsers()]);
}

async function handleRevokeMedal(id: number): Promise<void> {
  await platformApi.revokeAdminMedal(id);
  notice.value = '勋章已收回';
  await Promise.all([loadOverview(), loadUsers()]);
}

async function handleCreateAnnouncement(): Promise<void> {
  if (!annTitle.value.trim() || !annBody.value.trim()) return;
  await platformApi.createAdminAnnouncement({
    title: annTitle.value.trim(),
    body: annBody.value.trim(),
    level: annLevel.value,
  });
  annTitle.value = '';
  annBody.value = '';
  notice.value = '全站公告已发布上线';
  emit('announcementsChanged');
  await Promise.all([loadOverview(), loadAnnouncements()]);
}

async function handleToggleAnnouncement(id: number): Promise<void> {
  await platformApi.toggleAdminAnnouncement(id);
  emit('announcementsChanged');
  await Promise.all([loadOverview(), loadAnnouncements()]);
}

async function handleDeleteAnnouncement(id: number): Promise<void> {
  await platformApi.deleteAdminAnnouncement(id);
  emit('announcementsChanged');
  await Promise.all([loadOverview(), loadAnnouncements()]);
}

function syncSelectedSeasonForm(): void {
  const cur = seasons.value.find((s) => s.id === selectedSeasonId.value);
  if (!cur) return;
  editSeasonName.value = cur.name;
  editSeasonSubtitle.value = cur.subtitle;
  editSeasonTheme.value = cur.theme;
  editSeasonStatus.value = cur.status;
  editSeasonStartDate.value = cur.startDate;
  editSeasonEndDate.value = cur.endDate;
  editSeasonRulesSummary.value = cur.rulesSummary;
  editSeasonChampionSummary.value = cur.championSummary;
}

function addAdminSkillBox(): void {
  if (arcSkills.value.length >= 12) return;
  arcSkills.value.push({ name: '', desc: '' });
}

function removeAdminSkillBox(index: number): void {
  if (arcSkills.value.length <= 1) {
    arcSkills.value = [{ name: '', desc: '' }];
    return;
  }
  arcSkills.value.splice(index, 1);
}

function resetArchiveForm(): void {
  editingArchiveId.value = null;
  arcRound.value = '';
  arcWorkTitle.value = '';
  arcTitle.value = '';
  arcHp.value = '';
  arcAuthorName.value = '';
  arcAuthorUid.value = '';
  arcScore.value = '';
  arcSkills.value = [{ name: '', desc: '' }];
}

function startEditArchiveEntry(e: ContestArchiveEntry): void {
  editingArchiveId.value = e.id;
  arcRound.value = e.awardTitle || '';
  arcWorkTitle.value = e.workTitle;
  arcTitle.value = e.title || '';
  arcHp.value = e.hp || '';
  arcAuthorName.value = e.authorName;
  arcAuthorUid.value = e.authorUid ? String(e.authorUid) : '';
  arcScore.value = e.score || '';
  arcSkills.value = e.skills.length
    ? e.skills.map((s) => ({ name: s.name, desc: s.desc }))
    : [{ name: '', desc: e.summary || '' }];
}

async function handleCreateSeason(): Promise<void> {
  if (!seasonName.value.trim()) return;
  await platformApi.createAdminSeason({
    name: seasonName.value.trim(),
    subtitle: seasonSubtitle.value.trim(),
    theme: seasonTheme.value.trim(),
    status: seasonStatus.value,
    startDate: seasonStartDate.value.trim(),
    endDate: seasonEndDate.value.trim(),
  });
  seasonName.value = '';
  seasonSubtitle.value = '';
  seasonTheme.value = '';
  notice.value = '新届赛事已创建';
  await Promise.all([loadOverview(), loadSeasons()]);
  syncSelectedSeasonForm();
  emit('seasonsChanged');
}

async function handleSaveSeasonDetails(): Promise<void> {
  if (!selectedSeasonId.value || !editSeasonName.value.trim()) return;
  await platformApi.updateAdminSeason({
    id: selectedSeasonId.value,
    name: editSeasonName.value.trim(),
    subtitle: editSeasonSubtitle.value.trim(),
    theme: editSeasonTheme.value.trim(),
    status: editSeasonStatus.value,
    startDate: editSeasonStartDate.value.trim(),
    endDate: editSeasonEndDate.value.trim(),
    rulesSummary: editSeasonRulesSummary.value.trim(),
    championSummary: editSeasonChampionSummary.value.trim(),
  });
  notice.value = '届次信息已更新';
  await loadSeasons();
  syncSelectedSeasonForm();
  emit('seasonsChanged');
}

async function handleUpdateSeasonStatus(id: number, status: 'upcoming' | 'active' | 'archived'): Promise<void> {
  await platformApi.updateAdminSeason({ id, status });
  notice.value = '赛事状态已切换';
  await loadSeasons();
  syncSelectedSeasonForm();
  emit('seasonsChanged');
}

async function handleAddArchiveEntry(): Promise<void> {
  if (!selectedSeasonId.value || !arcAuthorName.value.trim() || !arcWorkTitle.value.trim()) return;
  const uidText = arcAuthorUid.value.trim();
  const parsedUid = uidText ? Number(uidText) : null;
  const cleanedSkills = arcSkills.value
    .map((s) => ({ name: s.name.trim(), desc: s.desc.trim() }))
    .filter((s) => s.name || s.desc);
  if (editingArchiveId.value !== null) {
    await platformApi.updateAdminArchiveEntry({
      id: editingArchiveId.value,
      awardTitle: arcRound.value.trim(),
      workTitle: arcWorkTitle.value.trim(),
      title: arcTitle.value.trim(),
      hp: arcHp.value.trim(),
      authorName: arcAuthorName.value.trim(),
      authorUid: parsedUid,
      score: arcScore.value.trim(),
      skills: cleanedSkills,
    });
    notice.value = '已更新荣誉殿堂作品';
  } else {
    await platformApi.addAdminArchiveEntry({
      seasonId: selectedSeasonId.value,
      rankLabel: '',
      awardTitle: arcRound.value.trim(),
      workTitle: arcWorkTitle.value.trim(),
      title: arcTitle.value.trim(),
      hp: arcHp.value.trim(),
      authorName: arcAuthorName.value.trim(),
      ...(parsedUid ? { authorUid: parsedUid } : {}),
      score: arcScore.value.trim(),
      skills: cleanedSkills,
    });
    notice.value = '已录入荣誉殿堂作品';
  }
  resetArchiveForm();
  await loadSeasons();
  emit('seasonsChanged');
}

async function handleDeleteArchiveEntry(id: number): Promise<void> {
  await platformApi.deleteAdminArchiveEntry(id);
  if (editingArchiveId.value === id) resetArchiveForm();
  await loadSeasons();
  emit('seasonsChanged');
}

watch(
  () => props.section,
  () => {
    void loadCurrentTab();
  }
);

watch(
  () => reportStatus.value,
  () => {
    if (props.section === 'reports') void loadReports();
  }
);

watch(
  [() => selectedSeasonId.value, () => seasons.value],
  async ([id]) => {
    syncSelectedSeasonForm();
    if (id && props.section === 'seasons') {
      const arc = await platformApi.getSeasonArchives(id);
      seasonEntries.value = arc.entries;
    }
  }
);

onMounted(() => {
  void loadCurrentTab();
});
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="admin-console-panel">
    <!-- 顶部栏与状态总览 -->
    <div class="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-[var(--space-2)] md:px-[var(--space-3)]">
      <div class="flex items-center gap-2">
        <ShieldAlert class="size-4 text-accent md:hidden" />
        <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">
          <span class="md:hidden">站内管理后台</span>
          <span class="hidden md:inline">{{ sectionTitle }}</span>
        </h2>
        <AppBadge :variant="isOwner ? 'accent' : 'neutral'" :label="isOwner ? '版主权限' : '管理员权限'" />
      </div>
      <div class="flex items-center gap-1.5">
        <EventQueue v-if="isOwner" />
        <CommunityHub admin compact highlight />
        <AppButton variant="ghost" size="sm" :loading="loading" @click="section === 'bot' ? botSettingsPanel?.load() : loadCurrentTab()">
          <RefreshCw class="size-4" />
          <span>刷新</span>
        </AppButton>
      </div>
    </div>

    <!-- 移动端分区条（横向弹簧滑块，不折行） -->
    <div class="flex md:hidden shrink-0 border-b border-line bg-surface px-[var(--space-2)] py-2">
      <SlidingSegmentedTabs
        :model-value="section"
        :items="(mobileTabs as SegmentedTabItem[])"
        size="sm"
        scrollable
        aria-label="切换管理后台分区"
        @update:model-value="emit('update:section', $event as AdminSection)"
      />
    </div>

    <div class="mobile-dock-scroll min-h-0 flex-1 overflow-y-auto p-[var(--space-2)] md:p-[var(--space-3)]">
      <div class="w-full max-w-5xl space-y-[var(--space-3)]">
        <!-- 总览条 -->
        <div v-if="overview" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded-[var(--radius-sm)] border border-line bg-surface p-2.5 text-center">
            <div class="text-[length:var(--text-lg)] font-bold text-accent">
              <NumberTicker :value="overview.pendingReports" />
            </div>
            <div class="text-[11px] text-ink-3">待审举报</div>
          </div>
          <div class="rounded-[var(--radius-sm)] border border-line bg-surface p-2.5 text-center">
            <div class="text-[length:var(--text-lg)] font-bold text-ink-1">
              <NumberTicker :value="overview.totalUsers" />
            </div>
            <div class="text-[11px] text-ink-3">注册用户</div>
          </div>
          <div class="rounded-[var(--radius-sm)] border border-line bg-surface p-2.5 text-center">
            <div class="text-[length:var(--text-lg)] font-bold text-ink-1">{{ overview.mutedUsers }} / {{ overview.bannedUsers }}</div>
            <div class="text-[11px] text-ink-3">禁言 / 封禁</div>
          </div>
          <div class="rounded-[var(--radius-sm)] border border-line bg-surface p-2.5 text-center">
            <div class="text-[length:var(--text-lg)] font-bold text-ink-1">{{ overview.activeAnnouncements }}</div>
            <div class="text-[11px] text-ink-3">展示中公告</div>
          </div>
        </div>

        <p v-if="notice" class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft px-3 py-1.5 text-[length:var(--text-xs)] text-accent" data-testid="admin-notice">
          {{ notice }}
        </p>

        <!-- 1. 举报工单 -->
        <section v-if="section === 'reports'" class="space-y-2" data-testid="admin-reports-section">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="m-0 text-[length:var(--text-sm)] font-semibold text-ink-1">举报处理队列</h3>
            <select
              v-model="reportStatus"
              aria-label="筛选工单状态"
              class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
            >
              <option value="pending">待处理</option>
              <option value="reviewed">已处置</option>
              <option value="dismissed">已驳回</option>
              <option value="all">全部记录</option>
            </select>
          </div>

          <p v-if="!reports.length" class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center text-[length:var(--text-sm)] text-ink-3">
            当前分类下暂无举报工单
          </p>

          <div v-else class="space-y-2">
            <article
              v-for="rep in reports"
              :key="rep.id"
              class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
              :data-testid="`admin-report-item-${rep.id}`"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
                  <AppBadge variant="accent" :label="rep.targetType === 'post' ? '帖子举报' : '评论举报'" />
                  <span class="font-semibold text-ink-1">{{ rep.reason }}</span>
                  <span class="text-ink-3">举报人：{{ rep.reporterName }}</span>
                </div>
                <AppBadge :variant="rep.status === 'pending' ? 'accent' : 'neutral'" :label="rep.status" />
              </div>

              <div class="rounded-[var(--radius-sm)] bg-canvas p-2 text-[length:var(--text-xs)] text-ink-1">
                <div class="text-ink-3">原作者：{{ rep.authorName }}</div>
                <div class="mt-0.5 whitespace-pre-wrap">{{ rep.targetBody }}</div>
              </div>
              <p v-if="rep.detail" class="m-0 text-[length:var(--text-xs)] text-ink-2">
                补充说明：{{ rep.detail }}
              </p>

              <div v-if="rep.status === 'pending'" class="flex flex-wrap justify-end gap-1.5">
                <AppButton variant="ghost" size="sm" @click="handleResolveReport(rep.id, 'dismiss')">
                  驳回
                </AppButton>
                <AppButton variant="secondary" size="sm" @click="handleResolveReport(rep.id, 'reviewed')">
                  仅标记已读
                </AppButton>
                <AppButton
                  variant="danger"
                  size="sm"
                  :data-testid="`admin-report-delete-${rep.id}`"
                  @click="handleResolveReport(rep.id, 'delete_target')"
                >
                  <Trash2 class="size-3.5" />
                  <span>删除违规内容</span>
                </AppButton>
              </div>
            </article>
          </div>
        </section>

        <!-- 2. 帖子管控 -->
        <section v-else-if="section === 'posts'" class="space-y-2" data-testid="admin-posts-section">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[length:var(--text-xs)] text-ink-2">
            <span>全站公开帖置顶配额：<strong class="text-accent">{{ pinnedPostsCount }} / {{ maxPinnedPosts }}</strong> 篇</span>
          </div>
          <form v-if="isOwner" class="flex flex-wrap items-end gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-3" @submit.prevent="saveFeaturedSection">
            <label class="grid gap-1 text-sm">
              精华二级板块
              <select :value="editingSection ?? ''" :disabled="savingSection" class="h-9 rounded border border-line bg-canvas px-2" @change="editFeaturedSection">
                <option value="">新建板块</option>
                <option v-for="section in featuredSections" :key="section.id" :value="section.id">{{ section.name }}</option>
              </select>
            </label>
            <label class="grid gap-1 text-sm">
              板块名称
              <input v-model="sectionName" required :disabled="savingSection" class="h-9 rounded border border-line bg-canvas px-2" />
            </label>
            <AppButton type="submit" size="sm" :loading="savingSection">{{ editingSection ? '保存名称' : '新建板块' }}</AppButton>
          </form>
          <form class="flex gap-2" @submit.prevent="loadPosts">
            <label class="relative flex-1">
              <Search class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input
                v-model="postQuery"
                type="search"
                placeholder="按帖子内容或作者搜索..."
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-surface pl-8 pr-3 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>
            <AppButton type="submit" size="sm">检索</AppButton>
          </form>

          <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
            <div
              v-for="p in posts"
              :key="p.id"
              class="flex flex-wrap items-center justify-between gap-3 p-[var(--space-2)]"
              :data-testid="`admin-post-row-${p.id}`"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-1.5 text-[length:var(--text-xs)]">
                  <span class="font-semibold text-ink-1">{{ p.authorName }}</span>
                  <AppBadge :variant="p.scope === 'blog' ? 'accent' : 'neutral'" :label="p.scope === 'blog' ? '公开广场' : '好友'" />
                  <AppBadge v-if="p.pinned" variant="accent" label="已置顶" />
                  <AppBadge v-if="p.featured" variant="accent" label="精选" />
                </div>
                <p class="m-0 line-clamp-2 text-[length:var(--text-xs)] text-ink-2">{{ p.body }}</p>
              </div>

              <div class="flex shrink-0 flex-wrap items-center gap-1">
                <AppButton
                  variant="secondary"
                  size="sm"
                  :data-testid="`admin-post-pin-${p.id}`"
                  @click="handleModeratePost(p.id, p.pinned ? 'unpin' : 'pin')"
                >
                  <Pin class="size-3.5" />
                  <span>{{ p.pinned ? '取消置顶' : '置顶' }}</span>
                </AppButton>
                <AppButton
                  variant="secondary"
                  size="sm"
                  :data-testid="`admin-post-feature-${p.id}`"
                  @click="handleModeratePost(p.id, p.featured ? 'unfeature' : 'feature')"
                >
                  <Flame class="size-3.5" />
                  <span>{{ p.featured ? '取消精选' : '加精' }}</span>
                </AppButton>
                <select v-if="p.scope === 'blog' && p.featured" :value="p.sectionId ?? ''" :disabled="loading"
                  aria-label="移动精华帖到二级板块" class="h-8 rounded border border-line bg-canvas px-2 text-xs"
                  @change="handleModeratePost(p.id, 'feature', Number(($event.target as HTMLSelectElement).value) || null)">
                  <option value="">未分类</option>
                  <option v-for="section in featuredSections" :key="section.id" :value="section.id">{{ section.name }}</option>
                </select>
                <AppButton variant="danger" size="sm" @click="handleModeratePost(p.id, 'delete')">
                  删除
                </AppButton>
              </div>
            </div>
          </div>
        </section>

        <!-- 3. 用户管控与授勋 -->
        <section v-else-if="section === 'users'" class="space-y-2" data-testid="admin-users-section">
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface p-2.5">
            <form class="flex flex-1 gap-2" @submit.prevent="loadUsers">
              <input
                v-model="userQuery"
                type="search"
                placeholder="搜昵称 / UID / QQ..."
                class="h-8 flex-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <AppButton type="submit" size="sm">筛选</AppButton>
            </form>
            <div class="flex items-center gap-1.5 text-[length:var(--text-xs)] text-ink-2">
              <span>禁言时长(小时):</span>
              <input
                v-model.number="muteHours"
                type="number"
                min="1"
                max="720"
                class="h-8 w-16 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-center text-ink-1"
              />
            </div>
          </div>

          <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
            <div
              v-for="u in users"
              :key="u.uid"
              class="flex flex-wrap items-center justify-between gap-3 p-[var(--space-2)]"
              :data-testid="`admin-user-row-${u.uid}`"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="text-[length:var(--text-sm)] font-semibold text-ink-1">{{ u.nickname }}</span>
                  <AppBadge variant="neutral" :label="`UID #${u.uid}`" />
                  <AppBadge v-if="u.isAdmin" variant="accent" label="版主" />
                  <AppBadge v-else-if="u.isModerator" variant="accent" label="管理员" />
                  <AppBadge v-if="u.banned" variant="accent" label="已封禁" />
                  <AppBadge v-else-if="u.mutedUntil > Date.now()" variant="accent" label="禁言中" />
                </div>
                <div v-if="u.medals.length" class="flex flex-wrap gap-1">
                  <span
                    v-for="m in u.medals"
                    :key="m.id"
                    class="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-ink-2"
                  >
                    <span>{{ m.label }}</span>
                    <button
                      type="button"
                      class="cursor-pointer text-ink-3 hover:text-accent"
                      title="收回勋章"
                      @click="handleRevokeMedal(m.id)"
                    >
                      ×
                    </button>
                  </span>
                </div>
              </div>

              <div class="flex shrink-0 flex-wrap items-center gap-1">
                <AppButton
                  v-if="isOwner && !u.isAdmin"
                  :variant="u.isModerator ? 'secondary' : 'primary'"
                  size="sm"
                  :data-testid="`admin-toggle-mod-btn-${u.uid}`"
                  @click="handleToggleModerator(u)"
                >
                  <ShieldCheck class="size-3.5" />
                  <span>{{ u.isModerator ? '撤销管理员' : '任命管理员' }}</span>
                </AppButton>
                <AppButton
                  v-if="isOwner"
                  variant="secondary"
                  size="sm"
                  :data-testid="`admin-grant-medal-btn-${u.uid}`"
                  @click="medalTarget = u"
                >
                  <Award class="size-3.5" />
                  <span>授勋</span>
                </AppButton>
                <template v-if="!u.isAdmin && (isOwner || !u.isModerator)">
                  <AppButton
                    variant="secondary"
                    size="sm"
                    :data-testid="`admin-reset-code-btn-${u.uid}`"
                    @click="handleIssueResetCode(u)"
                  >
                    <KeyRound class="size-3.5" />
                    <span>发重置码</span>
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    size="sm"
                    :data-testid="`admin-mute-user-btn-${u.uid}`"
                    @click="handleModerateUser(u.uid, u.mutedUntil > Date.now() ? 'unmute' : 'mute')"
                  >
                    {{ u.mutedUntil > Date.now() ? '解除禁言' : '禁言' }}
                  </AppButton>
                  <AppButton
                    :variant="u.banned ? 'secondary' : 'danger'"
                    size="sm"
                    @click="handleModerateUser(u.uid, u.banned ? 'unban' : 'ban')"
                  >
                    <Ban class="size-3.5" />
                    <span>{{ u.banned ? '解封' : '封禁' }}</span>
                  </AppButton>
                </template>
              </div>
            </div>
          </div>
        </section>

        <!-- 4. 全站公告管理 -->
        <section v-else-if="section === 'announcements'" class="space-y-3" data-testid="admin-announcements-section">
          <form
            class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]"
            @submit.prevent="handleCreateAnnouncement"
          >
            <div class="flex items-center gap-1.5 text-[length:var(--text-sm)] font-semibold text-ink-1">
              <Megaphone class="size-4 text-accent" />
              <span>发布全站顶部公告</span>
            </div>
            <div class="grid gap-2 sm:grid-cols-[1fr_140px]">
              <input
                v-model="annTitle"
                type="text"
                maxlength="60"
                placeholder="公告标题（如：第二届赛事规则征集开启）"
                data-testid="admin-ann-title-input"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
              <select
                v-model="annLevel"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-sm)] text-ink-1"
              >
                <option value="info">常规通知</option>
                <option value="contest">赛事播报</option>
                <option value="warning">重要提醒</option>
              </select>
            </div>
            <textarea
              v-model="annBody"
              rows="2"
              maxlength="300"
              placeholder="公告正文内容..."
              data-testid="admin-ann-body-input"
              class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1"
            />
            <div class="flex justify-end">
              <AppButton type="submit" size="sm" data-testid="admin-ann-publish-btn">
                <Plus class="size-3.5" />
                <span>立即发布</span>
              </AppButton>
            </div>
          </form>

          <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
            <div
              v-for="a in announcements"
              :key="a.id"
              class="flex flex-wrap items-center justify-between gap-2 p-[var(--space-2)]"
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <span class="font-semibold text-[length:var(--text-sm)] text-ink-1">{{ a.title }}</span>
                  <AppBadge :variant="a.active ? 'accent' : 'neutral'" :label="a.active ? '展示中' : '已下线'" />
                </div>
                <p class="m-0 mt-0.5 text-[length:var(--text-xs)] text-ink-2">{{ a.body }}</p>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <AppButton variant="secondary" size="sm" @click="handleToggleAnnouncement(a.id)">
                  {{ a.active ? '下线' : '上线' }}
                </AppButton>
                <AppButton variant="ghost" size="sm" @click="handleDeleteAnnouncement(a.id)">
                  <Trash2 class="size-3.5" />
                </AppButton>
              </div>
            </div>
          </div>
        </section>

        <!-- 5. 多届赛事与档案馆维护 -->
        <AdminBotSettings v-else-if="section === 'bot' && isOwner" ref="botSettingsPanel" />

        <section v-else-if="section === 'seasons'" class="space-y-3" data-testid="admin-seasons-section">
          <form
            class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]"
            @submit.prevent="handleCreateSeason"
          >
            <div class="text-[length:var(--text-sm)] font-semibold text-ink-1">新建赛事届次</div>
            <div class="grid gap-2 sm:grid-cols-3">
              <input
                v-model="seasonName"
                type="text"
                placeholder="赛事名称（如：第二届 · 墨刃杯）"
                data-testid="admin-season-name-input"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <input
                v-model="seasonSubtitle"
                type="text"
                placeholder="副标题"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <select
                v-model="seasonStatus"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
              >
                <option value="upcoming">筹备中</option>
                <option value="active">进行中</option>
                <option value="archived">已归档</option>
              </select>
            </div>
            <div class="grid gap-2 sm:grid-cols-3">
              <input
                v-model="seasonStartDate"
                type="text"
                placeholder="开始日期 2027-01-01"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <input
                v-model="seasonEndDate"
                type="text"
                placeholder="结束日期 2027-01-20"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
              <input
                v-model="seasonTheme"
                type="text"
                placeholder="主题简介"
                class="h-9 rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-xs)] text-ink-1"
              />
            </div>
            <div class="flex justify-end">
              <AppButton type="submit" size="sm" data-testid="admin-season-create-btn">创建届次</AppButton>
            </div>
          </form>

          <!-- 录入归档获奖作品 -->
          <div class="space-y-2 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[length:var(--text-sm)] font-semibold text-ink-1">历届归档获奖作品维护</span>
              <select
                v-model="selectedSeasonId"
                class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1"
              >
                <option v-for="s in seasons" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
            </div>

            <div class="flex flex-wrap items-center gap-1.5" v-if="selectedSeasonId">
              <span class="text-[11px] text-ink-3">切换届次状态：</span>
              <AppButton variant="ghost" size="sm" @click="handleUpdateSeasonStatus(selectedSeasonId, 'active')">设为进行中</AppButton>
              <AppButton variant="ghost" size="sm" @click="handleUpdateSeasonStatus(selectedSeasonId, 'upcoming')">设为筹备中</AppButton>
              <AppButton variant="ghost" size="sm" @click="handleUpdateSeasonStatus(selectedSeasonId, 'archived')">归档封存</AppButton>
            </div>

            <!-- 编辑当前选中届次基础信息 -->
            <form
              v-if="selectedSeasonId"
              class="space-y-2 rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5"
              @submit.prevent="handleSaveSeasonDetails"
            >
              <div class="text-[length:var(--text-xs)] font-semibold text-ink-2">编辑当前届次详情</div>
              <div class="grid gap-2 sm:grid-cols-3">
                <input v-model="editSeasonName" type="text" placeholder="赛事名称 *" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="editSeasonSubtitle" type="text" placeholder="副标题" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
                <select v-model="editSeasonStatus" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1">
                  <option value="upcoming">筹备中</option>
                  <option value="active">进行中</option>
                  <option value="archived">已归档</option>
                </select>
                <input v-model="editSeasonStartDate" type="text" placeholder="开始日期" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="editSeasonEndDate" type="text" placeholder="结束日期" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="editSeasonTheme" type="text" placeholder="主题简介" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
              </div>
              <div class="grid gap-2 sm:grid-cols-2">
                <input v-model="editSeasonRulesSummary" type="text" placeholder="赛制概述" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="editSeasonChampionSummary" type="text" placeholder="冠军与荣誉战报" class="h-8 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1" />
              </div>
              <div class="flex justify-end">
                <AppButton type="submit" variant="secondary" size="sm" data-testid="admin-season-save-btn">保存届次信息</AppButton>
              </div>
            </form>

            <form class="space-y-2" @submit.prevent="handleAddArchiveEntry">
              <div class="grid gap-2 sm:grid-cols-3">
                <input v-model="arcWorkTitle" type="text" placeholder="武将名 *" data-testid="admin-archive-work-input" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcTitle" type="text" placeholder="称号（选填）" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcHp" type="text" placeholder="血量（如 4 或 4/9）" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcAuthorName" type="text" placeholder="Des *" data-testid="admin-archive-author-input" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcScore" type="text" placeholder="总分（如 24.5）" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcRound" type="text" placeholder="比赛轮次（如：多赛道 / 东方不败）" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1" />
                <input v-model="arcAuthorUid" type="text" placeholder="作者 UID（选填）" class="h-8 rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-xs)] text-ink-1 sm:col-span-3" />
              </div>

              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-semibold text-ink-2">技能列表（独立技能框）</span>
                  <AppButton type="button" variant="ghost" size="sm" :disabled="arcSkills.length >= 12" @click="addAdminSkillBox">
                    <Plus class="size-3.5" />
                    <span>添加技能</span>
                  </AppButton>
                </div>
                <div
                  v-for="(skill, idx) in arcSkills"
                  :key="idx"
                  class="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-canvas p-2"
                >
                  <div class="flex items-center gap-2">
                    <span class="shrink-0 text-[11px] text-ink-3">技能 {{ idx + 1 }}</span>
                    <input
                      v-model="skill.name"
                      type="text"
                      maxlength="40"
                      placeholder="技能名"
                      class="h-7 flex-1 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-[length:var(--text-xs)] text-ink-1"
                    />
                    <AppButton type="button" variant="ghost" size="sm" @click="removeAdminSkillBox(idx)">移除</AppButton>
                  </div>
                  <textarea
                    v-model="skill.desc"
                    rows="2"
                    maxlength="1500"
                    placeholder="技能描述..."
                    class="w-full rounded-[var(--radius-sm)] border border-line bg-surface p-2 text-[length:var(--text-xs)] text-ink-1"
                  />
                </div>
              </div>

              <div class="flex justify-end gap-1.5">
                <AppButton v-if="editingArchiveId !== null" type="button" variant="ghost" size="sm" @click="resetArchiveForm">
                  取消
                </AppButton>
                <AppButton type="submit" size="sm" data-testid="admin-archive-add-btn">
                  {{ editingArchiveId !== null ? '保存修改' : '添加归档' }}
                </AppButton>
              </div>
            </form>

            <div class="divide-y divide-line">
              <div v-for="e in seasonEntries" :key="e.id" class="flex items-center justify-between gap-2 py-2 text-[length:var(--text-xs)]">
                <span class="min-w-0 truncate">
                  <strong class="text-ink-1">{{ e.workTitle }}</strong>
                  <template v-if="e.title"> · {{ e.title }}</template>
                  <template v-if="e.hp"> · 血量 {{ e.hp }}</template>
                  · Des：{{ e.authorName }}
                  <template v-if="e.score"> · 总分 <span class="text-accent font-semibold">{{ e.score }}</span></template>
                </span>
                <div class="flex shrink-0 items-center gap-1">
                  <AppButton variant="ghost" size="sm" @click="startEditArchiveEntry(e)">编辑</AppButton>
                  <AppButton variant="ghost" size="sm" @click="handleDeleteArchiveEntry(e.id)">删除</AppButton>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- 授予勋章弹窗 -->
    <div
      v-if="medalTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      data-testid="admin-medal-dialog"
      @click.self="medalTarget = null"
    >
      <form
        class="w-full max-w-md space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-lg"
        @submit.prevent="handleGrantMedal"
      >
        <div class="flex items-center justify-between">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            授予荣誉勋章 · {{ medalTarget.nickname }}
          </h3>
          <button type="button" class="cursor-pointer text-ink-3 hover:text-ink-1" @click="medalTarget = null">
            <X class="size-4" />
          </button>
        </div>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">勋章名称</span>
          <input
            v-model="medalLabel"
            type="text"
            maxlength="24"
            data-testid="admin-medal-label-input"
            class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
          />
        </label>

        <div class="grid gap-2 sm:grid-cols-2">
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">勋章等级</span>
            <select v-model="medalTier" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2 text-[length:var(--text-sm)] text-ink-1">
              <option value="gold">冠军金印</option>
              <option value="silver">亚军银徽</option>
              <option value="bronze">季军铜章</option>
              <option value="judge">评委荣誉</option>
              <option value="featured">精选作者</option>
              <option value="special">特别纪念</option>
            </select>
          </label>
          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">所属届次</span>
            <input v-model="medalSeason" type="text" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1" />
          </label>
        </div>

        <label class="block space-y-1">
          <span class="block text-[length:var(--text-xs)] text-ink-2">授勋评语（可选）</span>
          <input v-model="medalReason" type="text" placeholder="如：第二届表现突出的机制设计" class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1" />
        </label>

        <div class="flex justify-end gap-2">
          <AppButton variant="ghost" size="sm" type="button" @click="medalTarget = null">取消</AppButton>
          <AppButton type="submit" size="sm" data-testid="admin-medal-confirm-btn">
            <Check class="size-3.5" />
            <span>颁发勋章</span>
          </AppButton>
        </div>
      </form>
    </div>

    <!-- 临时密码重置码弹窗 -->
    <div
      v-if="resetCodeResult"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      data-testid="admin-reset-code-dialog"
      @click.self="resetCodeResult = null"
    >
      <div class="w-full max-w-md space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] shadow-lg">
        <div class="flex items-center justify-between">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            临时密码重置码 · {{ resetCodeResult.nickname }}
          </h3>
          <button
            type="button"
            class="cursor-pointer text-ink-3 hover:text-ink-1"
            data-testid="admin-reset-code-close-btn"
            @click="resetCodeResult = null"
          >
            <X class="size-4" />
          </button>
        </div>

        <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
          目标账号：QQ {{ resetCodeResult.qq }} · UID #{{ resetCodeResult.uid }}
        </p>

        <div class="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-accent bg-canvas px-3 py-2.5">
          <code
            class="select-all font-mono text-[length:var(--text-md)] font-bold tracking-wider text-ink-1"
            data-testid="admin-reset-code-value"
          >
            {{ resetCodeResult.code }}
          </code>
          <AppButton variant="secondary" size="sm" data-testid="admin-reset-code-copy-btn" @click="copyResetCodeMessage">
            <Check v-if="resetCodeCopied" class="size-3.5 text-accent" />
            <Copy v-else class="size-3.5" />
            <span>{{ resetCodeCopied ? '已复制话术' : '复制发送话术' }}</span>
          </AppButton>
        </div>

        <p class="m-0 text-[length:var(--text-xs)] text-ink-2">
          该重置码 15 分钟内有效（至
          {{ new Date(resetCodeResult.expiresAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }}
          ），用户使用后立即失效，你无需得知其新密码。
        </p>

        <div class="flex justify-end">
          <AppButton size="sm" @click="resetCodeResult = null">完成</AppButton>
        </div>
      </div>
    </div>
  </div>
</template>
