<script setup lang="ts">
import {ref} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
const ids=defineModel<number[]>({required:true});
const props=defineProps<{names?:{uid:number;nickname:string}[]}>();
const term=ref(''),names=ref<Record<number,string>>({}),hits=ref<{uid:number;nickname:string}[]>([]);
const {send,busy,message}=useTools(z.object({people:z.array(z.object({uid:z.number(),nickname:z.string()}))}));
async function search(){
 if(!term.value.trim()||busy.value)return;
 const result=await send({op:'findJudges',term:term.value.trim()});
 hits.value=result?.people||[];
 if(result&&!hits.value.length)message.value='没有找到用户';
 for(const p of hits.value)names.value[p.uid]=p.nickname;
}
</script>
<template>
<div class="picker">
  <strong>本场评委 · {{ids.length}} 人</strong>
  <p>评委不能参加本场投稿。可先留空，开赛后再设置。</p>
  <div class="flex flex-wrap gap-2">
    <button v-for="id in ids" :key="id" type="button" @click="ids=ids.filter(x=>x!==id)">{{names[id]||props.names?.find(x=>x.uid===id)?.nickname}} #{{id}} ×</button>
  </div>
  <div class="flex flex-wrap gap-2 mt-2"><input v-model="term" placeholder="搜索昵称或 UID" maxlength="40" @keydown.enter.prevent="search"/><button type="button" :disabled="busy" @click="search">搜索</button></div>
  <p role="status">{{message}}</p>
  <button type="button" v-for="p in hits" :key="p.uid" :disabled="ids.includes(p.uid)" @click="ids=[...ids,p.uid];hits=[];term=''">＋ {{p.nickname}} #{{p.uid}}</button>
</div>
</template>
<style scoped>
.picker{margin:14px 0;min-width:0}
p{color:var(--ink-2);margin:6px 0}
button,input{max-width:100%;min-width:0;border:1px solid var(--hairline);border-radius:var(--radius-sm);padding:8px;background:var(--well);color:inherit}
button{cursor:pointer;color:var(--accent)}
button:disabled{opacity:.5}
</style>
