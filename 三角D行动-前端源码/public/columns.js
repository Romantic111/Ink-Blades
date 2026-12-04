'use strict';

const pageEl = document.querySelector('[data-columns-page]');
const mode = pageEl?.dataset.columnsPage || 'list';
const byId = id => document.getElementById(id);
const statusEl = byId('columns-status');

let user = null;
let filterMode = 'all';
let searchQuery = '';
let currentColumn = null;
let currentArticles = [];

const add = (parent, tag, value) => {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = value;
  parent.append(el);
  return el;
};

function setStatus(text, tone = 'info') {
  if (!statusEl) return;
  statusEl.textContent = text || '';
  if (text) statusEl.dataset.tone = tone;
  else delete statusEl.dataset.tone;
}

async function request(route = '', data) {
  const res = await fetch('/api/columns' + route, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const json = await res.json();
  if (!res.ok) throw Error(json.error || '请求失败，请稍后重试。');
  return json;
}

async function attempt(control, task, okMessage) {
  if (control) { control.disabled = true; control.setAttribute('aria-busy', 'true'); }
  setStatus('');
  try {
    await task();
    if (okMessage) window.SJD?.notify(okMessage, 'success');
  } catch (error) {
    setStatus(error.message, 'error');
    window.SJD?.notify(error.message, 'error');
  } finally {
    if (control) { control.disabled = false; control.removeAttribute('aria-busy'); }
  }
}

async function compressCover(file) {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。');
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const ratio = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#091728';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
      if (encoded.length <= 180000) return encoded;
      canvas.width = Math.max(1, Math.round(canvas.width * 0.78));
      canvas.height = Math.max(1, Math.round(canvas.height * 0.78));
    }
  } finally {
    bitmap.close();
  }
  throw Error('封面压缩后仍过大，请换一张图片。');
}

function avatarEl(entry) {
  if (entry.hasAvatar && entry.uid) {
    const img = document.createElement('img');
    img.className = 'account-avatar';
    img.src = window.SJD?.avatarUrl ? window.SJD.avatarUrl(entry.uid) : '/api/platform/avatar/' + entry.uid;
    img.alt = '';
    return img;
  }
  const span = document.createElement('span');
  span.className = 'account-avatar';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = Array.from(entry.nickname || 'D')[0];
  return span;
}

function coverNode(col, bust = '') {
  const wrap = document.createElement('div');
  wrap.className = 'column-cover';
  if (col.hasCover) {
    const img = add(wrap, 'img');
    img.src = '/api/columns/cover?id=' + col.id + (bust ? '&v=' + bust : '');
    img.alt = col.title + ' 封面';
    img.loading = 'lazy';
  } else {
    add(wrap, 'span', col.title).className = 'cover-fallback';
  }
  add(wrap, 'span', col.articleCount + ' 篇').className = 'cover-count';
  return wrap;
}

function splitHeadline(body) {
  const text = String(body || '').trim();
  if (!text) return ['（图片动态）', ''];
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const first = lines[0] || text;
  const title = first.length > 48 ? first.slice(0, 48) + '…' : first;
  const rest = lines.length > 1 ? lines.slice(1).join(' ') : (first.length > 48 ? first.slice(48) : '');
  return [title, rest];
}

function wireDialogFallback(dialog) {
  if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (!(r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right)) dialog.close();
  });
}

// 共享的创建/编辑专栏表单逻辑
function wireColumnEditor(onSaved) {
  const dialog = byId('column-editor-dialog');
  const form = byId('column-editor-form');
  const fileInput = byId('col-cover-file');
  const previewWrap = byId('col-cover-preview');
  const previewImg = byId('col-cover-img');
  const clearBtn = byId('col-cover-clear');
  if (!dialog || !form) return null;
  wireDialogFallback(dialog);

  let editId = null;
  let coverAction = 'keep'; // 'keep' | 'new' | 'clear'
  let previewUrl = '';

  const resetCover = () => {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
    fileInput.value = '';
  };

  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    previewImg.src = previewUrl;
    previewWrap.hidden = false;
    coverAction = 'new';
  });

  clearBtn.addEventListener('click', () => {
    resetCover();
    previewWrap.hidden = true;
    previewImg.src = '';
    coverAction = 'clear';
  });

  byId('column-editor-cancel')?.addEventListener('click', () => dialog.close());

  form.onsubmit = e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    attempt(byId('column-editor-submit'), async () => {
      const payload = {
        title: form.elements.title.value,
        description: form.elements.description.value,
      };
      if (coverAction === 'new' && fileInput.files[0]) payload.cover = await compressCover(fileInput.files[0]);
      else if (coverAction === 'clear') payload.cover = null;

      if (editId) {
        await request('/update', { id: editId, ...payload });
        dialog.close();
        await onSaved(editId);
      } else {
        const { id } = await request('', payload);
        dialog.close();
        await onSaved(id);
      }
    }, editId ? '专栏信息已更新。' : '专栏已创建！');
  };

  return {
    openCreate() {
      editId = null;
      coverAction = 'keep';
      resetCover();
      form.reset();
      previewWrap.hidden = true;
      byId('column-editor-title').textContent = '创建专栏';
      byId('column-editor-submit').textContent = '创建专栏';
      dialog.showModal();
    },
    openEdit(col) {
      editId = col.id;
      coverAction = 'keep';
      resetCover();
      form.elements.title.value = col.title;
      form.elements.description.value = col.description || '';
      if (col.hasCover) {
        previewImg.src = '/api/columns/cover?id=' + col.id + '&v=' + Date.now();
        previewWrap.hidden = false;
      } else {
        previewWrap.hidden = true;
      }
      byId('column-editor-title').textContent = '编辑专栏';
      byId('column-editor-submit').textContent = '保存修改';
      dialog.showModal();
    },
  };
}

// ---------- 专栏广场（/columns.html） ----------
async function loadColumnsList() {
  const grid = byId('columns-grid');
  grid.replaceChildren();
  const params = new URLSearchParams();
  if (filterMode === 'mine') params.set('mine', '1');
  if (searchQuery) params.set('q', searchQuery);
  const { columns } = await request(params.toString() ? '?' + params.toString() : '');
  if (!columns.length) {
    const empty = add(grid, 'div');
    empty.className = 'panel feed-empty';
    empty.style.gridColumn = '1 / -1';
    add(empty, 'strong', filterMode === 'mine' ? '你还没有创建专栏' : '暂无匹配的专栏');
    add(empty, 'span', user ? '点击右上角「+ 创建专栏」，开始整理你的三国杀 DIY 系列吧！' : '登录后即可创建属于自己的专栏。');
    return;
  }
  for (const col of columns) {
    const card = add(grid, 'article');
    card.className = 'panel column-card';
    const coverLink = add(card, 'a');
    coverLink.href = '/column.html?id=' + col.id;
    coverLink.append(coverNode(col));

    const body = add(card, 'div');
    body.className = 'column-card-body';
    const h3 = add(body, 'h3');
    const titleLink = add(h3, 'a', col.title);
    titleLink.href = '/column.html?id=' + col.id;
    if (col.description) add(body, 'p', col.description).className = 'column-desc';

    const foot = add(card, 'div');
    foot.className = 'column-card-foot';
    const authorWrap = add(foot, 'div');
    authorWrap.className = 'member-who';
    authorWrap.append(avatarEl(col));
    const a = add(authorWrap, 'a', col.nickname);
    a.href = '/member.html?uid=' + encodeURIComponent(col.uid);
    add(foot, 'span', '赞 ' + col.totalLikes).className = 'mono';
  }
}

// ---------- 专栏详情页（/column.html?id=...） ----------
async function loadColumnDetail(editor) {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) { setStatus('缺少专栏编号。', 'error'); return; }
  const { column, articles } = await request('/detail?id=' + encodeURIComponent(id));
  currentColumn = column;
  currentArticles = articles || [];

  document.title = column.title + ' · 专栏 · 三角D行动';
  const shareBtn = byId('column-share-btn');
  if (shareBtn) {
    shareBtn.dataset.copy = location.origin + '/column.html?id=' + column.id;
    shareBtn.hidden = false;
  }

  const hero = byId('column-hero');
  hero.hidden = false;
  hero.replaceChildren(coverNode(column, String(Date.now())));

  const info = add(hero, 'div');
  info.className = 'column-hero-info';
  add(info, 'h1', column.title);
  if (column.description) add(info, 'p', column.description).className = 'column-hero-desc';

  const authorRow = add(info, 'div');
  authorRow.className = 'btn-row';
  const who = add(authorRow, 'div');
  who.className = 'member-who';
  who.style.flex = '0 1 auto';
  who.append(avatarEl(column));
  const aWrap = add(who, 'div');
  aWrap.className = 'info';
  const aLink = add(aWrap, 'a', column.nickname);
  aLink.href = '/member.html?uid=' + encodeURIComponent(column.uid);
  add(aWrap, 'span', 'Lv' + column.level + ' · #' + column.uid).className = 'sub mono';

  add(authorRow, 'span', '共 ' + column.articleCount + ' 篇 · 获赞 ' + column.totalLikes).className = 'badge';

  const ops = add(info, 'div');
  ops.className = 'btn-row';
  if (column.mine) {
    const editBtn = add(ops, 'button', '编辑专栏');
    editBtn.type = 'button'; editBtn.className = 'btn-sm';
    editBtn.onclick = () => editor?.openEdit(column);

    const delBtn = add(ops, 'button', '删除专栏');
    delBtn.type = 'button'; delBtn.className = 'btn-sm btn-danger';
    delBtn.onclick = () => attempt(delBtn, async () => {
      const ok = await window.SJD.confirmAction({
        title: '删除专栏',
        message: '确认删除专栏「' + column.title + '」？已发布的原文章不会被删除，仍保留在社区博客中。',
        okText: '确认删除',
        danger: true,
      });
      if (!ok) return;
      await request('/remove', { id: column.id });
      window.SJD?.notify('专栏已删除。', 'success');
      location.assign('/columns.html');
    });
  } else if (user) {
    let following = Boolean(column.following);
    const flw = add(ops, 'button', following ? '已关注作者' : '+ 关注作者');
    flw.type = 'button';
    flw.className = following ? 'btn-sm' : 'btn-sm btn-primary';
    flw.onclick = () => attempt(flw, async () => {
      const res = await fetch('/api/feed/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
        body: JSON.stringify({ uid: column.uid, following: !following }),
      });
      const json = await res.json();
      if (!res.ok) throw Error(json.error || '操作失败');
      following = json.following;
      flw.textContent = following ? '已关注作者' : '+ 关注作者';
      flw.className = following ? 'btn-sm' : 'btn-sm btn-primary';
    }, '关注状态已更新。');
  }

  byId('column-articles-section').hidden = false;
  byId('column-owner-actions').hidden = !column.mine;
  if (column.mine) {
    byId('column-write-new').href = '/compose.html?scope=blog&column=' + column.id;
  }

  const toc = byId('column-toc');
  toc.replaceChildren();
  if (!currentArticles.length) {
    const empty = add(toc, 'div');
    empty.className = 'panel feed-empty';
    add(empty, 'strong', '专栏内还没有文章');
    add(empty, 'span', column.mine ? '点击上方「+ 收录已有文章」或「写新文章加入」充实你的专栏吧！' : '作者尚未向本专栏收录文章。');
    return;
  }

  currentArticles.forEach((art, idx) => {
    const row = add(toc, 'article');
    row.className = 'column-article';
    add(row, 'span', String(idx + 1).padStart(2, '0')).className = 'column-article-no';

    const main = add(row, 'div');
    main.className = 'column-article-main';
    const [headline, excerpt] = splitHeadline(art.body);
    const titleLink = add(main, 'a', headline);
    titleLink.href = '/post.html?id=' + art.id;
    titleLink.className = 'column-article-title';
    if (excerpt) add(main, 'p', excerpt).className = 'column-article-excerpt';
    const meta = add(main, 'div');
    meta.className = 'column-article-meta';
    add(meta, 'span', new Date(art.posted).toLocaleDateString('zh-CN'));
    add(meta, 'span', '赞 ' + art.likes);
    add(meta, 'span', '评论 ' + art.comments);

    const right = add(row, 'div');
    right.className = 'column-article-right btn-row';
    if (art.thumb) {
      const thumbLink = add(right, 'a');
      thumbLink.href = '/post.html?id=' + art.id;
      const img = add(thumbLink, 'img');
      img.src = art.thumb;
      img.alt = '';
      img.loading = 'lazy';
      img.className = 'column-article-thumb';
    }
    if (column.mine) {
      const rm = add(right, 'button', '移出');
      rm.type = 'button';
      rm.className = 'btn-sm btn-ghost';
      rm.onclick = () => attempt(rm, async () => {
        await request('/items', { action: 'remove', columnId: column.id, postId: art.id });
        await loadColumnDetail(editor);
      }, '已从专栏移出。');
    }
  });
}

async function openPickArticlesDialog(editor) {
  const dialog = byId('pick-articles-dialog');
  const listEl = byId('pick-articles-list');
  listEl.replaceChildren(add(document.createElement('p'), 'span', '加载中…'));
  if (!dialog.open) dialog.showModal();

  const res = await fetch('/api/feed?author=' + encodeURIComponent(user.uid), { cache: 'no-store' });
  const data = await res.json();
  const mineBlogs = (data.posts || []).filter(p => p.scope === 'blog');
  const existingIds = new Set(currentArticles.map(a => a.id));

  listEl.replaceChildren();
  if (!mineBlogs.length) {
    add(listEl, 'p', '你还没有发布过公开博客文章，请先前往发布动态。').className = 'muted';
    return;
  }
  for (const p of mineBlogs) {
    const row = add(listEl, 'div');
    row.className = 'pick-article-row';
    const text = add(row, 'div');
    text.className = 'text';
    const [headline] = splitHeadline(p.body);
    add(text, 'strong', headline);
    add(text, 'small', new Date(p.posted).toLocaleString('zh-CN') + ' · 赞 ' + p.likes);

    const inCol = existingIds.has(p.id);
    const btn = add(row, 'button', inCol ? '已收录' : '+ 收录');
    btn.type = 'button';
    btn.className = inCol ? 'btn-sm btn-ghost' : 'btn-sm btn-primary';
    btn.disabled = inCol;
    if (!inCol) {
      btn.onclick = () => attempt(btn, async () => {
        await request('/items', { action: 'add', columnId: currentColumn.id, postId: p.id });
        btn.textContent = '已收录';
        btn.className = 'btn-sm btn-ghost';
        btn.disabled = true;
        await loadColumnDetail(editor);
      }, '已收录到专栏！');
    }
  }
}

async function init() {
  const res = await fetch('/api/platform/session', { cache: 'no-store' });
  ({ user } = await res.json());
  window.SJD?.renderUserChip?.(user);

  if (mode === 'detail') {
    const editor = wireColumnEditor(() => loadColumnDetail(editor));
    wireDialogFallback(byId('pick-articles-dialog'));
    byId('pick-articles-close')?.addEventListener('click', () => byId('pick-articles-dialog').close());
    byId('open-pick-articles')?.addEventListener('click', () => attempt(null, () => openPickArticlesDialog(editor)));
    await loadColumnDetail(editor);
    return;
  }

  const editor = wireColumnEditor(id => location.assign('/column.html?id=' + id));
  if (user) {
    byId('open-create-column').hidden = false;
    byId('col-filter-mine').hidden = false;
  }
  byId('open-create-column')?.addEventListener('click', () => editor?.openCreate());

  for (const b of document.querySelectorAll('[data-col-filter]')) {
    b.onclick = () => {
      filterMode = b.dataset.colFilter;
      document.querySelectorAll('[data-col-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      loadColumnsList().catch(e => setStatus(e.message, 'error'));
    };
  }
  const searchInput = byId('columns-search');
  let timer;
  searchInput?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput.value.trim();
      loadColumnsList().catch(e => setStatus(e.message, 'error'));
    }, 300);
  });
  byId('columns-search-form')?.addEventListener('submit', e => {
    e.preventDefault();
    searchQuery = (searchInput?.value || '').trim();
    loadColumnsList().catch(err => setStatus(err.message, 'error'));
  });

  await loadColumnsList();
}

init().catch(error => setStatus(error.message, 'error'));
