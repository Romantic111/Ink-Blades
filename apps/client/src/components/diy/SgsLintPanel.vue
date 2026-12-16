<script setup lang="ts">
/**
 * 三国杀 DIY 用语体检与撞名查重折叠面板（轻量内嵌至发帖、三角D与自定义赛表单）
 */
import { computed, ref } from 'vue';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Info, Search, Sparkles } from 'lucide-vue-next';
import { platformApi } from '@/api/client';
import type { DiyCheckResponse } from '@/api/schemas';
import { useProfileModalStore } from '@/stores/profileModal';
import {
  applySafeSgsFixes,
  extractCheckTerms,
  lintSgsText,
  parseSgsSkills,
} from '@/utils/sgsLinter';

const props = withDefaults(
  defineProps<{
    text: string;
    title?: string;
    compact?: boolean;
  }>(),
  {
    title: '',
    compact: false,
  }
);

const emit = defineEmits<{
  applyFix: [fixedText: string];
}>();

const profileModal = useProfileModalStore();
const expanded = ref(false);
const checking = ref(false);
const checkError = ref('');
const checkResult = ref<DiyCheckResponse | null>(null);
const fixFeedback = ref('');

const parsedSkills = computed(() => parseSgsSkills(props.text));
const issues = computed(() => lintSgsText(props.text));
const fixableCount = computed(() => issues.value.filter((i) => i.fixable).length);
const warnCount = computed(() => issues.value.filter((i) => i.severity === 'warn').length);
const checkTerms = computed(() => extractCheckTerms(props.title, props.text));

function handleApplyFix(): void {
  const { text: nextText, fixedCount } = applySafeSgsFixes(props.text);
  if (fixedCount > 0 && nextText !== props.text) {
    emit('applyFix', nextText);
    fixFeedback.value = `已规范 ${fixedCount} 处用语`;
    window.setTimeout(() => {
      fixFeedback.value = '';
    }, 2200);
  }
}

async function handleCheckDuplicate(): Promise<void> {
  if (checking.value) return;
  const terms = checkTerms.value;
  if (!terms.length) {
    expanded.value = true;
    checkError.value = '请先输入武将名或【技能名】后再查重。';
    return;
  }
  expanded.value = true;
  checking.value = true;
  checkError.value = '';
  try {
    checkResult.value = await platformApi.checkDiyDuplicate(terms);
  } catch (err) {
    checkError.value = err instanceof Error ? err.message : '查重检索失败。';
  } finally {
    checking.value = false;
  }
}
</script>

<template>
  <div
    class="rounded-[var(--radius-sm)] border border-hairline bg-well/60 text-[length:var(--text-xs)] text-ink-2"
    data-testid="sgs-lint-panel"
  >
    <!-- 折叠摘要栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-2"
      :class="compact ? 'px-2.5 py-1.5' : 'px-3 py-2'"
    >
      <button
        type="button"
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left hover:text-ink-1"
        @click="expanded = !expanded"
      >
        <AlertTriangle v-if="warnCount > 0" class="size-3.5 shrink-0 text-[var(--profile-amber)]" />
        <CheckCircle2 v-else class="size-3.5 shrink-0 text-[var(--profile-jade)]" />
        <span class="truncate font-medium text-ink-1">用语体检</span>
        <span class="truncate text-ink-3">
          · 识别 {{ parsedSkills.length }} 技能
          <template v-if="issues.length">
            · {{ issues.length }} 条建议
          </template>
          <template v-else-if="text.trim()">
            · 用语规范
          </template>
        </span>
        <span v-if="fixFeedback" class="shrink-0 font-medium text-[var(--profile-jade)]">
          {{ fixFeedback }}
        </span>
        <ChevronUp v-if="expanded" class="size-3.5 shrink-0 text-ink-3" />
        <ChevronDown v-else class="size-3.5 shrink-0 text-ink-3" />
      </button>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          v-if="fixableCount > 0"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-accent/40 bg-accent-soft px-2 py-0.5 font-medium text-accent transition-colors hover:bg-accent hover:text-accent-ink"
          data-testid="sgs-lint-autofix"
          @click="handleApplyFix"
        >
          <Sparkles class="size-3" />
          <span>一键修正 ({{ fixableCount }})</span>
        </button>

        <button
          type="button"
          :disabled="checking"
          class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-hairline bg-surface px-2 py-0.5 font-medium text-ink-1 transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50"
          data-testid="sgs-lint-dup-check"
          @click="handleCheckDuplicate"
        >
          <Search class="size-3" />
          <span>{{ checking ? '检索中...' : '撞名查重' }}</span>
        </button>
      </div>
    </div>

    <!-- 展开详情区：技能识别预览 + 体检建议 + 查重命中 -->
    <div
      v-if="expanded"
      class="space-y-2 border-t border-hairline bg-surface/60"
      :class="compact ? 'px-2.5 py-2' : 'px-3 py-2.5'"
    >
      <div v-if="parsedSkills.length" class="flex flex-wrap items-center gap-1">
        <span class="text-ink-3">已解析技能：</span>
        <span
          v-for="s in parsedSkills"
          :key="s.name"
          class="rounded-[var(--radius-sm)] border border-hairline bg-well px-1.5 py-0.5 font-medium text-ink-1"
        >
          【{{ s.name }}】
        </span>
      </div>

      <ul v-if="issues.length" class="m-0 list-none space-y-1 p-0">
        <li
          v-for="issue in issues"
          :key="issue.id"
          class="flex items-start gap-1.5 leading-relaxed"
        >
          <AlertTriangle
            v-if="issue.severity === 'warn'"
            class="mt-0.5 size-3.5 shrink-0 text-[var(--profile-amber)]"
          />
          <Info v-else class="mt-0.5 size-3.5 shrink-0 text-ink-3" />
          <span class="text-ink-1">
            {{ issue.message }}
            <span v-if="issue.suggestion" class="text-ink-3">（{{ issue.suggestion }}）</span>
          </span>
        </li>
      </ul>
      <p v-else class="m-0 text-ink-3">
        {{ text.trim() ? '当前文本未检出常见用语歧义。' : '输入技能文本（如【技能名】描述）即可实时体检用语。' }}
      </p>

      <!-- 撞名查重结果 -->
      <div v-if="checkError" class="text-accent">{{ checkError }}</div>
      <div v-else-if="checkResult" class="space-y-1.5 border-t border-hairline pt-2" data-testid="sgs-dup-results">
        <div class="flex items-center justify-between text-ink-3">
          <span>查重词条：{{ checkResult.terms.join('、') || '无' }}</span>
          <span>共命中 {{ checkResult.totalMatches }} 条</span>
        </div>

        <p v-if="!checkResult.totalMatches" class="m-0 font-medium text-[var(--profile-jade)]">
          未发现官方武将/技能或站内已公开作品撞名。
        </p>

        <div v-if="checkResult.matches.official.length" class="flex flex-wrap items-center gap-1">
          <span class="font-medium text-ink-1">官方词典：</span>
          <span
            v-for="o in checkResult.matches.official"
            :key="`${o.kind}-${o.name}`"
            class="rounded-[var(--radius-sm)] border border-hairline bg-well px-1.5 py-0.5 text-ink-1"
          >
            {{ o.kind === 'general' ? '武将' : '技能' }} · {{ o.name }}
          </span>
        </div>

        <div v-if="checkResult.matches.archive.length" class="space-y-0.5">
          <div class="font-medium text-ink-1">荣誉殿堂：</div>
          <div v-for="a in checkResult.matches.archive" :key="`arch-${a.id}`" class="flex flex-wrap items-center gap-1 text-ink-2">
            <span>《{{ a.title }}》</span>
            <span class="text-ink-3">· {{ a.seasonName }}</span>
            <button
              v-if="a.authorUid"
              type="button"
              class="cursor-pointer text-accent hover:underline"
              @click="profileModal.open(a.authorUid)"
            >
              {{ a.author }}
            </button>
            <span v-else class="text-ink-3">{{ a.author }}</span>
          </div>
        </div>

        <div v-if="checkResult.matches.library.length" class="space-y-0.5">
          <div class="font-medium text-ink-1">设计库：</div>
          <div v-for="l in checkResult.matches.library" :key="`lib-${l.id}`" class="flex flex-wrap items-center gap-1 text-ink-2">
            <span>{{ l.title }}</span>
            <button
              v-if="l.ownerUid"
              type="button"
              class="cursor-pointer text-accent hover:underline"
              @click="profileModal.open(l.ownerUid)"
            >
              by {{ l.author || `#${l.ownerUid}` }}
            </button>
          </div>
        </div>

        <div v-if="checkResult.matches.portfolio.length" class="space-y-0.5">
          <div class="font-medium text-ink-1">作品集：</div>
          <div v-for="p in checkResult.matches.portfolio" :key="`port-${p.id}`" class="flex flex-wrap items-center gap-1 text-ink-2">
            <span>{{ p.faction ? `[${p.faction}] ` : '' }}{{ p.title }}</span>
            <button
              v-if="p.authorUid"
              type="button"
              class="cursor-pointer text-accent hover:underline"
              @click="profileModal.open(p.authorUid)"
            >
              by {{ p.author }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
