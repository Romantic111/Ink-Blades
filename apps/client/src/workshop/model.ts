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
    ['accent-light', 'profile-jade', 'profile-amber'][theme],
  );
  const gradient = ctx.createLinearGradient(0, 0, 750, 1050);
  gradient.addColorStop(0, paper);
  gradient.addColorStop(1, accent);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 750, 1050);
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
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((l.angle * Math.PI) / 180);
    if (l.flip) ctx.scale(-1, 1);
    ctx.translate(-w / 2, -h / 2);
    if (kind === 'frame') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 24;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = gold;
      ctx.lineWidth = 4;
      ctx.strokeRect(30, 30, w - 60, h - 60);
      ctx.strokeRect(10, 10, w - 20, h - 20);
    } else if (kind === 'image' && !l.useText) {
      const img = images.get(l.src || '');
      if (img?.naturalWidth) ctx.drawImage(img, 0, 0, w, h);
    } else {
      const box = kind === 'skills',
        pad = box ? 24 : 0;
      if (box) {
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 8, h);
      }
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      const text =
        kind === 'hp'
          ? d.faction + '  ◆ ' + d.hp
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
            if (row && width + advance > w - 2 * pad) {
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
      ctx.fillStyle = box ? ink : accent;
      ctx.strokeStyle = paper;
      ctx.lineWidth = 3;
      if (l.shadow) {
        ctx.shadowBlur = 6;
        ctx.shadowColor = ink;
        ctx.shadowOffsetY = 3;
      }
      lines.forEach((s, i) => {
        const top = pad + i * size * 1.38;
        if (l.stroke) ctx.strokeText(s, pad, top);
        ctx.fillText(s, pad, top);
      });
    }
    ctx.restore();
  }
  return overflow;
}
