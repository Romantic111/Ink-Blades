<script setup lang="ts">
import {ref,computed} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
const schema=z.object({seasons:z.array(z.object({id:z.number(),name:z.string()})),added:z.number(),
  rows:z.array(z.object({key:z.string(),name:z.string(),author:z.string(),score:z.number(),exists:z.boolean()}))});
const {send,busy,message}=useTools(schema);
const modal=ref<HTMLDialogElement>(),preview=ref<z.infer<typeof schema>>(),selected=ref<string[]>([]),season=ref<number>(),total=ref(0);
const eligible=computed(()=>preview.value?.rows.filter(r=>!r.exists).map(r=>r.key)??[]);
async function open(keys:string[]){
  if(!keys.length||busy.value)return;
  preview.value=undefined;total.value=keys.length;selected.value=[];
  modal.value?.showModal();
  const result=await send({op:'archiveDesigns',keys});
  if(result){preview.value=result;season.value=result.seasons[0]?.id;selected.value=eligible.value}
}
async function save(){
  if(!selected.value.length||busy.value)return;
  const result=await send({op:'archiveDesigns',keys:selected.value,season:season.value,save:true});
  if(result){
    message.value='已导入 '+result.added+' 篇，跳过 '+(selected.value.length-result.added)+' 篇。可在「多届赛事与档案」查看。';
    preview.value=undefined;
  }
}
defineExpose({open});
</script>
<template>
<dialog ref="modal" class="mx-auto my-auto w-[min(94vw,36rem)] max-h-[85dvh] rounded-xl border border-line bg-canvas p-5 text-ink-1" @cancel="busy && $event.preventDefault()">
  <div class="flex items-center justify-between"><strong>导入荣誉殿堂</strong><button :disabled="busy" @click="modal?.close()">关闭</button></div>
  <p class="my-3" role="status">{{busy?'正在处理…':message}}</p>
  <template v-if="preview">
    <label>收录到 <select v-model="season" class="rounded border border-line bg-canvas p-2 max-w-full" :disabled="busy"><option v-for="s in preview.seasons" :key="s.id" :value="s.id">{{s.name}}</option></select></label>
    <p class="my-3 text-sm text-ink-2">将公开作品、作者和得分。仅收录已结算或已公示的评分稿件。{{total-preview.rows.length}} 篇暂不可导入。</p>
    <div class="max-h-[40dvh] overflow-auto">
      <label v-for="r in preview.rows" :key="r.key" class="flex items-center gap-2 border-b border-line py-3 text-sm">
        <input v-model="selected" type="checkbox" :value="r.key" :disabled="busy||r.exists" />
        <span class="flex-1 break-all">{{r.name}} · {{r.author}}</span><span>{{r.score}} 分 {{r.exists?'已收录':''}}</span>
      </label>
    </div>
    <div class="mt-4 flex justify-between items-center">
      <button :disabled="busy" @click="selected=selected.length===eligible.length?[]:eligible">{{selected.length===eligible.length?'取消全选':'全选'}}</button>
      <button class="rounded-lg bg-accent px-4 py-2 text-accent-ink disabled:opacity-50" :disabled="busy||!selected.length" @click="save">确认导入 {{selected.length}} 篇</button>
    </div>
  </template>
</dialog>
</template>
