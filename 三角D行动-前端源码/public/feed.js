'use strict';

const pageEl = document.querySelector('[data-feed-page]');
const pageMode = pageEl?.dataset.feedPage || 'timeline';
const byId = id => document.getElementById(id);
const statusEl = byId('feed-status');
const list = byId('feed-list');
const composer = byId('feed-composer');
const fab = byId('feed-compose-fab');

const urlParams = new URLSearchParams(location.search);
const urlScope = urlParams.get('scope');
let user = null;
let myFriends = [];
let myColumns = [];
let scope = ['blog', 'following', 'friends', 'bookmarks'].includes(urlScope) ? urlScope : 'blog';
let sortMode = 'latest';
let searchQuery = (urlParams.get('q') || '').trim();
let cursor = null;
let offset = 0;
let version = 0;

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgIcon(paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

const ICONS = {
  heart: ['M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z'],
  comment: ['M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z'],
  bookmark: ['M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
  share: ['M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7', 'M16 6l-4-4-4 4', 'M12 2v13'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
  photo: ['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M21 15l-5-5L5 21'],
};

const add = (parent, tag, label) => {
  const node = document.createElement(tag);
  if (label !== undefined) node.textContent = label;
  parent.append(node);
  return node;
};

function setStatus(text, tone = 'info') {
  if (!statusEl) return;
  statusEl.textContent = text || '';
  if (text) statusEl.dataset.tone = tone;
  else delete statusEl.dataset.tone;
}

function relativeTime(ts) {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  const d = new Date(ts);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleString('zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

async function request(path = '', data) {
  const response = await fetch('/api/feed' + path, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const json = await response.json();
  if (!response.ok) throw Error(json.error || '请求失败，请稍后重试。');
  return json;
}

async function attempt(button, task) {
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  }
  setStatus('');
  try {
    await task();
  } catch (error) {
    setStatus(error.message, 'error');
    window.SJD?.notify(error.message, 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }
}

async function compressPhoto(file) {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw Error('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。');
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
      if (encoded.length <= 180000) return encoded;
      canvas.width = Math.max(1, Math.round(canvas.width * 0.75));
      canvas.height = Math.max(1, Math.round(canvas.height * 0.75));
    }
  } finally {
    bitmap.close();
  }
  throw Error('图片压缩后仍过大，请换一张图片。');
}

function avatarNode(entry) {
  const av = document.createElement('span');
  av.className = 'feed-avatar';
  av.setAttribute('aria-hidden', 'true');
  if (entry.hasAvatar && entry.uid) {
    const img = document.createElement('img');
    img.src = window.SJD?.avatarUrl ? window.SJD.avatarUrl(entry.uid) : '/api/platform/avatar/' + entry.uid;
    img.alt = '';
    av.append(img);
  } else {
    av.textContent = Array.from(entry.nickname || 'D')[0];
  }
  return av;
}

// ---------- 多图灯箱（支持左右切图） ----------
let lightboxDialog = null;
let lbImages = [];
let lbIndex = 0;

function updateLightbox() {
  if (!lightboxDialog) return;
  const img = lightboxDialog.querySelector('#feed-lightbox-img');
  const counter = lightboxDialog.querySelector('#feed-lightbox-count');
  const prev = lightboxDialog.querySelector('#feed-lightbox-prev');
  const next = lightboxDialog.querySelector('#feed-lightbox-next');
  img.src = lbImages[lbIndex] || '';
  counter.textContent = lbImages.length > 1 ? (lbIndex + 1) + ' / ' + lbImages.length : '';
  prev.hidden = lbImages.length <= 1;
  next.hidden = lbImages.length <= 1;
}

function openLightbox(images, index = 0) {
  lbImages = Array.isArray(images) ? images : [images];
  lbIndex = Math.max(0, Math.min(index, lbImages.length - 1));
  if (!lightboxDialog) {
    lightboxDialog = document.createElement('dialog');
    lightboxDialog.className = 'lightbox';
    lightboxDialog.setAttribute('closedby', 'any');
    lightboxDialog.setAttribute('aria-label', '查看大图');
    const bar = add(lightboxDialog, 'div');
    bar.className = 'lightbox-bar';
    const nav = add(bar, 'div');
    nav.className = 'btn-row';
    const prev = add(nav, 'button', '← 上一张');
    prev.type = 'button'; prev.id = 'feed-lightbox-prev'; prev.className = 'btn-sm';
    prev.onclick = () => { lbIndex = (lbIndex - 1 + lbImages.length) % lbImages.length; updateLightbox(); };
    const next = add(nav, 'button', '下一张 →');
    next.type = 'button'; next.id = 'feed-lightbox-next'; next.className = 'btn-sm';
    next.onclick = () => { lbIndex = (lbIndex + 1) % lbImages.length; updateLightbox(); };
    const count = add(nav, 'span', '');
    count.id = 'feed-lightbox-count'; count.className = 'mono muted';
    const close = add(bar, 'button', '关闭');
    close.type = 'button'; close.className = 'btn-sm btn-ghost';
    close.onclick = () => lightboxDialog.close();
    const img = add(lightboxDialog, 'img');
    img.id = 'feed-lightbox-img';
    img.alt = '动态配图';
    document.body.append(lightboxDialog);

    lightboxDialog.addEventListener('keydown', e => {
      if (lbImages.length <= 1) return;
      if (e.key === 'ArrowLeft') { lbIndex = (lbIndex - 1 + lbImages.length) % lbImages.length; updateLightbox(); }
      if (e.key === 'ArrowRight') { lbIndex = (lbIndex + 1) % lbImages.length; updateLightbox(); }
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      lightboxDialog.addEventListener('click', e => {
        if (e.target !== lightboxDialog) return;
        const r = lightboxDialog.getBoundingClientRect();
        if (!(r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right)) lightboxDialog.close();
      });
    }
  }
  updateLightbox();
  lightboxDialog.showModal();
}

// ---------- 关注按钮 ----------
function makeFollowButton(targetUid, initialFollowing) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-sm feed-follow-btn' + (initialFollowing ? '' : ' btn-primary');
  let following = Boolean(initialFollowing);
  const sync = () => {
    btn.textContent = following ? '已关注' : '+ 关注';
    btn.className = 'btn-sm feed-follow-btn' + (following ? '' : ' btn-primary');
    btn.setAttribute('aria-pressed', String(following));
  };
  sync();
  btn.onclick = () => attempt(btn, async () => {
    const res = await request('/follow', { uid: targetUid, following: !following });
    following = res.following;
    sync();
    window.SJD?.notify(following ? '已关注该用户。' : '已取消关注。', 'success');
  });
  return btn;
}

// ---------- 动态与楼中楼评论渲染 ----------
async function removeContent(id, commentId) {
  const ok = await window.SJD.confirmAction({
    title: commentId === undefined ? '删除动态' : '删除评论',
    message: '删除后无法恢复，确认删除这条内容？',
    okText: '确认删除',
    danger: true,
  });
  if (!ok) return false;
  await request('/remove', { id, commentId });
  window.SJD?.notify('已删除。', 'success');
  return true;
}

function renderAuthorHead(parent, entry, { isComment = false, isDetail = false } = {}) {
  const head = add(parent, 'div');
  head.className = isComment ? 'feed-comment-head' : 'feed-card-head';
  head.append(avatarNode(entry));

  const meta = add(head, 'div');
  meta.className = 'feed-meta';
  const row = add(meta, 'div');
  row.className = 'feed-author-row';
  if (user) {
    const a = add(row, 'a', entry.nickname);
    a.className = 'feed-author';
    a.href = '/member.html?uid=' + encodeURIComponent(entry.uid);
  } else {
    add(row, 'strong', entry.nickname).className = 'feed-author';
  }
  add(row, 'span', '#' + entry.uid).className = 'feed-uid';
  if (!isComment && entry.scope === 'friends') add(row, 'span', '朋友圈').className = 'feed-scope-pill';
  if (!isComment && !isDetail) {
    const timeLink = add(row, 'a', '· ' + relativeTime(entry.posted));
    timeLink.href = '/post.html?id=' + entry.id;
    timeLink.className = 'feed-time';
    timeLink.title = new Date(entry.posted).toLocaleString('zh-CN') + ' · 点击查看详情';
  } else {
    const time = add(row, 'time', '· ' + relativeTime(entry.posted));
    time.className = 'feed-time';
    time.title = new Date(entry.posted).toLocaleString('zh-CN');
  }
  if (!isComment && user && !entry.mine) {
    head.append(makeFollowButton(entry.uid, entry.following));
  }
  return head;
}

// ---------- @好友 弹窗与高亮 ----------
let mentionPop = null;
let mentionTarget = null;
let mentionAnchor = null;

function closeMention() {
  if (!mentionPop) return;
  mentionPop.hidden = true;
  mentionTarget = null;
  mentionAnchor = null;
}

function insertMention(area, nickname, replaceTrailingAt = false) {
  if (!area) return;
  area.focus();
  let start = area.selectionStart ?? area.value.length;
  const end = area.selectionEnd ?? area.value.length;
  if (replaceTrailingAt && start > 0 && area.value[start - 1] === '@') start--;
  const token = '@' + nickname + ' ';
  const next = area.value.slice(0, start) + token + area.value.slice(end);
  if (area.maxLength > 0 && next.length > area.maxLength) return;
  area.value = next;
  const pos = start + token.length;
  try { area.setSelectionRange(pos, pos); } catch {}
  area.dispatchEvent(new Event('input', { bubbles: true }));
  closeMention();
}

function openMentionPicker(anchorEl, area, replaceTrailingAt = false) {
  if (!myFriends.length) {
    if (!replaceTrailingAt) window.SJD?.notify('你还没有好友，先去「好友与私聊」添加好友吧。', 'info');
    return;
  }
  if (!mentionPop) {
    mentionPop = document.createElement('div');
    mentionPop.className = 'mention-popover';
    mentionPop.setAttribute('role', 'listbox');
    mentionPop.setAttribute('aria-label', '选择要 @ 的好友');
    document.body.append(mentionPop);
    document.addEventListener('click', e => {
      if (mentionPop.hidden) return;
      if (mentionPop.contains(e.target) || mentionAnchor?.contains(e.target)) return;
      closeMention();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !mentionPop.hidden) closeMention();
    });
  }
  mentionTarget = area;
  mentionAnchor = anchorEl;
  mentionPop.replaceChildren(...myFriends.map(f => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '@' + f.nickname;
    const sm = document.createElement('small');
    sm.textContent = '#' + f.uid;
    b.append(sm);
    b.onclick = () => insertMention(mentionTarget, f.nickname, replaceTrailingAt);
    return b;
  }));
  mentionPop.hidden = false;
  const r = anchorEl.getBoundingClientRect();
  const pr = mentionPop.getBoundingClientRect();
  let top = r.top - pr.height - 6;
  if (top < 12) top = r.bottom + 6;
  const left = Math.max(12, Math.min(r.left, window.innerWidth - pr.width - 12));
  mentionPop.style.top = top + 'px';
  mentionPop.style.left = left + 'px';
}

function renderRichText(p, text) {
  const re = /(@[^\s@]{1,24})/g;
  let last = 0, match;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) p.append(document.createTextNode(text.slice(last, match.index)));
    const span = document.createElement('span');
    span.className = 'mention-tag';
    span.textContent = match[1];
    p.append(span);
    last = re.lastIndex;
  }
  if (last < text.length) p.append(document.createTextNode(text.slice(last)));
}

function renderCopyAndImages(parent, entry, kind, { noClamp = false } = {}) {
  if (entry.body) {
    const p = add(parent, 'p');
    p.className = 'feed-copy';
    if (kind === 'comment' && entry.body.includes('@')) renderRichText(p, entry.body);
    else p.textContent = entry.body;
    const isLong = !noClamp && kind === 'post' && (entry.body.length > 260 || (entry.body.match(/\n/g)?.length || 0) >= 6);
    if (isLong) {
      p.classList.add('is-clamped');
      const moreBtn = add(parent, 'button', '展开全文');
      moreBtn.type = 'button';
      moreBtn.className = 'feed-expand';
      moreBtn.onclick = () => {
        const clamped = p.classList.toggle('is-clamped');
        moreBtn.textContent = clamped ? '展开全文' : '收起';
      };
    }
  }
  const imgs = kind === 'post'
    ? (entry.images?.length ? entry.images : (entry.hasImage ? ['/api/feed/image?kind=post&id=' + entry.id] : []))
    : (entry.hasImage ? ['/api/feed/image?kind=comment&id=' + entry.id] : []);
  if (imgs.length) {
    const gallery = add(parent, 'div');
    gallery.className = 'feed-gallery';
    gallery.dataset.count = String(Math.min(9, imgs.length));
    imgs.forEach((src, idx) => {
      const image = add(gallery, 'img');
      image.src = src;
      image.alt = kind === 'post' ? '动态配图 ' + (idx + 1) : '评论配图';
      image.loading = 'lazy';
      image.className = 'feed-image';
      image.onclick = () => openLightbox(imgs, idx);
    });
  }
}

function addReplyForm(box, submit, publicPost) {
  const form = add(box, 'form');
  form.className = 'reply-form';

  const targetBar = add(form, 'div');
  targetBar.className = 'reply-target-bar';
  targetBar.hidden = true;
  const targetText = add(targetBar, 'span', '');
  const clearTarget = add(targetBar, 'button', '取消回复');
  clearTarget.type = 'button';
  clearTarget.className = 'btn-sm btn-ghost';
  clearTarget.style.minHeight = '24px';
  clearTarget.style.padding = '0 8px';

  let replyParentId = null;
  const setReplyTarget = (id, nickname) => {
    replyParentId = id;
    if (id) {
      targetText.textContent = '正在回复 @' + nickname;
      targetBar.hidden = false;
      area.focus();
    } else {
      targetBar.hidden = true;
    }
  };
  clearTarget.onclick = () => setReplyTarget(null, '');

  const area = add(form, 'textarea');
  area.maxLength = 1000;
  area.rows = 2;
  area.placeholder = '写下你的评论…（输入 @ 可提醒好友，支持 Emoji，Ctrl + Enter 发送）';
  area.setAttribute('aria-label', '评论内容');

  const bar = add(form, 'div');
  bar.className = 'reply-toolbar';

  const left = add(bar, 'div');
  left.className = 'btn-row';
  const chip = add(left, 'label');
  chip.className = 'file-chip';
  chip.append(svgIcon(ICONS.photo));
  const chipText = add(chip, 'span', '配图');
  const fileInput = add(chip, 'input');
  fileInput.type = 'file';
  fileInput.accept = 'image/jpeg,image/png,image/webp';
  fileInput.onchange = () => {
    const f = fileInput.files[0];
    chipText.textContent = f ? f.name.slice(0, 14) + (f.name.length > 14 ? '…' : '') : '配图';
  };
  if (window.SJD?.makeEmojiButton) left.append(window.SJD.makeEmojiButton(area, '表情'));
  const atBtn = add(left, 'button', '@ 好友');
  atBtn.type = 'button';
  atBtn.className = 'emoji-btn';
  atBtn.onclick = () => openMentionPicker(atBtn, area, false);
  if (publicPost) {
    const bot = add(left, 'button', '@ 貂蝉');
    bot.type = 'button';
    bot.className = 'emoji-btn';
    bot.onclick = () => insertMention(area, '貂蝉');
  }

  const count = add(left, 'span', '0 / 1000');
  count.className = 'hint mono';
  count.style.margin = '0';

  const send = add(bar, 'button', '回复');
  send.type = 'submit';
  send.className = 'btn-sm btn-primary';

  area.addEventListener('input', () => {
    count.textContent = area.value.length + ' / 1000';
    const pos = area.selectionStart ?? 0;
    if (pos > 0 && area.value[pos - 1] === '@' && myFriends.length) {
      openMentionPicker(atBtn, area, true);
    }
  });
  area.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  form.onsubmit = e => {
    e.preventDefault();
    attempt(send, async () => {
      await submit({ body: area.value, image: await compressPhoto(fileInput.files[0]), parentId: replyParentId });
      form.reset();
      setReplyTarget(null, '');
      chipText.textContent = '配图';
      count.textContent = '0 / 1000';
      window.SJD?.notify('评论已发表。', 'success');
    });
  };
  return { setReplyTarget };
}

function renderPost(entry, { isDetail = false } = {}) {
  const card = add(list, 'article');
  card.className = 'panel feed-card' + (isDetail ? ' hud' : '');
  renderAuthorHead(card, entry, { isDetail });

  const bodyWrap = add(card, 'div');
  bodyWrap.className = 'feed-body-wrap';
  if (entry.columns?.length) {
    const colsWrap = add(bodyWrap, 'div');
    colsWrap.className = 'post-columns';
    for (const c of entry.columns) {
      const pill = add(colsWrap, 'a', '📚 专栏 · ' + c.title);
      pill.href = '/column.html?id=' + c.id;
      pill.className = 'post-column-pill';
    }
  }
  renderCopyAndImages(bodyWrap, entry, 'post', { noClamp: isDetail });

  const actions = add(bodyWrap, 'div');
  actions.className = 'feed-actions';

  const box = add(bodyWrap, 'section');
  box.className = 'feed-comments-box';
  box.hidden = !isDetail;
  const commentsEl = add(box, 'div');
  commentsEl.className = 'feed-comment-list';
  let older = null;
  const moreBtn = add(box, 'button', '加载更早评论');
  moreBtn.type = 'button';
  moreBtn.className = 'btn-sm';
  moreBtn.hidden = true;
  moreBtn.onclick = () => attempt(moreBtn, () => loadComments(true));

  let replyCtrl = null;

  // 评论按钮
  const commentBtn = add(actions, 'button');
  commentBtn.type = 'button';
  commentBtn.className = 'feed-action';
  commentBtn.dataset.kind = 'comment';
  commentBtn.setAttribute('aria-expanded', String(isDetail));
  commentBtn.append(svgIcon(ICONS.comment));
  const commentCount = add(commentBtn, 'span', String(entry.comments));
  commentBtn.onclick = () => attempt(commentBtn, async () => {
    if (box.hidden) { await loadComments(false); box.hidden = false; }
    else if (!isDetail) box.hidden = true;
    commentBtn.setAttribute('aria-expanded', String(!box.hidden));
  });

  // 点赞按钮
  const likeBtn = add(actions, 'button');
  likeBtn.type = 'button';
  likeBtn.className = 'feed-action';
  likeBtn.dataset.kind = 'like';
  likeBtn.setAttribute('aria-pressed', String(Boolean(entry.liked)));
  likeBtn.append(svgIcon(ICONS.heart));
  const likeCount = add(likeBtn, 'span', String(entry.likes));
  likeBtn.onclick = () => attempt(likeBtn, async () => {
    if (!user) throw Error('请先登录后再点赞。');
    const liked = !entry.liked;
    const result = await request('/like', { id: entry.id, liked });
    entry.liked = liked;
    likeBtn.setAttribute('aria-pressed', String(liked));
    likeCount.textContent = String(result.likes);
  });

  // 收藏按钮
  const bmBtn = add(actions, 'button');
  bmBtn.type = 'button';
  bmBtn.className = 'feed-action';
  bmBtn.dataset.kind = 'bookmark';
  bmBtn.title = entry.bookmarked ? '取消收藏' : '收藏动态';
  bmBtn.setAttribute('aria-pressed', String(Boolean(entry.bookmarked)));
  bmBtn.append(svgIcon(ICONS.bookmark));
  const bmText = add(bmBtn, 'span', entry.bookmarked ? '已收藏' : '收藏');
  bmBtn.onclick = () => attempt(bmBtn, async () => {
    if (!user) throw Error('请先登录后再收藏。');
    const want = !entry.bookmarked;
    await request('/bookmark', { id: entry.id, bookmarked: want });
    entry.bookmarked = want;
    bmBtn.setAttribute('aria-pressed', String(want));
    bmText.textContent = want ? '已收藏' : '收藏';
    window.SJD?.notify(want ? '已加入我的收藏。' : '已取消收藏。', 'success');
    if (!want && scope === 'bookmarks' && !isDetail) card.remove();
  });

  // 分享链接按钮（自动适配当前 IP 或正式域名）
  const shareUrl = location.origin + '/post.html?id=' + entry.id;
  const shareBtn = add(actions, 'button');
  shareBtn.type = 'button';
  shareBtn.className = 'feed-action';
  shareBtn.dataset.copy = shareUrl;
  shareBtn.dataset.copyLabel = '动态链接';
  shareBtn.title = '复制分享链接';
  shareBtn.append(svgIcon(ICONS.share));
  add(shareBtn, 'span', '分享');

  if (!isDetail) {
    const detailLink = add(actions, 'a', '详情 →');
    detailLink.href = '/post.html?id=' + entry.id;
    detailLink.className = 'feed-action';
  }

  // 作者本人的公开博客支持一键加入专栏
  if (entry.mine && entry.scope === 'blog' && myColumns.length) {
    const addColBtn = add(actions, 'button', '📚 专栏');
    addColBtn.type = 'button';
    addColBtn.className = 'feed-action';
    addColBtn.title = '将该文章收录到我的专栏';
    addColBtn.onclick = () => openColumnAssignPicker(addColBtn, entry, bodyWrap);
  }

  // 删除动态按钮
  if (entry.mine) {
    const delBtn = add(actions, 'button');
    delBtn.type = 'button';
    delBtn.className = 'feed-action';
    delBtn.dataset.kind = 'delete';
    delBtn.setAttribute('aria-label', '删除动态');
    delBtn.title = '删除动态';
    delBtn.append(svgIcon(ICONS.trash));
    delBtn.onclick = () => attempt(delBtn, async () => {
      if (await removeContent(entry.id)) {
        if (isDetail) location.assign('/feed.html');
        else card.remove();
      }
    });
  }

  async function loadComments(append = false) {
    const page = await request('/comments?id=' + entry.id + (append && older ? '&before=' + older : ''));
    if (!append) commentsEl.replaceChildren();
    if (!append && !page.comments.length) {
      add(commentsEl, 'p', '还没有评论，来抢个沙发吧。').className = 'dim';
    }
    // 按时间正序排布更符合阅读楼中楼习惯（最新在底）
    const ordered = append ? page.comments : [...page.comments].reverse();
    for (const item of ordered) {
      const row = add(commentsEl, 'article');
      row.className = 'feed-comment' + (item.parentId ? ' is-reply' : '');
      const head = renderAuthorHead(row, item, { isComment: true });
      const opWrap = add(head, 'div');
      opWrap.className = 'btn-row';
      opWrap.style.marginLeft = 'auto';
      if (user) {
        const rep = add(opWrap, 'button', '回复');
        rep.type = 'button';
        rep.className = 'btn-ghost feed-comment-del';
        rep.onclick = () => replyCtrl?.setReplyTarget(item.id, item.nickname);
      }
      if (item.mine) {
        const del = add(opWrap, 'button', '删除');
        del.type = 'button';
        del.className = 'btn-ghost feed-comment-del';
        del.onclick = () => attempt(del, async () => {
          if (await removeContent(entry.id, item.id)) {
            entry.comments = Math.max(0, entry.comments - 1);
            commentCount.textContent = String(entry.comments);
            await loadComments(false);
          }
        });
      }
      const cBody = add(row, 'div');
      cBody.className = 'feed-comment-body';
      if (item.replyToNickname) {
        add(cBody, 'span', '回复 @' + item.replyToNickname).className = 'reply-to-tag';
      }
      renderCopyAndImages(cBody, item, 'comment');
    }
    older = page.comments.at(-1)?.id ?? null;
    moreBtn.hidden = !page.hasMore;
  }

  if (user) {
    replyCtrl = addReplyForm(box, async data => {
      await request('/comments', { id: entry.id, ...data });
      entry.comments++;
      commentCount.textContent = String(entry.comments);
      await loadComments(false);
    }, entry.scope === 'blog');
  }
  if (isDetail) loadComments(false).catch(error => setStatus(error.message, 'error'));
}

// ---------- 时间线与搜索 ----------
const SCOPE_INFO = {
  blog: ['全平台公开', 'info'],
  following: ['已关注作者动态', 'ok'],
  friends: ['仅好友与自己可见', 'ok'],
  bookmarks: ['我的收藏夹', 'warn'],
};

function syncTimelineChrome() {
  for (const tab of document.querySelectorAll('[data-feed-scope]')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.feedScope === scope));
  }
  for (const sbtn of document.querySelectorAll('[data-feed-sort]')) {
    sbtn.setAttribute('aria-pressed', String(sbtn.dataset.feedSort === sortMode));
  }
  const badge = byId('feed-scope-badge');
  if (badge) {
    const [label, tone] = SCOPE_INFO[scope] || SCOPE_INFO.blog;
    badge.textContent = searchQuery ? '搜索：' + searchQuery : label;
    badge.dataset.tone = searchQuery ? 'warn' : tone;
  }
  if (fab) {
    fab.hidden = !user;
    const composeScope = scope === 'friends' ? 'friends' : 'blog';
    fab.href = '/compose.html?scope=' + composeScope;
    fab.title = composeScope === 'friends' ? '发布朋友圈动态' : '发布博客动态';
  }
  const clearBtn = byId('feed-search-clear');
  if (clearBtn) clearBtn.hidden = !searchQuery;
}

async function runGlobalSearch() {
  const key = ++version;
  const usersPanel = byId('search-users-panel');
  const usersGrid = byId('search-users-grid');
  list.replaceChildren();
  byId('feed-more').hidden = true;
  syncTimelineChrome();

  const { posts, users } = await request('/search?q=' + encodeURIComponent(searchQuery));
  if (key !== version) return;

  if (users.length) {
    usersPanel.hidden = false;
    byId('search-users-count').textContent = '共 ' + users.length + ' 位';
    usersGrid.replaceChildren();
    for (const u of users) {
      const card = add(usersGrid, 'div');
      card.className = 'user-result';
      const who = add(card, 'div');
      who.className = 'member-who';
      who.append(avatarNode(u));
      const info = add(who, 'div');
      info.className = 'info';
      const a = add(info, 'a', u.nickname);
      a.href = '/member.html?uid=' + encodeURIComponent(u.uid);
      add(info, 'span', 'Lv' + u.level + ' · #' + u.uid + ' · ' + u.followersCount + ' 粉丝').className = 'sub mono';
      if (user && u.uid !== user.uid) card.append(makeFollowButton(u.uid, u.following));
    }
  } else {
    usersPanel.hidden = true;
  }

  for (const entry of posts) renderPost(entry);
  if (!posts.length) {
    const empty = add(list, 'div');
    empty.className = 'panel feed-empty';
    add(empty, 'strong', '没有找到匹配的动态');
    add(empty, 'span', '换个关键词试试，或点击「清除」返回全部动态。');
  }
}

async function loadTimeline(append = false) {
  const usersPanel = byId('search-users-panel');
  if (searchQuery) {
    await runGlobalSearch();
    return;
  }
  if (usersPanel) usersPanel.hidden = true;

  const key = ++version;
  const current = scope;
  const more = byId('feed-more');
  if (!append) {
    cursor = null;
    offset = 0;
    list.replaceChildren();
    more.hidden = true;
  }
  syncTimelineChrome();
  byId('feed-login').hidden = Boolean(user);

  if (!user && ['friends', 'following', 'bookmarks'].includes(current)) {
    const empty = add(list, 'div');
    empty.className = 'panel feed-empty';
    add(empty, 'strong', '登录后查看该频道');
    add(empty, 'span', '关注动态、好友朋友圈与收藏夹需要登录平台账号。');
    return;
  }

  let query = '?scope=' + current + '&sort=' + sortMode;
  if (append) query += sortMode === 'hot' ? '&offset=' + offset : (cursor ? '&before=' + cursor : '');
  const page = await request(query);
  if (key !== version) return;
  for (const entry of page.posts) renderPost(entry);
  if (!append && !page.posts.length) {
    const empty = add(list, 'div');
    empty.className = 'panel feed-empty';
    const msgs = {
      blog: ['社区博客还没有动态', user ? '点击右下角 + 号发布第一条动态吧！' : '登录后即可发布第一条动态。'],
      following: ['还没有关注动态', '去广场或用户主页关注喜欢的创作者吧！'],
      friends: ['朋友圈还没有动态', '点击右下角 + 号发布一条仅好友可见的动态。'],
      bookmarks: ['收藏夹还是空的', '看到喜欢的武将设计或帖子，点击「收藏」即可收录于此。'],
    };
    add(empty, 'strong', msgs[current][0]);
    add(empty, 'span', msgs[current][1]);
  }
  cursor = page.posts.at(-1)?.id ?? null;
  offset += page.posts.length;
  more.hidden = !page.hasMore;
}

// ---------- 快捷收录到专栏弹窗 ----------
let colPop = null;
let colPopAnchor = null;
function openColumnAssignPicker(anchorEl, entry, bodyWrap) {
  if (!colPop) {
    colPop = document.createElement('div');
    colPop.className = 'mention-popover';
    colPop.setAttribute('role', 'dialog');
    colPop.setAttribute('aria-label', '选择要收录的专栏');
    document.body.append(colPop);
    document.addEventListener('click', e => {
      if (colPop.hidden) return;
      if (colPop.contains(e.target) || colPopAnchor?.contains(e.target)) return;
      colPop.hidden = true;
    });
  }
  colPopAnchor = anchorEl;
  const inIds = new Set((entry.columns || []).map(c => c.id));
  colPop.replaceChildren(...myColumns.map(col => {
    const b = document.createElement('button');
    b.type = 'button';
    const has = inIds.has(col.id);
    b.textContent = (has ? '✓ ' : '+ ') + col.title;
    b.onclick = async () => {
      b.disabled = true;
      try {
        const res = await fetch('/api/columns/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
          body: JSON.stringify({ action: has ? 'remove' : 'add', columnId: col.id, postId: entry.id }),
        });
        const json = await res.json();
        if (!res.ok) throw Error(json.error || '操作失败');
        if (has) entry.columns = (entry.columns || []).filter(c => c.id !== col.id);
        else entry.columns = [...(entry.columns || []), { id: col.id, title: col.title }];
        colPop.hidden = true;
        // 同步更新卡片顶部的专栏标签
        bodyWrap.querySelector('.post-columns')?.remove();
        if (entry.columns.length) {
          const colsWrap = document.createElement('div');
          colsWrap.className = 'post-columns';
          for (const c of entry.columns) {
            const pill = add(colsWrap, 'a', '📚 专栏 · ' + c.title);
            pill.href = '/column.html?id=' + c.id;
            pill.className = 'post-column-pill';
          }
          bodyWrap.prepend(colsWrap);
        }
        window.SJD?.notify(has ? '已从专栏「' + col.title + '」移出。' : '已收录到专栏「' + col.title + '」。', 'success');
      } catch (err) {
        window.SJD?.notify(err.message, 'error');
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }));
  colPop.hidden = false;
  const r = anchorEl.getBoundingClientRect();
  const pr = colPop.getBoundingClientRect();
  let top = r.top - pr.height - 6;
  if (top < 12) top = r.bottom + 6;
  const left = Math.max(12, Math.min(r.left, window.innerWidth - pr.width - 12));
  colPop.style.top = top + 'px';
  colPop.style.left = left + 'px';
}

// ---------- 独立发帖页（/compose.html · 多图最多 9 张） ----------
function initCompose() {
  byId('feed-login').hidden = Boolean(user);
  composer.hidden = !user;
  if (!user) return;

  const initScope = scope === 'friends' ? 'friends' : 'blog';
  const radios = [...composer.querySelectorAll('input[name="scope"]')];
  const syncScopeUI = () => {
    const val = composer.querySelector('input[name="scope"]:checked')?.value || 'blog';
    scope = val;
    const badge = byId('compose-audience');
    if (badge) {
      badge.textContent = val === 'friends' ? '可见范围：仅好友和自己' : '可见范围：全平台公开';
      badge.dataset.tone = val === 'friends' ? 'ok' : 'info';
    }
    const backHref = '/feed.html?scope=' + val;
    if (byId('compose-back')) byId('compose-back').href = backHref;
    if (byId('compose-cancel')) byId('compose-cancel').href = backHref;
    const colField = byId('compose-column-field');
    if (colField) colField.hidden = val !== 'blog' || !myColumns.length;
  };
  const colSelect = byId('compose-column-select');
  if (colSelect && myColumns.length) {
    const preCol = urlParams.get('column');
    for (const c of myColumns) {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = c.title + '（' + c.articleCount + ' 篇）';
      colSelect.append(opt);
    }
    if (preCol && myColumns.some(c => String(c.id) === preCol)) colSelect.value = preCol;
  }
  for (const r of radios) {
    r.checked = r.value === initScope;
    r.addEventListener('change', syncScopeUI);
  }
  syncScopeUI();

  const textarea = composer.elements.body;
  const countEl = byId('compose-count');
  const updateCount = () => { if (countEl) countEl.textContent = textarea.value.length + ' / 3000'; };
  textarea.addEventListener('input', updateCount);
  textarea.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      composer.requestSubmit();
    }
  });
  updateCount();

  const fileInput = byId('compose-image');
  const grid = byId('compose-preview-grid');
  const imgCountEl = byId('compose-img-count');
  let selectedFiles = []; // [{ file, url }]

  function renderPreviews() {
    grid.replaceChildren();
    grid.hidden = !selectedFiles.length;
    if (imgCountEl) imgCountEl.textContent = selectedFiles.length + ' / 9 张';
    selectedFiles.forEach((item, idx) => {
      const wrap = add(grid, 'div');
      wrap.className = 'compose-preview-wrap';
      const img = add(wrap, 'img');
      img.src = item.url;
      img.alt = '待发布图片 ' + (idx + 1);
      const rm = add(wrap, 'button', '×');
      rm.type = 'button';
      rm.className = 'compose-preview-clear';
      rm.setAttribute('aria-label', '移除第 ' + (idx + 1) + ' 张图片');
      rm.onclick = () => {
        URL.revokeObjectURL(item.url);
        selectedFiles.splice(idx, 1);
        renderPreviews();
      };
    });
  }

  fileInput.addEventListener('change', () => {
    const incoming = [...fileInput.files];
    fileInput.value = '';
    for (const f of incoming) {
      if (selectedFiles.length >= 9) {
        window.SJD?.notify('每条动态最多上传 9 张图片。', 'warn');
        break;
      }
      selectedFiles.push({ file: f, url: URL.createObjectURL(f) });
    }
    renderPreviews();
  });

  composer.onsubmit = e => {
    e.preventDefault();
    const selected = scope;
    const submitBtn = byId('compose-submit');
    attempt(submitBtn, async () => {
      const images = [];
      for (const item of selectedFiles) images.push(await compressPhoto(item.file));
      const columnId = selected === 'blog' ? (byId('compose-column-select')?.value || '') : '';
      const payload = { scope: selected, body: textarea.value, images };
      if (columnId) payload.columnId = Number(columnId);
      await request('', payload);
      window.SJD?.notify('动态已发布！', 'success');
      location.assign(columnId ? '/column.html?id=' + columnId : '/feed.html?scope=' + selected);
    });
  };
}

// ---------- 单帖详情页（/post.html?id=...） ----------
async function initPostDetail() {
  const id = urlParams.get('id');
  if (!id) { setStatus('缺少动态编号。', 'error'); return; }
  const { post } = await request('/post?id=' + encodeURIComponent(id));
  document.title = (post.body ? post.body.slice(0, 20) + ' · ' : '') + post.nickname + ' · 三角D行动';
  const shareBtn = byId('post-share-btn');
  if (shareBtn) {
    shareBtn.dataset.copy = location.origin + '/post.html?id=' + post.id;
    shareBtn.hidden = false;
  }
  renderPost(post, { isDetail: true });
}

// ---------- 消息通知中心（/notifications.html） ----------
const NOTIF_TEXT = {
  like: '赞了你的动态',
  comment: '评论了你的动态',
  reply: '回复了你的评论',
  follow: '关注了你',
  friend_req: '请求添加你为好友',
  friend_ok: '通过了你的好友申请',
  dm: '给你发来一条私聊',
};

function notifHref(n) {
  if (['like', 'comment', 'reply'].includes(n.kind) && n.targetId) return '/post.html?id=' + n.targetId;
  if (n.kind === 'dm' && String(n.snippet || '').startsWith('拉你加入了群聊')) return '/groups.html';
  if (['friend_req', 'friend_ok', 'dm'].includes(n.kind)) return '/friends.html';
  return '/member.html?uid=' + encodeURIComponent(n.actorUid);
}

async function initNotifications() {
  byId('feed-login').hidden = Boolean(user);
  const container = byId('notif-list');
  if (!user) return;
  let filter = 'all';
  let cache = [];
  let pendingGroups = 0;

  function render() {
    container.replaceChildren();
    if (pendingGroups) {
      const groups = add(container,'a','查看未读群聊与群邀请（'+pendingGroups+'）');
      groups.href = '/groups.html';
      groups.className = 'notif-item is-unread';
    }
    const items = filter === 'unread' ? cache.filter(n => !n.read) : cache;
    if (!items.length) {
      const empty = add(container, 'div');
      empty.className = 'panel feed-empty';
      add(empty, 'strong', filter === 'unread' ? '没有未读通知' : '暂无消息通知');
      add(empty, 'span', '有人点赞、评论、回复、关注或私聊你时，会第一时间出现在这里。');
      return;
    }
    for (const n of items) {
      const a = add(container, 'a');
      a.className = 'notif-item' + (n.read ? '' : ' is-unread');
      a.href = notifHref(n);
      a.append(avatarNode({ uid: n.actorUid, nickname: n.actorNickname, hasAvatar: n.actorHasAvatar }));
      const body = add(a, 'div');
      body.className = 'notif-body';
      const line = add(body, 'div');
      line.className = 'feed-author-row';
      add(line, 'strong', n.actorNickname);
      add(line, 'span', NOTIF_TEXT[n.kind] || '与你互动');
      add(line, 'time', '· ' + relativeTime(n.createdAt)).className = 'feed-time';
      if (n.snippet) add(body, 'p', n.snippet).className = 'notif-snippet';
      a.addEventListener('click', () => {
        if (!n.read) request('/notifications/read', { id: n.id }).catch(() => {});
      });
    }
  }

  async function refresh() {
    const data = await request('/notifications');
    cache = data.notifications || [];
    pendingGroups = (data.groups || 0) + (data.invitations || 0);
    window.SJD?.updateBellCount?.((data.unread || 0) + pendingGroups);
    render();
  }

  for (const fbtn of document.querySelectorAll('[data-notif-filter]')) {
    fbtn.onclick = () => {
      filter = fbtn.dataset.notifFilter;
      document.querySelectorAll('[data-notif-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === fbtn)));
      render();
    };
  }
  byId('notif-read-all')?.addEventListener('click', e => attempt(e.currentTarget, async () => {
    await request('/notifications/read', {});
    await refresh();
    window.SJD?.notify('已全部标为已读。', 'success');
  }));

  await refresh();
}

// ---------- 入口 ----------
async function init() {
  const response = await fetch('/api/platform/session', { cache: 'no-store' });
  ({ user } = await response.json());
  window.SJD?.renderUserChip?.(user);
  if (user && (pageMode === 'timeline' || pageMode === 'post' || pageMode === 'compose')) {
    await Promise.all([
      pageMode !== 'compose' ? fetch('/api/community/friends', { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(d => { myFriends = (d?.friends || []).filter(f => f.accepted); })
        .catch(() => {}) : Promise.resolve(),
      fetch('/api/columns?mine=1', { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(d => { myColumns = d?.columns || []; })
        .catch(() => {}),
    ]);
  }

  if (pageMode === 'compose') { initCompose(); return; }
  if (pageMode === 'post') { await initPostDetail(); return; }
  if (pageMode === 'notifications') { await initNotifications(); return; }

  const searchInput = byId('feed-search');
  if (searchInput && searchQuery) searchInput.value = searchQuery;

  for (const tab of document.querySelectorAll('[data-feed-scope]')) {
    tab.onclick = () => attempt(tab, async () => {
      scope = tab.dataset.feedScope;
      searchQuery = '';
      if (searchInput) searchInput.value = '';
      history.replaceState(null, '', '/feed.html?scope=' + scope);
      await loadTimeline(false);
    });
  }
  for (const sbtn of document.querySelectorAll('[data-feed-sort]')) {
    sbtn.onclick = () => attempt(sbtn, async () => {
      sortMode = sbtn.dataset.feedSort;
      await loadTimeline(false);
    });
  }
  byId('feed-search-form')?.addEventListener('submit', e => {
    e.preventDefault();
    searchQuery = (searchInput?.value || '').trim();
    attempt(null, () => loadTimeline(false));
  });
  let searchTimer;
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const val = searchInput.value.trim();
      if (val !== searchQuery) {
        searchQuery = val;
        loadTimeline(false).catch(error => setStatus(error.message, 'error'));
      }
    }, 320);
  });
  byId('feed-search-clear')?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInput) searchInput.value = '';
    loadTimeline(false).catch(error => setStatus(error.message, 'error'));
  });
  byId('feed-more').onclick = e => attempt(e.currentTarget, () => loadTimeline(true));
  await loadTimeline(false);
}

init().catch(error => setStatus(error.message, 'error'));
