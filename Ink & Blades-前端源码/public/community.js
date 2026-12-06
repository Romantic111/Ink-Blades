'use strict';

const main = document.querySelector('[data-community]');
const mode = main?.dataset.community;
const byId = id => document.getElementById(id);
const statusEl = byId('community-status');
const OPERATORS = ['威龙', '骇爪', '乌鲁鲁', '蜂医'];
const uidParam = new URL(location.href).searchParams.get('uid');

let me = null;
let peer = null;
let pending = false;
let oldest = null;
let pagingHistory = false;
let recruitmentCache = [];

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

async function request(route, data) {
  const response = await fetch('/api/community/' + route, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const json = await response.json();
  if (!response.ok) throw Error(json.error || '请求失败，请稍后重试。');
  return json;
}

async function attempt(control, callback, okMessage) {
  if (control) {
    control.disabled = true;
    control.setAttribute('aria-busy', 'true');
  }
  setStatus('');
  try {
    await callback();
    if (okMessage) window.SJD?.notify(okMessage, 'success');
  } catch (error) {
    setStatus(error.message, 'error');
    window.SJD?.notify(error.message, 'error');
  } finally {
    if (control) {
      control.disabled = false;
      control.removeAttribute('aria-busy');
    }
  }
}

function btn(parent, label, action, { cls = 'btn-sm', okMessage } = {}) {
  const b = add(parent, 'button', label);
  b.type = 'button';
  b.className = cls;
  b.addEventListener('click', () => attempt(b, action, okMessage));
  return b;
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

function memberHeader(parent, profile, extraBadges = []) {
  const wrap = add(parent, 'div');
  wrap.className = 'member-who';
  wrap.append(avatarEl(profile));
  const info = add(wrap, 'div');
  info.className = 'info';
  const a = add(info, 'a', profile.nickname);
  a.href = '/member.html?uid=' + encodeURIComponent(profile.uid);
  const sub = add(info, 'div');
  sub.className = 'sub';
  if (profile.level) add(sub, 'span', 'Lv' + profile.level).className = 'mono';
  add(sub, 'span', 'UID ' + profile.uid).className = 'mono';
  for (const [text, tone] of extraBadges) {
    const b = add(sub, 'span', text);
    b.className = 'badge';
    if (tone) b.dataset.tone = tone;
  }
  return wrap;
}

// ---------- 我的队伍 ----------
async function teamAction(data) {
  await request('team', data);
  await renderTeam();
}

async function renderTeam() {
  const { team, editable, invitations } = await request('team');
  const box = byId('team-state');
  const inbox = byId('invitations');
  box.replaceChildren();
  inbox.replaceChildren();

  if (!team) {
    add(box, 'h2', '尚未加入队伍');
    add(box, 'p', '你可以先在首页提交报名创建自己的队伍，或在右侧接受其他队长的入队邀请。').className = 'muted';
    const row = add(box, 'div');
    row.className = 'btn-row';
    row.style.marginTop = '12px';
    const go = add(row, 'a', '前往报名创建队伍');
    go.href = '/#signup-block';
    go.className = 'btn btn-primary';
    const rec = add(row, 'a', '浏览招募大厅');
    rec.href = '/recruitment.html';
    rec.className = 'btn';
  } else {
    const head = add(box, 'div');
    head.className = 'section-title';
    add(head, 'h2', team.name);
    const pills = add(head, 'div');
    pills.className = 'btn-row';
    const countBadge = add(pills, 'span', team.members.length + ' / ' + team.size + ' 人');
    countBadge.className = 'badge';
    countBadge.dataset.tone = team.members.length >= team.size ? 'ok' : 'warn';
    if (team.matching) {
      const mBadge = add(pills, 'span', '随机匹配中');
      mBadge.className = 'badge';
      mBadge.dataset.tone = 'live';
    }

    const list = add(box, 'ul');
    list.className = 'member-list';
    for (const member of team.members) {
      const item = add(list, 'li');
      item.className = 'member-row';
      const tags = [[member.operator, 'info']];
      if (member.captain) tags.push(['队长', 'ok']);
      memberHeader(item, member, tags);
      if (editable && team.captain && !member.captain) {
        btn(item, '转让队长', async () => {
          if (!await window.SJD.confirmAction({
            title: '转让队长',
            message: '将「' + team.name + '」的队长转让给 ' + member.nickname + '（UID ' + member.uid + '）？你将作为普通队员留队。',
            okText: '确认转让',
          })) return;
          await teamAction({ action: 'transfer', team: team.id, uid: member.uid });
          window.SJD.notify('已转让队长。', 'success');
        });
        btn(item, '移出队伍', async () => {
          const ok = await window.SJD?.confirmAction({
            title: '移出队友',
            message: '确认将 ' + member.nickname + '（UID ' + member.uid + '）移出队伍「' + team.name + '」？',
            okText: '确认移出',
            danger: true,
          });
          if (!ok) return;
          await teamAction({ action: 'remove', uid: member.uid });
          window.SJD?.notify('已将该成员移出队伍。', 'success');
        }, { cls: 'btn-sm btn-danger' });
      }
    }

    if (editable) {
      if (!team.captain || team.members.length === 1) {
        const solo = team.captain;
        const label = solo ? '解散并退出队伍' : '退出队伍';
        btn(box, label, async () => {
          if (!await window.SJD.confirmAction({
            title: label,
            message: solo ? '你是最后一名成员。解散「' + team.name + '」将取消本队报名、招募和待处理邀请。'
              : '确认退出「' + team.name + '」？你将从参赛名单中移除，可在报名期内重新组队。',
            okText: label, danger: true,
          })) return;
          await teamAction({ action: solo ? 'disband' : 'leave', team: team.id });
          window.SJD.notify('已退出队伍。', 'success');
        }, { cls: 'btn-sm btn-danger' });
      } else {
        add(box, 'p', '队长如需退出，请先将队长转让给一位队友。').className = 'muted';
      }
      const opPanel = add(box, 'div');
      opPanel.className = 'team-subpanel';
      const inline = add(opPanel, 'div');
      inline.className = 'team-inline';
      const field = add(inline, 'label');
      field.className = 'field';
      add(field, 'span', '我的参赛干员（队内不可重复）');
      const role = add(field, 'select');
      const mine = team.members.find(m => m.uid === me.uid);
      const taken = new Set(team.members.filter(m => m.uid !== me.uid).map(m => m.operator));
      for (const name of OPERATORS) {
        const opt = add(role, 'option', taken.has(name) ? name + '（已被队友选用）' : name);
        opt.value = name;
      }
      role.value = mine?.operator ?? OPERATORS[0];
      btn(inline, '保存干员', () => teamAction({ action: 'operator', operator: role.value }), { cls: 'btn-primary', okMessage: '参赛干员已更新。' });
    }

    if (team.outgoing.length) {
      const outPanel = add(box, 'div');
      outPanel.className = 'team-subpanel';
      add(outPanel, 'span', '已发出、等待接受的邀请').className = 'muted';
      const tags = add(outPanel, 'div');
      tags.className = 'outgoing-tags';
      for (const m of team.outgoing) {
        add(tags, 'span', m.nickname + ' · UID ' + m.uid).className = 'outgoing-tag mono';
      }
    }

    if (editable && team.captain && team.members.length < team.size) {
      const invPanel = add(box, 'div');
      invPanel.className = 'team-subpanel';
      add(invPanel, 'h3', '邀请队友（空位 ' + (team.size - team.members.length) + ' 人）').style.margin = '0';
      const form = add(invPanel, 'form');
      form.className = 'form-grid';
      form.noValidate = true;
      const inputs = Array.from({ length: team.size - team.members.length }, (_, i) => {
        const label = add(form, 'label');
        label.className = 'field';
        add(label, 'span', '队友 ' + (i + 1) + ' UID');
        const input = add(label, 'input');
        input.name = 'uid' + i;
        input.inputMode = 'numeric';
        input.pattern = '[0-9]{4,14}';
        input.placeholder = '输入 4–14 位平台 UID';
        return input;
      });
      const row = add(form, 'div');
      row.className = 'btn-row wide';
      const submit = add(row, 'button', '发送入队邀请');
      submit.type = 'submit';
      submit.className = 'btn-primary';
      if (!team.matching) {
        btn(row, '开启随机匹配', async () => {
          const ok = await window.SJD?.confirmAction({
            title: '开启随机匹配',
            message: '开启后系统将在报名期间自动为你匹配同人数规格的随机队友。确认开启？',
            okText: '确认开启',
          });
          if (!ok) return;
          await teamAction({ action: 'match' });
          window.SJD?.notify('已开启随机匹配。', 'success');
        }, { cls: 'btn' });
      }
      form.addEventListener('submit', e => {
        e.preventDefault();
        const uids = inputs.map(i => i.value.trim()).filter(Boolean);
        if (!uids.length) { setStatus('请至少填写一位队友的平台 UID。', 'warn'); inputs[0]?.focus(); return; }
        attempt(submit, () => teamAction({ action: 'invite', uids }), '入队邀请已发送。');
      });
    }
  }

  const invHead = add(inbox, 'div');
  invHead.className = 'section-title';
  add(invHead, 'h2', '收到的队伍邀请');
  const invBadge = add(invHead, 'span', String(invitations.length));
  invBadge.className = 'badge';
  invBadge.dataset.tone = invitations.length ? 'warn' : 'muted';

  if (!invitations.length) {
    add(inbox, 'p', '暂无待处理的队伍邀请。').className = 'muted';
  }
  for (const invitation of invitations) {
    const card = add(inbox, 'article');
    card.className = 'invite-card';
    const p = add(card, 'p');
    add(p, 'strong', invitation.nickname);
    p.append(' 邀请你加入队伍「' + invitation.name + '」');
    if (!editable) continue;
    const actions = add(card, 'div');
    actions.className = 'invite-actions';
    if (!team) {
      const role = add(actions, 'select');
      role.setAttribute('aria-label', '接受邀请时选择干员');
      for (const name of OPERATORS) add(role, 'option', name).value = name;
      btn(actions, '接受邀请', () => teamAction({ action: 'accept', team: invitation.id, operator: role.value }), { cls: 'btn-sm btn-primary', okMessage: '已加入队伍「' + invitation.name + '」。' });
    } else {
      add(actions, 'span', '已有所属队伍，无法同时加入').className = 'dim';
    }
    btn(actions, '拒绝', () => teamAction({ action: 'decline', team: invitation.id }), { cls: 'btn-sm btn-danger', okMessage: '已拒绝该邀请。' });
  }
}

// ---------- 队友招募 ----------
function renderRecruitmentCards(query = '') {
  const list = byId('recruitment-list');
  list.replaceChildren();
  const q = query.trim().toLowerCase();
  const filtered = q
    ? recruitmentCache.filter(e => (e.name + ' ' + e.nickname + ' ' + e.operator + ' ' + e.uid + ' ' + e.playerId).toLowerCase().includes(q))
    : recruitmentCache;

  if (!filtered.length) {
    add(list, 'p', recruitmentCache.length ? '没有匹配的招募队伍。' : '当前暂无正在招募的队伍。').className = 'muted';
    return;
  }
  for (const entry of filtered) {
    const need = entry.size - entry.members;
    const card = add(list, 'article');
    card.className = 'panel recruit-card';
    const head = add(card, 'div');
    head.className = 'recruit-head';
    add(head, 'h3', entry.name);
    add(head, 'span', entry.members + '=' + need).className = 'recruitment-count';

    const meta = add(card, 'div');
    meta.className = 'recruit-meta';
    const opBadge = add(meta, 'span', '队长干员 · ' + entry.operator);
    opBadge.className = 'badge';
    opBadge.dataset.tone = 'info';
    add(meta, 'span', '还缺 ' + need + ' 人（共 ' + entry.size + ' 人队）');

    const foot = add(card, 'div');
    foot.className = 'recruit-foot';
    const who = add(foot, 'div');
    who.className = 'muted';
    who.style.fontSize = '.88rem';
    const link = add(who, 'a', entry.nickname);
    link.href = '/member.html?uid=' + encodeURIComponent(entry.uid);
    link.style.fontWeight = '650';
    who.append(' · UID ' + entry.uid + ' · #' + entry.playerId);

    const ops = add(foot, 'div');
    ops.className = 'btn-row';
    const copy = add(ops, 'button', '复制 UID');
    copy.type = 'button';
    copy.className = 'copy-btn';
    copy.dataset.copy = String(entry.uid);
    copy.dataset.copyLabel = '队长 UID';
    const visit = add(ops, 'a', '联系队长');
    visit.href = '/member.html?uid=' + encodeURIComponent(entry.uid);
    visit.className = 'btn btn-sm';
  }
}

async function renderRecruitment() {
  const { available, mine, listings } = await request('recruitment');
  recruitmentCache = listings ?? [];
  const own = byId('recruitment-own');
  own.replaceChildren();

  const info = add(own, 'div');
  info.className = 'recruit-own-info';
  const titleRow = add(info, 'div');
  titleRow.className = 'btn-row';
  add(titleRow, 'h2', '我的招募');
  const actions = add(own, 'div');
  actions.className = 'btn-row';

  if (!available) {
    add(titleRow, 'span', '已关闭').className = 'badge';
    add(info, 'p', '报名关闭后，队友招募列表停止展示。').className = 'muted';
  } else if (!mine) {
    add(titleRow, 'span', '未发布').className = 'badge';
    add(info, 'p', '已报名的双人或三人队队长可在此发布招募信息，展示在招募大厅。').className = 'muted';
    const go = add(actions, 'a', '前往报名');
    go.href = '/#signup-block';
    go.className = 'btn btn-primary btn-sm';
  } else {
    const active = Boolean(mine.posted && mine.canPublish);
    const badge = add(titleRow, 'span', active ? '招募中' : mine.members >= mine.size ? '已满员' : '未发布');
    badge.className = 'badge';
    badge.dataset.tone = active ? 'ok' : mine.members >= mine.size ? 'info' : 'muted';
    add(info, 'p', mine.name + ' · 当前 ' + mine.members + ' / ' + mine.size + ' 人').className = 'muted';
    const manage = add(actions, 'a', '管理队伍');
    manage.href = '/team.html';
    manage.className = 'btn btn-sm';
    if (mine.canPublish && !mine.posted) {
      btn(actions, '发布招募', async () => {
        await request('recruitment', { action: 'publish' });
        await renderRecruitment();
      }, { cls: 'btn-sm btn-primary', okMessage: '招募信息已发布到大厅。' });
    }
  }
  if (mine?.posted) {
    btn(actions, '撤下招募', async () => {
      await request('recruitment', { action: 'remove' });
      await renderRecruitment();
    }, { cls: 'btn-sm btn-danger', okMessage: '已撤下招募信息。' });
  }

  renderRecruitmentCards(byId('recruitment-search')?.value || '');
}

// ---------- 好友与私聊 ----------
async function friendAction(action, uid) {
  await request('friends', { action, uid });
}

function formatDay(ts) {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, today)) return '今天';
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (sameDay(d, y)) return '昨天';
  return d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
}
function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function openPeerChat(f) {
  peer = f;
  oldest = null;
  pagingHistory = false;
  byId('dm-placeholder').hidden = true;
  byId('private-chat').hidden = false;
  const head = byId('dm-peer-head');
  head.replaceChildren(avatarEl(f));
  const info = add(head, 'div');
  info.className = 'info';
  const h2 = add(info, 'h2', f.nickname);
  h2.id = 'dm-heading';
  add(info, 'span', 'Lv' + (f.level ?? 1) + ' · UID ' + f.uid).className = 'sub mono';
  byId('dm-peer-link').href = '/member.html?uid=' + encodeURIComponent(f.uid);
  document.querySelectorAll('.friend-item').forEach(el => el.classList.toggle('is-active', el.dataset.uid === String(f.uid)));
  loadMessages().catch(error => setStatus(error.message, 'error'));
}

async function renderFriends() {
  const { friends } = await request('friends');
  const container = byId('friends-list');
  container.replaceChildren();
  const accepted = friends.filter(f => f.accepted);
  const requests = friends.filter(f => !f.accepted);
  const countEl = byId('friends-count');
  if (countEl) {
    countEl.textContent = accepted.length + ' 好友' + (requests.length ? ' · ' + requests.length + ' 申请' : '');
    countEl.dataset.tone = requests.length ? 'warn' : accepted.length ? 'ok' : 'muted';
  }

  if (!friends.length) {
    add(container, 'p', '暂无好友或申请。可在上方输入对方的平台 UID 发送好友申请。').className = 'muted';
    return;
  }

  const renderGroup = (title, items) => {
    if (!items.length) return;
    add(container, 'p', title).className = 'friends-group-title';
    const ul = add(container, 'ul');
    ul.className = 'friends-list';
    for (const f of items) {
      const li = add(ul, 'li');
      li.className = 'friend-item' + (peer?.uid === f.uid ? ' is-active' : '');
      li.dataset.uid = String(f.uid);
      const tags = !f.accepted ? [[f.outgoing ? '等待对方接受' : '请求加你好友', f.outgoing ? 'muted' : 'warn']] : [];
      memberHeader(li, f, tags);
      if (f.accepted && f.unread) add(li,'span').className = 'chat-unread-dot';
      const actions = add(li, 'div');
      actions.className = 'actions';
      if (f.accepted) {
        btn(actions, '私聊', async () => openPeerChat(f), { cls: 'btn-sm btn-primary' });
      } else if (!f.outgoing) {
        btn(actions, '接受', async () => { await friendAction('accept', f.uid); await renderFriends(); }, { cls: 'btn-sm btn-primary', okMessage: '已添加 ' + f.nickname + ' 为好友。' });
      }
      btn(actions, f.accepted ? '删除' : f.outgoing ? '撤回' : '拒绝', async () => {
        if (f.accepted && window.SJD && !await window.SJD.confirmAction({
          title: '删除好友',
          message: '删除好友 ' + f.nickname + ' 后，双方将无法继续私聊。确认删除？',
          okText: '确认删除',
          danger: true,
        })) return;
        await friendAction('remove', f.uid);
        if (peer?.uid === f.uid) {
          peer = null;
          byId('private-chat').hidden = true;
          byId('dm-placeholder').hidden = false;
        }
        await renderFriends();
      }, { cls: 'btn-sm btn-danger', okMessage: f.accepted ? '已删除好友。' : f.outgoing ? '已撤回申请。' : '已拒绝申请。' });
    }
  };

  renderGroup('待处理申请（' + requests.length + '）', requests);
  renderGroup('我的好友（' + accepted.length + '）', accepted);
}

async function loadMessages(older = false) {
  if (!peer || pending) return;
  const selected = peer;
  pending = true;
  try {
    const { messages } = await request('messages?uid=' + encodeURIComponent(peer.uid) + (older && oldest ? '&before=' + oldest : '&read=1'));
    if (peer !== selected) return;
    const list = byId('dm-list');
    const scroll = byId('dm-scroll');
    const prevHeight = scroll.scrollHeight;
    if (!older) list.replaceChildren();

    const fragment = document.createDocumentFragment();
    let prevDay = '';
    for (const message of messages) {
      const day = formatDay(message.posted);
      if (day !== prevDay) {
        prevDay = day;
        add(fragment, 'li', day).className = 'chat-day';
      }
      const item = add(fragment, 'li');
      item.className = 'msg' + (message.mine ? ' is-self' : '');
      const meta = add(item, 'div');
      meta.className = 'msg-meta';
      add(meta, 'strong', message.mine ? '我' : selected.nickname);
      add(meta, 'time', formatTime(message.posted));
      add(item, 'p', message.body).className = 'msg-body';
    }
    if (!older && !messages.length) {
      add(fragment, 'li', '暂无私聊记录，发条消息打个招呼吧。').className = 'chat-empty';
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
    byId('dm-older').hidden = messages.length < 100;
  } finally {
    pending = false;
  }
}

// ---------- 平台用户主页（资料 + 关注/粉丝/动态统计 + TA 的动态列表） ----------
async function renderProfile(currentUser) {
  const { profile } = await request('profile?uid=' + encodeURIComponent(uidParam ?? ''));
  const box = byId('member-profile');
  box.replaceChildren();

  const heading = add(box, 'div');
  heading.className = 'profile-heading';
  heading.append(avatarEl(profile));
  const info = add(heading, 'div');
  add(info, 'h2', profile.nickname).style.margin = '0';
  const row = add(info, 'div');
  row.className = 'profile-id-row';
  const lv = add(row, 'span', 'Lv' + profile.level);
  lv.className = 'badge';
  lv.dataset.tone = 'ok';
  add(row, 'span', 'UID ' + profile.uid).className = 'mono muted';
  const copy = add(row, 'button', '复制 UID');
  copy.type = 'button';
  copy.className = 'copy-btn';
  copy.dataset.copy = String(profile.uid);
  copy.dataset.copyLabel = 'UID';

  // 统计栏：动态 / 粉丝 / 关注
  const stats = add(box, 'div');
  stats.className = 'profile-stats';
  const statPosts = add(stats, 'div'); statPosts.className = 'profile-stat';
  add(statPosts, 'strong', String(profile.postsCount ?? 0)); add(statPosts, 'span', '公开动态');
  const statFollowers = add(stats, 'div'); statFollowers.className = 'profile-stat';
  const followersNum = add(statFollowers, 'strong', String(profile.followersCount ?? 0)); add(statFollowers, 'span', '粉丝');
  const statFollowing = add(stats, 'div'); statFollowing.className = 'profile-stat';
  add(statFollowing, 'strong', String(profile.followingCount ?? 0)); add(statFollowing, 'span', '关注');

  const actions = add(box, 'div');
  actions.className = 'btn-row';
  if (profile.uid === currentUser.uid) {
    const mine = add(actions, 'a', '编辑个人资料与头像');
    mine.href = '/profile.html';
    mine.className = 'btn btn-primary';
    const bm = add(actions, 'a', '我的收藏');
    bm.href = '/feed.html?scope=bookmarks';
    bm.className = 'btn';
  } else {
    let isFollowing = Boolean(profile.following);
    const followBtn = add(actions, 'button', isFollowing ? '已关注' : '+ 关注');
    followBtn.type = 'button';
    followBtn.className = isFollowing ? 'btn' : 'btn-primary';
    followBtn.setAttribute('aria-pressed', String(isFollowing));
    followBtn.addEventListener('click', () => attempt(followBtn, async () => {
      const res = await fetch('/api/feed/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
        body: JSON.stringify({ uid: profile.uid, following: !isFollowing }),
      });
      const json = await res.json();
      if (!res.ok) throw Error(json.error || '操作失败');
      isFollowing = json.following;
      followersNum.textContent = String(json.followersCount);
      followBtn.textContent = isFollowing ? '已关注' : '+ 关注';
      followBtn.className = isFollowing ? 'btn' : 'btn-primary';
      followBtn.setAttribute('aria-pressed', String(isFollowing));
      window.SJD?.notify(isFollowing ? '已关注 ' + profile.nickname + '。' : '已取消关注。', 'success');
    }));

    const friendLabels = { friends: '已是好友 · 去私聊', outgoing: '已发送好友申请', incoming: '接受好友申请', none: '添加好友' };
    if (profile.friendState === 'friends') {
      const chatLink = add(actions, 'a', friendLabels.friends);
      chatLink.href = '/friends.html';
      chatLink.className = 'btn';
    } else if (profile.friendState === 'outgoing') {
      const tag = add(actions, 'span', friendLabels.outgoing);
      tag.className = 'badge';
      tag.dataset.tone = 'warn';
    } else {
      btn(actions, friendLabels[profile.friendState] || '添加好友', async () => {
        await friendAction(profile.friendState === 'incoming' ? 'accept' : 'request', profile.uid);
        await renderProfile(currentUser);
      }, { cls: 'btn', okMessage: profile.friendState === 'incoming' ? '已成为好友！' : '好友申请已发送。' });
    }
  }

  // 加载 TA 创建的专栏
  const colSec = byId('member-columns-section');
  const colGrid = byId('member-columns-grid');
  if (colSec && colGrid) {
    const colRes = await fetch('/api/columns?author=' + encodeURIComponent(profile.uid), { cache: 'no-store' });
    const colData = colRes.ok ? await colRes.json() : { columns: [] };
    const cols = colData.columns || [];
    colSec.hidden = !cols.length;
    if (cols.length) {
      byId('member-columns-badge').textContent = String(cols.length);
      colGrid.replaceChildren();
      for (const c of cols) {
        const card = add(colGrid, 'article');
        card.className = 'panel column-card';
        const coverLink = add(card, 'a');
        coverLink.href = '/column.html?id=' + c.id;
        const cov = add(coverLink, 'div');
        cov.className = 'column-cover';
        if (c.hasCover) {
          const img = add(cov, 'img');
          img.src = '/api/columns/cover?id=' + c.id;
          img.alt = c.title;
          img.loading = 'lazy';
        } else {
          add(cov, 'span', c.title).className = 'cover-fallback';
        }
        add(cov, 'span', c.articleCount + ' 篇').className = 'cover-count';
        const body = add(card, 'div');
        body.className = 'column-card-body';
        const h3 = add(body, 'h3');
        add(h3, 'a', c.title).href = '/column.html?id=' + c.id;
        if (c.description) add(body, 'p', c.description).className = 'column-desc';
      }
    }
  }

  // 加载 TA 发布的动态
  const postsList = byId('member-posts-list');
  const postsBadge = byId('member-posts-badge');
  if (postsList) {
    postsList.replaceChildren();
    const res = await fetch('/api/feed?author=' + encodeURIComponent(profile.uid), { cache: 'no-store' });
    const data = res.ok ? await res.json() : { posts: [] };
    const posts = data.posts || [];
    if (postsBadge) postsBadge.textContent = String(posts.length);
    if (!posts.length) {
      const empty = add(postsList, 'div');
      empty.className = 'panel feed-empty';
      add(empty, 'strong', '暂无可见动态');
      add(empty, 'span', profile.uid === currentUser.uid ? '去社区发布你的第一条动态吧！' : '该用户暂未发布公开动态。');
      return;
    }
    for (const p of posts) {
      const card = add(postsList, 'article');
      card.className = 'panel feed-card';
      const head = add(card, 'div');
      head.className = 'feed-card-head';
      head.append(avatarEl(profile));
      const meta = add(head, 'div');
      meta.className = 'feed-meta';
      const r = add(meta, 'div');
      r.className = 'feed-author-row';
      add(r, 'strong', profile.nickname).className = 'feed-author';
      if (p.scope === 'friends') add(r, 'span', '朋友圈').className = 'feed-scope-pill';
      const t = add(r, 'a', '· ' + new Date(p.posted).toLocaleString('zh-CN'));
      t.href = '/post.html?id=' + p.id;
      t.className = 'feed-time';

      const bodyWrap = add(card, 'div');
      bodyWrap.className = 'feed-body-wrap';
      if (p.body) {
        const copyEl = add(bodyWrap, 'p', p.body);
        copyEl.className = 'feed-copy' + (p.body.length > 220 ? ' is-clamped' : '');
      }
      if (p.images?.length) {
        const gal = add(bodyWrap, 'div');
        gal.className = 'feed-gallery';
        gal.dataset.count = String(Math.min(9, p.images.length));
        for (const src of p.images) {
          const img = add(gal, 'img');
          img.src = src;
          img.alt = '动态配图';
          img.loading = 'lazy';
          img.className = 'feed-image';
          img.onclick = () => location.assign('/post.html?id=' + p.id);
        }
      }
      const foot = add(bodyWrap, 'div');
      foot.className = 'feed-actions';
      add(foot, 'span', '赞 ' + p.likes + ' · 评论 ' + p.comments).className = 'muted mono';
      const detail = add(foot, 'a', '查看详情与评论 →');
      detail.href = '/post.html?id=' + p.id;
      detail.className = 'feed-action';
      detail.style.marginLeft = 'auto';
    }
  }
}

// ---------- 初始化 ----------
async function init() {
  const response = await fetch('/api/platform/session', { cache: 'no-store' });
  const { user } = await response.json();
  window.SJD?.renderUserChip?.(user);
  if (!user) {
    byId('community-login').hidden = false;
    return;
  }
  me = user;
  byId('community-content').hidden = false;

  if (mode === 'team') await renderTeam();
  if (mode === 'recruitment') {
    await renderRecruitment();
    byId('recruitment-search')?.addEventListener('input', e => renderRecruitmentCards(e.target.value));
    byId('recruitment-refresh')?.addEventListener('click', e => attempt(e.currentTarget, renderRecruitment, '招募列表已刷新。'));
  }
  if (mode === 'profile') await renderProfile(user);
  if (mode === 'friends') {
    await renderFriends();
    byId('friend-request').addEventListener('submit', e => {
      e.preventDefault();
      if (!e.currentTarget.reportValidity()) return;
      const input = e.currentTarget.elements.uid;
      attempt(e.submitter, async () => {
        await friendAction('request', input.value.trim());
        input.value = '';
        await renderFriends();
      }, '好友申请已发送。');
    });

    const dmForm = byId('dm-form');
    const dmInput = dmForm.elements.body;
    const dmCount = byId('dm-count');
    const updateCount = () => { if (dmCount) dmCount.textContent = dmInput.value.length + ' / 1000'; };
    dmInput.addEventListener('input', updateCount);
    dmInput.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        dmForm.requestSubmit();
      }
    });
    updateCount();

    dmForm.addEventListener('submit', e => {
      e.preventDefault();
      if (!peer || !dmInput.value.trim()) return;
      attempt(e.submitter, async () => {
        await request('messages', { uid: peer.uid, body: dmInput.value });
        dmInput.value = '';
        updateCount();
        await loadMessages();
        dmInput.focus();
      });
    });

    byId('dm-older').addEventListener('click', e => attempt(e.currentTarget, () => loadMessages(true)));
    setInterval(() => {
      if (!document.hidden && !pagingHistory) {
        (async () => {
          if (peer) await loadMessages();
          await renderFriends();
        })().catch(() => {});
      }
    }, 5000);
  }
}

init().catch(error => setStatus(error.message, 'error'));
