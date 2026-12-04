'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const SAVED_KEY = 'sjd_qq_saved_accounts_v1';
  const THEME_KEY = 'sjd_qq_theme_v1';
  const SETTINGS_KEY = 'sjd_qq_settings_v1';

  const DEFAULT_SETTINGS = {
    themeMode: 'system', // 'system' | 'light' | 'dark'
    accent: '#0099ff',
    fontSize: 'normal',  // 'compact' | 'normal' | 'large'
    sendKey: 'enter',    // 'enter' | 'ctrl-enter'
    pollSec: 4,
    showTimeDivider: true,
    showLevelBadge: true,
    compactChat: false,
    titleUnread: true,
    soundEnabled: false,
    desktopNotif: false,
  };

  function loadSettings() {
    let parsed = {};
    try { parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch {}
    let legacyTheme = null;
    try { legacyTheme = localStorage.getItem(THEME_KEY); } catch {}
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    if (!parsed.themeMode && (legacyTheme === 'light' || legacyTheme === 'dark' || legacyTheme === 'system')) {
      merged.themeMode = legacyTheme;
    }
    return merged;
  }

  let settings = loadSettings();

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem(THEME_KEY, settings.themeMode);
    } catch {}
  }

  function resolveTheme(mode) {
    if (mode === 'dark' || mode === 'light') return mode;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function broadcastAppearance() {
    const frame = $('embed-frame');
    if (frame?.contentWindow) {
      try {
        frame.contentWindow.postMessage({
          type: 'sjd-appearance',
          themeMode: settings.themeMode,
          accent: settings.accent,
          fontSize: settings.fontSize,
        }, location.origin);
      } catch {}
    }
  }

  // ===================== 外观与主题管理（Stapxs 白天 / 黑夜 + 强调色） =====================
  function applyAppearance() {
    const resolved = resolveTheme(settings.themeMode);
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.compactChat = settings.compactChat ? '1' : '0';
    root.dataset.hideLv = settings.showLevelBadge ? '0' : '1';
    root.dataset.hideTime = settings.showTimeDivider ? '0' : '1';

    if (settings.accent) {
      root.style.setProperty('--user-accent', settings.accent);
      root.style.setProperty('--user-accent-dark', settings.accent);
    }
    if (settings.fontSize === 'large') root.style.fontSize = '17px';
    else if (settings.fontSize === 'compact') root.style.fontSize = '14.5px';
    else root.style.fontSize = '';

    const icon = resolved === 'dark' ? '☀️' : '🌙';
    if ($('theme-toggle-btn')) $('theme-toggle-btn').textContent = icon;
    if ($('login-theme-btn')) $('login-theme-btn').textContent = icon;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#16202c' : (settings.accent || '#0099ff'));

    const hint = document.querySelector('.qq-composer-hint');
    if (hint) {
      hint.textContent = settings.sendKey === 'ctrl-enter'
        ? 'Ctrl+Enter 发送 · Enter 换行'
        : 'Enter 发送 · Shift+Enter 换行';
    }

    saveSettings();
    broadcastAppearance();
  }

  function toggleTheme() {
    const cur = resolveTheme(settings.themeMode);
    settings.themeMode = cur === 'dark' ? 'light' : 'dark';
    applyAppearance();
    if (activeTab === 'settings') renderSettingsContent();
  }

  function playDingSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
      setTimeout(() => ctx.close().catch(() => {}), 400);
    } catch {}
  }

  applyAppearance();
  $('theme-toggle-btn').onclick = toggleTheme;
  $('login-theme-btn').onclick = toggleTheme;
  $('embed-frame')?.addEventListener('load', broadcastAppearance);
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => {
    if (settings.themeMode === 'system') applyAppearance();
  });

  const EVENT_ITEMS = [
    { key: 'announcements', label: '赛事公告', sub: '日程与通知', url: '/announcements.html' },
    { key: 'operators', label: '干员介绍', sub: '4 名干员', url: '/operators.html' },
    { key: 'signup', label: '比赛报名', sub: '单人 / 组队', url: '/signup.html' },
    { key: 'map', label: '比赛地图', sub: 'A1–K9', url: '/map.html' },
    { key: 'rules', label: '规则细则', sub: '完整规则', url: '/rules.html' },
    { key: 'people', label: '赛事人员', sub: '主办与评委', url: '/people.html' },
    { key: 'results', label: '赛事成绩', sub: '榜单与奖金', url: '/results.html' },
    { key: 'recruitment', label: '组队大厅', sub: '招募队友', url: '/recruitment.html' },
    { key: 'team', label: '我的队伍', sub: '队伍管理', url: '/team.html' },
  ];

  const SPACE_ITEMS = [
    { key: 'space-notif', label: '空间消息', sub: '赞 · 评论 · 关注', isNotif: true },
    { key: 'blog', label: '博客', sub: '公开动态广场', url: '/feed.html?scope=blog' },
    { key: 'friends', label: '朋友圈', sub: '好友可见动态', url: '/feed.html?scope=friends' },
    { key: 'bookmarks', label: '收藏', sub: '我收藏的帖子', url: '/feed.html?scope=bookmarks' },
    { key: 'following', label: '关注', sub: '关注人的动态', url: '/feed.html?scope=following' },
    { key: 'columns', label: '专栏', sub: '文集合集', url: '/columns.html' },
    { key: 'compose', label: '发布动态', sub: '写博客 / 朋友圈', url: '/compose.html' },
  ];

  let me = null;
  let authMode = 'login';
  let selectedSavedQq = '';
  let activeTab = 'messages';
  let activeConv = null; // { type: 'room' | 'group' | 'friend', id, name, uid, hasAvatar, memberCount, isOwner }
  let activeSubKey = null;
  let sjdExpanded = true;
  let pendingQuote = null; // { nickname, body }

  const isMobile = () => window.innerWidth < 768;

  function setQuote(nickname, body) {
    const clean = String(body || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    pendingQuote = { nickname: nickname || '用户', body: clean };
    $('quote-text').textContent = `引用 ${pendingQuote.nickname}：${pendingQuote.body}`;
    $('quote-bar').hidden = false;
    $('chat-input').focus();
  }

  function clearQuote() {
    pendingQuote = null;
    $('quote-bar').hidden = true;
    $('quote-text').textContent = '';
  }

  $('quote-clear').onclick = clearQuote;

  let roomCache = [];
  let groupsCache = [];
  let groupInvites = [];
  let friendsCache = [];
  let friendCategories = [];
  let pollTimer = null;
  let listTimer = null;
  let activeSettingKey = 'appearance';
  let lastUnreadTotal = -1;
  let contactSubTab = 'friends';
  let contactViewKey = null;
  const expandedCats = new Set(['default', 'owned', 'joined']);
  let groupAvatarBust = 0;
  let groupRemoveMode = false;
  let groupMembersExpanded = false;
  let spaceUnreadCount = 0;
  let friendNotifUnread = 0;
  let spaceNotifFilter = 'all';

  function toast(msg, isError = false) {
    const el = document.createElement('div');
    el.className = 'qq-toast' + (isError ? ' error' : '');
    el.textContent = msg;
    document.body.append(el);
    setTimeout(() => el.remove(), 2600);
  }

  async function api(url, { method, data, markRead = false } = {}) {
    const headers = {};
    if (data !== undefined || markRead) headers['X-SJD-Request'] = '1';
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method: method || (data !== undefined ? 'POST' : 'GET'),
      headers,
      body: data !== undefined ? JSON.stringify(data) : undefined,
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `请求失败 (${res.status})`);
    return json;
  }

  function avatarUrl(uid) {
    return '/api/platform/avatar/' + uid;
  }

  function groupAvatarUrl(groupId) {
    return '/api/groups/avatar?id=' + groupId + (groupAvatarBust ? '&v=' + groupAvatarBust : '');
  }

  function fillGroupAvatar(container, group) {
    container.replaceChildren();
    if (group?.hasAvatar && group?.id) {
      const img = document.createElement('img');
      img.src = groupAvatarUrl(group.id);
      img.alt = '';
      img.onerror = () => {
        container.textContent = Array.from(group.name || '群')[0];
      };
      container.append(img);
    } else {
      container.textContent = Array.from(group?.name || '群')[0];
    }
  }

  function fillAvatar(container, profile) {
    container.replaceChildren();
    if (profile?.hasAvatar && profile?.uid) {
      const img = document.createElement('img');
      img.src = avatarUrl(profile.uid);
      img.alt = '';
      img.onerror = () => {
        container.textContent = Array.from(profile.nickname || 'D')[0];
      };
      container.append(img);
    } else {
      container.textContent = Array.from(profile?.nickname || 'D')[0];
    }
  }

  function formatShortTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate()) return '昨天';
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatDividerTime(ts) {
    const d = new Date(ts);
    const now = new Date();
    const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return time;
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (d.getFullYear() === y.getFullYear() && d.getMonth() === y.getMonth() && d.getDate() === y.getDate()) return `昨天 ${time}`;
    return `${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
  }

  function getSavedAccounts() {
    try {
      const arr = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter(a => a && a.qq) : [];
    } catch {
      return [];
    }
  }

  function rememberAccount(user) {
    if (!user?.qq) return;
    const list = getSavedAccounts().filter(a => a.qq !== user.qq);
    list.unshift({
      qq: user.qq,
      nickname: user.nickname || user.qq,
      uid: user.uid,
      hasAvatar: Boolean(user.hasAvatar),
    });
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 4)));
    } catch {}
  }

  // ===================== P2 登录页逻辑 =====================
  function renderLoginScreen() {
    $('login-screen').hidden = false;
    $('app-shell').hidden = true;
    syncAuthModeUI();
    renderAvatarPicker();
  }

  function syncAuthModeUI() {
    const isReg = authMode === 'register';
    $('login-title').textContent = isReg ? '注册新账号' : '选择账号登录';
    $('toggle-auth-mode').textContent = isReg ? '返回登录' : '注册账号';
    $('toggle-auth-mode-foot').textContent = isReg ? '已有账号去登录' : '注册新账号';
    $('auth-nickname').hidden = !isReg;
    $('auth-submit').textContent = isReg ? '注册并登录' : '登录';
    $('avatar-picker').hidden = isReg;
    $('auth-error').hidden = true;
  }

  function renderAvatarPicker() {
    const box = $('avatar-picker');
    box.replaceChildren();
    const saved = getSavedAccounts();
    if (!selectedSavedQq && saved.length) {
      selectedSavedQq = saved[0].qq;
      $('auth-qq').value = selectedSavedQq;
    }

    for (const acc of saved.slice(0, 3)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qq-pick-item' + (selectedSavedQq === acc.qq ? ' is-selected' : '');
      const circle = document.createElement('span');
      circle.className = 'qq-pick-circle';
      fillAvatar(circle, acc);
      const check = document.createElement('span');
      check.className = 'qq-pick-check';
      check.textContent = '✓';
      const name = document.createElement('span');
      name.className = 'qq-pick-name';
      name.textContent = acc.nickname;
      btn.append(circle, check, name);
      btn.onclick = () => {
        selectedSavedQq = acc.qq;
        $('auth-qq').value = acc.qq;
        renderAvatarPicker();
        $('auth-password').focus();
      };
      box.append(btn);
    }

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'qq-pick-item qq-pick-add' + (!selectedSavedQq ? ' is-selected' : '');
    const addCircle = document.createElement('span');
    addCircle.className = 'qq-pick-circle';
    addCircle.textContent = '+';
    const addName = document.createElement('span');
    addName.className = 'qq-pick-name';
    addName.textContent = saved.length ? '其他账号' : '输入 QQ 登录';
    addBtn.append(addCircle, addName);
    addBtn.onclick = () => {
      selectedSavedQq = '';
      $('auth-qq').value = '';
      renderAvatarPicker();
      $('auth-qq').focus();
    };
    box.append(addBtn);
  }

  $('toggle-auth-mode').onclick = () => {
    authMode = authMode === 'login' ? 'register' : 'login';
    syncAuthModeUI();
  };
  $('toggle-auth-mode-foot').onclick = () => {
    authMode = authMode === 'login' ? 'register' : 'login';
    syncAuthModeUI();
  };

  $('qq-auth-form').onsubmit = async e => {
    e.preventDefault();
    const errEl = $('auth-error');
    errEl.hidden = true;
    const qq = $('auth-qq').value.trim();
    const password = $('auth-password').value;
    const nickname = $('auth-nickname').value.trim();
    const remember = $('auth-remember').checked;

    if (!/^[1-9][0-9]{4,19}$/.test(qq)) {
      errEl.textContent = '请输入 5–20 位有效 QQ 号（不能以 0 开头）。';
      errEl.hidden = false;
      return;
    }
    if (password.length < 8) {
      errEl.textContent = '密码长度须为 8–128 位。';
      errEl.hidden = false;
      return;
    }
    if (authMode === 'register' && (!nickname || /^[0-9]+$/.test(nickname))) {
      errEl.textContent = '请输入 1–24 位有效昵称（不能为纯数字）。';
      errEl.hidden = false;
      return;
    }

    const btn = $('auth-submit');
    btn.disabled = true;
    try {
      const payload = authMode === 'register'
        ? { qq, password, nickname, remember }
        : { qq, password, remember };
      await api('/api/platform/' + authMode, { data: payload });
      const { user } = await api('/api/platform/session');
      if (user) {
        rememberAccount(user);
        enterApp(user);
      }
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  };

  function armPollTimer() {
    clearInterval(pollTimer);
    const ms = Math.max(2, Number(settings.pollSec) || 4) * 1000;
    pollTimer = setInterval(() => {
      if (document.hidden || activeTab !== 'messages' || !activeConv) return;
      loadActiveConversationMessages(false);
    }, ms);
  }

  // ===================== P1/P3/P4/P5 桌面端主窗口 =====================
  function enterApp(user) {
    me = user;
    $('login-screen').hidden = true;
    $('app-shell').hidden = false;

    fillAvatar($('top-me-avatar'), me);
    $('top-me-name').textContent = me.nickname;
    $('top-me-lv').textContent = 'Lv' + (me.level || 1);
    $('top-me-uid').textContent = me.uid ? `UID ${me.uid}` : '';

    switchRailTab('messages');
    refreshAllSidebarData();
    refreshNotificationBadge();

    clearInterval(listTimer);
    listTimer = setInterval(() => {
      if (document.hidden) return;
      refreshAllSidebarData();
      refreshNotificationBadge();
    }, 12000);
    armPollTimer();
  }

  $('top-me-btn').onclick = () => switchRailTab('profile');
  $('top-review-btn').onclick = () => switchRailTab('review');
  $('top-settings-btn').onclick = () => switchRailTab('settings');
  $('top-logout-btn').onclick = async () => {
    try {
      await api('/api/platform/logout', { data: {} });
    } catch {}
    clearInterval(listTimer);
    clearInterval(pollTimer);
    me = null;
    activeConv = null;
    document.title = 'Ink & Blades · 主页';
    renderLoginScreen();
  };

  // P3 图标栏切换
  for (const btn of document.querySelectorAll('.qq-rail-btn[data-tab]')) {
    btn.onclick = () => switchRailTab(btn.dataset.tab);
  }

  function hideAllMainPanes() {
    $('empty-stage').hidden = true;
    $('chat-pane').hidden = true;
    $('embed-pane').hidden = true;
    $('settings-pane').hidden = true;
    $('contact-detail-pane').hidden = true;
    closeGroupDrawer();
  }

  function switchRailTab(tab) {
    activeTab = tab;
    for (const btn of document.querySelectorAll('.qq-rail-btn[data-tab]')) {
      btn.classList.toggle('is-active', btn.dataset.tab === tab);
    }

    const body = $('qq-body');
    body.classList.remove('mobile-show-main');
    closeGroupDrawer();

    if (tab === 'profile' || tab === 'review') {
      body.classList.add('no-middle');
      $('qq-middle').hidden = true;
      const map = {
        profile: ['个人主页', '/profile.html'],
        review: ['赛事工作台', '/review/'],
      };
      const [title, url] = map[tab];
      openEmbed(title, url);
      return;
    }

    body.classList.remove('no-middle');
    $('qq-middle').hidden = false;
    $('msg-search-head').hidden = !(tab === 'messages' || tab === 'contacts');
    $('conv-search').placeholder = tab === 'contacts' ? '搜索好友昵称 / UID / 群聊' : '搜索聊天室、群聊、好友';

    if (tab === 'messages') {
      renderConversationList();
      if (activeConv) {
        hideAllMainPanes();
        $('chat-pane').hidden = false;
      } else {
        hideAllMainPanes();
        $('empty-stage').hidden = false;
      }
    } else if (tab === 'contacts') {
      renderContactsSidebar();
      if (!isMobile() && !contactViewKey) {
        hideAllMainPanes();
        $('empty-stage').hidden = false;
      }
    } else if (tab === 'events') {
      renderEventsSidebar();
      if (!isMobile() && (!activeSubKey || !activeSubKey.startsWith('ev:'))) {
        selectEventItem(EVENT_ITEMS[0]);
      }
    } else if (tab === 'space') {
      renderSpaceSidebar();
      if (!isMobile() && (!activeSubKey || !activeSubKey.startsWith('sp:'))) {
        selectSpaceItem(SPACE_ITEMS.find(x => x.key === 'blog') || SPACE_ITEMS[0]);
      }
    } else if (tab === 'settings') {
      renderSettingsSidebar();
      if (!isMobile()) openSettingsCategory(activeSettingKey);
    }
  }

  function withEmbedParam(url) {
    return url + (url.includes('?') ? '&' : '?') + 'embed=1';
  }

  function openEmbed(title, rawUrl) {
    hideAllMainPanes();
    $('embed-pane').hidden = false;
    $('other-events-pane').hidden = true;
    $('embed-frame').hidden = false;
    $('embed-title').textContent = title;
    $('embed-open-new').href = rawUrl;
    $('embed-open-new').hidden = false;
    const target = withEmbedParam(rawUrl);
    if ($('embed-frame').getAttribute('src') !== target) {
      $('embed-frame').src = target;
    }
  }

  // ===================== 赛事侧边栏（三角D行动 + 其他赛事） =====================
  function renderEventsSidebar() {
    const list = $('middle-list');
    list.replaceChildren();

    const header = document.createElement('div');
    header.className = 'qq-nav-section-title';
    header.textContent = '赛事中心';
    list.append(header);

    // 三角D行动分组
    const groupBtn = document.createElement('button');
    groupBtn.type = 'button';
    groupBtn.className = 'qq-nav-group-btn';
    const gLabel = document.createElement('span');
    gLabel.textContent = '三角D行动';
    const gChev = document.createElement('span');
    gChev.textContent = sjdExpanded ? '▾' : '▸';
    groupBtn.append(gLabel, gChev);
    groupBtn.onclick = () => {
      sjdExpanded = !sjdExpanded;
      renderEventsSidebar();
    };
    list.append(groupBtn);

    if (sjdExpanded) {
      const sub = document.createElement('div');
      sub.className = 'qq-nav-sublist';
      for (const item of EVENT_ITEMS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'qq-nav-item' + (activeSubKey === 'ev:' + item.key ? ' is-active' : '');
        const s1 = document.createElement('span');
        s1.textContent = item.label;
        const s2 = document.createElement('small');
        s2.textContent = item.sub;
        btn.append(s1, s2);
        btn.onclick = () => {
          selectEventItem(item);
          $('qq-body').classList.add('mobile-show-main');
        };
        sub.append(btn);
      }
      list.append(sub);
    }

    // 其他赛事分组
    const otherBtn = document.createElement('button');
    otherBtn.type = 'button';
    otherBtn.className = 'qq-nav-group-btn' + (activeSubKey === 'ev:other' ? ' is-active' : '');
    const oLabel = document.createElement('span');
    oLabel.textContent = '其他赛事';
    const oSub = document.createElement('small');
    oSub.textContent = '敬请期待';
    otherBtn.append(oLabel, oSub);
    otherBtn.onclick = () => {
      activeSubKey = 'ev:other';
      renderEventsSidebar();
      $('empty-stage').hidden = true;
      $('chat-pane').hidden = true;
      $('settings-pane').hidden = true;
      $('embed-pane').hidden = false;
      $('embed-title').textContent = '其他赛事';
      $('embed-open-new').hidden = true;
      $('embed-frame').hidden = true;
      $('other-events-pane').hidden = false;
      $('qq-body').classList.add('mobile-show-main');
    };
    list.append(otherBtn);
  }

  function selectEventItem(item) {
    activeSubKey = 'ev:' + item.key;
    renderEventsSidebar();
    openEmbed('三角D行动 · ' + item.label, item.url);
  }

  // ===================== 空间侧边栏（原社区 + 空间通知） =====================
  function renderSpaceSidebar() {
    const list = $('middle-list');
    list.replaceChildren();

    const header = document.createElement('div');
    header.className = 'qq-nav-section-title';
    header.textContent = '空间';
    list.append(header);

    for (const item of SPACE_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qq-nav-item' + (activeSubKey === 'sp:' + item.key ? ' is-active' : '');
      const s1 = document.createElement('span');
      s1.textContent = item.label;
      btn.append(s1);
      if (item.isNotif && spaceUnreadCount > 0) {
        const pill = document.createElement('span');
        pill.className = 'qq-unread-pill';
        pill.textContent = spaceUnreadCount > 99 ? '99+' : String(spaceUnreadCount);
        btn.append(pill);
      } else {
        const s2 = document.createElement('small');
        s2.textContent = item.sub;
        btn.append(s2);
      }
      btn.onclick = () => {
        selectSpaceItem(item);
        $('qq-body').classList.add('mobile-show-main');
      };
      list.append(btn);
    }
  }

  function selectSpaceItem(item) {
    activeSubKey = 'sp:' + item.key;
    renderSpaceSidebar();
    if (item.isNotif) {
      openSpaceNotificationsView();
      return;
    }
    openEmbed('空间 · ' + item.label, item.url);
  }

  async function openSpaceNotificationsView() {
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '空间消息（点赞 / 评论 / 关注）';

    const actions = $('contact-detail-actions');
    actions.replaceChildren();
    const filterWrap = document.createElement('div');
    filterWrap.className = 'qq-seg';
    for (const [val, lbl] of [['all', '全部'], ['unread', '仅未读']]) {
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.textContent = lbl;
      if (spaceNotifFilter === val) fb.classList.add('is-active');
      fb.onclick = () => { spaceNotifFilter = val; openSpaceNotificationsView(); };
      filterWrap.append(fb);
    }
    const readAllBtn = document.createElement('button');
    readAllBtn.type = 'button';
    readAllBtn.className = 'qq-icon-btn';
    readAllBtn.textContent = '全部已读';
    readAllBtn.onclick = async () => {
      try {
        await api('/api/feed/notifications/read', { data: { category: 'space' } });
        toast('已标为已读');
        await refreshNotificationBadge();
        openSpaceNotificationsView();
      } catch (err) { toast(err.message, true); }
    };
    actions.append(filterWrap, readAllBtn);

    const body = $('contact-detail-body');
    body.replaceChildren();
    const loading = document.createElement('div');
    loading.className = 'qq-time-sep';
    loading.textContent = '加载空间消息...';
    body.append(loading);

    try {
      const { notifications } = await api('/api/feed/notifications?category=space');
      const items = spaceNotifFilter === 'unread' ? (notifications || []).filter(n => !n.read) : (notifications || []);
      body.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'qq-profile-card';
        empty.innerHTML = '<p style="margin:0;text-align:center;color:var(--qq-muted)">暂无空间互动消息</p>';
        body.append(empty);
        return;
      }
      const KIND_TXT = { like: '赞了你的动态', comment: '评论了你的动态', reply: '回复了你的评论', follow: '关注了你' };
      for (const n of items) {
        const row = document.createElement('div');
        row.className = 'qq-notif-row is-clickable' + (n.read ? '' : ' is-unread');
        const av = document.createElement('div');
        av.className = 'qq-msg-avatar';
        fillAvatar(av, { uid: n.actorUid, nickname: n.actorNickname, hasAvatar: n.actorHasAvatar });
        const main = document.createElement('div');
        main.className = 'qq-notif-main';
        const top = document.createElement('div');
        top.className = 'qq-notif-top';
        const strong = document.createElement('strong');
        strong.textContent = n.actorNickname || '用户';
        const verb = document.createElement('span');
        verb.textContent = ' ' + (KIND_TXT[n.kind] || '与你互动');
        top.append(strong, verb);
        main.append(top);
        if (n.snippet) {
          const snip = document.createElement('div');
          snip.className = 'qq-notif-snippet';
          snip.textContent = n.snippet;
          main.append(snip);
        }
        const tm = document.createElement('div');
        tm.className = 'qq-notif-time';
        tm.textContent = formatDividerTime(n.createdAt);
        row.append(av, main, tm);
        row.onclick = async () => {
          if (!n.read) {
            api('/api/feed/notifications/read', { data: { id: n.id } }).then(refreshNotificationBadge).catch(() => {});
          }
          if (n.kind === 'follow' && n.actorUid) {
            openEmbed(`${n.actorNickname} 的主页`, `/member.html?uid=${n.actorUid}`);
          } else if (n.targetId) {
            openEmbed('帖子详情', `/post.html?id=${n.targetId}`);
          }
        };
        body.append(row);
      }
    } catch (err) {
      body.replaceChildren();
      toast(err.message, true);
    }
  }

  // ===================== P4 统一消息列表（聊天室置顶 + 群聊 + 好友） =====================
  async function refreshAllSidebarData() {
    try {
      const [chatRes, groupsRes, invitesRes, friendsRes] = await Promise.all([
        api('/api/platform/chat').catch(() => ({ messages: [] })),
        api('/api/groups').catch(() => ({ groups: [] })),
        api('/api/groups/invitations').catch(() => ({ invitations: [] })),
        api('/api/community/friends').catch(() => ({ friends: [] })),
      ]);
      roomCache = chatRes.messages || [];
      groupsCache = groupsRes.groups || [];
      groupInvites = invitesRes.invitations || [];
      friendsCache = friendsRes.friends || [];
      friendCategories = friendsRes.categories || [];

      const totalUnread =
        groupsCache.reduce((sum, g) => sum + (g.unread || 0), 0) +
        friendsCache.reduce((sum, f) => sum + (f.accepted ? (f.unread || 0) : (!f.outgoing ? 1 : 0)), 0) +
        groupInvites.length;
      const unmutedUnread =
        groupsCache.reduce((sum, g) => sum + (g.muted ? 0 : (g.unread || 0)), 0) +
        friendsCache.reduce((sum, f) => sum + (f.accepted ? (f.unread || 0) : (!f.outgoing ? 1 : 0)), 0) +
        groupInvites.length;

      const badge = $('badge-messages');
      badge.hidden = totalUnread <= 0;
      badge.textContent = totalUnread > 99 ? '99+' : String(totalUnread);

      document.title = (settings.titleUnread && totalUnread > 0)
        ? `(${totalUnread > 99 ? '99+' : totalUnread}) Ink & Blades · 主页`
        : 'Ink & Blades · 主页';

      if (lastUnreadTotal >= 0 && unmutedUnread > lastUnreadTotal) {
        if (settings.soundEnabled) playDingSound();
        if (settings.desktopNotif && document.hidden && window.Notification?.permission === 'granted') {
          try { new Notification('Ink & Blades · 新消息', { body: `你有 ${totalUnread} 条未读消息或请求` }); } catch {}
        }
      }
      lastUnreadTotal = unmutedUnread;

      updateContactsBadge();
      if (activeTab === 'messages') renderConversationList();
      else if (activeTab === 'contacts') renderContactsSidebar();
      showGroupInvitation(groupInvites[0]);
    } catch {}
  }

  function updateContactsBadge() {
    const incomingCount = friendsCache.filter(f => !f.accepted && !f.outgoing).length;
    const total = incomingCount + groupInvites.length + friendNotifUnread;
    const badge = $('badge-contacts');
    if (badge) {
      badge.hidden = total <= 0;
      badge.textContent = total > 99 ? '99+' : String(total);
    }
  }

  function showGroupInvitation(invite) {
    if (!invite || document.hidden || document.querySelector('dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'qq-login-card';
    const title = document.createElement('h2');
    title.textContent = '群聊邀请';
    const message = document.createElement('p');
    message.textContent = invite.inviter + ' 邀请你加入「' + invite.name + '」。';
    dialog.setAttribute('aria-label',title.textContent);
    dialog.append(title,message);
    dialog.addEventListener('cancel', event => event.preventDefault());
    for (const [action,label] of [['accept','加入群聊'],['decline','拒绝']]) {
      const button = document.createElement('button');
      button.className = 'qq-mini-btn' + (action==='accept'?' primary':'');
      button.textContent = label;
      button.onclick = async () => {
        const controls = [...dialog.querySelectorAll('button')];
        controls.forEach(control => { control.disabled = true; });
        try {
          await api('/api/groups/invitations',{data:{id:invite.id,action}});
          dialog.close();
          refreshAllSidebarData();
        } catch (error) {
          toast(error.message,true);
          dialog.close();
        }
      };
      dialog.append(button);
    }
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    document.body.append(dialog);
    dialog.showModal();
  }

  async function refreshNotificationBadge() {
    try {
      const { spaceUnread = 0, friendUnread = 0 } = await api('/api/feed/notifications?count=1');
      spaceUnreadCount = spaceUnread;
      friendNotifUnread = friendUnread;
      const spBadge = $('badge-space');
      if (spBadge) {
        spBadge.hidden = !spaceUnreadCount;
        spBadge.textContent = spaceUnreadCount > 99 ? '99+' : String(spaceUnreadCount);
      }
      updateContactsBadge();
      if (activeTab === 'space') renderSpaceSidebar();
      if (activeTab === 'contacts') renderContactsSidebar();
    } catch {}
  }

  $('conv-search').oninput = () => {
    if (activeTab === 'messages') renderConversationList();
    else if (activeTab === 'contacts') renderContactsSidebar();
  };

  function renderConversationList() {
    const list = $('middle-list');
    list.replaceChildren();
    const q = $('conv-search').value.trim().toLowerCase();

    // 1. 始终置顶：公共聊天室
    const lastRoom = roomCache.at(-1);
    const roomMatch = !q || '公共聊天室聊天室频道'.includes(q) || (lastRoom?.body || '').toLowerCase().includes(q);
    if (roomMatch) {
      const btn = buildConvItem({
        type: 'room',
        name: '公共聊天室',
        tag: '置顶',
        tagClass: 'qq-tag-pin',
        preview: lastRoom ? `${lastRoom.nickname}: ${lastRoom.body}` : '全员公共频道，点击进入聊天',
        time: lastRoom?.posted || 0,
        pinned: true,
        active: activeConv?.type === 'room',
        avatarClass: 'is-room',
        avatarText: '聊',
      });
      btn.onclick = () => selectConversation({ type: 'room', id: 'room', name: '公共聊天室' });
      list.append(btn);
    }

    // 2. 待处理好友申请 & 群邀请
    const incomingFriends = friendsCache.filter(f => !f.accepted && !f.outgoing);
    if (!q && (incomingFriends.length || groupInvites.length)) {
      const box = document.createElement('div');
      box.className = 'qq-pending-box';
      const title = document.createElement('div');
      title.className = 'qq-pending-title';
      title.textContent = `待处理请求（${incomingFriends.length + groupInvites.length}）`;
      box.append(title);

      for (const f of incomingFriends) {
        const row = document.createElement('div');
        row.className = 'qq-pending-row';
        const span = document.createElement('span');
        span.textContent = `好友申请：${f.nickname} (#${f.uid})`;
        const btns = document.createElement('div');
        btns.className = 'qq-pending-btns';
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'qq-mini-btn primary';
        ok.textContent = '同意';
        ok.onclick = async () => {
          try {
            await api('/api/community/friends', { data: { uid: f.uid, action: 'accept' } });
            toast(`已添加好友「${f.nickname}」`);
            refreshAllSidebarData();
          } catch (err) { toast(err.message, true); }
        };
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'qq-mini-btn';
        no.textContent = '忽略';
        no.onclick = async () => {
          try {
            await api('/api/community/friends', { data: { uid: f.uid, action: 'remove' } });
            refreshAllSidebarData();
          } catch (err) { toast(err.message, true); }
        };
        btns.append(ok, no);
        row.append(span, btns);
        box.append(row);
      }

      for (const inv of groupInvites) {
        const row = document.createElement('div');
        row.className = 'qq-pending-row';
        const span = document.createElement('span');
        span.textContent = `群邀请：${inv.name}`;
        const btns = document.createElement('div');
        btns.className = 'qq-pending-btns';
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'qq-mini-btn primary';
        ok.textContent = '加入';
        ok.onclick = async () => {
          try {
            await api('/api/groups/invitations', { data: { id: inv.id, action: 'accept' } });
            toast(`已加入群聊「${inv.name}」`);
            refreshAllSidebarData();
          } catch (err) { toast(err.message, true); }
        };
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'qq-mini-btn';
        no.textContent = '拒绝';
        no.onclick = async () => {
          try {
            await api('/api/groups/invitations', { data: { id: inv.id, action: 'decline' } });
            refreshAllSidebarData();
          } catch (err) { toast(err.message, true); }
        };
        btns.append(ok, no);
        row.append(span, btns);
        box.append(row);
      }
      list.append(box);
    }

    // 3. 合并群聊与已接受好友（置顶群排在前面）
    const merged = [];
    for (const g of groupsCache) {
      merged.push({
        type: 'group',
        sortKey: (g.pinned ? 2e15 : 0) + (g.unread ? 1e15 : 0) + (g.lastPosted || g.createdAt || 0),
        data: g,
      });
    }
    for (const f of friendsCache) {
      if (!f.accepted) continue;
      merged.push({
        type: 'friend',
        sortKey: (f.unread ? 1e15 : 0) + (f.uid || 0),
        data: f,
      });
    }
    merged.sort((a, b) => b.sortKey - a.sortKey);

    for (const entry of merged) {
      if (entry.type === 'group') {
        const g = entry.data;
        const displayTitle = g.remark || g.name;
        if (q && !displayTitle.toLowerCase().includes(q) && !g.name.toLowerCase().includes(q) && !String(g.groupNo || '').includes(q) && !(g.lastBody || '').toLowerCase().includes(q)) continue;
        const btn = buildConvItem({
          type: 'group',
          name: displayTitle,
          tag: g.pinned ? '置顶' : '群',
          tagClass: g.pinned ? 'qq-tag-pin' : 'qq-tag-group',
          preview: g.lastBody || `${g.memberCount} 人群聊 · 点击开始聊天`,
          time: g.lastPosted || g.createdAt,
          unread: g.unread || 0,
          muted: Boolean(g.muted),
          pinned: Boolean(g.pinned),
          active: activeConv?.type === 'group' && activeConv.id === g.id,
          avatarClass: 'is-group',
          group: g,
        });
        btn.onclick = () => selectConversation({
          type: 'group',
          id: g.id,
          name: g.name,
          remark: g.remark,
          groupNo: g.groupNo,
          hasAvatar: g.hasAvatar,
          muteAll: g.muteAll,
          memberCount: g.memberCount,
          isOwner: g.isOwner,
        });
        list.append(btn);
      } else {
        const f = entry.data;
        if (q && !f.nickname.toLowerCase().includes(q) && !String(f.uid).includes(q)) continue;
        const btn = buildConvItem({
          type: 'friend',
          name: f.nickname,
          preview: `UID ${f.uid} · Lv${f.level || 1}`,
          unread: f.unread || 0,
          active: activeConv?.type === 'friend' && activeConv.uid === f.uid,
          profile: f,
        });
        btn.onclick = () => selectConversation({
          type: 'friend',
          id: f.uid,
          uid: f.uid,
          name: f.nickname,
          hasAvatar: f.hasAvatar,
          level: f.level,
        });
        list.append(btn);
      }
    }
  }

  function buildConvItem(opts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qq-conv-item' + (opts.pinned ? ' is-pinned' : '') + (opts.active ? ' is-active' : '');

    const av = document.createElement('div');
    av.className = 'qq-conv-avatar' + (opts.avatarClass ? ' ' + opts.avatarClass : '');
    if (opts.profile) fillAvatar(av, opts.profile);
    else if (opts.group) fillGroupAvatar(av, opts.group);
    else av.textContent = opts.avatarText || 'D';

    const main = document.createElement('div');
    main.className = 'qq-conv-main';

    const top = document.createElement('div');
    top.className = 'qq-conv-top';
    const nameWrap = document.createElement('span');
    nameWrap.className = 'qq-conv-name';
    const nameTxt = document.createElement('span');
    nameTxt.textContent = opts.name;
    nameWrap.append(nameTxt);
    if (opts.tag) {
      const tag = document.createElement('span');
      tag.className = 'qq-tag ' + (opts.tagClass || '');
      tag.textContent = opts.tag;
      nameWrap.append(tag);
    }
    const time = document.createElement('span');
    time.className = 'qq-conv-time';
    time.textContent = formatShortTime(opts.time);
    top.append(nameWrap, time);

    const bottom = document.createElement('div');
    bottom.className = 'qq-conv-bottom';
    const prev = document.createElement('span');
    prev.className = 'qq-conv-preview';
    prev.textContent = opts.preview || '';
    bottom.append(prev);
    if (opts.unread > 0) {
      const pill = document.createElement('span');
      pill.className = 'qq-unread-pill';
      if (opts.muted) pill.style.background = 'var(--qq-dim)';
      pill.textContent = opts.unread > 99 ? '99+' : String(opts.unread);
      bottom.append(pill);
    } else if (opts.muted) {
      const muteMark = document.createElement('span');
      muteMark.style.fontSize = '.72rem';
      muteMark.style.color = 'var(--qq-dim)';
      muteMark.textContent = '🔕';
      bottom.append(muteMark);
    }

    main.append(top, bottom);
    btn.append(av, main);
    return btn;
  }

  // ===================== P5 右侧聊天框 =====================
  async function selectConversation(conv) {
    activeConv = conv;
    clearQuote();
    hideAllMainPanes();
    $('chat-pane').hidden = false;
    $('qq-body').classList.add('mobile-show-main');

    const titleText = conv.type === 'group'
      ? `${conv.remark || conv.name}${conv.memberCount ? ` (${conv.memberCount})` : ''}`
      : conv.name;
    $('chat-title').textContent = titleText;
    $('chat-online-dot').hidden = conv.type === 'group';
    $('chat-sub').textContent =
      conv.type === 'room' ? '全员公共频道' :
      conv.type === 'group' ? (conv.groupNo ? `群号 ${conv.groupNo}` : `${conv.memberCount || ''} 人群聊`) :
      `UID ${conv.uid}`;

    const chatInput = $('chat-input');
    const sendBtn = $('chat-send-btn');
    if (conv.type === 'group' && conv.muteAll && !conv.isOwner) {
      chatInput.disabled = true;
      chatInput.placeholder = '当前群聊已开启全员禁言';
      sendBtn.disabled = true;
    } else {
      chatInput.disabled = false;
      chatInput.placeholder = '输入消息...';
      sendBtn.disabled = false;
    }

    const actions = $('chat-actions');
    actions.replaceChildren();
    if (conv.type === 'group') {
      const detailBtn = document.createElement('button');
      detailBtn.type = 'button';
      detailBtn.className = 'qq-icon-btn';
      detailBtn.title = '群资料与设置';
      detailBtn.textContent = '··· 群设置';
      detailBtn.onclick = () => openGroupDrawer(conv.id);
      actions.append(detailBtn);
    } else if (conv.type === 'friend') {
      const profBtn = document.createElement('button');
      profBtn.type = 'button';
      profBtn.className = 'qq-icon-btn';
      profBtn.textContent = '查看主页';
      profBtn.onclick = () => openEmbed(`${conv.name} 的主页`, `/member.html?uid=${conv.uid}`);
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'qq-icon-btn danger';
      delBtn.textContent = '删除好友';
      delBtn.onclick = async () => {
        if (!confirm(`确定删除好友「${conv.name}」吗？`)) return;
        try {
          await api('/api/community/friends', { data: { uid: conv.uid, action: 'remove' } });
          toast('已删除好友');
          activeConv = null;
          $('chat-pane').hidden = true;
          $('empty-stage').hidden = false;
          $('qq-body').classList.remove('mobile-show-main');
          refreshAllSidebarData();
        } catch (err) { toast(err.message, true); }
      };
      actions.append(profBtn, delBtn);
    } else {
      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'qq-icon-btn';
      refBtn.textContent = '刷新';
      refBtn.onclick = () => loadActiveConversationMessages(true);
      actions.append(refBtn);
    }

    renderConversationList();
    await loadActiveConversationMessages(true);
    if (!chatInput.disabled) chatInput.focus();
  }

  async function loadActiveConversationMessages(forceScroll) {
    if (!activeConv) return;
    const conv = activeConv;
    const box = $('chat-messages');
    const nearBottom = forceScroll || (box.scrollHeight - box.scrollTop - box.clientHeight < 90);

    try {
      let messages = [];
      if (conv.type === 'room') {
        const res = await api('/api/platform/chat');
        roomCache = res.messages || [];
        messages = roomCache.map(m => ({
          id: m.id,
          body: m.body,
          posted: m.posted,
          mine: m.uid === me.uid,
          uid: m.uid,
          nickname: m.nickname,
          level: m.level,
          hasAvatar: m.hasAvatar,
        }));
      } else if (conv.type === 'group') {
        const res = await api(`/api/groups/messages?id=${conv.id}`, { markRead: true });
        messages = (res.messages || []).map(m => ({
          id: m.id,
          body: m.body,
          posted: m.posted,
          mine: Boolean(m.mine),
          uid: m.uid,
          nickname: m.senderAlias || m.nickname,
          level: m.level,
          hasAvatar: m.hasAvatar,
        }));
        const g = groupsCache.find(x => x.id === conv.id);
        if (g && g.unread) { g.unread = 0; renderConversationList(); }
      } else if (conv.type === 'friend') {
        const res = await api(`/api/community/messages?uid=${conv.uid}&read=1`);
        messages = (res.messages || []).map(m => ({
          id: m.id,
          body: m.body,
          posted: m.posted,
          mine: Boolean(m.mine),
          uid: m.mine ? me.uid : conv.uid,
          nickname: m.mine ? me.nickname : conv.name,
          level: m.mine ? me.level : conv.level,
          hasAvatar: m.mine ? me.hasAvatar : conv.hasAvatar,
        }));
        const f = friendsCache.find(x => x.uid === conv.uid);
        if (f && f.unread) { f.unread = 0; renderConversationList(); refreshNotificationBadge(); }
      }

      if (activeConv !== conv) return;
      renderMessages(messages, conv.type !== 'friend');
      if (nearBottom) box.scrollTop = box.scrollHeight;
    } catch (err) {
      if (forceScroll) toast(err.message, true);
    }
  }

  function mentionSender(name) {
    const input = $('chat-input');
    const mention = '@' + name + ' ';
    if (input.value.length - (input.selectionEnd-input.selectionStart) + mention.length > input.maxLength) return;
    input.setRangeText(mention,input.selectionStart,input.selectionEnd,'end');
    input.focus();
    input.dispatchEvent(new Event('input'));
  }

  function bindAvatarMention(avatar, name) {
    avatar.classList.add('qq-mention-avatar');
    let timer, origin, handled = false;
    const cancel = () => clearTimeout(timer);
    avatar.oncontextmenu = event => {
      event.preventDefault();
      cancel();
      if (!handled) mentionSender(name);
      handled = false;
    };
    avatar.onpointerdown = event => {
      handled = false;
      if (event.pointerType === 'mouse' || !event.isPrimary) return;
      origin = event;
      timer = setTimeout(() => { handled = true; mentionSender(name); },500);
    };
    avatar.onpointermove = event => {
      if (origin && Math.hypot(event.clientX-origin.clientX,event.clientY-origin.clientY)>10) cancel();
    };
    avatar.onpointerup = avatar.onpointercancel = avatar.onpointerleave = cancel;
  }

  function renderMessages(messages, showSenderName) {
    const box = $('chat-messages');
    box.replaceChildren();
    if (!messages.length) {
      const empty = document.createElement('div');
      empty.className = 'qq-time-sep';
      empty.textContent = '暂无消息，发一条打个招呼吧';
      box.append(empty);
      return;
    }

    let lastTs = 0;
    for (const m of messages) {
      if (!lastTs || m.posted - lastTs > 5 * 60 * 1000) {
        const sep = document.createElement('div');
        sep.className = 'qq-time-sep';
        sep.textContent = formatDividerTime(m.posted);
        box.append(sep);
      }
      lastTs = m.posted;

      const row = document.createElement('div');
      row.className = 'qq-msg-row' + (m.mine ? ' is-mine' : '');

      const av = document.createElement('div');
      av.className = 'qq-msg-avatar';
      fillAvatar(av, { uid: m.uid, nickname: m.nickname, hasAvatar: m.hasAvatar });
      if (showSenderName && !m.mine && m.nickname) bindAvatarMention(av,m.nickname);

      const col = document.createElement('div');
      col.className = 'qq-msg-col';

      if (showSenderName && !m.mine) {
        const meta = document.createElement('div');
        meta.className = 'qq-msg-meta';
        const nm = document.createElement('span');
        nm.className = 'qq-msg-sender';
        nm.title = `点击 @${m.nickname || '用户'}`;
        nm.textContent = m.nickname || '用户';
        nm.onclick = () => mentionSender(m.nickname || '用户');
        meta.append(nm);
        if (m.level) {
          const lv = document.createElement('span');
          lv.className = 'lv';
          lv.textContent = 'Lv' + m.level;
          meta.append(lv);
        }
        col.append(meta);
      }

      const bWrap = document.createElement('div');
      bWrap.className = 'qq-bubble-wrap';

      const bubble = document.createElement('div');
      bubble.className = 'qq-bubble';
      bubble.textContent = m.body;

      const ops = document.createElement('div');
      ops.className = 'qq-msg-ops';
      const quoteBtn = document.createElement('button');
      quoteBtn.type = 'button';
      quoteBtn.className = 'qq-msg-op';
      quoteBtn.textContent = '引用';
      quoteBtn.onclick = () => setQuote(m.nickname || (m.mine ? me.nickname : '对方'), m.body);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'qq-msg-op';
      copyBtn.textContent = '复制';
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(m.body);
          toast('已复制消息');
        } catch {
          toast('复制失败，请手动选中复制', true);
        }
      };
      ops.append(quoteBtn, copyBtn);

      bWrap.append(bubble, ops);
      col.append(bWrap);

      row.append(av, col);
      box.append(row);
    }
  }

  // 发送消息
  $('chat-composer').onsubmit = async e => {
    e.preventDefault();
    if (!activeConv) return;
    const input = $('chat-input');
    const rawBody = input.value.trim();
    if (!rawBody) return;
    const body = pendingQuote ? `「${pendingQuote.nickname}：${pendingQuote.body}」\n${rawBody}` : rawBody;

    const btn = $('chat-send-btn');
    btn.disabled = true;
    try {
      if (activeConv.type === 'room') {
        await api('/api/platform/chat', { data: { body: body.slice(0, 500) } });
      } else if (activeConv.type === 'group') {
        await api('/api/groups/messages', { data: { id: activeConv.id, body: body.slice(0, 1000) } });
      } else if (activeConv.type === 'friend') {
        await api('/api/community/messages', { data: { uid: activeConv.uid, body: body.slice(0, 1000) } });
      }
      input.value = '';
      input.style.height = '';
      clearQuote();
      $('chat-composer').classList.remove('show-emoji');
      await loadActiveConversationMessages(true);
      refreshAllSidebarData();
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      input.focus();
    }
  };

  $('chat-input').addEventListener('input', e => {
    if (!isMobile()) return;
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 112) + 'px';
  });

  $('mobile-emoji-toggle').onclick = () => {
    $('chat-composer').classList.toggle('show-emoji');
  };

  // 回到底部浮标
  $('chat-messages').addEventListener('scroll', () => {
    const box = $('chat-messages');
    const away = box.scrollHeight - box.scrollTop - box.clientHeight > 120;
    $('jump-bottom-btn').hidden = !away;
  });
  $('jump-bottom-btn').onclick = () => {
    const box = $('chat-messages');
    box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
  };

  // 移动端左边缘右滑返回
  let touchStartX = 0, touchStartY = 0;
  $('qq-main').addEventListener('touchstart', e => {
    if (!isMobile() || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  $('qq-main').addEventListener('touchend', e => {
    if (!isMobile() || touchStartX > 36) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
    if (dx > 72 && dy < 60 && $('qq-body').classList.contains('mobile-show-main')) {
      $('qq-body').classList.remove('mobile-show-main');
    }
  }, { passive: true });

  $('chat-input').addEventListener('keydown', e => {
    if (e.isComposing) return;
    const hit = settings.sendKey === 'ctrl-enter'
      ? (e.key === 'Enter' && (e.ctrlKey || e.metaKey))
      : (e.key === 'Enter' && !e.shiftKey);
    if (hit) {
      e.preventDefault();
      $('chat-composer').requestSubmit();
    }
  });

  $('emoji-row').addEventListener('click', e => {
    const btn = e.target.closest('.qq-emoji-btn');
    if (!btn) return;
    const input = $('chat-input');
    input.value += btn.textContent;
    input.focus();
  });

  // 移动端返回按钮
  $('chat-mobile-back').onclick = () => $('qq-body').classList.remove('mobile-show-main');
  $('embed-mobile-back').onclick = () => $('qq-body').classList.remove('mobile-show-main');
  $('settings-mobile-back').onclick = () => $('qq-body').classList.remove('mobile-show-main');
  $('contact-mobile-back').onclick = () => $('qq-body').classList.remove('mobile-show-main');

  // ===================== 联系人页面（p1：好友分组 / 新朋友 / 新群聊 / 好友管理器） =====================
  function renderContactsSidebar() {
    const list = $('middle-list');
    list.replaceChildren();
    const q = $('conv-search').value.trim().toLowerCase();

    const incomingFriends = friendsCache.filter(f => !f.accepted && !f.outgoing);
    const friendBadgeTotal = incomingFriends.length + friendNotifUnread;

    const top = document.createElement('div');
    top.className = 'qq-contacts-top';

    const mgrBtn = document.createElement('button');
    mgrBtn.type = 'button';
    mgrBtn.className = 'qq-mgr-btn';
    mgrBtn.textContent = '👤 好友管理器';
    mgrBtn.onclick = () => openFriendManagerView();
    top.append(mgrBtn);

    const makeLinkRow = (key, label, count, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qq-contact-link-row' + (contactViewKey === key ? ' is-active' : '');
      const left = document.createElement('span');
      left.textContent = label;
      const right = document.createElement('span');
      right.className = 'qq-contact-link-right';
      if (count > 0) {
        const pill = document.createElement('span');
        pill.className = 'qq-unread-pill';
        pill.textContent = count > 99 ? '99+' : String(count);
        right.append(pill);
      }
      const chev = document.createElement('span');
      chev.textContent = '›';
      right.append(chev);
      btn.append(left, right);
      btn.onclick = () => {
        contactViewKey = key;
        onClick();
        $('qq-body').classList.add('mobile-show-main');
      };
      return btn;
    };

    top.append(
      makeLinkRow('new-friends', '新朋友', friendBadgeTotal, openNewFriendsView),
      makeLinkRow('new-groups', '新群聊', groupInvites.length, openNewGroupsView),
    );
    list.append(top);

    // 好友 | 群聊 切换卡
    const seg = document.createElement('div');
    seg.className = 'qq-contacts-seg';
    for (const [val, lbl] of [['friends', '好友'], ['groups', '群聊']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lbl;
      if (contactSubTab === val) b.classList.add('is-active');
      b.onclick = () => {
        contactSubTab = val;
        renderContactsSidebar();
      };
      seg.append(b);
    }
    list.append(seg);

    if (contactSubTab === 'friends') {
      const accepted = friendsCache.filter(f => f.accepted);
      const validCatIds = new Set(friendCategories.map(c => c.id));
      const groups = [
        { key: 'default', name: '我的好友', items: accepted.filter(f => !f.categoryId || !validCatIds.has(f.categoryId)) },
        ...friendCategories.map(c => ({
          key: 'cat:' + c.id,
          name: c.name,
          items: accepted.filter(f => f.categoryId === c.id),
        })),
      ];

      for (const grp of groups) {
        const filtered = q
          ? grp.items.filter(f => f.nickname.toLowerCase().includes(q) || String(f.uid).includes(q))
          : grp.items;
        if (q && !filtered.length) continue;
        const isOpen = Boolean(q) || expandedCats.has(grp.key);

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'qq-cat-toggle';
        const left = document.createElement('span');
        left.className = 'qq-cat-left';
        const chev = document.createElement('span');
        chev.className = 'qq-cat-chev';
        chev.textContent = isOpen ? '▾' : '▸';
        const nm = document.createElement('span');
        nm.textContent = grp.name;
        left.append(chev, nm);
        const cnt = document.createElement('span');
        cnt.className = 'qq-cat-count';
        cnt.textContent = String(filtered.length);
        toggle.append(left, cnt);
        toggle.onclick = () => {
          if (expandedCats.has(grp.key)) expandedCats.delete(grp.key);
          else expandedCats.add(grp.key);
          renderContactsSidebar();
        };
        list.append(toggle);

        if (isOpen) {
          const children = document.createElement('div');
          children.className = 'qq-cat-children';
          if (!filtered.length) {
            const empty = document.createElement('div');
            empty.style.padding = '6px 12px';
            empty.style.fontSize = '.8rem';
            empty.style.color = 'var(--qq-dim)';
            empty.textContent = '暂无好友';
            children.append(empty);
          } else {
            for (const f of filtered) {
              const btn = buildConvItem({
                type: 'friend',
                name: f.nickname,
                preview: `UID ${f.uid} · Lv${f.level || 1}`,
                active: contactViewKey === 'friend:' + f.uid,
                profile: f,
              });
              btn.onclick = () => {
                contactViewKey = 'friend:' + f.uid;
                openFriendCard(f);
                renderContactsSidebar();
                $('qq-body').classList.add('mobile-show-main');
              };
              children.append(btn);
            }
          }
          list.append(children);
        }
      }
      return;
    }

    // 群聊分组：我创建的 / 我加入的
    const owned = groupsCache.filter(g => g.isOwner);
    const joined = groupsCache.filter(g => !g.isOwner);
    for (const grp of [
      { key: 'owned', name: '我创建的群聊', items: owned },
      { key: 'joined', name: '我加入的群聊', items: joined },
    ]) {
      const filtered = q
        ? grp.items.filter(g => (g.remark || g.name).toLowerCase().includes(q) || g.name.toLowerCase().includes(q) || String(g.groupNo || '').includes(q))
        : grp.items;
      if (q && !filtered.length) continue;
      const isOpen = Boolean(q) || expandedCats.has(grp.key);

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'qq-cat-toggle';
      const left = document.createElement('span');
      left.className = 'qq-cat-left';
      const chev = document.createElement('span');
      chev.className = 'qq-cat-chev';
      chev.textContent = isOpen ? '▾' : '▸';
      const nm = document.createElement('span');
      nm.textContent = grp.name;
      left.append(chev, nm);
      const cnt = document.createElement('span');
      cnt.className = 'qq-cat-count';
      cnt.textContent = String(filtered.length);
      toggle.append(left, cnt);
      toggle.onclick = () => {
        if (expandedCats.has(grp.key)) expandedCats.delete(grp.key);
        else expandedCats.add(grp.key);
        renderContactsSidebar();
      };
      list.append(toggle);

      if (isOpen) {
        const children = document.createElement('div');
        children.className = 'qq-cat-children';
        if (!filtered.length) {
          const empty = document.createElement('div');
          empty.style.padding = '6px 12px';
          empty.style.fontSize = '.8rem';
          empty.style.color = 'var(--qq-dim)';
          empty.textContent = '暂无群聊';
          children.append(empty);
        } else {
          for (const g of filtered) {
            const btn = buildConvItem({
              type: 'group',
              name: g.remark || g.name,
              preview: `群号 ${g.groupNo || g.id} · ${g.memberCount} 人`,
              active: contactViewKey === 'group:' + g.id,
              avatarClass: 'is-group',
              group: g,
            });
            btn.onclick = () => {
              contactViewKey = 'group:' + g.id;
              openGroupCard(g);
              renderContactsSidebar();
              $('qq-body').classList.add('mobile-show-main');
            };
            children.append(btn);
          }
        }
        list.append(children);
      }
    }
  }

  async function openNewFriendsView() {
    contactViewKey = 'new-friends';
    renderContactsSidebar();
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '新朋友与好友通知';

    const actions = $('contact-detail-actions');
    actions.replaceChildren();
    const readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.className = 'qq-icon-btn';
    readBtn.textContent = '通知全部已读';
    readBtn.onclick = async () => {
      try {
        await api('/api/feed/notifications/read', { data: { category: 'friend' } });
        await refreshNotificationBadge();
        openNewFriendsView();
        toast('已标为已读');
      } catch (err) { toast(err.message, true); }
    };
    actions.append(readBtn);

    const body = $('contact-detail-body');
    body.replaceChildren();

    // 快速添加好友卡片
    const addCard = makeSetCard('按 UID 添加好友');
    const addForm = document.createElement('form');
    addForm.style.display = 'flex';
    addForm.style.gap = '8px';
    addForm.style.padding = '12px 16px';
    const uidInp = document.createElement('input');
    uidInp.className = 'qq-input';
    uidInp.style.height = '38px';
    uidInp.placeholder = '输入对方平台 UID（如 9178）';
    const addBtn = document.createElement('button');
    addBtn.type = 'submit';
    addBtn.className = 'qq-send-btn';
    addBtn.style.height = '38px';
    addBtn.textContent = '发送申请';
    addForm.append(uidInp, addBtn);
    addForm.onsubmit = async e => {
      e.preventDefault();
      const uid = Number(uidInp.value.trim());
      if (!Number.isSafeInteger(uid) || uid < 1) { toast('请输入有效 UID', true); return; }
      try {
        await api('/api/community/friends', { data: { uid, action: 'request' } });
        uidInp.value = '';
        toast('已发送好友申请');
        await refreshAllSidebarData();
        openNewFriendsView();
      } catch (err) { toast(err.message, true); }
    };
    addCard.append(addForm);
    body.append(addCard);

    // 收到的申请
    const incoming = friendsCache.filter(f => !f.accepted && !f.outgoing);
    const inCard = makeSetCard(`收到的好友申请 (${incoming.length})`);
    if (!incoming.length) {
      inCard.append(makeSetRow('暂无待处理的好友申请', '', null));
    } else {
      for (const f of incoming) {
        const ctrls = document.createElement('div');
        ctrls.style.display = 'inline-flex';
        ctrls.style.gap = '6px';
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'qq-mini-btn primary';
        ok.textContent = '同意';
        ok.onclick = async () => {
          try {
            await api('/api/community/friends', { data: { uid: f.uid, action: 'accept' } });
            toast(`已添加好友「${f.nickname}」`);
            await refreshAllSidebarData();
            openNewFriendsView();
          } catch (err) { toast(err.message, true); }
        };
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'qq-mini-btn';
        no.textContent = '忽略';
        no.onclick = async () => {
          try {
            await api('/api/community/friends', { data: { uid: f.uid, action: 'remove' } });
            await refreshAllSidebarData();
            openNewFriendsView();
          } catch (err) { toast(err.message, true); }
        };
        ctrls.append(ok, no);
        inCard.append(makeSetRow(`${f.nickname}`, `UID ${f.uid} · Lv${f.level || 1}`, ctrls));
      }
    }
    body.append(inCard);

    // 发出的申请
    const outgoing = friendsCache.filter(f => !f.accepted && f.outgoing);
    if (outgoing.length) {
      const outCard = makeSetCard(`我发出的申请 (${outgoing.length})`);
      for (const f of outgoing) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'qq-mini-btn';
        cancel.textContent = '撤回';
        cancel.onclick = async () => {
          try {
            await api('/api/community/friends', { data: { uid: f.uid, action: 'remove' } });
            await refreshAllSidebarData();
            openNewFriendsView();
          } catch (err) { toast(err.message, true); }
        };
        outCard.append(makeSetRow(f.nickname, `UID ${f.uid} · 等待对方通过`, cancel));
      }
      body.append(outCard);
    }

    // 好友通知记录（friend_req / friend_ok）
    try {
      const { notifications = [] } = await api('/api/feed/notifications?category=friend');
      const nCard = makeSetCard('好友通知记录');
      if (!notifications.length) {
        nCard.append(makeSetRow('暂无好友通知', '', null));
      } else {
        const TEXT = { friend_req: '向你发送了好友申请', friend_ok: '已通过你的好友申请' };
        for (const n of notifications) {
          const r = document.createElement('div');
          r.className = 'qq-notif-row' + (n.read ? '' : ' is-unread');
          r.style.border = '0';
          r.style.borderBottom = '1px solid var(--qq-line)';
          r.style.borderRadius = '0';
          const av = document.createElement('div');
          av.className = 'qq-msg-avatar';
          fillAvatar(av, { uid: n.actorUid, nickname: n.actorNickname, hasAvatar: n.actorHasAvatar });
          const m = document.createElement('div');
          m.className = 'qq-notif-main';
          const t = document.createElement('div');
          t.className = 'qq-notif-top';
          t.innerHTML = '';
          const st = document.createElement('strong');
          st.textContent = n.actorNickname || '用户';
          const sp = document.createElement('span');
          sp.textContent = ' ' + (TEXT[n.kind] || '好友动态');
          t.append(st, sp);
          m.append(t);
          const tm = document.createElement('div');
          tm.className = 'qq-notif-time';
          tm.textContent = formatDividerTime(n.createdAt);
          r.append(av, m, tm);
          nCard.append(r);
        }
      }
      body.append(nCard);
    } catch {}
  }

  function openNewGroupsView() {
    contactViewKey = 'new-groups';
    renderContactsSidebar();
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '新群聊与入群邀请';

    const actions = $('contact-detail-actions');
    actions.replaceChildren();
    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'qq-icon-btn';
    createBtn.textContent = '+ 创建群聊';
    createBtn.onclick = () => $('act-create-group').click();
    actions.append(createBtn);

    const body = $('contact-detail-body');
    body.replaceChildren();
    const card = makeSetCard(`收到的入群邀请 (${groupInvites.length})`);
    if (!groupInvites.length) {
      card.append(makeSetRow('暂无待处理的入群邀请', '点击右上角可创建新的群聊并分配随机六位群号', null));
    } else {
      for (const inv of groupInvites) {
        const ctrls = document.createElement('div');
        ctrls.style.display = 'inline-flex';
        ctrls.style.gap = '6px';
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'qq-mini-btn primary';
        ok.textContent = '加入';
        ok.onclick = async () => {
          try {
            await api('/api/groups/invitations', { data: { id: inv.id, action: 'accept' } });
            toast(`已加入群聊「${inv.name}」`);
            await refreshAllSidebarData();
            openNewGroupsView();
          } catch (err) { toast(err.message, true); }
        };
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'qq-mini-btn';
        no.textContent = '拒绝';
        no.onclick = async () => {
          try {
            await api('/api/groups/invitations', { data: { id: inv.id, action: 'decline' } });
            await refreshAllSidebarData();
            openNewGroupsView();
          } catch (err) { toast(err.message, true); }
        };
        ctrls.append(ok, no);
        card.append(makeSetRow(inv.name, `群号 ${inv.groupNo || inv.id} · 邀请人：${inv.inviter}`, ctrls));
      }
    }
    body.append(card);
  }

  function openFriendManagerView() {
    contactViewKey = 'manager';
    renderContactsSidebar();
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '好友管理器 · 分组管理';
    $('contact-detail-actions').replaceChildren();

    const body = $('contact-detail-body');
    body.replaceChildren();

    // 新建分组
    const c1 = makeSetCard('新建好友分组');
    const f = document.createElement('form');
    f.style.display = 'flex';
    f.style.gap = '8px';
    f.style.padding = '12px 16px';
    const inp = document.createElement('input');
    inp.className = 'qq-input';
    inp.style.height = '38px';
    inp.maxLength = 16;
    inp.placeholder = '输入新分组名称（如：特别关心、三国杀设计）';
    const sub = document.createElement('button');
    sub.type = 'submit';
    sub.className = 'qq-send-btn';
    sub.style.height = '38px';
    sub.textContent = '创建分组';
    f.append(inp, sub);
    f.onsubmit = async e => {
      e.preventDefault();
      const name = inp.value.trim();
      if (!name) return;
      try {
        await api('/api/community/friends', { data: { action: 'create-category', name } });
        toast('已创建分组');
        await refreshAllSidebarData();
        openFriendManagerView();
      } catch (err) { toast(err.message, true); }
    };
    c1.append(f);
    body.append(c1);

    // 已有分组管理
    const c2 = makeSetCard(`我的分组 (${friendCategories.length})`);
    c2.append(makeSetRow('我的好友', '系统默认分组（未归类好友归于此处）', null));
    for (const cat of friendCategories) {
      const ctrls = document.createElement('div');
      ctrls.style.display = 'inline-flex';
      ctrls.style.gap = '6px';
      const rn = document.createElement('button');
      rn.type = 'button';
      rn.className = 'qq-mini-btn';
      rn.textContent = '重命名';
      rn.onclick = async () => {
        const next = prompt('请输入新的分组名称', cat.name);
        if (!next || !next.trim() || next.trim() === cat.name) return;
        try {
          await api('/api/community/friends', { data: { action: 'rename-category', categoryId: cat.id, name: next.trim() } });
          toast('分组已重命名');
          await refreshAllSidebarData();
          openFriendManagerView();
        } catch (err) { toast(err.message, true); }
      };
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'qq-mini-btn';
      del.style.color = 'var(--qq-danger)';
      del.textContent = '删除';
      del.onclick = async () => {
        if (!confirm(`确定删除分组「${cat.name}」吗？该分组下的好友将移回「我的好友」。`)) return;
        try {
          await api('/api/community/friends', { data: { action: 'delete-category', categoryId: cat.id } });
          toast('分组已删除');
          await refreshAllSidebarData();
          openFriendManagerView();
        } catch (err) { toast(err.message, true); }
      };
      ctrls.append(rn, del);
      c2.append(makeSetRow(cat.name, `包含 ${friendsCache.filter(x => x.accepted && x.categoryId === cat.id).length} 位好友`, ctrls));
    }
    body.append(c2);

    // 批量调整好友所属分组
    const accepted = friendsCache.filter(x => x.accepted);
    const c3 = makeSetCard(`调整好友分组 (${accepted.length})`);
    if (!accepted.length) {
      c3.append(makeSetRow('暂无好友', '', null));
    } else {
      for (const fr of accepted) {
        const sel = document.createElement('select');
        sel.className = 'qq-set-select';
        const defOpt = document.createElement('option');
        defOpt.value = '';
        defOpt.textContent = '我的好友';
        sel.append(defOpt);
        for (const cat of friendCategories) {
          const opt = document.createElement('option');
          opt.value = String(cat.id);
          opt.textContent = cat.name;
          if (fr.categoryId === cat.id) opt.selected = true;
          sel.append(opt);
        }
        sel.onchange = async () => {
          try {
            await api('/api/community/friends', {
              data: { action: 'move-category', uid: fr.uid, categoryId: sel.value ? Number(sel.value) : null },
            });
            toast(`已移动「${fr.nickname}」`);
            await refreshAllSidebarData();
          } catch (err) { toast(err.message, true); }
        };
        c3.append(makeSetRow(fr.nickname, `UID ${fr.uid} · Lv${fr.level || 1}`, sel));
      }
    }
    body.append(c3);
  }

  function openFriendCard(f) {
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '好友资料';
    $('contact-detail-actions').replaceChildren();

    const body = $('contact-detail-body');
    body.replaceChildren();

    const card = document.createElement('div');
    card.className = 'qq-profile-card';

    const hero = document.createElement('div');
    hero.className = 'qq-profile-hero';
    const av = document.createElement('div');
    av.className = 'qq-profile-avatar';
    fillAvatar(av, f);
    const meta = document.createElement('div');
    meta.className = 'qq-profile-meta';
    const h3 = document.createElement('h3');
    h3.textContent = f.nickname;
    const p = document.createElement('p');
    p.textContent = `UID ${f.uid} · Lv${f.level || 1}`;
    meta.append(h3, p);
    hero.append(av, meta);
    card.append(hero);

    // 所属分组选择
    const sel = document.createElement('select');
    sel.className = 'qq-set-select';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = '我的好友';
    sel.append(defOpt);
    for (const cat of friendCategories) {
      const opt = document.createElement('option');
      opt.value = String(cat.id);
      opt.textContent = cat.name;
      if (f.categoryId === cat.id) opt.selected = true;
      sel.append(opt);
    }
    sel.onchange = async () => {
      try {
        await api('/api/community/friends', {
          data: { action: 'move-category', uid: f.uid, categoryId: sel.value ? Number(sel.value) : null },
        });
        toast('好友分组已更新');
        await refreshAllSidebarData();
      } catch (err) { toast(err.message, true); }
    };
    card.append(makeSetRow('所属分组', '在联系人列表中的归类分组', sel));

    const btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '10px';
    btnRow.style.flexWrap = 'wrap';

    const msgBtn = document.createElement('button');
    msgBtn.type = 'button';
    msgBtn.className = 'qq-send-btn';
    msgBtn.textContent = '发消息';
    msgBtn.onclick = () => {
      switchRailTab('messages');
      selectConversation({ type: 'friend', id: f.uid, uid: f.uid, name: f.nickname, hasAvatar: f.hasAvatar, level: f.level });
    };

    const spaceBtn = document.createElement('button');
    spaceBtn.type = 'button';
    spaceBtn.className = 'qq-icon-btn';
    spaceBtn.style.height = '36px';
    spaceBtn.textContent = '查看空间主页';
    spaceBtn.onclick = () => openEmbed(`${f.nickname} 的主页`, `/member.html?uid=${f.uid}`);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'qq-icon-btn danger';
    delBtn.style.height = '36px';
    delBtn.style.marginLeft = 'auto';
    delBtn.textContent = '删除好友';
    delBtn.onclick = async () => {
      if (!confirm(`确定删除好友「${f.nickname}」吗？`)) return;
      try {
        await api('/api/community/friends', { data: { uid: f.uid, action: 'remove' } });
        toast('已删除好友');
        contactViewKey = null;
        await refreshAllSidebarData();
        hideAllMainPanes();
        $('empty-stage').hidden = false;
        $('qq-body').classList.remove('mobile-show-main');
      } catch (err) { toast(err.message, true); }
    };

    btnRow.append(msgBtn, spaceBtn, delBtn);
    card.append(btnRow);
    body.append(card);
  }

  function openGroupCard(g) {
    hideAllMainPanes();
    $('contact-detail-pane').hidden = false;
    $('contact-detail-title').textContent = '群聊资料';
    $('contact-detail-actions').replaceChildren();

    const body = $('contact-detail-body');
    body.replaceChildren();

    const card = document.createElement('div');
    card.className = 'qq-profile-card';

    const hero = document.createElement('div');
    hero.className = 'qq-profile-hero';
    const av = document.createElement('div');
    av.className = 'qq-profile-avatar is-group';
    fillGroupAvatar(av, g);
    const meta = document.createElement('div');
    meta.className = 'qq-profile-meta';
    const h3 = document.createElement('h3');
    h3.textContent = g.remark ? `${g.remark}（${g.name}）` : g.name;
    const p = document.createElement('p');
    p.textContent = `群号 ${g.groupNo || g.id} · ${g.memberCount} 名成员`;
    meta.append(h3, p);
    hero.append(av, meta);
    card.append(hero);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'qq-icon-btn';
    copyBtn.textContent = '复制群号';
    copyBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(String(g.groupNo || g.id)); toast('已复制群号'); } catch {}
    };
    card.append(makeSetRow('群号', String(g.groupNo || g.id), copyBtn));
    card.append(makeSetRow('群公告', g.announcement || '暂无群公告', null));

    const btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '10px';
    btnRow.style.flexWrap = 'wrap';

    const chatBtn = document.createElement('button');
    chatBtn.type = 'button';
    chatBtn.className = 'qq-send-btn';
    chatBtn.textContent = '进入群聊';
    chatBtn.onclick = () => {
      switchRailTab('messages');
      selectConversation({
        type: 'group', id: g.id, name: g.name, remark: g.remark, groupNo: g.groupNo,
        hasAvatar: g.hasAvatar, muteAll: g.muteAll, memberCount: g.memberCount, isOwner: g.isOwner,
      });
    };

    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'qq-icon-btn danger';
    leaveBtn.style.height = '36px';
    leaveBtn.style.marginLeft = 'auto';
    leaveBtn.textContent = '退出群聊';
    leaveBtn.onclick = async () => {
      if (!confirm(`确定退出群聊「${g.name}」吗？`)) return;
      try {
        await api('/api/groups/leave', { data: { id: g.id } });
        toast('已退出群聊');
        contactViewKey = null;
        await refreshAllSidebarData();
        hideAllMainPanes();
        $('empty-stage').hidden = false;
        $('qq-body').classList.remove('mobile-show-main');
      } catch (err) { toast(err.message, true); }
    };

    btnRow.append(chatBtn, leaveBtn);
    card.append(btnRow);
    body.append(card);
  }

  // ===================== QQ 风格设置页（Stapxs QQ Lite 2.0） =====================
  const SETTING_CATEGORIES = [
    { key: 'appearance', label: '外观与主题', sub: '白天/黑夜 · 强调色' },
    { key: 'chat', label: '聊天与发送', sub: '快捷键 · 刷新 · 气泡' },
    { key: 'notify', label: '消息与提醒', sub: '标题未读 · 提示音' },
    { key: 'account', label: '账号与安全', sub: '本机账号 · 退出' },
    { key: 'about', label: '关于平台', sub: '版本 · 重置设置' },
  ];

  const ACCENT_PRESETS = [
    { name: 'QQ 经典蓝', value: '#0099ff' },
    { name: '靛紫', value: '#6366f1' },
    { name: '薄荷青', value: '#10b981' },
    { name: '珊瑚粉', value: '#f43f5e' },
    { name: '琥珀橙', value: '#f59e0b' },
  ];

  function renderSettingsSidebar() {
    const list = $('middle-list');
    list.replaceChildren();
    const header = document.createElement('div');
    header.className = 'qq-nav-section-title';
    header.textContent = '系统设置';
    list.append(header);

    for (const cat of SETTING_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qq-nav-item' + (activeSettingKey === cat.key ? ' is-active' : '');
      const s1 = document.createElement('span');
      s1.textContent = cat.label;
      const s2 = document.createElement('small');
      s2.textContent = cat.sub;
      btn.append(s1, s2);
      btn.onclick = () => {
        openSettingsCategory(cat.key);
        $('qq-body').classList.add('mobile-show-main');
      };
      list.append(btn);
    }
  }

  function openSettingsCategory(key) {
    activeSettingKey = key;
    renderSettingsSidebar();
    hideAllMainPanes();
    $('settings-pane').hidden = false;
    const cat = SETTING_CATEGORIES.find(c => c.key === key) || SETTING_CATEGORIES[0];
    $('settings-title').textContent = '设置 · ' + cat.label;
    renderSettingsContent();
  }

  function makeSetCard(title) {
    const card = document.createElement('section');
    card.className = 'qq-set-card';
    if (title) {
      const head = document.createElement('div');
      head.className = 'qq-set-card-title';
      head.textContent = title;
      card.append(head);
    }
    return card;
  }

  function makeSetRow(title, desc, controlEl) {
    const row = document.createElement('div');
    row.className = 'qq-set-row';
    const info = document.createElement('div');
    info.className = 'qq-set-info';
    const strong = document.createElement('strong');
    strong.textContent = title;
    info.append(strong);
    if (desc) {
      const span = document.createElement('span');
      span.textContent = desc;
      info.append(span);
    }
    const ctrl = document.createElement('div');
    ctrl.className = 'qq-set-ctrl';
    if (controlEl) ctrl.append(controlEl);
    row.append(info, ctrl);
    return row;
  }

  function makeSwitch(checked, onChange) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qq-switch';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', String(Boolean(checked)));
    btn.onclick = () => {
      const next = btn.getAttribute('aria-checked') !== 'true';
      btn.setAttribute('aria-checked', String(next));
      onChange(next);
    };
    return btn;
  }

  function makeSegmented(options, current, onPick) {
    const wrap = document.createElement('div');
    wrap.className = 'qq-seg';
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.label;
      if (opt.value === current) b.classList.add('is-active');
      b.onclick = () => {
        for (const x of wrap.children) x.classList.remove('is-active');
        b.classList.add('is-active');
        onPick(opt.value);
      };
      wrap.append(b);
    }
    return wrap;
  }

  function renderSettingsContent() {
    const body = $('settings-content');
    body.replaceChildren();

    if (activeSettingKey === 'appearance') {
      const c1 = makeSetCard('主题模式（同步应用至全部内嵌页面）');
      c1.append(makeSetRow(
        '白天 / 黑夜模式',
        '支持固定浅色、固定深色或自动跟随操作系统设置切换',
        makeSegmented([
          { label: '跟随系统', value: 'system' },
          { label: '白天', value: 'light' },
          { label: '黑夜', value: 'dark' },
        ], settings.themeMode, val => {
          settings.themeMode = val;
          applyAppearance();
        })
      ));

      const swatches = document.createElement('div');
      swatches.className = 'qq-swatches';
      for (const p of ACCENT_PRESETS) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'qq-swatch-btn' + (settings.accent === p.value ? ' is-active' : '');
        sw.style.background = p.value;
        sw.title = p.name;
        sw.onclick = () => {
          settings.accent = p.value;
          for (const x of swatches.children) x.classList.remove('is-active');
          sw.classList.add('is-active');
          applyAppearance();
        };
        swatches.append(sw);
      }
      c1.append(makeSetRow('主题强调色', '调整按钮、高亮与选中态主色调', swatches));
      body.append(c1);

      const c2 = makeSetCard('排版与密度');
      c2.append(makeSetRow(
        '界面文字大小',
        '调整整体字体缩放比例',
        makeSegmented([
          { label: '紧凑', value: 'compact' },
          { label: '标准', value: 'normal' },
          { label: '大号', value: 'large' },
        ], settings.fontSize, val => {
          settings.fontSize = val;
          applyAppearance();
        })
      ));
      c2.append(makeSetRow(
        '紧凑聊天模式',
        '缩小消息气泡间距，在同屏内显示更多历史消息',
        makeSwitch(settings.compactChat, v => {
          settings.compactChat = v;
          applyAppearance();
        })
      ));
      body.append(c2);
      return;
    }

    if (activeSettingKey === 'chat') {
      const c1 = makeSetCard('发送与同步');
      c1.append(makeSetRow(
        '发送消息快捷键',
        '切换电脑端聊天输入框的发送方式',
        makeSegmented([
          { label: 'Enter', value: 'enter' },
          { label: 'Ctrl + Enter', value: 'ctrl-enter' },
        ], settings.sendKey, val => {
          settings.sendKey = val;
          applyAppearance();
        })
      ));

      const sel = document.createElement('select');
      sel.className = 'qq-set-select';
      for (const sec of [2, 4, 8, 15]) {
        const opt = document.createElement('option');
        opt.value = String(sec);
        opt.textContent = `每 ${sec} 秒`;
        if (Number(settings.pollSec) === sec) opt.selected = true;
        sel.append(opt);
      }
      sel.onchange = () => {
        settings.pollSec = Number(sel.value) || 4;
        saveSettings();
        armPollTimer();
        toast(`消息轮询已设为每 ${settings.pollSec} 秒`);
      };
      c1.append(makeSetRow('消息自动刷新频率', '控制聊天窗口拉取新消息的间隔', sel));
      body.append(c1);

      const c2 = makeSetCard('消息显示');
      c2.append(makeSetRow(
        '显示时间分割线',
        '在间隔超过 5 分钟的消息之间插入时间戳',
        makeSwitch(settings.showTimeDivider, v => {
          settings.showTimeDivider = v;
          applyAppearance();
        })
      ));
      c2.append(makeSetRow(
        '显示用户等级徽章',
        '在聊天室与群聊消息发送者旁展示 Lv 等级标识',
        makeSwitch(settings.showLevelBadge, v => {
          settings.showLevelBadge = v;
          applyAppearance();
        })
      ));
      body.append(c2);
      return;
    }

    if (activeSettingKey === 'notify') {
      const c1 = makeSetCard('新消息提醒');
      c1.append(makeSetRow(
        '浏览器标签页未读提醒',
        '有未读群聊或私聊消息时，在页面标题显示未读数量',
        makeSwitch(settings.titleUnread, v => {
          settings.titleUnread = v;
          saveSettings();
          refreshAllSidebarData();
        })
      ));

      const soundWrap = document.createElement('div');
      soundWrap.style.display = 'inline-flex';
      soundWrap.style.alignItems = 'center';
      soundWrap.style.gap = '10px';
      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'qq-icon-btn';
      testBtn.textContent = '试听';
      testBtn.onclick = () => playDingSound();
      soundWrap.append(testBtn, makeSwitch(settings.soundEnabled, v => {
        settings.soundEnabled = v;
        saveSettings();
        if (v) playDingSound();
      }));
      c1.append(makeSetRow('新消息提示音', '收到新未读消息时播放轻提示音', soundWrap));

      const notifSwitch = makeSwitch(settings.desktopNotif, async v => {
        if (v && window.Notification && Notification.permission !== 'granted') {
          const perm = await Notification.requestPermission().catch(() => 'denied');
          if (perm !== 'granted') {
            settings.desktopNotif = false;
            saveSettings();
            renderSettingsContent();
            toast('浏览器未授予系统通知权限', true);
            return;
          }
        }
        settings.desktopNotif = v;
        saveSettings();
      });
      c1.append(makeSetRow('桌面系统通知', '页面在后台时弹出系统级消息提醒（需浏览器授权）', notifSwitch));
      body.append(c1);
      return;
    }

    if (activeSettingKey === 'account') {
      const c1 = makeSetCard('当前登录账号');
      const goProf = document.createElement('button');
      goProf.type = 'button';
      goProf.className = 'qq-icon-btn';
      goProf.textContent = '修改头像与资料';
      goProf.onclick = () => switchRailTab('profile');
      c1.append(makeSetRow(
        `${me?.nickname || '用户'}（UID ${me?.uid || '—'}）`,
        `当前绑定 QQ：${me?.qq || '—'} · 等级 Lv${me?.level || 1}（XP ${me?.xp || 0}）`,
        goProf
      ));

      const logoutBtn = document.createElement('button');
      logoutBtn.type = 'button';
      logoutBtn.className = 'qq-icon-btn danger';
      logoutBtn.textContent = '退出登录';
      logoutBtn.onclick = () => $('top-logout-btn').click();
      c1.append(makeSetRow('切换或退出账号', '退出后将返回快捷账号登录页', logoutBtn));
      body.append(c1);

      const c2 = makeSetCard('本机保存的快捷登录账号');
      const saved = getSavedAccounts();
      const accList = document.createElement('div');
      accList.className = 'qq-saved-acc-list';
      if (!saved.length) {
        const empty = document.createElement('div');
        empty.className = 'qq-set-info';
        empty.innerHTML = '<span>暂无本机记住的快捷账号</span>';
        accList.append(empty);
      } else {
        for (const acc of saved) {
          const item = document.createElement('div');
          item.className = 'qq-saved-acc-item';
          const who = document.createElement('div');
          who.className = 'qq-saved-acc-who';
          const av = document.createElement('div');
          av.className = 'qq-me-avatar';
          av.style.width = '28px';
          av.style.height = '28px';
          fillAvatar(av, acc);
          const lbl = document.createElement('span');
          lbl.textContent = `${acc.nickname} · QQ ${acc.qq}`;
          who.append(av, lbl);

          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'qq-mini-btn';
          rm.textContent = '移除';
          rm.onclick = () => {
            const next = getSavedAccounts().filter(x => x.qq !== acc.qq);
            try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch {}
            renderSettingsContent();
            toast('已移除快捷账号记录');
          };
          item.append(who, rm);
          accList.append(item);
        }
      }
      c2.append(accList);
      body.append(c2);
      return;
    }

    // about
    const c1 = makeSetCard('三角D行动 · 平台信息');
    c1.append(makeSetRow('界面体系', '参考 Stapxs QQ Lite 2.0 的 Border Card UI，支持白天/黑夜切换与移动端堆栈导航', null));
    c1.append(makeSetRow('社区 AI 助手', '貂蝉（UID 9178）已接入 DeepSeek，将在聊天室冒泡互动并随机回复空间帖子', null));
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'qq-icon-btn danger';
    resetBtn.textContent = '恢复默认设置';
    resetBtn.onclick = () => {
      settings = { ...DEFAULT_SETTINGS };
      applyAppearance();
      armPollTimer();
      renderSettingsContent();
      toast('已恢复默认设置');
    };
    c1.append(makeSetRow('重置客户端偏好', '将主题、强调色、快捷键与提醒选项恢复为初始值', resetBtn));
    body.append(c1);
  }

  // ===================== + 号菜单与弹窗 =====================
  const plusMenu = $('plus-menu');
  $('plus-menu-btn').onclick = e => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    plusMenu.style.top = r.bottom + 6 + 'px';
    plusMenu.style.left = Math.min(r.left, window.innerWidth - 170) + 'px';
    plusMenu.hidden = !plusMenu.hidden;
  };
  document.addEventListener('click', () => { plusMenu.hidden = true; });

  for (const closeBtn of document.querySelectorAll('dialog.qq-dialog [data-close]')) {
    closeBtn.onclick = () => closeBtn.closest('dialog').close();
  }

  $('act-add-friend').onclick = () => {
    plusMenu.hidden = true;
    $('form-add-friend').reset();
    $('dlg-add-friend').showModal();
  };

  $('form-add-friend').onsubmit = async e => {
    e.preventDefault();
    const uid = Number(new FormData(e.target).get('uid'));
    if (!Number.isSafeInteger(uid) || uid < 1) {
      toast('请输入有效 UID', true);
      return;
    }
    try {
      await api('/api/community/friends', { data: { uid, action: 'request' } });
      $('dlg-add-friend').close();
      toast('已发送好友申请');
      refreshAllSidebarData();
    } catch (err) { toast(err.message, true); }
  };

  $('act-create-group').onclick = () => {
    plusMenu.hidden = true;
    $('form-create-group').reset();
    const pick = $('create-group-friends');
    pick.replaceChildren();
    const accepted = friendsCache.filter(f => f.accepted);
    if (!accepted.length) {
      const p = document.createElement('span');
      p.style.fontSize = '.84rem';
      p.style.color = '#6e7781';
      p.textContent = '暂无好友可勾选，可在下方输入 UID 邀请。';
      pick.append(p);
    } else {
      for (const f of accepted) {
        const label = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.name = 'pickUid';
        cb.value = String(f.uid);
        const txt = document.createElement('span');
        txt.textContent = `${f.nickname} (#${f.uid})`;
        label.append(cb, txt);
        pick.append(label);
      }
    }
    $('dlg-create-group').showModal();
  };

  $('form-create-group').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const uids = [...fd.getAll('pickUid'), ...String(fd.get('extraUids') || '').split(/[\s,，、;；]+/)]
      .map(s => Number(s.trim())).filter(n => Number.isSafeInteger(n) && n > 0);
    try {
      const { id, groupNo } = await api('/api/groups', { data: { name, uids } });
      $('dlg-create-group').close();
      toast(`群聊创建成功（群号 ${groupNo}）`);
      await refreshAllSidebarData();
      const created = groupsCache.find(g => g.id === id);
      if (created) {
        switchRailTab('messages');
        selectConversation({
          type: 'group',
          id: created.id,
          name: created.name,
          remark: created.remark,
          groupNo: created.groupNo,
          hasAvatar: created.hasAvatar,
          muteAll: created.muteAll,
          memberCount: created.memberCount,
          isOwner: created.isOwner,
        });
      }
    } catch (err) { toast(err.message, true); }
  };

  // ===================== 右侧滑出群详情与设置抽屉（p3 & p4） =====================
  let detailGroupId = null;

  function closeGroupDrawer() {
    if ($('group-drawer')) $('group-drawer').hidden = true;
    if ($('group-drawer-backdrop')) $('group-drawer-backdrop').hidden = true;
    groupRemoveMode = false;
  }

  $('group-drawer-backdrop').onclick = closeGroupDrawer;

  async function openGroupDrawer(groupId) {
    detailGroupId = groupId;
    groupRemoveMode = false;
    try {
      const data = await api(`/api/groups/detail?id=${groupId}`);
      renderGroupDrawer(data.group, data.members || []);
      $('group-drawer-backdrop').hidden = false;
      $('group-drawer').hidden = false;
    } catch (err) { toast(err.message, true); }
  }

  function renderGroupDrawer(group, members) {
    const drawer = $('group-drawer');
    drawer.replaceChildren();
    const isOwner = Boolean(group.isOwner);

    // 1. 头部卡片：群头像（群主可点选上传） + 群名 + 随机六位群号 + 分享/复制
    const cHead = document.createElement('div');
    cHead.className = 'qq-gd-card';
    const headRow = document.createElement('div');
    headRow.className = 'qq-gd-head';

    const avBtn = document.createElement('button');
    avBtn.type = 'button';
    avBtn.className = 'qq-gd-avatar-btn' + (isOwner ? ' is-owner' : '');
    avBtn.title = isOwner ? '点击更换群头像' : group.name;
    fillGroupAvatar(avBtn, group);
    if (isOwner) {
      avBtn.onclick = () => $('group-avatar-input').click();
    }

    const headInfo = document.createElement('div');
    headInfo.className = 'qq-gd-head-info';
    const gTitle = document.createElement('strong');
    gTitle.textContent = group.name;
    const gNo = document.createElement('span');
    gNo.className = 'qq-gd-no';
    gNo.textContent = `群号 ${group.groupNo || group.id}`;
    headInfo.append(gTitle, gNo);

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'qq-icon-btn';
    shareBtn.textContent = '复制群号';
    shareBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(String(group.groupNo || group.id));
        toast(`已复制群号 ${group.groupNo || group.id}`);
      } catch { toast('复制失败', true); }
    };

    headRow.append(avBtn, headInfo, shareBtn);
    cHead.append(headRow);
    if (isOwner && group.hasAvatar) {
      const clearAv = document.createElement('button');
      clearAv.type = 'button';
      clearAv.className = 'qq-mini-btn';
      clearAv.style.justifySelf = 'start';
      clearAv.textContent = '恢复默认群头像';
      clearAv.onclick = async () => {
        try {
          await api('/api/groups/avatar', { data: { id: group.id, avatar: null } });
          groupAvatarBust = Date.now();
          toast('已恢复默认群头像');
          await refreshAllSidebarData();
          openGroupDrawer(group.id);
        } catch (err) { toast(err.message, true); }
      };
      cHead.append(clearAv);
    }
    drawer.append(cHead);

    // 2. 群聊成员卡片：5 列圆形头像网格 + 邀请 / 移出（p3）
    const cMem = document.createElement('div');
    cMem.className = 'qq-gd-card';
    const memHead = document.createElement('div');
    memHead.className = 'qq-gd-section-head';
    const memLbl = document.createElement('span');
    memLbl.textContent = '群聊成员';
    const memToggle = document.createElement('button');
    memToggle.type = 'button';
    memToggle.textContent = groupMembersExpanded ? `收起 (${members.length}) ▴` : `查看 ${members.length} 名群成员 ›`;
    memToggle.onclick = () => {
      groupMembersExpanded = !groupMembersExpanded;
      renderGroupDrawer(group, members);
    };
    memHead.append(memLbl, memToggle);
    cMem.append(memHead);

    const grid = document.createElement('div');
    grid.className = 'qq-gd-members-grid';
    const maxShow = groupMembersExpanded ? members.length : (isOwner ? 13 : 14);
    for (const m of members.slice(0, maxShow)) {
      const cell = document.createElement('div');
      cell.className = 'qq-gd-mem';
      const av = document.createElement('div');
      av.className = 'qq-gd-mem-av';
      fillAvatar(av, m);
      const nm = document.createElement('span');
      nm.className = 'qq-gd-mem-name';
      nm.textContent = m.alias || m.nickname;
      nm.title = `${m.nickname} (#${m.uid})${m.isOwner ? ' · 群主' : ''}`;
      cell.append(av, nm);
      if (isOwner && groupRemoveMode && !m.isOwner) {
        const kick = document.createElement('button');
        kick.type = 'button';
        kick.className = 'qq-gd-mem-kick';
        kick.textContent = '−';
        kick.title = `移出 ${m.nickname}`;
        kick.onclick = async () => {
          if (!confirm(`确定将「${m.nickname}」移出群聊吗？`)) return;
          try {
            await api('/api/groups/leave', { data: { id: group.id, uid: m.uid } });
            toast(`已移出「${m.nickname}」`);
            await refreshAllSidebarData();
            openGroupDrawer(group.id);
          } catch (err) { toast(err.message, true); }
        };
        cell.append(kick);
      }
      grid.append(cell);
    }

    // + 邀请按钮
    const invBtn = document.createElement('button');
    invBtn.type = 'button';
    invBtn.className = 'qq-gd-mem-act';
    invBtn.innerHTML = '<span class="circle">+</span><span class="qq-gd-mem-name">邀请</span>';
    invBtn.onclick = () => openGroupInviteModal(group.id, members);
    grid.append(invBtn);

    // - 移出切换按钮（仅群主）
    if (isOwner) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'qq-gd-mem-act';
      rmBtn.innerHTML = `<span class="circle" style="${groupRemoveMode ? 'border-color:var(--qq-danger);color:var(--qq-danger)' : ''}">−</span><span class="qq-gd-mem-name">${groupRemoveMode ? '完成' : '移出'}</span>`;
      rmBtn.onclick = () => {
        groupRemoveMode = !groupRemoveMode;
        renderGroupDrawer(group, members);
      };
      grid.append(rmBtn);
    }
    cMem.append(grid);
    drawer.append(cMem);

    // 3. 资料管理 & 群公告卡片（p3）
    const cInfo = document.createElement('div');
    cInfo.className = 'qq-gd-card';
    const infoHead = document.createElement('div');
    infoHead.className = 'qq-gd-section-head';
    infoHead.innerHTML = '<span>资料管理与群公告</span>';
    cInfo.append(infoHead);

    if (isOwner) {
      const nameLbl = document.createElement('div');
      nameLbl.className = 'qq-gd-field-label';
      nameLbl.textContent = '群名称';
      const nameInp = document.createElement('input');
      nameInp.className = 'qq-gd-input';
      nameInp.maxLength = 32;
      nameInp.value = group.name;

      const annLbl = document.createElement('div');
      annLbl.className = 'qq-gd-field-label';
      annLbl.textContent = '群公告';
      const annInp = document.createElement('textarea');
      annInp.className = 'qq-gd-textarea';
      annInp.maxLength = 500;
      annInp.placeholder = '输入群公告，成员均可见...';
      annInp.value = group.announcement || '';

      const saveInfoBtn = document.createElement('button');
      saveInfoBtn.type = 'button';
      saveInfoBtn.className = 'qq-send-btn';
      saveInfoBtn.style.height = '34px';
      saveInfoBtn.style.justifySelf = 'end';
      saveInfoBtn.textContent = '保存群资料';
      saveInfoBtn.onclick = async () => {
        try {
          const nextName = nameInp.value.trim();
          await api('/api/groups/settings', {
            data: { id: group.id, name: nextName, announcement: annInp.value.trim() },
          });
          toast('群资料已更新');
          await refreshAllSidebarData();
          if (activeConv?.type === 'group' && activeConv.id === group.id) {
            activeConv.name = nextName;
            $('chat-title').textContent = `${group.myRemark || nextName} (${members.length})`;
          }
          openGroupDrawer(group.id);
        } catch (err) { toast(err.message, true); }
      };
      cInfo.append(nameLbl, nameInp, annLbl, annInp, saveInfoBtn);
    } else {
      const annBox = document.createElement('div');
      annBox.style.fontSize = '.84rem';
      annBox.style.color = 'var(--qq-muted)';
      annBox.style.whiteSpace = 'pre-wrap';
      annBox.textContent = group.announcement || '暂无群公告';
      cInfo.append(annBox);
    }
    drawer.append(cInfo);

    // 4. 我的本群昵称 & 群聊备注（p4）
    const cAlias = document.createElement('div');
    cAlias.className = 'qq-gd-card';

    const aliasLbl = document.createElement('div');
    aliasLbl.className = 'qq-gd-field-label';
    aliasLbl.textContent = '我的本群昵称';
    const aliasInp = document.createElement('input');
    aliasInp.className = 'qq-gd-input';
    aliasInp.maxLength = 24;
    aliasInp.placeholder = `默认显示：${me?.nickname || ''}`;
    aliasInp.value = group.myAlias || '';

    const remarkLbl = document.createElement('div');
    remarkLbl.className = 'qq-gd-field-label';
    remarkLbl.textContent = '群聊备注（仅自己可见）';
    const remarkInp = document.createElement('input');
    remarkInp.className = 'qq-gd-input';
    remarkInp.maxLength = 32;
    remarkInp.placeholder = '填写备注名称...';
    remarkInp.value = group.myRemark || '';

    const saveAlias = async () => {
      try {
        await api('/api/groups/settings', {
          data: { id: group.id, alias: aliasInp.value.trim(), remark: remarkInp.value.trim() },
        });
        toast('已保存个人群设置');
        await refreshAllSidebarData();
        if (activeConv?.type === 'group' && activeConv.id === group.id) {
          activeConv.remark = remarkInp.value.trim();
          $('chat-title').textContent = `${activeConv.remark || group.name} (${members.length})`;
          loadActiveConversationMessages(false);
        }
      } catch (err) { toast(err.message, true); }
    };
    aliasInp.onchange = saveAlias;
    remarkInp.onchange = saveAlias;
    cAlias.append(aliasLbl, aliasInp, remarkLbl, remarkInp);
    drawer.append(cAlias);

    // 5. 发言权限 & 群消息设置（p4：全员禁言 / 设为置顶 / 消息免打扰）
    const cOpts = document.createElement('div');
    cOpts.className = 'qq-gd-card';
    if (isOwner) {
      const muteAllRow = document.createElement('div');
      muteAllRow.className = 'qq-gd-switch-row';
      muteAllRow.innerHTML = '<span>全员禁言</span>';
      muteAllRow.append(makeSwitch(group.muteAll, async val => {
        try {
          await api('/api/groups/settings', { data: { id: group.id, muteAll: val } });
          toast(val ? '已开启全员禁言' : '已关闭全员禁言');
          await refreshAllSidebarData();
        } catch (err) { toast(err.message, true); }
      }));
      cOpts.append(muteAllRow);
    }

    const pinRow = document.createElement('div');
    pinRow.className = 'qq-gd-switch-row';
    pinRow.innerHTML = '<span>设为置顶</span>';
    pinRow.append(makeSwitch(group.myPinned, async val => {
      try {
        await api('/api/groups/settings', { data: { id: group.id, pinned: val } });
        toast(val ? '已置顶该群聊' : '已取消置顶');
        refreshAllSidebarData();
      } catch (err) { toast(err.message, true); }
    }));
    cOpts.append(pinRow);

    const muteRow = document.createElement('div');
    muteRow.className = 'qq-gd-switch-row';
    muteRow.innerHTML = '<span>消息免打扰</span>';
    muteRow.append(makeSwitch(group.myMuted, async val => {
      try {
        await api('/api/groups/settings', { data: { id: group.id, muted: val } });
        toast(val ? '已开启免打扰' : '已关闭免打扰');
        refreshAllSidebarData();
      } catch (err) { toast(err.message, true); }
    }));
    cOpts.append(muteRow);
    drawer.append(cOpts);

    // 6. 退出群聊
    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'qq-gd-leave-btn';
    leaveBtn.textContent = '退出群聊';
    leaveBtn.onclick = async () => {
      if (!confirm(`确定退出群聊「${group.name}」吗？`)) return;
      try {
        await api('/api/groups/leave', { data: { id: group.id } });
        closeGroupDrawer();
        toast('已退出群聊');
        if (activeConv?.type === 'group' && activeConv.id === group.id) {
          activeConv = null;
          $('chat-pane').hidden = true;
          $('empty-stage').hidden = false;
        }
        refreshAllSidebarData();
      } catch (err) { toast(err.message, true); }
    };
    drawer.append(leaveBtn);
  }

  // 群头像上传（128x128 PNG 居中裁剪）
  $('group-avatar-input').onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !detailGroupId) return;
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('请选择 12 MB 以内的图片。');
      const image = await createImageBitmap(file);
      const size = Math.min(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      canvas.getContext('2d').drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 128, 128);
      image.close();
      const b64 = canvas.toDataURL('image/png').split(',')[1];
      await api('/api/groups/avatar', { data: { id: detailGroupId, avatar: b64 } });
      groupAvatarBust = Date.now();
      toast('群头像已更新');
      await refreshAllSidebarData();
      openGroupDrawer(detailGroupId);
    } catch (err) { toast(err.message, true); }
  };

  function openGroupInviteModal(groupId, currentMembers) {
    detailGroupId = groupId;
    $('form-group-invite-dlg').reset();
    const pick = $('invite-group-friends');
    pick.replaceChildren();
    const inGroup = new Set(currentMembers.map(m => m.uid));
    const candidates = friendsCache.filter(f => f.accepted && !inGroup.has(f.uid));
    if (!candidates.length) {
      const span = document.createElement('span');
      span.style.fontSize = '.84rem';
      span.style.color = 'var(--qq-muted)';
      span.textContent = '可直接在下方输入对方平台 UID 邀请入群。';
      pick.append(span);
    } else {
      for (const f of candidates) {
        const label = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.name = 'pickUid';
        cb.value = String(f.uid);
        const txt = document.createElement('span');
        txt.textContent = `${f.nickname} (#${f.uid})`;
        label.append(cb, txt);
        pick.append(label);
      }
    }
    $('dlg-group-invite').showModal();
  }

  $('form-group-invite-dlg').onsubmit = async e => {
    e.preventDefault();
    if (!detailGroupId) return;
    const fd = new FormData(e.target);
    const uids = [...fd.getAll('pickUid'), ...String(fd.get('uids') || '').split(/[\s,，、;；]+/)]
      .map(s => Number(s.trim())).filter(n => Number.isSafeInteger(n) && n > 0);
    if (!uids.length) { toast('请选择或输入有效 UID', true); return; }
    try {
      await api('/api/groups/invite', { data: { id: detailGroupId, uids } });
      $('dlg-group-invite').close();
      toast('已发送入群邀请');
      openGroupDrawer(detailGroupId);
    } catch (err) { toast(err.message, true); }
  };

  // ===================== 启动检测会话 =====================
  (async () => {
    try {
      const { user } = await api('/api/platform/session');
      if (user) {
        rememberAccount(user);
        enterApp(user);
      } else {
        renderLoginScreen();
      }
    } catch {
      renderLoginScreen();
    }
  })();
})();
