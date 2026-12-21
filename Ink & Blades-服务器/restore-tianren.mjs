import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { restoreContestMember } from './teams-social.mjs';

// 仅由管理员显式执行。用同一写事务校验、恢复队籍、定位和记账。
export function restoreTianren(db) {
  const get=(q,...args)=>db.prepare(q).get(...args);
  const run=(q,...args)=>db.prepare(q).run(...args);
  const session={prepare:query=>({bind:(...args)=>({
    first:()=>get(query,...args),
    all:()=>({results:db.prepare(query).all(...args)}),
    run:()=>({meta:run(query,...args)})
  })})};
  const event='恢复天任25至H2';
  db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  try {
    if(get('SELECT 1 FROM contest_audit WHERE event=?',event)) {
      db.exec('ROLLBACK');
      return '此前已执行，未重复移动选手。';
    }
    const rows=db.prepare(`SELECT p.*,r.status,r.operator,u.id userId,f.round,p.token player,
      g.id latest,g.phase FROM registration r JOIN game_player p ON r.token=p.token
      JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=p.token
      JOIN submission_forfeit f ON f.player=p.token AND f.round=p.withdrawn_round
      JOIN game_round missed ON missed.id=f.round AND missed.match_id=p.match_id
      JOIN game_round g ON g.id=(SELECT MAX(id) FROM game_round WHERE match_id=p.match_id)
      WHERE r.id=25 AND r.nickname='天任' AND p.match_id BETWEEN 1 AND 5`).all();
    if(rows.length!==1) throw Error('未找到唯一匹配的天任（报名25号）弃权记录。');
    const a=rows[0];
    if(a.status!=='cancelled'||!a.team_name||a.down_round!=null||a.eliminated_round!=null||
      get('SELECT 1 FROM contest_member WHERE user_id=?',a.userId))
      throw Error('队籍或淘汰状态不符。');
    if(a.phase==='finished'||get('SELECT 1 FROM game_publication')||
      get('SELECT 1 FROM game_move WHERE player=? AND round BETWEEN ? AND ?',a.player,a.round,a.latest))
      throw Error('比赛已结束或已有选格记录。');
    const occupants=get("SELECT count(*) n FROM game_player WHERE match_id=? AND cell='H2' AND token<>? AND withdrawn_round IS NULL AND eliminated_round IS NULL",a.match_id,a.player).n;
    restoreContestMember(session,a);
    run("UPDATE game_player SET cell='H2',carried=NULL WHERE token=?",a.player);
    // 不补写已结束轮次。若新一轮已经开放，同步当前落点，避免再次判为未选格。
    if(a.latest>a.round && ['move','submission'].includes(a.phase))
      run("INSERT INTO game_move(round,player,cell) VALUES(?,?,'H2')",a.latest,a.player);
    if(!get(`SELECT 1 FROM game_player p JOIN registration r USING(token)
      JOIN contest_member m ON m.user_id=? WHERE p.token=? AND p.cell='H2'
      AND p.withdrawn_round IS NULL AND r.status='approved' AND p.cash=?
      AND NOT EXISTS(SELECT 1 FROM submission_forfeit WHERE player=p.token)`,a.userId,a.player,a.cash))
      throw Error('恢复结果校验失败。');
    run('INSERT INTO contest_audit(actor,event,round,detail,created) VALUES(?,?,?,?,?)',
      'ink-admin',event,a.latest,JSON.stringify({报名号:25,弃权轮次:a.round,位置:[a.cell,'H2']}),Date.now());
    db.exec('COMMIT');
    return '天任（报名25号）已恢复，第'+a.match_id+'局，位置 H2，同格其他选手 '+occupants+' 人，原物资保留。';
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=new DatabaseSync('/var/lib/sjd-action/competition.sqlite');
  try { console.log(restoreTianren(db)); }
  catch(error){ console.error('未恢复：'+error.message); process.exitCode=1; }
  finally { db.close(); }
}
