<script setup lang="ts">
import {ref,reactive} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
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
<button class="text-sm px-3 py-2 text-accent" @click="modal?.showModal();load()">赛事审核</button>
<dialog ref="modal" class="m-auto w-[min(94vw,680px)] max-h-[85dvh] overflow-y-auto rounded-xl bg-surface text-ink-1 p-5">
<div class="flex justify-between items-center"><b>赛事审核 · {{rows.length}}</b><button @click="load()">刷新</button><button @click="modal?.close()">关闭</button></div>
<p class="py-3 text-accent" role="status">{{busy?'加载中…':message||(!rows.length?'暂无待审赛事':'')}}</p>
<article v-for="r in rows" :key="r.id" class="border-t border-line py-4 break-all space-y-2">
<b>{{r.spec.title}} · {{r.spec.cfg.format==='single'?'单技能':'完整武将'}}</b>
<p>发起人 {{r.nickname}} #{{r.uid}} · 满分 {{r.spec.max}}</p>
<p>北京时间 {{new Date(r.spec.deadline).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}} 截止</p>
<p>评委 UID {{r.spec.cfg.panel.join('、')||'暂未设置'}}</p>
<p class="whitespace-pre-wrap">{{r.spec.rules}}</p><p class="whitespace-pre-wrap">{{r.spec.cfg.raw}}</p>
<div class="flex flex-wrap gap-3"><input class="min-w-0 bg-canvas p-2 flex-1" v-model="reasons[r.id]" maxlength="300" placeholder="退回时请说明原因"/><button :disabled="busy||!reasons[r.id]?.trim()" @click="load(r.id)">退回</button><button class="text-accent" :disabled="busy" @click="load(r.id,true)">通过并发布</button></div>
</article></dialog>
</template>
