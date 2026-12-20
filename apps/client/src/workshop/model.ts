import { z } from 'zod';

export const labels = {
  frame: '卡框',
  image: '立绘',
  name: '武将',
  title: '称号',
  hp: '势力 · 体力',
  skills: '技能描述',
};
export const factions = ['魏', '蜀', '吴', '群', '神', '晋'] as const;
export const themes = ['朱砂', '青玉', '鎏金'];
export const layerSchema = z.object({
  kind: z.enum(['frame', 'image', 'name', 'title', 'hp', 'skills']),
  x: z.number().min(-4000).max(4000),
  y: z.number().min(-4000).max(4000),
  w: z.number().min(1).max(4000),
  h: z.number().min(1).max(4000),
  size: z.number().min(8).max(160),
  angle: z.number().min(-4000).max(4000),
  src: z
    .string()
    .regex(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i)
    .optional(),
  text: z.string().optional(),
  useText: z.boolean().optional(),
  opacity: z.number().min(0).max(1).optional(),
  label: z.string().max(100).optional(),
  hidden: z.boolean().optional(),
  flip: z.boolean().optional(),
  mask: z.enum(['none', 'clip', 'out']).optional(),
  auto: z.boolean().optional(),
  shadow: z.boolean().optional(),
  stroke: z.boolean().optional(),
});
export const layoutSchema = z.object({
  theme: z.number().int().min(0).max(2),
  layers: z.array(layerSchema).min(1).max(50),
});
export type Layer = z.infer<typeof layerSchema>;
export function layer(
  kind: Layer['kind'],
  x: number,
  y: number,
  w: number,
  h: number,
  size = 32,
): Layer {
  return { kind, x, y, w, h, size, angle: 0, auto: true };
}
export function initial() {
  return {
    source: '',
    theme: 0,
    name: '云起',
    title: '山河故人',
    hp: '4',
    faction: '群' as (typeof factions)[number],
    skills: '【观澜】出牌阶段限一次，你可以展示一张手牌，然后摸一张牌。',
    font: '',
    layers: [
      layer('frame', 0, 0, 750, 1050),
      layer('title', 54, 62, 400, 55, 32),
      layer('name', 54, 126, 610, 110, 76),
      layer('hp', 468, 58, 228, 60, 34),
      layer('skills', 38, 680, 674, 332, 34),
    ],
  };
}
export type Design = ReturnType<typeof initial>;
export function parseDraft(raw: string) {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const result: Partial<
    Pick<Design, 'name' | 'hp' | 'title' | 'skills' | 'faction'>
  > = {};
  const skills: string[] = [];
  for (const [i, line] of lines.entries()) {
    const pair = line.match(
      /^(武将名?|姓名|称号|体力值?|势力|技能)\s*[:：]\s*(.+)$/,
    );
    if (pair) {
      const [, key, value] = pair;
      if (key === '称号') result.title = value;
      else if (key === '技能') skills.push(value);
      else if (key.startsWith('体'))
        result.hp = value.replace(/[血点勾玉]/g, '');
      else if (key === '势力')
        result.faction = factions.find((f) => f === value);
      else result.name = value;
    } else if (!i && !line.startsWith('【')) {
      const parts = line.split(/[\s，,|·]+/);
      result.faction = factions.find((f) => parts.includes(f));
      result.hp = parts
        .find((s) => /^\d+(\/\d+)?[血勾玉点]*$/.test(s))
        ?.replace(/[血勾玉点]/g, '');
      const names = parts.filter((s) => s !== result.faction && !/^\d/.test(s));
      result.name = names.pop();
      result.title = names.join(' ');
    } else skills.push(line);
  }
  if (skills.length) result.skills = skills.join('\n');
  return Object.fromEntries(Object.entries(result).filter(([, v]) => v));
}

// 内置卡面使用固定色板，切换社区主题不影响导出颜色。
const landscapes = new Map<number, HTMLCanvasElement>()
function landscape(theme:number,accent:string,paper:string,ink:string) {
 const cached=landscapes.get(theme)
 if(cached)return cached
 const c=document.createElement('canvas')
 c.width=750;c.height=1050
 const g=c.getContext('2d')!
 const wash=g.createLinearGradient(0,0,0,1050)
 wash.addColorStop(0,paper);wash.addColorStop(.55,accent);wash.addColorStop(1,ink)
 g.fillStyle=wash;g.fillRect(0,0,750,1050)
 const sx=theme===1?210:520,sy=theme===2?260:338
 g.fillStyle=paper;g.globalAlpha=.86
 g.beginPath();g.arc(sx,sy,112,0,Math.PI*2);g.fill()
 g.strokeStyle=paper;g.lineWidth=2;g.beginPath();g.arc(sx,sy,124,0,Math.PI*2);g.stroke()
 let seed=782+theme
 const random=()=>{seed=seed*16807%2147483647;return seed/2147483647}
 for(let i=0;i<8;i++){
 const y=388+i*68
 g.beginPath();g.moveTo(0,1050)
 let noise=0
 for(let x=0;x<=752;x+=2){
 noise=noise*.92+(random()-.5)*12
 const peak=92*Math.sin(x/147+i*4)+37*Math.sin(x/42+i)+12*Math.cos(x/15+i)
 g.lineTo(x,y+peak+noise)
 }
 g.lineTo(750,1050);g.fillStyle=i<3?accent:ink;g.globalAlpha=.12+i*.055;g.fill()
 g.globalAlpha=.18;g.stroke()
 for(let j=0;j<40;j++){g.globalAlpha=random()*.12;g.fillStyle=paper;g.fillRect(random()*750,y+random()*140,random()*180,random()*4)}
 }
 g.strokeStyle=ink;g.globalAlpha=.72;g.lineWidth=3
 for(let i=0;i<9;i++){
 const x=330+random()*148,y=218+random()*108,r=6+random()*10
 g.beginPath();g.moveTo(x-r,y-r*.45);g.quadraticCurveTo(x-r*.24,y-r*.4,x,y);g.quadraticCurveTo(x+r*.25,y-r*.6,x+r,y-r*.7);g.stroke()
 }
 g.fillStyle=ink
 for(let i=0;i<32000;i++){g.globalAlpha=random()*.09;g.fillRect(random()*750,random()*1050,1.5,1.5)}
 landscapes.set(theme,c);return c
}

export function draw(
  ctx: CanvasRenderingContext2D,
  d: Design,
  images: Map<string, HTMLImageElement>,
  theme = d.theme,
) {
  const css = getComputedStyle(document.documentElement);
  const color = (key: string) => css.getPropertyValue('--' + key).trim();
  const paper = color('card-paper'),
    ink = color('ink-1-light'),
    gold = color('style-brass-light');
  const accent = color(
    ['workshop-red', 'profile-jade', 'profile-amber'][theme],
  );
  const pack=d.layers.find(l=>l.kind==='image'&&l.label?.startsWith('模板底图 · '))
  const silver=pack?.label?.includes('白银之城')
  ctx.drawImage(landscape(theme,accent,paper,ink),0,0)
  let overflow = false;
  for (const l of d.layers) {
    if (l.hidden) continue;
    ctx.save();
    ctx.globalAlpha = l.opacity ?? 1;
    const { x, y, w, h, kind } = l;
    if (kind === 'image' && l.mask && l.mask !== 'none') {
      ctx.beginPath();
      ctx.rect(30, 30, 690, 990);
      if (l.mask === 'out') ctx.ellipse(375, 90, 230, 120, 0, 0, Math.PI * 2);
      ctx.clip();
    }
    if(pack&&kind==='image'&&l.label==='模板立绘'&&l.mask!=='out'){
      ctx.beginPath()
      if(silver) ctx.rect(19,69,712,592)
      else ctx.rect(61,200,286,357)
      ctx.clip()
    }
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((l.angle * Math.PI) / 180);
    if (l.flip) ctx.scale(-1, 1);
    ctx.translate(-w / 2, -h / 2);
    if (kind === 'frame') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.strokeStyle = gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(30, 30, w - 60, h - 60);
      ctx.strokeRect(19, 19, w-38,h-38)
      for(const a of [30,w-30])for(const b of [30,h-30]){
        ctx.save();ctx.translate(a,b);ctx.rotate(Math.PI/4);ctx.fillStyle=gold;ctx.fillRect(-7,-7,14,14);ctx.restore()
      }
    } else if (kind === 'image' && !l.useText) {
      const img = images.get(l.src || '');
      if (img?.naturalWidth) ctx.drawImage(img, 0, 0, w, h);
    } else {
      if(pack&&!silver&&kind==='hp'){
        ctx.save();ctx.fillStyle=paper;ctx.font='bold 18px serif';ctx.textAlign='center';ctx.textBaseline='top';ctx.fillText(d.faction,w*.18,-158);ctx.restore()
      }
      const box = kind === 'skills',
        pad = box ? 24 : 0;
      if (box && !pack) {
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 5, h);ctx.strokeStyle=gold;ctx.lineWidth=1.5;ctx.strokeRect(11,9,w-20,h-18);
      }
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      const newspaper=pack&&!silver
      const text =
        kind === 'hp'
          ? newspaper ? d.hp : d.faction + '  ◆ ' + d.hp
          : kind === 'image'
            ? (l.text ?? '')
            : d[kind];
      let size = l.size;
      const wrap = () => {
        ctx.font =
          (box ? '' : 'bold ') +
          size +
          'px ' +
          (d.font ? 'WorkshopFont' + d.font.length + ', ' : '') +
          'serif';
        const lines: string[] = [];
        for (const part of text.split('\n')) {
          let row = '',
            width = 0;
          for (const ch of part) {
            const advance = ctx.measureText(ch).width;
            if (row && width + advance > w - 2 * pad - (box ? size : 0) && !'，。；：！？、】）》'.includes(ch)) {
              lines.push(row);
              row = '';
              width = 0;
            }
            row += ch;
            width += advance;
          }
          lines.push(row);
        }
        return lines;
      };
      let lines = wrap();
      const tooLarge = () =>
        lines.length * size * 1.38 > h - 2 * pad ||
        lines.some((s) => ctx.measureText(s).width > w - 2 * pad);
      while (l.auto && size > 12 && tooLarge()) {
        size -= 2;
        lines = wrap();
      }
      overflow ||= tooLarge();
      ctx.textBaseline = 'top';
      ctx.fillStyle = box ? ink : pack ? silver && kind!=='title' ? paper : ink : kind==='name'?ink:accent;
      ctx.strokeStyle = paper;
      ctx.lineWidth = 3;
      if (l.shadow) {
        ctx.shadowBlur = 6;
        ctx.shadowColor = ink;
        ctx.shadowOffsetY = 3;
      }
      const centered=pack&&!box&&(kind!=='image'||l.label==='扩展名')
      if(centered)ctx.textAlign='center'
      const left=newspaper&&kind==='hp'?w*.88:centered?w/2:pad
      lines.forEach((s, i) => {
        const top = pad + i * size * 1.38;
        if (l.stroke) ctx.strokeText(s, left, top);
        ctx.fillText(s, left, top);
      });
    }
    ctx.restore();
  }
  return overflow;
}
