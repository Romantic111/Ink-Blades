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

function isMainGameEnded(db) {
  return !!db.prepare(`SELECT COUNT(*) FROM game_round g WHERE id=(SELECT MAX(id) FROM game_round WHERE match_id=g.match_id) HAVING COUNT(*)>0 AND SUM(phase<>'finished')=0`).bind().first();
}

function requireValid(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

// 从跨局大比自由正文中提取展示标题（取首个非空行并清理常见前缀）
export function parseOpenDesignHeading(body) {
  const firstLine = String(body ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
  const cleaned = firstLine
    .replace(/^#+\s*/, '')
    .replace(/^(?:武将名?|作品名(?:称)?|角色名?)[：:\s]+/, '')
    .trim();
  if (!cleaned) return '跨局大比作品';
  return cleaned.length > 32 ? `${cleaned.slice(0, 32)}…` : cleaned;
}

export function normalizeOpenDesignCode(code) {
  if (typeof code !== 'string') return '';
  const trimmed = code.trim();
  return trimmed.startsWith('OD-') ? trimmed.slice(3) : trimmed;
}

export function isOpenDesignPaper(db, code) {
  const raw = normalizeOpenDesignCode(code);
  if (!raw) return null;
  return db.prepare('SELECT code, round, author FROM open_design_paper WHERE code=?').bind(raw).first() ?? null;
}

export function openDesign(db, actor, input = null, now = Date.now()) {
  const began = now >= start;
  const ended = isMainGameEnded(db);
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
export function settleDue(db, now = Date.now(), ended = isMainGameEnded(db)) {
  if (now < start && !ended) return;
  const due = db.prepare(`SELECT round FROM open_design_round WHERE (round<=? OR ?)
    AND round NOT IN (SELECT round FROM open_design_result)`).bind(Math.floor((now - start) / period), Number(ended)).all().results;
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
    const best = active.length ? active.filter(p=>p.total===active[0].total) : [];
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
  const judgeToken = actor.token || actor.id || '';
  const settled = !!db.prepare('SELECT 1 FROM open_design_result WHERE round=?').bind(round).first();
  const entries = db.prepare(`SELECT p.code,e.prompt,e.body,CASE WHEN ? THEN u.nickname ELSE '' END AS nickname,
    CASE WHEN ? THEN e.updated ELSE 0 END AS updated,
    (SELECT points/100.0 FROM open_design_score WHERE code=p.code AND judge=?) AS mine,
    (SELECT comment FROM open_design_score WHERE code=p.code AND judge=?) AS comment,
    (SELECT COUNT(*) FROM open_design_score WHERE code=p.code) AS graded
    FROM open_design_entry e JOIN open_design_paper p USING(round,author)
    JOIN platform_user u ON u.id=e.author WHERE e.round=? ORDER BY p.code LIMIT 11 OFFSET ?`)
    .bind(Number(admin),Number(admin),judgeToken,judgeToken,round,page*10).all().results;
  return {entries,settled};
}

export function gradeDesign(db, actor, data, now = Date.now()) {
  requireValid(actor?.role === 'judge', '仅正赛评委可打分。', 403);
  const judgeToken = actor.token || actor.id;
  requireValid(typeof judgeToken === 'string' && judgeToken.length > 0, '评委账号身份异常，请重新登录。', 401);
  const rawCode = normalizeOpenDesignCode(data?.code);
  const rawPoints = data?.points ?? data?.base;
  const points = typeof rawPoints === 'number' ? rawPoints : Number(rawPoints);
  const comment = typeof data?.comment === 'string' ? data.comment.trim() : '';
  requireValid(comment.length <= 2000, '评语最多 2000 字。', 400);
  requireValid(
    rawCode.length > 0 &&
    Number.isFinite(points) &&
    points >= 0 &&
    points <= 10 &&
    Math.abs(points * 100 - Math.round(points * 100)) < 1e-8,
    '请填写 0 至 10 分，最多两位小数。',
    400,
  );
  const requestedRound = data?.round;
  if (requestedRound !== undefined && requestedRound !== null) {
    requireValid(Number.isSafeInteger(requestedRound) && requestedRound > 0, '无效轮次。', 400);
  }
  db.transaction(() => {
    const sql = (query, ...args) => db.prepare(query).bind(...args);
    const paper = sql(`SELECT code, round FROM open_design_paper WHERE code=?
      AND NOT EXISTS (SELECT 1 FROM open_design_result WHERE round=open_design_paper.round)`, rawCode).first();
    requireValid(paper && (requestedRound == null || paper.round === requestedRound), '本轮已结算或稿件已更新，请刷新。');
    const panel = sql(`SELECT DISTINCT judge FROM open_design_score JOIN open_design_paper USING(code) WHERE round=?`, paper.round).all().results;
    requireValid(panel.length < 3 || panel.some(j => j.judge === judgeToken), '本轮已有三位评委。', 403);
    sql(`INSERT INTO open_design_score(code, judge, points, comment) VALUES(?,?,?,?)
      ON CONFLICT(code, judge) DO UPDATE SET points=excluded.points, comment=excluded.comment`,
      rawCode, judgeToken, Math.round(points * 100), comment).run();
  });
  settleDue(db, now, isMainGameEnded(db));
  return { ok: true };
}

// 主办手动录入或修改跨局大比评分
export function manualGradeOpenDesign(db, code, scores, now = Date.now()) {
  const rawCode = normalizeOpenDesignCode(code);
  requireValid(rawCode.length > 0, '请选择作品并填写评分。', 400);
  db.transaction(() => {
    const sql = (query, ...args) => db.prepare(query).bind(...args);
    const paper = sql(`SELECT code, round FROM open_design_paper WHERE code=?
      AND NOT EXISTS (SELECT 1 FROM open_design_result WHERE round=open_design_paper.round)`, rawCode).first();
    requireValid(paper, '本轮已结算或稿件已更新，无法修改评分。');
    const panelSet = new Set(
      sql(`SELECT DISTINCT judge FROM open_design_score JOIN open_design_paper USING(code) WHERE round=?`, paper.round)
        .all().results.map(r => r.judge),
    );
    for (const item of scores) {
      if (item.decision && item.decision !== 'qualified') {
        requireValid(false, '跨局大比仅支持 0 至 10 分打分。', 400);
      }
      const points = Number(item.base);
      const comment = typeof item.comment === 'string' ? item.comment.trim() : '';
      requireValid(comment.length <= 2000, '评语最多 2000 字。', 400);
      requireValid(
        Number.isFinite(points) && points >= 0 && points <= 10 && Math.abs(points * 100 - Math.round(points * 100)) < 1e-8,
        '跨局大比分数须在 0 至 10 之间，最多两位小数。',
        400,
      );
      panelSet.add(item.judgeToken);
      requireValid(panelSet.size <= 3, '每轮跨局大比最多由三位评委打分。', 409);
      sql(`INSERT INTO open_design_score(code, judge, points, comment) VALUES(?,?,?,?)
        ON CONFLICT(code, judge) DO UPDATE SET points=excluded.points, comment=excluded.comment`,
        rawCode, item.judgeToken, Math.round(points * 100), comment).run();
    }
  });
  settleDue(db, now, isMainGameEnded(db));
  return {};
}

// 供评委盲审队列统一拉取跨局大比稿件（隐藏作者与局内坐标）
export function openDesignJudgeEntries(db, judgeToken, now = Date.now()) {
  if (now >= start) settleDue(db, now, isMainGameEnded(db));
  const rows = db.prepare(`SELECT e.round, e.prompt, e.body, p.code, odr.rarity,
    res.round IS NOT NULL AS settled,
    s.points AS myPoints,
    COALESCE(s.comment, '') AS myComment,
    (SELECT COUNT(*) FROM open_design_score sc WHERE sc.code=p.code) AS gradedCount
    FROM open_design_entry e
    JOIN open_design_paper p USING(round, author)
    LEFT JOIN open_design_round odr ON odr.round=e.round
    LEFT JOIN open_design_result res ON res.round=e.round
    LEFT JOIN open_design_score s ON s.code=p.code AND s.judge=?
    WHERE TRIM(e.body)<>''
    ORDER BY (res.round IS NOT NULL) ASC, e.round DESC, p.code ASC`).bind(judgeToken || '').all().results;
  return rows.map((row) => ({
    round: row.round,
    cell: '跨局大比',
    prompt: row.prompt,
    code: `OD-${row.code}`,
    generalName: parseOpenDesignHeading(row.body),
    hp: '',
    title: '',
    skill: row.body,
    faq: '',
    designIdea: '',
    explanation: '',
    example: '',
    base: row.myPoints != null ? Number((row.myPoints / 100).toFixed(2)) : null,
    spirit: row.myPoints != null ? 0 : null,
    decision: row.myPoints != null ? 'qualified' : null,
    comment: row.myPoints != null ? row.myComment : '',
    kind: 'open_design',
    canScoreSpirit: 0,
    phase: row.settled ? 'settled' : 'review',
    rarity: row.rarity ?? null,
    gradedCount: Number(row.gradedCount ?? 0),
  }));
}

// 供主办「投稿与评分」统一展示跨局大比稿件
export function openDesignAdminAssignments(db, now = Date.now()) {
  if (now >= start) settleDue(db, now, isMainGameEnded(db));
  const rows = db.prepare(`SELECT e.round, e.prompt, e.body, e.updated, p.code, odr.rarity,
    res.round IS NOT NULL AS settled,
    u.uid, u.nickname, COALESCE(u.legacy_token, u.id) AS playerToken,
    (SELECT CAST(r.id AS TEXT) FROM registration r WHERE r.token=COALESCE(u.legacy_token, u.id) ORDER BY r.id DESC LIMIT 1) AS playerId,
    (SELECT gp.team_name FROM game_player gp WHERE gp.token=COALESCE(u.legacy_token, u.id) ORDER BY gp.rowid DESC LIMIT 1) AS proxyTeam,
    (SELECT ROUND(SUM(s.points)/100.0, 2) FROM open_design_score s WHERE s.code=p.code) AS scoreTotal,
    (SELECT COUNT(*) FROM open_design_score s WHERE s.code=p.code) AS scoreCount
    FROM open_design_entry e
    JOIN open_design_paper p USING(round, author)
    JOIN platform_user u ON u.id=e.author
    LEFT JOIN open_design_round odr ON odr.round=e.round
    LEFT JOIN open_design_result res ON res.round=e.round
    WHERE TRIM(e.body)<>''
    ORDER BY e.round DESC, e.updated DESC, p.code ASC`).bind().all().results;
  return rows.map((row) => ({
    name: row.nickname,
    playerId: row.playerId || row.nickname,
    round: row.round,
    cell: '跨局大比',
    code: `OD-${row.code}`,
    kind: 'open_design',
    submitted: 1,
    submittedAt: row.updated,
    scoreTotal: row.scoreTotal ?? null,
    scoreCount: Number(row.scoreCount ?? 0),
    proxyUid: row.uid ?? null,
    proxyName: row.nickname,
    proxyTeam: row.proxyTeam ?? null,
    forfeited: 0,
    canProxy: 0,
    confirmed: 1,
    prompt: row.prompt,
    extraEdits: 0,
    canGrantEdit: 0,
    rarity: row.rarity ?? null,
    reward: null,
    generalName: parseOpenDesignHeading(row.body),
    hp: '',
    title: '',
    skill: row.body,
    faq: '',
    designIdea: '',
    explanation: '',
    example: '',
    settled: Boolean(row.settled),
  }));
}

// 供主办查看/录入单篇跨局大比稿件评分详情
export function openDesignSubmissionDetails(db, code, heartClues = []) {
  const rawCode = normalizeOpenDesignCode(code);
  const submission = db.prepare(`SELECT u.nickname AS name, e.round, '跨局大比' AS cell, e.prompt,
    e.body AS skill, 'open_design' AS kind, 1 AS confirmed,
    CASE WHEN res.round IS NOT NULL THEN 'settled' ELSE 'review' END AS phase
    FROM open_design_paper p
    JOIN open_design_entry e USING(round, author)
    JOIN platform_user u ON u.id=p.author
    LEFT JOIN open_design_result res ON res.round=p.round
    WHERE p.code=?`).bind(rawCode).first();
  if (!submission) return null;
  const judges = db.prepare(`SELECT j.name,
    CASE WHEN s.points IS NOT NULL THEN ROUND(s.points / 100.0, 2) END AS base,
    CASE WHEN s.points IS NOT NULL THEN 0 END AS spirit,
    CASE WHEN s.points IS NOT NULL THEN 'qualified' END AS decision,
    COALESCE(s.comment, '') AS comment
    FROM account j
    LEFT JOIN open_design_score s ON s.judge=j.token AND s.code=?
    WHERE j.role='judge'
    ORDER BY j.name`).bind(rawCode).all().results;
  return {
    submission: {
      ...submission,
      generalName: parseOpenDesignHeading(submission.skill),
      hp: '',
      title: '',
      faq: '',
      designIdea: '',
      explanation: '',
      example: '',
    },
    judges,
    heart: false,
    heartClues,
  };
}

// 供主办导出 Excel 时一并导出跨局大比稿件与评委打分/评语
export function openDesignResultsDesigns(db) {
  const designs = db.prepare(`SELECT
    COALESCE((SELECT CAST(r.id AS TEXT) FROM registration r WHERE r.token=COALESCE(u.legacy_token, u.id) ORDER BY r.id DESC LIMIT 1), u.nickname) AS playerId,
    COALESCE((SELECT r.nickname FROM registration r WHERE r.token=COALESCE(u.legacy_token, u.id) ORDER BY r.id DESC LIMIT 1), u.nickname) AS nickname,
    COALESCE((SELECT r.operator FROM registration r WHERE r.token=COALESCE(u.legacy_token, u.id) ORDER BY r.id DESC LIMIT 1), '') AS operator,
    0 AS match,
    e.round AS round,
    '跨局大比' AS cell,
    'OD-' || p.code AS code,
    p.code AS rawCode,
    e.prompt,
    e.body AS skill,
    '跨局大比' AS topicType
    FROM open_design_paper p
    JOIN open_design_entry e USING(round, author)
    JOIN platform_user u ON u.id=p.author
    WHERE TRIM(e.body)<>''
    ORDER BY e.round ASC, p.code ASC`).bind().all().results;
  const scoreRows = db.prepare(`SELECT s.code AS rawCode,
    COALESCE(j.name, '评委') AS judge,
    ROUND(s.points / 100.0, 2) AS base,
    0 AS spirit,
    'qualified' AS decision,
    COALESCE(s.comment, '') AS comment
    FROM open_design_score s
    LEFT JOIN account j ON j.token=s.judge
    ORDER BY s.code, j.name`).bind().all().results;
  const scoreMap = new Map();
  const judges = new Set();
  for (const row of scoreRows) {
    judges.add(row.judge);
    let list = scoreMap.get(row.rawCode);
    if (!list) {
      list = [];
      scoreMap.set(row.rawCode, list);
    }
    list.push({
      judge: row.judge,
      base: row.base,
      spirit: row.spirit,
      decision: row.decision,
      comment: row.comment,
    });
  }
  return {
    judges: Array.from(judges),
    designs: designs.map(({ rawCode, ...item }) => ({
      ...item,
      generalName: parseOpenDesignHeading(item.skill),
      hp: '',
      title: '',
      faq: '',
      designIdea: '',
      explanation: '',
      example: '',
      scores: scoreMap.get(rawCode) ?? [],
    })),
  };
}
