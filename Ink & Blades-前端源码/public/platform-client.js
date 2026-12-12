'use strict';

// 平台账号（登录/注册/退出）、报名交互、聊天室（按日分组、气泡区分自己与他人、Ctrl+Enter 发送、未读回底按钮）
const platformForm = document.querySelector('#platform-form');
const platformStatus = document.querySelector('#platform-status');
const platformUser = document.querySelector('#platform-user');
const signupForm = document.querySelector('#signup-form');
const chatForm = document.querySelector('#chat-form');
const chatList = document.querySelector('#chat-list');
const chatScroll = document.querySelector('#chat-scroll');
const chatStatus = document.querySelector('#chat-status');
const chatJump = document.querySelector('#chat-jump');
const chatEmpty = document.querySelector('#chat-empty');
const chatGuest = document.querySelector('#chat-guest');
const chatCount = document.querySelector('#chat-count');
const chatOnline = document.querySelector('#chat-online');

const ROLE_LABELS = { member: '已注册用户', player: '参赛选手', judge: '赛事评委', admin: '主办方' };
const REG_START = Date.parse('2026-12-03T00:00:00+08:00');
const REG_END = Date.parse('2026-12-07T00:00:00+08:00');

let member = null;
let chatLastId = null;
let chatLoaded = false;

function setStatus(el, text, tone = 'info') {
  if (!el) return;
  el.textContent = text || '';
  if (text) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

async function platformRequest(path, data) {
  const response = await fetch(path, data === undefined ? { cache: 'no-store' } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '请求失败，请稍后重试。');
  return result;
}

// ---------- 首页：报名窗口倒计时 ----------
function updateRegWindow() {
  const badge = document.querySelector('#reg-phase-badge');
  const cd = document.querySelector('#reg-countdown');
  if (!badge || !cd) return;
  const now = Date.now();
  const fmt = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return (d ? d + ' 天 ' : '') + [h, m, sec].map(v => String(v).padStart(2, '0')).join(':');
  };
  if (now < REG_START) {
    badge.textContent = '即将开放';
    badge.dataset.tone = 'warn';
    cd.textContent = '距离开放报名还有 ' + fmt(REG_START - now);
  } else if (now < REG_END) {
    badge.textContent = '报名进行中';
    badge.dataset.tone = 'ok';
    cd.textContent = '距离报名截止剩余 ' + fmt(REG_END - now);
  } else {
    badge.textContent = '报名已截止';
    badge.dataset.tone = 'muted';
    cd.textContent = '2026 年 12 月 7 日 24:00 已截止';
  }
}
if (document.querySelector('#reg-window')) {
  updateRegWindow();
  setInterval(updateRegWindow, 1000);
}

// ---------- 首页：流程步骤条 ----------
function updateSteps(state) {
  const steps = document.querySelector('#onboard-steps');
  if (!steps) return;
  const set = (key, val) => {
    const el = steps.querySelector(`[data-step="${key}"]`);
    if (el) el.dataset.state = val;
  };
  if (!member) {
    set('auth', 'current'); set('signup', 'pending'); set('play', 'pending');
    return;
  }
  set('auth', 'done');
  if (member.role === 'admin' || member.role === 'judge') {
    set('signup', 'done'); set('play', 'current');
    return;
  }
  const reg = state?.registration;
  if (!reg) {
    set('signup', state?.phase === 'open' ? 'current' : 'pending');
    set('play', 'pending');
  } else if (reg.status !== 'rejected') {
    set('signup', 'done'); set('play', 'current');
  } else {
    set('signup', 'done'); set('play', 'pending');
  }
}

// ---------- 首页：登录 / 注册切换 ----------
function getAuthMode() {
  return platformForm?.querySelector('input[name="mode"]:checked')?.value || 'login';
}

function selectAuthMode() {
  if (!platformForm) return;
  const register = getAuthMode() === 'register';
  const nameInput = platformForm.elements.nickname;
  const nameField = document.querySelector('#nickname-field');
  const submit = document.querySelector('#auth-submit');
  nameInput.required = register;
  nameInput.disabled = !register;
  if (nameField) nameField.hidden = !register;
  platformForm.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  if (submit) submit.textContent = register ? '注册并登录' : '登录';
  setStatus(platformStatus, '');
}

if (platformForm) {
  platformForm.querySelectorAll('input[name="mode"]').forEach(r => r.addEventListener('change', selectAuthMode));
  selectAuthMode();
  const rememberedQQ = localStorage.getItem('sjd-remembered-qq');
  if (rememberedQQ) {
    platformForm.elements.qq.value = rememberedQQ;
    platformForm.elements.remember.checked = true;
  }
  platformForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!platformForm.reportValidity()) return;
    const mode = getAuthMode();
    const data = Object.fromEntries(new FormData(platformForm));
    const button = document.querySelector('#auth-submit');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    setStatus(platformStatus, '');
    try {
      await platformRequest('/api/platform/' + mode, { ...data, remember: data.remember === 'on' });
      if (data.remember === 'on') localStorage.setItem('sjd-remembered-qq', data.qq);
      else localStorage.removeItem('sjd-remembered-qq');
      platformForm.elements.password.value = '';
      window.SJD?.notify(mode === 'register' ? '注册成功，已自动登录。' : '登录成功。', 'success');
      if (new URLSearchParams(location.search).get('next') === 'review') {
        location.assign('/review/');
        return;
      }
      await loadPlatform();
    } catch (error) {
      setStatus(platformStatus, error.message, 'error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
}

document.querySelector('#platform-logout')?.addEventListener('click', async () => {
  try {
    await platformRequest('/api/platform/logout', {});
    window.SJD?.notify('已退出登录。', 'info');
    location.reload();
  } catch (error) {
    setStatus(platformStatus, error.message, 'error');
  }
});

// ---------- 首页：报名表单 ----------
function updateTeamFields() {
  if (!signupForm) return;
  const team = signupForm.querySelector('input[name="team"]:checked')?.value || '单人';
  const count = ['单人', '双人', '三人'].indexOf(team);
  const box = document.querySelector('#teammates-box');
  if (box) box.hidden = count === 0;
}

if (signupForm) {
  signupForm.querySelectorAll('input[name="team"]').forEach(r => r.addEventListener('change', updateTeamFields));
  updateTeamFields();
  signupForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!signupForm.reportValidity()) return;
    const button = document.querySelector('#signup-submit');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    setStatus(document.querySelector('#signup-status'), '');
    try {
      const data = Object.fromEntries(new FormData(signupForm));
      data.matching = Boolean(signupForm.elements.matching?.checked);
      await platformRequest('/api/registration', data);
      window.SJD?.notify('报名信息已保存。', 'success');
      await refreshSignup();
    } catch (error) {
      setStatus(document.querySelector('#signup-status'), error.message, 'error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
}

const cancelSignupButton=document.querySelector('#cancel-signup');
let cancellableRegistration=null;
cancelSignupButton?.addEventListener('click',async ()=>{
  const id=cancellableRegistration;
  if(!id)return;
  cancelSignupButton.disabled=true;
  try{
    if(!await window.SJD.confirmAction({title:'取消报名',message:'取消后，你可以接受其他队伍的邀请，或在报名期内重新报名。',okText:'确认取消',danger:true}))return;
    await platformRequest('/api/registration',{action:'cancel',id});
    signupForm.reset();
    delete signupForm.dataset.loaded;
    updateTeamFields();
    await refreshSignup();
    window.SJD?.notify('报名已取消，可以请队长重新发送邀请。','success');
  }catch(error){
    setStatus(document.querySelector('#signup-status'),error.message,'error');
  }finally{cancelSignupButton.disabled=false;}
});

async function refreshSignup() {
  const statusEl = document.querySelector('#signup-status');
  const badge = document.querySelector('#signup-badge');
  const receipt = document.querySelector('#signup-receipt');
  if (!signupForm || !statusEl) return;

  const state = await platformRequest('/api/registration');
  cancellableRegistration=state.canCancel ? state.registration?.id : null;
  if(cancelSignupButton)cancelSignupButton.hidden=!cancellableRegistration;
  updateSteps(state);

  const isStaff = member && (member.role === 'admin' || member.role === 'judge');
  const enabled = Boolean(member && !isStaff && state.editable);
  const submit = document.querySelector('#signup-submit');
  if(submit)submit.textContent=state.registration?'保存报名修改':'提交报名';
  if(enabled&&state.registration&&!signupForm.dataset.loaded){
    const existing=state.registration;
    for(const input of signupForm.querySelectorAll('input[name="team"], input[name="operator"]')){
      input.checked=input.value===(input.name==='team'?existing.team:existing.operator);
    }
    if(signupForm.elements.teamName)signupForm.elements.teamName.value=state.team?.name??'';
    if(state.team)signupForm.elements.matching.checked=state.team.matching;
    updateTeamFields();
    signupForm.dataset.loaded='true';
  }
  signupForm.hidden = !enabled;

  if (state.registration) {
    const map = {
      pending: ['已报名', 'ok', ['开赛后可进入工作台。']],
      approved: ['已报名', 'ok', ['开赛后可进入工作台。']],
      rejected: ['报名已关闭', 'danger', ['如需核实报名状态，请联系主办。']],
    };
    const [label, tone, tips] = map[state.registration.status] || ['已提交', 'info', []];
    if (badge) { badge.textContent = label; badge.dataset.tone = tone; }
    if (receipt) {
      receipt.hidden = false;
      document.querySelector('#receipt-id').textContent = '#' + state.registration.id;
      const rb = document.querySelector('#receipt-badge');
      rb.textContent = label;
      rb.dataset.tone = tone;
      const ol = document.querySelector('#receipt-next');
      ol.replaceChildren(...tips.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
      if(state.team){
        const row=document.createElement('li'), link=document.createElement('a');
        link.href='/team.html';
        link.textContent=state.team.name+(state.team.matching?' · 匹配中':' · 查看队伍');
        row.append(link);
        ol.append(row);
      }
    }
    setStatus(statusEl, '');
    return;
  }

  if (receipt) receipt.hidden = true;
  if (!member) {
    if (badge) { badge.textContent = '需先登录'; badge.dataset.tone = 'muted'; }
    setStatus(statusEl, '请先在上方登录或注册平台账号，随后即可填写报名信息。');
  } else if (isStaff) {
    if (badge) { badge.textContent = ROLE_LABELS[member.role]; badge.dataset.tone = 'info'; }
    setStatus(statusEl, '主办和评委账号不参与选手报名，可直接进入赛事工作台。');
  } else if (state.phase === 'upcoming') {
    if (badge) { badge.textContent = '尚未开放'; badge.dataset.tone = 'warn'; }
    setStatus(statusEl, '2026 年 12 月 3 日 00:00（北京时间）开放报名，届时刷新即可提交。', 'warn');
  } else if (state.phase === 'closed') {
    if (badge) { badge.textContent = '已截止'; badge.dataset.tone = 'muted'; }
    setStatus(statusEl, '本次赛事报名已截止。');
  } else {
    if (badge) { badge.textContent = '开放中'; badge.dataset.tone = 'ok'; }
    setStatus(statusEl, '');
  }
}

const profileCard = document.querySelector('#profile-card');
const profileForm = document.querySelector('#profile-form');
const profileStatus = document.querySelector('#profile-status');
const nicknameForm = document.querySelector('#nickname-form');
const nicknameStatus = document.querySelector('#nickname-status');
const avatarFile = document.querySelector('#avatar-file');
const avatarPreview = document.querySelector('#avatar-preview');
const avatarFileName = document.querySelector('#avatar-file-name');
let previewUrl = '';

function avatarFor(account) {
  if (account.hasAvatar && account.uid) {
    const image = document.createElement('img');
    image.className = 'account-avatar';
    image.src = window.SJD?.avatarUrl ? window.SJD.avatarUrl(account.uid) : '/api/platform/avatar/' + account.uid;
    image.alt = '';
    return image;
  }
  const initial = document.createElement('span');
  initial.className = 'account-avatar';
  initial.setAttribute('aria-hidden', 'true');
  initial.textContent = Array.from(account.nickname || 'D')[0];
  return initial;
}

avatarFile?.addEventListener('change', () => {
  const file = avatarFile.files[0];
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
  if (!file) {
    if (avatarPreview) avatarPreview.textContent = '预览';
    if (avatarFileName) avatarFileName.textContent = '点击选择图片文件';
    return;
  }
  if (avatarFileName) avatarFileName.textContent = file.name + '（' + (file.size / 1024).toFixed(0) + ' KB）';
  if (avatarPreview) {
    previewUrl = URL.createObjectURL(file);
    const img = document.createElement('img');
    img.src = previewUrl;
    img.alt = '新头像预览';
    avatarPreview.replaceChildren(img);
  }
});

profileForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const file = avatarFile?.files[0];
  if (!file) return;
  const button = document.querySelector('#avatar-submit') || profileForm.querySelector('button');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  setStatus(profileStatus, '');
  try {
    if (file.size > 12 * 1024 * 1024) throw new Error('请选择 12 MB 以内的图片。');
    const image = await createImageBitmap(file);
    const size = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    canvas.getContext('2d').drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 128, 128);
    image.close();
    await platformRequest('/api/platform/avatar', { avatar: canvas.toDataURL('image/png').split(',')[1] });
    window.SJD?.bumpAvatar?.();
    await loadPlatform();
    profileForm.reset();
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
    if (avatarPreview) avatarPreview.textContent = '预览';
    if (avatarFileName) avatarFileName.textContent = '点击选择图片文件';
    window.SJD?.notify('头像已更新。', 'success');
    setStatus(profileStatus, '头像已保存并同步至全站。', 'success');
  } catch (error) {
    setStatus(profileStatus, error.message, 'error');
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
});

nicknameForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const button = nicknameForm.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await platformRequest('/api/platform/nickname', { nickname: nicknameForm.elements.nickname.value });
    await loadPlatform();
    setStatus(nicknameStatus, '昵称已更新。', 'success');
  } catch (error) {
    setStatus(nicknameStatus, error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

// ---------- 平台会话加载 ----------
async function loadPlatform() {
  ({ user: member } = await platformRequest('/api/platform/session'));
  window.SJD?.renderUserChip(member);
  if (profileCard) {
    profileCard.hidden = !member;
    document.querySelector('#profile-guest').hidden = Boolean(member);
    if (member) {
      document.querySelector('#profile-avatar').replaceChildren(avatarFor(member));
      document.querySelector('#profile-name').textContent = member.nickname;
      if (nicknameForm) nicknameForm.elements.nickname.value = member.nickname;
      document.querySelector('#profile-meta').textContent = 'Lv' + member.level + ' · UID ' + member.uid;
      const roleEl = document.querySelector('#profile-role');
      if (roleEl) {
        roleEl.textContent = ROLE_LABELS[member.role] || member.role;
        roleEl.dataset.tone = member.role === 'member' ? 'muted' : 'ok';
      }
      const copyUid = document.querySelector('#profile-copy-uid');
      if (copyUid && member.uid) {
        copyUid.dataset.copy = String(member.uid);
        copyUid.hidden = false;
      }
      const ws = document.querySelector('#profile-ws');
      if (ws) ws.hidden = member.role === 'member';
      const maxLv = member.level === 99;
      const pct = maxLv ? 100 : (member.xp % 100);
      const lvLabel = document.querySelector('#profile-level-label');
      if (lvLabel) lvLabel.textContent = 'Lv' + member.level + (maxLv ? ' · MAX' : ' → Lv' + (member.level + 1));
      document.querySelector('#profile-exp').textContent = maxLv ? '已达到最高等级' : pct + ' / 100 XP（累计 ' + member.xp + ' XP）';
      const fill = document.querySelector('#profile-xp-fill');
      if (fill) fill.style.width = pct + '%';
      const myPosts = document.querySelector('#profile-my-posts');
      if (myPosts && member.uid) myPosts.href = '/member.html?uid=' + encodeURIComponent(member.uid);
      fetch('/api/community/profile?uid=' + encodeURIComponent(member.uid), { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (!data?.profile) return;
          const p = data.profile;
          const set = (id, v) => { const el = document.querySelector(id); if (el) el.textContent = String(v ?? 0); };
          set('#stat-posts', p.postsCount);
          set('#stat-followers', p.followersCount);
          set('#stat-following', p.followingCount);
          set('#stat-bookmarks', p.bookmarksCount);
        }).catch(() => {});
    }
  }

  if (platformForm) {
    platformForm.hidden = Boolean(member);
    const lead = document.querySelector('#auth-lead');
    if (lead) lead.hidden = Boolean(member);
  }
  if (platformUser) {
    platformUser.hidden = !member;
    if (member) {
      const av = document.querySelector('#user-avatar');
      if (member.hasAvatar && member.uid) {
        const img = document.createElement('img');
        img.src = window.SJD?.avatarUrl ? window.SJD.avatarUrl(member.uid) : '/api/platform/avatar/' + member.uid;
        img.alt = '';
        av.replaceChildren(img);
      } else {
        av.textContent = Array.from(member.nickname || 'D')[0];
      }
      document.querySelector('#user-name').textContent = member.nickname;
      document.querySelector('#user-meta').textContent = 'Lv' + member.level + ' · UID ' + member.uid + ' · QQ ' + member.qq;
      const roleBadge = document.querySelector('#user-role-badge');
      roleBadge.textContent = ROLE_LABELS[member.role] || member.role;
      roleBadge.dataset.tone = member.role === 'member' ? 'muted' : 'ok';
      const ws = document.querySelector('#enter-workstation');
      if (ws) ws.hidden = member.role === 'member';
      setStatus(platformStatus, '');
    }
  }
  if (signupForm) await refreshSignup();
  if (chatForm) {
    chatForm.hidden = !member;
    if (chatGuest) chatGuest.hidden = Boolean(member);
    if (chatOnline) {
      chatOnline.textContent = member ? '已连接 · ' + member.nickname : '未登录';
      chatOnline.dataset.tone = member ? 'ok' : 'muted';
    }
    if (member) {
      setStatus(chatStatus, '');
      await refreshChat();
    } else {
      chatList.replaceChildren();
      if (chatEmpty) chatEmpty.hidden = false;
    }
  }
}

// ---------- 聊天室 ----------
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

let chatPeople = [];

function insertChatMention(nickname, replaceAt = false) {
  if (!member || !chatForm) return;
  const input = chatForm.elements.body;
  const end = input.selectionEnd;
  const start = input.selectionStart;
  const from = replaceAt && start === end && input.value[start - 1] === '@' ? start - 1 : start;
  const mention = '@' + nickname + ' ';
  if (input.value.length - (end - from) + mention.length > input.maxLength) {
    setStatus(chatStatus, '消息已接近字数上限，无法插入提及。', 'error');
    return;
  }
  input.focus();
  input.setRangeText(mention, from, end, 'end');
  input.dispatchEvent(new Event('input'));
}

function bindChatAvatar(avatar, nickname) {
  if (avatar instanceof HTMLImageElement) avatar.draggable = false;
  let timer;
  let origin;
  let handled = false;
  const cancel = () => clearTimeout(timer);
  avatar.addEventListener('contextmenu', event => {
    if (!member) return;
    event.preventDefault();
    cancel();
    if (!handled) insertChatMention(nickname);
    handled = false;
  });
  avatar.addEventListener('pointerdown', event => {
    cancel();
    handled = false;
    if (!member || event.pointerType === 'mouse' || !event.isPrimary) return;
    origin = event;
    timer = setTimeout(() => {
      handled = true;
      insertChatMention(nickname);
    }, 500);
  });
  avatar.addEventListener('pointermove', event => {
    if (origin && Math.hypot(event.clientX-origin.clientX, event.clientY-origin.clientY) > 10) cancel();
  });
  for (const event of ['pointerup','pointercancel','pointerleave']) avatar.addEventListener(event, cancel);
}

async function refreshChat() {
  if (!chatList || !chatScroll) return;
  const { messages } = await platformRequest('/api/platform/chat');
  chatPeople = [...new Set([...messages].reverse().map(message => message.nickname))];
  const latest = messages.at(-1)?.id ?? null;
  if (chatLoaded && latest === chatLastId) return;
  const atBottom = chatScroll.scrollHeight - chatScroll.clientHeight - chatScroll.scrollTop < 72;
  const hadMessages = chatLastId !== null;
  chatLastId = latest;
  chatLoaded = true;

  if (chatEmpty) chatEmpty.hidden = messages.length > 0;
  const nodes = [];
  let prevDay = '';
  for (const m of messages) {
    const day = formatDay(m.posted);
    if (day !== prevDay) {
      prevDay = day;
      const sep = document.createElement('li');
      sep.className = 'chat-day';
      sep.textContent = day;
      nodes.push(sep);
    }
    const li = document.createElement('li');
    li.className = 'msg' + (member && m.nickname === member.nickname ? ' is-self' : '');
    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const who = document.createElement('strong');
    who.textContent = m.nickname;
    if(m.uid){const link=document.createElement('a');link.href='/member.html?uid='+encodeURIComponent(m.uid);link.textContent=m.nickname;who.replaceChildren(link);}
    const lvTag = document.createElement('span');
    lvTag.className = 'lv-tag';
    lvTag.textContent = 'Lv' + m.level;
    const uidTag = document.createElement('span');
    uidTag.className = 'uid-tag';
    uidTag.textContent = '#' + m.uid;
    const when = document.createElement('time');
    when.textContent = formatTime(m.posted);
    const avatar = avatarFor(m);
    avatar.classList.add('chat-mention-avatar');
    bindChatAvatar(avatar, m.nickname);
    meta.append(avatar, who, lvTag, uidTag, when);
    const body = document.createElement('p');
    body.className = 'msg-body';
    body.textContent = m.body;
    li.append(meta, body);
    nodes.push(li);
  }
  chatList.replaceChildren(...nodes);
  if (atBottom || !hadMessages) {
    chatScroll.scrollTop = chatScroll.scrollHeight;
    if (chatJump) chatJump.hidden = true;
  } else if (chatJump) {
    chatJump.hidden = false;
  }
}

if (chatForm) {
  const textarea = chatForm.elements.body;
  const mentionButton = document.querySelector('#chat-mention');
  const picker = document.querySelector('#chat-mention-picker');
  const togglePicker = (open, focus = false) => {
    if (!picker || !mentionButton) return;
    picker.hidden = !open;
    mentionButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    picker.replaceChildren(new Option('选择昵称', ''), ...[...new Set(['貂蝉', ...chatPeople])]
      .map(name => new Option(name, name)));
    if (focus) picker.focus();
  };
  mentionButton?.addEventListener('click', () => togglePicker(picker.hidden, true));
  picker?.addEventListener('change', () => {
    if (picker.value) insertChatMention(picker.value, true);
    togglePicker(false);
  });
  picker?.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      togglePicker(false);
      textarea.focus();
    }
  });
  const updateCount = () => {
    if (chatCount) chatCount.textContent = textarea.value.length + ' / 500';
  };
  textarea.addEventListener('input', event => {
    updateCount();
    if (event.data === '@') togglePicker(true);
  });
  textarea.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });
  updateCount();

  chatScroll?.addEventListener('scroll', () => {
    const nearBottom = chatScroll.scrollHeight - chatScroll.clientHeight - chatScroll.scrollTop < 72;
    if (nearBottom && chatJump) chatJump.hidden = true;
  });
  chatJump?.addEventListener('click', () => {
    chatScroll.scrollTop = chatScroll.scrollHeight;
    chatJump.hidden = true;
  });

  chatForm.addEventListener('submit', async event => {
    event.preventDefault();
    const body = textarea.value.trim();
    if (!body) return;
    const button = chatForm.querySelector('button[type="submit"]');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      await platformRequest('/api/platform/chat', { body });
      chatForm.reset();
      togglePicker(false);
      updateCount();
      setStatus(chatStatus, '');
      await refreshChat();
      chatScroll.scrollTop = chatScroll.scrollHeight;
    } catch (error) {
      setStatus(chatStatus, error.message, 'error');
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      textarea.focus();
    }
  });
  setInterval(() => { if (member && !document.hidden) refreshChat().catch(() => {}); }, 5000);
}

if (signupForm) setInterval(() => { if (!document.hidden) refreshSignup().catch(() => {}); }, 60000);

loadPlatform().catch(error => {
  setStatus(platformStatus || chatStatus || profileStatus, error.message, 'error');
});
