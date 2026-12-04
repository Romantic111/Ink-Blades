'use strict';

const money = value => Number(value || 0).toFixed(2);
let peopleCache = [];

function rankBadge(index) {
  const span = document.createElement('span');
  span.className = 'rank-no' + (index < 3 ? ' top-' + (index + 1) : '');
  span.textContent = '#' + (index + 1);
  return span;
}

function renderPeople(query = '') {
  const body = document.querySelector('#rank-people');
  body.replaceChildren();
  const q = query.trim().toLowerCase();
  const list = q
    ? peopleCache.filter(p => (p.id + ' ' + p.nickname + ' ' + p.team).toLowerCase().includes(q))
    : peopleCache;
  if (!list.length) {
    const tr = body.insertRow();
    const td = tr.insertCell();
    td.colSpan = 6;
    td.className = 'muted';
    td.textContent = '没有匹配的选手记录。';
    return;
  }
  for (const p of list) {
    const tr = body.insertRow();
    tr.insertCell().append(rankBadge(p._rank));
    const idTd = tr.insertCell();
    idTd.className = 'mono dim';
    idTd.textContent = String(p.id);
    const nameTd = tr.insertCell();
    nameTd.style.fontWeight = '650';
    nameTd.textContent = p.nickname;
    tr.insertCell().textContent = p.team;
    const carriedTd = tr.insertCell();
    carriedTd.className = 'mono';
    carriedTd.textContent = money(p.carried) + 'w';
    const prizeTd = tr.insertCell();
    prizeTd.className = 'prize-val';
    prizeTd.textContent = '¥' + money(p.prize);
  }
}

async function showRankings() {
  const status = document.querySelector('#ranking-status');
  const badge = document.querySelector('#ranking-badge');
  const pending = document.querySelector('#ranking-pending');
  try {
    const response = await fetch('/api/rankings', { cache: 'no-store' });
    if (!response.ok) throw Error('暂时无法读取赛事成绩，请稍后刷新重试。');
    const ranking = await response.json();
    if (!ranking.published) {
      status.textContent = '赛事仍在进行或终局复核中，复核完成后将在此公开个人榜、小队榜、奖金与非洲之心隐藏条件。';
      badge.textContent = '尚未公示';
      badge.dataset.tone = 'warn';
      return;
    }

    peopleCache = ranking.people.map((p, idx) => ({ ...p, _rank: idx }));
    const totalCarried = peopleCache.reduce((sum, p) => sum + Number(p.carried || 0), 0);
    const totalPrize = peopleCache.reduce((sum, p) => sum + Number(p.prize || 0), 0);
    const extracted = peopleCache.filter(p => Number(p.carried) > 0).length;

    document.querySelector('#kpi-players').textContent = String(peopleCache.length);
    document.querySelector('#kpi-extracted').textContent = extracted + ' / ' + peopleCache.length;
    document.querySelector('#kpi-carried').textContent = money(totalCarried) + 'w';
    document.querySelector('#kpi-prize').textContent = '¥' + money(totalPrize);

    renderPeople();

    const teamBody = document.querySelector('#rank-teams');
    teamBody.replaceChildren();
    ranking.teams.forEach((t, idx) => {
      const tr = teamBody.insertRow();
      tr.insertCell().append(rankBadge(idx));
      const nameTd = tr.insertCell();
      nameTd.style.fontWeight = '650';
      nameTd.textContent = t.team;
      const carriedTd = tr.insertCell();
      carriedTd.className = 'prize-val';
      carriedTd.textContent = money(t.carried) + 'w';
    });

    const heartList = document.querySelector('#rank-heart');
    heartList.replaceChildren();
    for (const clue of ranking.heartClues ?? []) {
      const li = document.createElement('li');
      li.textContent = clue;
      heartList.append(li);
    }

    pending.hidden = true;
    document.querySelector('#rankings').hidden = false;
    badge.textContent = '已公示';
    badge.dataset.tone = 'ok';
  } catch (error) {
    status.textContent = error.message;
    badge.textContent = '加载失败';
    badge.dataset.tone = 'danger';
  }
}

document.querySelector('#rank-search')?.addEventListener('input', e => renderPeople(e.target.value));
showRankings();
