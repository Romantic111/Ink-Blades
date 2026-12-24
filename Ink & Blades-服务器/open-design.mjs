const start = Date.parse('2026-12-25T08:00:00+08:00');
const period = 72 * 3600000;

function requireValid(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

export function openDesign(db, actor, input = null, now = Date.now()) {
  const began = now >= start;
  const round = began ? Math.floor((now - start) / period) + 1 : 1;
  const opens = start + (round - 1) * period;
  const admin = actor?.role === 'admin';
  const sql = (query, ...params) => db.prepare(query).bind(...params);
  const current = () => sql('SELECT rarity,prompt,revision FROM open_design_round WHERE round=?', round).first();
  if (began && !current()) {
    sql(`INSERT OR IGNORE INTO open_design_round(round,rarity,prompt)
      SELECT ?,rarity,prompt FROM question_bank WHERE rarity IN ('金','红')
      ORDER BY random() LIMIT 1`, round).run();
  }
  if (!actor) return;
  const question = current();
  if (input) {
    requireValid(input.round === round && input.revision === (question?.revision ?? 0), '轮次或题目已变动，请刷新后核对新题。');
    if (input.action === 'set') {
      requireValid(admin, '仅主办可以改题。', 403);
      requireValid(typeof input.prompt === 'string' && sql("SELECT 1 FROM question_bank WHERE prompt=? AND rarity IN ('金','红')", input.prompt).first(), '请从最新金、红题库中选择。', 400);
      sql(`INSERT INTO open_design_round(round,rarity,prompt)
        SELECT ?,rarity,prompt FROM question_bank WHERE prompt=?
        ON CONFLICT(round) DO UPDATE SET rarity=excluded.rarity,prompt=excluded.prompt,revision=revision+1`, round, input.prompt).run();
    } else {
      requireValid(input.action === 'submit' && began && question, '本轮暂未开放投稿。');
      const body = typeof input.body === 'string' && input.body.trim();
      requireValid(body && body.length <= 12000, '请填写 1 至 12000 字的作品。', 400);
      sql(`INSERT INTO open_design_entry(round,author,prompt,body,updated) VALUES(?,?,?,?,?)
        ON CONFLICT(round,author) DO UPDATE SET prompt=excluded.prompt,body=excluded.body,updated=excluded.updated`,
        round, actor.id, question.prompt, body, now).run();
    }
  }
  return {
    now, round, opens, closes: opens + period, began,
    question: began || admin ? current() ?? null : null,
    mine: sql('SELECT prompt,body FROM open_design_entry WHERE round=? AND author=?', round, actor.id).first() ?? null,
    count: sql('SELECT COUNT(*) AS n FROM open_design_entry WHERE round=?', round).first().n,
    bank: admin ? sql("SELECT rarity,prompt FROM question_bank WHERE rarity IN ('金','红') ORDER BY id").all().results : [],
  };
}

export function designEntries(db, actor, round, page) {
  requireValid(actor.role === 'admin', '仅主办可以查阅稿件。', 403);
  requireValid(Number.isSafeInteger(round) && round > 0 && Number.isSafeInteger(page) && page >= 0 && page < 100000, '无效轮次或页码。', 400);
  return { entries: db.prepare(`SELECT u.nickname,e.prompt,e.body,e.updated FROM open_design_entry e
    JOIN platform_user u ON u.id=e.author WHERE e.round=? ORDER BY e.updated,e.author LIMIT 11 OFFSET ?`)
    .bind(round, page * 10).all().results };
}
