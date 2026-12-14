import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 第二轮行动报酬纠偏。保留原随机次序，按原始流水核对，绝不重复发放。
export function correctRoundTwo(db, apply = false) {
  const reason = '第二轮行动报酬纠偏（10至100）';
  db.exec('BEGIN IMMEDIATE');
  try {
    const rows = db.prepare(`SELECT a.round,a.player,a.cash,p.cash AS balance,p.carried,
      p.eliminated_round,p.withdrawn_round,r.id AS uid,g.match_id AS match,
      (SELECT SUM(delta) FROM game_cash_log l WHERE l.player=a.player AND l.round=a.round
        AND l.reason='行动报酬') AS issued
      FROM action_record a JOIN game_round g ON g.id=a.round
      JOIN game_player p ON p.token=a.player AND p.match_id=g.match_id
      LEFT JOIN registration r ON r.token=a.player
      WHERE (a.round-1)%30=1 AND a.acted=1 AND a.cash>0
        AND NOT EXISTS(SELECT 1 FROM game_cash_log l WHERE l.player=a.player
          AND l.round=a.round AND l.reason=?)
      ORDER BY a.round,r.id`).all(reason);
    const report = [];
    for (const row of rows) {
      const amount = 10 + Math.round((row.cash - 20) * 90 / 280);
      const delta = amount - row.cash;
      const blocked = row.issued !== row.cash || row.cash < 20 || row.cash > 300
        || row.eliminated_round != null || row.carried != null || row.withdrawn_round != null
        || row.balance + delta < 0;
      report.push({match:row.match,uid:row.uid,old:row.cash,amount,delta,
        status:blocked ? '需复核，跳过' : apply ? '已修正' : '待修正'});
      if (!apply || blocked) continue;
      db.prepare('INSERT INTO game_cash_context VALUES(1,?,?)').run(row.round,reason);
      db.prepare('UPDATE game_player SET cash=ROUND(cash+?,2) WHERE token=?').run(delta,row.player);
      db.prepare('DELETE FROM game_cash_context WHERE id=1').run();
      db.prepare('UPDATE action_record SET cash=? WHERE round=? AND player=?').run(amount,row.round,row.player);
      if (!db.prepare('SELECT 1 FROM game_cash_log WHERE round=? AND player=? AND reason=? AND delta=?')
        .get(row.round,row.player,reason,delta)) throw Error('流水校验失败');
    }
    if (apply) db.exec('UPDATE action_reward_setting SET minimum=10,maximum=100 WHERE id=1 AND minimum=20 AND maximum=300');
    db.exec('COMMIT');
    return report;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(process.env.TRID_DATA || '/var/lib/sjd-action','competition.sqlite');
  if (!existsSync(file)) throw Error('未找到赛事数据库，请检查 TRID_DATA');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const apply = process.argv.includes('--apply');
    if (apply) db.prepare('VACUUM INTO ?').run(file + '.before-round-two-' + Date.now());
    const report = correctRoundTwo(db,apply);
    console.table(report);
    console.log(apply ? '已修正' : '预览可修正', report.filter(x=>!x.status.includes('跳过')).length,
      '需复核',report.filter(x=>x.status.includes('跳过')).length);
  } finally {
    db.close();
  }
}
