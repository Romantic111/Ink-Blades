<script setup lang="ts">
import {computed,ref,onMounted,onUnmounted} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
const props=defineProps<{expanded?:boolean}>();
const round=z.object({id:z.number(),match:z.number(),stage:z.number()});
const schema=z.object({rounds:round.array(),row:round.extend({created:z.number().nullable(),report:z.string().nullable()}).optional(),admin:z.boolean(),
  players:z.array(z.object({name:z.string(),team:z.string(),previous:z.string(),cell:z.string(),income:z.number(),hits:z.number(),combat:z.number(),eliminated:z.number().nullable(),withdrawn:z.number().nullable()}))});
const {busy,send,message}=useTools(schema);
const data=ref<z.infer<typeof schema>>(),selected=ref(''),open=ref(false),follow=ref(true);
const cells=Array.from({length:99},(_,i)=>String.fromCharCode(65+i%11)+(Math.floor(i/11)+1));
const players=computed(()=>data.value?.players||[]);
const board=computed(()=>cells.map(cell=>({cell,occupants:players.value.filter(p=>p.cell===cell)})));
const stages=computed(()=>data.value?.rounds.filter(r=>r.match===data.value?.row?.match).sort((a,b)=>a.stage-b.stage)||[]);
const leader=computed(()=>[...players.value].sort((a,b)=>b.income-a.income)[0]);
function toggle(e:Event){
  open.value=(e.target as HTMLDetailsElement).open;
  if(open.value)void load();
}
async function load(id?:number,report=false){
  if(busy.value)return;
  follow.value=!id;
  const res=await send({op:report?'report':'watch',round:id});
  if(res){data.value=res;selected.value=''}
}
const timer=setInterval(()=>{if(open.value&&follow.value&&!document.hidden)void load()},30000);
onMounted(()=>{if(props.expanded){open.value=true;void load()}});
onUnmounted(()=>clearInterval(timer));
</script>
<template>
<component :is="expanded ? 'section' : 'details'" class="tools" @toggle="!expanded && toggle($event)">
  <div v-if="expanded" class="mb-2 flex flex-wrap items-center justify-between gap-2">
    <strong class="text-[length:var(--text-md)] text-ink-1">观战大厅 · 地图回放与战报</strong>
  </div>
  <summary v-else>观战大厅 · 地图回放与战报</summary>
  <div class="line">
    <button :class="{active:follow}" :disabled="busy" @click="load()">追踪最新</button>
    <select v-if="data?.row" :disabled="busy" :value="data.row.id" aria-label="回放场次" @change="load(Number(($event.target as HTMLSelectElement).value))">
      <option v-for="r in data.rounds" :key="r.id" :value="r.id">第 {{r.match}} 局 · 第 {{r.stage}} 轮</option>
    </select>
    <small>仅公开已结算战况 · 追踪时每 30 秒刷新</small>
  </div>
  <p role="status">{{busy?'加载中…':message}}</p>
  <template v-if="data?.row">
    <div class="line"><button v-for="r in stages" :key="r.id" :disabled="busy" :class="{active:r.id===data.row.id}" @click="load(r.id)">第 {{r.stage}} 轮</button></div>
    <article v-if="leader">
      <strong>本轮战报</strong>
      <p>共 {{players.length}} 名行动记录选手，{{players.reduce((n,p)=>n+p.hits,0)}} 次击倒，{{players.filter(p=>p.eliminated).length}} 人淘汰。净收益最高为 {{leader.name}}（{{leader.income}} w）。</p>
      <p v-if="data.row.report">AI 战报 · {{data.row.report}}</p>
      <button v-else-if="data.admin && data.row.created" :disabled="busy" @click="load(data.row.id,true)">生成并公开 AI 战报 · 使用匿名数据</button>
    </article>
    <div class="grid gap-4 md:grid-cols-2">
      <div>
        <div class="grid grid-cols-[repeat(11,minmax(0,1fr))] gap-0.5">
          <button v-for="b in board" :key="b.cell" :title="b.occupants.map(p=>p.name).join('、')" :disabled="!b.occupants.length"
            :class="{active:selected===b.cell}" :style="{padding:'4px 0',fontSize:'11px'}" @click="selected=selected===b.cell?'':b.cell">
            {{b.cell}}<strong class="block text-accent">{{b.occupants.length||'·'}}</strong>
          </button>
        </div>
        <small>格内数字为人数，点击查看，再点取消筛选。</small>
      </div>
      <div class="max-h-96 overflow-y-auto">
        <article v-for="(p,i) in players" v-show="!selected||p.cell===selected" :key="i">
          <strong>{{i+1}} · {{p.name}}</strong> · {{p.team}}
          <div>{{p.previous||'起点'}} → {{p.cell}} · {{p.income>0?'+':''}}{{p.income}} w
            {{p.combat?' · 参战':''}}{{p.hits?' · 击倒 '+p.hits:''}}{{p.eliminated?' · 淘汰':p.withdrawn?' · 撤离':''}}</div>
        </article>
      </div>
    </div>
  </template>
  <p v-else-if="!busy">暂无已结算轮次</p>
</component>
</template>
<style scoped>
.tools{padding:var(--space-3);border:1px solid var(--hairline);border-radius:var(--radius-md);background:var(--surface);color:var(--ink-1);font-size:var(--text-sm);overflow-wrap:anywhere}
.tools summary{font-weight:700;cursor:pointer}
.tools .line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0}
.tools :is(button,select,input,textarea){min-width:0;max-width:100%;background:var(--well);color:inherit;border:1px solid var(--hairline);border-radius:var(--radius-sm);padding:8px 12px}
.tools :is(button,select){cursor:pointer}
.tools button:hover,.tools button.active{color:var(--accent);border-color:var(--accent)}
.tools button:disabled{opacity:.5;cursor:default}
.tools textarea{width:100%;display:block;margin:8px 0}
.tools small{color:var(--ink-2)}
.tools article{padding:12px 0;border-top:1px solid var(--hairline)}
.tools p{white-space:pre-wrap;margin:8px 0}
.tools progress{accent-color:var(--accent);max-width:100%}
</style>
