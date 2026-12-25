const start = Date.parse('2026-12-25T08:00:00+08:00');
const period = 72 * 3600000;

// 正赛资金按万计，轮空不影响资格。
const prize = 500;
function livePlayer(db, token) {
  return db.prepare(`SELECT p.token, g.id AS round FROM game_player p
    JOIN game_round g ON g.id=(SELECT MAX(id) FROM game_round WHERE match_id=p.match_id)
    WHERE p.token=? AND p.withdrawn_round IS NULL AND p.down_round IS NULL
    AND p.eliminated_round IS NULL AND p.carried IS NULL AND g.phase <> 'finished'
    AND NOT EXISTS (SELECT 1 FROM submission_forfeit WHERE player=p.token)`).bind(token).first();
}

function requireValid(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

export function openDesign(db, actor, input = null, now = Date.now()) {
  const began = now >= start;
  const ended = !!db.prepare(`SELECT COUNT(*) FROM game_round g WHERE id=(SELECT MAX(id) FROM game_round WHERE match_id=g.match_id) HAVING COUNT(*)>0 AND SUM(phase<>'finished')=0`).bind().first();
  const round = ended ? Math.max(1, db.prepare("SELECT MAX(round) AS n FROM open_design_round").bind().first().n ?? 1) : began ? Math.floor((now - start) / period) + 1 : 1;
  const opens = start + (round - 1) * period;
  const admin = actor?.role === 'admin';
  const sql = (query, ...params) => db.prepare(query).bind(...params);
  const current = () => sql('SELECT rarity,prompt,revision FROM open_design_round WHERE round=?', round).first();
  if (began) settleDue(db, now, ended);
  if (began && !ended && !current()) {
    sql(`INSERT OR IGNORE INTO open_design_round(round,rarity,prompt)
      SELECT ?,rarity,prompt FROM question_bank WHERE rarity IN ('金','红')
      ORDER BY random() LIMIT 1`, round).run();
  }
  if (!actor) return;
  const eligible = !ended && actor.role === 'player' && !!livePlayer(db, actor.token);
  const question = current();
  if (input) {
    requireValid(!ended, '三角D正赛已结束。');
    requireValid(input.round === round && input.revision === (question?.revision ?? 0), '轮次或题目已变动，请刷新后核对新题。');
    if (input.action === 'set') {
      requireValid(admin, '仅主办可以改题。', 403);
      requireValid(typeof input.prompt === 'string' && sql("SELECT 1 FROM question_bank WHERE prompt=? AND rarity IN ('金','红')", input.prompt).first(), '请从最新金、红题库中选择。', 400);
      sql(`INSERT INTO open_design_round(round,rarity,prompt)
        SELECT ?,rarity,prompt FROM question_bank WHERE prompt=?
        ON CONFLICT(round) DO UPDATE SET rarity=excluded.rarity,prompt=excluded.prompt,revision=revision+1`, round, input.prompt).run();
    } else {
      requireValid(input.action === 'submit' && began && question, '本轮暂未开放投稿。');
      requireValid(eligible, '仅仍在赛且未倒地的三角D选手可以投稿或修改作品。', 403);
      const body = typeof input.body === 'string' && input.body.trim();
      requireValid(body && body.length <= 12000, '请填写 1 至 12000 字的作品。', 400);
      sql(`INSERT INTO open_design_entry(round,author,prompt,body,updated) VALUES(?,?,?,?,?)
        ON CONFLICT(round,author) DO UPDATE SET prompt=excluded.prompt,body=excluded.body,updated=excluded.updated`,
        round, actor.id, question.prompt, body, now).run();
    }
  }
  return {
    ended, judge: actor.role === 'judge',
    results: sql('SELECT round,winners FROM open_design_result ORDER BY round DESC LIMIT 30').all().results.map(r=>({round:r.round,winners:JSON.parse(r.winners)})),
    pending: admin || actor.role === 'judge' ? sql(`SELECT DISTINCT e.round FROM open_design_entry e
      LEFT JOIN open_design_result r USING(round) WHERE r.round IS NULL ORDER BY e.round`).all().results.map(r=>r.round) : [],
    prize, eligible, now, round, opens, closes: opens + period, began,
    question: began || admin ? current() ?? null : null,
    mine: sql('SELECT prompt,body FROM open_design_entry WHERE round=? AND author=?', round, actor.id).first() ?? null,
    count: sql('SELECT COUNT(*) AS n FROM open_design_entry WHERE round=?', round).first().n,
    bank: admin ? sql("SELECT rarity,prompt FROM question_bank WHERE rarity IN ('金','红') ORDER BY id").all().results : [],
  };
}


// 统一按百分之一万分配，余额与正赛资金流水在同一事务内落库。
function settleDue(db, now, ended) {
  const due = db.prepare(`SELECT round FROM open_design_round WHERE (round<=? OR ?)
    AND round NOT IN (SELECT round FROM open_design_result)`).bind(Math.floor((now-start)/period), Number(ended)).all().results;
  for (const {round} of due) db.transaction(() => {
    const sql = (query,...args) => db.prepare(query).bind(...args);
    if (sql('SELECT 1 FROM open_design_result WHERE round=?',round).first()) return;
    const papers = sql(`SELECT p.code,u.nickname,COALESCE(u.legacy_token,u.id) AS token,
      COUNT(s.judge) AS n,SUM(s.points) AS total
      FROM open_design_paper p JOIN platform_user u ON u.id=p.author
      LEFT JOIN open_design_score s ON s.code=p.code
      WHERE p.round=? GROUP BY p.code ORDER BY total DESC,p.code`,round).all().results;
    const active = papers.map(p=>({...p,player:livePlayer(db,p.token)})).filter(p=>p.player);
    if (active.some(p=>p.n!==3)) return;
    const best = active.filter(p=>p.total===active[0].total);
    const winners = best.map((p,i)=>{
      const amount = (Math.floor(prize*100/best.length) + Number(i < (prize*100)%best.length))/100;
      sql('INSERT OR REPLACE INTO game_cash_context VALUES(1,?,?)',p.player.round,'跨局大比第'+round+'轮奖金').run();
      sql('UPDATE game_player SET cash=ROUND(cash+?,2) WHERE token=?',amount,p.token).run();
      sql('DELETE FROM game_cash_context WHERE id=1').run();
      return {name:p.nickname,amount,score:Number((p.total/300).toFixed(4))};
    });
    sql('INSERT INTO open_design_result VALUES(?,?,?)',round,now,JSON.stringify(winners)).run();
  });
}

export function designEntries(db, actor, round, page) {
  const admin = actor.role === 'admin';
  requireValid(admin || actor.role === 'judge', '仅评委或主办可以查阅稿件。', 403);
  requireValid(Number.isSafeInteger(round) && round > 0 && Number.isSafeInteger(page) && page >= 0 && page < 100000, '无效轮次或页码。', 400);
  const settled = !!db.prepare('SELECT 1 FROM open_design_result WHERE round=?').bind(round).first();
  const entries = db.prepare(`SELECT p.code,e.prompt,e.body,CASE WHEN ? THEN u.nickname ELSE '' END AS nickname,
    CASE WHEN ? THEN e.updated ELSE 0 END AS updated,
    (SELECT points/100.0 FROM open_design_score WHERE code=p.code AND judge=?) AS mine,
    (SELECT COUNT(*) FROM open_design_score WHERE code=p.code) AS graded
    FROM open_design_entry e JOIN open_design_paper p USING(round,author)
    JOIN platform_user u ON u.id=e.author WHERE e.round=? ORDER BY p.code LIMIT 11 OFFSET ?`)
    .bind(Number(admin),Number(admin),actor.token ?? '',round,page*10).all().results;
  return {entries,settled};
}

export function gradeDesign(db, actor, data, now=Date.now()) {
  requireValid(actor.role==='judge','仅正赛评委可打分。',403);
  const {code,points,round}=data ?? {};
  requireValid(typeof code==='string' && Number.isSafeInteger(round) && Number.isFinite(points) &&
    points>=0 && points<=10 && Math.abs(points*100-Math.round(points*100))<1e-8,'请填写 0 至 10 分，最多两位小数。',400);
  db.transaction(()=>{
    const sql=(query,...args)=>db.prepare(query).bind(...args);
    requireValid(sql(`SELECT 1 FROM open_design_paper WHERE code=? AND round=?
      AND NOT EXISTS (SELECT 1 FROM open_design_result WHERE round=?)`,code,round,round).first(),'本轮已结算或稿件已更新，请刷新。');
    const panel=sql(`SELECT DISTINCT judge FROM open_design_score JOIN open_design_paper USING(code) WHERE round=?`,round).all().results;
    requireValid(panel.length<3 || panel.some(j=>j.judge===actor.token),'本轮已有三位评委。',403);
    sql(`INSERT INTO open_design_score VALUES(?,?,?)
      ON CONFLICT(code,judge) DO UPDATE SET points=excluded.points`,code,actor.token,Math.round(points*100)).run();
  });
  settleDue(db,now,false);
  return {ok:true};
}
