'use strict';

const byId = id => document.getElementById(id);
const fields = [['prompt', '格位题目'], ['skill', '技能文本'], ['explanation', '设计说明'], ['example', '设计思路']];
const phases = { waiting: '等待主办开赛', move: '限时选格', submission: '开放投稿', review: '评委阅卷中', settled: '撤离、救援操作阶段', finished: '比赛已结束' };
const phaseTones = { waiting: 'muted', move: 'live', submission: 'ok', review: 'warn', settled: 'info', finished: 'muted' };
const matchLabel = id => '第 ' + (Math.floor((id - 1) / 30) + 1) + ' 局 · 第 ' + ((id - 1) % 30 + 1) + ' 轮';
const funds = value => Number((value ?? 0).toFixed(2)) + 'w';
const ROLE_LABELS = { player: '参赛选手', judge: '赛事评委', admin: '主办方' };

let entries = [], assignments = [], adminAssignments = [], registrationsCache = [], appealsCache = [];
let activeCell = null, activeCode = null, regFilter = 'all', appealFilter = 'all';
let gameRole, gameState, gamePending = false, renderKey, taskPreference, editorCode;
const taskDrafts = new Map();
let timeOffset = 0;

function status(message, tone = 'info') {
  const el = byId('status');
  el.textContent = message || '';
  if (message) el.dataset.tone = tone;
  else delete el.dataset.tone;
  if (message) window.SJD?.notify(message, tone);
}

async function api(path, data) {
  const response = await fetch('/review/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '请求失败');
  return result;
}

function action(control, event, handler) {
  byId(control)?.addEventListener(event, async e => {
    if (event === 'submit') e.preventDefault();
    try { await handler(e); } catch (error) { status(error.message, 'error'); }
  });
}

const formData = form => Object.fromEntries(new FormData(form));

function options(target, values) {
  const previous = target.value;
  target.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
  if (values.some(([value]) => String(value) === previous)) target.value = previous;
}

function appendText(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function boardFor(grid, version) {
  const legacy = version === 1;
  const image = grid.parentElement.querySelector('img');
  const source = legacy ? '/map.png' : '/match-map.png';
  if (image.getAttribute('src') !== source) image.setAttribute('src', source);
  image.width = legacy ? 1620 : 1382;
  image.height = legacy ? 1620 : 1640;
  image.alt = legacy ? '航天基地旧版 E1 至 M9 赛图' : '航天基地 A1 至 K9 比赛地图';
  grid.style.gridTemplateColumns = 'repeat(' + (legacy ? 9 : 11) + ',1fr)';
  return legacy ? 68 : 64;
}

function clockText(seconds) {
  if (seconds === null) return '—';
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

function updateClock() {
  if (!gameState) return;
  const { round, phase, deadline } = gameState;
  const remaining = phase === 'move' ? Math.max(0, Math.ceil((deadline - Date.now() - timeOffset) / 1000)) : null;
  if (gameRole === 'player') byId('player-clock').textContent = clockText(remaining);
  if (gameRole === 'admin') {
    byId('game-phase').textContent = (round ? matchLabel(round) + ' · ' : '')
      + (gameState.drawError ?? phases[phase])
      + (remaining === null ? '' : ' · 剩余 ' + clockText(remaining));
  }
}

// ---------- 评委端 ----------
function getScoreDecision() {
  return byId('score').querySelector('input[name="decision"]:checked')?.value || 'qualified';
}

function syncDecision() {
  const form = byId('score');
  const qualified = getScoreDecision() === 'qualified';
  byId('score-numbers').hidden = !qualified;
  for (const field of ['base', 'spirit']) {
    form.elements[field].disabled = !qualified;
    form.elements[field].required = qualified;
  }
  form.elements.comment.required = !qualified;
  byId('comment-label').textContent = qualified ? '评语（可选）' : '不合格原因（必填）';
}

function pickNextUnscored(current) {
  const next = current.find(e => !e.decision && e.code !== activeCode) || current.find(e => !e.decision);
  if (!next) return false;
  activeCell = next.cell;
  activeCode = next.code;
  renderJudge();
  return true;
}

function renderJudge() {
  const round = Number(byId('round').value);
  const current = entries.filter(entry => entry.round === round);
  const doneCount = current.filter(entry => entry.decision).length;
  byId('judge-progress-text').textContent = doneCount + ' / ' + current.length + ' 已评';
  byId('judge-progress-bar').style.width = current.length ? Math.round(doneCount / current.length * 100) + '%' : '0%';
  byId('judge-next-todo').disabled = doneCount >= current.length;

  const firstColumn = boardFor(byId('cells'), current[0]?.mapVersion);
  const locations = [...new Set(current.map(entry => entry.cell))].sort();
  if (!locations.includes(activeCell)) activeCell = locations[0] ?? null;

  byId('cells').replaceChildren();
  for (const cell of locations) {
    const items = current.filter(entry => entry.cell === cell);
    const finished = items.filter(entry => entry.decision).length;
    const button = appendText(byId('cells'), 'button', cell);
    button.type = 'button';
    if (finished === items.length) button.classList.add('is-done');
    button.style.gridColumn = cell.charCodeAt(0) - firstColumn;
    button.style.gridRow = cell.slice(1);
    button.setAttribute('aria-pressed', String(cell === activeCell));
    button.setAttribute('aria-label', cell + '，' + finished + ' / ' + items.length + ' 已评');
    button.onclick = () => { activeCell = cell; activeCode = null; renderJudge(); };
  }

  byId('cell-title').textContent = activeCell ? activeCell + ' · 设计作品' : (locations.length ? '选择亮起的格位' : '暂无已开放的作品');
  byId('queue').replaceChildren();
  byId('work').replaceChildren();
  const list = current.filter(entry => entry.cell === activeCell);
  const active = list.find(entry => entry.code === activeCode) || list[0];
  activeCode = active?.code;
  byId('score').hidden = !active;
  const badge = byId('work-badge');
  badge.hidden = !active;

  for (const entry of list) {
    const button = appendText(byId('queue'), 'button', entry.code + (entry.decision ? ' · 已评' : ' · 待评'));
    button.type = 'button';
    if (entry.decision) button.classList.add('is-done');
    button.setAttribute('aria-pressed', String(entry === active));
    button.onclick = () => { activeCode = entry.code; renderJudge(); };
  }
  if (!active) return;

  badge.textContent = active.decision ? (active.decision === 'qualified' ? '已评 · 合格' : '已评 · 不合格') : '待评分';
  badge.dataset.tone = active.decision ? (active.decision === 'qualified' ? 'ok' : 'danger') : 'warn';

  for (const [name, label] of fields) {
    const section = document.createElement('section');
    section.className = 'work';
    appendText(section, 'h3', label);
    appendText(section, 'p', active[name]);
    byId('work').append(section);
  }
  const form = byId('score');
  const decision = active.decision || 'qualified';
  form.querySelectorAll('input[name="decision"]').forEach(r => { r.checked = r.value === decision; });
  form.elements.base.value = active.base ?? '';
  form.elements.spirit.value = active.spirit ?? 0;
  form.elements.comment.value = active.comment ?? '';
  syncDecision();
}

async function loadJudge() {
  const data = await api('review');
  entries = data.entries;
  const rounds = [...new Set(entries.map(entry => entry.round))].sort((a, b) => b - a);
  options(byId('round'), rounds.map(round => [round, matchLabel(round)]));
  renderJudge();
}

async function saveJudgeScore(advance) {
  const form = byId('score');
  if (!form.reportValidity()) return;
  const data = formData(form);
  const btn = advance ? byId('score-save-next') : byId('score-submit');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    await api('score', {
      code: activeCode,
      decision: getScoreDecision(),
      base: form.elements.base.valueAsNumber,
      spirit: form.elements.spirit.valueAsNumber,
      comment: data.comment,
    });
    await loadJudge();
    if (advance) {
      const round = Number(byId('round').value);
      const moved = pickNextUnscored(entries.filter(e => e.round === round));
      status(moved ? '评分已保存，已切至下一份待评作品。' : '评分已保存，本轮作品已全部评完！', 'success');
    } else {
      status('评分已保存。', 'success');
    }
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
}

action('round', 'change', () => { activeCell = null; activeCode = null; renderJudge(); });
action('reload', 'click', async () => { await loadJudge(); status('已刷新作品列表。', 'success'); });
action('judge-next-todo', 'click', () => {
  const round = Number(byId('round').value);
  if (!pickNextUnscored(entries.filter(e => e.round === round))) status('本轮所有作品均已评完。', 'success');
});
byId('score').querySelectorAll('input[name="decision"]').forEach(r => r.addEventListener('change', syncDecision));
action('score', 'submit', () => saveJudgeScore(false));
action('score-save-next', 'click', () => saveJudgeScore(true));

// ---------- 选手端 ----------
function updateSubmitCounts() {
  const form = byId('submit');
  if (!form) return;
  for (const name of ['skill', 'explanation', 'example']) {
    const counter = form.querySelector(`[data-count-for="${name}"]`);
    if (counter) counter.textContent = form.elements[name].value.length + ' 字';
  }
}

document.querySelectorAll('.player-tabs [role="tab"]').forEach(tab => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.ptab;
    document.querySelectorAll('.player-tabs [role="tab"]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    document.querySelectorAll('.player-pane').forEach(p => { p.hidden = p.dataset.ppane !== key; });
  });
});

function updatePlayerRecords(next, previous) {
  byId('player-records').hidden = !next.enrolled;
  const resLink = byId('player-results-link');
  if (resLink) resLink.hidden = !(next.published || next.phase === 'finished');
  if (!next.enrolled) return;

  if (JSON.stringify(next.scores) !== JSON.stringify(previous?.scores)) {
    const list = byId('player-scores');
    const items = next.scores ?? [];
    byId('ptab-count-scores').textContent = String(items.length);
    list.replaceChildren();
    if (!items.length) {
      appendText(list, 'p', '暂无评委评分记录。').className = 'muted';
    } else {
      for (const r of items) {
        const card = document.createElement('article');
        card.className = 'record-card';
        const head = document.createElement('div');
        head.className = 'record-head';
        appendText(head, 'strong', matchLabel(r.round) + ' · ' + r.cell + ' · ' + (r.kind === 'switch' ? '拉闸题' : '格位题'));
        const badge = appendText(head, 'span', r.decision === 'qualified' ? '基础分 ' + r.base + ' / 豪意 ' + (r.spirit > 0 ? '+' : '') + r.spirit : '不合格');
        badge.className = 'badge';
        badge.dataset.tone = r.decision === 'qualified' ? 'ok' : 'danger';
        card.append(head);
        const meta = document.createElement('div');
        meta.className = 'record-meta';
        appendText(meta, 'span', '评委：' + r.judge);
        card.append(meta);
        if (r.comment) appendText(card, 'p', r.comment).className = 'record-body';
        list.append(card);
      }
    }
  }

  if (JSON.stringify(next.ledger) !== JSON.stringify(previous?.ledger)) {
    const tbody = byId('player-ledger');
    const items = next.ledger ?? [];
    byId('ptab-count-ledger').textContent = String(items.length);
    tbody.replaceChildren();
    if (!items.length) {
      const tr = document.createElement('tr');
      const td = appendText(tr, 'td', '暂无现金流水记录。');
      td.colSpan = 4;
      td.className = 'muted';
      tbody.append(tr);
    } else {
      for (const r of items) {
        const tr = document.createElement('tr');
        appendText(tr, 'td', matchLabel(r.round));
        appendText(tr, 'td', r.reason);
        const dTd = appendText(tr, 'td', (r.delta > 0 ? '+' : '') + funds(r.delta));
        dTd.className = r.delta >= 0 ? 'delta-pos' : 'delta-neg';
        appendText(tr, 'td', funds(r.balance)).className = 'mono';
        tbody.append(tr);
      }
    }
  }

  if (JSON.stringify(next.appeals) !== JSON.stringify(previous?.appeals)) {
    const list = byId('player-appeals');
    const items = next.appeals ?? [];
    byId('ptab-count-appeals').textContent = String(items.length);
    list.replaceChildren();
    if (!items.length) {
      appendText(list, 'p', '暂无复核申诉记录。').className = 'muted';
    } else {
      for (const r of items) {
        const card = document.createElement('article');
        card.className = 'record-card';
        const head = document.createElement('div');
        head.className = 'record-head';
        appendText(head, 'strong', matchLabel(r.round) + ' · ' + r.kind + '复核');
        const badge = appendText(head, 'span', r.reply ? (r.accepted ? '已采纳' : '未采纳') : '待主办处理');
        badge.className = 'badge';
        badge.dataset.tone = r.reply ? (r.accepted ? 'ok' : 'danger') : 'warn';
        card.append(head);
        appendText(card, 'p', r.body).className = 'record-body';
        if (r.reply) appendText(card, 'p', '主办回复：' + r.reply).className = 'record-reply';
        list.append(card);
      }
    }
  }

  const values = [];
  for (let i = 1; i <= next.roundIndex; i++) {
    if (i === next.roundIndex && next.phase === 'move') break;
    values.push([(next.match - 1) * 30 + i, '第 ' + i + ' 轮']);
  }
  const form = byId('player-appeal-form');
  form.hidden = !values.length || next.published;
  if (JSON.stringify(values) !== form.dataset.rounds) {
    options(form.elements.round, [...values].reverse());
    form.dataset.rounds = JSON.stringify(values);
  }
}

action('player-appeal-form', 'submit', async e => {
  if (!e.target.reportValidity()) return;
  const btn = byId('appeal-submit');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    const data = formData(e.target);
    await api('gameAppeal', { ...data, round: Number(data.round) });
    e.target.elements.body.value = '';
    await loadGame();
    status('复核申请已提交，请等待主办处理。', 'success');
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
});

action('drop-request', 'click', async () => {
  const round = gameState.round;
  const ok = await window.SJD.confirmAction({
    title: '确认申请丢包撤离',
    message: '丢包撤离每局限 1 人，将在本轮操作窗口关闭时统一按当轮基础评审总分择优。获选者带出当前结算余额的 50% 并退出后续轮次。确认申请吗？',
    okText: '确认申请',
  });
  if (!ok) return;
  await api('gameDrop', { round });
  await loadGame();
  status('已申请丢包撤离，等待主办关闭本轮操作窗口统一结算。', 'success');
});

function renderAppeals() {
  const list = byId('admin-appeals');
  if (!list) return;
  list.replaceChildren();
  const pendingCount = appealsCache.filter(a => !a.reply).length;
  const tabBadge = byId('tab-count-appeal');
  if (tabBadge) tabBadge.textContent = pendingCount ? pendingCount + ' 待办' : String(appealsCache.length);

  const filtered = appealFilter === 'pending' ? appealsCache.filter(a => !a.reply)
    : appealFilter === 'resolved' ? appealsCache.filter(a => Boolean(a.reply))
    : appealsCache;

  if (!filtered.length) {
    appendText(list, 'p', '当前筛选条件下暂无复核申请。').className = 'muted';
    return;
  }
  for (const entry of filtered) {
    const item = document.createElement('article');
    item.className = 'appeal-card';
    const head = document.createElement('div');
    head.className = 'appeal-card-head';
    appendText(head, 'h3', matchLabel(entry.round) + ' · 选手 #' + entry.playerId + ' · ' + entry.kind + '复核');
    const badge = appendText(head, 'span', entry.reply ? (entry.accepted ? '已采纳' : '未采纳') : '待处理');
    badge.className = 'badge';
    badge.dataset.tone = entry.reply ? (entry.accepted ? 'ok' : 'danger') : 'warn';
    item.append(head);

    appendText(item, 'p', entry.body).className = 'record-body';
    if (entry.reply) {
      appendText(item, 'p', '处理结论：' + entry.reply).className = 'record-reply';
      list.append(item);
      continue;
    }

    const reply = document.createElement('textarea');
    reply.rows = 2;
    reply.maxLength = 2000;
    reply.placeholder = '填写复核处理结论与说明…';
    reply.setAttribute('aria-label', '复核处理结论');
    item.append(reply);

    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const [accepted, label, cls] of [[true, '采纳申诉', 'btn-sm btn-primary'], [false, '不采纳', 'btn-sm btn-danger']]) {
      const button = appendText(row, 'button', label);
      button.type = 'button';
      button.className = cls;
      button.addEventListener('click', async () => {
        if (!reply.value.trim()) { status('请先填写处理结论。', 'warn'); reply.focus(); return; }
        for (const b of row.children) b.disabled = true;
        button.setAttribute('aria-busy', 'true');
        try {
          await api('gameResolveAppeal', { id: entry.id, accepted, body: reply.value });
          await loadAppeals();
          status('复核结论已保存。', 'success');
        } catch (error) {
          status(error.message, 'error');
          for (const b of row.children) b.disabled = false;
          button.removeAttribute('aria-busy');
        }
      });
    }
    item.append(row);
    list.append(item);
  }
}

document.querySelector('#appeal-filters')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-appeal-filter]');
  if (!btn) return;
  appealFilter = btn.dataset.appealFilter;
  document.querySelectorAll('#appeal-filters [data-appeal-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  renderAppeals();
});

async function loadAppeals() {
  appealsCache = (await api('gameAppeals')).appeals;
  renderAppeals();
}

action('game-appeals', 'click', async () => { await loadAppeals(); status('复核列表已刷新。', 'success'); });
action('game-publish', 'click', async () => {
  const ok = await window.SJD.confirmAction({
    title: '确认公布赛事结果',
    message: '确认后将在「赛事成绩」页公开个人榜、小队榜、奖金与非洲之心四项隐藏条件，并关闭复核提交入口。确认公示吗？',
    okText: '确认公示',
  });
  if (!ok) return;
  await api('gamePublish', {});
  status('赛事结果已正式公示。', 'success');
});

function renderActionStatus(next, previous) {
  byId('pull-switch').hidden = !next.canPull;
  byId('withdraw').hidden = !next.canExit;
  const drop = byId('drop-request');
  drop.hidden = next.phase !== 'settled' || (!next.canDrop && !next.dropRequested);
  drop.disabled = Boolean(next.dropRequested);
  drop.textContent = next.dropRequested ? '已申请丢包 · 等待结算' : '申请丢包撤离';
  updatePlayerRecords(next, previous);

  const field = byId('field-status');
  field.replaceChildren();
  if (next.eliminated) {
    const p = appendText(field, 'div', '你已在本局被淘汰，本局剩余轮次无法行动。');
    p.className = 'alert';
    p.dataset.tone = 'error';
  } else if (next.downed) {
    const p = appendText(field, 'div', '你当前处于濒死状态（无法移动、投稿或撤离），等待队友同格提交合格设计进行救援。');
    p.className = 'alert';
    p.dataset.tone = 'warn';
  }
  if (next.combat) {
    const p = appendText(field, 'div', next.combat.team
      ? '本轮同格对决结果：胜方队伍 ' + next.combat.team + '（胜方代表 #' + next.combat.representative + '）'
      : '本轮同格对决结果：多队存活，本格本轮无胜方。');
    p.className = 'alert';
    p.dataset.tone = 'info';
  }
  if (next.recon) {
    const box = document.createElement('div');
    box.className = 'alert';
    box.dataset.tone = 'success';
    const wrap = document.createElement('div');
    if (next.recon.length) {
      appendText(wrap, 'strong', '瞭望侦察情报（覆盖区内仍在场选手）：');
      const chips = document.createElement('div');
      chips.className = 'recon-chips';
      for (const item of next.recon) appendText(chips, 'span', item.cell + ' · #' + item.id).className = 'recon-chip';
      wrap.append(chips);
    } else {
      appendText(wrap, 'span', '瞭望侦察情报：本轮结束时覆盖区内无在场选手。');
    }
    box.append(wrap);
    field.append(box);
  }
  if (next.rescueTargets?.length) {
    const box = document.createElement('div');
    box.className = 'alert';
    box.dataset.tone = 'warn';
    appendText(box, 'span', '同格有可救援的濒死队友（本轮可救援 1 人，获救后下轮恢复行动）：');
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const target of next.rescueTargets) {
      const button = appendText(row, 'button', '救援队友 #' + target.id);
      button.type = 'button';
      button.className = 'btn-sm btn-primary';
      button.onclick = async () => {
        const ok = await window.SJD.confirmAction({
          title: '确认救援队友',
          message: '确认救援队友 #' + target.id + '？每轮操作阶段限救 1 人，获救者下一轮恢复行动。',
          okText: '确认救援',
        });
        if (!ok) return;
        button.disabled = true;
        try {
          await api('gameRescue', { round: next.round, target: target.id });
          await loadGame();
          status('救援成功，队友 #' + target.id + ' 将于下轮恢复行动。', 'success');
        } catch (error) {
          button.disabled = false;
          status(error.message, 'error');
        }
      };
    }
    box.append(row);
    field.append(box);
  }
  const sw = byId('switch-status');
  const swText = next.pulled
    ? next.exitOpen ? 'F6 拉闸撤离点已开放！位于 F6 且可行动即可点击撤离。'
      : next.opens
        ? next.opens > 30 ? '本局剩余轮次不足以开放 F6 撤离点。' : '双闸已拉下 · F6 撤离点将于第 ' + next.opens + ' 轮结算后开放。'
        : '拉闸进度：已拉下 ' + next.pulled.length + ' / 2 闸' + (next.pulled.length ? '（' + next.pulled.join('、') + '）' : '')
    : '';
  sw.textContent = swText;
  sw.hidden = !swText;
  sw.dataset.tone = next.exitOpen ? 'success' : 'info';

  const rw = byId('action-reward');
  const rwText = next.action?.cash > 0 ? '本轮行动报酬：+' + funds(next.action.cash) : '';
  rw.textContent = rwText;
  rw.hidden = !rwText;

  const hc = byId('heart-clue');
  const hcText = next.action?.clue ? '骇爪线索（非洲之心）：' + next.action.clue : '';
  hc.textContent = hcText;
  hc.hidden = !hcText;

  if (JSON.stringify(next.safes) !== JSON.stringify(previous?.safes)) {
    byId('safe-questions').hidden = !next.safes?.length;
    byId('safe-question-list').replaceChildren();
    for (const item of next.safes ?? []) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.className = 'mono rarity-' + item.rarity;
      strong.textContent = item.cell + ' [' + item.rarity + '] ';
      li.append(strong, item.prompt);
      byId('safe-question-list').append(li);
    }
  }
}

async function renderGamePlayer(next, loadForm) {
  const holder = byId('player-cells');
  const firstColumn = boardFor(holder, next.mapVersion);
  holder.replaceChildren();
  for (const cell of ['F1', 'E6', 'G7']) {
    const col = cell.charCodeAt(0) - firstColumn;
    if (col < 1) continue;
    const marker = appendText(holder, 'span', '瞭望');
    marker.classList.add('lookout-marker');
    marker.style.gridColumn = col;
    marker.style.gridRow = cell.slice(1);
    marker.title = cell + ' 瞭望台';
  }
  for(const item of next.searched ?? []){
    const col=item.cell.charCodeAt(0)-firstColumn;
    if(col<1)continue;
    const mark=appendText(holder,'span','已搜');
    mark.classList.add('searched-marker');
    mark.style.gridColumn=col;
    mark.style.gridRow=item.cell.slice(1);
    mark.title=item.cell+' · 第 '+item.round+' 轮已搜';
  }
  const locations = new Set([...(next.allowed ?? []), next.cell].filter(Boolean));
  byId('position').textContent = next.cell
    ? '当前位置：' + next.cell + (next.moveLocked ? ' · 首次落点已确认' : next.planned ? ' · 已预选前往 ' + next.planned : '')
    : '开赛后将在此显示你的出生点。';

  for (const cell of [...locations].sort()) {
    const enabled = next.phase === 'move' && next.allowed?.includes(cell);
    const marker = appendText(holder, enabled ? 'button' : 'span', cell);
    marker.style.gridColumn = cell.charCodeAt(0) - firstColumn;
    marker.style.gridRow = cell.slice(1);
    if (cell === next.cell) marker.classList.add('current');
    if (!enabled) continue;
    marker.type = 'button';
    marker.setAttribute('aria-pressed', String(cell === next.planned));
    marker.setAttribute('aria-label', cell === next.cell ? '留在 ' + cell : '移动到 ' + cell);
    marker.onclick = async () => {
      if(next.firstMove&&!await window.SJD.confirmAction({title:'确认首次落点',message:'确认前往 '+cell+'？首次落点确认后不能更改。',okText:'确认落点'}))return;
      try {
        await api('gameMove', { cell, round: next.round });
        await loadGame();
        status(next.firstMove?'已确认前往 '+cell+'，可查看题目并投稿。':'已预选 '+cell+'，倒计时结束前可随时改选。', 'success');
      } catch (error) {
        status(error.message, 'error');
        await loadGame().catch(() => {});
      }
    };
  }

  const questions = next.questions ?? [];
  const picker = byId('task-picker');
  options(picker, questions.map(q => [q.kind, q.kind === 'switch' ? '独立拉闸题' : '格位题']));
  if (taskPreference && questions.some(q => q.kind === taskPreference)) picker.value = taskPreference;
  byId('task-picker-label').hidden = questions.length < 2;
  const question = questions.find(q => q.kind === picker.value);

  const meta = byId('prompt-meta');
  if (question) {
    meta.hidden = false;
    byId('prompt-kind').textContent = question.kind === 'switch' ? '独立拉闸题' : question.firstTask ? '首步题' : '格位题';
    const rBadge = byId('prompt-rarity');
    rBadge.textContent = question.rarity + '题';
    rBadge.className = 'badge rarity-' + question.rarity;
    byId('prompt-cash').textContent = (question.firstTask ? '合格后首步资金 ' : '合格物资 ') + funds(question.cash);
    byId('prompt').textContent = question.prompt;
  } else {
    meta.hidden = true;
    byId('prompt').textContent = next.phase === 'move'
      ? (next.firstMove?'确认首次落点后可立即查看题目并投稿。':'选格结算后将在此显示本轮是否需要投稿。')
      : next.enrolled ? '本轮当前无需投稿。' : '开赛后按落点揭题。';
  }

  const previousTask=question?(next.previousTasks?.[question.kind]??(question.kind==='normal'?next.previousTask:null)):null;
  byId('previous-task').hidden=!previousTask;
  byId('previous-task-content').textContent=previousTask?[previousTask.prompt,previousTask.skill,previousTask.explanation,previousTask.example].filter(Boolean).join('\n\n'):'';
  const form = byId('submit');
  form.hidden = !question;
  if (!question) return;

  const canSubmit=next.phase==='submission'||next.moveLocked;
  if (loadForm) {
    assignments = (await api('player')).assignments;
    const current = assignments.find(item => item.round === next.round && item.kind === question.kind);
    const draft = taskDrafts.get(next.round + ':' + question.kind + ':' + question.prompt);
    for (const [name] of fields.slice(1)) {
      form.elements[name].value = (canSubmit ? draft?.[name] : undefined) ?? current?.[name] ?? '';
    }
    byId('submit-btn').textContent = current?.skill ? '更新作品' : '提交作品';
    updateSubmitCounts();
  }
  for (const [name] of fields.slice(1)) form.elements[name].readOnly = !canSubmit;
  byId('submit-btn').disabled = !canSubmit;
  byId('draft-hint').textContent = canSubmit
    ? '草稿已自动暂存在本地，锁稿前可随时修改。'
    : '本轮已锁稿，当前仅供查看。';
}

action('submit', 'input', event => {
  const question=gameState.questions.find(q=>q.kind===byId('task-picker').value);
  if(question)taskDrafts.set(gameState.round+':'+question.kind+':'+question.prompt,formData(event.currentTarget??byId('submit')));
  updateSubmitCounts();
});
action('task-picker', 'change', () => {
  taskPreference = byId('task-picker').value;
  return renderGamePlayer(gameState, true);
});
action('submit', 'submit', async e => {
  if (!e.target.reportValidity()) return;
  const btn = byId('submit-btn');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    const question=gameState.questions.find(q=>q.kind===byId('task-picker').value);
    if(!question)return;
    await api('submit', { ...formData(e.target), round: gameState.round, kind: question.kind, prompt: question.prompt });
    btn.textContent = '更新作品';
    await loadGame(true);
    status('作品已提交，锁稿前可随时修改。', 'success');
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
});
action('pull-switch', 'click', async () => {
  const round = gameState.round;
  const ok = await window.SJD.confirmAction({
    title: '确认拉闸',
    message: '拉闸后系统将向你下发一道独立拉闸题，本轮须额外完成并提交该设计。确认拉闸吗？',
    okText: '确认拉闸',
  });
  if (!ok) return;
  await api('gameSwitch', { round });
  taskPreference = 'switch';
  await loadGame(true);
  status('已成功拉闸，请查看独立拉闸题并提交设计。', 'success');
});
action('withdraw', 'click', async () => {
  const round = gameState.round;
  const ok = await window.SJD.confirmAction({
    title: '确认从 F6 撤离',
    message: '撤离后你的当前个人资金将被锁定并退出本局后续轮次，无法撤销。确认撤离吗？',
    okText: '确认撤离',
    danger: true,
  });
  if (!ok) return;
  await api('gameWithdraw', { round });
  await loadGame();
  status('撤离成功，个人资金已锁定！', 'success');
});

// ---------- 主办端 ----------
document.querySelectorAll('.admin-tabs [role="tab"]').forEach(tab => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.tab;
    document.querySelectorAll('.admin-tabs [role="tab"]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    document.querySelectorAll('.admin-pane').forEach(p => { p.hidden = p.dataset.pane !== key; });
  });
});

function renderRegistrations() {
  const list = byId('registrations');
  list.replaceChildren();
  const filtered = regFilter === 'all' ? registrationsCache : registrationsCache.filter(r => r.status === regFilter);
  const pendingCount = registrationsCache.filter(r => r.status === 'pending').length;
  const approveAll=byId('approve-all-registrations');
  approveAll.hidden=!pendingCount;
  approveAll.textContent='一键通过 '+pendingCount+' 条待审核';
  byId('tab-count-reg').textContent = pendingCount ? pendingCount + ' 待审' : String(registrationsCache.length);

  if (!filtered.length) {
    appendText(list, 'p', '当前筛选条件下暂无报名记录。').className = 'muted';
    return;
  }
  const map = { pending: ['待审核', 'warn'], approved: ['已通过', 'ok'], rejected: ['未通过', 'danger'] };
  const sections=new Map();
  const allGroups=new Map();
  for(const item of registrationsCache){
    const ids=[item.qq,item.teammate1,item.teammate2].filter(Boolean).sort();
    const key=item.teamId?'team:'+item.teamId:ids.length>1?'legacy:'+item.team+':'+JSON.stringify(ids):'registration:'+item.id;
    if(!allGroups.has(key))allGroups.set(key,[]);
    allGroups.get(key).push(item);
  }
  const visible=new Set(filtered.map(item=>item.id));
  for(const category of ['三人','双人','单人','其他']){
    const groups=[...allGroups.values()].filter(g=>{
      const type=['三人','双人','单人'].includes(g[0].team)?g[0].team:'其他';
      return type===category&&g.some(item=>visible.has(item.id));
    });
    if(!groups.length)continue;
    const section=document.createElement('section');
    list.append(section);
    appendText(section,'h3',category+'队伍 · '+groups.length+' 队');
    const grid=document.createElement('div');
    grid.className='reg-grid';
    section.append(grid);
    for(const group of groups){
      const first=group[0];
      const box=document.createElement('section');
      box.className='registration-team';
      grid.append(box);
      appendText(box,'h4',first.teamName|| (group.length>1?'队伍 · '+group.map(m=>m.nickname).join('、'):first.nickname));
      const members=JSON.parse(first.members||'[]');
      const targetSize={双人:2,三人:3}[first.team]||1;
      const count=first.teamId?members.length+1:group.length;
      appendText(box,'p',first.match?'第 '+first.match+' 局':first.status==='approved'?(count<targetSize?'队员未齐':'等待入场'):map[first.status][0]).className='muted';
      if(!first.match){
        const size={双人:2,三人:3}[first.team];
        if(first.teamId&&size&&first.status!=='rejected'&&members.length+1<size){
          const form=document.createElement('form');
          form.className='reg-actions';
          const uid=document.createElement('input');
          uid.placeholder='平台 UID';
          uid.setAttribute('aria-label','队员平台 UID');
          uid.inputMode='numeric';
          uid.pattern='[0-9]{4,14}';
          uid.required=true;
          const role=document.createElement('select');
          role.setAttribute('aria-label','新队员干员');
          for(const name of ['威龙','骇爪','乌鲁鲁','蜂医']){
            if(name!==first.operator&&!members.some(member=>member.operator===name))
              role.add(new Option(name,name));
          }
          const add=appendText(form,'button','加入队伍');
          add.className='btn-sm';
          form.prepend(uid,role);
          form.onsubmit=async event=>{
            event.preventDefault();
            add.disabled=true;
            try{
              const result=await api('organizerAddMember',{teamId:first.teamId,uid:uid.value,operator:role.value});
              await loadRegistrations();
              status(result.nickname+' 已加入队伍。','success');
            }catch(error){status(error.message,'error');}
            finally{add.disabled=false;}
          };
          box.append(form);
        }
        if(!gameState||gameState.phase==='waiting'){
          const button=appendText(box,'button','取消队伍');
          button.type='button';
          button.className='btn-sm';
          button.onclick=async ()=>{
            button.disabled=true;
            try{
              const people=[...group.map(m=>m.nickname+' #'+m.id),...members.map(m=>m.nickname+' UID '+m.uid)];
              if(!await window.SJD.confirmAction({title:'取消队伍',message:'将取消以下成员的队伍或报名：'+people.join('、')+'。账号可以在报名期内重新报名。',okText:'确认取消',danger:true}))return;
              await api('cancelContestTeam',{id:first.id,ids:group.map(m=>m.id),uids:members.map(m=>m.uid)});
              await loadRegistrations();
              status('队伍已取消。','success');
            }catch(error){status(error.message,'error');}
            finally{button.disabled=false;}
          };
        }
      }
      for(const item of group)sections.set(item.id,box);
    }
  }
  for (const item of filtered) {
    const card = document.createElement('article');
    card.className = 'reg-card';
    const head = document.createElement('div');
    head.className = 'reg-card-head';
    appendText(head, 'h3', item.nickname + ' #' + item.id);
    const badge = appendText(head, 'span', map[item.status][0]);
    badge.className = 'badge';
    badge.dataset.tone = map[item.status][1];
    card.append(head);

    appendText(card, 'p', 'QQ ' + item.qq + ' · ' + item.team + ' · ' + item.operator).className = 'reg-meta mono';
    const teammates = [item.teammate1, item.teammate2].filter(Boolean);
    if(item.teamId){
      const members=JSON.parse(item.members||'[]');
      if(members.length){
        const roster=appendText(card,'ul','');
        for(const member of members)appendText(roster,'li',member.nickname+' · '+member.operator+' · UID '+member.uid);
      }
    }
    if (teammates.length) appendText(card, 'p', '队友 QQ：' + teammates.join('、')).className = 'reg-meta';

    if (item.status === 'pending') {
      const controls = document.createElement('div');
      controls.className = 'btn-row';
      for (const [decision, label, cls] of [['approved', '通过', 'btn-sm btn-primary'], ['rejected', '拒绝', 'btn-sm btn-danger']]) {
        const button = appendText(controls, 'button', label);
        button.type = 'button';
        button.className = cls;
        button.onclick = async () => {
          const ok = await window.SJD.confirmAction({
            title: label + '报名 #' + item.id,
            message: '选手：' + item.nickname + '（QQ ' + item.qq + '，' + item.team + ' / ' + item.operator + '）\n确认' + label + '该报名？',
            okText: '确认' + label,
            danger: decision === 'rejected',
          });
          if (!ok) return;
          for (const opt of controls.children) opt.disabled = true;
          try {
            await api('registrationDecision', { id: item.id, decision });
            await Promise.all([loadRegistrations(), loadAdmin()]);
            status('审核结果已保存。', 'success');
          } catch (error) {
            status(error.message, 'error');
          } finally {
            for (const opt of controls.children) opt.disabled = false;
          }
        };
      }
      card.append(controls);
    }
    sections.get(item.id).append(card);
  }
}

action('approve-all-registrations','click',async ()=>{
  const ids=registrationsCache.filter(r=>r.status==='pending').map(r=>r.id);
  if(!ids.length)return;
  const button=byId('approve-all-registrations');
  button.disabled=true;
  try{
    const confirmed=await window.SJD.confirmAction({title:'批量通过报名',message:'通过全部 '+ids.length+' 条待审核报名？',okText:'全部通过'});
    if(!confirmed)return;
    const {changed}=await api('approveRegistrations',{ids});
    await loadRegistrations();
    status('已通过 '+changed+' 条报名。','success');
  }finally{button.disabled=false;}
});

document.querySelector('#reg-filters')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-reg-filter]');
  if (!btn) return;
  regFilter = btn.dataset.regFilter;
  document.querySelectorAll('#reg-filters [data-reg-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  renderRegistrations();
});

async function loadRegistrations() {
  registrationsCache = (await api('registrations')).registrations;
  renderRegistrations();
}

function renderAssignments() {
  const tbody = byId('assignments');
  const q = (byId('assignment-search')?.value || '').trim().toLowerCase();
  const rows = q
    ? adminAssignments.filter(r => (matchLabel(r.round) + ' ' + r.cell + ' ' + r.name + ' ' + r.playerId).toLowerCase().includes(q))
    : adminAssignments;
  byId('tab-count-sub').textContent = String(adminAssignments.length);
  tbody.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = appendText(tr, 'td', '暂无匹配的投稿分配记录。');
    td.colSpan = 6;
    td.className = 'muted';
    tbody.append(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement('tr');
    appendText(tr, 'td', matchLabel(row.round));
    appendText(tr, 'td', row.cell).className = 'mono';
    appendText(tr, 'td', row.name);
    appendText(tr, 'td', '#' + row.playerId).className = 'mono dim';
    const stateTd = document.createElement('td');
    const badge = appendText(stateTd, 'span', row.submitted ? '已投稿' : '未投稿');
    badge.className = 'badge';
    badge.dataset.tone = row.submitted ? 'ok' : 'muted';
    tr.append(stateTd);
    const opTd = document.createElement('td');
    if (row.submitted) {
      const btn = appendText(opTd, 'button', '录入 / 查看评分');
      btn.type = 'button';
      btn.className = 'btn-sm';
      btn.onclick = () => openScoreEditor(row.code).catch(error => status(error.message, 'error'));
    } else {
      appendText(opTd, 'span', '—').className = 'dim';
    }
    tr.append(opTd);
    tbody.append(tr);
  }
}

byId('assignment-search')?.addEventListener('input', renderAssignments);

async function loadAdmin() {
  const data = await api('admin');
  adminAssignments = data.assignments;
  renderAssignments();
}

async function openScoreEditor(code) {
  const { submission, judges, heart, heartClues } = await api('submissionDetails?code=' + encodeURIComponent(code));
  editorCode = code;
  const dialog = byId('score-editor');
  const design = byId('score-editor-design');
  const list = byId('score-editor-fields');
  const editable = submission.phase === 'review';
  byId('score-editor-title').textContent = submission.name + ' · ' + matchLabel(submission.round) + ' · ' + submission.cell;

  const details = document.createElement('details');
  details.className = 'safe-drawer';
  appendText(details, 'summary', '展开查看投稿原文');
  for (const [name, label] of fields) {
    const box = document.createElement('div');
    box.className = 'work';
    box.style.marginTop = '8px';
    appendText(box, 'h3', label);
    appendText(box, 'p', submission[name]);
    details.append(box);
  }
  design.replaceChildren(details);

  list.replaceChildren();
  for (const judge of judges) {
    const group = document.createElement('fieldset');
    group.disabled = !editable;
    appendText(group, 'legend', judge.name);
    const values = { decision: judge.decision ?? 'qualified', base: judge.base ?? '', spirit: judge.spirit ?? 0, comment: judge.comment ?? '' };
    const inputs = {};
    for (const [key, label] of [['decision', '判定'], ['base', '基础分（0–10）'], ['spirit', '豪意值（−2 至 +2）'], ['comment', '评语']]) {
      const field = document.createElement('label');
      field.className = 'field';
      appendText(field, 'span', label);
      const input = document.createElement(key === 'decision' ? 'select' : key === 'comment' ? 'textarea' : 'input');
      if (key === 'decision') input.append(new Option('合格', 'qualified'), new Option('不合格', 'disqualified'));
      if (key === 'base' || key === 'spirit') {
        input.type = 'number'; input.step = '0.1';
        input.min = key === 'base' ? '0' : '-2'; input.max = key === 'base' ? '10' : '2';
      }
      if (key === 'comment') { input.rows = 2; input.maxLength = 2000; }
      input.name = key; input.value = values[key];
      inputs[key] = input;
      field.append(input);
      group.append(field);
    }
    const sync = () => { inputs.base.disabled = inputs.spirit.disabled = inputs.decision.value === 'disqualified'; };
    inputs.decision.addEventListener('change', sync);
    sync();
    group.scoreInput = () => {
      if (!Object.entries(inputs).some(([key, input]) => input.value !== String(values[key]))) return null;
      const decision = inputs.decision.value;
      if (decision === 'qualified' && !inputs.base.value.trim()) throw Error('请填写 ' + judge.name + ' 的基础分。');
      return { judge: judge.name, decision, base: inputs.base.valueAsNumber, spirit: inputs.spirit.valueAsNumber, comment: inputs.comment.value };
    };
    list.append(group);
  }

  const msg = byId('score-editor-message');
  msg.textContent = !judges.length ? '尚未授权评委，请先在「评委授权」中为已注册评委授权。'
    : !editable ? '锁稿后开放录入评分，结算后仅供查看。'
    : '每位评委对应一条评分，保存时仅提交有改动的评委。';
  byId('score-editor-save').hidden = !editable || !judges.length;
  byId('heart-mark-panel').hidden = submission.kind !== 'normal';
  const criteria = byId('heart-criteria');
  criteria.replaceChildren();
  for (const clue of heartClues ?? []) appendText(criteria, 'li', clue);
  const heartBadge = byId('heart-mark-badge');
  if (heartBadge) {
    heartBadge.textContent = heart ? '已确认命中' : '未命中';
    heartBadge.dataset.tone = heart ? 'ok' : 'muted';
  }
  const heartButton = byId('heart-mark');
  heartButton.hidden = !editable;
  heartButton.className = heart ? 'btn-sm btn-danger' : 'btn-sm btn-primary';
  heartButton.textContent = heart ? '取消命中标记' : '确认四项条件均满足';
  heartButton.onclick = async () => {
    heartButton.disabled = true;
    try {
      await api('gameHeartMark', { code: editorCode, eligible: !heart });
      await openScoreEditor(editorCode);
      window.SJD?.notify(!heart ? '已标记满足非洲之心四项条件。' : '已取消非洲之心命中标记。', 'success');
    } catch (error) {
      byId('score-editor-message').textContent = error.message;
    } finally {
      heartButton.disabled = false;
    }
  };
  if (!dialog.open) dialog.showModal();
}

// 为不支持 dialog closedby="any" 的浏览器补充点击遮罩关闭回退
(() => {
  const dialog = byId('score-editor');
  if (dialog && !('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (!(r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right)) dialog.close();
    });
  }
})();

action('score-editor-close', 'click', () => byId('score-editor').close());
action('score-editor-form', 'submit', async () => {
  const note = byId('score-editor-message');
  const button = byId('score-editor-save');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    const scores = [...byId('score-editor-fields').children].map(row => row.scoreInput()).filter(Boolean);
    if (!scores.length) { note.textContent = '没有需要保存的改动。'; return; }
    await api('manualScores', { code: editorCode, scores });
    await openScoreEditor(editorCode);
    note.textContent = '已保存 ' + scores.length + ' 位评委的评分。';
    window.SJD?.notify('已保存 ' + scores.length + ' 位评委的评分。', 'success');
  } catch (error) {
    note.textContent = error.message;
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
});

// 题库行数统计
function updateBankCounts() {
  const form = byId('question-bank');
  if (!form) return;
  for (const rarity of ['紫', '金', '红']) {
    const count = form.elements[rarity].value.split('\n').map(s => s.trim()).filter(Boolean).length;
    const el = form.querySelector(`[data-lines-for="${rarity}"]`);
    if (el) el.textContent = count + ' 题';
  }
}

async function loadQuestionBank() {
  const { questions, reward, heartClues } = await api('questionBank');
  const fieldsEl = byId('question-bank').elements;
  for (const rarity of ['紫', '金', '红']) {
    fieldsEl[rarity].value = questions.filter(q => q.rarity === rarity).map(q => q.prompt).join('\n');
  }
  for (const name of ['minimum', 'maximum']) fieldsEl[name].value = reward?.[name] ?? '';
  byId('heart-conditions').replaceChildren();
  for (const clue of heartClues) appendText(byId('heart-conditions'), 'li', clue);
  updateBankCounts();
}

byId('question-bank')?.addEventListener('input', updateBankCounts);
action('question-bank', 'submit', async event => {
  const values = formData(event.target);
  for (const name of ['minimum', 'maximum']) values[name] = values[name] === '' ? null : Number(values[name]);
  const btn = byId('bank-submit');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    const { count } = await api('saveQuestionBank', values);
    status('已保存 ' + count + ' 道题及行动报酬设置。', 'success');
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
  }
});

action('accounts', 'submit', async e => {
  const response = await fetch('/api/platform/grant-judge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SJD-Request': '1' },
    body: JSON.stringify(formData(e.target)),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  e.target.reset();
  status('已授予评委权限，对方可使用自己的平台账号登录阅卷。', 'success');
});

action('registration-refresh', 'click', async () => { await loadRegistrations(); status('报名列表已刷新。', 'success'); });
action('admin-refresh', 'click', async () => { await loadAdmin(); status('投稿状态已刷新。', 'success'); });
action('results', 'click', async () => {
  const data = await api('results');
  const url = URL.createObjectURL(designsWorkbook(data.designs));
  const link = document.createElement('a');
  link.href = url;
  link.download = '三角D行动-投稿设计.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('已生成并开始下载 Excel。', 'success');
});

// ---------- 轮询游戏状态 ----------
async function loadGame(reloadForm = false) {
  if (gamePending || !['admin', 'player'].includes(gameRole)) return;
  gamePending = true;
  try {
    const picker = byId('game-match');
    const next = await api('gameStatus' + (gameRole === 'admin' ? '?match=' + (picker.value || 1) : ''));
    timeOffset = next.now - Date.now();
    const previous = gameState;
    gameState = next;
    updateClock();
    const { phase, round } = next;

    if (gameRole === 'admin') {
      const matches = next.matches.map(item => [item.id, '第 ' + item.id + ' 局（' + item.teams + ' 队 / ' + item.players + ' 人）']);
      if (JSON.stringify(matches) !== picker.dataset.matches) {
        options(picker, matches);
        picker.dataset.matches = JSON.stringify(matches);
      }
      byId('game-match-label').hidden = matches.length === 0;
      for (const [id, visible] of Object.entries({
        'game-deadline': phase === 'move',
        'game-lock': phase === 'submission',
        'game-settle': phase === 'review',
        'game-next': phase === 'settled',
      })) byId(id).hidden = !visible;
      const board=byId('game-board-roster');
      byId('game-inspection').hidden=!round;
      const rosterKey=JSON.stringify(next.boardPlayers??[]);
      if(board.dataset.roster!==rosterKey){
        board.dataset.roster=rosterKey;
        board.replaceChildren();
        const table=appendText(board,'table');
        const head=appendText(appendText(table,'thead'),'tr');
        for(const col of ['队伍','选手','干员','当前位置','本轮落点','资金','状态','本轮题目与投稿'])appendText(head,'th',col);
        const body=appendText(table,'tbody');
        const labels={active:'在场',downed:'濒死',eliminated:'淘汰',withdrawn:'撤离'};
        for(const player of next.boardPlayers??[]){
          const row=appendText(body,'tr');
          for(const value of [player.teamName||player.team,player.nickname,player.operator,player.cell,player.planned,player.cash,labels[player.status]])
            appendText(row,'td',value??'—');
          const tasks=appendText(row,'td');
          if(!player.tasks?.length)tasks.textContent='尚未发题';
          for(const task of player.tasks??[]){
            const details=appendText(tasks,'details');
            appendText(details,'summary',task.cell+' · '+(task.kind==='switch'?'拉闸题':task.reward!=null?'首步题':'格位题')+' · '+(task.submitted?'已投稿':'未投稿'));
            if(task.rarity)appendText(details,'p',task.rarity+'题'+(task.kind==='normal'&&task.reward!=null?' · 合格后 '+task.reward+'w':''));
            appendText(details,'p',task.prompt);
            if(!task.submitted)continue;
            const work=appendText(details,'div');
            details.addEventListener('toggle',async ()=>{
              if(!details.open)return;
              work.textContent='正在读取投稿…';
              try{
                const {submission}=await api('submissionDetails?code='+encodeURIComponent(task.code));
                work.replaceChildren();
                for(const [label,key] of [['技能','skill'],['说明','explanation'],['示例','example']]){
                  appendText(work,'strong',label);
                  const content=appendText(work,'p',submission[key]);
                  content.style.whiteSpace='pre-wrap';
                }
              }catch(error){work.textContent=error.message;}
            });
          }
        }
      }
      byId('game-next').textContent=next.roundIndex===30?'关闭操作窗口并结束本局':'关闭操作窗口并开启下一轮';
      if (previous?.phase === 'move' && phase === 'submission') await loadAdmin();
      return;
    }

    byId('player-round-text').textContent = round ? matchLabel(round) : '未开赛';
    const pill = byId('player-phase-pill');
    if (next.withdrawn) { pill.textContent = '已撤离'; pill.dataset.tone = 'ok'; }
    else if (next.eliminated) { pill.textContent = '已淘汰'; pill.dataset.tone = 'danger'; }
    else if (next.downed) { pill.textContent = '濒死待救'; pill.dataset.tone = 'warn'; }
    else { pill.textContent = phases[phase] || phase; pill.dataset.tone = phaseTones[phase] || 'muted'; }
    byId('personal-cash').textContent = funds(next.cash);
    byId('team-cash').textContent = funds(next.teamCash);
    byId('team-cash').title=next.teamName||'';
    byId('team-cash').previousElementSibling.textContent=next.teamName?'队伍资金 · '+next.teamName:'队伍资金';
    byId('player-game-note').textContent = next.withdrawn ? '带出金额 ' + funds(next.carried)
      : next.eliminated ? '本局已淘汰'
      : (round && !next.enrolled) ? '未进入本次开赛名单'
      : next.drawError ?? phases[phase];

    renderActionStatus(next, previous);
    const key = JSON.stringify([round, phase, next.cell, next.planned, next.questions, next.withdrawn, next.drawError, next.searched]);
    if (reloadForm || key !== renderKey) {
      await renderGamePlayer(next, reloadForm || previous?.round !== round || previous?.phase !== phase || JSON.stringify(previous?.questions) !== JSON.stringify(next.questions));
      renderKey = key;
    }
  } finally {
    gamePending = false;
  }
}

for (const [control, route, title, confirmText, message] of [
  ['game-start', 'gameStart', '确认开赛', '将开启符合 6–8 队要求的新对局，剩余队伍优先补入仍在首轮选格且有空位的对局。', ''],
  ['game-deadline', 'gameDeadline', '修改截止时间', '确认将本局选格截止时间改为所选的北京时间？', '本局选格时间已更新。'],
  ['game-lock', 'lock', '确认锁稿', '锁稿后选手将无法再修改本轮投稿，并正式向评委开放阅卷。继续吗？', '已锁稿，评委可开始阅卷。'],
  ['game-settle', 'gameSettle', '确认结算', '将按当前评分结算本轮现金与物资奖励，结算后不可再修改评分。继续吗？', '本轮资金与物资已结算。'],
  ['game-next', 'gameNext', '关闭本轮操作窗口', '将统一结算丢包撤离与救援，发放瞭望情报，随后开启下一轮或结束本局。继续吗？', '本轮操作已结算。'],
]) {
  action(control, 'click', async () => {
    if (control !== 'game-start' && Number(byId('game-match').value) !== gameState.match) return;
    const { match, round } = gameState;
    const endTime=byId('game-ends-at');
    const needsEndTime=route==='gameStart'||route==='gameDeadline'||(route==='gameNext'&&gameState.roundIndex!==30);
    if(needsEndTime&&!endTime.reportValidity())return;
    const timing=needsEndTime?{endsAt:endTime.value}:{};
    const messageText=needsEndTime?confirmText+' 选格截止：'+timing.endsAt.replace('T',' ')+'（北京时间）':confirmText;
    const ok = await window.SJD.confirmAction({ title, message: messageText, okText: '确认执行', danger: control === 'game-lock' || control === 'game-settle' });
    if (!ok) return;
    const payload=route==='lock'?{round}:route==='gameStart'?timing:{match,round,...timing};
    const result=await api(route,payload);
    await Promise.all([loadAdmin(), loadGame(), ...(route === 'gameStart' ? [loadRegistrations()] : [])]);
    status(route === 'gameStart' ? '已开启 ' + result.startedMatches + ' 局，补入 ' + result.addedTeams + ' 队，' + result.waitingTeams + ' 队继续等待。' : message, 'success');
  });
}

action('game-match', 'change', () => loadGame());

action('logout', 'click', async () => {
  const response = await fetch('/api/platform/logout', { method: 'POST', headers: { 'X-SJD-Request': '1' } });
  if (response.ok) location.reload();
});

async function open() {
  const person = await api('me');
  if (person.role === 'member') {
    byId('review-access').textContent = '已登录（' + person.name + '），选手须提交报名并通过主办审核后才能进入工作台。';
    byId('ws-user').hidden = false;
    byId('identity').textContent = person.name;
    byId('ws-role').textContent = '待审核';
    byId('ws-role').dataset.tone = 'warn';
    byId('logout').hidden = false;
    return;
  }
  const labels = { judge: '评委阅卷工作台', player: '选手行动与投稿', admin: '主办总控工作台' };
  gameRole = person.role;
  byId('title').textContent = labels[person.role];
  byId('ws-eyebrow').textContent = ROLE_LABELS[person.role] || '赛事系统';
  byId('ws-user').hidden = false;
  byId('identity').textContent = person.name;
  byId('ws-role').textContent = ROLE_LABELS[person.role] || person.role;
  byId('ws-role').dataset.tone = 'ok';
  byId('login').hidden = true;
  byId('logout').hidden = false;
  byId(person.role).hidden = false;
  await {
    judge: loadJudge,
    player: loadGame,
    admin: () => Promise.all([loadAdmin(), loadRegistrations(), loadAppeals(), loadGame(), loadQuestionBank()]),
  }[person.role]();
}

setInterval(updateClock, 250);
setInterval(() => { if (!document.hidden) loadGame().catch(() => {}); }, 2500);
open().catch(error => {
  if (error.message !== '请先登录平台账号。') status(error.message, 'error');
});
