'use strict';

const roster = {
  vyron: ['威龙', '龙', '对决评分', '豪意值', '评委匿名为合格稿另评 −2 至 +2 分豪意值。威龙的豪意值加入对决分。', '评审现金仍按基础评审总分计算。'],
  claw: ['骇爪', '爪', '物资线索', '非洲之心线索', '本人在轮末仍在场时，随机获得一条关于非洲之心的线索。', '非洲之心全场唯一，价值 1314w 局内现金。'],
  uluru: ['乌鲁鲁', '岩', '撤离点对决', '淘汰奖励', '在普通撤离点或丢包点的一步相邻格，击倒敌队最后一名成员并在该成员被淘汰时满足归属条件，可获得额外 88w。', '每支敌队只发一次。若多人符合，由击倒当轮排名最高的乌鲁鲁领取。'],
  medic: ['蜂医', '蜂', '丢包撤离', '加速移动', '可以沿两条连续连线走两格，每一步都必须缩短到丢包点的最短步数。', '仅在最终落点投稿、搜索或对决。丢包撤名额用掉后恢复为一格。'],
};
const order = Object.keys(roster);
const display = document.querySelector('.operator-screen');
const image = document.querySelector('#operator-art');
const links = Array.from(document.querySelectorAll('[data-select]'));
let requestId = 0;

function selectOperator() {
  const hash = location.hash.slice(1);
  const key = Object.hasOwn(roster, hash) ? hash : 'vyron';
  const [name, glyph, role, skill, description, note] = roster[key];
  display.dataset.operator = key;
  for (const [id, value] of Object.entries({ name, glyph, role, skill, copy: description, note })) {
    document.querySelector('#operator-' + id).textContent = value;
  }
  for (const link of links) {
    if (link.dataset.select === key) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  const current = ++requestId;
  image.classList.add('is-loading');
  const src = '/operator-' + key + '.jpg';
  const art = new Image();
  art.onload = () => {
    if (current !== requestId) return;
    image.src = src;
    image.hidden = false;
    requestAnimationFrame(() => image.classList.remove('is-loading'));
  };
  art.src = src;
}

window.addEventListener('hashchange', selectOperator);
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select')) return;
  if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  e.preventDefault();
  const cur = order.indexOf(display.dataset.operator);
  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
  location.hash = order[(cur + step + order.length) % order.length];
});

selectOperator();
