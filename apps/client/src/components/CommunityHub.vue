<script setup lang="ts">
import {ref,computed,reactive,onMounted,onUnmounted,watch} from 'vue';
import {useAuthStore} from '@/stores/auth';
const auth=useAuthStore();
import {useProfileModalStore} from '@/stores/profileModal';
const profileModal=useProfileModalStore();
import {apiRequest} from '@/adapters/http';
import {z} from 'zod';
import {BookOpen,X} from 'lucide-vue-next';
import SgsLintPanel from '@/components/diy/SgsLintPanel.vue';
const props=defineProps<{uid?:number;admin?:boolean;compact?:boolean;label?:string;highlight?:boolean;inline?:boolean;initialTab?:string}>();
const modal=ref<HTMLElement>(),busy=ref(false),msg=ref(''),tab=ref(props.initialTab||'设计库');
type Row={id:number;kind:string;owner:number;target:number;title:string;body:string;nickname:string;extra:Record<string,any>;updated:number};
const data=ref<Record<string,any>>({cards:[],rights:{}}),ops=ref<Record<string,any>>({}),cards=computed<Row[]>(()=>data.value.cards);
const own=computed(()=>!props.uid||props.uid===data.value.uid);
const tabs=computed(()=>['设计库','草稿箱','互动','收藏夹','名片','赛历','智能助手','反馈',...(data.value.admin||Object.values(data.value.rights).some(Boolean)?['管理']:[])]);
const input=reactive<Record<string,any>>({}),settings=reactive<Record<string,any>>({}),search=ref(''),filter=ref('全部'),selected=ref<number>(),marks=ref([4,4,4,4]),folder=ref(''),kind=ref('poll');
const draft=reactive({id:0,title:'',body:'',tag:'',faction:'群',updated:0,kind:'draft'});
const versions=ref<Row[]>([]),dirty=ref(false),bot=ref(0),history=ref<{role:string;content:string}[]>([]);
const rows=(k:string,t?:number)=>cards.value.filter(r=>r.kind===k&&(t===undefined||r.target===t));
const labels:Record<string,string>={poll:'投票',invite:'合作邀请',bounty:'悬赏征集',daily:'每日一题',share:'转发'};
const date=(v:number)=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'});
const active=computed(()=>cards.value.find(r=>r.id===selected.value));
const profile=computed(()=>rows('profile')[0]);
const visible=computed(()=>cards.value.filter(r=>{
 if(tab.value==='设计库'&&(r.kind!=='work'||(filter.value==='我的'&&r.owner!==data.value.uid)||(filter.value==='每周佳作'&&!rows('weekly',r.id).some(x=>x.extra.week===Math.floor((data.value.today+3)/7)))))return false;
 if(tab.value==='互动'&&!labels[r.kind])return false;
 if(tab.value==='收藏夹'&&!rows('save',r.id).some(x=>!folder.value||x.title===folder.value))return false;
 return [r.title,r.nickname,r.body,r.extra.tag,r.extra.faction].join(' ').toLowerCase().includes(search.value.toLowerCase());
}));
async function call(action:string,args:Record<string,unknown>={}){
 return await apiRequest('/api/tools',{method:'POST',body:{...args,op:'hub',action,uid:props.uid},schema:z.record(z.string(),z.any()),retries:0,timeoutMs:32000});
}
async function refresh(){
 data.value=await call('list');
 if(data.value.admin||data.value.rights.monitor)ops.value=await call('ops');
}
async function task(cb:()=>Promise<void>){
 if(busy.value)return;
 busy.value=true;msg.value='';
 try{await cb()}catch(e){msg.value=e instanceof Error?e.message:'操作失败'}finally{busy.value=false}
}
async function syncInitialData(){
 await refresh();
 Object.assign(settings,data.value.policy);
 input.memory=data.value.memory;
 input.bg=profile.value?.body||'';
 input.frame=profile.value?.extra.frame||'';
 input.signature=profile.value?.title||'';
}
function open(){
 (modal.value as HTMLDialogElement|undefined)?.showModal?.();
 tab.value=props.admin?'管理':props.uid?'名片':(props.initialTab||'设计库');
 selected.value=undefined;
 void task(syncInitialData);
}
function write(action:string,args:Record<string,unknown>={}){
 void task(async()=>{
  const res=await call(action,args);
  await refresh();
  const xp=Number(res?.xpAwarded||0);
  msg.value=xp>0?`已保存（+${xp} XP）`:'已保存';
  input.reply='';
  if(action==='delete'){selected.value=undefined;if(args.target===draft.id){dirty.value=false;edit()}}
 });
}
function systemJob(title:string){
 if(window.confirm('确认提交 '+title+'？更新和回退会重启服务，回退不覆盖赛事数据。')){
   void task(async()=>{await call('maintenance',{title,confirm:title});msg.value='请求已提交，完成情况请检查服务器日志。'});
 }
}
function remove(id:number){if(window.confirm('确认移除这条记录？'))write('delete',{target:id})}
function edit(r?:Row){
 if(dirty.value&&!window.confirm('放弃尚未保存的修改？'))return;
 Object.assign(draft,{id:r?.id||0,title:r?.title||'',body:r?.body||'',tag:r?.extra.tag||'',faction:r?.extra.faction||'群',updated:r?.updated||0,kind:r?.kind||'draft'});
 dirty.value=false;tab.value='草稿箱';selected.value=undefined;versions.value=[];
 if(r)void task(async()=>{versions.value=(await call('versions',{target:r.id})).versions});
}
let timer:ReturnType<typeof setTimeout>;
function changed(){
 dirty.value=true;clearTimeout(timer);
 if(draft.kind==='draft')timer=setTimeout(()=>{if(dirty.value){if(busy.value)changed();else save(false)}},1800);
}
onMounted(()=>{if(props.inline)void task(syncInitialData)});
onUnmounted(()=>clearTimeout(timer));
function save(publish:boolean){
 clearTimeout(timer);
 void task(async()=>{
  const action=publish?'work':'draft';
  const result=await call(action,{...draft,target:draft.id});
  Object.assign(draft,result,{kind:action});dirty.value=false;
  await refresh();versions.value=(await call('versions',{target:draft.id})).versions;
  msg.value=publish?'已公开到设计库':'草稿已保存';
  if(publish){tab.value='设计库';selected.value=draft.id}
 });
}
function ask(text:string){
 if(!text.trim())return;
 void task(async()=>{
  const r=await call('assist',{target:bot.value,body:text,history:history.value});
  history.value.push({role:'user',content:text},{role:'assistant',content:r.answer});input.prompt='';
 });
}
watch(()=>props.initialTab,(next)=>{if(props.inline&&next){tab.value=next;selected.value=undefined;msg.value='';search.value=''}});
watch(()=>auth.user?.uid,()=>{clearTimeout(timer);(modal.value as HTMLDialogElement|undefined)?.close?.();history.value=[];data.value={cards:[],rights:{}};dirty.value=false;edit();for(const k of Object.keys(input))delete input[k]});
watch(bot,()=>history.value=[]);
const dims=['创意','强度','契合度','可玩性'];
const price=computed(()=>{const [a,b]=String(settings.price||'').split(',').map(Number);return (ops.value.calls||[]).reduce((s:number,r:any)=>s+(r.ip*a+r.op*b)/1000000,0)});
</script>
<template>
<button
  v-if="!inline"
  type="button"
  :class="highlight
    ? 'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-accent/50 bg-accent-soft px-3 text-[length:var(--text-xs)] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink'
    : compact
      ? 'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-2.5 text-[length:var(--text-xs)] font-medium text-ink-1 transition-colors hover:border-accent/50 hover:text-accent'
      : 'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-hairline bg-canvas px-3 text-[length:var(--text-xs)] font-medium text-ink-1 transition-colors hover:border-accent/50 hover:text-accent'"
  @click="open"
>
  <BookOpen class="size-3.5" :class="highlight ? '' : 'text-accent'" />
  <span>{{ label || (admin ? '运营中心' : uid ? '完整设计履历' : '设计社区') }}</span>
</button>
<Teleport to="body" :disabled="Boolean(inline)">
<component :is="inline ? 'div' : 'dialog'" ref="modal" :class="inline ? 'hub hub-inline' : 'hub'" :aria-labelledby="inline ? undefined : 'hub-dialog-title'" :closedby="inline ? undefined : (busy ? 'none' : 'any')" @cancel="!inline && busy && $event.preventDefault()">
<header v-if="!inline"><h2 id="hub-dialog-title" class="m-0 text-[length:var(--text-md)] font-bold">{{data.profile?.nickname||'Ink & Blades'}} · {{tab}}</h2><button v-if="!inline" type="button" aria-label="关闭" :disabled="busy" @click="(modal as HTMLDialogElement|undefined)?.close?.()"><X class="size-4"/></button></header>
<nav aria-label="创作工具">
  <button v-if="inline && initialTab && tab !== initialTab" @click="tab=initialTab;selected=undefined;msg='';search=''">返回{{ initialTab }}</button>
  <button v-for="k in tabs.filter(k => !inline || !['设计库','草稿箱','互动'].includes(k))"
    :key="k" :class="{chosen:tab===k}" @click="tab=k;selected=undefined;msg='';search=''">{{ k === '收藏夹' ? '设计收藏' : k }}</button>
</nav>
<div role="status">{{busy?'处理中…':msg}}</div>
<fieldset :disabled="busy">
<template v-if="['设计库','互动','收藏夹'].includes(tab)">
<template v-if="!active">
<div class="row"><input v-model="search" placeholder="搜武将、机制、势力或作者"/>
<select v-if="tab==='设计库'" v-model="filter"><option>全部</option><option>我的</option><option>每周佳作</option></select>
<select v-if="tab==='收藏夹'" v-model="folder"><option value="">全部收藏</option><option v-for="f in new Set([...rows('save').map(x=>x.title),...(data.bookmarks||[]).map((x:any)=>x.folder)])" :key="f">{{f}}</option></select>
<button v-if="tab==='设计库'" class="main" @click="edit()">＋ 新建设计</button></div>
<section v-if="tab==='互动'">
<b>今日挑战 · {{data.prompt}}</b>
<div class="row"><select v-model="kind"><option v-for="(label,k) in labels" v-show="k!=='share'" :key="k" :value="k">{{label}}</option></select>
<input v-if="kind!=='daily'" v-model="input.topic" placeholder="标题"/><button class="main" @click="write(kind,{title:kind==='daily'?data.prompt:input.topic,body:input.content})">发布</button></div>
<textarea v-model="input.content" :placeholder="kind==='poll'?'每行一个选项，最多 12 项':'征集要求、奖励约定或合作方向（自行协商）'"/>
</section>
<template v-if="tab==='收藏夹'">
<details v-for="p in (data.bookmarks||[]).filter((x:any)=>(!folder||x.folder===folder)&&x.body.includes(search))" :key="p.id"><summary>{{p.folder}} · {{p.nickname}} · {{p.body.slice(0,40)||'图片帖'}}</summary><p>{{p.body}}</p><div class="row"><input v-model="input['f'+p.id]" placeholder="新收藏夹"/><button @click="write('bookmark',{target:p.id,title:input['f'+p.id]})">移动收藏</button></div></details></template>
<p v-if="!visible.length&&tab!=='收藏夹'">暂无匹配内容</p>
<div class="gridList"><button v-for="r in visible" :key="r.id" class="card" @click="selected=r.id;input.reply=''">
<small>{{labels[r.kind]||r.extra.faction}} · {{r.nickname}} · {{date(r.updated)}}</small><b>{{r.title}}</b><p>{{r.body.slice(0,110)}}</p>
<small>{{r.extra.tag}}　{{rows('review',r.id).length}} 条评鉴 · {{rows('comment',r.id).length}} 回复</small></button></div>
</template>
<template v-else>
<button @click="selected=undefined">← 返回列表</button>
<section><small><button type="button" class="underline-offset-2 hover:underline" @click="profileModal.open(active.owner)">{{active.nickname}} #{{active.owner}}</button> · {{date(active.updated)}}</small><h2>{{active.title}}</h2><p>{{active.body}}</p>
<button v-if="active.kind==='share'" @click="selected=active.target">查看原作</button>
<div v-if="active.kind==='poll'" class="row"><button v-for="opt in active.extra.options" :key="opt" :class="{chosen:rows('vote',active.id).some(v=>v.owner===data.uid&&v.title===opt)}" @click="write('vote',{target:active.id,title:opt})">{{opt}} · {{rows('vote',active.id).filter(v=>v.title===opt).length}} 票</button></div>
<div class="row"><input v-model="input.folder" placeholder="收藏夹名称"/><button @click="write('save',{target:active.id,title:input.folder})">收藏 / 移动</button>
<button v-for="f in rows('save',active.id)" :key="f.id" @click="remove(f.id)">移出 {{f.title}}</button>
<button v-if="active.owner===data.uid&&active.kind==='work'" @click="edit(active)">编辑与版本</button>
<button v-if="active.owner===data.uid" @click="remove(active.id)">删除</button>
<button v-if="active.kind==='work'&&(data.admin||data.rights.curate)" @click="write('weekly',{target:active.id})">选为本周佳作</button>
<button v-if="active.owner!==data.uid" @click="write('block',{target:active.owner})">屏蔽作者</button></div></section>
<section v-for="r in cards.filter(x=>x.target===active?.id&&['review','comment'].includes(x.kind))" :key="r.id">
<b>{{r.nickname}}</b> <small v-if="r.extra.marks">{{dims.map((d,i)=>d+' '+r.extra.marks[i]).join(' · ')}}</small><p>{{r.body}}</p>
<button v-if="r.kind==='comment'&&(r.owner===data.uid||data.admin||data.rights.curate)" @click="remove(r.id)">移除</button></section>
<textarea v-model="input.reply" placeholder="写下评价或回复"/>
<div class="row"><button @click="write('comment',{target:active.id,body:input.reply})">回复</button>
<button v-if="active.kind==='work'" @click="write('share',{target:active.id,title:active.title,body:input.reply})">带评语转发</button>
<button v-if="active.owner!==data.uid" @click="write('friend',{target:active.owner,title:'合作',body:input.reply})">邀请合作</button></div>
<div v-if="active.kind==='work'&&active.owner!==data.uid" class="row"><label v-for="(d,i) in dims" :key="d">{{d}} <select v-model="marks[i]"><option v-for="v in 5" :key="v" :value="v">{{v}}</option></select></label><button class="main" @click="write('review',{marks,target:active.id,body:input.reply})">提交评鉴</button></div>
</template></template>
<template v-if="tab==='草稿箱'">
<div class="row"><button @click="edit()">＋ 新稿</button><button v-if="draft.id&&draft.kind==='draft'" @click="remove(draft.id)">删除当前草稿</button><button v-for="r in rows('draft')" :key="r.id" @click="edit(r)">{{r.title||'未命名'}} · {{date(r.updated)}}</button></div>
<section @input="changed"><div class="row"><input v-model="draft.title" placeholder="武将名"/><input v-model="draft.faction" placeholder="势力"/><input v-model="draft.tag" placeholder="机制标签"/></div>
<textarea v-model="draft.body" rows="10" maxlength="12000" placeholder="体力、技能和设计思路"/>
<SgsLintPanel :title="draft.title" :text="draft.body" compact @apply-fix="draft.body = $event; changed()" />
</section>
<div class="row"><button v-if="draft.kind==='draft'" @click="save(false)">存草稿</button><button class="main" @click="save(true)">公开发布</button><button @click="tab='智能助手';input.prompt=draft.body">带入 AI 评审</button><small>{{dirty?'尚未保存':draft.kind==='draft'?'停止输入后自动保存':'已发布，修改后需手动发布'}}</small></div>
<details v-for="r in versions" :key="r.id"><summary>{{date(r.updated)}} · {{r.title}}</summary><div class="gridList"><p>{{r.body}}</p><p>{{draft.body}}</p></div><button @click="Object.assign(draft,{title:r.title,body:r.body,...r.extra});changed()">恢复此版</button></details>
</template>
<template v-if="tab==='名片'">
<section><img v-if="profile?.body" :src="profile.body" referrerpolicy="no-referrer" class="w-full h-32 object-cover rounded-lg"/>
<h2>{{data.profile?.nickname}} · {{profile?.title}}</h2>
<b>{{data.year}} 年度设计报告</b><p>{{data.stats?.map((r:any)=>({work:'公开作品',review:'评鉴',comment:'回复',daily:'每日挑战'} as Record<string,string>)[r.kind]+' '+r.n).join(' · ')||'本年度暂无记录'}}</p>
<div class="row"><button v-for="r in rows('work').filter(x=>x.owner===data.profile?.uid)" :key="r.id" @click="tab='设计库';selected=r.id">{{r.title}}</button></div>
<details><summary>参赛履历与个人战报</summary>
<p v-for="h in data.history" :key="h.deadline">{{h.title}} · {{h.score}} 分</p>
<p v-for="m in data.matches" :key="m.round+m.name">第 {{(m.round-1)%30+1}} 轮 · {{m.name}} · {{m.score}} 分 · 第 {{m.position}} 名</p>
<p v-for="(l,i) in data.ledger" :key="i">第 {{(l.round-1)%30+1}} 轮 · {{l.reason}} {{l.delta}} · 余额 {{l.balance}}</p></details></section>
<details v-if="own"><summary>装扮名片</summary><div class="row"><input v-model="input.signature" placeholder="个人签名"/><input v-model="input.bg" placeholder="背景图 HTTPS 地址"/><select v-model="input.frame"><option value="">默认头像框</option><option>金环</option><option>朱红</option></select><button @click="write('profile',{title:input.signature,body:input.bg,tag:input.frame})">保存装扮</button></div></details>
<section><b>师徒与搭档</b>
<div class="row"><input v-model.number="input.uid" type="number" :placeholder="String(uid||'对方 UID')"/><select v-model="input.link"><option>师徒</option><option>搭档</option><option>合作</option></select><button @click="write('friend',{title:input.link,target:input.uid||uid})">发送邀请</button></div>
<div v-for="r in rows('friend')" :key="r.id" class="row">{{r.nickname}} → {{r.extra.to}} · {{r.title}} · {{r.extra.accepted?'已接受':'待确认'}} {{r.body}}<button v-if="!r.extra.accepted&&r.target===data.uid" @click="write('accept',{target:r.id})">接受</button><button @click="remove(r.id)">移除</button></div>
<div v-for="r in rows('block')" :key="r.id" class="row">{{r.title}} <button @click="remove(r.id)">解除屏蔽</button></div></section>
<section><b>留言板</b>
<div v-for="r in rows('wall')" :key="r.id" class="row">{{r.nickname}} · {{r.body}}<button v-if="own||r.owner===data.uid" @click="remove(r.id)">删除</button></div>
<div v-if="!own" class="row"><input v-model="input.wall" placeholder="给作者留言"/><button @click="write('wall',{target:uid,body:input.wall})">留言</button></div></section>
</template>
<template v-if="tab==='赛历'"><p>北京时间 · 在赛事概览中进入设计赛</p><section v-for="e in data.calendar" :key="e.id"><b>{{e.title}}</b><p>{{e.published?'已公示':Date.now()<e.deadline?'投稿中':'阅卷中'}} · {{date(e.deadline)}} 截止</p></section></template>
<template v-if="tab==='智能助手'">
<div class="row"><button :class="{chosen:!bot}" @click="bot=0">设计评审</button><button v-for="r in rows('bot')" :key="r.id" :class="{chosen:bot===r.target}" @click="bot=r.target">{{r.extra.avatar}} {{r.title}}</button></div>
<details><summary>自愿记忆 · 每次提问都会随问题发送给模型</summary><textarea v-model="input.memory" maxlength="300"/><button @click="write('config',{body:input.memory})">保存，留空即清除</button></details>
<section v-for="(h,i) in history" :key="i"><small>{{h.role==='user'?'我':'助手'}}</small><p>{{h.content}}</p></section>
<textarea v-model="input.prompt" rows="6" maxlength="6000" placeholder="请检查技能描述、规则冲突和潜在漏洞"/>
<button class="main" @click="ask(input.prompt||'')">发送给模型</button> <small>包含最近 6 条对话，会产生接口费用</small>
</template>
<template v-if="tab==='反馈'"><input v-model="input.issue" placeholder="问题标题"/><textarea v-model="input.detail" placeholder="复现步骤与期望结果，请勿提交密码"/><button class="main" @click="write('ticket',{title:input.issue,body:input.detail})">提交工单</button></template>
<template v-if="tab==='管理'">
<section v-if="ops.counts"><b>近 5 分钟在线 {{ops.counts.online||0}} · 日活 {{ops.counts.active}} · 系统内存使用 {{ops.memory}}% · 运行 {{Math.floor(ops.uptime/60)}} 分钟</b>
<p v-for="r in ops.calls" :key="r.model">{{r.model}} · 近 30 天成功 {{r.n}} 次 · 输入 {{r.ip}} / 输出 {{r.op}} tokens</p>
<p v-if="Number.isFinite(price)">按统一单价估算 {{price.toFixed(4)}} 元</p>
<details><summary>最近操作</summary><p v-for="r in ops.logs" :key="r.id">{{date(r.created)}} · #{{r.uid}} · {{r.path}} · {{r.status}}</p></details></section>
<template v-if="data.admin">
<section><b>备份与版本</b><div v-if="ops.enabled" class="row">
<button @click="systemJob('backup')">立即备份</button><button @click="systemJob('update')">更新至 main</button><button @click="systemJob('rollback')">回退上一版程序</button></div>
<p v-else>网页运维尚未启用。服务器执行 sudo /usr/local/lib/ink-web-maintenance enable 后可用。</p>
<small>每日北京时间 04:00 备份。数据库恢复需服务器确认，使用 sudo ink-admin backups 查询快照。</small></section>
<section><b>功能与维护</b><div class="row"><label><input type="checkbox" v-model="settings.noAI"/> 暂停 AI</label><label><input type="checkbox" v-model="settings.noWorks"/> 暂停设计发布</label><label><input type="checkbox" v-model="settings.noTopics"/> 暂停互动发帖</label><label><input type="checkbox" v-model="settings.maintenance"/> 维护模式</label></div>
<textarea v-model="settings.knowledge" placeholder="知识库 · 规则、社区术语与武将资料" maxlength="6000"/>
<div class="row"><input v-model="settings.stickers" placeholder="聊天表情，如 🥲 🤔"/><input v-model="settings.price" placeholder="每百万输入,输出单价（元）"/><button @click="write('policy',{...settings,body:settings.knowledge,title:settings.stickers,tag:settings.price})">保存设置</button></div></section>
<section><b>新增 / 替换助手</b><div class="row"><input v-model.number="input.slot" type="number" placeholder="槽位 1–20"/><input v-model="input.botName" placeholder="助手名称"/><input v-model="input.avatar" placeholder="头像表情"/><input v-model="input.model" placeholder="模型 ID"/></div><textarea v-model="input.persona" placeholder="人设和风格"/><button @click="write('bot',{target:input.slot,title:input.botName,body:input.persona,tag:input.model,avatar:input.avatar})">保存助手</button>
<div v-for="r in rows('bot')" :key="r.id" class="row">{{r.target}} · {{r.title}} <button @click="remove(r.id)">删除</button></div></section>
<section><b>运营授权</b><div class="row"><input v-model.number="input.grantee" type="number" placeholder="用户 UID"/><label><input type="checkbox" v-model="input.curate"/> 佳作与留言</label><label><input type="checkbox" v-model="input.monitor"/> 监控与日志</label><label><input type="checkbox" v-model="input.tickets"/> 工单</label><button @click="write('grant',{target:input.grantee,monitor:input.monitor,curate:input.curate,tickets:input.tickets})">覆盖权限</button></div>
<p v-for="g in ops.grants" :key="g.target">#{{g.target}} · {{g.extra}}</p></section>
</template></template>
<template v-if="tab==='反馈'||tab==='管理'"><section v-for="r in rows('ticket')" :key="r.id"><b>{{r.nickname}} · {{r.title}}</b><p>{{r.body}}</p><p>{{r.extra.reply||'待处理'}}</p><div v-if="tab==='管理'&&(data.admin||data.rights.tickets)" class="row"><input v-model="input['reply'+r.id]" placeholder="处理说明"/><button @click="write('reply',{target:r.id,body:input['reply'+r.id]})">答复</button></div></section></template>
</fieldset></component></Teleport>
</template>
<style scoped>
.hub{margin:auto;width:min(920px,96vw);height:min(820px,92dvh);overflow:auto;color:var(--ink-1);background:var(--surface);border:1px solid var(--hairline);border-radius:18px;padding:clamp(12px,3vw,28px);font-size:var(--text-sm);overflow-wrap:anywhere}
.hub-inline{margin:0;width:100%;height:auto;border-radius:var(--radius-md);padding:clamp(12px,2vw,20px)}
.hub::backdrop{background:color-mix(in srgb,var(--ink-1) 18%,transparent);backdrop-filter:blur(5px)}
header,nav,.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
header{justify-content:space-between;font-size:var(--text-lg)}
nav{border-bottom:1px solid var(--hairline);padding-bottom:12px}
section,details,.card{background:var(--well);border-radius:12px;margin:10px 0;padding:16px;min-width:0}
.hub :is(input:not([type=checkbox]),textarea,button,select){max-width:100%;border:1px solid var(--hairline);border-radius:9px;padding:8px 12px;color:inherit;background:var(--surface)}
.hub input:not([type=checkbox]){flex:1;min-width:130px}
textarea{display:block;width:100%;margin:12px 0}
.hub button:hover,.hub .chosen,[role=status]{color:var(--accent);border-color:var(--accent)}
.hub .main{background:var(--accent);color:var(--accent-ink)}
.gridList{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:12px}
.card{text-align:left;display:grid;gap:8px}
small{color:var(--ink-2)}
p{white-space:pre-wrap;margin:10px 0;line-height:1.7}
summary,button{cursor:pointer}
fieldset{min-width:0}
@media(max-width:767px){
  dialog.hub[open]{width:100%;height:100%;max-height:none;max-width:none;border:0;border-radius:0;padding-block:calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-bottom))}
  .hub-inline{border-radius:var(--radius-md);padding:12px;border-color:var(--hairline)}
  .hub-inline nav{display:flex;flex-wrap:nowrap;overflow-x:auto;gap:6px;padding:4px;border-bottom:0;border-radius:var(--radius-md);background:var(--well);scrollbar-width:none}
  .hub-inline nav::-webkit-scrollbar{display:none}
  .hub-inline nav button{flex-shrink:0;padding:6px 10px;border:0;border-radius:var(--radius-sm);background:transparent;font-size:var(--text-xs);font-weight:500;color:var(--ink-2)}
  .hub-inline nav button.chosen{background:var(--surface);color:var(--accent);font-weight:600;box-shadow:var(--shadow-sm)}
  dialog.hub header{position:sticky;top:0;background:var(--surface);z-index:1}
}
</style>
