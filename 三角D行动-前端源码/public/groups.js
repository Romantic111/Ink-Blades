'use strict';

const byId = id => document.getElementById(id);
const statusEl = byId('groups-status');
let me = null;
let myFriends = [];
let groupsCache = [];
let activeGroup = null;
let activeMembers = [];
let oldest = null;
let pagingHistory = false;
let pending = false;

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
  const res = await fetch('/api/groups' + route, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: data === undefined ? { 'X-SJD-Request': '1' } : { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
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

function avatarEl(profile) {
  if (profile.hasAvatar && profile.uid) {
    const img = document.createElement('img');
    img.className = 'account-avatar';
    img.src = window.SJD?.avatarUrl ? window.SJD.avatarUrl(profile.uid) : '/api/platform/avatar/' + profile.uid;
    img.alt = '';
    return img;
  }
  const span = document.createElement('span');
  span.className = 'account-avatar';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = Array.from(profile.nickname || 'D')[0];
  return span;
}

function formatDay(ts) {
  const d = new Date(ts);
  const today = new Date();
  const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, today)) return '今天';
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (same(d, y)) return '昨天';
  return d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
}
function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function parseExtraUids(raw) {
  return String(raw || '').split(/[\s,，、;；]+/).map(s => s.trim()).filter(Boolean);
}

function renderFriendPicks(container, excludeUids = new Set()) {
  container.replaceChildren();
  const candidates = myFriends.filter(f => !excludeUids.has(f.uid));
  if (!candidates.length) {
    add(container, 'span', myFriends.length ? '所有好友均已在群内，可在下方按 UID 邀请其他用户。' : '暂无可勾选的好友，可在下方直接输入 UID 邀请。').className = 'dim';
    return;
  }
  for (const f of candidates) {
    const label = add(container, 'label');
    label.className = 'group-pick-row';
    const cb = add(label, 'input');
    cb.type = 'checkbox';
    cb.name = 'pickUid';
    cb.value = String(f.uid);
    label.append(avatarEl(f));
    add(label, 'span', f.nickname);
    add(label, 'small', '#' + f.uid).className = 'mono dim';
  }
}

function renderGroupList() {
  const container = byId('groups-list');
  container.replaceChildren();
  byId('groups-count').textContent = String(groupsCache.length);
  byId('groups-count').dataset.tone = groupsCache.length ? 'ok' : 'muted';
  if (!groupsCache.length) {
    add(container, 'p', '还没有加入任何群聊。点击右上角「+ 创建群聊」拉好友开聊吧！').className = 'muted';
    return;
  }
  for (const g of groupsCache) {
    const btn = add(container, 'button');
    btn.type = 'button';
    btn.className = 'group-item' + (activeGroup?.id === g.id ? ' is-active' : '');
    const top = add(btn, 'div');
    top.className = 'group-item-top';
    add(top, 'strong', g.name);
    if (g.unread) add(top, 'span').className = 'chat-unread-dot';
    add(top, 'span', g.memberCount + ' 人').className = 'badge';
    add(btn, 'p', g.lastBody || '暂无消息，点此开始聊天').className = 'group-item-preview';
    btn.onclick = () => selectGroup(g.id);
  }
}

async function loadGroups() {
  const { groups } = await request('');
  groupsCache = groups || [];
  if (activeGroup) {
    const updated = groupsCache.find(g => g.id === activeGroup.id);
    if (updated) {
      activeGroup = updated;
      byId('group-heading').textContent = updated.name;
      byId('group-sub').textContent = updated.memberCount + ' 名成员 · 群号 #' + updated.id;
    } else {
      activeGroup = null;
      byId('group-chat').hidden = true;
      byId('group-placeholder').hidden = false;
    }
  }
  renderGroupList();
}

async function selectGroup(id) {
  const target = groupsCache.find(g => g.id === id);
  if (!target) return;
  activeGroup = target;
  oldest = null;
  pagingHistory = false;
  byId('group-placeholder').hidden = true;
  byId('group-chat').hidden = false;
  byId('group-heading').textContent = target.name;
  byId('group-sub').textContent = target.memberCount + ' 名成员 · 群号 #' + target.id;
  renderGroupList();
  await loadMessages(false);
  await loadGroups();
}

async function loadMessages(older = false) {
  if (!activeGroup || pending) return;
  const selected = activeGroup;
  pending = true;
  try {
    const { messages, hasMore } = await request('/messages?id=' + selected.id + (older && oldest ? '&before=' + oldest : ''));
    if (activeGroup?.id !== selected.id) return;
    const list = byId('group-msg-list');
    const scroll = byId('group-scroll');
    const prevHeight = scroll.scrollHeight;
    if (!older) list.replaceChildren();

    const fragment = document.createDocumentFragment();
    let prevDay = '';
    for (const m of messages) {
      const day = formatDay(m.posted);
      if (day !== prevDay) {
        prevDay = day;
        add(fragment, 'li', day).className = 'chat-day';
      }
      const item = add(fragment, 'li');
      item.className = 'msg' + (m.mine ? ' is-self' : '');
      const meta = add(item, 'div');
      meta.className = 'msg-meta';
      meta.append(avatarEl(m));
      const who = add(meta, 'strong', m.mine ? '我' : m.nickname);
      if (!m.mine) {
        const lv = add(meta, 'span', 'Lv' + m.level);
        lv.className = 'lv-tag';
      }
      add(meta, 'time', formatTime(m.posted));
      add(item, 'p', m.body).className = 'msg-body';
    }
    if (!older && !messages.length) {
      add(fragment, 'li', '群聊已创建，发条消息打个招呼吧 👋').className = 'chat-empty';
    }
    if (older) {
      pagingHistory = true;
      list.prepend(fragment);
      scroll.scrollTop = scroll.scrollHeight - prevHeight;
    } else {
      pagingHistory = false;
      list.append(fragment);
      scroll.scrollTop = scroll.scrollHeight;
    }
    oldest = messages[0]?.id ?? oldest;
    byId('group-older').hidden = !hasMore;
  } finally {
    pending = false;
  }
}

async function openMembersDialog() {
  if (!activeGroup) return;
  const { group, members } = await request('/detail?id=' + activeGroup.id);
  activeMembers = members || [];
  byId('group-members-title').textContent = group.name + ' · 成员管理';
  byId('group-member-total').textContent = String(activeMembers.length);

  const renameForm = byId('group-rename-form');
  renameForm.hidden = !group.isOwner;
  if (group.isOwner) byId('rename-group-input').value = group.name;

  renderFriendPicks(byId('invite-friend-picks'), new Set(activeMembers.map(m => m.uid)));

  const list = byId('group-members-list');
  list.replaceChildren();
  for (const m of activeMembers) {
    const li = add(list, 'li');
    li.className = 'member-row';
    const who = add(li, 'div');
    who.className = 'member-who';
    who.append(avatarEl(m));
    const info = add(who, 'div');
    info.className = 'info';
    const a = add(info, 'a', m.nickname);
    a.href = '/member.html?uid=' + encodeURIComponent(m.uid);
    const sub = add(info, 'div');
    sub.className = 'sub';
    add(sub, 'span', 'Lv' + m.level + ' · #' + m.uid).className = 'mono';
    if (m.isOwner) {
      const b = add(sub, 'span', '群主');
      b.className = 'badge'; b.dataset.tone = 'ok';
    }
    if (group.isOwner && !m.isOwner) {
      const kick = add(li, 'button', '移出');
      kick.type = 'button';
      kick.className = 'btn-sm btn-danger';
      kick.onclick = () => attempt(kick, async () => {
        const ok = await window.SJD.confirmAction({
          title: '移出群成员',
          message: '确认将 ' + m.nickname + '（#' + m.uid + '）移出群聊？',
          okText: '确认移出',
          danger: true,
        });
        if (!ok) return;
        await request('/leave', { id: activeGroup.id, uid: m.uid });
        await loadGroups();
        await openMembersDialog();
      }, '已移出该成员。');
    }
  }

  const dialog = byId('group-members-dialog');
  if (!dialog.open) dialog.showModal();
}

function wireDialogFallback(dialog) {
  if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (!(r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right)) dialog.close();
  });
}

async function init() {
  const res = await fetch('/api/platform/session', { cache: 'no-store' });
  const { user } = await res.json();
  window.SJD?.renderUserChip?.(user);
  if (!user) {
    byId('groups-login').hidden = false;
    return;
  }
  me = user;
  byId('groups-content').hidden = false;
  byId('open-create-group').hidden = false;

  const fr = await fetch('/api/community/friends', { cache: 'no-store' }).then(r => r.ok ? r.json() : { friends: [] });
  myFriends = (fr.friends || []).filter(f => f.accepted);

  const createDialog = byId('create-group-dialog');
  const membersDialog = byId('group-members-dialog');
  wireDialogFallback(createDialog);
  wireDialogFallback(membersDialog);

  byId('open-create-group').onclick = () => {
    byId('create-group-form').reset();
    renderFriendPicks(byId('create-friend-picks'));
    createDialog.showModal();
  };
  byId('create-group-cancel').onclick = () => createDialog.close();
  byId('group-members-close').onclick = () => membersDialog.close();
  byId('open-group-members').onclick = () => attempt(null, openMembersDialog);

  byId('create-group-form').onsubmit = e => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const picked = [...form.querySelectorAll('input[name="pickUid"]:checked')].map(c => c.value);
    const extra = parseExtraUids(form.elements.extraUids.value);
    attempt(byId('create-group-submit'), async () => {
      const { id } = await request('', { name: form.elements.name.value, uids: [...picked, ...extra] });
      createDialog.close();
      await loadGroups();
      await selectGroup(id);
    }, '群聊已创建！');
  };

  byId('group-rename-form').onsubmit = e => {
    e.preventDefault();
    const form = e.currentTarget;
    attempt(e.submitter, async () => {
      await request('/rename', { id: activeGroup.id, name: form.elements.name.value });
      await loadGroups();
      await openMembersDialog();
    }, '群名称已更新。');
  };

  byId('group-invite-form').onsubmit = e => {
    e.preventDefault();
    const form = e.currentTarget;
    const picked = [...form.querySelectorAll('input[name="pickUid"]:checked')].map(c => c.value);
    const extra = parseExtraUids(form.elements.extraUids.value);
    const uids = [...picked, ...extra];
    if (!uids.length) { window.SJD?.notify('请勾选好友或输入要邀请的 UID。', 'warn'); return; }
    attempt(e.submitter, async () => {
      const { added } = await request('/invite', { id: activeGroup.id, uids });
      form.elements.extraUids.value = '';
      await loadGroups();
      await openMembersDialog();
      window.SJD?.notify(added ? '已发送 ' + added + ' 份邀请，等待对方确认。' : '所选用户已在群内或已有邀请。', 'success');
    });
  };

  byId('group-leave-btn').onclick = () => attempt(byId('group-leave-btn'), async () => {
    const ok = await window.SJD.confirmAction({
      title: '退出群聊',
      message: '确认退出群聊「' + activeGroup.name + '」？若你是群主，群主权限将自动移交给最早入群的成员；若群内只剩你一人，群聊将被解散。',
      okText: '确认退出',
      danger: true,
    });
    if (!ok) return;
    await request('/leave', { id: activeGroup.id });
    membersDialog.close();
    activeGroup = null;
    byId('group-chat').hidden = true;
    byId('group-placeholder').hidden = false;
    await loadGroups();
  }, '已退出群聊。');

  const msgForm = byId('group-msg-form');
  const msgInput = msgForm.elements.body;
  const msgCount = byId('group-msg-count');
  const updateCount = () => { if (msgCount) msgCount.textContent = msgInput.value.length + ' / 1000'; };
  msgInput.addEventListener('input', updateCount);
  msgInput.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); msgForm.requestSubmit(); }
  });
  updateCount();

  msgForm.onsubmit = e => {
    e.preventDefault();
    if (!activeGroup || !msgInput.value.trim()) return;
    attempt(e.submitter, async () => {
      await request('/messages', { id: activeGroup.id, body: msgInput.value });
      msgInput.value = '';
      updateCount();
      await loadMessages(false);
      await loadGroups();
      msgInput.focus();
    });
  };

  byId('group-older').onclick = e => attempt(e.currentTarget, () => loadMessages(true));

  await loadGroups();
  document.addEventListener('sjd-group-invitation', () => loadGroups().catch(() => {}));
  setInterval(() => {
    if (!document.hidden && !pagingHistory) {
      (async () => {
        if (activeGroup) await loadMessages(false);
        await loadGroups();
      })().catch(() => {});
    }
  }, 4000);
}

init().catch(error => setStatus(error.message, 'error'));
