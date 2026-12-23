import{_ as H,C as y,E as b,F as R,G,H as J,I,J as O,K as T,d as P,L as W,o as D,M as Z,f as w,N as S,O as V,l as M,n as U,Q as B,S as K}from"./index-DhR5KKD5.js";const x="/api/portfolio/versions",h="/api/portfolio/templates",N=O({ok:T()}),v=c=>G(c,{method:"GET",schema:J(I())}),f=(c,a)=>G(c,{method:"POST",body:a,schema:N});function Y(c){return{versions:()=>v(x),version:a=>v(x+"?id="+Number(a)),save:(a,e)=>f(x,{design:a,archiveId:e}),remove:a=>f(x,{remove:a}),templates:()=>v(h),template:a=>v(h+"?id="+Number(a)),publish:a=>f(h,a),columns:()=>b.getColumns({mine:!0}),portfolio:()=>b.getPortfolio(),seasons:()=>b.getSeasons(),async archive(a){return(await b.getSeasonArchives(a)).entries.filter(e=>e.authorUid===c)},async cardImage(a){const e=await R("/api/portfolio/card-image/"+Number(a));if(!e)throw Error("卡面图片加载失败");const s=await(await fetch(e)).blob();return(await y(s,{maxBase64Length:515e3})).dataUrl},contest(a){const{generalName:e,title:s,hp:g,skills:i}=a;localStorage.setItem("workshop-entry-"+c,JSON.stringify({generalName:e,title:s,hp:g,skill:i})),window.dispatchEvent(new Event("workshop-entry"))},async share(a,e,s,g){const{generalName:i,title:t,hp:l,skills:o,faction:r}=e,A=a==="portfolio"?515e3:175e3,p=await y(s,{maxBase64Length:A});if(p.base64.length>A)throw Error("图片超过上传限制，请简化素材");return a==="portfolio"?b.savePortfolioCard({generalName:i,title:t,hp:l,skills:o,faction:r,image:p.dataUrl}):b.createFeedPost({scope:"blog",body:"#DIY# "+t+" · "+i+" "+r+" "+l+`
`+o,images:[p.base64],columnId:g})},async psd(a,e,s){if(a.size>64e6)throw Error("PSD 文件过大，最大 64 MB");const{readPsd:g}=await H(async()=>{const{readPsd:p}=await import("./index-BO60j1Tx.js").then(u=>u.i);return{readPsd:p}},[],import.meta.url),i=await a.arrayBuffer(),t=new DataView(i);if(t.getUint32(14)*t.getUint32(18)>16e6)throw Error("PSD 画布超过 1600 万像素");const l=g(i,{skipThumbnail:!0}),o=Math.min(e/l.width,s/l.height),r=[];function A(p,u=!1,d=1){for(const n of p||[]){const k=u||!!n.hidden,j=d*(n.opacity??1);if(n.children){A(n.children,k,j);continue}if(!n.canvas&&!n.text)continue;const m=n.canvas?.width||300,q=n.canvas?.height||80;r.push({id:"extra-"+crypto.randomUUID(),name:n.name?.slice(0,80)||"PSD 图层",src:n.canvas?.toDataURL(),width:Math.max(1,m*o),height:Math.max(1,q*o),text:n.text?.text.replace(/\r\n?/g,`
`),editable:!!n.text,useText:!n.canvas,options:{hidden:k,opacity:Math.round(j*100),size:Math.max(8,Math.round((n.text?.style?.fontSize||q*.8)*o)),x:Math.round(((n.left||0)+m/2-l.width/2)*o),y:Math.round(((n.top||0)+q/2-l.height/2)*o)}})}}if(A(l.children),!r.length&&l.canvas&&A([{canvas:l.canvas,name:"PSD 合并图"}]),!r.length||r.length>200)throw Error("请使用包含 1 至 200 个可读取图层的 PSD");return r}}}const F=`/*
 * Ink & Blades 视觉设计 Token（墨刃·宣纸与玄墨）
 * 严格约束：
 * - 1 个强调色：朱砂印红（--accent）
 * - 3 档中性灰：--neutral-1（画布层）、--neutral-2（容器/次表面层）、--neutral-3（边框/分割线）
 * - 2 档圆角：--radius-sm (8px)、--radius-md (12px)（头像专用正圆 --radius-full）
 * - 8pt 间距栅格：--space-* 严格按 8px 基准阶梯（含半步 4px 微调）
 * - 字号阶梯：--text-xs ~ --text-xl
 * - 阴影档位：--shadow-none ~ --shadow-lg
 */

:root {
  --workshop-red: #ab4033;
  --card-paper: #faf1dc;
  --profile-jade: #247961;
  --profile-amber: #bb801e;
  color-scheme: light dark;

  /* 1 个强调色（Light / Dark 自适应） */
  --accent-light: #c83e37;
  --accent-dark: #e25b50;
  --accent-ink-light: #ffffff;
  --accent-ink-dark: #ffffff;
  --accent: var(--accent-light);
  --accent-hover: color-mix(in oklab, var(--accent) 88%, black);
  --accent-soft: color-mix(in oklab, var(--accent) 12%, transparent);
  --accent-ink: var(--accent-ink-light);

  /* 古铜印章辅色（供印章卡与藏经手札细线点缀使用） */
  --style-brass-light: #9a7428;
  --style-brass-dark: #c99d4a;
  --style-brass: var(--style-brass-light);

  /* 3 档中性灰 + 纸墨文字阶梯 */
  --neutral-1-light: #f6f5f1;
  --neutral-2-light: #eceae3;
  --neutral-3-light: #d8d4ca;
  --well-light: #f0eee7;
  --surface-light: #ffffff;
  --ink-1-light: #1c1b19;
  --ink-2-light: #5a5751;
  --ink-3-light: #8c877e;

  --neutral-1-dark: #121214;
  --neutral-2-dark: #1c1c20;
  --neutral-3-dark: #2c2c32;
  --well-dark: #141418;
  --surface-dark: #17171a;
  --ink-1-dark: #f2f0ec;
  --ink-2-dark: #a8a59e;
  --ink-3-dark: #75726b;

  --neutral-1: var(--neutral-1-light);
  --neutral-2: var(--neutral-2-light);
  --neutral-3: var(--neutral-3-light);
  --well: var(--well-light);
  --hairline: color-mix(in oklab, var(--neutral-3) 68%, transparent);
  --surface: var(--surface-light);
  --ink-1: var(--ink-1-light);
  --ink-2: var(--ink-2-light);
  --ink-3: var(--ink-3-light);

  /* 通用印章卡与弹性组件语义 Token（双风格通用） */
  --stamp-paper: var(--surface);
  --stamp-border: color-mix(in oklab, var(--neutral-3) 86%, var(--style-brass));
  --stamp-sheen: color-mix(in oklab, var(--accent) 11%, transparent);
  --split-handle-idle: color-mix(in oklab, var(--neutral-3) 76%, transparent);
  --split-handle-active: var(--accent);

  /* 风格预览色板 Token（用于设置页「墨刃默认」与「霜琉璃」预览卡） */
  --preview-ink-canvas-light: #f6f5f1;
  --preview-ink-surface-light: #ffffff;
  --preview-ink-line-light: #d8d4ca;
  --preview-ink-accent-light: #c83e37;
  --preview-ink-text-light: #1c1b19;
  --preview-ink-canvas-dark: #121214;
  --preview-ink-surface-dark: #1c1c20;
  --preview-ink-line-dark: #2c2c32;
  --preview-ink-accent-dark: #e25b50;
  --preview-ink-text-dark: #f2f0ec;

  --preview-glass-bg-a-light: #cfe4ff;
  --preview-glass-bg-b-light: #dfd7ff;
  --preview-glass-bg-c-light: #c2f2ea;
  --preview-glass-surface-light: color-mix(in oklab, #ffffff 68%, transparent);
  --preview-glass-edge-light: color-mix(in oklab, #ffffff 85%, #8cb4e6);
  --preview-glass-accent-light: #1d6fe8;
  --preview-glass-cyan-light: #0ea5b7;
  --preview-glass-text-light: #0e1726;

  --preview-glass-bg-a-dark: #0f2554;
  --preview-glass-bg-b-dark: #2c1654;
  --preview-glass-bg-c-dark: #093545;
  --preview-glass-surface-dark: color-mix(in oklab, #14223d 62%, transparent);
  --preview-glass-edge-dark: color-mix(in oklab, #9bc8ff 32%, transparent);
  --preview-glass-accent-dark: #4da3ff;
  --preview-glass-cyan-dark: #38e0d0;
  --preview-glass-text-dark: #f0f6ff;

  --preview-ink-canvas: var(--preview-ink-canvas-light);
  --preview-ink-surface: var(--preview-ink-surface-light);
  --preview-ink-line: var(--preview-ink-line-light);
  --preview-ink-accent: var(--preview-ink-accent-light);
  --preview-ink-text: var(--preview-ink-text-light);

  --preview-glass-bg-a: var(--preview-glass-bg-a-light);
  --preview-glass-bg-b: var(--preview-glass-bg-b-light);
  --preview-glass-bg-c: var(--preview-glass-bg-c-light);
  --preview-glass-surface: var(--preview-glass-surface-light);
  --preview-glass-edge: var(--preview-glass-edge-light);
  --preview-glass-accent: var(--preview-glass-accent-light);
  --preview-glass-cyan: var(--preview-glass-cyan-light);
  --preview-glass-text: var(--preview-glass-text-light);

  /* 液态玻璃专属材质变量（默认态占位，切至 data-style='glass' 时由下方覆盖） */
  --glass-backdrop-base-light: #dce8f8;
  --glass-orb-1-light: #68b8ff;
  --glass-orb-2-light: #a494ff;
  --glass-orb-3-light: #4be3cc;
  --glass-orb-4-light: #f0a3d4;
  --glass-surface-hi-light: color-mix(in oklab, #ffffff 74%, transparent);
  --glass-surface-lo-light: color-mix(in oklab, #f4f9ff 54%, transparent);
  --glass-canvas-tint-light: color-mix(in oklab, #f7fbff 42%, transparent);
  --glass-modal-bg-light: color-mix(in oklab, #f8fbff 86%, transparent);
  --glass-edge-light: color-mix(in oklab, #ffffff 78%, #93b4dc);
  --glass-specular-light: color-mix(in oklab, #ffffff 88%, transparent);
  --glass-specular-dim-light: color-mix(in oklab, #4e7ab5 14%, transparent);
  --glass-tooltip-bg-light: color-mix(in oklab, #111c33 88%, transparent);
  --glass-tooltip-ink-light: #f4f8ff;

  --glass-backdrop-base-dark: #060a14;
  --glass-orb-1-dark: #1f66ff;
  --glass-orb-2-dark: #7c3aed;
  --glass-orb-3-dark: #0ea5c6;
  --glass-orb-4-dark: #1e3a8a;
  --glass-surface-hi-dark: color-mix(in oklab, #1b2b4a 64%, transparent);
  --glass-surface-lo-dark: color-mix(in oklab, #0e172a 50%, transparent);
  --glass-canvas-tint-dark: color-mix(in oklab, #0b1324 44%, transparent);
  --glass-modal-bg-dark: color-mix(in oklab, #111c33 84%, transparent);
  --glass-edge-dark: color-mix(in oklab, #a6ceff 24%, transparent);
  --glass-specular-dark: color-mix(in oklab, #d8ebff 24%, transparent);
  --glass-specular-dim-dark: color-mix(in oklab, #02050d 45%, transparent);
  --glass-tooltip-bg-dark: color-mix(in oklab, #e8f2ff 90%, transparent);
  --glass-tooltip-ink-dark: #081224;

  --glass-backdrop-base: var(--glass-backdrop-base-light);
  --glass-orb-1: var(--glass-orb-1-light);
  --glass-orb-2: var(--glass-orb-2-light);
  --glass-orb-3: var(--glass-orb-3-light);
  --glass-orb-4: var(--glass-orb-4-light);
  --glass-surface-hi: var(--glass-surface-hi-light);
  --glass-surface-lo: var(--glass-surface-lo-light);
  --glass-canvas-tint: var(--glass-canvas-tint-light);
  --glass-modal-bg: var(--glass-modal-bg-light);
  --glass-edge: var(--glass-edge-light);
  --glass-specular: var(--glass-specular-light);
  --glass-specular-dim: var(--glass-specular-dim-light);
  --glass-tooltip-bg: var(--glass-tooltip-bg-light);
  --glass-tooltip-ink: var(--glass-tooltip-ink-light);

  /* 8 / 12 两档圆角（以及头像/圆点正圆） */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-full: 9999px;

  /* 标题字体与明暗预览不透明底色 Token（确保液态玻璃下浅/暗预览依旧清晰） */
  --heading-font: var(--font-sans);
  --theme-thumb-light: var(--neutral-1-light);
  --theme-thumb-dark: var(--neutral-1-dark);

  /* 8pt 间距栅格 */
  --space-0: 0px;
  --space-half: 4px;
  --space-1: 8px;
  --space-2: 16px;
  --space-3: 24px;
  --space-4: 32px;
  --space-5: 40px;
  --space-6: 48px;
  --space-8: 64px;

  /* 字号阶梯（字号 / 行高） */
  --text-xs: 12px;
  --leading-xs: 16px;
  --text-sm: 13px;
  --leading-sm: 20px;
  --text-base: 14px;
  --leading-base: 22px;
  --text-md: 16px;
  --leading-md: 24px;
  --text-lg: 20px;
  --leading-lg: 28px;
  --text-xl: 24px;
  --leading-xl: 32px;

  /* 阴影档位 */
  --shadow-none: none;
  --shadow-sm: 0 1px 2px color-mix(in oklab, var(--ink-1) 8%, transparent);
  --shadow-md: 0 4px 12px color-mix(in oklab, var(--ink-1) 10%, transparent);
  --shadow-lg: 0 12px 28px color-mix(in oklab, var(--ink-1) 14%, transparent);

  /* LeiBox 像素日夜开关辅助渐变色 Token */
  --pixel-toggle-rim: color-mix(in oklab, white 18%, transparent);
  --pixel-toggle-sun-shadow: #fff0d9;

  /* 字体与原生表单强调色 */
  --font-sans: 'PingFang SC', 'Microsoft YaHei UI', 'Noto Sans SC', system-ui, -apple-system, sans-serif;
  --font-serif: 'Songti SC', 'Noto Serif SC', 'STSong', Georgia, serif;
  --font-mono: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace;

  accent-color: var(--accent);
  scrollbar-color: var(--neutral-3) transparent;
}

/* 风格覆盖：霜琉璃 · 液态玻璃（Liquid Glass / 晨雾冰蓝浅色 + 深空极光暗色，与明暗模式完全正交） */
:root[data-style='glass'] {
  /* 冰川蓝（浅色）与极光冰蓝（暗色配深海字色，保障 >8:1 对比度） */
  --accent-light: #1d6fe8;
  --accent-dark: #4da3ff;
  --accent-ink-light: #ffffff;
  --accent-ink-dark: #061121;
  --accent-soft: color-mix(in oklab, var(--accent) 16%, transparent);

  /* 青瓷微光辅色 */
  --style-brass-light: #0ea5b7;
  --style-brass-dark: #38e0d0;

  /* 浅色：通透霜白毛玻璃 + 深海冷墨文字 */
  --neutral-1-light: color-mix(in oklab, #f4f9ff 44%, transparent);
  --neutral-2-light: color-mix(in oklab, #ffffff 48%, transparent);
  --neutral-3-light: color-mix(in oklab, #ffffff 74%, #90b0d8);
  --well-light: color-mix(in oklab, #d9e8fa 52%, transparent);
  --surface-light: color-mix(in oklab, #ffffff 64%, transparent);
  --ink-1-light: #0e1726;
  --ink-2-light: #33445c;
  --ink-3-light: #5d708a;

  /* 暗色：烟熏蓝宝毛玻璃 + 星光白文字 */
  --neutral-1-dark: color-mix(in oklab, #0b1324 44%, transparent);
  --neutral-2-dark: color-mix(in oklab, #1b2a47 48%, transparent);
  --neutral-3-dark: color-mix(in oklab, #9ec5ff 22%, transparent);
  --well-dark: color-mix(in oklab, #070d1b 58%, transparent);
  --surface-dark: color-mix(in oklab, #132038 56%, transparent);
  --ink-1-dark: #f0f6ff;
  --ink-2-dark: #a6bad6;
  --ink-3-dark: #7188aa;

  /* 液态大圆角胶囊形态 + 现代无衬线标题 + 冰晶高光材质 */
  --radius-sm: 12px;
  --radius-md: 20px;
  --heading-font: var(--font-sans);
  --theme-thumb-light: var(--glass-backdrop-base-light);
  --theme-thumb-dark: var(--glass-backdrop-base-dark);
  --hairline: color-mix(in oklab, var(--glass-edge) 74%, transparent);
  --stamp-paper: var(--glass-surface-hi);
  --stamp-border: var(--glass-edge);
  --stamp-sheen: color-mix(in oklab, var(--accent) 22%, transparent);
  --split-handle-idle: color-mix(in oklab, var(--glass-edge) 85%, transparent);
  --split-handle-active: var(--accent);
}

/* 跟随系统暗色偏好（无手动覆盖时生效） */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --accent: var(--accent-dark);
    --accent-ink: var(--accent-ink-dark);
    --style-brass: var(--style-brass-dark);
    --neutral-1: var(--neutral-1-dark);
    --neutral-2: var(--neutral-2-dark);
    --neutral-3: var(--neutral-3-dark);
    --well: var(--well-dark);
    --surface: var(--surface-dark);
    --ink-1: var(--ink-1-dark);
    --ink-2: var(--ink-2-dark);
    --ink-3: var(--ink-3-dark);
    --preview-ink-canvas: var(--preview-ink-canvas-dark);
    --preview-ink-surface: var(--preview-ink-surface-dark);
    --preview-ink-line: var(--preview-ink-line-dark);
    --preview-ink-accent: var(--preview-ink-accent-dark);
    --preview-ink-text: var(--preview-ink-text-dark);
    --preview-glass-bg-a: var(--preview-glass-bg-a-dark);
    --preview-glass-bg-b: var(--preview-glass-bg-b-dark);
    --preview-glass-bg-c: var(--preview-glass-bg-c-dark);
    --preview-glass-surface: var(--preview-glass-surface-dark);
    --preview-glass-edge: var(--preview-glass-edge-dark);
    --preview-glass-accent: var(--preview-glass-accent-dark);
    --preview-glass-cyan: var(--preview-glass-cyan-dark);
    --preview-glass-text: var(--preview-glass-text-dark);
    --glass-backdrop-base: var(--glass-backdrop-base-dark);
    --glass-orb-1: var(--glass-orb-1-dark);
    --glass-orb-2: var(--glass-orb-2-dark);
    --glass-orb-3: var(--glass-orb-3-dark);
    --glass-orb-4: var(--glass-orb-4-dark);
    --glass-surface-hi: var(--glass-surface-hi-dark);
    --glass-surface-lo: var(--glass-surface-lo-dark);
    --glass-canvas-tint: var(--glass-canvas-tint-dark);
    --glass-modal-bg: var(--glass-modal-bg-dark);
    --glass-edge: var(--glass-edge-dark);
    --glass-specular: var(--glass-specular-dark);
    --glass-specular-dim: var(--glass-specular-dim-dark);
    --glass-tooltip-bg: var(--glass-tooltip-bg-dark);
    --glass-tooltip-ink: var(--glass-tooltip-ink-dark);
    --shadow-sm: 0 2px 8px color-mix(in oklab, black 32%, transparent);
    --shadow-md: 0 10px 28px color-mix(in oklab, black 42%, transparent);
    --shadow-lg: 0 20px 44px color-mix(in oklab, black 54%, transparent);
  }
}

/* 手动切换为暗色模式（同步 <meta name="color-scheme"> 与 data-theme） */
:root[data-theme='dark'],
:root:has(> head > meta[name='color-scheme'][content='dark']) {
  color-scheme: dark;
  --accent: var(--accent-dark);
  --accent-ink: var(--accent-ink-dark);
  --style-brass: var(--style-brass-dark);
  --neutral-1: var(--neutral-1-dark);
  --neutral-2: var(--neutral-2-dark);
  --neutral-3: var(--neutral-3-dark);
  --well: var(--well-dark);
  --surface: var(--surface-dark);
  --ink-1: var(--ink-1-dark);
  --ink-2: var(--ink-2-dark);
  --ink-3: var(--ink-3-dark);
  --preview-ink-canvas: var(--preview-ink-canvas-dark);
  --preview-ink-surface: var(--preview-ink-surface-dark);
  --preview-ink-line: var(--preview-ink-line-dark);
  --preview-ink-accent: var(--preview-ink-accent-dark);
  --preview-ink-text: var(--preview-ink-text-dark);
  --preview-glass-bg-a: var(--preview-glass-bg-a-dark);
  --preview-glass-bg-b: var(--preview-glass-bg-b-dark);
  --preview-glass-bg-c: var(--preview-glass-bg-c-dark);
  --preview-glass-surface: var(--preview-glass-surface-dark);
  --preview-glass-edge: var(--preview-glass-edge-dark);
  --preview-glass-accent: var(--preview-glass-accent-dark);
  --preview-glass-cyan: var(--preview-glass-cyan-dark);
  --preview-glass-text: var(--preview-glass-text-dark);
  --glass-backdrop-base: var(--glass-backdrop-base-dark);
  --glass-orb-1: var(--glass-orb-1-dark);
  --glass-orb-2: var(--glass-orb-2-dark);
  --glass-orb-3: var(--glass-orb-3-dark);
  --glass-orb-4: var(--glass-orb-4-dark);
  --glass-surface-hi: var(--glass-surface-hi-dark);
  --glass-surface-lo: var(--glass-surface-lo-dark);
  --glass-canvas-tint: var(--glass-canvas-tint-dark);
  --glass-modal-bg: var(--glass-modal-bg-dark);
  --glass-edge: var(--glass-edge-dark);
  --glass-specular: var(--glass-specular-dark);
  --glass-specular-dim: var(--glass-specular-dim-dark);
  --glass-tooltip-bg: var(--glass-tooltip-bg-dark);
  --glass-tooltip-ink: var(--glass-tooltip-ink-dark);
  --shadow-sm: 0 2px 8px color-mix(in oklab, black 32%, transparent);
  --shadow-md: 0 10px 28px color-mix(in oklab, black 42%, transparent);
  --shadow-lg: 0 20px 44px color-mix(in oklab, black 54%, transparent);
}

/* 手动锁定为浅色模式 */
:root[data-theme='light'],
:root:has(> head > meta[name='color-scheme'][content='light']) {
  color-scheme: light;
  --accent: var(--accent-light);
  --accent-ink: var(--accent-ink-light);
  --style-brass: var(--style-brass-light);
  --neutral-1: var(--neutral-1-light);
  --neutral-2: var(--neutral-2-light);
  --neutral-3: var(--neutral-3-light);
  --well: var(--well-light);
  --surface: var(--surface-light);
  --ink-1: var(--ink-1-light);
  --ink-2: var(--ink-2-light);
  --ink-3: var(--ink-3-light);
  --preview-ink-canvas: var(--preview-ink-canvas-light);
  --preview-ink-surface: var(--preview-ink-surface-light);
  --preview-ink-line: var(--preview-ink-line-light);
  --preview-ink-accent: var(--preview-ink-accent-light);
  --preview-ink-text: var(--preview-ink-text-light);
  --preview-glass-bg-a: var(--preview-glass-bg-a-light);
  --preview-glass-bg-b: var(--preview-glass-bg-b-light);
  --preview-glass-bg-c: var(--preview-glass-bg-c-light);
  --preview-glass-surface: var(--preview-glass-surface-light);
  --preview-glass-edge: var(--preview-glass-edge-light);
  --preview-glass-accent: var(--preview-glass-accent-light);
  --preview-glass-cyan: var(--preview-glass-cyan-light);
  --preview-glass-text: var(--preview-glass-text-light);
  --glass-backdrop-base: var(--glass-backdrop-base-light);
  --glass-orb-1: var(--glass-orb-1-light);
  --glass-orb-2: var(--glass-orb-2-light);
  --glass-orb-3: var(--glass-orb-3-light);
  --glass-orb-4: var(--glass-orb-4-light);
  --glass-surface-hi: var(--glass-surface-hi-light);
  --glass-surface-lo: var(--glass-surface-lo-light);
  --glass-canvas-tint: var(--glass-canvas-tint-light);
  --glass-modal-bg: var(--glass-modal-bg-light);
  --glass-edge: var(--glass-edge-light);
  --glass-specular: var(--glass-specular-light);
  --glass-specular-dim: var(--glass-specular-dim-light);
  --glass-tooltip-bg: var(--glass-tooltip-bg-light);
  --glass-tooltip-ink: var(--glass-tooltip-ink-light);
}

/* 现代 light-dark() 渐进增强（覆盖动态子树切换场景） */
@supports (color: light-dark(white, black)) {
  :root {
    --accent: light-dark(var(--accent-light), var(--accent-dark));
    --accent-ink: light-dark(var(--accent-ink-light), var(--accent-ink-dark));
    --style-brass: light-dark(var(--style-brass-light), var(--style-brass-dark));
    --neutral-1: light-dark(var(--neutral-1-light), var(--neutral-1-dark));
    --neutral-2: light-dark(var(--neutral-2-light), var(--neutral-2-dark));
    --neutral-3: light-dark(var(--neutral-3-light), var(--neutral-3-dark));
    --well: light-dark(var(--well-light), var(--well-dark));
    --surface: light-dark(var(--surface-light), var(--surface-dark));
    --ink-1: light-dark(var(--ink-1-light), var(--ink-1-dark));
    --ink-2: light-dark(var(--ink-2-light), var(--ink-2-dark));
    --ink-3: light-dark(var(--ink-3-light), var(--ink-3-dark));
    --preview-ink-canvas: light-dark(var(--preview-ink-canvas-light), var(--preview-ink-canvas-dark));
    --preview-ink-surface: light-dark(var(--preview-ink-surface-light), var(--preview-ink-surface-dark));
    --preview-ink-line: light-dark(var(--preview-ink-line-light), var(--preview-ink-line-dark));
    --preview-ink-accent: light-dark(var(--preview-ink-accent-light), var(--preview-ink-accent-dark));
    --preview-ink-text: light-dark(var(--preview-ink-text-light), var(--preview-ink-text-dark));
    --preview-glass-bg-a: light-dark(var(--preview-glass-bg-a-light), var(--preview-glass-bg-a-dark));
    --preview-glass-bg-b: light-dark(var(--preview-glass-bg-b-light), var(--preview-glass-bg-b-dark));
    --preview-glass-bg-c: light-dark(var(--preview-glass-bg-c-light), var(--preview-glass-bg-c-dark));
    --preview-glass-surface: light-dark(var(--preview-glass-surface-light), var(--preview-glass-surface-dark));
    --preview-glass-edge: light-dark(var(--preview-glass-edge-light), var(--preview-glass-edge-dark));
    --preview-glass-accent: light-dark(var(--preview-glass-accent-light), var(--preview-glass-accent-dark));
    --preview-glass-cyan: light-dark(var(--preview-glass-cyan-light), var(--preview-glass-cyan-dark));
    --preview-glass-text: light-dark(var(--preview-glass-text-light), var(--preview-glass-text-dark));
    --glass-backdrop-base: light-dark(var(--glass-backdrop-base-light), var(--glass-backdrop-base-dark));
    --glass-orb-1: light-dark(var(--glass-orb-1-light), var(--glass-orb-1-dark));
    --glass-orb-2: light-dark(var(--glass-orb-2-light), var(--glass-orb-2-dark));
    --glass-orb-3: light-dark(var(--glass-orb-3-light), var(--glass-orb-3-dark));
    --glass-orb-4: light-dark(var(--glass-orb-4-light), var(--glass-orb-4-dark));
    --glass-surface-hi: light-dark(var(--glass-surface-hi-light), var(--glass-surface-hi-dark));
    --glass-surface-lo: light-dark(var(--glass-surface-lo-light), var(--glass-surface-lo-dark));
    --glass-canvas-tint: light-dark(var(--glass-canvas-tint-light), var(--glass-canvas-tint-dark));
    --glass-modal-bg: light-dark(var(--glass-modal-bg-light), var(--glass-modal-bg-dark));
    --glass-edge: light-dark(var(--glass-edge-light), var(--glass-edge-dark));
    --glass-specular: light-dark(var(--glass-specular-light), var(--glass-specular-dark));
    --glass-specular-dim: light-dark(var(--glass-specular-dim-light), var(--glass-specular-dim-dark));
    --glass-tooltip-bg: light-dark(var(--glass-tooltip-bg-light), var(--glass-tooltip-bg-dark));
    --glass-tooltip-ink: light-dark(var(--glass-tooltip-ink-light), var(--glass-tooltip-ink-dark));
  }
}

/* 原生模态框滚动锁定与遮罩（严格使用 Token 色值） */
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: color-mix(in oklab, var(--ink-1) 42%, transparent);
}
`,z=`@import 'tailwindcss';
@import './design-tokens.css';

@theme {
  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-accent-soft: var(--accent-soft);
  --color-accent-ink: var(--accent-ink);

  --color-canvas: var(--neutral-1);
  --color-subtle: var(--neutral-2);
  --color-line: var(--neutral-3);
  --color-well: var(--well);
  --color-hairline: var(--hairline);
  --color-surface: var(--surface);

  --color-ink-1: var(--ink-1);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);

  --radius-sm: var(--radius-sm);
  --radius-md: var(--radius-md);

  --shadow-sm: var(--shadow-sm);
  --shadow-md: var(--shadow-md);
  --shadow-lg: var(--shadow-lg);
}

@layer base {
  html,
  body,
  #app {
    height: 100%;
    height: 100dvh;
    margin: 0;
    padding: 0;
    background-color: var(--neutral-1);
    color: var(--ink-1);
    font-family: var(--font-sans);
    font-size: var(--text-base);
    line-height: var(--leading-base);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }

  html,
  body {
    overscroll-behavior-y: none;
  }

  * {
    box-sizing: border-box;
    border-color: var(--neutral-3);
    -webkit-tap-highlight-color: transparent;
  }

  h1,
  h2,
  h3 {
    font-family: var(--heading-font);
    text-wrap: balance;
  }

  p {
    text-wrap: pretty;
  }
}

/* ============================================================================
 * 霜琉璃 · 液态玻璃（Liquid Glass）全套结构化视觉体系
 * 与默认「墨刃」平铺细线完全区分：极光光晕底图 + 真实毛玻璃透视 + 玻璃高光内折线 + 桌面悬浮浮岛
 * ============================================================================ */

:root[data-style='glass'],
:root[data-style='glass'] body {
  background-color: var(--glass-backdrop-base);
  background-image:
    radial-gradient(48% 54% at 8% 6%, color-mix(in oklab, var(--glass-orb-1) 42%, transparent), transparent 72%),
    radial-gradient(44% 52% at 92% 10%, color-mix(in oklab, var(--glass-orb-2) 36%, transparent), transparent 74%),
    radial-gradient(46% 52% at 84% 94%, color-mix(in oklab, var(--glass-orb-3) 34%, transparent), transparent 74%),
    radial-gradient(42% 48% at 14% 88%, color-mix(in oklab, var(--glass-orb-4) 26%, transparent), transparent 72%);
  background-attachment: fixed;
}

:root[data-style='glass'] #app {
  background-color: transparent;
}

/* 顶层工作台壳体：透明透出极光光晕，桌面端切换为悬浮浮岛间距 */
:root[data-style='glass'] .ib-workspace-shell {
  background-color: transparent;
}

@media (min-width: 768px) {
  :root[data-style='glass'] .ib-workspace-shell {
    padding: 10px;
    gap: 10px;
  }

  :root[data-style='glass'] .ib-workspace-topbar {
    border: 1px solid var(--glass-edge);
    border-radius: 18px;
    background: linear-gradient(180deg, var(--glass-surface-hi), var(--glass-surface-lo));
    backdrop-filter: blur(24px) saturate(185%);
    -webkit-backdrop-filter: blur(24px) saturate(185%);
    box-shadow:
      inset 0 1px 0 var(--glass-specular),
      inset 0 -1px 0 var(--glass-specular-dim),
      var(--shadow-md);
  }

  :root[data-style='glass'] .ib-workspace-announcement {
    border: 1px solid color-mix(in oklab, var(--accent) 34%, var(--glass-edge));
    border-radius: 14px;
    backdrop-filter: blur(18px) saturate(170%);
    -webkit-backdrop-filter: blur(18px) saturate(170%);
    box-shadow: inset 0 1px 0 var(--glass-specular);
  }

  :root[data-style='glass'] .ib-workspace-body {
    gap: 10px;
  }

  :root[data-style='glass'] .ib-workspace-rail {
    border: 1px solid var(--glass-edge);
    border-radius: 20px;
    background: linear-gradient(165deg, var(--glass-surface-hi), var(--glass-surface-lo));
    backdrop-filter: blur(24px) saturate(185%);
    -webkit-backdrop-filter: blur(24px) saturate(185%);
    box-shadow:
      inset 0 1px 0 var(--glass-specular),
      inset 0 -1px 0 var(--glass-specular-dim),
      var(--shadow-md);
  }

  :root[data-style='glass'] .ib-workspace-sidebar {
    border: 1px solid var(--glass-edge);
    border-radius: 20px;
    overflow: hidden;
    background: linear-gradient(165deg, var(--glass-surface-hi), var(--glass-surface-lo));
    backdrop-filter: blur(22px) saturate(180%);
    -webkit-backdrop-filter: blur(22px) saturate(180%);
    box-shadow:
      inset 0 1px 0 var(--glass-specular),
      inset 0 -1px 0 var(--glass-specular-dim),
      var(--shadow-md);
  }

  :root[data-style='glass'] .ib-workspace-main {
    border: 1px solid var(--glass-edge);
    border-radius: 20px;
    overflow: hidden;
    background-color: var(--glass-canvas-tint);
    backdrop-filter: blur(18px) saturate(165%);
    -webkit-backdrop-filter: blur(18px) saturate(165%);
    box-shadow:
      inset 0 1px 0 var(--glass-specular),
      var(--shadow-md);
  }

  /* 弹性曲线分栏手柄悬浮在浮岛缝隙中央 */
  :root[data-style='glass'] .ib-workspace-body > .ib-split-handle {
    margin-left: -10px;
    margin-right: -10px;
  }
}

/* 全站玻璃卡片、头部与容器材质（带真实毛玻璃与顶部高光内折线） */
:root[data-style='glass'] .bg-surface {
  background: linear-gradient(155deg, var(--glass-surface-hi), var(--glass-surface-lo));
  backdrop-filter: blur(18px) saturate(170%);
  -webkit-backdrop-filter: blur(18px) saturate(170%);
}

:root[data-style='glass'] .bg-surface.border,
:root[data-style='glass'] .bg-surface[class*='rounded-'] {
  border-color: var(--glass-edge);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    inset 0 -1px 0 var(--glass-specular-dim),
    var(--shadow-sm);
}

/* 凹槽输入框与搜索框：烟熏/雾白玻璃槽 */
:root[data-style='glass'] .bg-well,
:root[data-style='glass'] input:not([type='range']):not([type='checkbox']):not([type='radio']),
:root[data-style='glass'] textarea,
:root[data-style='glass'] select {
  backdrop-filter: blur(12px) saturate(150%);
  -webkit-backdrop-filter: blur(12px) saturate(150%);
  border-color: var(--glass-edge);
  box-shadow:
    inset 0 1px 3px color-mix(in oklab, var(--ink-1) 8%, transparent),
    0 1px 0 var(--glass-specular);
}

/* 主强调按钮：液态玻璃高光光泽 + 柔和冰蓝光晕 */
:root[data-style='glass'] button.bg-accent,
:root[data-style='glass'] a.bg-accent {
  background-image: linear-gradient(
    180deg,
    color-mix(in oklab, white 22%, var(--accent)),
    var(--accent)
  );
  box-shadow:
    inset 0 1px 0 color-mix(in oklab, white 48%, transparent),
    0 6px 18px color-mix(in oklab, var(--accent) 34%, transparent);
}

:root[data-style='glass'] button.bg-subtle {
  backdrop-filter: blur(14px) saturate(160%);
  -webkit-backdrop-filter: blur(14px) saturate(160%);
  border-color: var(--glass-edge);
  box-shadow: inset 0 1px 0 var(--glass-specular);
}

/* 弹窗、抽屉与原生 dialog：加厚毛玻璃避免底层文字干扰可读性 */
:root[data-style='glass'] dialog:not(.qq-drawer),
:root[data-style='glass'] [role='dialog'] {
  background-color: var(--glass-modal-bg);
  backdrop-filter: blur(28px) saturate(185%);
  -webkit-backdrop-filter: blur(28px) saturate(185%);
  border-color: var(--glass-edge);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    var(--shadow-lg);
}

:root[data-style='glass'] .qq-drawer-sheet {
  background: linear-gradient(160deg, var(--glass-surface-hi), var(--glass-surface-lo));
  backdrop-filter: blur(26px) saturate(185%);
  -webkit-backdrop-filter: blur(26px) saturate(185%);
  border-right-color: var(--glass-edge);
  box-shadow:
    inset -1px 0 0 var(--glass-specular-dim),
    var(--shadow-lg);
}

/* 左侧导航流体提示胶囊：确保高对比不透明字色 */
:root[data-style='glass'] .fluid-tooltip-shell {
  background-color: var(--glass-tooltip-bg);
  color: var(--glass-tooltip-ink);
  border-color: var(--glass-edge);
  backdrop-filter: blur(18px) saturate(175%);
  -webkit-backdrop-filter: blur(18px) saturate(175%);
}

/* 叠放标签与齿孔印章卡在液态玻璃下自动升级为冰晶胶囊/磨砂亚克力质感 */
:root[data-style='glass'] .ib-stacked-pill {
  border-radius: var(--radius-full);
  backdrop-filter: blur(12px) saturate(165%);
  -webkit-backdrop-filter: blur(12px) saturate(165%);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    0 2px 8px color-mix(in oklab, var(--ink-1) 8%, transparent);
}

:root[data-style='glass'] .ib-stamp-surface {
  backdrop-filter: blur(16px) saturate(175%);
  -webkit-backdrop-filter: blur(16px) saturate(175%);
}

:root[data-style='glass'] .ib-stamp-frame {
  border-radius: calc(var(--radius-sm) - 1px);
  box-shadow: inset 0 1px 0 var(--glass-specular);
}

:root[data-style='glass'] .ib-hover-card,
:root[data-style='glass'] .ib-context-menu,
:root[data-style='glass'] .ib-selection-bar {
  background-color: var(--glass-modal-bg);
  border-color: var(--glass-edge);
  backdrop-filter: blur(24px) saturate(185%);
  -webkit-backdrop-filter: blur(24px) saturate(185%);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    var(--shadow-lg);
}

:root[data-style='glass'] .ib-bouncy-capsule {
  backdrop-filter: blur(16px) saturate(175%);
  -webkit-backdrop-filter: blur(16px) saturate(175%);
  box-shadow: inset 0 1px 0 var(--glass-specular);
}

/* 新组件在霜琉璃液态玻璃风格下自动切换冰晶折射质感 */
:root[data-style='glass'] .ib-seg-track {
  border-radius: var(--radius-full);
  border-color: var(--glass-edge);
  background: color-mix(in oklab, var(--glass-surface-lo) 72%, transparent);
  backdrop-filter: blur(14px) saturate(160%);
  -webkit-backdrop-filter: blur(14px) saturate(160%);
}

:root[data-style='glass'] .ib-seg-pill {
  border-radius: var(--radius-full);
  border-color: var(--glass-edge);
  background: linear-gradient(180deg, var(--glass-surface-hi), var(--glass-surface-lo));
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    var(--shadow-sm);
}

:root[data-style='glass'] .ib-spotlight-card {
  border-color: var(--glass-edge);
  background: linear-gradient(155deg, var(--glass-surface-hi), var(--glass-surface-lo));
  backdrop-filter: blur(18px) saturate(170%);
  -webkit-backdrop-filter: blur(18px) saturate(170%);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    inset 0 -1px 0 var(--glass-specular-dim),
    var(--shadow-sm);
}

:root[data-style='glass'] .ib-dock-btn {
  border-color: var(--glass-edge);
  backdrop-filter: blur(14px) saturate(165%);
  -webkit-backdrop-filter: blur(14px) saturate(165%);
  box-shadow: inset 0 1px 0 var(--glass-specular);
}

:root[data-style='glass'] .ib-mobile-group {
  border-color: var(--glass-edge);
  background: linear-gradient(155deg, var(--glass-surface-hi), var(--glass-surface-lo));
  backdrop-filter: blur(18px) saturate(170%);
  -webkit-backdrop-filter: blur(18px) saturate(170%);
  box-shadow:
    inset 0 1px 0 var(--glass-specular),
    var(--shadow-sm);
}

/* 原生 CSS Custom Highlight API 划词高亮色（双风格自适应，不改动 Vue DOM 结构） */
::highlight(ib-note-accent) {
  background-color: color-mix(in oklab, var(--accent) 26%, transparent);
  color: inherit;
}

::highlight(ib-note-jade) {
  background-color: color-mix(in oklab, var(--profile-jade) 28%, transparent);
  color: inherit;
}

::highlight(ib-note-amber) {
  background-color: color-mix(in oklab, var(--profile-amber) 30%, transparent);
  color: inherit;
}

@media (forced-colors: active) {
  :root[data-style='glass'] html,
  :root[data-style='glass'] body {
    background-image: none;
  }

  :root[data-style='glass'] .bg-surface,
  :root[data-style='glass'] .ib-workspace-topbar,
  :root[data-style='glass'] .ib-workspace-rail,
  :root[data-style='glass'] .ib-workspace-sidebar,
  :root[data-style='glass'] .ib-workspace-main {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

/* 移动端悬浮底栏安全区内的聚焦滚动留白 */
.mobile-dock-scroll {
  scroll-padding-bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px));
}

/* 合成层物理缓动曲线与动效原语 */
:root {
  --ease-snappy: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
}

@supports (animation-timing-function: linear(0, 1)) {
  :root {
    --ease-spring: linear(
      0,
      0.009 1.2%,
      0.036 2.5%,
      0.135 5.2%,
      0.487 12.1%,
      0.793 18.6%,
      0.976 24.4%,
      1.058 29.8%,
      1.076 33.8%,
      1.059 39.2%,
      1.007 49.4%,
      0.992 59.8%,
      1
    );
  }
}

/* Vue Transition: ib-fade-slide（仅驱动 transform 与 opacity 合成属性） */
.ib-fade-slide-enter-active {
  transition:
    opacity 220ms var(--ease-snappy),
    transform 240ms var(--ease-spring);
}

.ib-fade-slide-leave-active {
  transition:
    opacity 160ms var(--ease-snappy),
    transform 160ms var(--ease-snappy);
}

.ib-fade-slide-enter-from,
.ib-fade-slide-leave-to {
  opacity: 0;
  transform: translate3d(0, 6px, 0) scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .ib-fade-slide-enter-active,
  .ib-fade-slide-leave-active {
    transition: opacity 120ms ease;
  }

  .ib-fade-slide-enter-from,
  .ib-fade-slide-leave-to {
    transform: none;
  }
}

/* 墨刃印章质感荣誉勋章卡片 */
.ib-medal-card {
  position: relative;
  overflow: hidden;
  transition:
    transform 220ms var(--ease-spring),
    border-color 180ms ease,
    box-shadow 200ms ease;
}

.ib-medal-card::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background: linear-gradient(
    115deg,
    transparent 20%,
    color-mix(in oklab, var(--accent) 12%, transparent) 50%,
    transparent 80%
  );
  transform: translate3d(-40%, 0, 0);
  transition:
    opacity 240ms ease,
    transform 420ms var(--ease-snappy);
}

@keyframes ib-medal-in {
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ib-medal-card {
    animation: ib-medal-in 320ms var(--ease-spring) backwards;
    animation-delay: min(calc(var(--stagger-index, 0) * 45ms), 360ms);
  }

  .ib-medal-card:hover {
    transform: translate3d(0, -2px, 0);
  }

  .ib-medal-card:hover::after {
    opacity: 1;
    transform: translate3d(40%, 0, 0);
  }
}

/* 实时倒计时与模型就绪低频呼吸圆点（遵守 WCAG 2.3.1 闪动上限） */
.ib-pulse-dot {
  position: relative;
  display: inline-block;
  inline-size: 8px;
  block-size: 8px;
  border-radius: var(--radius-full);
  background-color: var(--accent);
}

@keyframes ib-pulse-ring {
  0%,
  100% {
    opacity: 0.75;
    transform: scale(1);
  }
  50% {
    opacity: 0;
    transform: scale(2.1);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ib-pulse-dot::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-full);
    background-color: var(--accent);
    animation: ib-pulse-ring 2.4s var(--ease-snappy) infinite;
  }
}

/* 注册侧滑抽屉滚动驱动遮罩自定义属性，供 Modern Web Guidance 滚动时间线插值 */
@property --drawer-backdrop {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

/* 手机上的搜索与个人详情使用完整页面，给输入和阅读留出空间。 */
@media (max-width: 767px) {
  .community-sheet[role="dialog"] {
    padding: 0;
  }
  .community-sheet[role="dialog"] > div:first-child,
  dialog[aria-labelledby="post-composer-title"][open] {
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border: 0;
    border-radius: 0;
    padding-block: env(safe-area-inset-top) env(safe-area-inset-bottom);
  }
  .community-sheet button[aria-label^="关闭"] {
    min-width: 40px;
    min-height: 40px;
  }
}
`,L=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>设计工坊 · Ink & Blades</title>
<link rel="icon" href="__LOGO__"><style>
__TOKENS__
__GLASS__

*{box-sizing:border-box}body{margin:0;background:var(--neutral-1);color:var(--ink-1);font:14px/1.6 "Microsoft YaHei",sans-serif;--brand:var(--accent);--line:var(--neutral-3);--mute:var(--ink-2)}
header,nav,footer{display:flex;align-items:center;gap:12px}header{padding:14px 4vw;border-bottom:1px solid var(--line)}strong{font:700 18px var(--font-sans);color:var(--ink-1)}header span{border-left:1px solid var(--line);padding-left:16px}button,input,textarea,select{font:inherit;color:inherit;background:var(--well);border:1px solid var(--line);border-radius:8px;padding:9px 12px;min-width:0}button,select{cursor:pointer}button:hover,input:focus,textarea:focus,select:focus{outline:1px solid var(--brand)}#save{margin-left:auto;background:var(--brand);color:var(--accent-ink);font-weight:bold;padding-inline:22px}
main{display:grid;grid-template-columns:1fr clamp(375px,36vw,550px);height:calc(100dvh - 73px)}section{display:grid;place-content:center;justify-items:center;gap:14px;background:none}canvas{height:auto;box-shadow:var(--shadow-lg);cursor:zoom-in}canvas.large{max-height:98vh;object-fit:contain;position:fixed;inset:0;margin:auto;width:min(96vw,69vh);box-shadow:0 0 0 100vmax black;cursor:zoom-out;z-index:4}footer,small{color:var(--mute);font-size:12px}aside{background:var(--surface);border-left:1px solid var(--line);overflow:auto;padding:24px 7% 55px}h2{margin:0 0 14px;font-size:18px}nav button{flex:1;text-align:left;display:flex;align-items:center;gap:10px;padding:8px;font-size:13px}nav img{width:36px;border-radius:3px}button.active{border-color:var(--brand);color:var(--brand);background:var(--accent-soft)}details{border-bottom:1px solid var(--line);padding:17px 0}summary{font-size:15px;font-weight:bold;cursor:pointer}summary::marker{color:var(--brand)}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-top:12px}label{min-width:0;font-size:13px;color:var(--mute)}input,textarea,select{width:100%;display:block;margin-top:5px;color:var(--ink-1);font-size:14px}textarea{resize:vertical}.wide{grid-column:1/-1}input[type=range]{accent-color:var(--brand);padding:0}#reset{float:right;padding:3px 9px;font-size:12px}nav+label{display:block;margin-top:12px}#hint{color:var(--brand)}
@media(max-width:760px){main{display:block;height:auto}section{padding:18px}canvas{width:min(76vw,38vh)}header{gap:8px}strong{font-size:16px}header span{padding-left:8px}#save{padding:8px 10px}aside{padding:18px 5%}}

body{font-size:13px}header{padding:10px 2vw;min-height:64px;flex-wrap:wrap}header button,aside button,footer button{padding:6px 10px}button:disabled{opacity:.4;cursor:default}main{grid-template-columns:242px 1fr 370px;height:calc(100dvh - 64px)}aside{padding:20px 17px 50px}aside:first-child{border:0;border-right:1px solid var(--line)}section{min-width:0;overflow:auto;background:none}canvas{width:min(calc(100vw - 660px),calc((100dvh - 216px)*.71428));touch-action:none;cursor:grab}canvas:active{cursor:grabbing}nav{gap:6px}nav button{display:grid;gap:4px;text-align:center;padding:6px}nav img{width:100%}h2{font-size:16px}h3{font-size:14px;margin:15px 0 8px}input,textarea,select{padding:7px 9px;font-size:13px}textarea{line-height:1.65}details{padding:12px 0}summary{font-size:14px}.line{display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin:7px 0}.line button{padding:4px 8px}.line input{flex:1;margin:0}.layer{display:flex;margin:3px 0;gap:3px}.layer button:first-child{flex:1;text-align:left;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.layer button{padding:6px;border-color:transparent}button.active,summary b,#status{color:var(--brand)}.line button:hover{color:var(--brand)}footer{flex-wrap:wrap;justify-content:center;gap:6px}#props{padding:10px;background:var(--well);border-radius:10px;margin-top:12px}#props .grid{grid-template-columns:1fr 1fr 1fr;gap:6px}#props input{padding:5px}#hint{max-width:32em;margin:0;min-height:20px;text-align:center}dialog{color:inherit;background:var(--surface);border:1px solid var(--line);border-radius:15px;width:min(430px,95vw)}dialog::backdrop{background:color-mix(in srgb,black 68%,transparent)}#status{font-size:12px}.accent{color:var(--brand);border-color:var(--brand)}.tools{gap:3px}.tools button{padding:3px 7px}.skill{border-top:1px solid var(--line);margin:12px 0;padding-top:4px}.skill:first-child{border:0}#left{scrollbar-width:thin}
@media(max-width:1050px){main{grid-template-columns:185px 1fr 310px}canvas{width:min(calc(100vw - 530px),calc((100dvh - 216px)*.71428))}aside{padding:10px}nav button{font-size:11px}}
@media(max-width:840px){main{display:flex;flex-direction:column;height:auto}section{order:-1;padding:12px;overflow:visible}canvas{width:min(76vw,41vh)}aside{overflow:visible;padding:12px 5%}nav img{width:38px}nav button{display:flex}header{gap:5px}#layers{max-height:148px;overflow:auto}#status{width:100%}#left{padding-bottom:0}}

body{font-family:var(--font-sans)}
header{background:var(--surface);gap:8px}
header img,button,input,textarea,select,nav img{border-radius:var(--radius-sm)}
header select{width:auto;margin:0;padding:6px}
#status{color:var(--ink-2);margin-right:auto}
#save{margin-left:0}
#props,dialog{border-radius:var(--radius-md);border:1px solid var(--line)}
aside{scrollbar-width:thin}
option{color:CanvasText;background:Canvas}
:root[data-style=glass] :is(header,aside,dialog){
 background:linear-gradient(155deg,var(--glass-surface-hi),var(--glass-surface-lo));
 backdrop-filter:blur(24px) saturate(145%);border:1px solid var(--glass-edge);
 box-shadow:inset 0 1px 0 var(--glass-edge),var(--shadow-md);
 border-radius:var(--radius-md)
}
:root[data-style=glass] header{margin:8px 10px 0}
:root[data-style=glass] main{padding:10px;height:calc(100dvh - 72px)}
:root[data-style=glass] button:not(nav button){border-radius:var(--radius-full)}
:root[data-style=glass] #props{background:var(--neutral-2)}
@media(max-width:1090px){header{gap:4px;padding:6px}header button,#save,header select{padding:6px;font-size:12px}header span{display:none}header strong{font-size:14px}}
@media(max-width:840px){:root[data-style=glass] main{height:auto;gap:10px}header{justify-content:center}#status{width:auto}#left{padding-bottom:12px}}

#current{display:flex;align-items:center;text-align:left;gap:10px;width:100%;padding:8px;border-radius:var(--radius-md);background:var(--accent-soft)}
#cover{width:35%;border-radius:var(--radius-sm)}
#current small,#catalog small{display:block;margin-top:4px;overflow-wrap:anywhere}
#browse{width:100%;margin:8px 0;color:var(--accent)}
#library{width:min(850px,95vw);max-height:88dvh;padding:20px;overflow:hidden;background-color:var(--neutral-1)}
#library h2{margin:0}#closeLib,#total{margin-left:auto}
#order{width:auto;margin:0}#query{min-width:140px}
#catalog{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(165px,100%),1fr));gap:12px;max-height:calc(88dvh - 196px);overflow:auto;padding:3px}
#catalog article{border:1px solid var(--line);background:var(--surface);border-radius:var(--radius-md);padding:10px}
#catalog article.active{border-color:var(--accent);background:var(--accent-soft)}
#catalog button.pick{display:block;width:100%;border:0;border-radius:var(--radius-sm);background:transparent;text-align:left;padding:0}
.pick img{display:block;width:100%;border-radius:var(--radius-sm);margin-bottom:8px}
#catalog .line{margin:6px 0 0;justify-content:space-between}
#catalog p{grid-column:1/-1}
@media(max-width:840px){#cover{width:48px}#catalog{grid-template-columns:repeat(2,minmax(0,1fr));max-height:calc(88dvh - 235px)}}

#library{overflow:auto}
#storage{display:block;margin-bottom:8px}
#catalog{max-height:calc(85dvh - 225px)}
#catalog article{display:flex;flex-direction:column}
#catalog article .line{margin-top:auto}
#catalog .manage{margin-top:8px;width:100%}
#install{font-size:15px;background:var(--accent);color:var(--accent-ink);padding:10px 16px}
body.waiting #card,body.waiting #card+footer{display:none}
body.waiting aside:last-child{opacity:.55}
@media(max-height:530px){#catalog{max-height:none}}
#sample{width:min(50vw,34vh,240px);box-shadow:var(--shadow-lg);border-radius:var(--radius-sm)}
#workbench{width:min(670px,94vw);max-height:85dvh;overflow:auto;padding:22px;color:var(--ink-1);background:var(--surface)}
#workbench h2{margin:0 auto 0 0}
#workbench h3{margin:18px 0 6px}
#workbench .line,#actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:8px 0}
#workbench button,#actions button{padding:7px 10px}
#workbench :is(input,select,textarea){max-width:100%}
#workbench textarea{width:100%;min-height:170px}
#workbench .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
#workbench .pair img{display:block;width:100%;margin-bottom:8px}
#feedback{display:block;color:var(--accent);white-space:pre-wrap;overflow-wrap:anywhere}
#actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#actions button{font-size:12px;padding:6px 2px}
#actions button:last-child{grid-column:1/-1}
#left small{overflow-wrap:anywhere}
:root[data-inline="1"] header :is(img,strong,span){display:none}
:root[data-inline="1"] header{padding:6px 10px;min-height:46px;gap:6px;justify-content:flex-start}
:root[data-inline="1"] #save{margin-left:auto}
</style>
<header><img src="__LOGO__" width="32" height="32" alt="IB"><strong>Ink & Blades</strong><span>设计工坊</span><button id="undo">↶ 撤销</button><button id="redo">↷ 重做</button><button id="project">保存工程</button><button id="open">打开工程</button><small id="status"></small><select id="style" aria-label="界面风格"><option value="ink">墨刃默认</option><option value="glass">霜琉璃</option></select><select id="theme" aria-label="明暗模式"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select><button id="save">导出图片 ↓</button></header>
<main><aside id="left"><h2>卡牌模板</h2><button id="current" disabled aria-label="打开模板库"><img id="cover" alt=""><span><b id="title"></b><small id="credit"></small></span></button>
<button id="browse" disabled>切换模板</button>
<dialog id="library" aria-label="模板库">
<div class="line"><h2>模板库</h2><button id="closeLib">关闭</button></div>
<div class="line"><input id="query" type="search" placeholder="搜索模板名、版本或来源" aria-label="搜索模板"><select id="order" aria-label="模板排序"><option>默认排序</option><option>名称排序</option><option>来源排序</option><option>最近使用</option><option>收藏优先</option></select></div>
<div class="line"><button id="only">☆ 只看收藏</button><button id="installed">已安装</button><small id="total"></small></div>
<small id="storage" role="status"></small><div id="catalog"></div></dialog><label><input type="checkbox" id="sync" style="width:auto;display:inline"> 切换时沿用武将与技能</label>
<h3>创作工具</h3><div id="actions"></div>
<label><input id="snap" type="checkbox" checked style="width:auto;display:inline"> 智能吸附</label>
<details><summary>快捷键</summary><small>拖拽四角/四边手柄缩放，顶部圆柄旋转（按住 Shift 步进 15°），Alt 中心缩放或暂停吸附；方向键微调，Shift 加速，滚轮缩放，[ ] 调整层级，Delete 删除素材，Ctrl + Z / Y 撤销与重做，Ctrl + S 下载工程。</small></details>
<h3>素材</h3><div class="line"><button id="upload">替换立绘</button><button id="cut">人物出框</button><button id="extra">＋ 图片</button><button id="text">＋ 文字</button></div>
<small>透明人物可在图层属性中选择出框方向。</small>
<h3>图层</h3><small id="layerCount" role="status"></small><div id="layers"></div></aside>
<section><footer id="info"></footer><img id="sample" hidden alt="模板样稿"><button id="install" hidden></button><button id="more" hidden>浏览模板库</button><canvas id="card"></canvas><footer><button id="zoom">放大预览</button>拖拽手柄缩放/旋转 · 拖动移动 · 滚轮缩放 · 方向键微调</footer><p id="hint"></p></section>
<aside><button id="reset">恢复样稿</button><h2>卡面编辑</h2><div id="props"></div><div id="panel"></div><small>草稿保存在当前浏览器，换设备请保存工程。</small></aside></main>
<dialog id="workbench"><div class="line"><h2 id="toolTitle"></h2><button id="hideTools">关闭</button></div><small id="feedback" role="status"></small><div id="toolBody"></div></dialog>
<input hidden type="file" id="file" accept="image/png,image/webp,image/jpeg"><input hidden type="file" id="json" accept=".json">
<dialog id="export"><h2>导出卡面</h2><div class="grid"><label>图片格式<select id="format"><option>PNG</option><option>JPEG</option><option>WebP</option></select></label><label>输出尺寸<select id="scale"><option value=".5">半尺寸</option><option value="1" selected>原始尺寸</option><option value="2">两倍尺寸</option></select></label><label>四边扩展（像素）<input type="number" id="bleed" value="0" min="0" max="300"></label><label>扩展方式<select id="edge"><option>白边</option><option>镜像出血</option></select></label><label class="wide">署名水印（选填）<input id="water" maxlength="50"></label></div><p id="size"></p><footer><button id="cancel">取消</button><button id="download" class="accent">下载图片</button></footer></dialog>
<script>const cards=__CARDS__
__SCRIPT__<\/script></html>
`,C=""+new URL("studio-B5eFguKL.js",import.meta.url).href,E=JSON.parse('[{"id":"silver-city","name":"白银之城","source":"绯瞳","layout":"silver","variant":"星纹卷宗版（柔光新字版）","w":1500,"h":2100,"thumb":"data:image/jpeg;base64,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","path":"packs/silver-city.js","revision":"8532e8ddaa141d7b","bytes":2976572,"fields":[{"key":"势力","value":"侦探事务所"},{"key":"设计师","value":"设计  小小瞳"},{"key":"扩展名","value":"雾都疑案"},{"key":"画师","value":"画师  官方美术"},{"key":"武将名称","value":"侦探"},{"key":"武将称号","value":"乌鸦的利爪"},{"key":"英文名","value":"THE DETECTIVE"},{"key":"引文","value":"“她只问了一件事。\\n　钟停了，谁还在上弦？”"},{"key":"评价者","value":"——  委托人"},{"key":"技能二技能名","value":"反证"},{"key":"技能二正文","value":"每回合限一次，其他角色使用牌指定你为唯一目标后，你可展示一张同名手牌，令其改为对自己使用此牌。"},{"key":"技能一技能名","value":"勘验"},{"key":"技能一正文","value":"出牌阶段限一次，你可亮出牌堆顶四张牌。令一名其他角色获得其中一张，你获得其左侧的牌，依次使用其右侧的牌。"}]},{"id":"notice-board","name":"告示牌","source":"绯瞳","layout":"paper","variant":"复古报刊","w":1650,"h":2310,"thumb":"data:image/jpeg;base64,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","path":"packs/notice-board.js","revision":"4fd6335f85e5be29","bytes":3208703,"fields":[{"key":"报头","value":"人物画报"},{"key":"特刊","value":"文学特刊"},{"key":"刊号","value":"No. 001"},{"key":"刊年","value":"一九五七年"},{"key":"报头英文","value":"THE  PORTRAIT  GAZETTE"},{"key":"版次","value":"第 一 版"},{"key":"武将名称","value":"海明威"},{"key":"英文名","value":"Ernest Hemingway"},{"key":"引文","value":"他精通叙事艺术，对当代文风\\n产生了深远的影响。"},{"key":"评价者","value":"—— 瑞典学院，1954"},{"key":"势力","value":"美国"},{"key":"武将称号","value":"硬汉派作家"},{"key":"图号","value":"图一"},{"key":"说明","value":"海明威在海上，1937 年"},{"key":"图注副题","value":"ART"},{"key":"设计师","value":"设计  小小瞳"},{"key":"画师","value":"画师  Waldo Peirce"},{"key":"扩展名","value":"海上来信"},{"key":"技能二技能名","value":"归航"},{"key":"技能二正文","value":"结束阶段，你可从牌堆底依次亮出至多五张牌，直到亮出的牌与你本回合使用过的一张牌同名。你获得首尾两张牌，然后将其余牌以任意顺序置于牌堆顶。"},{"key":"技能一技能名","value":"冰山"},{"key":"技能一正文","value":"出牌阶段限一次，你可将一张手牌背面朝上置于牌堆顶，然后亮出其下三张牌。一名其他角色选择其中一张，你获得其余两张。若所选牌与你置顶的牌同色，你可将这两张牌一并使用。"},{"key":"体力数字","value":"4"}]}]'),X={key:0,class:"studio-inline flex min-h-0 flex-1 flex-col bg-canvas"},Q=P({__name:"Studio",props:{uid:{},inline:{type:Boolean,default:!1}},emits:["close"],setup(c,{expose:a,emit:e}){const s=c,g=e,i=U(),t=U(),l=d=>new URL(d,document.baseURI).href,o=z.match(/:root\[data-style='glass'\],\s*:root\[data-style='glass'\] body\s*\{[^}]+\}/)?.[0]??"",r=document.createElement("script");r.type="application/json",r.id="ib-config",r.dataset.uid=String(s.uid),r.dataset.base=W()+"/client-hot/",s.inline&&(r.dataset.inline="1"),r.textContent=JSON.stringify(E.map(d=>({...d,path:d.path.replace(/^packs\//,"community-packs/")}))).replaceAll("<","\\u003c");const A=document.createElement("script");A.src=l(C);const p=L.split("<script>const cards=")[0].replaceAll("__LOGO__",()=>l(B)).replace("__TOKENS__",()=>F).replace("__GLASS__",()=>o).replace(">模板库</h2>",">社区模板</h2>")+r.outerHTML+A.outerHTML+"</html>";function u(){const d=t.value?.contentDocument;if(!d)return!1;const n=d.querySelectorAll("dialog[open]"),k=n[n.length-1];return k?(k.close(),!0):!1}return D(()=>{t.value&&Object.assign(t.value,{studioApi:Y(s.uid)}),s.inline||i.value?.showModal(),t.value?.addEventListener("studio-close",()=>g("close"),{once:!0})}),Z(()=>{try{t.value?.contentWindow?.dispatchEvent(new Event("pagehide"))}catch{}}),a({closeInnerDialog:u}),(d,n)=>c.inline?(w(),S("div",X,[V("iframe",{ref_key:"frame",ref:t,title:"设计工坊",srcdoc:p},null,512)])):(w(),S("dialog",{key:1,ref_key:"modal",ref:i,"aria-label":"设计工坊",onCancel:n[0]||(n[0]=M(k=>g("close"),["prevent"]))},[V("iframe",{ref_key:"frame",ref:t,title:"设计工坊",srcdoc:p},null,512)],544))}}),$=K(Q,[["__scopeId","data-v-76e1c708"]]);export{$ as default};
