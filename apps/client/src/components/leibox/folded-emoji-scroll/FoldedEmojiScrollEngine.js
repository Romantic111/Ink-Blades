// src/lib/motion-core/folded-emoji-scroll.mjs
import { createSurface } from "./motion-runtime";

// src/lib/html-in-canvas.ts
function prepareHtmlInCanvas(source, content) {
  if ("content" in source) {
    source.setAttribute("content", "drawable");
    content.setAttribute("drawable", "");
  } else {
    source.setAttribute("layoutsubtree", "");
  }
}
function drawHtmlInCanvas(source, context, content) {
  const transform = context.drawElementImage(content, 0, 0);
  const canvas = source;
  if (transform && typeof canvas.updateElementGeometry === "function") {
    canvas.updateElementGeometry(content, { canvasTransform: transform });
  }
}

// src/lib/motion-core/folded-emoji-renderer.mjs
function createFoldedEmojiRenderer(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  if (gl) {
    const shader = (type, source) => {
      const result = gl.createShader(type);
      gl.shaderSource(result, source);
      gl.compileShader(result);
      return result;
    };
    const vertex = shader(gl.VERTEX_SHADER, "attribute vec2 position;varying vec2 uv;void main(){uv=position*vec2(.5,-.5)+.5;gl_Position=vec4(position,0.,1.);}");
    const fragment = shader(gl.FRAGMENT_SHADER, `
   precision highp float;
   uniform sampler2D pixels;uniform vec2 size;uniform vec2 fold;uniform float padding;
   varying vec2 uv;
   void main(){
    float y=uv.y*size.y,sy=y,u=0.;
    if(fold.x>0.&&y<fold.x){u=1.-y/fold.x;sy=fold.x-(1.570796327-acos(clamp(u,0.,1.)))*fold.x;}
    else if(fold.y>0.&&y>size.y-fold.y){u=1.-(size.y-y)/fold.y;sy=size.y-fold.y+(1.570796327-acos(clamp(u,0.,1.)))*fold.y;}
    float scale=1.-.065*u*u,x=(uv.x-.5)/scale+.5;
    if(x<0.||x>1.){gl_FragColor=vec4(0.);return;}
    vec4 color=texture2D(pixels,vec2(x,(sy+padding)/(size.y+padding*2.)));
    float shade=1.-.22*pow(u,1.5);
    gl_FragColor=vec4(color.rgb*shade,color.a);
   }`);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.clearColor(0, 0, 0, 0);
    const size = gl.getUniformLocation(program, "size"), fold = gl.getUniformLocation(program, "fold"), padding = gl.getUniformLocation(program, "padding");
    let width = 0, height = 0;
    return {
      mode: "webgl",
      draw(source, w, h, ratio, top, bottom, pad) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (width !== source.width || height !== source.height) {
          width = source.width;
          height = source.height;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.uniform2f(size, w, h);
        gl.uniform2f(fold, top, bottom);
        gl.uniform1f(padding, pad);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      destroy() {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    };
  }
  const ctx = canvas.getContext("2d"), edgeCanvas = canvas.ownerDocument.createElement("canvas"), edgeContext = edgeCanvas.getContext("2d");
  return {
    mode: "2d",
    draw(source, w, h, ratio, top, bottom, padding) {
      const sourceY = (y) => {
        if (top && y < top) return top - (Math.PI / 2 - Math.acos(1 - y / top)) * top;
        if (bottom && y > h - bottom) return h - bottom + (Math.PI / 2 - Math.acos(1 - (h - y) / bottom)) * bottom;
        return y;
      };
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(source, 0, padding * ratio, source.width, h * ratio, 0, 0, w, h);
      for (const edge of ["top", "bottom"]) {
        const size = edge === "top" ? top : bottom;
        if (size <= 0) continue;
        const start = edge === "top" ? 0 : Math.floor(h - size), end = edge === "top" ? Math.ceil(size) : h;
        const pixelWidth = Math.ceil(w * ratio), pixelHeight = Math.ceil((end - start) * ratio);
        if (edgeCanvas.width !== pixelWidth || edgeCanvas.height !== pixelHeight) {
          edgeCanvas.width = pixelWidth;
          edgeCanvas.height = pixelHeight;
        }
        edgeContext.setTransform(ratio, 0, 0, ratio, 0, 0);
        edgeContext.clearRect(0, 0, w, end - start);
        ctx.clearRect(0, start, w, end - start);
        for (let y = start; y < end; y++) {
          const sy = sourceY(y) + padding, ey = sourceY(Math.min(h, y + 1)) + padding, height = ey - sy;
          const distance = edge === "top" ? y : h - y - 1, u = Math.max(0, 1 - distance / size), scale = 1 - 0.065 * u * u, width = w * scale, x = (w - width) / 2;
          if (height > 0) edgeContext.drawImage(source, 0, sy * ratio, source.width, height * ratio, x, y - start, width, 1.15);
        }
        edgeContext.globalCompositeOperation = "source-atop";
        const shadeTint = canvas.ownerDocument.defaultView?.getComputedStyle(canvas.parentElement || canvas).color || "currentColor";
        for (let y = start; y < end; y++) {
          const distance = edge === "top" ? y : h - y - 1, u = Math.max(0, 1 - distance / size);
          edgeContext.globalAlpha = 0.16 * u ** 1.5;
          edgeContext.fillStyle = shadeTint;
          edgeContext.fillRect(0, y - start, w, 1);
        }
        edgeContext.globalAlpha = 1;
        edgeContext.globalCompositeOperation = "source-over";
        ctx.drawImage(edgeCanvas, 0, start, w, end - start);
      }
    },
    destroy() {
      edgeCanvas.width = edgeCanvas.height = 0;
    }
  };
}

// src/lib/motion-core/folded-emoji-raster.mjs
function createEmojiRasterWorker(owner, onRow, onError) {
  const browser = owner.defaultView;
  if (!browser.Worker || !browser.OffscreenCanvas) return null;
  const source = `onmessage=event=>{
  const {generation,id,width,height,ratio,entries}=event.data;
  const canvas=new OffscreenCanvas(width,height),ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.textBaseline='alphabetic';
  for(const entry of entries){ctx.font=entry.font;ctx.fillStyle=entry.color;ctx.textAlign=entry.align;ctx.fillText(entry.text,entry.x+(entry.align==='center'?entry.width/2:0),entry.height/2+entry.baseline);}
  const bitmap=canvas.transferToImageBitmap();postMessage({generation,id,bitmap},[bitmap]);
 };`;
  const url = browser.URL.createObjectURL(new browser.Blob([source], { type: "text/javascript" }));
  try {
    const worker = new browser.Worker(url);
    worker.onmessage = (event) => onRow(event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      onError();
    };
    return worker;
  } catch {
    return null;
  } finally {
    browser.URL.revokeObjectURL(url);
  }
}

// src/lib/motion-core/folded-emoji-scroll.mjs
function createFoldedEmojiScroll(target, initial, CSS2, MARKUP2, GROUPS2, ALIASES2) {
  const scope = createSurface(target, { css: CSS2, markup: MARKUP2, width: 592, height: 792 }, initial);
  const { root, on } = scope, scene = root.querySelector(".fe-scene"), stage = root.querySelector(".fe-stage");
  const search = root.querySelector(".fe-search"), scroll = root.querySelector(".fe-scroll"), content = root.querySelector(".fe-content");
  const output = root.querySelector(".fe-output"), source = root.querySelector(".fe-capture");
  const renderer = createFoldedEmojiRenderer(output), texture = source.getContext("2d"), owner = target.ownerDocument;
  scene.dataset.renderer = renderer.mode;
  const viewport = owner.createElement("canvas"), view = viewport.getContext("2d", { willReadFrequently: true }), padding = 72;
  let options = { ...initial }, value = initial?.value ?? "", dead = false, fontsReady = false, frame = 0, nodes = [], boxes = [], entries = [], rows = [], hovered = null, focused = null, top = 0, bottom = 0, w = 590, h = 702, ratio = 1.5, native = false, contentHeight = 702, generation = 0, busy = false;
  let worker = createEmojiRasterWorker(owner, (result) => {
    busy = false;
    const row = rows[result.id];
    if (dead || result.generation !== generation || !row) {
      result.bitmap.close();
      if (!dead) pump();
      return;
    }
    row.bitmap = result.bitmap;
    scene.dataset.rasterCount = String(Number(scene.dataset.rasterCount ?? 0) + row.entries.length);
    if (row.y + row.height >= scroll.scrollTop - padding && row.y <= scroll.scrollTop + h + padding) schedule();
    pump();
  }, () => {
    worker?.terminate();
    worker = null;
    busy = false;
    if (!dead) {
      scene.dataset.rasterMode = "main";
      schedule();
    }
  });
  scene.dataset.rasterMode = worker ? "worker" : "main";
  scene.dataset.rasterPending = "false";
  const records = GROUPS2.map((group) => ({ ...group, items: group.emoji.split(" ").map((emoji) => ({ emoji, label: `${group.title}: ${emoji}`, search: `${emoji} ${group.title} ${group.tags} ${ALIASES2[emoji] ?? ""}`.toLowerCase() })) }));
  const nativeContent = owner.createElement("div");
  source.append(nativeContent);
  prepareHtmlInCanvas(source, nativeContent);
  // Edge/WebView2 实验性 drawElementImage 对离屏裁切子元素会绘制为全透明，统一使用稳定的 snapshot 光栅路径
  native = false;
  function fit() {
    stage.style.transform = `scale(${Math.min(1, Math.max(0.1, scene.clientHeight / 792))})`;
  }
  function position(node) {
    let x = 0, y = 0;
    for (let at = node; at && at !== content; at = at.offsetParent) {
      x += at.offsetLeft;
      y += at.offsetTop;
    }
    return { x, y, width: node.offsetWidth, height: node.offsetHeight };
  }
  function paintVisible(offset) {
    const start = offset - h / 2 - padding, end = offset + h * 1.5 + padding;
    let count = 0;
    for (const row of rows) {
      if (row.canvas || row.bitmap || row.y + row.height < start || row.y > end) continue;
      if (worker && row.entries[0].node.classList.contains("fe-emoji")) continue;
      const canvas = owner.createElement("canvas");
      canvas.width = Math.ceil(w * ratio);
      canvas.height = Math.ceil(row.height * ratio);
      const painter = canvas.getContext("2d", { willReadFrequently: true });
      painter.setTransform(ratio, 0, 0, ratio, 0, 0);
      painter.textBaseline = "alphabetic";
      for (const entry of row.entries) {
        painter.font = entry.font;
        painter.fillStyle = entry.color;
        painter.textAlign = entry.align;
        painter.fillText(entry.text, entry.x + (entry.align === "center" ? entry.width / 2 : 0), entry.height / 2 + entry.baseline);
        count++;
      }
      row.canvas = canvas;
    }
    scene.dataset.rasterCount = String(Number(scene.dataset.rasterCount ?? 0) + count);
    pump();
  }
  function pump() {
    if (!worker || dead || scene.dataset.captureMode === "native") {
      scene.dataset.rasterPending = "false";
      return;
    }
    if (busy) return;
    const offset = scroll.scrollTop;
    const pending = rows.filter((row2) => !row2.bitmap && !row2.canvas && row2.y + row2.height >= offset - h / 2 - padding && row2.y <= offset + h * 1.5 + padding);
    pending.sort((a, b) => Math.max(0, a.y - offset - h, offset - a.y - a.height) - Math.max(0, b.y - offset - h, offset - b.y - b.height));
    const row = pending[0];
    if (!row) {
      scene.dataset.rasterPending = "false";
      return;
    }
    busy = true;
    scene.dataset.rasterPending = "true";
    worker.postMessage({ generation, id: rows.indexOf(row), width: Math.ceil(w * ratio), height: Math.ceil(row.height * ratio), ratio, entries: row.entries.map(({ font, color, align, text, x, width, height, baseline }) => ({ font, color, align, text, x, width, height, baseline })) });
  }
  function capture() {
    if (dead || !scroll.clientWidth || !scroll.clientHeight) return;
    w = scroll.clientWidth;
    h = scroll.clientHeight;
    ratio = Math.min(2, scope.window.devicePixelRatio || 1);
    contentHeight = Math.max(h, content.scrollHeight);
    const styles = /* @__PURE__ */ new Map();
    boxes = [];
    generation++;
    for (const row of rows) {
      if (row.canvas) row.canvas.width = row.canvas.height = 0;
      row.bitmap?.close();
    }
    entries = [...content.querySelectorAll(".fe-heading,.fe-emoji,.fe-empty")].map((node) => {
      const isEmoji = node.classList.contains("fe-emoji"), key = node.className, box = position(node);
      if (!styles.has(key)) {
        const style = scope.window.getComputedStyle(node), font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        texture.font = font;
        const metrics = texture.measureText(isEmoji ? "\u{1F600}" : node.textContent);
        styles.set(key, { font, color: style.color, align: isEmoji || key === "fe-empty" ? "center" : "left", baseline: ((metrics.fontBoundingBoxAscent ?? parseFloat(style.fontSize) * 0.8) - (metrics.fontBoundingBoxDescent ?? parseFloat(style.fontSize) * 0.2)) / 2 });
      }
      const entry = { ...box, ...styles.get(key), node, text: node.textContent };
      if (isEmoji) boxes.push(entry);
      return entry;
    });
    const rowMap = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      if (!rowMap.has(entry.y)) rowMap.set(entry.y, { y: entry.y, height: entry.height, entries: [], canvas: null });
      rowMap.get(entry.y).entries.push(entry);
    }
    rows = [...rowMap.values()];
    source.width = Math.ceil(w * ratio);
    source.height = native ? Math.ceil(contentHeight * ratio) : 1;
    source.style.width = w + "px";
    source.style.height = contentHeight + "px";
    if (output.width !== Math.ceil(w * ratio) || output.height !== Math.ceil(h * ratio)) {
      output.width = Math.ceil(w * ratio);
      output.height = Math.ceil(h * ratio);
    }
    if (viewport.width !== Math.ceil(w * ratio) || viewport.height !== Math.ceil((h + padding * 2) * ratio)) {
      viewport.width = Math.ceil(w * ratio);
      viewport.height = Math.ceil((h + padding * 2) * ratio);
    }
    scene.dataset.captureMode = "snapshot";
    scene.dataset.captureCount = String(Number(scene.dataset.captureCount ?? 0) + 1);
    if (native) {
      nativeContent.className = "fe-content";
      nativeContent.style.cssText = `opacity:1;width:${w}px`;
      nativeContent.innerHTML = content.innerHTML;
      for (const node of nativeContent.querySelectorAll(".fe-emoji")) {
        node.setAttribute("aria-pressed", "false");
        delete node.dataset.hover;
        delete node.dataset.focused;
      }
      try {
        source.requestPaint();
      } catch {
        native = false;
      }
    }
    render();
  }
  source.onpaint = () => {
    if (dead || !native) return;
    try {
      texture.setTransform(ratio, 0, 0, ratio, 0, 0);
      texture.clearRect(0, 0, w, source.height / ratio);
      drawHtmlInCanvas(source, texture, nativeContent);
      scene.dataset.captureMode = "native";
      render();
    } catch {
      native = false;
      scene.dataset.captureMode = "snapshot";
      render();
    }
  };
  function sourceY(y) {
    const offset = scroll.scrollTop;
    if (top && y < top) return offset + top - (Math.PI / 2 - Math.acos(1 - y / top)) * top;
    if (bottom && y > h - bottom) return offset + h - bottom + (Math.PI / 2 - Math.acos(1 - (h - y) / bottom)) * bottom;
    return offset + y;
  }
  function render() {
    if (dead || !entries.length) return;
    if (frame) scope.cancelAnimationFrame(frame);
    frame = 0;
    const offset = scroll.scrollTop, max = Math.max(0, contentHeight - h), fold = scope.reduced() ? 0 : Math.max(0, Math.min(72, options.foldSize ?? 42));
    top = Math.min(fold, offset / 2);
    bottom = Math.min(fold, (max - offset) / 2);
    if (scene.dataset.captureMode !== "native") paintVisible(offset);
    view.setTransform(ratio, 0, 0, ratio, 0, 0);
    view.clearRect(0, 0, w, h + padding * 2);
    const visible = boxes.filter((box) => box.y + box.height >= offset - padding && box.y <= offset + h + padding);
    const hoverSwatch = root.querySelector(".fe-swatch-hover");
    const hoverFill = hoverSwatch ? scope.window.getComputedStyle(hoverSwatch).backgroundColor : "currentColor";
    for (const box of visible) if (box.node === hovered || box.node.dataset.emoji === value) {
      view.fillStyle = hoverFill;
      view.beginPath();
      view.roundRect(box.x, box.y - offset + padding, box.width, box.height, 8);
      view.fill();
    }
    const start = Math.max(0, offset - padding), end = Math.min(contentHeight, offset + h + padding);
    if (scene.dataset.captureMode === "native") {
      if (end > start) view.drawImage(source, 0, start * ratio, source.width, (end - start) * ratio, 0, start - offset + padding, w, end - start);
    } else for (const row of rows) if ((row.bitmap || row.canvas) && row.y + row.height >= start && row.y <= end) view.drawImage(row.bitmap || row.canvas, 0, row.y - offset + padding, w, row.height);
    const focusSwatch = root.querySelector(".fe-swatch-focus");
    const focusStroke = focusSwatch ? scope.window.getComputedStyle(focusSwatch).color : "currentColor";
    for (const box of visible) if (box.node === focused) {
      view.strokeStyle = focusStroke;
      view.lineWidth = 2;
      view.beginPath();
      view.roundRect(box.x + 1, box.y - offset + padding + 1, box.width - 2, box.height - 2, 8);
      view.stroke();
    }
    renderer.draw(viewport, w, h, ratio, top, bottom, padding);
    const pixelsReady = scene.dataset.captureMode === "native" || rows.filter((row) => row.y + row.height >= start && row.y <= end).every((row) => row.bitmap || row.canvas);
    scene.dataset.pixelsReady = String(pixelsReady);
    if (fontsReady && pixelsReady) {
      scene.dataset.ready = "true";
      scope.body.dataset.motionReady = "true";
    }
    scene.dataset.scroll = scroll.scrollTop.toFixed(1);
    scene.dataset.topFold = top.toFixed(2);
    scene.dataset.bottomFold = bottom.toFixed(2);
    scene.dataset.drawCount = String(Number(scene.dataset.drawCount ?? 0) + 1);
  }
  function schedule() {
    if (dead) return;
    if (scope.reduced()) {
      render();
      return;
    }
    if (!frame) frame = scope.requestAnimationFrame(render);
  }
  function rebuild(query) {
    const term = query.trim().toLowerCase();
    hovered = focused = null;
    content.replaceChildren();
    for (const group of records) {
      const items = group.items.filter((item) => !term || item.search.includes(term));
      if (!items.length) continue;
      const section = owner.createElement("section");
      section.className = "fe-section";
      const heading = owner.createElement("h3");
      heading.className = "fe-heading";
      heading.textContent = group.title;
      section.append(heading);
      const grid = owner.createElement("div");
      grid.className = "fe-grid";
      items.forEach((item) => {
        const button = owner.createElement("button");
        button.type = "button";
        button.className = "fe-emoji";
        button.textContent = item.emoji;
        button.dataset.emoji = item.emoji;
        button.setAttribute("aria-label", item.label);
        button.setAttribute("aria-pressed", String(value === item.emoji));
        button.tabIndex = -1;
        grid.append(button);
      });
      section.append(grid);
      content.append(section);
    }
    nodes = [...content.querySelectorAll(".fe-emoji")];
    if (nodes[0]) nodes[0].tabIndex = 0;
    if (!nodes.length) {
      const empty = owner.createElement("p");
      empty.className = "fe-empty";
      empty.textContent = "未找到匹配表情";
      content.append(empty);
    }
    scroll.scrollTop = 0;
    capture();
  }
  function choose(node, notify = true) {
    value = node.dataset.emoji;
    nodes.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.emoji === value)));
    scene.dataset.value = value;
    root.querySelector(".fe-status").textContent = "Selected " + value;
    schedule();
    if (notify) options.onSelect?.(value);
  }
  on(search, "input", () => rebuild(search.value));
  on(search, "keydown", (event) => {
    if (event.key === "Escape") {
      search.value = "";
      rebuild("");
    }
    if (event.key === "ArrowDown" && nodes[0]) {
      event.preventDefault();
      nodes[0].focus();
    }
  });
  on(content, "click", (event) => {
    const button = event.target.closest(".fe-emoji");
    if (button) choose(button);
  });
  on(scroll, "scroll", schedule, { passive: true });
  on(scroll, "click", (event) => {
    if (!event.isTrusted || event.detail === 0) return;
    const physical = scroll.getBoundingClientRect(), px = (event.clientX - physical.left) * w / physical.width, py = (event.clientY - physical.top) * h / physical.height;
    if (py >= top && py <= h - bottom) return;
    event.preventDefault();
    event.stopPropagation();
    const size = py < top ? top : bottom, distance = py < top ? py : h - py, scale = 1 - 0.065 * (1 - distance / size) ** 2, x = (px - w / 2) / scale + w / 2, sy = sourceY(py);
    const box = boxes.find((box2) => x >= box2.x && x < box2.x + box2.width && sy >= box2.y && sy < box2.y + box2.height);
    if (box) choose(box.node);
  }, { capture: true });
  on(content, "keydown", (event) => {
    const current = nodes.indexOf(event.target);
    if (current < 0) return;
    let next = current;
    if (event.key === "ArrowRight") next++;
    else if (event.key === "ArrowLeft") next--;
    else if (event.key === "ArrowDown") next += 9;
    else if (event.key === "ArrowUp") next -= 9;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = nodes.length - 1;
    else return;
    event.preventDefault();
    next = Math.max(0, Math.min(nodes.length - 1, next));
    nodes.forEach((node, i) => node.tabIndex = i === next ? 0 : -1);
    nodes[next].focus();
    nodes[next].scrollIntoView({ block: "nearest", inline: "nearest" });
    if (event.key === "Home") scroll.scrollTop = 0;
    else if (event.key === "End") scroll.scrollTop = scroll.scrollHeight;
  });
  on(content, "focusin", (event) => {
    if (focused) delete focused.dataset.focused;
    focused = event.target.closest(".fe-emoji");
    if (focused) focused.dataset.focused = "true";
    schedule();
  });
  on(content, "focusout", () => {
    if (focused) delete focused.dataset.focused;
    focused = null;
    schedule();
  });
  on(content, "pointerover", (event) => {
    const node = event.target.closest(".fe-emoji");
    if (node !== hovered) {
      hovered = node;
      schedule();
    }
  });
  on(content, "pointerout", (event) => {
    if (event.target.closest(".fe-emoji") === hovered) {
      hovered = null;
      schedule();
    }
  });
  const media = scope.matchMedia("(prefers-reduced-motion: reduce)");
  on(media, "change", render);
  const resize = new scope.ResizeObserver(() => {
    fit();
    if (!entries.length || w !== scroll.clientWidth || h !== scroll.clientHeight || ratio !== Math.min(2, scope.window.devicePixelRatio || 1)) capture();
  });
  resize.observe(scroll);
  resize.observe(scene);
  scope.addCleanup(() => resize.disconnect());
  const themeObserver = new MutationObserver(() => capture());
  themeObserver.observe(owner.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  scope.addCleanup(() => themeObserver.disconnect());
  on(owner.fonts, "loadingdone", capture);
  scene.dataset.value = value;
  search.value = initial?.query ?? "";
  rebuild(search.value);
  fit();
  scope.ready();
  owner.fonts.ready.then(() => {
    if (dead) return;
    fontsReady = true;
    capture();
  });
  scope.addCleanup(() => {
    dead = true;
    if (frame) scope.cancelAnimationFrame(frame);
    worker?.terminate();
    renderer.destroy();
    source.onpaint = null;
    source.width = source.height = output.width = output.height = viewport.width = viewport.height = 0;
    nativeContent.replaceChildren();
    for (const row of rows) {
      if (row.canvas) row.canvas.width = row.canvas.height = 0;
      row.bitmap?.close();
    }
    rows = [];
    entries = [];
    boxes = [];
  });
  return { ...scope.controller, update(next) {
    if (dead) return;
    scope.controller.update(next);
    options = { ...options, ...next };
    if (next.query !== void 0) {
      search.value = next.query;
      rebuild(search.value);
    }
    if (next.value !== void 0) {
      value = next.value;
      nodes.forEach((node) => node.setAttribute("aria-pressed", String(node.dataset.emoji === value)));
      scene.dataset.value = value;
    }
    fit();
    schedule();
  } };
}

// src/lib/motion-core/folded-emoji-scroll-entry.js
/*!
 Embedded Inter subset for a self-contained copyable component.
Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.


*/
var CSS = `
.fe-scene{position:relative;width:100%;height:var(--motion-height,792px);background:transparent;overflow:hidden;color:var(--ink-1);font-family:var(--font-sans)}
.fe-stage{position:absolute;left:0;top:0;width:592px;height:792px;transform-origin:top left}
.fe-panel{position:relative;width:592px;height:792px;border:1px solid var(--neutral-3);border-radius:16px;background:var(--surface);overflow:hidden}
.fe-header{position:absolute;inset:0 0 auto;height:84px;padding:0 22px;border-bottom:1px solid var(--neutral-3);background:var(--surface);z-index:3}
.fe-search{display:block;width:100%;height:100%;padding:0;border:0;outline:none;background:transparent;color:var(--ink-1);font:400 26px/34px var(--font-sans)}.fe-search::placeholder{color:var(--ink-3);opacity:1}.fe-search:focus-visible{outline:2px solid var(--accent);outline-offset:-6px;border-radius:10px}.fe-search::-webkit-search-cancel-button{display:none}
.fe-surface{position:absolute;left:0;right:0;top:84px;bottom:0;overflow:hidden;color:var(--ink-1)}
.fe-output{position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none}
.fe-scroll{position:absolute;inset:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:none;touch-action:pan-y;outline:none}.fe-scroll::-webkit-scrollbar{display:none}
.fe-content{position:relative;padding:24px;opacity:0}.fe-section{position:relative;margin:0 0 36px}.fe-heading{position:relative;margin:0 0 16px;font:600 22px/30px var(--font-sans);color:var(--ink-2)}.fe-grid{position:relative;display:grid;grid-template-columns:repeat(9,minmax(0,1fr))}
.fe-emoji{position:relative;display:block;width:100%;height:62px;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:var(--ink-1);cursor:pointer;outline:none;font:400 40px/62px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif;text-align:center;-webkit-tap-highlight-color:transparent;touch-action:pan-y}.fe-emoji:hover,.fe-emoji[aria-pressed=true]{background:var(--neutral-2)}.fe-emoji:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.fe-emoji[data-hover=true]{background:var(--neutral-2)}.fe-emoji[data-focused=true]{outline:2px solid var(--accent);outline-offset:-2px}
.fe-empty{margin:0;padding:32px 0;font:400 22px/32px var(--font-sans);color:var(--ink-3);text-align:center}.fe-capture{position:absolute;left:-10000px;top:0;pointer-events:none}.fe-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fe-swatch-hover{background:var(--neutral-2)}.fe-swatch-focus{color:var(--accent)}
`;
var MARKUP = '<main class="fe-scene notranslate" translate="no" aria-label="折边滚动表情选择器"><div class="fe-stage"><section class="fe-panel" aria-label="表情选择器"><span class="fe-swatch-hover" hidden></span><span class="fe-swatch-focus" hidden></span><header class="fe-header"><input class="fe-search" type="search" aria-label="搜索表情" placeholder="搜索表情..." autocomplete="off" spellcheck="false"></header><div class="fe-surface"><canvas class="fe-output" aria-hidden="true"></canvas><div class="fe-scroll" tabindex="0" aria-label="表情列表"><div class="fe-content"></div></div></div></section></div><canvas class="fe-capture" aria-hidden="true" inert></canvas><span class="fe-status fe-sr" aria-live="polite"></span></main>';
var GROUPS = [{ "title": "常用表情", "tags": "recent frequent 常用 点赞 火 剑 盾 马 牌", "emoji": "\u{1F44D} \u{1F525} \u{1F44F} \u{1F602} \u{1F914} \u2764\uFE0F \u2694\uFE0F \u{1F6E1}\uFE0F \u{1F40E} \u{1F3B4} \u{1F389} \u{1F64F} \u{1F44C} \u{1F440} \u2705 \u{1F605} \u26A0\uFE0F \u{1F64C}" }, { "title": "表情与人物", "tags": "face smile happy people hand", "emoji": "\u{1F600} \u{1F601} \u{1F602} \u{1F603} \u{1F604} \u{1F605} \u{1F606} \u{1F607} \u{1F608} \u{1F609} \u{1F60A} \u{1F60B} \u{1F60C} \u{1F60D} \u{1F60E} \u{1F60F} \u{1F610} \u{1F611} \u{1F612} \u{1F613} \u{1F614} \u{1F615} \u{1F616} \u{1F617} \u{1F618} \u{1F619} \u{1F61A} \u{1F61B} \u{1F61C} \u{1F61D} \u{1F61E} \u{1F61F} \u{1F620} \u{1F621} \u{1F622} \u{1F623} \u{1F624} \u{1F625} \u{1F626} \u{1F627} \u{1F628} \u{1F629} \u{1F62A} \u{1F62B} \u{1F62C} \u{1F62D} \u{1F62E} \u{1F62F} \u{1F630} \u{1F631} \u{1F632} \u{1F633} \u{1F634} \u{1F635} \u{1F636} \u{1F637} \u{1F638} \u{1F639} \u{1F63A} \u{1F63B} \u{1F63C} \u{1F63D} \u{1F63E} \u{1F63F} \u{1F640} \u{1F641} \u{1F642} \u{1F643} \u{1F644} \u{1F645} \u{1F646} \u{1F647} \u{1F648} \u{1F649} \u{1F64A} \u{1F64B} \u{1F64C} \u{1F64D} \u{1F64E} \u{1F64F} \u{1F910} \u{1F911} \u{1F912} \u{1F913} \u{1F914} \u{1F915} \u{1F916} \u{1F917} \u{1F918} \u{1F919} \u{1F590} \u{1F448} \u{1F449} \u{1F91D} \u{1F91E} \u{1F91F} \u{1F920} \u{1F921} \u{1F922} \u{1F923} \u{1F924} \u{1F925} \u{1F926} \u{1F927} \u{1F928} \u{1F929} \u{1F92A} \u{1F92B} \u{1F92C} \u{1F92D} \u{1F92E} \u{1F92F} \u{1F930} \u{1F931} \u{1F932} \u{1F933} \u{1F451} \u{1F476} \u{1F467} \u{1F466} \u{1F469} \u{1F468} \u{1F475} \u{1F474} \u{1F46E} \u{1F477} \u{1F482} \u{1F478} \u{1F473} \u{1F472} \u{1F9D5} \u{1F470} \u{1F935} \u{1F9D9} \u{1F9DA} \u{1F9DB} \u{1F9DC} \u{1F9DD} \u{1F9DE} \u{1F9DF} \u{1F483} \u{1F57A} \u{1F46F} \u{1F9D6} \u{1F9D7} \u{1F3C3} \u{1F6B6} \u{1F9D8} \u{1F6C0} \u{1F6CC} \u{1F4AA} \u{1F44A} \u270A \u270C\uFE0F \u{1F91B} \u{1F91C} \u{1F44F} \u{1F450} \u{1F596} \u270B \u{1F44B} \u270D\uFE0F \u{1F485} \u{1F442} \u{1F443} \u{1F441}\uFE0F \u{1F445} \u{1F444} \u{1F48B} \u{1F48D} \u{1F48E}" }, { "title": "动物与自然", "tags": "animal nature pet flower", "emoji": "\u{1F436} \u{1F431} \u{1F42D} \u{1F439} \u{1F430} \u{1F98A} \u{1F43B} \u{1F43C} \u{1F428} \u{1F42F} \u{1F981} \u{1F42E} \u{1F437} \u{1F43D} \u{1F438} \u{1F435} \u{1F648} \u{1F649} \u{1F64A} \u{1F412} \u{1F414} \u{1F427} \u{1F426} \u{1F424} \u{1F423} \u{1F425} \u{1F986} \u{1F985} \u{1F989} \u{1F987} \u{1F43A} \u{1F417} \u{1F434} \u{1F984} \u{1F41D} \u{1F41B} \u{1F98B} \u{1F40C} \u{1F41E} \u{1F41C} \u{1F577}\uFE0F \u{1F578}\uFE0F \u{1F982} \u{1F422} \u{1F40D} \u{1F98E} \u{1F419} \u{1F991} \u{1F990} \u{1F980} \u{1F421} \u{1F420} \u{1F41F} \u{1F42C} \u{1F433} \u{1F40B} \u{1F988} \u{1F40A} \u{1F405} \u{1F406} \u{1F993} \u{1F98D} \u{1F418} \u{1F98F} \u{1F42A} \u{1F42B} \u{1F992} \u{1F998} \u{1F403} \u{1F402} \u{1F404} \u{1F40E} \u{1F416} \u{1F40F} \u{1F411} \u{1F999} \u{1F410} \u{1F98C} \u{1F415} \u{1F429} \u{1F408} \u{1F413} \u{1F983} \u{1F54A}\uFE0F \u{1F407} \u{1F401} \u{1F400} \u{1F43F}\uFE0F \u{1F335} \u{1F384} \u{1F332} \u{1F333} \u{1F334} \u{1F331} \u{1F33F} \u2618\uFE0F \u{1F340} \u{1F38D} \u{1F38B} \u{1F343} \u{1F342} \u{1F341} \u{1F344} \u{1F33E} \u{1F490} \u{1F337} \u{1F339} \u{1F940} \u{1F33A} \u{1F338} \u{1F33C} \u{1F33B} \u{1F31E} \u{1F31D} \u{1F31B} \u{1F31C} \u{1F31A} \u{1F315} \u{1F316} \u{1F317} \u{1F318} \u{1F311} \u{1F312} \u{1F313} \u{1F314}" }, { "title": "美食与饮品", "tags": "food fruit drink", "emoji": "\u{1F34F} \u{1F34E} \u{1F350} \u{1F34A} \u{1F34B} \u{1F34C} \u{1F349} \u{1F347} \u{1F353} \u{1F348} \u{1F352} \u{1F351} \u{1F34D} \u{1F965} \u{1F95D} \u{1F345} \u{1F346} \u{1F951} \u{1F966} \u{1F952} \u{1F336}\uFE0F \u{1F33D} \u{1F955} \u{1F954} \u{1F360} \u{1F950} \u{1F35E} \u{1F956} \u{1F968} \u{1F9C0} \u{1F95A} \u{1F373} \u{1F95E} \u{1F953} \u{1F969} \u{1F357} \u{1F356} \u{1F32D} \u{1F354} \u{1F35F} \u{1F355} \u{1F96A} \u{1F959} \u{1F32E} \u{1F32F} \u{1F957} \u{1F958} \u{1F35D} \u{1F35C} \u{1F372} \u{1F35B} \u{1F363} \u{1F371} \u{1F95F} \u{1F364} \u{1F359} \u{1F35A} \u{1F358} \u{1F365} \u{1F960} \u{1F366} \u{1F367} \u{1F368} \u{1F369} \u{1F36A} \u{1F382} \u{1F370} \u{1F9C1} \u{1F36B} \u{1F36C} \u{1F36D} \u{1F36E} \u{1F36F} \u{1F37C} \u{1F95B} \u2615 \u{1F375} \u{1F964} \u{1F37A} \u{1F37B} \u{1F942} \u{1F377} \u{1F943} \u{1F378} \u{1F379} \u{1F37E}" }, { "title": "活动与旅行", "tags": "sport activity travel vehicle", "emoji": "\u26BD \u{1F3C0} \u{1F3C8} \u26BE \u{1F3BE} \u{1F3D0} \u{1F3C9} \u{1F3B1} \u{1F3D3} \u{1F3F8} \u{1F3D2} \u{1F3D1} \u{1F3CF} \u26F3 \u{1F3F9} \u{1F3A3} \u{1F94A} \u{1F94B} \u26F8\uFE0F \u{1F3BF} \u{1F6F7} \u{1F3C2} \u{1F3CB}\uFE0F \u{1F93A} \u{1F938} \u{1F3C7} \u{1F3C4} \u{1F3CA} \u{1F93D} \u{1F6A3} \u{1F9D7} \u{1F6B5} \u{1F6B4} \u{1F3C6} \u{1F947} \u{1F948} \u{1F949} \u{1F396}\uFE0F \u{1F397}\uFE0F \u{1F3AB} \u{1F39F}\uFE0F \u{1F3AD} \u{1F3A8} \u{1F3AC} \u{1F3A4} \u{1F3A7} \u{1F3BC} \u{1F3B9} \u{1F941} \u{1F3B7} \u{1F3BA} \u{1F3B8} \u{1F3BB} \u{1F3B2} \u{1F3AF} \u{1F3B3} \u{1F3AE} \u{1F3B0} \u{1F697} \u{1F695} \u{1F699} \u{1F68C} \u{1F68E} \u{1F3CE}\uFE0F \u{1F693} \u{1F691} \u{1F692} \u{1F690} \u{1F69A} \u{1F69B} \u{1F69C} \u{1F6F5} \u{1F3CD}\uFE0F \u{1F6B2} \u{1F6F4} \u{1F682} \u{1F681} \u2708\uFE0F \u{1F680} \u{1F6F8} \u26F5 \u{1F6A2} \u{1F3E0} \u{1F3E1} \u{1F3E2} \u{1F3DB}\uFE0F \u26E9\uFE0F \u{1F5FC} \u{1F5FD} \u{1F3F0} \u{1F3A1} \u{1F3A2} \u26F2 \u{1F301} \u{1F307} \u{1F303}" }, { "title": "物品与符号", "tags": "object symbol heart check", "emoji": "\u231A \u{1F4F1} \u{1F4BB} \u2328\uFE0F \u{1F5A5}\uFE0F \u{1F5A8}\uFE0F \u{1F5B1}\uFE0F \u{1F4BD} \u{1F4BE} \u{1F4BF} \u{1F4F7} \u{1F4F9} \u{1F3A5} \u{1F4FD}\uFE0F \u{1F4DE} \u260E\uFE0F \u{1F4FA} \u{1F4FB} \u{1F399}\uFE0F \u23F1\uFE0F \u23F0 \u231B \u{1F50B} \u{1F50C} \u{1F4A1} \u{1F526} \u{1F56F}\uFE0F \u{1F5D1}\uFE0F \u{1F6E2}\uFE0F \u{1F4B8} \u{1F4B5} \u{1F4B4} \u{1F4B6} \u{1F4B7} \u{1F4B0} \u{1F4B3} \u{1F48E} \u2696\uFE0F \u{1F527} \u{1F528} \u2692\uFE0F \u{1F6E0}\uFE0F \u26CF\uFE0F \u{1F529} \u2699\uFE0F \u26D3\uFE0F \u{1F52B} \u{1F4A3} \u{1F52A} \u{1F5E1}\uFE0F \u{1F6E1}\uFE0F \u{1F6AC} \u26B0\uFE0F \u{1F3FA} \u{1F52E} \u{1F4FF} \u{1F488} \u2697\uFE0F \u{1F52D} \u{1F52C} \u{1F48A} \u{1F489} \u{1F321}\uFE0F \u{1F6BD} \u{1F6B0} \u{1F6BF} \u{1F6C1} \u{1F6CE}\uFE0F \u{1F511} \u{1F5DD}\uFE0F \u{1F6AA} \u{1F6CB}\uFE0F \u{1F6CF}\uFE0F \u{1F5BC}\uFE0F \u{1F6CD}\uFE0F \u{1F381} \u{1F388} \u{1F38F} \u{1F380} \u{1F38A} \u{1F389} \u2709\uFE0F \u{1F4E9} \u{1F4E6} \u{1F4EB} \u{1F4EE} \u{1F4DC} \u{1F4C4} \u{1F4D1} \u{1F4CA} \u{1F4C8} \u{1F4C9} \u{1F4C5} \u{1F4C6} \u{1F5D3}\uFE0F \u{1F4C7} \u{1F5C3}\uFE0F \u{1F5F3}\uFE0F \u{1F5C4}\uFE0F \u{1F4CB} \u{1F4C1} \u{1F4C2} \u{1F4F0} \u{1F4D3} \u{1F4D4} \u{1F4D2} \u{1F4D5} \u{1F4D7} \u{1F4D8} \u{1F4D9} \u{1F4DA} \u{1F4D6} \u{1F516} \u{1F517} \u{1F4CE} \u{1F587}\uFE0F \u{1F4D0} \u{1F4CF} \u{1F4CC} \u{1F4CD} \u2702\uFE0F \u{1F58A}\uFE0F \u{1F58B}\uFE0F \u2712\uFE0F \u{1F58C}\uFE0F \u{1F58D}\uFE0F \u{1F4DD} \u270F\uFE0F \u{1F50D} \u{1F50E} \u{1F50F} \u{1F510} \u{1F512} \u{1F513} \u2764\uFE0F \u{1F49B} \u{1F49A} \u{1F499} \u{1F49C} \u{1F5A4} \u{1F494} \u{1F495} \u{1F49E} \u{1F493} \u{1F497} \u{1F496} \u{1F498} \u{1F49D} \u{1F49F} \u262E\uFE0F \u271D\uFE0F \u262A\uFE0F \u{1F549}\uFE0F \u2638\uFE0F \u2721\uFE0F \u{1F52F} \u{1F54E} \u262F\uFE0F \u2626\uFE0F \u{1F6D0} \u2648 \u2649 \u264A \u264B \u264C \u264D \u264E \u264F \u2650 \u2651 \u2652 \u2653 \u2705 \u274C \u274E \u26A0\uFE0F \u26D4 \u{1F6AB} \u{1F534} \u{1F7E0} \u{1F7E1} \u{1F7E2} \u{1F535} \u{1F7E3} \u26AB \u26AA \u{1F7E4} \u{1F7E5} \u{1F7E7} \u{1F7E8} \u{1F7E9} \u{1F7E6} \u{1F7EA} \u2B1B \u2B1C \u{1F7EB}" }];
var ALIASES = { "\u{1F600}": "grinning smile happy", "\u{1F601}": "grin smile happy", "\u{1F602}": "laugh tears joy", "\u{1F603}": "smile happy", "\u{1F60A}": "smile blush", "\u{1F60D}": "heart love", "\u{1F60E}": "cool sunglasses", "\u{1F914}": "thinking think", "\u{1F622}": "sad cry", "\u{1F62D}": "cry sob sad", "\u{1F621}": "angry", "\u2764\uFE0F": "heart love red", "\u{1F44D}": "thumbs up like", "\u{1F44C}": "ok okay", "\u{1F64F}": "pray thanks", "\u2705": "check yes done", "\u274C": "cross no cancel", "\u{1F440}": "eyes look", "\u{1F389}": "party celebration", "\u{1F436}": "dog pet", "\u{1F431}": "cat pet", "\u{1F408}": "cat pet", "\u{1F638}": "cat smile", "\u{1F639}": "cat laugh", "\u{1F63A}": "cat happy", "\u{1F63B}": "cat love", "\u{1F63C}": "cat", "\u{1F63D}": "cat kiss", "\u{1F63E}": "cat angry", "\u{1F63F}": "cat cry", "\u{1F640}": "cat scared", "\u{1F34E}": "apple fruit", "\u2615": "coffee drink", "\u{1F680}": "rocket space" };
function mountFoldedEmojiScroll(target, options = {}) {
  return createFoldedEmojiScroll(target, options, CSS, MARKUP, GROUPS, ALIASES);
}
export {
  mountFoldedEmojiScroll
};
