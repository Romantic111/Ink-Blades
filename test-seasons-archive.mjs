import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const directory = mkdtempSync(join(tmpdir(), 'ink-seasons-archive-'));
const port = 18893;
const server = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: directory, TRID_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const stopped = new Promise(resolve => server.once('exit', resolve));

async function api(path, token, body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-SJD-Request': '1',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('测试服务启动超时')), 8000);
    stopped.then(() => {
      clearTimeout(timer);
      reject(new Error('测试服务提前退出'));
    });
    server.stdout.on('data', chunk => {
      if (String(chunk).includes('Local origin ready')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });

  // 注册普通用户与版主用户
  const normalReg = await api('/api/platform/register', null, {
    qq: '16991001', nickname: '普通选手', password: 'StartingPassword-80', remember: true,
  });
  assert.equal(normalReg.status, 200);
  const ownerReg = await api('/api/platform/register', null, {
    qq: '16991002', nickname: '版主测试', password: 'StartingPassword-80', remember: true,
  });
  assert.equal(ownerReg.status, 200);

  const db = new DatabaseSync(join(directory, 'competition.sqlite'));
  try {
    const owner = db.prepare('SELECT id FROM platform_user WHERE qq=?').get('16991002');
    db.prepare('UPDATE platform_user SET organizer=1 WHERE id=?').run(owner.id);
  } finally {
    db.close();
  }

  const normalToken = normalReg.data.token;
  const ownerToken = ownerReg.data.token;

  // 1. 验证默认迁移后的届次列表与第一届旌旗 27 条荣誉殿堂记录
  const seasonsRes = await api('/api/seasons', normalToken);
  assert.equal(seasonsRes.status, 200);
  assert.equal(seasonsRes.data.seasons.length, 2);

  const [s2, s1] = seasonsRes.data.seasons;
  assert.equal(s2.slug, 's1-sjd-action');
  assert.equal(s2.name, '第二届 · 三角D行动');
  assert.equal(s2.status, 'active');

  assert.equal(s1.slug, 's1-jingqi-history');
  assert.equal(s1.name, '第一届 · 旌旗');
  assert.equal(s1.subtitle, '历史向命题设计赛');
  assert.equal(s1.status, 'archived');
  assert.equal(s1.archiveCount, 38);

  const archivesRes = await api(`/api/seasons/${s1.id}/archives`, normalToken);
  assert.equal(archivesRes.status, 200);
  assert.equal(archivesRes.data.entries.length, 38);

  // 校验结构化独立技能数组且不含「技能一：」文本前缀
  const firstEntry = archivesRes.data.entries[0];
  assert.equal(firstEntry.workTitle, '《未来的主人翁》');
  assert.equal(firstEntry.title, '');
  assert.equal(firstEntry.hp, '5/∞');
  assert.equal(firstEntry.authorName, 'ZhongZh');
  assert.equal(firstEntry.score, '24.5');
  assert.equal(firstEntry.skills.length, 2);
  assert.equal(firstEntry.skills[0].name, '就这么飘来飘去');
  assert.equal(firstEntry.skills[1].name, '命运的红绿灯');
  assert.ok(!firstEntry.summary.includes('技能一：'));
  assert.ok(!firstEntry.skills[0].desc.includes('技能一：'));

  // 同值血量已简化为单个数值（4/4 -> 4, 3/3 -> 3）
  const gaoyangNormal = archivesRes.data.entries.find(e => e.workTitle === '高洋' && e.authorName === '会残蚀的曹孟德');
  assert.ok(gaoyangNormal);
  assert.equal(gaoyangNormal.hp, '4');

  const dongfangSecond = archivesRes.data.entries.find(e => e.workTitle === '东方不败' && e.title === '歪歪');
  assert.ok(dongfangSecond);
  assert.equal(dongfangSecond.hp, '3');

  const nieTangJiu = archivesRes.data.entries.find(e => e.workTitle === '聂隐娘' && e.authorName === '唐玖');
  assert.ok(nieTangJiu);
  assert.equal(nieTangJiu.hp, '3');

  const sylvanasRiXing = archivesRes.data.entries.find(e => e.workTitle === '希尔瓦娜斯' && e.title === '日星隐曜');
  assert.ok(sylvanasRiXing);
  assert.equal(sylvanasRiXing.hp, '4');

  const gaoyangTitled = archivesRes.data.entries.find(e => e.workTitle === '高洋' && e.title === '金戈射虎');
  assert.ok(gaoyangTitled);
  assert.equal(gaoyangTitled.hp, '4');
  assert.equal(gaoyangTitled.authorName, '君腾天下');
  assert.equal(gaoyangTitled.skills.length, 3);
  assert.deepEqual(gaoyangTitled.skills.map(s => s.name), ['君登', '国整', '我弑']);

  // 每表严格前三（同分取字数少者）：验证胜出者保留、字数较多者被移除
  assert.ok(archivesRes.data.entries.some(e => e.workTitle === '君士坦丁十一世' && e.authorName === '同袍'));
  assert.ok(archivesRes.data.entries.some(e => e.workTitle === '东方不败' && e.authorName === '换家德没有🐴'));
  assert.ok(archivesRes.data.entries.some(e => e.workTitle === '聂隐娘' && e.authorName === 'Shui'));
  assert.ok(archivesRes.data.entries.some(e => e.workTitle === '希尔瓦娜斯' && e.authorName === '固障祭器人'));
  assert.ok(!archivesRes.data.entries.some(e => e.workTitle === '拓跋焘' && e.authorName === '夕版月'));
  assert.ok(!archivesRes.data.entries.some(e => e.workTitle === '东方不败' && e.authorName === '花俏蛮娇'));
  assert.ok(!archivesRes.data.entries.some(e => e.workTitle === '聂隐娘' && e.authorName === '猫'));
  assert.ok(!archivesRes.data.entries.some(e => e.workTitle === '希尔瓦娜斯' && ['重楼', '双汇唐中唐', '今天苍淇捏什么'].includes(e.authorName)));

  // 校验比赛轮次标签（22 轮共 38 件）
  const roundCounts = new Map();
  for (const e of archivesRes.data.entries) {
    roundCounts.set(e.awardTitle, (roundCounts.get(e.awardTitle) ?? 0) + 1);
  }
  assert.deepEqual(
    Object.fromEntries(roundCounts),
    {
      '多赛道': 3,
      '高洋': 3,
      '刘宏': 3,
      '东方不败': 3,
      '王茂': 3,
      '聂隐娘': 3,
      '希尔瓦娜斯': 3,
      '元宏': 2,
      '血腥玛丽': 1,
      '花木兰': 1,
      '清河公主': 1,
      '赵娥': 2,
      '萧衍if': 1,
      '刘劭': 1,
      '杨坚': 1,
      '谢安': 1,
      '高欢': 1,
      '拓跋焘': 1,
      '萧衍': 1,
      '刘楚玉': 1,
      '邓绥': 1,
      '虞姬': 1,
    },
  );

  // 校验新补录条目结构与血量
  const bloodyMary = archivesRes.data.entries.find(e => e.awardTitle === '血腥玛丽');
  assert.ok(bloodyMary);
  assert.equal(bloodyMary.hp, '3');
  assert.equal(bloodyMary.authorName, 'yyuaN');
  assert.deepEqual(bloodyMary.skills.map(s => s.name), ['血簇长生', '凋灼瑰幕']);

  const zhaoEFirst = archivesRes.data.entries.find(e => e.awardTitle === '赵娥' && e.authorName === '张让');
  assert.ok(zhaoEFirst);
  assert.equal(zhaoEFirst.hp, '3/4');
  assert.deepEqual(zhaoEFirst.skills.map(s => s.name), ['淬血', '夙雠']);

  const xiaoYanIf = archivesRes.data.entries.find(e => e.awardTitle === '萧衍if');
  assert.ok(xiaoYanIf);
  assert.equal(xiaoYanIf.hp, '4');
  assert.equal(xiaoYanIf.authorName, '屑');
  assert.deepEqual(xiaoYanIf.skills.map(s => s.name), ['蔽月', '梵音', '无相']);

  // 校验卡图补录轮首条目
  const yangJian = archivesRes.data.entries.find(e => e.awardTitle === '杨坚');
  assert.ok(yangJian);
  assert.equal(yangJian.title, '重揽六合');
  assert.equal(yangJian.hp, '4');
  assert.equal(yangJian.authorName, '静谦');
  assert.deepEqual(yangJian.skills.map(s => s.name), ['握州', '独柄', '愎裁']);

  const liuChuyu = archivesRes.data.entries.find(e => e.awardTitle === '刘楚玉');
  assert.ok(liuChuyu);
  assert.equal(liuChuyu.title, '凤仪临朝');
  assert.equal(liuChuyu.skills.length, 4);

  const yuJi = archivesRes.data.entries.find(e => e.awardTitle === '虞姬');
  assert.ok(yuJi);
  assert.equal(yuJi.title, '素心不染');
  assert.deepEqual(yuJi.skills.map(s => s.name), ['楚歌起', '垓下别']);

  const liuShao = archivesRes.data.entries.find(e => e.awardTitle === '刘劭');
  assert.ok(liuShao);
  assert.equal(liuShao.title, '');
  assert.deepEqual(liuShao.skills.map(s => s.name), ['萦祸', '肆逆']);

  const wangMaoFirst = archivesRes.data.entries.find(e => e.workTitle === '王茂' && e.title === '');
  assert.ok(wangMaoFirst);

  // 2. 非版主不可修改届次或荣誉殿堂记录
  const forbidSeason = await api('/api/admin/seasons/update', normalToken, {
    id: s1.id, subtitle: '越权修改',
  });
  assert.equal(forbidSeason.status, 403);

  const forbidEntry = await api('/api/admin/seasons/archive-entry/update', normalToken, {
    id: wangMaoFirst.id, authorName: '越权作者',
  });
  assert.equal(forbidEntry.status, 403);

  // 3. 版主可随时修改届次完整信息（含多行战报/规则）
  const updateSeasonRes = await api('/api/admin/seasons/update', ownerToken, {
    id: s1.id,
    name: '第一届 · 旌旗',
    subtitle: '历史向命题设计赛（修订版）',
    theme: '修订后的历史向主题介绍',
    startDate: '2025-02-01',
    endDate: '2025-04-30',
    rulesSummary: '修订后的赛制说明\n第二行补充',
    championSummary: '修订后的荣誉战报\n第二行补充',
    status: 'archived',
  });
  assert.equal(updateSeasonRes.status, 200);

  const seasonsAfter = await api('/api/seasons', ownerToken);
  const updatedS1 = seasonsAfter.data.seasons.find(s => s.id === s1.id);
  assert.equal(updatedS1.subtitle, '历史向命题设计赛（修订版）');
  assert.equal(updatedS1.rulesSummary, '修订后的赛制说明\n第二行补充');
  assert.equal(updatedS1.championSummary, '修订后的荣誉战报\n第二行补充');

  // 4. 版主可通过结构化 skills 数组编辑（含单个技能内部换行）、新增与删除荣誉殿堂条目
  const editedSkills = [
    { name: '接昌', desc: '第一行描述\n第二行补充' },
    { name: '新技能', desc: '独立技能框测试内容' },
  ];
  const updateEntryRes = await api('/api/admin/seasons/archive-entry/update', ownerToken, {
    id: wangMaoFirst.id,
    title: '开梁功臣',
    hp: '4/4',
    authorName: '匿名补全作者',
    score: '16.0',
    skills: editedSkills,
  });
  assert.equal(updateEntryRes.status, 200);

  const addEntryRes = await api('/api/admin/seasons/archive-entry', ownerToken, {
    seasonId: s1.id,
    awardTitle: '测试轮次',
    workTitle: '测试武将',
    title: '测试称号',
    hp: '4/9',
    authorName: '测试设计者',
    score: '18',
    skills: [
      { name: '技能甲', desc: '第一项\n第二项' },
      { name: '技能乙', desc: '另一独立技能框' },
    ],
  });
  assert.equal(addEntryRes.status, 200);
  assert.ok(addEntryRes.data.id > 0);

  const archivesAfterEdit = await api(`/api/seasons/${s1.id}/archives`, ownerToken);
  assert.equal(archivesAfterEdit.data.entries.length, 39);
  const editedEntry = archivesAfterEdit.data.entries.find(e => e.id === wangMaoFirst.id);
  assert.equal(editedEntry.title, '开梁功臣');
  assert.equal(editedEntry.hp, '4');
  assert.equal(editedEntry.authorName, '匿名补全作者');
  assert.equal(editedEntry.score, '16.0');
  assert.deepEqual(editedEntry.skills, editedSkills);

  const addedEntry = archivesAfterEdit.data.entries.find(e => e.id === addEntryRes.data.id);
  assert.equal(addedEntry.awardTitle, '测试轮次');
  assert.equal(addedEntry.hp, '4/9');
  assert.equal(addedEntry.skills.length, 2);
  assert.equal(addedEntry.skills[0].desc, '第一项\n第二项');

  const delRes = await api('/api/admin/seasons/archive-entry/delete', ownerToken, {
    id: addEntryRes.data.id,
  });
  assert.equal(delRes.status, 200);

  const archivesAfterDelete = await api(`/api/seasons/${s1.id}/archives`, ownerToken);
  assert.equal(archivesAfterDelete.data.entries.length, 38);

  // 验证跨届设计师荣誉榜汇总排序、未署名跳过与跨届次数累加
  const lbInitial = await api('/api/seasons/leaderboard');
  assert.equal(lbInitial.status, 200);
  assert.equal(lbInitial.data.totalEntries, 38);
  assert.equal(lbInitial.data.unattributedCount, 2);
  assert.equal(lbInitial.data.countedEntries, 36);
  assert.equal(lbInitial.data.leaderboard.some((row) => row.authorName === '待补充'), false);
  assert.equal(lbInitial.data.leaderboard[0].authorName, 'ab');
  assert.equal(lbInitial.data.leaderboard[0].rank, 1);
  assert.equal(lbInitial.data.leaderboard[0].totalCount, 4);

  const yyuanBefore = lbInitial.data.leaderboard.find((row) => row.authorName === 'yyuaN');
  const juntengBefore = lbInitial.data.leaderboard.find((row) => row.authorName === '君腾天下');
  assert.ok(yyuanBefore && juntengBefore);
  assert.equal(yyuanBefore.totalCount, 3);
  assert.equal(yyuanBefore.rank, 2);
  assert.equal(juntengBefore.totalCount, 3);
  assert.equal(juntengBefore.rank, 2);

  // 向第二届 · 三角D行动新增 2 条 yyuaN（含大小写变体），验证跨届次累加并升至榜首
  const s2Add1 = await api('/api/admin/seasons/archive-entry', ownerToken, {
    seasonId: s2.id,
    awardTitle: '测试组别',
    workTitle: '测试三角D甲',
    authorName: 'yyuaN',
    score: '20',
    skills: [{ name: '测试技', desc: '用于验证跨届荣誉榜累加' }],
  });
  const s2Add2 = await api('/api/admin/seasons/archive-entry', ownerToken, {
    seasonId: s2.id,
    awardTitle: '测试组别',
    workTitle: '测试三角D乙',
    authorName: 'YYUAN',
    score: '19',
    skills: [{ name: '测试技二', desc: '大小写同一作者跨届合并' }],
  });
  assert.equal(s2Add1.status, 200);
  assert.equal(s2Add2.status, 200);

  const lbCrossSeason = await api('/api/seasons/leaderboard');
  assert.equal(lbCrossSeason.status, 200);
  assert.equal(lbCrossSeason.data.totalEntries, 40);
  assert.equal(lbCrossSeason.data.leaderboard[0].authorName, 'yyuaN');
  assert.equal(lbCrossSeason.data.leaderboard[0].rank, 1);
  assert.equal(lbCrossSeason.data.leaderboard[0].totalCount, 5);
  assert.equal(lbCrossSeason.data.leaderboard[0].seasonCount, 2);
  assert.equal(lbCrossSeason.data.leaderboard[0].seasons.length, 2);

  assert.equal((await api('/api/admin/seasons/archive-entry/delete', ownerToken, { id: s2Add1.data.id })).status, 200);
  assert.equal((await api('/api/admin/seasons/archive-entry/delete', ownerToken, { id: s2Add2.data.id })).status, 200);

  const lbRestored = await api('/api/seasons/leaderboard');
  assert.equal(lbRestored.data.totalEntries, 38);
  const yyuanRestored = lbRestored.data.leaderboard.find((row) => row.authorName === 'yyuaN');
  assert.equal(yyuanRestored.totalCount, 3);
  assert.equal(yyuanRestored.seasonCount, 1);
  assert.equal(yyuanRestored.rank, 2);

  console.log('PASS 荣誉殿堂独立技能框(skills)解析、持久化、跨届设计师荣誉榜与版主增删改权限验证。');
} finally {
  if (server.exitCode === null) server.kill();
  await stopped;
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
