const sql = (db,query,...args)=>db.prepare(query).bind(...args);
const rows = async (db,query,...args)=>(await sql(db,query,...args).all()).results;
const one = (db,query,...args)=>sql(db,query,...args).first();
const guard="EXISTS(SELECT 1 FROM game_round WHERE id=? AND phase='settled')";
const unpublished="NOT EXISTS(SELECT 1 FROM game_publication)";
export const cashContext=(db,round,reason)=>sql(db,'INSERT OR REPLACE INTO game_cash_context VALUES(1,?,?)',round,reason);
export const clearCashContext=db=>sql(db,'DELETE FROM game_cash_context WHERE id=1');
export const dropUsed=(db,match)=>one(db,'SELECT 1 FROM game_drop_winner WHERE match_id=?',match);
export const operationsAllowed=(db,player,round)=>one(db,`
  SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM assignment a WHERE a.player=? AND a.round=?
    AND (a.skill IS NULL OR NOT EXISTS(SELECT 1 FROM score s WHERE s.code=a.code)
      OR EXISTS(SELECT 1 FROM score s WHERE s.code=a.code AND s.decision<>'qualified')))
  AND (NOT EXISTS(SELECT 1 FROM action_record a JOIN game_player p ON p.token=a.player
      WHERE a.round=? AND a.cell=? AND p.team_id<>?)
    OR EXISTS(SELECT 1 FROM game_combat WHERE round=? AND player=? AND eligible=1))
  `,player.token,round,round,player.cell,player.team_id,round,player.token);
export function pickDrop(db,round,match){
  return [
    cashContext(db,round,'丢包撤离'),
    sql(db,`INSERT OR IGNORE INTO game_drop_winner
      SELECT ?,?,p.token FROM (SELECT COUNT(*) AS count FROM game_player WHERE match_id=?) n, game_drop_request d JOIN game_player p ON p.token=d.player
      WHERE d.round=? AND p.match_id=? AND p.withdrawn_round IS NULL AND p.down_round IS NULL
        AND p.eliminated_round IS NULL AND ${guard}
      ORDER BY COALESCE((SELECT SUM(s.base) FROM assignment a JOIN score s ON s.code=a.code
        WHERE a.round=d.round AND a.player=p.token AND a.kind='normal'),0) DESC,
        (COALESCE(p.priority,p.rowid)-((?-1)%30)+n.count*30)%n.count
      LIMIT 1`,match,round,match,round,match,round,round),
    sql(db,`UPDATE game_player SET cash=ROUND(cash/2,2),carried=ROUND(cash/2,2),withdrawn_round=?
      WHERE token=(SELECT player FROM game_drop_winner WHERE match_id=? AND round=?)
      AND withdrawn_round IS NULL AND ${guard}`,round,match,round,round),
  ];
}
export async function playerRecords(db,player,phase,round){
  const visibility=phase==='settled'||phase==='finished'?round:round-1;
  return {
    searched: await rows(db,'SELECT cell,ROUND((round-1)%30+1) AS round FROM material_award WHERE match_id=? AND round<=? ORDER BY round,cell',player.match_id,visibility),
    scores: await rows(db,`SELECT a.round,a.cell,a.kind,j.name AS judge,s.base,s.spirit,s.decision,s.comment
      FROM assignment a JOIN score s ON s.code=a.code JOIN account j ON j.token=s.judge
      WHERE a.player=? AND a.round<=? ORDER BY a.round DESC,a.kind,j.name`,player.token,visibility),
    ledger: await rows(db,'SELECT round,delta,balance,reason FROM game_cash_log WHERE player=? ORDER BY id DESC',player.token),
    appeals: await rows(db,'SELECT id,round,kind,body,reply,accepted FROM game_appeal WHERE player=? ORDER BY id DESC',player.token),
    dropRequested:Boolean(await one(db,'SELECT 1 FROM game_drop_request WHERE round=? AND player=?',round,player.token)),
    carried:player.carried,
    published:Boolean(await one(db,"SELECT 1 FROM game_publication")),
  };
}
export async function rankings(db) {
  const published=Boolean(await one(db,'SELECT 1 FROM game_publication'));
  if(!published)return {published:false};
  const people=await rows(db,`SELECT p.match_id AS match,COALESCE(p.team_name,p.team_id) AS team,r.id,r.nickname,
    COALESCE(p.carried,0) AS carried,ROUND(COALESCE(p.carried,0)/100,2) AS prize
    FROM game_player p JOIN registration r ON r.token=p.token
    WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token) ORDER BY carried DESC,r.id`);
  const teams=await rows(db,`SELECT match_id AS match,COALESCE(MAX(team_name),team_id) AS team,ROUND(SUM(COALESCE(carried,0)),2) AS carried
    FROM game_player p WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token)
    GROUP BY match_id,team_id ORDER BY carried DESC,team`);
  return {published,people,teams};
}
export async function competitionApi(db,route,token,data={}){
  if(route==='gameAppeals')return {appeals:await rows(db,`SELECT a.id,a.match_id AS match,a.round,a.kind,a.body,a.reply,a.accepted,r.id AS playerId
    FROM game_appeal a LEFT JOIN registration r ON r.token=a.player ORDER BY a.id DESC`)};
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  const content=typeof data.body==='string'?data.body.trim():'';
  if(route==='gameAppeal'){
    if(!['评分','移动','结算'].includes(data.kind)||!content||content.length>2000||!Number.isSafeInteger(data.round))fail(400,'请选择复核类型和轮次，并填写 1–2000 字说明。');
    const result=await sql(db,`INSERT INTO game_appeal(player,match_id,round,kind,body)
      SELECT p.token,p.match_id,g.id,?,? FROM game_player p JOIN game_round g ON g.match_id=p.match_id
      WHERE p.token=? AND g.id=? AND g.phase<>'move' AND ${unpublished}`,data.kind,content,token,data.round).run();
    if(!result.meta.changes)fail(409,'该轮不可申请复核或赛事结果已公布。');
    return {};
  }
  if(route==='gameResolveAppeal'){
    if(!Number.isSafeInteger(data.id)||typeof data.accepted!=='boolean'||!content||content.length>2000)fail(400,'请选择处理结果并填写 1–2000 字说明。');
    const result=await sql(db,`UPDATE game_appeal SET reply=?,accepted=? WHERE id=? AND reply IS NULL AND ${unpublished}`,content,Number(data.accepted),data.id).run();
    if(!result.meta.changes)fail(409,'复核已处理或赛事结果已公布。');
    return {};
  }
  if(route==='gamePublish'){
    const result=await sql(db,`INSERT OR IGNORE INTO game_publication
      SELECT 1,? WHERE EXISTS(SELECT 1 FROM game_round)
      AND NOT EXISTS(SELECT 1 FROM game_round g WHERE g.id=(SELECT MAX(id) FROM game_round WHERE match_id=g.match_id) AND g.phase<>'finished')
      AND NOT EXISTS(SELECT 1 FROM game_appeal WHERE reply IS NULL)`,Date.now()).run();
    if(!result.meta.changes)fail(409,'请先结束所有场次并处理全部复核。');
    return {};
  }
  if(route==='gameHeartMark'){
    if(typeof data.code!=='string'||typeof data.eligible!=='boolean')fail(400,'请选择作品并检查四项条件。');
    const entry=await one(db,`SELECT a.code FROM assignment a JOIN game_round g ON g.id=a.round
      WHERE a.code=? AND a.kind='normal' AND a.skill IS NOT NULL AND g.phase='review'`,data.code);
    if(!entry)fail(409,'只能在阅卷阶段确认格位题。');
    if(data.eligible)await sql(db,`INSERT OR IGNORE INTO game_heart_entry SELECT a.code FROM assignment a JOIN game_round g ON g.id=a.round
      WHERE a.code=? AND g.phase='review'`,data.code).run();
    else await sql(db,`DELETE FROM game_heart_entry WHERE code=? AND EXISTS(SELECT 1 FROM assignment a
      JOIN game_round g ON g.id=a.round WHERE a.code=? AND g.phase='review')`,data.code,data.code).run();
    return {};
  }
}
export function collectHeart(db,round){
  return sql(db,`INSERT OR IGNORE INTO game_heart_candidate
    SELECT a.round,a.player,SUM(s.base),
      (COALESCE(p.priority,p.rowid)-((a.round-1)%30)+n.count*30)%n.count
    FROM assignment a JOIN game_heart_entry h ON h.code=a.code JOIN score s ON s.code=a.code
    JOIN game_player p ON p.token=a.player
    JOIN (SELECT match_id,COUNT(*) AS count FROM game_player GROUP BY match_id) n ON n.match_id=p.match_id
    WHERE a.round=? AND EXISTS(SELECT 1 FROM game_round WHERE id=? AND phase='review')
    GROUP BY a.code HAVING MIN(s.decision='qualified')=1`,round,round);
}
export function awardHeart(db,round){
  const logical=(round-1)%30+1;
  return [
    sql(db,`INSERT OR IGNORE INTO game_heart_winner
      SELECT 1,c.round,c.player FROM game_heart_candidate c
      WHERE (c.round-1)%30+1<=? AND ${guard}
      AND NOT EXISTS(SELECT 1 FROM game_round g WHERE g.id=(SELECT MAX(id) FROM game_round WHERE match_id=g.match_id)
        AND ((g.id-1)%30+1<(c.round-1)%30+1
          OR ((g.id-1)%30=(c.round-1)%30 AND g.phase NOT IN('settled','finished'))))
      ORDER BY (c.round-1)%30,c.base DESC,c.priority,c.round,c.player LIMIT 1`,logical,round),
    sql(db,`INSERT OR IGNORE INTO game_heart_paid SELECT 1 FROM game_heart_winner WHERE ${guard}`,round),
    sql(db,`INSERT OR REPLACE INTO game_cash_context
      SELECT 1,w.round,'非洲之心' FROM game_heart_winner w WHERE changes()=1`),
    sql(db,`UPDATE game_player SET cash=cash+1314,carried=CASE WHEN withdrawn_round IS NOT NULL THEN cash+1314 ELSE carried END
      WHERE token=(SELECT player FROM game_heart_winner) AND eliminated_round IS NULL AND changes()=1`),
    sql(db,`WITH attackers AS (
        SELECT k.attacker,ROW_NUMBER() OVER(ORDER BY k.rank) AS n,COUNT(*) OVER() AS total
        FROM game_heart_winner w JOIN game_player p ON p.token=w.player
        JOIN game_knockdown k ON k.player=p.token AND k.round=p.down_round
        WHERE p.eliminated_round IS NOT NULL
      )
      UPDATE game_player SET cash=cash+(SELECT (131400/total+(n<=131400%total))/100.0 FROM attackers WHERE attacker=game_player.token),
        carried=CASE WHEN withdrawn_round IS NOT NULL THEN cash+(SELECT (131400/total+(n<=131400%total))/100.0 FROM attackers WHERE attacker=game_player.token) ELSE carried END
      WHERE token IN(SELECT attacker FROM attackers) AND EXISTS(SELECT 1 FROM game_cash_context WHERE reason='非洲之心')`),
  ];
}
