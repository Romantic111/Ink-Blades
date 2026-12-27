<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { z } from 'zod';
import { useTools } from '@/api/tools';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';

const item = z.object({
  title:z.string(), category:z.string(), event:z.string(), status:z.string(),
  prompt:z.string().nullish(), body:z.string(), time:z.number().nullish()
});
const { send, busy, message } = useTools(z.object({items:z.array(item)}));
const entries = ref<z.infer<typeof item>[]>([]);
const query = ref('');
const category = ref('');
const matches = computed(()=>{
  const term=query.value.trim().toLowerCase();
  return entries.value.filter(row=>(!category.value || row.category===category.value) &&
    (!term || [row.title,row.category,row.event,row.prompt,row.body,row.status].join(' ').toLowerCase().includes(term)));
});
async function load(){
  const result=await send({op:'mySubmissions'});
  if(result) entries.value=result.items;
}
onMounted(load);
</script>

<template>
  <section class="space-y-3 text-sm text-ink-1">
    <div class="flex flex-wrap items-center gap-2">
      <input v-model="query" type="search" aria-label="搜索我的投稿" placeholder="搜比赛、武将、题目或技能"
        class="min-w-0 flex-auto rounded-lg border border-line bg-well px-3 py-2" />
      <select v-model="category" aria-label="作品来源" class="rounded-lg border border-line bg-well p-2">
        <option value="">全部来源</option>
        <option>三角D</option><option>自定义设计赛</option><option>荣誉殿堂</option>
      </select>
      <button class="text-accent" :disabled="busy" @click="load">{{busy?'加载中…':'刷新'}}</button>
    </div>
    <p class="text-ink-2">仅本人可查看此列表 · 共 {{matches.length}} 条</p>
    <p v-if="message" role="alert" class="text-accent">{{message}}</p>
    <ShimmerSkeleton v-else-if="busy && !entries.length" variant="rows" :count="4" label="正在加载我的投稿" />
    <p v-else-if="!busy && !matches.length" class="py-8 text-center text-ink-2">
      {{entries.length?'没有符合条件的投稿':'还没有找到与当前账号关联的稿件'}}
    </p>
    <details v-for="row in matches" :key="entries.indexOf(row)" class="rounded-xl border border-line bg-surface p-4">
      <summary class="cursor-pointer break-words">
        <strong>{{row.title}}</strong>
        <span class="ml-2 text-xs text-accent">{{row.status}}</span>
        <div class="mt-1 text-xs text-ink-2">{{row.category}} · {{row.event}}
          <span v-if="row.time"> · {{new Date(row.time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}}（北京）</span>
        </div>
      </summary>
      <p v-if="row.prompt" class="mt-3 whitespace-pre-wrap break-words rounded-lg bg-well p-3 text-ink-2">{{row.prompt}}</p>
      <div class="mt-3 whitespace-pre-wrap break-words leading-7">{{row.body}}</div>
    </details>
  </section>
</template>
