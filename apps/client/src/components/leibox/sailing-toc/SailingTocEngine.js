// Native DOM port adapted from LeiBox Sailing Table of Contents.
// Design reference: Emir Ayaz (https://x.com/emirayaz/status/2113414926911881647/video/1)
// Retain source notices and design-reference attribution.
import { createSurface } from "./motion-runtime";

const CSS = `
.st-nav-shell{position:relative;width:100%;padding:4px 4px 6px 0;color:var(--ink-2);font-family:var(--font-sans);user-select:none}
.st-contents{margin:0 0 8px 34px;font-size:12px;line-height:18px;font-weight:600;color:var(--ink-3)}
.st-track-wrap{position:relative;width:100%}
.st-rail{position:absolute;left:0;top:0;width:36px;height:100%;overflow:visible;pointer-events:none}
.st-route{fill:none;stroke:var(--neutral-3);stroke-width:1.4;stroke-dasharray:3 3}
.st-end{fill:var(--surface);stroke:var(--ink-3);stroke-width:1.2}
.st-end-dot{fill:var(--ink-3);stroke:none}
.st-ship{position:absolute;left:-2px;top:0;width:32px;height:28px;pointer-events:none;transform-origin:center;will-change:transform}
.st-ship svg{width:100%;height:100%;display:block;overflow:visible}
.st-ship path{fill:var(--surface);stroke:var(--accent);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.st-ship path.st-line{fill:none}
.st-ship .st-wake{position:absolute;inset:0;overflow:visible;pointer-events:none}
.st-wake ellipse{fill:none;stroke:var(--accent);stroke-width:.85;opacity:0}
.st-links{position:relative;display:flex;flex-direction:column;gap:2px;margin-left:32px}
.st-link{display:block;width:100%;border:0;border-radius:var(--radius-sm);background:transparent;padding:5px 8px;text-align:left;font-size:12px;line-height:18px;font-weight:500;color:var(--ink-2);cursor:pointer;transition:transform .24s cubic-bezier(.22,1,.36,1),color .18s,background-color .18s;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-link:hover{color:var(--ink-1);background:var(--neutral-2)}
.st-link.is-active{color:var(--accent);background:var(--accent-soft);font-weight:600;transform:translateX(4px)}
.st-link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.st-link{transition:none}}
`;

const MARKUP = `
<nav class="st-nav-shell" aria-label="规则章节目录">
  <div class="st-contents">规则目录</div>
  <div class="st-track-wrap">
    <svg class="st-rail" aria-hidden="true">
      <path class="st-route" d="" />
      <circle class="st-end st-end-top" cx="14" cy="10" r="3" />
      <circle class="st-end-dot st-dot-top" cx="14" cy="10" r="1" />
      <circle class="st-end st-end-bot" cx="14" cy="100" r="3" />
      <circle class="st-end-dot st-dot-bot" cx="14" cy="100" r="1" />
    </svg>
    <div class="st-ship" aria-hidden="true">
      <svg class="st-wake" viewBox="0 0 100 88">
        <ellipse cx="51" cy="79" rx="22" ry="5" />
        <ellipse cx="51" cy="79" rx="40" ry="10" />
      </svg>
      <svg viewBox="0 0 100 88">
        <path d="M7 65C29 75 66 73 93 57L92 64C72 83 32 88 14 73Z" />
        <path class="st-line" d="M8 65C32 72 65 69 93 57M14 73C36 80 70 76 92 64" />
        <path class="st-line" d="M29 13V71M56 3V69M79 12V64" />
        <path d="M29 17C19 14 14 19 18 28L29 32Z" />
        <path d="M29 34C16 28 11 38 18 47L29 51Z" />
        <path d="M29 53C19 47 15 56 23 66L29 70Z" />
        <path d="M56 8C46 3 39 9 42 20L56 25Z" />
        <path d="M56 29C40 22 35 32 43 44L56 49Z" />
        <path d="M56 51C41 44 37 54 46 65L56 69Z" />
        <path d="M80 16Q92 30 95 48L80 56Z" />
        <path class="st-line" d="M1 61L29 48M8 65L29 58M29 69L56 38M56 68L79 42M29 13L34 12V16H29M56 3H62V7H56" />
      </svg>
    </div>
    <div class="st-links" role="list"></div>
  </div>
</nav>
`;

export function mountSailingToc(target, initial = {}) {
  const scope = createSurface(
    target,
    { css: CSS, markup: MARKUP, width: 220, height: 340, responsive: true },
    initial
  );
  const { root, document, window, on, requestAnimationFrame, cancelAnimationFrame, reduced } = scope;
  const shell = root.querySelector(".st-nav-shell");
  const titleEl = root.querySelector(".st-contents");
  const trackWrap = root.querySelector(".st-track-wrap");
  const rail = root.querySelector(".st-rail");
  const route = root.querySelector(".st-route");
  const endBot = root.querySelector(".st-end-bot");
  const dotBot = root.querySelector(".st-dot-bot");
  const linksEl = root.querySelector(".st-links");
  const ship = root.querySelector(".st-ship");
  const ripples = [...root.querySelectorAll(".st-wake ellipse")];

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  let currentOptions = { ...initial };
  let items = Array.isArray(initial.items) ? initial.items : [];
  let buttons = [];
  let active = 0;
  let y = 14;
  let targetY = 14;
  let velocity = 0;
  let roll = 0;
  let yaw = 0;
  let phase = 0;
  let frame = 0;
  let last = 0;
  let visible = true;
  let alive = true;

  function railBounds() {
    const h = Math.max(80, trackWrap.offsetHeight || 280);
    const topPad = 10;
    const botPad = Math.max(topPad + 24, h - 10);
    return { h, topPad, botPad };
  }

  function draw() {
    const { h, topPad, botPad } = railBounds();
    rail.setAttribute("viewBox", `0 0 36 ${h}`);
    endBot.setAttribute("cy", String(botPad));
    dotBot.setAttribute("cy", String(botPad));

    const minCenter = topPad + 16;
    const maxCenter = Math.max(minCenter, botPad - 16);
    const center = clamp(y + (reduced() ? 0 : Math.sin(phase * 2.2) * 0.6), minCenter, maxCenter);
    const seg = Math.min(18, Math.max(8, (botPad - topPad) / 6));
    const upper = Math.max(topPad, center - seg);
    const lower = Math.min(botPad, center + seg);

    route.setAttribute(
      "d",
      `M14 ${topPad}L14 ${upper}C14 ${center - 9} 26 ${center - 9} 26 ${center}C26 ${center + 9} 14 ${center + 9} 14 ${lower}L14 ${botPad}`
    );
    ship.style.transform = `translateY(${center - 14}px) perspective(200px) rotateY(${yaw}deg) rotateZ(${roll}deg)`;

    ripples.forEach((ripple, idx) => {
      const progress = (phase / 2.4 + idx / 2) % 1;
      ripple.setAttribute("rx", String(20 + progress * 34));
      ripple.setAttribute("ry", String(5 + progress * 10));
      ripple.style.opacity = String(reduced() ? 0 : Math.sin(progress * Math.PI) ** 2 * 0.25);
    });
  }

  function schedule() {
    if (alive && visible && !document.hidden && !frame) {
      frame = requestAnimationFrame(tick);
    }
  }

  function selectIndex(idx, snap = false) {
    if (!buttons.length) return;
    active = clamp(idx, 0, buttons.length - 1);
    buttons.forEach((btn, i) => {
      btn.classList.toggle("is-active", i === active);
      if (i === active) btn.setAttribute("aria-current", "location");
      else btn.removeAttribute("aria-current");
    });
    const btn = buttons[active];
    targetY = btn.offsetTop + btn.offsetHeight / 2;
    if (snap || reduced()) {
      y = targetY;
      velocity = roll = yaw = 0;
      draw();
    } else {
      schedule();
    }
  }

  function tick(now) {
    frame = 0;
    if (!alive || !visible || document.hidden) {
      last = 0;
      return;
    }
    const dt = Math.min(0.032, (now - (last || now)) / 1000);
    last = now;
    if (reduced()) {
      y = targetY;
      velocity = roll = yaw = 0;
    } else {
      phase += dt;
      velocity += (180 * (targetY - y) - 24 * velocity) * dt;
      y += velocity * dt;
      const smooth = 1 - Math.exp(-dt * 12);
      roll += (clamp(velocity * 0.04, -18, 18) + Math.sin(phase * 1.8) * 1.2 - roll) * smooth;
      yaw += (clamp(velocity * 0.06, -36, 36) + Math.sin(phase * 0.9) * 2.5 - yaw) * smooth;
      if (Math.abs(targetY - y) < 0.1 && Math.abs(velocity) < 0.2) {
        y = targetY;
        velocity = 0;
      }
    }
    draw();
    const moving = Math.abs(targetY - y) > 0.1 || Math.abs(velocity) > 0.2;
    if (moving || !reduced()) schedule();
    else {
      last = 0;
      roll = yaw = 0;
      draw();
    }
  }

  function renderItems(snap = false) {
    if (titleEl) {
      titleEl.textContent = currentOptions.title || "规则目录";
    }
    linksEl.replaceChildren();
    buttons = items.map((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "st-link";
      btn.dataset.tocId = item.id;
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        selectIndex(idx);
        currentOptions.onSelect?.(item.id);
      });
      btn.addEventListener("keydown", (event) => {
        let next = idx;
        if (event.key === "ArrowDown") next = Math.min(buttons.length - 1, idx + 1);
        else if (event.key === "ArrowUp") next = Math.max(0, idx - 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = buttons.length - 1;
        else return;
        event.preventDefault();
        buttons[next]?.focus({ preventScroll: true });
      });
      linksEl.append(btn);
      return btn;
    });
    const activeIdx = currentOptions.activeId
      ? Math.max(0, items.findIndex((i) => i.id === currentOptions.activeId))
      : 0;
    selectIndex(activeIdx, snap);
  }

  const resizeObserver = new scope.ResizeObserver(() => {
    selectIndex(active, true);
  });
  resizeObserver.observe(shell);

  const intersection = new scope.IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible && !reduced()) schedule();
    else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  });
  intersection.observe(shell);

  on(document, "visibilitychange", () => {
    last = 0;
    if (!document.hidden && !reduced()) schedule();
    else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  });

  renderItems(true);
  scope.ready();
  if (!reduced()) schedule();

  scope.addCleanup(() => {
    alive = false;
    if (frame) cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    intersection.disconnect();
  });

  return {
    ...scope.controller,
    update(next = {}) {
      if (!alive) return;
      const prevItemsKey = JSON.stringify(items);
      currentOptions = { ...currentOptions, ...next };
      scope.controller.update(next);
      if (Array.isArray(next.items)) items = next.items;
      if (JSON.stringify(items) !== prevItemsKey) {
        renderItems(true);
        return;
      }
      if (next.title !== undefined && titleEl) {
        titleEl.textContent = next.title || "规则目录";
      }
      if (next.activeId !== undefined) {
        const idx = items.findIndex((i) => i.id === next.activeId);
        if (idx >= 0 && idx !== active) {
          selectIndex(idx);
        }
      }
    },
  };
}
