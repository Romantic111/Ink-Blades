import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { rankings } from './Ink & Blades-服务器/complete-rules.mjs';

const directory = mkdtempSync(join(tmpdir(), 'ink-diy-community-'));
const server = spawn(process.execPath, ['Ink & Blades-服务器/server.mjs'], {
  env: { ...process.env, TRID_DATA: directory, TRID_PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const stopped = new Promise((resolve) => server.once('exit', resolve));

let port = 0;

async function api(path, token, body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: {
      'X-SJD-Request': '1',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
}

try {
  port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('测试服务启动超时')), 15000);
    stopped.then(() => {
      clearTimeout(timer);
      reject(new Error('测试服务提前退出'));
    });
    server.stdout.on('data', (chunk) => {
      const m = String(chunk).match(/Local origin ready\s+\S+\s+(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
  });

  // 1. 注册 3 名测试用户
  const regA = await api('/api/platform/register', null, {
    qq: '18800001',
    nickname: '设计甲',
    password: 'StartingPassword-81',
    remember: true,
  });
  const regB = await api('/api/platform/register', null, {
    qq: '18800002',
    nickname: '审稿乙',
    password: 'StartingPassword-82',
    remember: true,
  });
  const regC = await api('/api/platform/register', null, {
    qq: '18800003',
    nickname: '路人丙',
    password: 'StartingPassword-83',
    remember: true,
  });
  assert.equal(regA.status, 200);
  assert.equal(regB.status, 200);
  assert.equal(regC.status, 200);

  const tokenA = regA.data.token;
  const tokenB = regB.data.token;
  const tokenC = regC.data.token;
  const template = { name:'测试', theme:0, layers:[{kind:'name',x:1,y:2,w:50,h:80,angle:0,size:32}] };
  const cloud = '/api/portfolio/versions';
  assert.equal((await api(cloud,tokenA,{design:template,archiveId:999999})).status,403);
  assert.equal((await api(cloud,tokenA,{design:template})).status,200);
  const [version] = (await api(cloud,tokenA)).data.versions;
  assert.deepEqual((await api(cloud,tokenB)).data.versions,[]);
  assert.equal((await api(cloud+'?id='+version.id,tokenB)).status,404);
  await api(cloud,tokenB,{remove:version.id});
  assert.deepEqual((await api(cloud+'?id='+version.id,tokenA)).data.design,template);
  await api(cloud,tokenA,{remove:version.id});
  assert.deepEqual((await api(cloud,tokenA)).data.versions,[]);
  const path = '/api/portfolio/templates';
  assert.equal((await api(path,tokenA,{...template,layers:[]})).status,400);
  for (const token of [tokenA,tokenA,tokenB]) assert.equal((await api(path,token,template)).status,200);
  const {items} = (await api(path,tokenA)).data;
  assert.deepEqual(items.map(i=>i.revision),[2,1]);
  assert.deepEqual((await api(path+'?id='+items[0].id,tokenB)).data.layers,template.layers);
  // 新版工坊的附加图层上限独立于内置文字、立绘等图层。
  const extras = Array.from({length:201}, (_,i) => ({
    key:'extra-'+i, options:{}, extra:{id:'extra-'+i,width:100},
  }));
  const studio = {studio:2,base:'silver-city',name:'图层边界',
    style:{columns:'自动',size:0,gap:1.26,spacing:0,font:'宋体'},
    layers:[{key:'技能区',options:{}},...extras]};
  assert.equal((await api(path,tokenA,studio)).status,400);
  studio.layers.pop();
  assert.equal((await api(path,tokenA,studio)).status,200);

  const sessionA = (await api('/api/platform/session', tokenA)).data.user;
  const sessionB = (await api('/api/platform/session', tokenB)).data.user;
  assert.ok(sessionA?.uid && sessionB?.uid);
  const startXpB = Number(sessionB.xp || 0);

  // 2. 在数据库写入荣誉殿堂、设计库、作品集与 5 篇 DIY 帖子及模拟实时榜数据
  const db = new DatabaseSync(join(directory, 'competition.sqlite'));
  let postIds = [];
  let workIdShort = 0;
  let workIdLong = 0;
  try {
    const userA = db.prepare('SELECT id, uid FROM platform_user WHERE qq=?').get('18800001');
    const userB = db.prepare('SELECT id, uid FROM platform_user WHERE qq=?').get('18800002');
    const now = Date.now();

    const insertPost = db.prepare(
      "INSERT INTO feed_post(author, scope, body, posted) VALUES(?, 'blog', ?, ?)",
    );
    postIds = [1, 2, 3, 4, 5].map((i) =>
      Number(insertPost.run(userA.id, `【天机${i}】锁定技，测试技能描述${i}。`, now + i).lastInsertRowid),
    );

    const seasonId = Number(
      db.prepare('SELECT id FROM contest_season LIMIT 1').get()?.id ||
        db
          .prepare(
            "INSERT INTO contest_season(slug,name,status,created_at,updated_at) VALUES('s-test','测试赛季','active',?,?)",
          )
          .run(now, now).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO contest_archive_entry(season_id,rank_label,award_title,author_name,author_uid,work_title,faction,summary,score,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    ).run(seasonId, '第1名', '测试轮', '设计甲', userA.uid, '霜翎测试将', '魏', '测试殿堂机制描述', '24', now);

    const archiveId = db.prepare('SELECT id FROM contest_archive_entry WHERE author_uid=? ORDER BY id DESC').get(userA.uid).id;
    assert.equal((await api(cloud,tokenB,{design:template,archiveId})).status,403);
    assert.equal((await api(cloud,tokenA,{design:template,archiveId})).status,200);
    assert.equal((await api(cloud,tokenA)).data.versions[0].archiveId,archiveId);

    workIdShort = Number(
      db
        .prepare(
          "INSERT INTO ib_item(kind,owner,target,title,body,extra,created,updated) VALUES('work',?,0,'测试库甲','【霜斩】出牌阶段限一次。','{}',?,?)",
        )
        .run(userA.uid, now, now).lastInsertRowid,
    );
    workIdLong = Number(
      db
        .prepare(
          "INSERT INTO ib_item(kind,owner,target,title,body,extra,created,updated) VALUES('work',?,0,'测试库乙','【惊蛰】准备阶段你可摸一张牌。','{}',?,?)",
        )
        .run(userA.uid, now, now).lastInsertRowid,
    );

    db.prepare(
      "INSERT INTO user_portfolio_card(user_id,title,general_name,faction,skills,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
    ).run(userA.id, '霜华作品集', '霜华作品集', '群', '【寒锋】造成伤害后摸一张牌。', now, now);

    // 实时天骄榜 / 富豪榜 UID 映射测试数据
    const judgeToken = 'judge-tok-1';
    db.prepare("INSERT OR IGNORE INTO account(token,name,role) VALUES(?,'评委一','judge')").run(judgeToken);
    db.prepare("INSERT OR IGNORE INTO account(token,name,role) VALUES(?,'设计甲','player')").run(userA.id);
    db.prepare("INSERT OR IGNORE INTO review_round(id,locked) VALUES(1,1)").run();
    db.prepare(
      "INSERT INTO game_round(id,deadline,phase) VALUES(1,?,'settled')",
    ).run(now);
    db.prepare(
      "INSERT INTO game_player(token,match_id,team_id,team_name,cell,cash) VALUES(?,1,'T1','测试队','A1',188.5)",
    ).run(userA.id);
    db.prepare(
      "INSERT INTO assignment(code,round,player,cell,kind,prompt,general_name,title,skill) VALUES('C-01',1,?,'A1','normal','测试题','测试天骄将','称号','【天骄技】测试。')",
    ).run(userA.id);
    db.prepare(
      "INSERT INTO score(code,judge,decision,base,spirit,comment) VALUES('C-01',?,'qualified',9.5,1,'佳作')",
    ).run(judgeToken);
  } finally {
    db.close();
  }

  // 3. 验证撞名查重 API
  const checkRes = await api(
    `/api/plaza/diy-check?terms=${encodeURIComponent('曹操,奸雄,霜翎测试将,霜斩,霜华作品集')}`,
    tokenB,
  );
  assert.equal(checkRes.status, 200);
  assert.ok(checkRes.data.matches.official.some((o) => o.name === '曹操' && o.exact));
  assert.ok(checkRes.data.matches.official.some((o) => o.name === '奸雄' && o.exact));
  assert.ok(checkRes.data.matches.archive.some((a) => a.title === '霜翎测试将'));
  assert.ok(checkRes.data.matches.library.some((l) => l.title === '测试库甲'));
  assert.ok(checkRes.data.matches.portfolio.some((p) => p.title === '霜华作品集'));

  // 4. 验证强度快评投票、切换立场与再次点击取消
  const pid0 = postIds[0];
  let vRes = await api('/api/plaza/strength-vote', tokenB, { postId: pid0, stance: 'strong' });
  assert.equal(vRes.status, 200);
  assert.equal(vRes.data.strength.strong, 1);
  assert.equal(vRes.data.strength.viewerStance, 'strong');

  vRes = await api('/api/plaza/strength-vote', tokenB, { postId: pid0, stance: 'op' });
  assert.equal(vRes.data.strength.strong, 0);
  assert.equal(vRes.data.strength.op, 1);
  assert.equal(vRes.data.strength.viewerStance, 'op');

  vRes = await api('/api/plaza/strength-vote', tokenB, { postId: pid0, stance: 'op' });
  assert.equal(vRes.data.strength.total, 0);
  assert.equal(vRes.data.strength.viewerStance, null);

  const metaRes = await api(`/api/plaza/diy-meta?postIds=${postIds.join(',')}`, tokenB);
  assert.equal(metaRes.status, 200);
  assert.ok(metaRes.data.byPost[String(pid0)]);

  // 5. 验证技能批注与采纳 XP + 5次「审稿达人」自动勋章
  const selfNote = await api('/api/plaza/skill-note', tokenA, {
    postId: pid0,
    skillIndex: 0,
    skillName: '天机1',
    body: '作者自己补充一条设计备忘。',
  });
  assert.equal(selfNote.status, 200);
  const badSelfAdopt = await api('/api/plaza/skill-note/adopt', tokenA, { noteId: selfNote.data.note.id });
  assert.equal(badSelfAdopt.status, 400);

  const bNotes = [];
  for (let i = 0; i < 5; i += 1) {
    const nRes = await api('/api/plaza/skill-note', tokenB, {
      postId: postIds[i],
      skillIndex: 0,
      skillName: `天机${i + 1}`,
      body: `建议把第${i + 1}条技能的触发时机细化为出牌阶段限一次，避免循环。`,
    });
    assert.equal(nRes.status, 200);
    bNotes.push(nRes.data.note);
  }

  // 非原帖作者无权采纳
  const forbidAdopt = await api('/api/plaza/skill-note/adopt', tokenB, { noteId: bNotes[0].id });
  assert.equal(forbidAdopt.status, 403);

  // 原帖作者采纳第 1~4 条（每条 +15 XP，暂未达 5 条不发勋章）
  for (let i = 0; i < 4; i += 1) {
    const aRes = await api('/api/plaza/skill-note/adopt', tokenA, { noteId: bNotes[i].id });
    assert.equal(aRes.status, 200);
    assert.equal(aRes.data.xpAwarded, 15);
    assert.equal(aRes.data.medalGranted, false);
  }

  // 重复采纳同一条批注不会重复加 XP
  const dupAdopt = await api('/api/plaza/skill-note/adopt', tokenA, { noteId: bNotes[0].id });
  assert.equal(dupAdopt.status, 200);
  assert.equal(dupAdopt.data.xpAwarded, 0);

  // 采纳第 5 条触发「审稿达人」自动勋章
  const fifthAdopt = await api('/api/plaza/skill-note/adopt', tokenA, { noteId: bNotes[4].id });
  assert.equal(fifthAdopt.status, 200);
  assert.equal(fifthAdopt.data.xpAwarded, 15);
  assert.equal(fifthAdopt.data.medalGranted, true);

  const profileB = (await api(`/api/community/profile?uid=${sessionB.uid}`, tokenA)).data.profile;
  assert.ok(profileB.medals.some((m) => m.code === 'diy_reviewer' && m.label === '审稿达人'));

  // 6. 验证删除批注权限（路人 403，批注者 200）
  const extraNote = await api('/api/plaza/skill-note', tokenB, {
    postId: pid0,
    skillIndex: 0,
    skillName: '天机1',
    body: '待删除的临时批注文本。',
  });
  assert.equal((await api('/api/plaza/skill-note/delete', tokenC, { noteId: extraNote.data.note.id })).status, 403);
  assert.equal((await api('/api/plaza/skill-note/delete', tokenB, { noteId: extraNote.data.note.id })).status, 200);

  // 7. 验证 hub daily (+10 XP 幂等) 与 review (>=30字 +8 XP 幂等)
  const d1 = await api('/api/tools', tokenB, {
    op: 'hub',
    action: 'daily',
    title: '今日测试',
    body: '我的每日一题方案：出牌阶段弃一张牌令目标展示手牌。',
  });
  assert.equal(d1.status, 200);
  assert.equal(d1.data.xpAwarded, 10);

  const d2 = await api('/api/tools', tokenB, {
    op: 'hub',
    action: 'daily',
    title: '今日测试',
    body: '同一天再提交一次不应该重复加分。',
  });
  assert.equal(d2.status, 200);
  assert.equal(Boolean(d2.data.xpAwarded), false);

  const rShort = await api('/api/tools', tokenB, {
    op: 'hub',
    action: 'review',
    target: workIdShort,
    marks: [4, 4, 4, 4],
    body: '很不错！',
  });
  assert.equal(rShort.status, 200);
  assert.equal(Boolean(rShort.data.xpAwarded), false);

  const rLong1 = await api('/api/tools', tokenB, {
    op: 'hub',
    action: 'review',
    target: workIdLong,
    marks: [5, 4, 5, 4],
    body: '这个设计把准备阶段过牌和后续回合互动结合得很稳健，收益曲线平滑且没有明显正反馈滚雪球漏洞。',
  });
  assert.equal(rLong1.status, 200);
  assert.equal(rLong1.data.xpAwarded, 8);

  const rLong2 = await api('/api/tools', tokenB, {
    op: 'hub',
    action: 'review',
    target: workIdLong,
    marks: [5, 5, 5, 5],
    body: '对同一件作品补充第二次三十字以上的评价文本，验证不会对同一作品重复领取评鉴经验值。',
  });
  assert.equal(rLong2.status, 200);
  assert.equal(Boolean(rLong2.data.xpAwarded), false);

  const afterB = (await api('/api/platform/session', tokenB)).data.user;
  assert.equal(Number(afterB.xp), startXpB + 75 + 10 + 8);

  // 8. 验证 rankings(db) 返回 live.prodigy 与 live.wealth 的 uid 字段
  const verifyDb = new DatabaseSync(join(directory, 'competition.sqlite'));
  try {
    const dbWrap = {
      prepare(sqlText) {
        const stmt = verifyDb.prepare(sqlText);
        return {
          bind(...args) {
            return {
              first: () => stmt.get(...args),
              all: () => ({ results: stmt.all(...args) }),
              run: () => ({ meta: stmt.run(...args) }),
            };
          },
        };
      },
    };
    const r = await rankings(dbWrap);
    assert.equal(r.live.prodigy.length, 1);
    assert.equal(r.live.prodigy[0].uid, sessionA.uid);
    assert.equal(r.live.wealth.length, 1);
    assert.equal(r.live.wealth[0].uid, sessionA.uid);
  } finally {
    verifyDb.close();
  }

  console.log('test-diy-community 通过：查重、强度投票、技能逐条批注、XP幂等闭环、审稿达人勋章与实时榜UID全绿');
} finally {
  server.kill();
  await stopped;
  rmSync(directory, { recursive: true, force: true });
}
