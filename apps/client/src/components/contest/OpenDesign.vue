<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { z } from 'zod';
import { apiRequest } from '@/adapters/http';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { clearWorkbenchDraft, loadWorkbenchDraft, saveWorkbenchDraft } from '@/utils/workbenchDrafts';

defineProps<{ admin: boolean }>();
const authStore = useAuthStore();
const draftUid = () => authStore.user?.uid ?? null;
const draftKey = (round: number) => `round:${round}`;
const topic = z.object({ rarity: z.string(), prompt: z.string() });
const work = z.object({ prompt: z.string(), body: z.string() });
const schema = z.object({
  now: z.number(), round: z.number(), began: z.boolean(), opens: z.number(), closes: z.number(),
  question: topic.extend({ revision: z.number() }).nullable(), bank: z.array(topic),
  mine: work.nullable(), count: z.number(),
});
const archive = z.object({ entries: z.array(work.extend({ nickname: z.string(), updated: z.number() })) });
const state = ref<z.infer<typeof schema>>();
const entries = ref<z.infer<typeof archive>['entries']>();
const draft = ref('');
const hasLocalDraft = ref(false);
const choice = ref('');
const busy = ref(false);
const message = ref('');
const selected = ref(1);
const page = ref(0);
const time = (ms: number) => new Date(ms).toLocaleString('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

watch(draft, (value) => {
  const s = state.value;
  if (!s || !s.began || !s.question) return;
  const savedBody = s.mine?.body ?? '';
  if (value === savedBody) {
    clearWorkbenchDraft('open-design', draftUid(), draftKey(s.round));
    hasLocalDraft.value = false;
  } else {
    saveWorkbenchDraft('open-design', draftUid(), draftKey(s.round), value);
    hasLocalDraft.value = true;
  }
});

let timer: ReturnType<typeof setTimeout> | undefined;
let active = true;
function refreshAtBoundary() {
  if (!active) return;
  if (busy.value) timer = setTimeout(refreshAtBoundary, 1000);
  else void run('load');
}
onUnmounted(() => {
  active = false;
  clearTimeout(timer);
});

async function run(action: 'load' | 'set' | 'submit' | 'list', index = 0) {
  if (busy.value) return;
  busy.value = true;
  message.value = '';
  try {
    if (action === 'list') {
      const result = await apiRequest('/review/api/designEntries?round=' + selected.value + '&page=' + index, { schema: archive });
      entries.value = result.entries;
      page.value = index;
      return;
    }
    const old = state.value;
    const next = await apiRequest(action === 'load' ? '/review/api/openDesign' : '/review/api/saveDesign', {
      schema, method: action === 'load' ? 'GET' : 'POST',
      body: action === 'load' ? undefined : {
        action, round: old?.round, revision: old?.question?.revision ?? 0,
        ...(action === 'set' ? { prompt: choice.value } : { body: draft.value }),
      },
    });
    const savedDraft = loadWorkbenchDraft<string>('open-design', draftUid(), draftKey(next.round));
    if (action === 'submit') {
      clearWorkbenchDraft('open-design', draftUid(), draftKey(next.round));
      hasLocalDraft.value = false;
      draft.value = next.mine?.body ?? '';
    } else if (!old) {
      if (savedDraft !== undefined && savedDraft !== (next.mine?.body ?? '')) {
        draft.value = savedDraft;
        hasLocalDraft.value = true;
      } else {
        draft.value = next.mine?.body ?? '';
        hasLocalDraft.value = false;
      }
    } else if (draft.value === (old.mine?.body ?? '')) {
      draft.value = savedDraft !== undefined ? savedDraft : (next.mine?.body ?? '');
      hasLocalDraft.value = savedDraft !== undefined && savedDraft !== (next.mine?.body ?? '');
    } else if (old.round !== next.round || old.question?.revision !== next.question?.revision) {
      message.value = '题目已更新，已保留输入内容，请核对后再提交。';
    }
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(refreshAtBoundary, Math.max(1000, (next.began ? next.closes : next.opens) - next.now + 300));
    state.value = next;
    choice.value = next.question?.prompt ?? '';
    selected.value = next.round;
    entries.value = undefined;
    if (action === 'submit') message.value = '投稿成功，截止前可修改。';
    if (action === 'set') message.value = '本轮题目已更新。';
  } catch (error) {
    message.value = error instanceof Error ? error.message : '请求失败，请重试。';
  } finally {
    busy.value = false;
  }
}
onMounted(() => run('load'));
</script>

<template>
  <section class="min-w-0 space-y-3 rounded-[var(--radius-md)] border border-line bg-surface p-3 text-sm text-ink-1 [overflow-wrap:anywhere]">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="mr-auto font-bold">跨局大比 <span v-if="state">· 第 {{ state.round }} 轮</span></h3>
      <span v-if="state" class="text-ink-2">{{ state.count }} 人已投稿</span>
      <AppButton variant="secondary" size="sm" :disabled="busy" @click="run('load')">刷新</AppButton>
    </div>
    <p class="text-ink-2">每三天随机抽一道金题或红题。所有登录用户均可参加，不投稿无惩罚，不影响正赛。</p>
    <template v-if="state">
      <p>北京时间 {{ time(state.opens) }} 至 {{ time(state.closes) }} · {{ state.began ? '投稿中' : '尚未开始' }}</p>
      <p v-if="state.question" class="whitespace-pre-wrap font-semibold">{{ state.question.rarity }}题 · {{ state.question.prompt }}</p>
      <p v-else>{{ state.began ? '暂无可用题目，请主办补充题库。' : '开赛后公布题目。' }}</p>
      <details v-if="state.began && state.question" :open="hasLocalDraft">
        <summary class="cursor-pointer py-2 font-semibold text-accent">{{ state.mine ? '查看或修改我的投稿' : hasLocalDraft ? '继续编辑已暂存草稿' : '我要投稿' }}</summary>
        <p v-if="state.mine && state.mine.prompt !== state.question.prompt">你的稿件仍对应原题「{{ state.mine.prompt }}」。重新提交将覆盖原稿并改投当前题目。</p>
        <textarea v-model="draft" :disabled="busy" rows="7" maxlength="12000" aria-label="跨局大比作品" placeholder="填写作品名称、技能和设计说明" class="my-2 w-full rounded-md border border-line bg-surface p-3 text-base" />
        <div class="flex items-center justify-between">
          <span>{{ draft.length }} / 12000</span>
          <AppButton :disabled="busy || !draft.trim()" @click="run('submit')">{{ state.mine ? '更新投稿' : '提交作品' }}</AppButton>
        </div>
      </details>
      <details v-if="admin" class="space-y-2 border-t border-line">
        <summary class="cursor-pointer py-2 font-semibold">主办管理 · 改题与查稿</summary>
        <select v-model="choice" aria-label="选择金题或红题" class="w-full border border-line bg-surface p-2">
          <option disabled value="">选择题目</option>
          <option v-for="item in state.bank" :key="item.prompt" :value="item.prompt">{{ item.rarity }} · {{ item.prompt }}</option>
        </select>
        <p>{{ choice }}</p>
        <p>仅更换本轮题目，已交作品保留原题。</p>
        <AppButton :disabled="busy || !choice || choice === state.question?.prompt" @click="run('set')">确认使用此题</AppButton>
        <div class="flex flex-wrap items-center gap-2">
          <select v-model="selected" :disabled="busy" aria-label="查稿轮次" class="bg-surface p-2" @change="entries = undefined">
            <option v-for="n in state.round" :key="n" :value="n">第 {{ n }} 轮</option>
          </select>
          <AppButton :disabled="busy" @click="run('list')">查看投稿</AppButton>
        </div>
        <p v-if="entries?.length === 0">本轮暂无投稿。</p>
        <article v-for="(entry,i) in entries?.slice(0,10)" :key="i" class="border-t border-line py-2">
          <strong>{{ entry.nickname }} · {{ time(entry.updated) }}</strong>
          <p class="text-ink-2">{{ entry.prompt }}</p>
          <p class="whitespace-pre-wrap">{{ entry.body }}</p>
        </article>
        <AppButton v-if="entries && page" :disabled="busy" @click="run('list', page-1)">上一页</AppButton>
        <AppButton v-if="entries && entries.length > 10" :disabled="busy" @click="run('list', page+1)">下一页</AppButton>
      </details>
    </template>
    <p v-if="message" role="status" class="text-accent">{{ message }}</p>
  </section>
</template>
