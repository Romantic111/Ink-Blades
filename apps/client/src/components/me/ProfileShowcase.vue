<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import { z } from 'zod';
import { useTools } from '@/api/tools';
const props = defineProps<{uid:number; edit?:boolean}>();
const medal=z.object({id:z.number(),label:z.string()});
const post=z.object({id:z.number(),body:z.string()});
const schema=z.object({
  signature:z.string(),background:z.string(),frame:z.string(),theme:z.string(), tags:z.string(), motto:z.string(), badges:medal.array(), featured:post.optional(),
  medals:medal.array().optional(), posts:post.array().optional(), memory:z.string().optional(),
  stats:z.object({posts:z.number(),likes:z.number(),fans:z.number(),works:z.number(),best:z.number().nullable()})
});
const profile=ref<z.infer<typeof schema>>();
const {send,busy,message}=useTools(schema);
const editing=ref(false);
const themes=['朱砂','青竹','玄墨','琥珀'];
const form=ref({theme:'朱砂',tags:'',motto:'',memory:'',pinned:0,medals:[] as number[]});
const tags=computed(()=>profile.value?.tags.split(/[，,、\s]+/).filter(Boolean));
function reset(){
  const p=profile.value;
  if(p) form.value={theme:p.theme,tags:p.tags,motto:p.motto,memory:p.memory||'',pinned:p.featured?.id||0,medals:p.badges.map(m=>m.id)};
}
async function load(save=false){
  const result=await send(save?{op:'decorate',uid:props.uid,...form.value}:{op:'profile',uid:props.uid},save?'主页已更新':'');
  if(result){profile.value=result;reset();editing.value=false}
}
watch(()=>props.uid,()=>{profile.value=undefined;editing.value=false;void load()},{immediate:true});
</script>
<template>
<section v-if="profile" class="show rounded-xl border border-line bg-surface p-4 space-y-3 text-sm text-ink-1" :data-theme="editing?form.theme:profile.theme">
  <div class="flex items-center justify-between"><strong class="text-base">设计师名片</strong>
    <button v-if="edit && profile.medals" class="text-accent" @click="reset();editing=!editing">{{ editing?'取消':'装扮主页' }}</button>
  </div>
  <template v-if="!editing">
    <img v-if="profile.background" :src="profile.background" referrerpolicy="no-referrer" class="h-32 w-full rounded-lg object-cover" alt=""/>
    <div v-if="profile.frame||profile.signature" class="flex items-center gap-3"><img :src="'/api/platform/avatar/'+uid" alt="" class="size-12 rounded-full border-2" :class="profile.frame==='朱红'?'border-accent':profile.frame==='金环'?'border-amber-400':'border-line'"/>{{profile.signature}}</div>
    <p v-if="profile.motto" class="break-words">{{ profile.motto }}</p>
    <div v-if="tags?.length || profile.badges.length" class="flex flex-wrap gap-2">
      <span v-for="m in profile.badges" :key="m.id" class="rounded-full bg-accent-soft px-2 py-1 text-accent">✦ {{ m.label }}</span>
      <span v-for="(t,i) in tags" :key="i" class="max-w-full break-all rounded-full bg-well px-2 py-1"># {{ t }}</span>
    </div>
    <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
      <div v-for="(value,label) in {广场作品:profile.stats.posts,获赞:profile.stats.likes,粉丝:profile.stats.fans,合格设计:profile.stats.works,单稿最高:profile.stats.best}" :key="label">
        <strong class="block text-lg tabular-nums">{{ value??'—' }}</strong><small class="text-ink-2">{{ label }}</small>
      </div>
    </div>
    <details v-if="profile.featured" class="rounded-lg bg-well p-3"><summary class="cursor-pointer truncate">置顶 · {{ profile.featured.body || '图片作品' }}</summary><p class="mt-2 whitespace-pre-wrap break-words">{{ profile.featured.body }}</p></details>
  </template>
  <form v-else class="grid gap-3" @submit.prevent="load(true)">
    <label>背景色调<select v-model="form.theme"><option v-for="t in themes" :key="t">{{ t }}</option></select></label>
    <label>个人宣言<input v-model="form.motto" maxlength="100" /></label>
    <label>设计标签 · 逗号分隔<input v-model="form.tags" maxlength="60" placeholder="机制流，史实党" /></label>
    <label>置顶广场作品 · 正文预览<select v-model="form.pinned"><option :value="0">不置顶</option><option v-for="p in profile.posts" :key="p.id" :value="p.id">{{ p.body || '图片作品 '+p.id }}</option></select></label>
    <div v-if="profile.medals?.length">佩戴勋章 · 按勾选顺序展示，最多 3 枚
      <label v-for="m in profile.medals" :key="m.id" class="inline-flex gap-1 ml-3"><input type="checkbox" v-model="form.medals" :value="m.id" :disabled="form.medals.length>=3&&!form.medals.includes(m.id)" />{{ m.label }} {{form.medals.includes(m.id)?form.medals.indexOf(m.id)+1:''}}</label>
    </div>
    <label>貂蝉记忆 · 自愿填写<input v-model="form.memory" maxlength="160" placeholder="叫我阿墨，喜欢短技能，点评时直接挑毛病" />
      <small>仅你能查看此设置。公开 @ 貂蝉时会随消息发送给模型，回复可能提及这些内容。请勿填写隐私，清空保存即删除。</small>
    </label>
    <button :disabled="busy" class="bg-accent text-accent-ink rounded-lg p-2">保存主页</button>
  </form>
  <small role="status">{{ message }}</small>
</section>
<p v-else-if="message && edit" class="text-accent">{{ message }}</p>
</template>
<style scoped>
.show{--tint:var(--accent);background-image:linear-gradient(120deg,color-mix(in srgb,var(--tint) 14%,transparent),transparent 65%);border-top:3px solid var(--tint)}
.show[data-theme="青竹"]{--tint:var(--profile-jade)}
.show[data-theme="玄墨"]{--tint:var(--ink-1)}
.show[data-theme="琥珀"]{--tint:var(--profile-amber)}
input:not([type=checkbox]),select{display:block;width:100%;min-width:0;padding:8px;background:var(--surface);border:1px solid var(--hairline);border-radius:8px}
label{min-width:0}
</style>
