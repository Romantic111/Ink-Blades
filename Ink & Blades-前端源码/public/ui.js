'use strict';

// 全站通用交互：自适应导航栏、密码显隐、一键复制、表单无障碍校验、轻提示、确认弹窗、顶栏登录态
(() => {
  if (new URLSearchParams(location.search).get('embed') === '1' || window.self !== window.top) {
    document.documentElement.classList.add('embed-mode');
  }

  // 全站同步白天 / 黑夜模式、强调色与字号（与主壳层 qq-home.js 共享配置）
  function applySharedAppearance(payload) {
    let mode = payload?.themeMode;
    let accent = payload?.accent;
    let fontSize = payload?.fontSize;
    try {
      if (!mode) mode = localStorage.getItem('sjd_qq_theme_v1');
      const cfg = JSON.parse(localStorage.getItem('sjd_qq_settings_v1') || '{}');
      if (!mode && cfg.themeMode) mode = cfg.themeMode;
      if (!accent && cfg.accent) accent = cfg.accent;
      if (!fontSize && cfg.fontSize) fontSize = cfg.fontSize;
    } catch {}
    const resolved = mode === 'dark' ? 'dark'
      : mode === 'light' ? 'light'
      : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = resolved;
    if (accent) {
      document.documentElement.style.setProperty('--user-accent', accent);
      document.documentElement.style.setProperty('--user-accent-dark', accent);
    } else {
      document.documentElement.style.removeProperty('--user-accent');
      document.documentElement.style.removeProperty('--user-accent-dark');
    }
    if (fontSize === 'large') document.documentElement.style.fontSize = '17px';
    else if (fontSize === 'compact') document.documentElement.style.fontSize = '14.5px';
    else document.documentElement.style.fontSize = '';
  }
  applySharedAppearance();
  window.addEventListener('storage', e => {
    if (e.key === 'sjd_qq_theme_v1' || e.key === 'sjd_qq_settings_v1') applySharedAppearance();
  });
  window.addEventListener('message', e => {
    if (e.origin === location.origin && e.data?.type === 'sjd-appearance') {
      applySharedAppearance(e.data);
    }
  });
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => applySharedAppearance());

  // 1. 自适应导航栏：动态测量是否能单行放下，支持桌面悬浮/点击下拉分组与窄屏抽屉展开
  function initNavbar() {
    const header = document.querySelector('.site-header');
    const inner = header?.querySelector('.header-inner');
    const menu = header?.querySelector('.site-menu');
    const trigger = header?.querySelector('.menu-button');
    if (!header || !inner || !menu || !trigger) return;
    const hasPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
    const hasAnchor = typeof CSS !== 'undefined' && CSS.supports?.('position-area', 'block-end');
    const canHover = () => window.matchMedia?.('(hover: hover)').matches;
    const dropdowns = [...menu.querySelectorAll('.nav-dropdown')].map(item => ({
      item,
      btn: item.querySelector('.dropdown-trigger'),
      list: item.querySelector('.dropdown-list'),
      hovering: false,
    })).filter(d => d.btn && d.list);
    let collapsedWidth = 0;

    function positionFallback(btn, list) {
      if (hasAnchor) return;
      const r = btn.getBoundingClientRect();
      const s = list.getBoundingClientRect();
      let top = r.bottom + 8;
      if (top + s.height > window.innerHeight - 12 && r.top - 8 - s.height > 12) top = r.top - 8 - s.height;
      const left = Math.max(12, Math.min(r.left, window.innerWidth - s.width - 12));
      list.style.top = top + 'px';
      list.style.left = left + 'px';
    }

    function syncMenu(wide) {
      if (wide) {
        menu.removeAttribute('popover');
        menu.hidden = false;
        trigger.setAttribute('aria-expanded', 'false');
      } else {
        if (hasPopover) {
          if (!menu.hasAttribute('popover')) menu.setAttribute('popover', 'auto');
        } else {
          menu.hidden = true;
        }
      }
      for (const d of dropdowns) {
        d.hovering = false;
        if (wide && hasPopover) {
          d.list.setAttribute('popover', 'auto');
          d.list.hidden = false;
          d.btn.setAttribute('aria-expanded', 'false');
        } else {
          d.list.removeAttribute('popover');
          d.list.style.top = '';
          d.list.style.left = '';
          const hasCurrent = Boolean(d.list.querySelector('[aria-current="page"]'));
          d.list.hidden = wide ? true : !hasCurrent;
          d.btn.setAttribute('aria-expanded', String(!d.list.hidden));
        }
      }
    }

    function measure(force) {
      const w = inner.clientWidth;
      if (!force && !header.classList.contains('is-wide') && w <= collapsedWidth) return;
      const wasOpen = hasPopover && menu.matches(':popover-open');
      header.classList.add('is-measuring', 'is-wide');
      menu.removeAttribute('popover');
      menu.hidden = false;
      for (const d of dropdowns) { d.list.removeAttribute('popover'); d.list.hidden = true; }
      const fits = inner.scrollWidth <= inner.clientWidth + 1;
      header.classList.toggle('is-wide', fits);
      syncMenu(fits);
      if (!fits) {
        collapsedWidth = w;
        if (wasOpen && hasPopover) { try { menu.showPopover(); } catch {} }
      }
      requestAnimationFrame(() => header.classList.remove('is-measuring'));
    }

    for (const d of dropdowns) {
      d.btn.addEventListener('click', e => {
        const wide = header.classList.contains('is-wide');
        if (wide && hasPopover) {
          if (d.hovering) { d.hovering = false; e.preventDefault(); }
          return;
        }
        e.preventDefault();
        const open = d.list.hidden;
        if (wide) {
          for (const other of dropdowns) if (other !== d) { other.list.hidden = true; other.btn.setAttribute('aria-expanded', 'false'); }
        }
        d.list.hidden = !open;
        d.btn.setAttribute('aria-expanded', String(open));
        if (wide && open) positionFallback(d.btn, d.list);
      });

      if (hasPopover) {
        d.list.addEventListener('toggle', e => {
          const open = e.newState === 'open';
          d.btn.setAttribute('aria-expanded', String(open));
          if (!open) d.hovering = false;
          else positionFallback(d.btn, d.list);
        });
        d.item.addEventListener('pointerenter', e => {
          if (!header.classList.contains('is-wide') || e.pointerType === 'touch' || !canHover()) return;
          if (!d.list.matches(':popover-open')) {
            d.hovering = true;
            try { d.list.showPopover({ source: d.btn }); } catch { try { d.list.showPopover(); } catch {} }
          }
        });
        d.item.addEventListener('pointerleave', e => {
          if (!header.classList.contains('is-wide') || e.pointerType === 'touch' || !d.hovering) return;
          d.hovering = false;
          if (d.list.matches(':popover-open')) { try { d.list.hidePopover(); } catch {} }
        });
        d.item.addEventListener('focusout', e => {
          if (!header.classList.contains('is-wide')) return;
          if (e.relatedTarget && !d.item.contains(e.relatedTarget) && d.list.matches(':popover-open')) {
            d.hovering = false;
            try { d.list.hidePopover(); } catch {}
          }
        });
      }
    }

    if (!hasPopover) {
      trigger.addEventListener('click', () => {
        const open = menu.hidden;
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', e => {
        if (!header.contains(e.target)) {
          if (!menu.hidden && !header.classList.contains('is-wide')) {
            menu.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
          }
          if (header.classList.contains('is-wide')) {
            for (const d of dropdowns) { d.list.hidden = true; d.btn.setAttribute('aria-expanded', 'false'); }
          }
        }
      });
    } else {
      menu.addEventListener('toggle', e => {
        trigger.setAttribute('aria-expanded', String(e.newState === 'open'));
      });
    }

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => measure(false));
      ro.observe(header);
      ro.observe(menu);
    } else {
      window.addEventListener('resize', () => measure(true));
    }
    measure(true);
    document.fonts?.ready.then(() => measure(true));
  }

  // 2. 轻提示（非阻塞、可手动关闭、聚焦暂停倒计时）
  let toastRegion;
  function notify(message, tone = 'info', duration = 4200) {
    if (!message) return;
    if (!toastRegion) {
      toastRegion = document.createElement('div');
      toastRegion.className = 'toast-region';
      toastRegion.setAttribute('role', 'region');
      toastRegion.setAttribute('aria-label', '操作提示');
      document.body.append(toastRegion);
    }
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.dataset.tone = tone;
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    const text = document.createElement('p');
    text.textContent = message;
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭提示');
    close.textContent = '×';
    toast.append(text, close);
    toastRegion.append(toast);

    let timer;
    const dismiss = () => { clearTimeout(timer); toast.remove(); };
    const start = () => {
      clearTimeout(timer);
      if (duration > 0) timer = setTimeout(dismiss, duration);
    };
    close.addEventListener('click', dismiss);
    toast.addEventListener('pointerenter', () => clearTimeout(timer));
    toast.addEventListener('pointerleave', start);
    toast.addEventListener('focusin', () => clearTimeout(timer));
    toast.addEventListener('focusout', start);
    start();
    if (toastRegion.children.length > 4) toastRegion.firstElementChild.remove();
  }

  // 3. 原生 <dialog> 确认弹窗（替代 window.confirm，支持 Esc 与点击遮罩关闭）
  let confirmDialog;
  function confirmAction({ title = '请确认', message = '', okText = '确认', cancelText = '取消', danger = false, explicit = false } = {}) {
    if (confirmDialog?.open) return Promise.resolve(false);
    if (!confirmDialog) {
      confirmDialog = document.createElement('dialog');
      confirmDialog.setAttribute('closedby', 'any');
      confirmDialog.setAttribute('aria-labelledby', 'sjd-confirm-title');
      const body = document.createElement('div');
      body.className = 'dialog-body';
      const h2 = document.createElement('h2');
      h2.id = 'sjd-confirm-title';
      const p = document.createElement('p');
      p.id = 'sjd-confirm-message';
      body.append(h2, p);
      const actions = document.createElement('div');
      actions.className = 'dialog-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.id = 'sjd-confirm-cancel';
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.id = 'sjd-confirm-ok';
      actions.append(cancelBtn, okBtn);
      confirmDialog.append(body, actions);
      document.body.append(confirmDialog);

      if (!('closedBy' in HTMLDialogElement.prototype)) {
        confirmDialog.addEventListener('click', e => {
          if (e.target !== confirmDialog || confirmDialog.getAttribute('closedby')==='none') return;
          const r = confirmDialog.getBoundingClientRect();
          const inside = r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
          if (!inside) confirmDialog.close('cancel');
        });
      }
    }
    const h2 = confirmDialog.querySelector('#sjd-confirm-title');
    confirmDialog.setAttribute('closedby', explicit ? 'none' : 'any');
    confirmDialog.oncancel = explicit ? event => event.preventDefault() : null;
    const p = confirmDialog.querySelector('#sjd-confirm-message');
    const cancelBtn = confirmDialog.querySelector('#sjd-confirm-cancel');
    const okBtn = confirmDialog.querySelector('#sjd-confirm-ok');
    h2.textContent = title;
    p.textContent = message;
    cancelBtn.textContent = cancelText;
    okBtn.textContent = okText;
    okBtn.className = danger ? 'btn-danger' : 'btn-primary';
    confirmDialog.returnValue = '';

    return new Promise(resolve => {
      const onClose = () => {
        confirmDialog.removeEventListener('close', onClose);
        resolve(confirmDialog.returnValue === 'ok');
      };
      confirmDialog.addEventListener('close', onClose);
      cancelBtn.onclick = () => confirmDialog.close('cancel');
      okBtn.onclick = () => confirmDialog.close('ok');
      confirmDialog.showModal();
    });
  }

  // 4. 一键复制（QQ 号 / 群号 / 报名号）
  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-copy]');
    if (!btn) return;
    const text = btn.dataset.copy;
    const label = btn.dataset.copyLabel || '内容';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    const orig = btn.dataset.origText || btn.textContent;
    btn.dataset.origText = orig;
    btn.dataset.copied = '1';
    btn.textContent = '已复制';
    notify('已复制' + label + '：' + text, 'success', 2600);
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = orig;
      delete btn.dataset.copied;
    }, 1800);
  });

  // 5. 密码显隐切换
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-toggle-password]');
    if (!btn) return;
    const input = btn.closest('.input-group')?.querySelector('input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.textContent = show ? '隐藏' : '显示';
  });

  // 6. 表单 :user-invalid 与 aria-invalid 同步（避免首次加载就误报红框）
  function syncAria(el) {
    if (!el.matches?.('input, select, textarea')) return;
    let invalid = false;
    try { invalid = el.matches(':user-invalid'); } catch { invalid = false; }
    el.setAttribute('aria-invalid', String(invalid));
  }
  document.querySelectorAll('input, select, textarea').forEach(el => el.setAttribute('aria-invalid', 'false'));
  document.addEventListener('blur', e => syncAria(e.target), true);
  document.addEventListener('change', e => syncAria(e.target), true);
  document.addEventListener('input', e => {
    if (e.target.getAttribute?.('aria-invalid') === 'true') syncAria(e.target);
  });
  document.addEventListener('invalid', e => syncAria(e.target), true);
  document.addEventListener('reset', e => {
    setTimeout(() => [...(e.target.elements || [])].forEach(el => el.setAttribute('aria-invalid', 'false')));
  }, true);

  // 7. 顶栏登录状态胶囊 + 全局通知铃铛红点
  let avatarBust = 0;
  let notifTimer = null;
  function avatarUrl(uid) {
    return '/api/platform/avatar/' + uid + (avatarBust ? '?v=' + avatarBust : '');
  }
  function bumpAvatar() { avatarBust = Date.now(); }

  function updateBellCount(unread) {
    const bell = document.querySelector('#header-notif');
    if (!bell) return;
    let dot = bell.querySelector('.notif-dot');
    if (unread > 0) {
      if (!dot) {
        dot = document.createElement('span');
        dot.className = 'notif-dot';
        bell.append(dot);
      }
      dot.textContent = unread > 99 ? '99+' : String(unread);
      bell.setAttribute('aria-label', '消息通知（' + unread + ' 条未读）');
    } else {
      dot?.remove();
      bell.setAttribute('aria-label', '消息通知');
    }
  }

  let handlingGroupInvite = false;
  async function pollNotifications() {
    if (document.hidden || handlingGroupInvite) return;
    try {
      const res = await fetch('/api/feed/notifications?count=1', { cache: 'no-store' });
      if (!res.ok) return;
      const { unread, groups, invitations, direct } = await res.json();
      updateBellCount((unread || 0) + (groups || 0) + (invitations || 0));
      for (const link of document.querySelectorAll('a[href="/groups.html"],a[href="/friends.html"]')) {
        const groupLink = link.getAttribute('href') === '/groups.html';
        let badge = link.querySelector('.chat-unread-dot');
        if (groupLink ? groups || invitations : direct) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'chat-unread-dot';
            link.append(badge);
          }
          badge.setAttribute('aria-label',groupLink?'有未读群聊或群邀请':'有未读私信');
        } else badge?.remove();
      }
      if (!invitations || document.querySelector('dialog[open]') || handlingGroupInvite) return;
      handlingGroupInvite = true;
      try {
        const response = await fetch('/api/groups/invitations',{cache:'no-store'});
        if (!response.ok) return;
        const invite = (await response.json()).invitations[0];
        if (!invite || document.hidden || document.querySelector('dialog[open]')) return;
        const accepted = await confirmAction({
          title:'群聊邀请', message:invite.inviter+' 邀请你加入「'+invite.name+'」。',
          okText:'加入群聊', cancelText:'拒绝', explicit:true,
        });
        const result = await fetch('/api/groups/invitations',{
          method:'POST', headers:{'Content-Type':'application/json','X-SJD-Request':'1'},
          body:JSON.stringify({id:invite.id,action:accepted?'accept':'decline'}),
        });
        if (!result.ok) {
          notify((await result.json()).error || '邀请处理失败。','error');
          return;
        }
        if (accepted) notify('已加入「'+invite.name+'」。','success');
        document.dispatchEvent(new Event('sjd-group-invitation'));
      } finally {
        handlingGroupInvite = false;
      }
    } catch {}
  }

  function ensureBell(chip, loggedIn) {
    document.querySelector('#header-notif')?.remove();
    if (!loggedIn) {
      if (notifTimer) { clearInterval(notifTimer); notifTimer = null; }
      return;
    }
    pollNotifications();
    if (!notifTimer) notifTimer = setInterval(pollNotifications, 10000);
  }

  function renderUserChip(user) {
    const chip = document.querySelector('#header-user');
    if (!chip) return;
    ensureBell(chip, Boolean(user));
    const avatar = chip.querySelector('.avatar');
    const name = chip.querySelector('.name');
    let lv = chip.querySelector('.lv-pill');
    if (user) {
      chip.dataset.state = 'user';
      if (avatar) {
        if (user.hasAvatar && user.uid) {
          const img = document.createElement('img');
          img.src = avatarUrl(user.uid);
          img.alt = '';
          avatar.replaceChildren(img);
        } else {
          avatar.textContent = Array.from(user.nickname || 'D')[0];
        }
      }
      if (name) name.textContent = user.nickname;
      if (user.level) {
        if (!lv) {
          lv = document.createElement('span');
          lv.className = 'lv-pill';
          chip.append(lv);
        }
        lv.textContent = 'Lv' + user.level;
      }
      chip.href = '/profile.html';
      chip.title = '查看个人主页（UID ' + (user.uid ?? '—') + '）';
    } else {
      chip.dataset.state = 'guest';
      if (avatar) avatar.textContent = '';
      if (name) name.textContent = '登录 / 注册';
      if (lv) lv.remove();
      chip.href = '/#account';
      chip.title = '前往登录或注册平台账号';
    }
  }

  async function refreshHeaderUser() {
    const chip = document.querySelector('#header-user');
    if (!chip || document.querySelector('#platform-form, #chat-form, #profile-card, [data-community], [data-feed-page], [data-columns-page]')) return;
    try {
      const res = await fetch('/api/platform/session', { cache: 'no-store' });
      if (!res.ok) return;
      const { user } = await res.json();
      renderUserChip(user);
    } catch {}
  }

  // 8. 公告页日程时间轴自动标注「未开始 / 进行中 / 已结束」
  function initWindows() {
    const now = Date.now();
    for (const el of document.querySelectorAll('[data-start][data-end]')) {
      const start = Date.parse(el.dataset.start);
      const end = Date.parse(el.dataset.end);
      const state = now < start ? 'upcoming' : now >= end ? 'past' : 'live';
      el.dataset.windowState = state;
      const badge = el.querySelector('.window-badge');
      if (badge) {
        badge.textContent = { upcoming: '未开始', live: '进行中', past: '已结束' }[state];
        badge.dataset.tone = { upcoming: 'muted', live: 'ok', past: 'muted' }[state];
      }
    }
  }

  // 9. 规则页目录滚动高亮（IntersectionObserver Scrollspy）
  function initScrollspy() {
    const nav = document.querySelector('.rules-nav');
    if (!nav) return;
    const links = new Map([...nav.querySelectorAll('a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
    const sections = [...links.keys()].map(id => document.getElementById(id)).filter(Boolean);
    if (!sections.length) return;
    const setCurrent = id => {
      for (const [key, link] of links) {
        if (key === id) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    };
    if (typeof IntersectionObserver !== 'function') { setCurrent(sections[0].id); return; }
    const visible = new Set();
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target.id);
        else visible.delete(entry.target.id);
      }
      if (visible.size) {
        const first = sections.find(s => visible.has(s.id));
        if (first) setCurrent(first.id);
      }
    }, { rootMargin: '-80px 0px -60% 0px' });
    sections.forEach(s => io.observe(s));
    setCurrent(location.hash.slice(1) || sections[0].id);
  }

  // 10. 全局 Emoji 选择器（支持任意 <input> / <textarea>，插入光标处并同步字数统计）
  const EMOJI_GROUPS = [
    ['常用', ['😀','😂','🤣','🥹','😍','😎','🤔','😅','😭','😡','🤯','🥳','👍','👎','🙏','👏','🤝','🎉','🔥','💯','❤️','❤️‍🔥','✨','⭐']],
    ['对局', ['⚔️','🛡️','🏹','⚡','💥','🃏','🎲','🎯','🏆','🥇','💎','💰','👑','🐉','🦅','🐺','🦊','🐝','🪨','🚩','📢','🔍','💡','📌']],
    ['互动', ['👌','✌️','🤞','🫶','👀','🧠','💀','👻','🤡','🫡','🤗','🤭','😴','🥶','🥵','😱','🤩','😈','😇','🤙','💪','🫶','🎊','💬']],
  ];
  let emojiPanel = null;
  let emojiTarget = null;
  let emojiAnchor = null;

  function insertAtCursor(el, text) {
    if (!el) return;
    el.focus();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    if (el.maxLength > 0 && next.length > el.maxLength) return;
    el.value = next;
    const pos = start + text.length;
    try { el.setSelectionRange(pos, pos); } catch {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function closeEmojiPicker() {
    if (!emojiPanel) return;
    emojiPanel.hidden = true;
    if (emojiAnchor) emojiAnchor.setAttribute('aria-expanded', 'false');
    emojiTarget = null;
    emojiAnchor = null;
  }

  function openEmojiPicker(button, target) {
    if (!target) return;
    if (emojiPanel && !emojiPanel.hidden && emojiAnchor === button) {
      closeEmojiPicker();
      return;
    }
    if (!emojiPanel) {
      emojiPanel = document.createElement('div');
      emojiPanel.className = 'emoji-popover';
      emojiPanel.setAttribute('role', 'dialog');
      emojiPanel.setAttribute('aria-label', '选择表情');
      const tabs = document.createElement('div');
      tabs.className = 'emoji-tabs';
      const grid = document.createElement('div');
      grid.className = 'emoji-grid';
      const renderGroup = idx => {
        tabs.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === idx)));
        grid.replaceChildren(...EMOJI_GROUPS[idx][1].map(ch => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = ch;
          b.onclick = () => insertAtCursor(emojiTarget, ch);
          return b;
        }));
      };
      EMOJI_GROUPS.forEach(([label], i) => {
        const t = document.createElement('button');
        t.type = 'button';
        t.textContent = label;
        t.onclick = () => renderGroup(i);
        tabs.append(t);
      });
      emojiPanel.append(tabs, grid);
      document.body.append(emojiPanel);
      renderGroup(0);

      document.addEventListener('click', e => {
        if (emojiPanel.hidden) return;
        if (emojiPanel.contains(e.target) || emojiAnchor?.contains(e.target)) return;
        closeEmojiPicker();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !emojiPanel.hidden) closeEmojiPicker();
      });
    }
    emojiTarget = target;
    emojiAnchor = button;
    button.setAttribute('aria-expanded', 'true');
    emojiPanel.hidden = false;
    const r = button.getBoundingClientRect();
    const pr = emojiPanel.getBoundingClientRect();
    let top = r.top - pr.height - 8;
    if (top < 12) top = r.bottom + 8;
    const left = Math.max(12, Math.min(r.left, window.innerWidth - pr.width - 12));
    emojiPanel.style.top = top + 'px';
    emojiPanel.style.left = left + 'px';
  }

  function makeEmojiButton(target, label = '表情') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-btn';
    b.setAttribute('aria-label', '插入表情');
    b.setAttribute('aria-expanded', 'false');
    b.textContent = '😊 ' + label;
    b.addEventListener('click', () => openEmojiPicker(b, target));
    return b;
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-emoji-for]');
    if (!btn) return;
    const target = document.querySelector(btn.dataset.emojiFor);
    openEmojiPicker(btn, target);
  });

  initNavbar();
  initWindows();
  initScrollspy();
  refreshHeaderUser();

  window.SJD = { notify, confirmAction, renderUserChip, avatarUrl, bumpAvatar, updateBellCount, makeEmojiButton, openEmojiPicker };
})();
