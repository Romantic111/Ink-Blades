'use strict';

// 航天基地 A1–K9 交互地图：点位属性、图例高亮、相邻可达格预览、键盘方向键浏览
const mapCells = document.querySelector('#map-cells');
if (mapCells) {
  const select = document.querySelector('#map-select');
  const status = document.querySelector('#map-status');
  const tagsEl = document.querySelector('#map-tags');
  const noteEl = document.querySelector('#map-note');
  const movesEl = document.querySelector('#map-moves');
  const legend = document.querySelector('#map-legend');

  const COLS = 'ABCDEFGHIJK';
  const UNAVAILABLE = new Set(
    Object.entries({ 1: 'AB', 5: 'AB', 6: 'ABJK', 7: 'ABCDJK', 8: 'ABCGHIJK', 9: 'ABCEFGHIJK' })
      .flatMap(([row, cols]) => Array.from(cols, col => col + row))
  );
  const stations = { F1: '中控', E6: '码头', G7: '东区吊桥' };
  const GROUPS = {
    lookout: { label: '瞭望覆盖', cells: new Set('E1 F1 G1 E2 F2 G2 D5 E5 F5 D6 E6 F6 E7 F7 D8 E8 F8 G7 H7 G6 H6 I6 I5 J5'.split(' ')), note: '在 F1、E6 或 G7 提交合格设计后，可按规则获得瞭望情报。' },
    spawn: { label: '出生点', cells: new Set(['D8', 'E1', 'A2', 'A4', 'H2', 'J1', 'K3', 'J5']), note: '开赛时每支队伍从 8 个出生点之一随机出生。' },
    safe: { label: '大保险格', cells: new Set(['F1', 'K2', 'E4', 'F4', 'G4', 'E5', 'G5', 'E6']), note: '固定公开题，落入必触发投稿。' },
    switch: { label: '拉闸点', cells: new Set(['G3', 'E5']), note: '到达后可选择拉闸并获得独立拉闸题；双闸拉下后三轮开放 F6 撤离点。' },
    exit: { label: '普通撤离点', cells: new Set(['F6']), note: '双闸拉下后第 3 轮结算开放，位于此格且可行动即可撤离带出全部现金。' },
    drop: { label: '丢包撤离点', cells: new Set(['I7']), note: '第 9 轮起开放，每局限 1 人，按当轮基础评审总分择优带出 50% 余额。' },
  };

  const cells = new Map();
  let active = null;
  let activeFilter = null;

  function neighborsOf(coord) {
    const col = coord.charCodeAt(0), row = Number(coord.slice(1));
    const list = [];
    for (const [k, btn] of cells) {
      if (btn.disabled || k === coord) continue;
      if (Math.abs(k.charCodeAt(0) - col) <= 1 && Math.abs(Number(k.slice(1)) - row) <= 1) list.push(k);
    }
    return list;
  }

  function applyFilter() {
    for (const [coord, btn] of cells) {
      btn.classList.remove('hl');
      delete btn.dataset.kind;
      if (activeFilter && GROUPS[activeFilter].cells.has(coord)) {
        btn.classList.add('hl');
        btn.dataset.kind = activeFilter;
      }
    }
    legend?.querySelectorAll('button[data-filter]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === activeFilter));
    });
  }

  function choose(coord, focusBtn = false) {
    const next = cells.get(coord);
    if (!next || next.disabled) return;
    for (const btn of cells.values()) {
      btn.setAttribute('aria-pressed', 'false');
      btn.classList.remove('is-near');
      btn.tabIndex = -1;
    }
    active = coord;
    next.setAttribute('aria-pressed', 'true');
    next.tabIndex = 0;
    if (focusBtn) next.focus();
    select.value = coord;
    status.textContent = coord;

    const near = neighborsOf(coord);
    for (const k of near) cells.get(k)?.classList.add('is-near');

    const matched = Object.entries(GROUPS).filter(([, g]) => g.cells.has(coord));
    tagsEl.replaceChildren();
    if (stations[coord]) {
      const li = document.createElement('li');
      li.className = 'tag';
      li.dataset.kind = 'lookout';
      const dot = document.createElement('i');
      li.append(dot, stations[coord] + '瞭望台');
      tagsEl.append(li);
    }
    if (matched.length) {
      for (const [kind, g] of matched) {
        if (kind === 'lookout' && stations[coord]) continue;
        const li = document.createElement('li');
        li.className = 'tag';
        li.dataset.kind = kind;
        const dot = document.createElement('i');
        li.append(dot, g.label);
        tagsEl.append(li);
      }
      noteEl.textContent = matched.map(([, g]) => g.note).join(' ');
    } else {
      const li = document.createElement('li');
      li.className = 'tag';
      li.textContent = '普通格位';
      tagsEl.append(li);
      noteEl.textContent = '出生后首次主动行动或与敌队撞格时触发抽题投稿。';
    }
    movesEl.textContent = '';
    movesEl.append('相邻可达格（' + near.length + '）：');
    const span = document.createElement('span');
    span.className = 'mono';
    span.textContent = near.join(' · ') || '无';
    movesEl.append(span);
  }

  for (let row = 1; row <= 9; row++) {
    for (const col of COLS) {
      const coord = col + row;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.tabIndex = -1;
      btn.disabled = UNAVAILABLE.has(coord);
      btn.setAttribute('aria-label', btn.disabled ? coord + ' 不可选' : coord);
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => choose(coord));
      btn.addEventListener('keydown', e => {
        const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
        if (!delta) return;
        e.preventDefault();
        let ci = COLS.indexOf(col) + delta[0];
        let r = row + delta[1];
        while (ci >= 0 && ci < COLS.length && r >= 1 && r <= 9) {
          const target = COLS[ci] + r;
          if (!UNAVAILABLE.has(target)) { choose(target, true); return; }
          ci += delta[0]; r += delta[1];
        }
      });
      if (stations[coord]) {
        const flag = document.createElement('span');
        flag.className = 'lookout-marker';
        flag.textContent = '瞭望';
        btn.title = stations[coord] + '瞭望台';
        btn.append(flag);
      }
      cells.set(coord, btn);
      mapCells.append(btn);
      if (!btn.disabled) {
        const kinds = Object.values(GROUPS).filter(g => g.cells.has(coord)).map(g => g.label).join('/');
        select.add(new Option(kinds ? coord + ' · ' + kinds : coord, coord));
      }
    }
  }

  select.addEventListener('change', () => choose(select.value));
  legend?.addEventListener('click', e => {
    const btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    activeFilter = activeFilter === btn.dataset.filter ? null : btn.dataset.filter;
    applyFilter();
  });

  choose('F6');
}
