<script setup lang="ts">
/**
 * 个人作品集 & 赛事荣誉勋章墙组件（支持自用编辑与访客只读查看）
 */
import { computed, onMounted, ref, watch } from 'vue';
import { Award, BookOpen, ImagePlus, PenTool, Plus, Sparkles, Trash2, Trophy, X } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { PortfolioCard, PortfolioResponse } from '@/api/schemas';
import AppAvatar from '@/components/ui/AppAvatar.vue';
import AppBadge from '@/components/ui/AppBadge.vue';
import AppButton from '@/components/ui/AppButton.vue';
import AppMediaImage from '@/components/ui/AppMediaImage.vue';
import HoloPassCard from '@/components/motion/HoloPassCard.vue';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
import { useLightboxStore } from '@/stores/lightbox';
import { useProfileModalStore } from '@/stores/profileModal';
import { compressImageToJpeg } from '@/utils/imageCompress';
import { openStudioWithPrefill } from '@/utils/studioPrefill';

const props = withDefaults(
  defineProps<{
    uid?: number;
    editable?: boolean;
  }>(),
  {
    uid: undefined,
    editable: true,
  }
);

const lightbox = useLightboxStore();
const profileModal = useProfileModalStore();

const loading = ref(false);
const errorMsg = ref('');
const data = ref<PortfolioResponse | null>(null);

const editorOpen = ref(false);
const editingCardId = ref<number | undefined>(undefined);
const formTitle = ref('');
const formGeneralName = ref('');
const formFaction = ref('群');
const formHp = ref('4');
const formSkills = ref('');
const formNotes = ref('');
const formTags = ref('');
const formSeasonLabel = ref('第二届 · 三角D行动');
const formImageDataUrl = ref<string | null | undefined>(undefined);
const formImagePreview = ref<string | null>(null);
const saveBusy = ref(false);
const formError = ref('');
const fileInputRef = ref<HTMLInputElement | null>(null);

const factions = ['魏', '蜀', '吴', '群', '神', '晋'];

function openCardInStudio(card: PortfolioCard): void {
  profileModal.close();
  openStudioWithPrefill({
    sourceLabel: `个人作品集 · ${card.generalName}`,
    generalName: card.generalName,
    title: card.title,
    faction: card.faction,
    hp: card.hp,
    designer: data.value?.owner.nickname || '',
    rawText: card.skills,
  });
}

const medalSummary = computed(() => data.value?.medals ?? []);

function medalBadgeClass(tier: string): string {
  if (tier === 'gold' || tier === 'special') return 'border-accent bg-accent-soft text-accent';
  if (tier === 'judge' || tier === 'featured') return 'border-accent/50 bg-surface text-ink-1';
  return 'border-line bg-canvas text-ink-2';
}

async function loadPortfolio(): Promise<void> {
  loading.value = true;
  errorMsg.value = '';
  try {
    data.value = await platformApi.getPortfolio(props.uid);
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载作品集失败。';
  } finally {
    loading.value = false;
  }
}

function openCreateDialog(): void {
  editingCardId.value = undefined;
  formTitle.value = '';
  formGeneralName.value = '';
  formFaction.value = '群';
  formHp.value = '4';
  formSkills.value = '';
  formNotes.value = '';
  formTags.value = '';
  formSeasonLabel.value = '第二届 · 三角D行动';
  formImageDataUrl.value = undefined;
  formImagePreview.value = null;
  formError.value = '';
  editorOpen.value = true;
}

function openEditDialog(card: PortfolioCard): void {
  editingCardId.value = card.id;
  formTitle.value = card.title;
  formGeneralName.value = card.generalName;
  formFaction.value = card.faction;
  formHp.value = card.hp;
  formSkills.value = card.skills;
  formNotes.value = card.notes;
  formTags.value = card.tags;
  formSeasonLabel.value = card.seasonLabel;
  formImageDataUrl.value = undefined;
  formImagePreview.value = card.imageUrl;
  formError.value = '';
  editorOpen.value = true;
}

async function handlePickImage(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  formError.value = '';
  try {
    const compressed = await compressImageToJpeg(file, {
      maxLongEdge: 1280,
      quality: 0.85,
      maxBase64Length: 320_000,
    });
    formImageDataUrl.value = compressed.dataUrl;
    formImagePreview.value = compressed.dataUrl;
  } catch (err) {
    formError.value = err instanceof Error ? err.message : '处理插画失败。';
  }
}

async function handleSaveCard(): Promise<void> {
  formError.value = '';
  if (!formTitle.value.trim() || !formGeneralName.value.trim() || !formSkills.value.trim()) {
    formError.value = '请填写武将称号、名字与技能正文。';
    return;
  }
  saveBusy.value = true;
  try {
    await platformApi.savePortfolioCard({
      ...(editingCardId.value ? { id: editingCardId.value } : {}),
      title: formTitle.value.trim(),
      generalName: formGeneralName.value.trim(),
      faction: formFaction.value.trim() || '群',
      hp: formHp.value.trim() || '4',
      skills: formSkills.value.trim(),
      notes: formNotes.value.trim(),
      tags: formTags.value.trim(),
      seasonLabel: formSeasonLabel.value.trim(),
      ...(formImageDataUrl.value !== undefined ? { image: formImageDataUrl.value } : {}),
    });
    editorOpen.value = false;
    await loadPortfolio();
  } catch (err) {
    formError.value = err instanceof Error ? err.message : '保存作品卡失败。';
  } finally {
    saveBusy.value = false;
  }
}

async function handleDeleteCard(cardId: number): Promise<void> {
  await platformApi.deletePortfolioCard(cardId);
  await loadPortfolio();
}

function previewCardImage(card: PortfolioCard): void {
  if (!card.imageUrl) return;
  const gallery = (data.value?.cards ?? [])
    .filter((c) => Boolean(c.imageUrl))
    .map((c) => ({
      src: c.imageUrl!,
      title: `${c.faction} · ${c.title} · ${c.generalName}`,
      filename: `${c.generalName}.jpg`,
    }));
  const idx = gallery.findIndex((g) => g.src === card.imageUrl);
  lightbox.open(gallery.length ? gallery : [{ src: card.imageUrl, title: card.generalName }], Math.max(0, idx));
}

watch(
  () => props.uid,
  () => {
    void loadPortfolio();
  }
);

onMounted(() => {
  void loadPortfolio();
});
</script>

<template>
  <div class="space-y-[var(--space-3)]" data-testid="portfolio-panel">
    <p v-if="errorMsg" class="m-0 rounded-[var(--radius-sm)] border border-accent bg-accent-soft p-[var(--space-2)] text-[length:var(--text-sm)] text-accent">
      {{ errorMsg }}
    </p>

    <ShimmerSkeleton
      v-else-if="loading && !data"
      variant="cards"
      :count="4"
      label="正在加载作品集与荣誉档案"
    />

    <template v-else-if="data">
      <!-- 访客模式下展示作者名片 -->
      <div
        v-if="!editable"
        class="flex items-center gap-3 rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]"
      >
        <AppAvatar
          size="md"
          :src="data.owner.hasAvatar ? `/api/platform/avatar/${data.owner.uid}` : null"
          :has-image="data.owner.hasAvatar"
          :name="data.owner.nickname"
        />
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="truncate text-[length:var(--text-md)] font-bold text-ink-1">{{ data.owner.nickname }}</span>
            <AppBadge variant="accent" :label="`Lv${data.owner.level}`" />
          </div>
          <div class="text-[length:var(--text-xs)] text-ink-3 font-[family-name:var(--font-mono)]">
            UID #{{ data.owner.uid }}
          </div>
        </div>
      </div>

      <!-- 1. 赛事荣誉勋章墙 -->
      <section class="space-y-1.5" data-testid="portfolio-medals-section">
        <div class="flex items-center justify-between px-1">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <Award class="size-4 text-accent" />
            <span>赛事荣誉勋章墙（{{ medalSummary.length }}）</span>
          </h3>
        </div>
        <HoloPassCard :disabled="!medalSummary.length" intensity="subtle" class="rounded-[var(--radius-md)]">
          <div class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)]">
            <p v-if="!medalSummary.length" class="m-0 py-3 text-center text-[length:var(--text-xs)] text-ink-3">
              暂无获奖或认证勋章，参赛并在广场分享优秀设计即可点亮。
            </p>
            <div v-else class="grid gap-2 sm:grid-cols-2">
              <div
                v-for="medal in medalSummary"
                :key="medal.code"
                class="flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-2.5"
                :class="medalBadgeClass(medal.tier)"
                :data-testid="`portfolio-medal-${medal.code}`"
              >
                <Trophy class="mt-0.5 size-4 shrink-0 text-accent" />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[length:var(--text-sm)] font-bold">{{ medal.label }}</span>
                    <span class="text-[11px] opacity-80">{{ medal.seasonName }}</span>
                  </div>
                  <p v-if="medal.reason" class="m-0 mt-0.5 text-[length:var(--text-xs)] opacity-85">
                    {{ medal.reason }}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </HoloPassCard>
      </section>

      <!-- 2. 参赛履历 -->
      <section class="space-y-1.5" data-testid="portfolio-contest-history">
        <h3 class="m-0 flex items-center gap-1.5 px-1 text-[length:var(--text-xs)] font-semibold text-ink-2">
          <BookOpen class="size-4 text-accent" />
          <span>参赛履历（{{ data.contestHistory.length }}）</span>
        </h3>
        <div class="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface">
          <p v-if="!data.contestHistory.length" class="m-0 p-[var(--space-2)] text-center text-[length:var(--text-xs)] text-ink-3">
            还没有参加过正式赛事记录
          </p>
          <div
            v-for="(rec, idx) in data.contestHistory"
            :key="idx"
            class="flex flex-wrap items-center justify-between gap-2 px-[var(--space-3)] py-[var(--space-2)]"
          >
            <div>
              <div class="text-[length:var(--text-sm)] font-semibold text-ink-1">{{ rec.seasonName }}</div>
              <div class="text-[length:var(--text-xs)] text-ink-2">
                {{ rec.teamName }} · {{ rec.operator }}
              </div>
            </div>
            <AppBadge variant="neutral" :label="rec.status" />
          </div>
        </div>
      </section>

      <!-- 3. 个人 DIY 武将图鉴 -->
      <section class="space-y-2" data-testid="portfolio-cards-section">
        <div class="flex items-center justify-between px-1">
          <h3 class="m-0 flex items-center gap-1.5 text-[length:var(--text-xs)] font-semibold text-ink-2">
            <Sparkles class="size-4 text-accent" />
            <span>个人 DIY 武将图鉴（{{ data.cards.length }}）</span>
          </h3>
          <AppButton v-if="editable" size="sm" data-testid="portfolio-new-card-btn" @click="openCreateDialog">
            <Plus class="size-4" />
            <span>收录武将卡</span>
          </AppButton>
        </div>

        <div
          v-if="!data.cards.length"
          class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-4)] text-center space-y-2"
        >
          <p class="m-0 text-[length:var(--text-sm)] text-ink-3">
            作品图鉴里还是空的，把得意的三国杀 DIY 武将收纳进来吧。
          </p>
          <AppButton v-if="editable" size="sm" @click="openCreateDialog">新建第一张武将卡</AppButton>
        </div>

        <div v-else class="grid gap-[var(--space-2)] sm:grid-cols-2">
          <article
            v-for="card in data.cards"
            :key="card.id"
            class="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-hairline bg-surface p-[var(--space-2)] shadow-sm"
            :data-testid="`portfolio-card-${card.id}`"
          >
            <div class="space-y-2">
              <div class="flex items-start justify-between gap-2 border-b border-hairline pb-2">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <AppBadge variant="accent" :label="card.faction" />
                    <span class="truncate text-[length:var(--text-md)] font-bold text-ink-1 font-[family-name:var(--font-serif)]">
                      {{ card.title }} · {{ card.generalName }}
                    </span>
                  </div>
                  <div class="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                    <span class="rounded-[var(--radius-sm)] bg-well px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-ink-2">
                      HP {{ card.hp }}
                    </span>
                    <span v-if="card.seasonLabel">{{ card.seasonLabel }}</span>
                    <span v-if="card.tags">· {{ card.tags }}</span>
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2 py-0.5 text-[11px] font-medium text-accent transition-colors hover:border-accent hover:bg-accent-soft"
                    title="带入设计工坊制卡"
                    :data-testid="`portfolio-card-studio-btn-${card.id}`"
                    @click="openCardInStudio(card)"
                  >
                    <PenTool class="size-3" aria-hidden="true" />
                    <span>制卡</span>
                  </button>
                  <template v-if="editable">
                    <button
                      type="button"
                      class="cursor-pointer rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] text-ink-2 hover:bg-subtle hover:text-ink-1"
                      @click="openEditDialog(card)"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      class="inline-flex size-7 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-3 hover:bg-accent-soft hover:text-accent"
                      aria-label="删除作品卡"
                      @click="handleDeleteCard(card.id)"
                    >
                      <Trash2 class="size-3.5" />
                    </button>
                  </template>
                </div>
              </div>

              <button
                v-if="card.imageUrl"
                type="button"
                class="block w-full cursor-pointer overflow-hidden rounded-[var(--radius-sm)] border border-hairline bg-well"
                :data-testid="`portfolio-card-img-btn-${card.id}`"
                @click="previewCardImage(card)"
              >
                <AppMediaImage
                  :src="card.imageUrl"
                  :alt="card.generalName"
                  img-class="max-h-52 w-full object-cover"
                />
              </button>

              <p class="m-0 whitespace-pre-wrap rounded-[var(--radius-sm)] border border-hairline bg-well p-2.5 text-[length:var(--text-xs)] leading-relaxed text-ink-1">
                {{ card.skills }}
              </p>
              <p v-if="card.notes" class="m-0 border-l-2 border-l-accent pl-2 text-[length:var(--text-xs)] text-ink-3">
                设计思路：{{ card.notes }}
              </p>
            </div>
          </article>
        </div>
      </section>
    </template>

    <!-- 新建/编辑武将作品卡弹窗 -->
    <div
      v-if="editorOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-ink-1/45 p-[var(--space-2)]"
      role="dialog"
      aria-modal="true"
      aria-label="编辑 DIY 武将作品卡"
      data-testid="portfolio-card-editor"
      @click.self="editorOpen = false"
    >
      <form
        class="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-lg"
        @submit.prevent="handleSaveCard"
      >
        <div class="flex shrink-0 items-center justify-between border-b border-line px-[var(--space-3)] py-3">
          <h3 class="m-0 text-[length:var(--text-md)] font-bold text-ink-1">
            {{ editingCardId ? '编辑 DIY 武将卡' : '收录新 DIY 武将卡' }}
          </h3>
          <button
            type="button"
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle"
            @click="editorOpen = false"
          >
            <X class="size-4" />
          </button>
        </div>

        <div class="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-[var(--space-3)]">
          <div class="grid gap-2 sm:grid-cols-2">
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">武将称号 *</span>
              <input
                v-model="formTitle"
                type="text"
                maxlength="40"
                placeholder="如：墨刃先驱"
                data-testid="portfolio-input-title"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">武将姓名 *</span>
              <input
                v-model="formGeneralName"
                type="text"
                maxlength="24"
                placeholder="如：SP陆逊"
                data-testid="portfolio-input-name"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>
          </div>

          <div class="grid gap-2 sm:grid-cols-3">
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">势力（支持自定义）</span>
              <input
                v-model="formFaction"
                type="text"
                maxlength="8"
                list="portfolio-faction-list"
                placeholder="魏 / 蜀 / 唐..."
                data-testid="portfolio-input-faction"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
              <datalist id="portfolio-faction-list">
                <option v-for="f in factions" :key="f" :value="f" />
              </datalist>
            </label>
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">体力上限</span>
              <input
                v-model="formHp"
                type="text"
                maxlength="12"
                placeholder="如 3 或 4/4"
                data-testid="portfolio-input-hp"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>
            <label class="block space-y-1">
              <span class="block text-[length:var(--text-xs)] text-ink-2">关联赛事/系列</span>
              <input
                v-model="formSeasonLabel"
                type="text"
                maxlength="60"
                placeholder="第二届 · 三角D行动"
                class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
              />
            </label>
          </div>

          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">技能描述 *</span>
            <textarea
              v-model="formSkills"
              rows="4"
              maxlength="1800"
              placeholder="【技能名】锁定技/出牌阶段限一次……"
              data-testid="portfolio-input-skills"
              class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1"
            />
          </label>

          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">设计思路 / 简评（可选）</span>
            <textarea
              v-model="formNotes"
              rows="2"
              maxlength="800"
              placeholder="简述强度定位、配合体系或修订思路"
              class="w-full rounded-[var(--radius-sm)] border border-line bg-canvas p-2.5 text-[length:var(--text-sm)] text-ink-1"
            />
          </label>

          <label class="block space-y-1">
            <span class="block text-[length:var(--text-xs)] text-ink-2">标签（逗号或空格分隔）</span>
            <input
              v-model="formTags"
              type="text"
              maxlength="120"
              placeholder="过牌 控顶 军争"
              class="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-canvas px-2.5 text-[length:var(--text-sm)] text-ink-1"
            />
          </label>

          <div class="space-y-1.5">
            <input
              ref="fileInputRef"
              type="file"
              accept="image/*"
              class="hidden"
              @change="handlePickImage"
            />
            <div class="flex items-center justify-between">
              <span class="text-[length:var(--text-xs)] text-ink-2">卡图 / 插画（可选）</span>
              <div class="flex items-center gap-1.5">
                <AppButton variant="secondary" size="sm" type="button" @click="fileInputRef?.click()">
                  <ImagePlus class="size-3.5" />
                  <span>上传卡图</span>
                </AppButton>
                <AppButton
                  v-if="formImagePreview"
                  variant="ghost"
                  size="sm"
                  type="button"
                  @click="
                    formImageDataUrl = null;
                    formImagePreview = null;
                  "
                >
                  移除
                </AppButton>
              </div>
            </div>
            <img
              v-if="formImagePreview"
              :src="formImagePreview"
              alt="卡图预览"
              class="max-h-40 rounded-[var(--radius-sm)] border border-line object-contain"
            />
          </div>

          <p v-if="formError" class="m-0 text-[length:var(--text-xs)] text-accent">{{ formError }}</p>
        </div>

        <div class="flex shrink-0 items-center justify-end gap-2 border-t border-line px-[var(--space-3)] py-2.5">
          <AppButton variant="ghost" size="sm" type="button" @click="editorOpen = false">取消</AppButton>
          <AppButton type="submit" size="sm" :loading="saveBusy" data-testid="portfolio-save-card-btn">保存作品</AppButton>
        </div>
      </form>
    </div>
  </div>
</template>
