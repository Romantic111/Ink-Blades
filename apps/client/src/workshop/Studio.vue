<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { z } from 'zod';
import { compressImageToJpeg } from '@/utils/imageCompress';
import { platformApi as api } from '@/api/client';
import { fetchAuthorizedMedia } from '@/adapters/media';
import { layerSchema } from './model';
import { apiRequest } from '@/adapters/http';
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
import { versions, importPsd } from './storage';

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
function preset(i: number) {
  const value = snapshot();
  value.theme = i;
  if (i === d.value.theme) return value;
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
  const temp = document.createElement('canvas');
  temp.width = 150;
  temp.height = 210;
  const ctx = temp.getContext('2d')!;
  ctx.scale(0.2, 0.2);
  previews.value = themes.map((_, i) => {
    draw(ctx, preset(i), pictures, i);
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
          l.kind !== 'frame' &&
          x >= l.x &&
          x <= l.x + l.w &&
          y >= l.y &&
          y <= l.y + l.h,
      )
      .lastIndexOf(true);
    if (
      hit >= 0 &&
      (active.value.hidden ||
        active.value.kind === 'frame' ||
        x < active.value.x ||
        x > active.value.x + active.value.w ||
        y < active.value.y ||
        y > active.value.y + active.value.h)
    )
      index.value = hit;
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
      <strong>设计工坊</strong>
      <button @click="undo()">撤销</button
      ><button @click="undo(true)">重做</button>
      <button @click="run(save)">保存版本</button
      ><button class="primary" @click="download">导出 PNG</button>
      <button @click="closeStudio">关闭</button>
    </header>
    <p role="status">
      {{ busy ? '处理中…' : info }}
      {{ overflow ? '文字溢出，请扩大文本框或缩小字号' : '' }}
    </p>
    <main>
      <aside>
        <h3>卡面文字</h3>
        <input
          v-model="d.title"
          maxlength="40"
          aria-label="称号"
          placeholder="称号"
        />
        <input
          v-model="d.name"
          maxlength="24"
          aria-label="武将名"
          placeholder="武将名"
        />
        <select v-model="d.faction" aria-label="势力">
          <option v-for="f in factions" :key="f">{{ f }}</option>
        </select>
        <input
          v-model="d.hp"
          maxlength="12"
          aria-label="体力"
          style="width: 45%"
        />
        <textarea
          v-model="d.skills"
          rows="5"
          maxlength="1800"
          aria-label="技能"
        />
        <details>
          <summary>识别文字稿</summary>
          <textarea
            v-model="draft"
            rows="5"
            placeholder="称号 武将名 群 4血&#10;【技能】描述&#10;也支持逐行填写 武将名：…"
          />
          <button @click="Object.assign(d, parseDraft(draft))">一键填入</button>
        </details>
        <h3>素材与字体</h3>
        <label
          >立绘 / PSD<input
            type="file"
            accept=".psd,.jpg,.jpeg,.png,.webp"
            @change="upload($event)"
        /></label>
        <label
          >字体 · 全卡应用<input
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            @change="upload($event, true)"
        /></label>
        <details open>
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
        <small v-if="d.source"
          >来源 · {{ d.source }}
          <button @click="d.source = ''">清除</button></small
        >
        <details>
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
      </aside>
      <section>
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
            @pointerdown="drag = start($event, 'pick')"
          />
          <div
            v-if="active && !active.hidden"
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
        <div class="strip">
          <button
            v-for="(src, i) in previews"
            :key="i"
            :class="{ primary: i === d.theme }"
            @click="d = preset(i)"
          >
            <img :src="src" alt="" />{{ themes[i] }}
          </button>
        </div>
      </section>
      <aside>
        <h3>图层 · 从上到下</h3>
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
        <h3>自由变换</h3>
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
        <details open>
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
.studio {
  margin: auto;
  width: min(1280px, 98vw);
  max-width: 98vw;
  height: 96dvh;
  max-height: 96dvh;
  background: var(--surface);
  color: var(--ink-1);
  border: 1px solid var(--hairline);
  border-radius: 16px;
  padding: 14px;
  font-size: 14px;
  overflow: auto;
}
.studio::backdrop {
  background: color-mix(in srgb, var(--ink-1-light) 65%, transparent);
}
header,
.strip {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
strong {
  font-size: 20px;
  margin-right: auto;
}
p {
  color: var(--accent);
  min-height: 22px;
}
main {
  display: grid;
  grid-template-columns: minmax(225px, 1fr) 1.7fr minmax(248px, 1fr);
  gap: 14px;
}
aside {
  max-height: 81dvh;
  overflow: auto;
  padding: 0 8px;
}
section {
  background: var(--hairline);
  border-radius: 12px;
  overflow: hidden;
  padding: 20px 12px;
}
.board {
  position: relative;
  width: min(100%, 45dvh);
  margin: auto;
  touch-action: none;
}
canvas {
  width: 100%;
  display: block;
  cursor: move;
}
.box {
  position: absolute;
  outline: 2px dashed var(--profile-jade);
  pointer-events: none;
}
b {
  position: absolute;
  right: -10px;
  top: -10px;
  width: 22px;
  text-align: center;
  background: var(--profile-jade);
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
.strip {
  justify-content: center;
  margin-top: 15px;
}
img {
  width: 46px;
  margin: auto;
}
h3,
summary {
  font-weight: bold;
  margin: 10px 0;
}
button,
select,
input:not([type='checkbox']),
textarea {
  background: var(--surface);
  color: var(--ink-1);
  border: 1px solid var(--hairline);
  border-radius: 7px;
  padding: 6px;
  margin: 2px;
  max-width: 98%;
}
input:not([type='checkbox']),
textarea,
.stack button {
  width: 97%;
}
button,
summary {
  cursor: pointer;
  overflow-wrap: anywhere;
}
button:hover {
  border-color: var(--accent);
}
.primary {
  background: var(--accent);
  color: var(--accent-ink);
}
.stack {
  max-height: 155px;
  overflow: auto;
}
label {
  margin-right: 7px;
}
small {
  display: block;
  color: var(--ink-2);
  margin: 6px 0;
}
.grid2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
}
@media (max-width: 850px) {
  main {
    display: flex;
    flex-direction: column;
  }
  section {
    order: -1;
  }
  aside {
    max-height: none;
  }
}
</style>
