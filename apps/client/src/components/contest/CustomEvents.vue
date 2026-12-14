<script setup lang="ts">
import {ref,reactive} from 'vue';
import {z} from 'zod';
import {useTools} from '@/api/tools';
const event=z.object({id:z.number(),title:z.string(),rules:z.string(),deadline:z.number(),entries:z.number(),max_score:z.number(),published:z.number()});
const grade=z.object({points:z.number(),comment:z.string()});
const schema=z.object({list:event.array(),event:event.optional(),admin:z.boolean(),judge:z.boolean(),open:z.boolean().optional(),mine:z.string().optional(),
  entries:z.array(z.object({id:z.number(),body:z.string(),points:z.number().nullish(),comment:z.string().nullish(),nickname:z.string().optional(),
    count:z.number().optional(),score:z.number().nullable().optional(),reviews:grade.array().optional()})).optional()});
const data=ref<z.infer<typeof schema>>(),body=ref(''),publish=ref(false);
const form=reactive({title:'',rules:'',end:'',max:10});
const {send,busy,message}=useTools(schema);
async function run(op='events',args:Record<string,unknown>={}){
  if(busy.value)return;
  const result=await send({op,event:data.value?.event?.id,...args},op==='events'?'':'已保存');
  if(!result)return;
  if(op==='grade'){
    for(const entry of result.entries??[]){
      const draft=data.value?.entries?.find(e=>e.id===entry.id);
      if(draft&&entry.id!==args.entry){entry.points=draft.points;entry.comment=draft.comment}
    }
  }
  data.value=result;publish.value=false;body.value=result.mine||'';
  if(op==='create'){form.title='';form.rules='';form.end=''}
}
function create(){void run('create',{...form,event:null,deadline:Date.parse(form.end+'+08:00')})}
</script>
<template>
<details class="tools" @toggle="($event.target as HTMLDetailsElement).open && !data && run()">
  <summary>更多赛事 · 自定义设计赛</summary>
  <p>个人赛 · 每人一稿 · 截止后匿名阅卷 · 按评委平均分排名</p>
  <details v-if="data?.admin">
    <summary>＋ 创建赛事</summary>
    <form @submit.prevent="create">
      <div class="line">
        <input v-model.trim="form.title" placeholder="赛事名称" maxlength="60" required />
        <label>投稿截止（北京时间） <input v-model="form.end" type="datetime-local" required /></label>
        <label>满分 <input v-model.number="form.max" type="number" min="1" max="1000" required /></label>
      </div>
      <textarea v-model.trim="form.rules" maxlength="3000" placeholder="赛题、投稿格式和评分标准" rows="4" required />
      <button :disabled="busy">创建并开放投稿</button>
    </form>
  </details>
  <div class="line">
    <select v-if="data?.event" :value="data.event.id" :disabled="busy" aria-label="选择赛事" @change="run('events',{event:Number(($event.target as HTMLSelectElement).value)})">
      <option v-for="e in data.list" :value="e.id" :key="e.id">{{e.title}} · {{e.entries}} 稿</option>
    </select>
    <button :disabled="busy" @click="run()">刷新</button>
    <span v-if="data&&!data.event">暂无赛事</span><span role="status" class="text-accent">{{message}}</span>
  </div>
  <article v-if="data?.event">
    <b>{{data.event.title}} · {{data.event.published?'已公示':data.open?'投稿中':'阅卷中'}}</b>
    <p>{{data.event.rules}}</p>
    <small>北京时间 {{new Date(data.event.deadline).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}} 截止 · 满分 {{data.event.max_score}}</small>
    <form v-if="data.open&&!data.judge&&!data.admin" @submit.prevent="run('enter',{body})">
      <textarea v-model.trim="body" required maxlength="6000" rows="6" placeholder="在此填写作品，请勿署名" />
      <button :disabled="busy">{{data.mine?'更新投稿':'提交作品'}}</button>
    </form>
    <p v-else-if="data.mine&&!data.event.published">我的投稿 · {{data.mine}}</p>
    <div v-if="data.admin&&!data.open&&!data.event.published" class="line">
      <button :disabled="busy" @click="publish=true">公布成绩</button>
      <template v-if="publish"><span>将公开作品、作者及匿名评语，并停止评分。</span><button :disabled="busy" @click="run('release')">确认公布</button><button @click="publish=false">取消</button></template>
    </div>
    <article v-for="(entry,i) in data.entries" :key="entry.id">
      <b>{{data.event.published?'第 '+(i+1)+' 名':'稿件 '+entry.id}} {{entry.nickname}}</b>
      <span v-if="entry.count"> · {{entry.score}} 分（{{entry.count}} 评）</span>
      <p>{{entry.body}}</p>
      <form v-if="data.judge&&!data.event.published" class="line" @submit.prevent="run('grade',{entry:entry.id,points:entry.points,comment:entry.comment||''})">
        <input v-model.number="entry.points" type="number" min="0" step="0.01" :max="data.event.max_score" required placeholder="分数" />
        <input v-model="entry.comment" maxlength="1200" placeholder="评语" /><button :disabled="busy">保存评分</button>
      </form>
      <p v-for="(r,j) in entry.reviews" :key="j">评委 {{j+1}} · {{r.points}} 分 · {{r.comment||'无评语'}}</p>
    </article>
  </article>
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
</style>
