<script setup lang="ts">
import {ref,reactive} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
import ShimmerSkeleton from '@/components/motion/ShimmerSkeleton.vue';
const schema=z.object({requests:z.array(z.object({id:z.number(),uid:z.number(),nickname:z.string(),spec:z.any()}))});
const {send,message,busy}=useTools(schema);
const rows=ref<z.infer<typeof schema>['requests']>([]),reasons=reactive<Record<number,string>>({}),modal=ref<HTMLDialogElement>();
async function load(id?:number,approve=false){
 if(busy.value)return;
 if(id&&approve&&!window.confirm('审核通过后立即公开并开放投稿，确定通过？'))return;
 const res=await send(id?{op:'decide',request:id,approve,reason:reasons[id]||''}:{op:'queue'},id?'已处理':'');
 if(res)rows.value=res.requests;
}
</script>
<template>
<button
  type="button"
  class="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-accent/50 bg-accent-soft px-2.5 text-[length:var(--text-xs)] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink"
  @click="modal?.showModal();load()"
>
  赛事审核
</button>
<dialog ref="modal" aria-labelledby="event-queue-title" closedby="any" class="m-auto w-[min(94vw,680px)] max-h-[85dvh] overflow-y-auto rounded-[var(--radius-md)] border border-hairline bg-surface p-5 text-ink-1 shadow-lg">
<div class="flex justify-between items-center"><h2 id="event-queue-title" class="m-0 text-[length:var(--text-md)] font-bold">赛事审核 · {{rows.length}}</h2><div class="flex items-center gap-2"><button type="button" class="cursor-pointer rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] hover:border-accent" @click="load()">刷新</button><button type="button" class="cursor-pointer rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 py-1 text-[length:var(--text-xs)] hover:border-accent" @click="modal?.close()">关闭</button></div></div>
<ShimmerSkeleton v-if="busy && !rows.length" variant="rows" :count="3" compact label="正在加载待审赛事" />
<p v-else-if="message || !rows.length" class="py-3 text-accent" role="status">{{message||'暂无待审赛事'}}</p>
<article v-for="r in rows" :key="r.id" class="border-t border-line py-4 break-all space-y-2">
<b>{{r.spec.title}} · {{r.spec.cfg.format==='single'?'单技能':'完整武将'}}</b>
<p>发起人 {{r.nickname}} #{{r.uid}} · 满分 {{r.spec.max}}</p>
<p>北京时间 {{new Date(r.spec.deadline).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}} 截止</p>
<p>评委 UID {{r.spec.cfg.panel.join('、')||'暂未设置'}}</p>
<p class="whitespace-pre-wrap">{{r.spec.rules}}</p><p class="whitespace-pre-wrap">{{r.spec.cfg.raw}}</p>
<div class="flex flex-wrap gap-3"><input class="min-w-0 bg-canvas p-2 flex-1" v-model="reasons[r.id]" maxlength="300" placeholder="退回时请说明原因"/><button :disabled="busy||!reasons[r.id]?.trim()" @click="load(r.id)">退回</button><button class="text-accent" :disabled="busy" @click="load(r.id,true)">通过并发布</button></div>
</article></dialog>
</template>
