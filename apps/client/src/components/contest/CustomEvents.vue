<script setup lang="ts">
import {computed,onMounted,ref,reactive,watch} from 'vue';
import JudgePicker from './JudgePicker.vue';
import ArchiveImport from './ArchiveImport.vue';
import SgsLintPanel from '@/components/diy/SgsLintPanel.vue';
import { applySafeSgsFixes } from '@/utils/sgsLinter';
import { useAuthStore } from '@/stores/auth';
import { clearWorkbenchDraft, loadWorkbenchDraft, saveWorkbenchDraft } from '@/utils/workbenchDrafts';
const authStore=useAuthStore();
const customDraftUid=()=>authStore.user?.uid??null;
type CustomDraft={design:{name:string;hp:string;title:string;skills:string[];idea:string;faq:string};body:string};
let syncingDraft=false;
const props=defineProps<{expanded?:boolean}>();
const importer=ref<InstanceType<typeof ArchiveImport>>();
const editing=ref(false);
const endAt=(days:number)=>new Date(Date.now()+28800000+days*86400000).toISOString().slice(0,10)+'T20:00';
const presets=[
  {name:'武将设计',text:'赛题：设计一名三国人物，体现其生平事迹。\n投稿：填写武将名、血量和技能，可附称号、设计思路与 FAQ，请勿署名。\n评分：契合度 40%、平衡性 30%、创意 30%。'},
  {name:'单技能挑战',text:'赛题：仅用一个技能表现角色特色。\n投稿：填写一个技能，可附设计思路与 FAQ，请勿署名。\n评分：创意 40%、可玩性 40%、表述 20%。'}
];
function fill(text:string,max?:number){
  if(form.rules.trim()&&form.rules!==text&&!window.confirm('替换已填写的赛题和规则？'))return;
  form.rules=text;if(max)form.max=max;return true;
}
import {z} from 'zod';
import {useTools} from '@/api/tools';
const event=z.object({id:z.number(),title:z.string(),rules:z.string(),deadline:z.number(),entries:z.number(),max_score:z.number(),published:z.number()});
const grade=z.object({points:z.number(),comment:z.string()});
const schema=z.object({owner:z.boolean(),requests:z.array(z.any()),panel:z.array(z.object({uid:z.number(),nickname:z.string()})).optional(),design:z.object({name:z.string(),title:z.string(),hp:z.string(),skills:z.string().array(),idea:z.string(),faq:z.string()}).optional(),board:z.object({eligible:z.number(),buckets:z.number().array()}).nullish(),config:z.any().optional(),list:event.array(),event:event.optional(),admin:z.boolean(),judge:z.boolean(),canEnter:z.boolean().optional(),open:z.boolean().optional(),mine:z.string().optional(),
  entries:z.array(z.object({id:z.number(),body:z.string(),uid:z.number().optional(),marks:z.number().array().optional(),group:z.string().optional(),total:z.number().optional(),points:z.number().nullish(),comment:z.string().nullish(),nickname:z.string().optional(),
    count:z.number().optional(),score:z.number().nullable().optional(),reviews:grade.array().optional()})).optional()});
const data=ref<z.infer<typeof schema>>(),body=ref(''),publish=ref(false);
const awards=reactive({label:'优秀设计师',top:1,xp:50}),judges=reactive<Record<number,string>>({});
const panel=ref<number[]>([]);
const blank=()=>({name:'',hp:'',title:'',skills:[''],idea:'',faq:''});
const design=ref(blank());
const combinedSkillsText=computed(()=>design.value.skills.join('\n'));
function applyDesignSkillFixes(){
  design.value.skills=design.value.skills.map(s=>applySafeSgsFixes(s).text);
}
const form=reactive({format:'general',retry:0,panel:[] as number[],dimensions:'',title:'',rules:'',end:endAt(7),max:10});
const {send,busy,message}=useTools(schema);
async function run(op='events',args:Record<string,unknown>={}){
  if(busy.value)return;
  const result=await send({op,event:data.value?.event?.id,...args},op==='events'?'':'已保存');
  if(!result)return;
  if(op==='grade'){
    for(const entry of result.entries??[]){
      const draft=data.value?.entries?.find(e=>e.id===entry.id);
      if(draft&&entry.id!==args.entry){entry.marks=draft.marks;entry.points=draft.points;entry.comment=draft.comment}
    }
  }
  if(op==='enter'&&result.event?.id){
    clearWorkbenchDraft('custom-event',customDraftUid(),`event:${result.event.id}`);
  }
  if(data.value?.event?.id!==result.event?.id||op==='enter'){
    syncingDraft=true;
    const saved=op!=='enter'&&result.event?.id
      ? loadWorkbenchDraft<CustomDraft>('custom-event',customDraftUid(),`event:${result.event.id}`)
      : undefined;
    design.value=saved?.design?{...blank(),...saved.design,skills:saved.design.skills?.length?[...saved.design.skills]:['']}:(result.design||blank());
    body.value=saved?.body??(result.mine||'');
    syncingDraft=false;
  }
  panel.value=(result.panel||[]).map(p=>p.uid);
  data.value=result;publish.value=false;
  for(const e of result.entries||[]){e.marks??=[];judges[e.id]=(result.config?.judges?.[e.id]||[]).join(',')}
  if(op==='create'){message.value='已提交，等待版主审核';form.retry=0;form.panel=[];form.title='';form.rules='';form.end=endAt(7);editing.value=false}
}
function retry(r:any){
 const s=r.spec;
 Object.assign(form,{title:s.title,rules:s.rules,format:s.cfg.format,panel:[...s.cfg.panel],dimensions:s.cfg.raw,max:s.max,retry:r.id,end:new Date(s.deadline+28800000).toISOString().slice(0,16)});
 editing.value=true;
}
function clone(){
 const e=data.value?.event,c=data.value?.config;
 if(!e||!c)return;
 Object.assign(form,{format:c.format||'general',retry:0,panel:[],title:e.title.slice(0,52)+' · 副本',rules:e.rules,max:e.max_score,end:endAt(7),dimensions:c.raw||''});
 editing.value=true;
}
function create(){
  const deadline=Date.parse(form.end+'+08:00');
  if(!form.title.trim()||!form.rules.trim()){message.value='请填写赛事名称与赛题规则';return}
  if(!Number.isFinite(deadline)||deadline<=Date.now()||deadline>=Date.now()+366*86400000){message.value='请设置未来 365 天内的截止时间';return}
  void run('create',{...form,event:null,deadline});
}
onMounted(()=>{if(props.expanded&&!data.value)void run()});
watch([design,body],()=>{
  const ev=data.value?.event;
  if(syncingDraft||!ev?.id||!data.value?.open||data.value?.canEnter===false)return;
  const serverDesign=data.value?.design||blank();
  const serverBody=data.value?.mine||'';
  const same=body.value===serverBody&&JSON.stringify(design.value)===JSON.stringify(serverDesign);
  if(same)clearWorkbenchDraft('custom-event',customDraftUid(),`event:${ev.id}`);
  else saveWorkbenchDraft<CustomDraft>('custom-event',customDraftUid(),`event:${ev.id}`,{design:{...design.value,skills:[...design.value.skills]},body:body.value});
},{deep:true,flush:'sync'});
</script>
<template>
<component :is="expanded ? 'section' : 'details'" class="tools" @toggle="!expanded && ($event.target as HTMLDetailsElement).open && !data && run()">
  <div v-if="expanded" class="mb-2 flex flex-wrap items-center justify-between gap-2">
    <strong class="text-[length:var(--text-md)] text-ink-1">自定义设计赛 · 参赛与发起比赛</strong>
  </div>
  <summary v-else>自定义设计赛 · 参赛与发起比赛</summary>
  <p>公开单人赛 · 本场评委以外的登录用户均可投稿 · 每人一稿 · 截止后匿名阅卷</p>
  <ArchiveImport ref="importer" />
  <article v-for="r in data?.requests" :key="r.id">
    <b>{{r.spec.title}} · {{r.state==='pending'?'待审核':'已退回'}}</b>
    <p v-if="r.reason">{{r.reason}}</p>
    <button v-if="r.state==='rejected'" @click="retry(r)">修改并重提</button>
  </article>
  <div v-if="data" class="line">
    <button class="primary" @click="editing=!editing">{{editing?'暂时收起':'＋ 创建赛事'}}</button>
    <button v-if="data.owner && data.event?.published && data.entries?.length" @click="importer?.open(data.entries.map(e=>'custom:'+e.id))">导入荣誉殿堂</button>
  </div>
  <form v-if="data && editing" class="builder" @submit.prevent="create">
    <fieldset :disabled="busy">
      <strong>{{form.retry?'修改申请':'申请公开单人赛'}}</strong>
      <div class="line"><button v-for="f in ['general','single']" :key="f" type="button" :class="{active:form.format===f}" @click="form.format=f">{{f==='general'?'完整武将':'单技能'}}</button></div>
      <label>赛事名称<input v-model="form.title" required maxlength="60" placeholder="例如 · 冬日武将设计挑战" /></label>
      <div class="line">
        <span>规则模板</span>
        <button v-for="t in presets" :key="t.name" type="button" @click="fill(t.text)&&(form.format=t.name==='单技能挑战'?'single':'general')">{{t.name}}</button>
        <button v-if="data.event" type="button" @click="fill(data.event.rules,data.event.max_score)">沿用当前赛事规则</button>
      </div>
      <label>赛题与评审规则 · {{form.rules.length}} / 3000
        <textarea v-model="form.rules" required maxlength="3000" rows="5" placeholder="选择上方模板，或直接填写题目、投稿格式和评分标准" />
      </label>
      <JudgePicker v-model="form.panel" />
      <details :open="!!form.dimensions">
        <summary>自定义评分维度（选填，默认直接打分）</summary>
        <label>每行填写名称、满分和权重，权重合计 100
          <textarea v-model="form.dimensions" rows="3" placeholder="创意 10 40&#10;平衡 10 60" /></label>
      </details>
      <div class="line">
        <label>投稿截止 · 北京时间<input v-model="form.end" type="datetime-local" required /></label>
        <label>满分<input v-model.number="form.max" type="number" min="1" max="1000" required /></label>
      </div>
      <div class="line">
        <button v-for="d in [1,3,7,14]" :key="d" type="button" :class="{active:form.end===endAt(d)}" @click="form.end=endAt(d)">{{d}} 天后 20:00</button>
      </div>
    </fieldset>
    <aside>
      <small>选手视角 · 发布预览</small>
      <h3 class="text-lg font-bold mt-3">{{form.title||'未命名赛事'}}</h3>
      <p>{{form.rules||'赛题与评审规则将在这里显示。'}}</p>
      <small>北京时间 {{form.end.replace('T',' ')}} 截止 · 满分 {{form.max}}</small>
      <p>审核通过后，本场评委以外的登录用户均可投稿，每人一稿，截止前可修改。截止后匿名阅卷，主办公布成绩。</p>
      <p v-if="message" role="status">{{message}}</p>
      <button class="primary" :disabled="busy">{{busy?'提交中…':'提交版主审核'}}</button>
    </aside>
  </form>
  <div class="line">
    <select v-if="data?.event" :value="data.event.id" :disabled="busy" aria-label="选择赛事" @change="run('events',{event:Number(($event.target as HTMLSelectElement).value)})">
      <option v-for="e in data.list" :value="e.id" :key="e.id">{{e.title}} · {{e.entries}} 稿</option>
    </select>
    <button :disabled="busy" @click="run()">刷新</button>
    <span v-if="data&&!data.event">暂无赛事</span><span role="status" class="text-accent">{{message}}</span>
  </div>
  <article v-if="data?.event">
    <div v-if="data.admin" class="line">
      <button @click="clone()">复制为公开单人赛</button>
      <span>投稿 {{data.event.entries}} · 已评 {{data.entries?.filter(e=>e.count).length}} · 均分 {{((data.entries||[]).reduce((sum,e)=>sum+(e.score||0),0)/(data.entries?.filter(e=>e.count).length||1)).toFixed(2)}}</span>
      <details v-if="data.board"><summary>投稿率与分数分布</summary>
        <p>{{data.board.eligible?'名单 '+data.board.eligible+' · 投稿率 '+(data.event.entries/data.board.eligible*100).toFixed(1)+'%':'开放投稿，无固定参赛人数'}}</p>
        <p v-for="(n,i) in data.board.buckets" :key="i">{{['不足 60%','60% 至 80%','80% 至 90%','90% 及以上'][i]}} <progress :value="n" :max="data.event.entries||1"/> {{n}} 稿</p>
      </details>
      <template v-if="data.owner && data.event.published">
        <details><summary>颁奖与经验</summary>
          前 <input class="w-20" v-model.number="awards.top" type="number"/> 名（含同分）<input v-model="awards.label" placeholder="勋章称号"/>
          经验 <input class="w-20" v-model.number="awards.xp" type="number"/><button :disabled="busy" @click="run('award',awards)">确认发奖 · 每人每赛限一次</button>
        </details>
      </template>
    </div>
    <details v-if="data.admin&&!data.event.published" :key="data.event.id">
      <summary>设置本场评委（{{data.panel?.length||0}} 人）</summary>
      <JudgePicker v-model="panel" :names="data.panel"/>
      <button :disabled="busy" @click="run('setPanel',{panel})">保存本场评委</button>
    </details>
    <p v-if="data.judge&&data.open">你是本场评委，不能投稿。截止后在这里匿名阅卷。</p>
    <b>{{data.event.title}} · {{data.config.format==='single'?'单技能':data.config.format==='general'?'完整武将':'文字投稿'}} · {{data.event.published?'已公示':data.open?'投稿中':'阅卷中'}}</b>
    <p>{{data.event.rules}}</p>
    <small>北京时间 {{new Date(data.event.deadline).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}} 截止 · 满分 {{data.event.max_score}}</small>
    <form v-if="data.open && data.canEnter !== false" class="submission" @submit.prevent="run('enter',data.config.format?{design}:{body})">
      <fieldset v-if="data.config.format" :disabled="busy">
        <div v-if="data.config.format==='general'" class="line">
          <label>武将名<input required maxlength="60" v-model="design.name"/></label>
          <label>血量<input required maxlength="16" v-model="design.hp" placeholder="如 4 或 3/4"/></label>
          <label>称号（选填）<input maxlength="40" v-model="design.title"/></label>
        </div>
        <div v-for="(_,i) in design.skills" :key="i">
          <div class="line"><b>技能{{data.config.format==='single'?'':'一二三四五六七八九'[i]||i+1}}</b>
            <button type="button" v-if="design.skills.length>1" @click="design.skills.splice(i,1)">移除</button></div>
          <textarea required v-model="design.skills[i]" rows="4" maxlength="1500" placeholder="【技能名】技能描述"/>
        </div>
        <button type="button" v-if="data.config.format==='general'&&design.skills.length<12" @click="design.skills.push('')">＋ 添加技能</button>
        <SgsLintPanel :title="design.name" :text="combinedSkillsText" compact @apply-fix="applyDesignSkillFixes" />
        <label>设计思路（选填）<textarea rows="3" maxlength="2000" v-model="design.idea"/></label>
        <label>FAQ（选填）<textarea rows="3" maxlength="2000" v-model="design.faq"/></label>
        <small>请勿署名，含字段名称合计不超过 8000 字。</small>
      </fieldset>
      <template v-else>
        <textarea v-model.trim="body" required maxlength="6000" rows="6" placeholder="在此填写作品，请勿署名" />
        <SgsLintPanel :text="body" compact @apply-fix="body = $event" />
      </template>
      <button :disabled="busy">{{data.mine?'更新投稿':'提交作品'}}</button>
    </form>
    <p v-else-if="data.mine&&!data.event.published">我的投稿 · {{data.mine}}</p>
    <p v-if="data.admin&&!data.event.published&&!data.panel?.length">尚未设置评委，请在「设置本场评委」中添加。</p>
    <div v-if="data.admin&&!data.open&&!data.event.published" class="line">
      <button :disabled="busy" @click="publish=true">公布成绩</button>
      <template v-if="publish"><span>将公开作品、作者及匿名评语，并停止评分。</span><button :disabled="busy" @click="run('release')">确认公布</button><button @click="publish=false">取消</button></template>
    </div>
    <article v-for="(entry,i) in data.entries" :key="entry.id">
      <b>{{data.event.published?'第 '+(i+1)+' 名':'稿件 '+entry.id}} {{entry.nickname}}</b>
      <span v-if="entry.count"> · {{entry.score}} 分（{{entry.count}} 评）</span>
      <small v-if="entry.group"> · {{entry.group}}</small><small v-if="data.config.mode==='积分赛'"> · 累计 {{entry.total}}</small>
      <div v-if="data.admin&&!data.event.published&&!entry.count" class="line"><input v-model="judges[entry.id]" placeholder="评委 UID，逗号分隔，空为全部"/><button :disabled="busy" @click="run('assign',{entry:entry.id,judges:judges[entry.id]})">指定评委</button></div>
      <p>{{entry.body}}</p>
      <form v-if="data.judge&&!data.open&&!data.event.published" class="line" @submit.prevent="run('grade',{entry:entry.id,points:entry.points,marks:entry.marks,comment:entry.comment||''})">
        <template v-if="entry.marks&&data.config.dimensions.length"><label v-for="(d,j) in data.config.dimensions" :key="d.name">{{d.name}}（{{d.weight}}%）<input v-model.number="entry.marks[Number(j)]" type="number" min="0" step="0.01" :max="d.max" required /> / {{d.max}}</label></template>
        <input v-else v-model.number="entry.points" type="number" min="0" step="0.01" :max="data.event.max_score" required placeholder="分数" />
        <input v-model="entry.comment" maxlength="1200" placeholder="评语" /><button :disabled="busy">保存评分</button>
      </form>
      <p v-for="(r,j) in entry.reviews" :key="j">评委 {{j+1}} · {{r.points}} 分 · {{r.comment||'无评语'}}</p>
    </article>
  </article>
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
.submission label{display:grid;gap:6px;margin:12px 0;min-width:0;flex:1 1 150px}
.submission fieldset{min-width:0}
.tools .primary{background:var(--accent);color:var(--accent-ink,var(--canvas));font-weight:700}
.builder{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:20px;margin:16px 0}
.builder fieldset{min-width:0}
.builder label{display:grid;gap:6px;margin-top:10px;min-width:0}
.builder .line label:first-child{flex:1 1 220px}
.builder aside{background:var(--well);padding:18px;border-radius:var(--radius-md);align-self:start}
.builder aside p{max-height:16rem;overflow:auto;line-height:1.7}
.builder .primary{width:100%;margin-top:10px}
@media(max-width:800px){.builder{grid-template-columns:minmax(0,1fr)}}
</style>
