import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {combatPoints,rankCombat} from './field-actions.mjs';

const label=id=>id==null?'无':('第'+Math.ceil(id/30)+'局第'+((id-1)%30+1)+'轮');
export function auditCombat(db,name){
  const rows=(q,...args)=>db.prepare(q).all(...args);
  const matches=rows(`SELECT p.*,r.nickname,o.old_down FROM game_player p
    JOIN registration r USING(token) LEFT JOIN match_origin o USING(token)
    LEFT JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=p.token
    WHERE r.nickname=? OR u.nickname=?`,name,name);
  if(matches.length!==1)throw Error('选手匹配数为 '+matches.length+'，请核对报名昵称。');
  const p=matches[0];
  const report={选手:p.nickname,当前局:p.match_id,位置:p.cell,倒地:label(p.down_round),淘汰:label(p.eliminated_round),退出:label(p.withdrawn_round),余额:p.cash};
  if(!p.down_round)return report;
  // 合局时原倒地记录被映射到新局的相同轮号，评分仍在原局。
  const round=p.down_round>150 && (p.down_round-1)%30<3 && p.old_down ? p.old_down : p.down_round;
  const match=Math.ceil(round/30);
  report.实际对决=label(round);
  const order=rows(`SELECT g.token FROM game_player g LEFT JOIN match_origin o USING(token)
    WHERE (CASE WHEN ?<=5 THEN COALESCE(o.source,g.match_id) ELSE g.match_id END)=?
    ORDER BY COALESCE(CASE WHEN ?<=5 THEN o.old_priority END,g.priority,g.rowid)`,match,match,match);
  const offset=((round-1)%30)%Math.max(order.length,1);
  const priority=[...order.slice(offset),...order.slice(0,offset)].map(r=>r.token);
  const group=rows(`SELECT g.token,g.team_id,r.nickname,r.operator,a.cell,
    COALESCE(SUM(s.base),0) AS base,COALESCE(SUM(s.spirit),0) AS spirit,
    MIN(s.decision='qualified') AND COUNT(s.judge)>0 AS qualified
    FROM action_record a JOIN game_player g ON g.token=a.player
    LEFT JOIN registration r ON r.token=g.token
    LEFT JOIN assignment t ON t.player=a.player AND t.round=a.round AND t.kind='normal' AND t.skill IS NOT NULL
    LEFT JOIN score s ON s.code=t.code
    WHERE a.round=? AND a.cell=(SELECT cell FROM action_record WHERE round=? AND player=?)
      AND (g.withdrawn_round IS NULL OR g.withdrawn_round<>? OR NOT EXISTS
        (SELECT 1 FROM submission_forfeit f WHERE f.player=g.token AND f.round=?))
    GROUP BY g.token`,round,round,p.token,round,round);
  const attackers=rows('SELECT attacker FROM game_knockdown WHERE player=? AND round=?',p.token,round).map(r=>r.attacker);
  const result=rankCombat(group,priority);
  report.同格复核=group.map(r=>({昵称:r.nickname,格:r.cell,干员:r.operator,合格:!!r.qualified,基础分:r.base,
    豪意加成:r.operator==='威龙'?r.spirit:0,对决分:combatPoints(r),轮内顺位:priority.indexOf(r.token)+1,登记击倒者:attackers.includes(r.token)}));
  const target=group.find(r=>r.token===p.token);
  if(target?.qualified && group.some(r=>r.qualified && attackers.includes(r.token) && combatPoints(r)===combatPoints(target))){
    report.同分核查=result.losers.includes(target)?'同分，按当前记录复算仍在倒地组':'与登记击倒者同分，按当前记录复算应受同分保护';
  }
  if(p.eliminated_round){
    report.淘汰时点=p.down_round===p.eliminated_round?'倒地当轮':'倒地之后';
    report.相关资金流水=rows(`SELECT r.nickname AS 昵称,l.delta AS 变动,l.balance AS 余额,l.reason AS 原因
      FROM game_cash_log l LEFT JOIN registration r ON r.token=l.player
      WHERE l.round=? AND (l.player=? OR l.player IN(SELECT attacker FROM game_knockdown WHERE player=? AND round=?))
      ORDER BY l.id`,p.eliminated_round,p.token,p.token,round);
  }
  return report;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=new DatabaseSync('/var/lib/sjd-action/competition.sqlite',{readOnly:true});
  try{
    db.exec('BEGIN');
    console.log(JSON.stringify(auditCombat(db,process.argv[2]),null,2));
  }catch(error){console.error(error.message);process.exitCode=1}
  finally{db.close()}
}
