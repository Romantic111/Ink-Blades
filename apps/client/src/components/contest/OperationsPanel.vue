<script setup lang="ts">
import {ref,watch,computed,onUnmounted} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
const props=defineProps<{match:number}>();
const emit=defineEmits<{refresh:[]}>();
const phases:Record<string,string>={waiting:'未开赛',move:'选格',submission:'投稿',review:'阅卷',settled:'已结算',finished:'已结束'};
const schema=z.object({
  merge:z.object({
    state:z.string(),reason:z.string().optional(),waiting:z.number().array().optional(),undo:z.boolean().optional(),
    groups:z.array(z.object({name:z.string(),sources:z.number().array(),teams:z.number(),players:z.number(),down:z.number(),collisions:z.string().array()}))
  }).optional(),
  reminderOverview:z.array(z.object({
    match:z.number(),round:z.number(),phase:z.string(),names:z.string().array(),wait:z.number()
  })).optional(),
  judgeOverview:z.array(z.object({name:z.string(),done:z.number(),total:z.number(),parts:z.array(z.object({
    match:z.number(),round:z.number(),phase:z.string(),done:z.number(),total:z.number()
  }))})).optional(),
  round:z.number().optional(),phase:z.string().optional(),last:z.number().optional(),
  players:z.array(z.object({uid:z.number(),nickname:z.string(),team:z.string(),cash:z.number()})).optional(),
  pending:z.string().array().optional(),judges:z.array(z.object({name:z.string(),done:z.number(),total:z.number()})).optional(),
  logs:z.array(z.object({id:z.number(),actor:z.string(),event:z.string(),detail:z.string(),created:z.number(),round:z.number().nullable()}))
});
const data=ref<z.infer<typeof schema>>(),uid=ref(0),delta=ref<number>(),reason=ref(''),expanded=ref(false);
const {busy,message,send}=useTools(schema);
const ready=computed(()=>data.value?.reminderOverview?.filter(row=>row.names.length&&!row.wait)??[]);
const count=computed(()=>ready.value.reduce((sum,row)=>sum+row.names.length,0));
const chosen=computed(()=>data.value?.players?.find(p=>p.uid===uid.value));
const names:Record<string,string>={gameStart:'开赛 / 补队',gameDeadline:'选格截止',setSubmissionDeadline:'投稿截止',lock:'锁稿',gameSettle:'手动结算',gameNext:'推进轮次',gamePublish:'公示成绩',gameHeartMark:'非洲之心标记',saveQuestionBank:'更新题库',manualScores:'主办评分',proxySubmit:'代投与恢复弃权',grantSubmissionEdit:'增加投稿次数',cancelContestTeam:'取消队伍',organizerAddMember:'补录成员'};
function describe(raw:string){
  const render=(v:unknown):string=>{
    if(v==null)return '无';
    if(Array.isArray(v))return v.map(render).join('、')||'无';
    if(typeof v==='object')return Object.entries(v).map(([k,x])=>k+' '+render(x)).join(' · ');
    if(typeof v==='number'&&v>1000000000000)return new Date(v).toLocaleString();
    if(typeof v==='boolean')return v?'开启':'关闭';
    return String(v);
  };
  return Object.entries(JSON.parse(raw)).map(([k,v])=>k+' '+(Array.isArray(v)&&v.length===2?v.map(render).join(' → '):render(v))).join(' / ');
}
const matchName=(m:number)=>data.value?.merge?.state==='merged'&&[6,7].includes(m)?(m===6?'A 局':'B 局'):'第'+m+'局';
const label=(r:number)=>matchName(Math.ceil(r/30))+' · 第'+((r-1)%30+1)+'轮';
const dialog=ref<HTMLDialogElement>(),prompt=ref('');
let pending:Record<string,unknown>|undefined;
function toggle(e:Event){
  expanded.value=(e.target as HTMLDetailsElement).open;
  if(expanded.value)void refresh();
}
async function refresh(){
  const result=await send({op:'manage',match:props.match});
  if(result)data.value=result;
}
function confirmAction(op:string){
  const p=chosen.value,r=data.value;
  if(r?.merge&&['hold','unhold','merge','undoMerge'].includes(op)){
    const descriptions:Record<string,string>={
      hold:'第三轮继续进行，结算后暂停各局推进。已开启但无人行动的第四轮也会暂停。确认预约？',
      unhold:'取消预约后各局可分别推进，已开启的第四轮沿用原截止时间。确认取消？',
      merge:'确认将第 1、4 局合为 A，第 2、3、5 局合为 B？请先完成第三轮救援。原坐标保留，合局时不触发交战，第四轮选格开放 24 小时。有人行动后无法撤销。',
      undoMerge:'恢复五局各自的第四轮，重新开放 24 小时选格。第三轮结算保留。确认撤销合局？'
    };
    pending={op,match:props.match,groups:r.merge.groups};prompt.value=descriptions[op]!;
    dialog.value?.showModal();return;
  }
  if(op==='remindAll'){
    if(!count.value)return;
    pending={op,match:props.match,targets:ready.value.map(({round,names})=>({round,names}))};
    prompt.value='向'+ready.value.map(row=>label(row.round)+'（'+row.names.length+'人）').join('、')+'共 '+count.value+' 人发送投稿提醒？';
    dialog.value?.showModal();return;
  }
  if(!r?.round)return;
  pending={op,match:props.match,round:r.round,uid:p?.uid,balance:p?.cash,delta:delta.value,reason:reason.value,target:r.last};
  prompt.value=op==='adjust'?p?.nickname+' · '+p?.cash+' → '+Number(((p?.cash||0)+Number(delta.value)).toFixed(2))+' w · '+reason.value:
    op==='remind'?'向 '+r.pending?.length+' 名未交齐作品的选手发送站内提醒？':
    '恢复'+label(r.last!)+'结算前的余额与战况，保留评分，撤销空白下一轮。之后需要手动结算。原因：'+reason.value;
  dialog.value?.showModal();
}
async function apply(){
  if(!pending||busy.value)return;
  const payload=pending;pending=undefined;dialog.value?.close();
  const result=await send(payload,'操作完成');
  if(result){data.value=result;reason.value='';delta.value=undefined;emit('refresh')}
}
watch(()=>props.match,()=>{dialog.value?.close();data.value=undefined;uid.value=0;reason.value='';delta.value=undefined;if(expanded.value)void refresh()});
const timer=setInterval(()=>{if(expanded.value&&!busy.value&&!document.hidden&&!dialog.value?.open&&!reason.value&&!delta.value)void refresh()},20000);
onUnmounted(()=>clearInterval(timer));
</script>
<template>
<details class="tools" @toggle="toggle">
  <summary>赛事管理 · 合局 / 评委进度 / 催稿 / 资金 / 回滚 / 日志</summary>
  <div class="line"><strong>{{data?.judgeOverview ? '全部场次' : '第 '+match+' 局'}}</strong><button :disabled="busy" @click="refresh">刷新</button><span class="text-accent" role="status">{{message}}</span></div>
  <article v-if="data?.merge">
    <b>{{data.merge.state==='merged'?'双局进行中':data.merge.state==='held'?'已预约五合二':'第三轮结束后 · 五合二'}}</b>
    <div class="parts">
      <div v-for="g in data.merge.groups" :key="g.name">
        <strong>{{g.name}} 局 · 原第 {{g.sources.join('、')}} 局</strong>
        <p>{{g.players}} 人 / {{g.teams}} 队 · 倒地 {{g.down}} 人</p>
        <small>不同队伍同格　{{g.collisions.join('、')||'无'}}</small>
      </div>
    </div>
    <div class="line">
      <template v-if="data.merge.state==='merged'">
        <button v-if="data.merge.undo" :disabled="busy" @click="confirmAction('undoMerge')">撤销合局</button>
        <small v-else>第四轮已有操作，合局已锁定</small>
      </template>
      <template v-else>
        <span v-if="data.merge.reason">{{data.merge.reason}}</span>
        <span v-else-if="data.merge.waiting?.length">等待第 {{data.merge.waiting.join('、')}} 局结算</span>
        <button v-if="data.merge.state==='idle'" :disabled="busy||!!data.merge.reason" @click="confirmAction('hold')">预约五合二</button>
        <template v-else>
          <button class="active" :disabled="busy||!!data.merge.reason||!!data.merge.waiting?.length" @click="confirmAction('merge')">备份并合局</button>
          <button :disabled="busy" @click="confirmAction('unhold')">取消预约</button>
        </template>
      </template>
    </div>
  </article>
  <article v-if="data?.reminderOverview">
    <div class="line">
      <b>{{data.merge?.state==='merged'?'双局':'五局'}}催稿</b>
      <button :disabled="busy||!count" @click="confirmAction('remindAll')">一键催稿 · {{count}} 人</button>
    </div>
    <div v-for="row in data.reminderOverview" :key="row.match" class="line">
      <strong>{{ row.round ? label(row.round) : '第'+row.match+'局' }}</strong>
      <span v-if="row.phase!=='submission'">{{phases[row.phase]||row.phase}}</span>
      <span v-else-if="!row.names.length">已全部交齐</span>
      <span v-else>{{row.names.length}} 人待交 · {{row.names.join('、')}} <small v-if="row.wait">约 {{Math.ceil(row.wait/60)}} 分钟后可催</small></span>
    </div>
    <small>各局按最新一轮统计，10 分钟内已提醒的局自动跳过。</small>
  </article>
  <template v-if="data?.round">
    <article v-if="data.judgeOverview">
      <b>阅卷总进度</b> <small>按各局最新一轮汇总 · 已评 / 已确认稿件</small>
      <p v-if="!data.judgeOverview.length">暂无评委</p>
      <section v-for="(j,i) in data.judgeOverview" :key="i" class="judge">
        <div class="line"><strong>{{j.name}}</strong><progress :aria-label="j.name+'阅卷进度'" :value="j.done" :max="j.total||1" />已评 {{j.done}} / {{j.total}} · 剩余 {{j.total-j.done}}</div>
        <div class="parts">
          <div v-for="p in j.parts" :key="p.match">
            <b>{{matchName(p.match)}}</b> · {{(p.round-1)%30+1}} 轮
            <div :class="{'text-accent':p.done<p.total}">{{p.total ? p.done+' / '+p.total : '暂无稿件'}}</div>
            <small>{{phases[p.phase] || p.phase}}</small>
          </div>
        </div>
      </section>
    </article>
    <article v-else>
      <b>本轮阅卷</b>
      <div v-for="(j,i) in data.judges" :key="i" class="line"><span>{{j.name}}</span><progress :value="j.done" :max="j.total||1" />已评 {{j.done}} / {{j.total}} · 剩余 {{j.total-j.done}}</div>
    </article>
    <article v-if="!data.reminderOverview">
      <b>本局催稿 · {{label(data.round)}}</b>
      <div v-if="data.phase==='submission'" class="line">
        <button :disabled="busy||!data.pending?.length" @click="confirmAction('remind')">一键催稿 · {{data.pending?.length}} 人</button>
        <small>{{data.pending?.join('、') || '已全部交齐'}} · 每局每轮间隔 10 分钟</small>
      </div>
    </article>
    <article v-if="data.phase!=='finished'">
      <b>局内物资调整 · {{label(data.round)}}</b>
      <div class="line">
        <select v-model="uid" aria-label="选手"><option :value="0">选择选手</option><option v-for="p in data.players" :value="p.uid" :key="p.uid">{{p.team}} · {{p.nickname}} #{{p.uid}} · {{p.cash}} w</option></select>
        <input v-model.number="delta" type="number" step="0.01" placeholder="补发为正，扣除为负" />
      </div>
      <div class="line">
        <input v-model="reason" class="flex-1" maxlength="100" placeholder="调整或回滚原因（必填）" />
        <button :disabled="busy||!chosen||!delta||!reason.trim()" @click="confirmAction('adjust')">调整资金</button>
        <button v-if="data.last" :disabled="busy||!reason.trim()" @click="confirmAction('rollback')">回滚第 {{(data.last-1)%30+1}} 轮结算</button>
      </div>
      <small>仅支持新版快照。下一轮已行动、跨场奖励或后续资金发生变化时将拒绝回滚。</small>
    </article>
  </template>
  <details v-if="data"><summary>全场操作日志 · 最近 60 条</summary>
    <article v-for="l in data.logs" :key="l.id"><small>{{new Date(l.created).toLocaleString()}} · {{l.actor}} · {{l.round?label(l.round):'全局'}}</small>
      <p>{{names[l.event]||l.event}} {{describe(l.detail)}}</p>
    </article>
  </details>
  <dialog ref="dialog" class="m-auto max-w-sm rounded-xl bg-surface text-ink-1 p-5">
    <strong>确认赛事操作</strong><p>{{prompt}}</p>
    <div class="line"><button @click="dialog?.close()">取消</button><button class="active" :disabled="busy" @click="apply">确认执行</button></div>
  </dialog>
</details>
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
.judge{margin-top:14px}
.parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(122px,100%),1fr));gap:6px}
.parts>div{background:var(--well);padding:8px 10px;border-radius:var(--radius-sm);font-size:var(--text-sm);font-variant-numeric:tabular-nums}
</style>
