<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { z } from 'zod';
import { compressImageToJpeg } from '@/utils/imageCompress';
import { platformApi as api } from '@/api/client';
import { fetchAuthorizedMedia } from '@/adapters/media';
import { layerSchema } from './model';
import { apiRequest, getApiBaseUrl } from '@/adapters/http';
import silverCover from './白银之城.jpg';
import noticeCover from './告示牌.jpg';
import { useAuthStore } from '@/stores/auth';
import type { PortfolioCard, ContestArchiveEntry } from '@/api/schemas';
import {
  initial,
  layer,
  draw,
  labels,
  themes,
  layoutSchema,
  factions,
  parseDraft,
  type Layer,
  type Design,
} from './model';
import { localPacks, versions, importPsd } from './storage';

defineProps<{ cards: PortfolioCard[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const uid = useAuthStore().user!.uid;
const modal = ref<HTMLDialogElement>();
const canvas = ref<HTMLCanvasElement>();
const d = ref(initial()),
  index = ref(2);
const active = computed(() => d.value.layers[index.value]);
const info = ref(''),
  overflow = ref(false),
  busy = ref(false),
  snap = ref(true);
const draft = ref(''),
  templateName = ref(''),
  previews = ref<string[]>([]);
const history = ref<Awaited<ReturnType<typeof versions>>>([]);
const columns = ref<{ id: number; title: string }[]>([]),
  column = ref<number>();
const seasons = ref<{ id: number; name: string }[]>([]),
  archive = ref<ContestArchiveEntry[]>([]);
const items = ref<
  { id: number; name: string; mine: number; revision: number }[]
>([]);
const path = '/api/portfolio/templates';
const tab=ref('模板')
const previewOnly=ref(false)
const library=ref<File[]>([])
const communityPacks = [
  { name: '白银之城', slug: 'silver-city', cover: silverCover },
  { name: '告示牌', slug: 'notice-board', cover: noticeCover },
]
function installedPack(name: string) {
  return library.value.find(file => file.name === name + '.ibpack')
}
async function openCommunityPack(pack: typeof communityPacks[number]) {
  const file = installedPack(pack.name)
  if (file) return readPack(file)
  info.value = '正在下载' + pack.name + '…'
  const response = await fetch(getApiBaseUrl() + '/client-hot/community-packs/' + pack.slug + '.ibpack')
  if (!response.ok) throw Error('模板下载失败，请稍后重试')
  await readPack(new File([await response.blob()], pack.name + '.ibpack'), true)
}
const packSchema=layoutSchema.extend({name:z.string().trim().min(1).max(40),source:z.string().trim().min(1).max(40)})
const packLayer=(l:Layer)=>l.kind==='image'&&l.label?.startsWith('模板底图 · ')
const currentPack=computed(()=>d.value.layers.find(packLayer)?.label?.slice(7))
const pageTabs=['模板','文字','素材','版本','社区']
function setPreset(i:number){
 const value=snapshot()
 if(currentPack.value){
 const base=initial()
 value.layers=[...value.layers.filter(l=>l.kind==='image'&&!packLayer(l)&&!['模板立绘','引文','扩展名'].includes(l.label||'')),...base.layers]
 }
 d.value=presetFrom(value,i)
 index.value=d.value.layers.findIndex(l=>l.kind==='name')
 if(index.value<0)index.value=0
}
function usePack(pack:z.infer<typeof packSchema>){
 const custom=d.value.layers.filter(l=>l.kind==='image'&&!packLayer(l)&&!['模板立绘','引文','扩展名'].includes(l.label||''))
 const layers=pack.layers.map(l=>({...l}))

 d.value={...d.value,theme:pack.theme,layers:[...layers,...custom]}
 index.value=Math.max(0,layers.findIndex(l=>l.kind==='name'))
 info.value=pack.name+' · 来源：'+pack.source
}
function installPack(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0]
 input.value=''
 if(!file)return
 run(()=>readPack(file,true))
}
async function readPack(file:File,install=false){
 if(file.size>12000000)throw Error('模板包过大')
 const parsed=packSchema.safeParse(JSON.parse(await file.text()))
 if(!parsed.success||!parsed.data.layers.some(packLayer))throw Error('请选择有效的 IB 模板包')
 const pack=parsed.data
 await loadImages(pack.layers)
 if(install)library.value=await localPacks(uid,file)
 usePack(pack)
}
function appendSkill(){
 if(d.value.skills.length+8>1800)return
 d.value.skills+=(d.value.skills?'\n':'')+'【新技能】'
}

watch(tab,()=>paint())
function presetFrom(value:Design,i: number) {
  value.theme = i;

  for (const l of value.layers) {
    if (l.kind === 'skills') {
      Object.assign(
        l,
        i === 1
          ? { x: 320, y: 360, w: 392, h: 650 }
          : i === 2
            ? { x: 44, y: 540, w: 662, h: 468 }
            : { x: 38, y: 680, w: 674, h: 332 },
      );
    }
    if (l.kind === 'name')
      Object.assign(
        l,
        i === 1
          ? { x: 55, y: 152, w: 130, h: 500 }
          : { x: 54, y: 126, w: 610, h: 110 },
      );
  }
  return value;
}
const pictures = new Map<string, HTMLImageElement>();
const snapshot = () => ({
  ...d.value,
  layers: d.value.layers.map((l) => ({ ...l })),
});
let past: Design[] = [],
  future: Design[] = [],
  last = snapshot(),
  drag: ReturnType<typeof start> | undefined;
let saved = last;
function closeStudio() {
  if (last === saved || window.confirm('当前修改未保存，确定关闭设计工坊？'))
    emit('close');
}
function record() {
  if (replaying) return;
  const now = snapshot();
  past.push(last);
  if (past.length > 35) past.shift();
  future = [];
  last = now;
}
function undo(redo = false) {
  const value = (redo ? future : past).pop();
  if (!value) return;
  (redo ? past : future).push(last);
  last = value;
  replaying = true;
  d.value = { ...value, layers: value.layers.map((l) => ({ ...l })) };
  index.value = Math.min(index.value, d.value.layers.length - 1);
}
let face: FontFace | undefined;
async function paint() {
  const el = canvas.value;
  if (!el) return;
  overflow.value = draw(el.getContext('2d')!, d.value, pictures);
  if (previews.value.length && (drag || tab.value!=='模板')) return;
  const temp = document.createElement('canvas');
  temp.width = 150;
  temp.height = 210;
  const ctx = temp.getContext('2d')!;
  ctx.scale(0.2, 0.2);
  previews.value = themes.map((_, i) => {
    draw(ctx, presetFrom({...initial(),name:d.value.name,title:d.value.title,hp:d.value.hp,faction:d.value.faction,skills:d.value.skills},i), pictures, i);
    return temp.toDataURL();
  });
}
async function run(job: () => Promise<unknown>) {
  if (busy.value) return;
  busy.value = true;
  info.value = '';
  try {
    await job();
  } catch (e) {
    info.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function loadImages(layers: Layer[]) {
  for (const l of layers) {
    if (!l.src || pictures.has(l.src)) continue;
    const img = new Image();
    img.src = l.src;
    await img.decode();
    pictures.set(l.src, img);
  }
}
async function restore(value: Design) {
  await loadImages(value.layers);
  const next = value.font
    ? await new FontFace(
        'WorkshopFont' + value.font.length,
        'url(' + value.font + ')',
      ).load()
    : undefined;
  if (face) document.fonts.delete(face);
  face = next;
  if (face) document.fonts.add(face);
  if (value.font !== d.value.font) {
    past = [];
    future = [];
    last = value;
    replaying = true;
  }
  d.value = { ...value, layers: value.layers.map((l) => ({ ...l })) };
  index.value = 0;
}
watch(
  d,
  () => {
    if (!drag) record();
    replaying = false;
    paint();
  },
  { deep: true },
);
let replaying = false;
async function save() {
  const current = last;
  history.value = await versions(uid, snapshot());
  saved = current;
  info.value = '已保存本机版本';
}
async function list() {
  items.value = (
    await apiRequest(path, {
      method: 'GET',
      schema: z.object({
        items: z.array(
          z.object({
            id: z.number(),
            name: z.string(),
            mine: z.number(),
            revision: z.number(),
          }),
        ),
      }),
    })
  ).items;
}
onMounted(() => {
  modal.value?.showModal();
  localPacks(uid).then(files=>library.value=files).catch(()=>info.value='本机模板库暂不可用');
  paint();
  run(async () => {
    await Promise.all([
      versions(uid).then((v) => (history.value = v)),
      list(),
      api.getColumns({ mine: true }).then((v) => (columns.value = v.columns)),
      api.getSeasons().then((v) => (seasons.value = v.seasons)),
    ]);
  });
});
onUnmounted(() => {
  if (face) document.fonts.delete(face);
});
function add(l: Layer) {
  d.value.layers.push(l);
  index.value = d.value.layers.length - 1;
}
function move(delta: number) {
  const layers = d.value.layers;
  const target = index.value + delta;
  if (!layers[target]) return;
  layers.splice(target, 0, ...layers.splice(index.value, 1));
  index.value = target;
}
function remove() {
  if (d.value.layers.length === 1) return;
  d.value.layers.splice(index.value, 1);
  index.value = Math.max(0, index.value - 1);
}
function start(e: PointerEvent, mode: string) {
  const rect = canvas.value!.getBoundingClientRect();
  const scale = 750 / rect.width;
  const x = (e.clientX - rect.left) * scale,
    y = (e.clientY - rect.top) * scale;
  if (mode === 'pick') {
    const hit = d.value.layers
      .map(
        (l) =>
          !l.hidden &&
          l.kind !== 'frame' && !packLayer(l) &&
          x >= l.x &&
          x <= l.x + l.w &&
          y >= l.y &&
          y <= l.y + l.h,
      )
      .lastIndexOf(true);
    if(hit<0)return;
    index.value=hit;
    mode = 'move';
  }
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  return { mode, scale, x: e.clientX, y: e.clientY, l: { ...active.value } };
}
function transform(e: PointerEvent) {
  if (!drag) return;
  const { mode, x, y, l, scale } = drag;
  const dx = (e.clientX - x) * scale,
    dy = (e.clientY - y) * scale;
  const a = active.value;
  if (mode === 'size') {
    a.w = Math.max(16, Math.round(l.w + dx));
    a.h = Math.max(16, Math.round(e.shiftKey ? (a.w * l.h) / l.w : l.h + dy));
  } else if (mode === 'rotate') {
    a.angle = Math.round(l.angle + dx / 2) % 360;
  } else {
    const align = (v: number, len: number, total: number, axis: 'x' | 'y') => {
      const points = [
        0,
        total / 2,
        total,
        ...d.value.layers
          .filter((b) => b !== a && !b.hidden)
          .flatMap((b) => {
            const n = axis === 'x' ? b.w : b.h;
            return [b[axis], b[axis] + n / 2, b[axis] + n];
          }),
      ];
      const distances = points
        .flatMap((p) => [p - v, p - v - len / 2, p - v - len])
        .sort((a, b) => Math.abs(a) - Math.abs(b));
      return Math.round(
        v +
          (snap.value && !e.altKey && Math.abs(distances[0]) < 7
            ? distances[0]
            : 0),
      );
    };
    a.x = align(l.x + dx, l.w, 750, 'x');
    a.y = align(l.y + dy, l.h, 1050, 'y');
  }
}
function finish() {
  if (drag) {
    drag = undefined;
    record();
  }
}
function key(e: KeyboardEvent) {
  if ((e.target as HTMLElement).matches('textarea,input,select')) return;
  const k = e.key.toLowerCase();
  const step = e.shiftKey ? 10 : 1;
  if (e.ctrlKey || e.metaKey) {
    if (k === 's') run(save);
    else if (k === 'z' || k === 'y') undo(e.shiftKey || k === 'y');
    else return;
  } else if (k === 'delete') remove();
  else if (k === 'arrowleft') active.value.x -= step;
  else if (k === 'arrowright') active.value.x += step;
  else if (k === 'arrowup') active.value.y -= step;
  else if (k === 'arrowdown') active.value.y += step;
  else return;
  e.preventDefault();
}
function upload(e: Event, font = false) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = '';
  if (!file) return;
  run(async () => {
    if (file.size > 64000000) throw Error('文件超过 64 MB');
    if (!font && /\.psd$/i.test(file.name)) {
      const layers = await importPsd(file);
      await loadImages(layers);
      layers.forEach(add);
      info.value = '已导入图层。选中文字层即可改字或切回原像素，请核对特效。';
      return;
    }
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    if (font) {
      await restore({ ...d.value, font: src });
      past = [];
      future = [];
      last = snapshot();
      return;
    }
    if (!/^data:image\/(png|jpeg|webp);/.test(src))
      throw Error('请使用 PNG、JPEG 或 WebP');
    await loadImages([{ ...layer('image', 0, 0, 1, 1), src }]);
    const img = pictures.get(src)!;
    const h = Math.round((img.height * 750) / img.width);
    const photo=d.value.layers.find(l=>l.label==='模板立绘')
    if(photo&&currentPack.value){
      const silver=currentPack.value.includes('白银之城')
      const [x,y,w,height]=silver?[19,69,712,592]:[61,200,286,357]
      const scale=Math.max(w/img.width,height/img.height)
      Object.assign(photo,{src,x:x+(w-img.width*scale)/2,y:y+(height-img.height*scale)/2,w:img.width*scale,h:img.height*scale,hidden:false,angle:0})
      index.value=d.value.layers.indexOf(photo)
      return
    }
    d.value.layers.unshift({
      ...layer('image', 0, Math.round((750 - h) / 2), 750, h),
      src,
      label: file.name.slice(0, 100),
    });
    index.value = 0;
  });
}
async function publish() {
  const layout = layoutSchema.parse({
    theme: d.value.theme,
    layers: d.value.layers.map(({ text, ...l }) =>
      text === undefined
        ? l
        : { ...l, label: '文字占位', src: undefined, useText: true },
    ),
  });
  const body = { name: templateName.value, ...layout };
  if (JSON.stringify(body).length > 475000)
    throw Error('模板过大，请移除大图后再发布');
  await apiRequest(path, {
    method: 'POST',
    body,
    schema: z.object({ ok: z.boolean() }),
  });
  await list();
  info.value = '模板已公开';
}
async function apply(id: number) {
  const layout = await apiRequest(path + '?id=' + id, {
    method: 'GET',
    schema: layoutSchema,
  });
  await loadImages(layout.layers);
  Object.assign(d.value, layout);
  index.value = 0;
}
function validate() {
  const { name, title, skills, hp } = d.value;
  if (![name, title, skills, hp].every((s) => s.trim()))
    throw Error('请填写完整卡面文字');
  if (overflow.value) throw Error('文字溢出，请调整描述框或字号');
}
async function share(target: string) {
  validate();
  const { name, title, skills, hp, faction } = d.value;
  if (target === 'contest') {
    localStorage.setItem(
      'workshop-entry-' + uid,
      JSON.stringify({ generalName: name, title, skill: skills, hp }),
    );
    info.value =
      '已准备稿件，请在赛事工作台的投稿表单点击「填入工坊稿件」，核对后提交';
    return;
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.value!.toBlob((b) =>
      b ? resolve(b) : reject(Error('图像编码失败')),
    ),
  );
  const limit = target === 'feed' ? 175000 : 515000;
  const { dataUrl: image, base64 } = await compressImageToJpeg(blob, {
    maxBase64Length: limit,
  });
  if (base64.length > limit) throw Error('卡图过大，请简化图片');
  if (target === 'portfolio') {
    await api.savePortfolioCard({
      title,
      generalName: name,
      skills,
      hp,
      faction,
      image,
    });
    emit('saved');
    info.value = '已新增作品卡';
  } else {
    await api.createFeedPost({
      scope: 'blog',
      body:
        '#DIY# ' +
        title +
        ' · ' +
        name +
        ' ' +
        faction +
        ' ' +
        hp +
        '\n' +
        skills,
      images: [base64],
      columnId: column.value,
    });
    info.value = '已发布到广场' + (column.value ? '与专栏' : '');
  }
}
function download() {
  const a = document.createElement('a');
  a.href = canvas.value!.toDataURL();
  a.download = d.value.name + '.png';
  a.click();
}
const cloudPath = '/api/portfolio/versions';
const cloud = ref<
  { id: number; name: string; created: number; archiveId: number | null }[]
>([]);
const cloudDesign = z.object({
  source: z.string().default(''),
  name: z.string(),
  title: z.string(),
  hp: z.string(),
  faction: z.enum(factions),
  skills: z.string(),
  font: z.string().regex(/^(?:data:[a-zA-Z0-9.+/-]*;base64,[a-zA-Z0-9+/=]+)?$/),
  theme: z.number().int().min(0).max(2),
  layers: z.array(layerSchema).min(1).max(200),
});
async function refreshCloud() {
  cloud.value = (
    await apiRequest(cloudPath, {
      method: 'GET',
      schema: z.object({
        versions: z.array(
          z.object({
            id: z.number(),
            name: z.string(),
            created: z.number(),
            archiveId: z.number().nullable(),
          }),
        ),
      }),
    })
  ).versions;
}
async function cloudSave(w?: ContestArchiveEntry) {
  const current = last;
  const parsed = cloudDesign.safeParse(snapshot());
  if (!parsed.success)
    throw Error('请检查图层数量（最多 200 层）、尺寸、坐标与文件格式');
  const design = parsed.data;
  if (w) design.source = sourceLabel(w);
  const body = { design, archiveId: w?.id };
  if (JSON.stringify(body).length > 12000000)
    throw Error('云端单稿限 1200 万字符，请精简图片或字体，也可保存本机版本');
  await apiRequest(cloudPath, {
    method: 'POST',
    body,
    schema: z.object({ ok: z.boolean() }),
  });
  if (!w) saved = current;
  await refreshCloud();
  info.value = w ? '已私密关联，不改变殿堂展示内容' : '已保存到个人云端';
}
async function openCloud(id: number) {
  const res = await apiRequest(cloudPath + '?id=' + id, {
    method: 'GET',
    schema: z.object({ design: cloudDesign }),
  });
  await restore(res.design);
}
async function deleteCloud(id: number) {
  if (!window.confirm('确认删除这个云端版本？')) return;
  await apiRequest(cloudPath, {
    method: 'POST',
    body: { remove: id },
    schema: z.object({ ok: z.boolean() }),
  });
  await refreshCloud();
}
async function loadCard(c: PortfolioCard) {
  if (!c.imageUrl) return;
  const url = await fetchAuthorizedMedia(c.imageUrl);
  if (!url) throw Error('读取卡图失败');
  const blob = await (await fetch(url)).blob();
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const image = layerSchema.parse({
    ...layer('image', 0, 0, 750, 1050),
    src,
    label: '原卡图 · ' + c.generalName,
  });
  await loadImages([image]);
  const img = pictures.get(src)!;
  const scale = Math.min(750 / img.width, 1050 / img.height);
  image.w = img.width * scale;
  image.h = img.height * scale;
  image.x = (750 - image.w) / 2;
  image.y = (1050 - image.h) / 2;
  add(image);
}
const seasonName = ref('');
function sourceLabel(w: ContestArchiveEntry) {
  return [
    seasonName.value,
    w.rankLabel,
    w.awardTitle,
    w.workTitle,
    w.authorName,
  ]
    .filter(Boolean)
    .join(' · ');
}
function fromArchive(w: ContestArchiveEntry) {
  d.value.source = sourceLabel(w);
  Object.assign(d.value, {
    name: w.workTitle,
    title: w.title || w.awardTitle,
    hp: w.hp || '4',
    faction: factions.find((f) => f === w.faction) || '群',
    skills:
      w.skills.map((s) => '【' + s.name + '】' + s.desc).join('\n') ||
      w.summary,
  });
}
const fields = {
  x: '横坐标',
  y: '纵坐标',
  w: '宽度',
  h: '高度',
  angle: '旋转°',
  size: '字号',
};
</script>
<template>
  <dialog
    ref="modal"
    class="studio"
    @keydown="key"
    @cancel.prevent="closeStudio"
  >
    <header>
      <strong><img src="@/assets/ink-blades-logo.png" alt=""/>设计工坊</strong>
      <span class="work-title">{{ d.name || '未命名武将' }}</span>
      <button @click="previewOnly=!previewOnly">{{previewOnly?'继续编辑':'预览'}}</button>
      <button @click="undo()">撤销</button
      ><button @click="undo(true)">重做</button>
      <button @click="run(save)">保存版本</button
      ><button class="primary" :disabled="overflow" @click="download">导出 PNG</button>
      <button @click="closeStudio">关闭</button>
    </header>
    <p v-if="busy||info||overflow" role="status">
      {{ busy ? '处理中…' : info }}
      {{ overflow ? '文字溢出，请扩大文本框或缩小字号' : '' }}
    </p>
    <main :class="{focus:previewOnly}">
      <aside>
        <nav><button v-for="t in pageTabs" :key="t" :aria-pressed="tab===t" @click="tab=t">{{t}}</button></nav>
        <div v-show="tab==='模板'">
          <h3>我的模板</h3>
          <label class="upload">＋ 导入模板包<input type="file" accept=".ibpack" @change="installPack" /></label>
          <small>选择 .ibpack 文件安装到本机。同名文件会更新，移除模板保留已保存的版本。</small>
          <div class="installed" v-for="p in library" :key="p.name"><button @click="run(()=>readPack(p))">{{p.name.replace(/\.ibpack$/i,'')}}</button><button @click="run(async()=>{library=await localPacks(uid,undefined,p.name)})">移除</button></div>
          <h3>内置模板</h3>
          <div class="strip"><button v-for="(src,i) in previews" :key="i" :aria-pressed="!currentPack&&i===d.theme" @click="setPreset(i)"><img :src="src" alt="" />{{themes[i]}}</button></div>
          <h3>社区模板</h3>
          <div class="strip">
            <button v-for="pack in communityPacks" :key="pack.slug" :disabled="busy"
              :aria-pressed="!!currentPack?.startsWith(pack.name + ' · ')" @click="run(()=>openCommunityPack(pack))">
              <img :src="pack.cover" alt="" />{{pack.name}}
              <small>来源：绯瞳</small>
              <span>{{installedPack(pack.name) ? '使用模板' : '下载并使用'}}</span>
            </button>
          </div>
          <button class="pack" v-for="t in items" :key="t.id" @click="run(()=>apply(t.id))">{{t.name}} · v{{t.revision}}</button>
          <button class="primary next" @click="tab='文字'">编辑武将资料 →</button>
        </div>
        <div v-show="tab==='文字'">
        <h3>武将资料</h3>
        <div class="grid2">
        <label>称号
        <input
          v-model="d.title"
          maxlength="40"
          aria-label="称号"
          placeholder="称号"
        />
        </label><label>武将名<input
          v-model="d.name"
          maxlength="24"
          aria-label="武将名"
          placeholder="武将名"
        />
        </label><label>势力<select v-model="d.faction" aria-label="势力">
          <option v-for="f in factions" :key="f">{{ f }}</option>
        </select>
        </label><label>体力<input
          v-model="d.hp"
          maxlength="12"
          aria-label="体力"
        /></label></div><h3>技能描述</h3>
        <textarea
          v-model="d.skills"
          rows="5"
          maxlength="1800"
          aria-label="技能"
        />
        <button @click="appendSkill">＋ 添加技能</button><details>
          <summary>识别文字稿</summary>
          <textarea
            v-model="draft"
            rows="5"
            placeholder="称号 武将名 群 4血&#10;【技能】描述&#10;也支持逐行填写 武将名：…"
          />
          <button @click="Object.assign(d, parseDraft(draft))">一键填入</button>
        </details>
        </div><div v-show="tab==='素材'"><h3>素材与字体</h3>
        <label
           class="upload">＋ 立绘 / PSD<input
            type="file"
            accept=".psd,.jpg,.jpeg,.png,.webp"
            @change="upload($event)"
        /></label>
        <label
           class="upload">＋ 字体 · 全卡应用<input
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            @change="upload($event, true)"
        /></label>
        <small>图片支持 PNG、JPEG、WebP。</small></div><div v-show="tab==='版本'"><details open>
          <summary>本机版本 · {{ history.length }}</summary>
          <div v-for="v in history" :key="v.time">
            <button @click="run(() => restore(v.design))">
              {{ v.design.name }} · {{ new Date(v.time).toLocaleString() }}
            </button>
            <button
              @click="
                run(async () => {
                  history = await versions(uid, undefined, v.time);
                })
              "
            >
              删除
            </button>
          </div>
        </details>
        <details>
          <summary>云端版本 · 仅自己可见</summary>
          <small
            >手动同步图层、图片和字体，换设备后刷新读取。最多 50 版。</small
          >
          <button @click="run(() => cloudSave())">保存云端版本</button>
          <button @click="run(refreshCloud)">刷新云端</button>
          <div v-for="v in cloud" :key="v.id">
            <button @click="run(() => openCloud(v.id))">
              {{ v.name }} · {{ new Date(v.created).toLocaleString() }}
            </button>
            <button @click="run(() => deleteCloud(v.id))">删除</button>
          </div>
        </details>
        </div><div v-show="tab==='社区'"><small v-if="d.source"
          >来源 · {{ d.source }}
          <button @click="d.source = ''">清除</button></small
        >
        <details open>
          <summary>社区联动</summary>
          <button class="primary" @click="run(() => share('portfolio'))">
            新增到个人作品集
          </button>
          <button @click="run(() => share('contest'))">准备赛事投稿</button>
          <select v-model="column" aria-label="专栏">
            <option :value="undefined">仅广场</option>
            <option v-for="c in columns" :key="c.id" :value="c.id">
              {{ c.title }}
            </option>
          </select>
          <button @click="run(() => share('feed'))">
            公开发布{{ column ? '并收录到专栏' : '' }}
          </button>
          <h3>从作品集载入文字</h3>
          <button
            v-for="c in cards"
            :key="c.id"
            @click="
              Object.assign(d, {
                source: '个人作品集 · ' + c.generalName,
                name: c.generalName,
                title: c.title,
                hp: c.hp,
                faction: c.faction,
                skills: c.skills,
              })
            "
          >
            {{ c.generalName }}
          </button>
          <div v-for="c in cards.filter((c) => c.imageUrl)" :key="c.id">
            <button @click="run(() => loadCard(c))">
              添加原卡图 · {{ c.generalName }}
            </button>
          </div>
          <h3>荣誉殿堂 · 我的入选稿</h3>
          <button
            v-for="s in seasons"
            :key="s.id"
            @click="
              run(async () => {
                archive = (await api.getSeasonArchives(s.id)).entries.filter(
                  (w) => w.authorUid === uid,
                );
                seasonName = s.name;
                await refreshCloud();
                info = '找到 ' + archive.length + ' 份入选稿';
              })
            "
          >
            {{ s.name }}
          </button>
          <div>
            <div v-for="w in archive" :key="w.id">
              <button @click="fromArchive(w)">载入 {{ w.workTitle }}</button>
              <button @click="run(() => cloudSave(w))">私密关联当前稿</button>
              <button
                v-for="v in cloud.filter((v) => v.archiveId === w.id)"
                :key="v.id"
                @click="run(() => openCloud(v.id))"
              >
                恢复 {{ v.name }} · {{ new Date(v.created).toLocaleString() }}
              </button>
            </div>
          </div>
        </details>
        </div>
      </aside>
      <section>
        <small class="caption">{{currentPack || themes[d.theme]}}　·　750 × 1050</small>
        <div
          class="board"
          @pointermove="transform"
          @pointerup="finish"
          @pointercancel="finish"
        >
          <canvas
            ref="canvas"
            width="750"
            height="1050"
            @pointerdown="!previewOnly && (drag = start($event, 'pick'))"
          />
          <div
            v-if="!previewOnly && active && !active.hidden"
            class="box"
            :style="{
              left: active.x / 7.5 + '%',
              top: active.y / 10.5 + '%',
              width: active.w / 7.5 + '%',
              height: active.h / 10.5 + '%',
              transform: 'rotate(' + active.angle + 'deg)',
            }"
          >
            <b class="grab" @pointerdown="drag = start($event, 'move')">✥</b
            ><b @pointerdown="drag = start($event, 'rotate')">↻</b
            ><b @pointerdown="drag = start($event, 'size')">↘</b>
          </div>
        </div>
        <div class="actions" v-if="!previewOnly"><button @click="tab='素材'">更换立绘</button><button @click="tab='文字'">编辑文字</button><button @click="tab='社区'">发布作品</button></div>
      </section>
      <aside>
        <h3>图层 <small>{{d.layers.length}} 层 · 从上到下</small></h3>
        <div class="stack">
          <button
            v-for="(_, i) in d.layers"
            :key="i"
            :class="{ primary: index === d.layers.length - i - 1 }"
            @click="index = d.layers.length - i - 1"
          >
            {{ d.layers[d.layers.length - i - 1].hidden ? '隐藏 · ' : ''
            }}{{
              d.layers[d.layers.length - i - 1].label ||
              labels[d.layers[d.layers.length - i - 1].kind]
            }}
          </button>
        </div>
        <button @click="move(1)">上移</button
        ><button @click="move(-1)">下移</button>
        <button @click="active.hidden = !active.hidden">
          {{ active.hidden ? '显示' : '隐藏' }}
        </button>
        <button @click="remove">删除</button>
        <select
          aria-label="新增图层"
          @change="
            (e) => {
              const el = e.target as HTMLSelectElement;
              if (el.value)
                add(layer(el.value as Layer['kind'], 40, 80, 620, 150));
              el.value = '';
            }
          "
        >
          <option value="">＋ 新增图层</option>
          <option
            v-for="(value, k) in labels"
            :key="k"
            :value="k"
            :disabled="k === 'image'"
          >
            {{ value }}
          </option>
        </select>
        <h3>自由变换 <small>{{active.label || labels[active.kind]}}</small></h3>
        <div class="grid2">
          <label v-for="(label, k) in fields" :key="k"
            >{{ label
            }}<input
              type="number"
              :value="active[k]"
              @change="
                (e) =>
                  (active[k] = Math.min(
                    k === 'size' ? 160 : 4000,
                    Math.max(
                      k === 'size' ? 8 : k === 'w' || k === 'h' ? 1 : -4000,
                      Number((e.target as HTMLInputElement).value),
                    ),
                  ))
              "
          /></label>
        </div>
        <div v-if="active.kind === 'image'">
          <label
            >不透明度<input
              type="range"
              min="0"
              max="1"
              step=".01"
              :value="active.opacity ?? 1"
              @input="
                active.opacity = Number(
                  ($event.target as HTMLInputElement).value,
                )
              "
          /></label>
          <template v-if="active.text !== undefined || active.useText">
            <label v-if="active.src"
              ><input
                type="checkbox"
                v-model="active.useText"
              />使用可编辑文字（取消显示原像素）</label
            >
            <textarea
              v-model="active.text"
              aria-label="PSD 图层文字"
              placeholder="输入文字"
              @input="active.useText = true"
            />
          </template>
        </div>
        <label><input v-model="snap" type="checkbox" />智能吸附</label>
        <label><input v-model="active.flip" type="checkbox" />镜像</label>
        <select
          v-if="active.kind === 'image' && !active.useText"
          v-model="active.mask"
          aria-label="蒙版"
        >
          <option :value="undefined">不裁剪</option>
          <option value="clip">框内蒙版</option>
          <option value="out">顶部出框蒙版</option>
        </select>
        <div v-else-if="active.kind !== 'frame'">
          <label><input v-model="active.auto" type="checkbox" />自动排版</label>
          <label><input v-model="active.stroke" type="checkbox" />描边</label>
          <label><input v-model="active.shadow" type="checkbox" />阴影</label>
        </div>
        <small
          >拖动 ↻ 旋转，↘ 伸缩，Shift 等比，Alt 暂停吸附。方向键微调，Delete
          删除，Ctrl + Z / Y / S
          撤销、重做、保存。出框立绘需移到卡框上方。</small
        >
        <details>
          <summary>模板制作与共享</summary>
          <input
            v-model.trim="templateName"
            maxlength="32"
            placeholder="模板名 · 同名更新"
          />
          <small
            >公开布局和图片（含隐藏层）。可编辑文字层仅保留占位，像素图片内的文字会一同公开。</small
          >
          <button :disabled="!templateName || busy" @click="run(publish)">
            投稿 / 更新模板
          </button>
          <div v-for="t in items" :key="t.id">
            <button @click="run(() => apply(t.id))">
              {{ t.mine ? '我的 · ' : '' }}{{ t.name }} v{{ t.revision }}
            </button>
          </div>
        </details>
      </aside>
    </main>
  </dialog>
</template>
<style scoped>
.installed{display:flex;gap:6px;margin:6px 0}.installed button:first-child{flex:1}
.studio[open]{
 display:flex;flex-direction:column;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:none;border-radius:0;overflow:hidden;
 background:var(--neutral-1);color:var(--ink-1);font:14px/1.55 var(--font-sans)
}
.studio::backdrop{background:var(--ink-1-light)}
:global(html[data-style='glass'] dialog.studio[open]){
 background: radial-gradient(ellipse at top left,color-mix(in oklab,var(--glass-orb-1) 36%,transparent),transparent 60%),radial-gradient(ellipse at bottom right,color-mix(in oklab,var(--glass-orb-2) 32%,transparent),transparent 65%),var(--glass-backdrop-base)
}
header,nav,.actions,.strip,strong,h3{display:flex;align-items:center;gap:7px}
header{background:var(--surface);border-bottom:1px solid var(--hairline);padding:12px 18px;flex-wrap:wrap}
strong{font-size:18px;gap:10px;margin-right:10px}
strong img{width:30px;border-radius:var(--radius-sm)}
.work-title{color:var(--ink-2);margin-right:auto;border-left:1px solid var(--hairline);padding-left:14px;max-width:23vw;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
p{color:var(--accent);text-align:center;background:var(--accent-soft);font-size:13px;padding:5px}
main{display:grid;flex:1;min-height:0;grid-template-columns:clamp(302px,24vw,380px) minmax(0,1fr) clamp(285px,22vw,360px);gap:12px;padding:12px}
aside,section{min-width:0;background:var(--surface);border:1px solid var(--hairline);border-radius:var(--radius-md);padding:16px;overflow:auto;scrollbar-width:thin}
section{display:flex;align-items:center;flex-direction:column;justify-content:space-between;gap:16px;min-height:0;background-color:var(--well);background-image:radial-gradient(var(--hairline) 1px,transparent 1px);background-size:16px 16px;container-type:size}
main.focus{grid-template-columns:1fr}
.focus aside{display:none}
.board{position:relative;width:min(94%,calc((100cqh - 108px)*.714));margin:auto;touch-action:none;box-shadow:var(--shadow-lg)}
.focus .board{width:min(96%,calc((100cqh - 60px)*.714))}
canvas{width:100%;display:block;cursor:move}
.focus canvas{cursor:default}
.actions{justify-content:center}
.actions button,.caption{background:var(--surface);border-radius:var(--radius-full);padding:6px 13px}
nav{gap:3px;border-bottom:1px solid var(--hairline);padding-bottom:12px}
button,input:not([type=checkbox]),textarea,select,.upload{
 padding:7px 10px;background:var(--well);color:var(--ink-1);border:1px solid var(--hairline);border-radius:var(--radius-sm);max-width:100%;min-width:0;font:inherit;font-size:13px
}
button,.upload,summary{cursor:pointer;overflow-wrap:anywhere}
button:hover,.upload:hover{border-color:var(--accent)}
button:disabled{opacity:.5;cursor:default}
button.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
button[aria-pressed=true],.stack button.primary{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
nav button{padding:7px 0;flex:1;border-color:transparent;background:none}
h3,summary{font-size:15px;font-weight:650;margin:17px 0 10px}
h3:first-child{margin-top:3px}
h3 small{margin-left:auto;font-weight:400;max-width:60%;overflow-wrap:anywhere}
details{border-top:1px solid var(--hairline);margin-top:14px}
small{display:block;color:var(--ink-2);font-size:12px;margin:6px 0;line-height:1.7}
label{font-size:13px;display:inline-flex;align-items:center;gap:5px;margin:6px 6px 4px 0;color:var(--ink-2)}
input[type=checkbox]{accent-color:var(--accent)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;margin-bottom:8px}
.grid2 label{display:block;min-width:0;margin:0}
.grid2 input,.grid2 select,input:not([type=checkbox]),textarea,.pack,.next{width:100%;display:block;margin:4px 0}
textarea{resize:vertical;line-height:1.8}
.upload{width:100%;margin:6px 0;display:flex;justify-content:center;border:1px dashed var(--accent);color:var(--accent);background:var(--accent-soft);padding:15px}
.upload input[type=file]{display:none}
.strip button{flex:1;padding:5px;font-size:12px}
.strip button small{display:block;margin:3px 0}
.strip img{width:100%;border-radius:4px;margin-bottom:5px}
.next{margin-top:20px}
.stack{max-height:26dvh;overflow:auto;scrollbar-width:thin;display:grid;gap:4px;margin-bottom:8px}
.stack button{width:100%;text-align:left;padding:7px 12px}
.stack button:before{content:'◇';margin-right:9px}
aside:last-child>button,aside:last-child>select,details button{margin:2px 4px 2px 0;padding:6px 8px}
@media(max-width:960px){
main{grid-template-columns:1fr 1fr;overflow:auto;grid-template-rows:auto auto;align-content:start}
section{grid-column:1/-1;grid-row:1;container-type:normal;height:auto;gap:8px}
.board,.focus .board{width:min(76%,33dvh)}
.focus .board{width:min(90%,54dvh)}
aside{overflow:visible}
header{padding:8px;gap:4px}
header button{font-size:12px;padding:6px}
.work-title{display:none}
strong{font-size:15px;margin-right:auto}
}
@media(max-width:620px){
main{display:flex;flex-direction:column;gap:8px;padding:8px}
aside,section{flex:none;padding:12px}
section{order:-1}
strong{width:100%}
strong img{width:22px}
.actions button{font-size:12px;padding:5px 10px}
header{padding-top:max(8px,env(safe-area-inset-top))}
}
.box {
  position: absolute;
  outline: 2px dashed var(--accent);
  pointer-events: none;
}
b {
  position: absolute;
  right: -10px;
  top: -10px;
  width: 22px;
  text-align: center;
  background: var(--accent);
  color: var(--accent-ink);
  pointer-events: auto;
  cursor: grab;
  border-radius: 50%;
}
b.grab {
  right: auto;
  left: -10px;
  cursor: move;
}
b:last-child {
  top: auto;
  bottom: -10px;
  cursor: nwse-resize;
}
</style>
