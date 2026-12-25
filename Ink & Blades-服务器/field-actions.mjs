export const lookout = {
  F1:['E1','F1','G1','E2','F2','G2'],
  E6:['D5','E5','F5','D6','E6','F6','E7','F7'],
  G7:['D8','E8','F8','E7','F7','G7','H7','F6','G6','H6','I6','I5','J5','E6'],
};
export const active = player => player && !player.withdrawn_round && !player.down_round && !player.eliminated_round;
export function operatorMoves(cell,board,near,operator,dropUsed) {
  const local=near(cell);
  if(operator!=='蜂医'||dropUsed||!board.includes('I7'))return local;
  const distance=new Map([['I7',0]]), queue=['I7'];
  for(const start of queue){
    for(const next of near(start))if(!distance.has(next)){
      distance.set(next,distance.get(start)+1);
      queue.push(next);
    }
  }
  const moves=new Set(local);
  for(const first of local){
    if(distance.get(first)!==distance.get(cell)-1)continue;
    for(const end of near(first))if(distance.get(end)===distance.get(first)-1)moves.add(end);
  }
  return [...moves];
}
// 消除评委小数分累加的浮点误差，保留威龙的豪意值。
export const combatPoints = p => Number((p.base+(p.operator==='威龙'?p.spirit:0)).toFixed(9));
export function rankCombat(group,priority) {
  const position=new Map(priority.map((player,index)=>[player,index]));
  const scored=group.filter(p=>p.qualified).sort((a,b)=>
    combatPoints(b)-combatPoints(a)
    ||b.base-a.base||position.get(a.token)-position.get(b.token));
  if(!scored.length)return {losers:[],order:[],eligible:[]};
  const forfeits=group.filter(p=>!p.qualified);
  const lost=Math.max(0,Math.floor(group.length/2)-forfeits.length);
  // 只扩展分界线上的同分组，不向上补淘汰名额。
  let cut=scored.length-lost;
  while(cut>0 && cut<scored.length && combatPoints(scored[cut])===combatPoints(scored[cut-1]))cut++;
  const survivors=scored.slice(0,cut);
  return {
    losers:[...forfeits,...scored.slice(cut)],order:scored,
    eligible:new Set(survivors.map(p=>p.team_id)).size===1?survivors:[],
  };
}
const read=(db,query,...args)=>db.prepare(query).bind(...args).all().results;
export async function settleField(db,round,match) {
  const players=read(db,`SELECT p.*,r.id AS registration_id,r.operator,
    COALESCE(g.qualified,0) AS qualified,COALESCE(g.base,0) AS base,COALESCE(g.spirit,0) AS spirit
    FROM game_player p LEFT JOIN registration r ON r.token=p.token
    LEFT JOIN (SELECT a.player,MIN(s.decision='qualified') AND COUNT(s.judge)>0 AS qualified,SUM(s.base) AS base,SUM(s.spirit) AS spirit
      FROM assignment a LEFT JOIN score s ON s.code=a.code
      WHERE a.round=? AND a.kind='normal' AND a.skill IS NOT NULL GROUP BY a.player) g ON g.player=p.token
    WHERE p.match_id=? AND p.withdrawn_round IS NULL AND p.eliminated_round IS NULL ORDER BY COALESCE(p.priority,p.rowid)`,round,match);
  const order=read(db,'SELECT token FROM game_player WHERE match_id=? ORDER BY COALESCE(priority,rowid)',match);
  const offset=((round-1)%30)%Math.max(order.length,1);
  const priority=[...order.slice(offset),...order.slice(0,offset)].map(p=>p.token);
  const open="EXISTS (SELECT 1 FROM game_round WHERE id=? AND phase='review')";
  const statements=[], groups=new Map(), eligible=new Set();
  for(const p of players.filter(active)){
    if(!groups.has(p.cell))groups.set(p.cell,[]);
    groups.get(p.cell).push(p);
  }
  for(const group of groups.values()){
    if(new Set(group.map(p=>p.team_id)).size===1){
      for(const p of group)if(p.qualified)eligible.add(p.token);
      continue;
    }
    const {losers,order,eligible:winners}=rankCombat(group,priority);
    for(const winner of winners)eligible.add(winner.token);
    const representative=winners[0];
    statements.push(db.prepare(`INSERT OR IGNORE INTO game_cell_result SELECT ?,?,?,? WHERE ${open}`)
      .bind(round,group[0].cell,representative?.team_id??null,representative?.registration_id??null,round));
    const losing=new Set(losers.map(p=>p.token));
    for(const p of losers){
      p.down_round=round;
      statements.push(db.prepare(`UPDATE game_player SET down_round=? WHERE token=? AND ${open}`).bind(round,p.token,round));
      for(const [index,attacker] of order.entries()){
        if(attacker.token===p.token)break;
        if(attacker.team_id!==p.team_id&&!losing.has(attacker.token)){
          statements.push(db.prepare(`INSERT OR IGNORE INTO game_knockdown SELECT ?,?,?,? WHERE ${open}`)
            .bind(p.token,round,attacker.token,index,round));
        }
      }
    }
  }
  for(const p of players){
    if(p.down_round&&!players.some(teammate=>active(teammate)&&teammate.team_id===p.team_id)){
      p.eliminated_round=round;
      statements.push(...eliminate(db,p,round,match,'review'));
    }
  }
  for(const p of players){
    if(!eligible.has(p.token)||!active(p))continue;
    statements.push(db.prepare(`INSERT OR IGNORE INTO game_combat SELECT ?,?,1 WHERE ${open}`).bind(round,p.token,round));
  }
  return statements;
}
function eliminate(db,player,round,match,phase){
  const guard="EXISTS(SELECT 1 FROM game_round WHERE id=? AND phase=?)";
  const adjacent=['F6','I7'].some(c=>c!==player.cell&&Math.abs(c.charCodeAt(0)-player.cell.charCodeAt(0))<=1&&Math.abs(Number(c[1])-Number(player.cell[1]))<=1);
  return [
    db.prepare(`WITH attackers AS (SELECT attacker,ROW_NUMBER() OVER(ORDER BY rank) AS n,COUNT(*) OVER() AS total
      FROM game_knockdown WHERE player=? AND round=?), balance AS (SELECT CAST(ROUND(cash*100) AS INTEGER) AS cents FROM game_player WHERE token=?)
      UPDATE game_player SET cash=cash+COALESCE((SELECT (cents/total+(n<=cents%total))/100.0 FROM attackers,balance WHERE attacker=game_player.token),0)
      WHERE match_id=? AND token IN(SELECT attacker FROM attackers) AND ${guard}`).bind(player.token,player.down_round,player.token,match,round,phase),
    db.prepare(`UPDATE game_player SET eliminated_round=?,cash=0 WHERE token=? AND eliminated_round IS NULL AND down_round=? AND ${guard}`).bind(round,player.token,player.down_round,round,phase),
    ...(adjacent?[
      db.prepare(`INSERT INTO game_bounty(match_id,team_id)
        SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM game_player WHERE team_id=? AND eliminated_round IS NULL)
        AND EXISTS(SELECT 1 FROM game_knockdown k JOIN registration r ON r.token=k.attacker WHERE k.player=? AND k.round=? AND r.operator='乌鲁鲁')
        AND ${guard} ON CONFLICT DO NOTHING`).bind(match,player.team_id,player.team_id,player.token,player.down_round,round,phase),
      db.prepare(`UPDATE game_player SET cash=cash+88 WHERE changes()=1
        AND token=(SELECT k.attacker FROM game_knockdown k JOIN registration r ON r.token=k.attacker
        WHERE k.player=? AND k.round=? AND r.operator='乌鲁鲁' ORDER BY k.rank LIMIT 1)`).bind(player.token,player.down_round),
    ]:[]),
  ];
}
export function expireDowned(db,round,match) {
  return read(db,`SELECT * FROM game_player WHERE match_id=? AND down_round IS NOT NULL AND eliminated_round IS NULL
    AND (down_round<=? OR NOT EXISTS (SELECT 1 FROM game_player t WHERE t.team_id=game_player.team_id
    AND t.down_round IS NULL AND t.eliminated_round IS NULL AND t.withdrawn_round IS NULL))`,match,round-2)
    .flatMap(p=>eliminate(db,p,round,match,'settled'));
}
export function rescueTargets(db,player,round){
  if(!active(player))return [];
  return read(db,`SELECT r.id FROM game_player p JOIN registration r ON r.token=p.token
    WHERE p.team_id=? AND p.cell=? AND p.down_round BETWEEN ? AND ? AND p.eliminated_round IS NULL
    AND EXISTS(SELECT 1 FROM game_combat WHERE round=? AND player=? AND eligible=1)
    AND NOT EXISTS(SELECT 1 FROM game_rescue WHERE round=? AND rescuer=?)
    AND NOT EXISTS(SELECT 1 FROM action_record a JOIN game_player e ON e.token=a.player
      WHERE a.round=? AND a.cell=? AND e.team_id<>?)`,player.team_id,player.cell,round-2,round-1,round,player.token,round,player.token,round,player.cell,player.team_id);
}
export async function rescue(db,player,round,targetId){
  if(!rescueTargets(db,player,round).some(target=>target.id===targetId))return false;
  const target=db.prepare('SELECT token FROM registration WHERE id=?').bind(targetId).first();
  const [result]=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO game_rescue SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM game_player WHERE token=? AND down_round IS NOT NULL AND eliminated_round IS NULL)
      AND NOT EXISTS(SELECT 1 FROM game_round WHERE id=? AND match_id=?)`).bind(round,player.token,target.token,target.token,round+1,player.match_id),
    db.prepare('UPDATE game_player SET down_round=NULL WHERE token=? AND changes()=1').bind(target.token),
  ]);
  return Boolean(result.meta.changes);
}

export function captureRecon(db,round,match){
  const coverage=JSON.stringify(lookout);
  return [db.prepare(`INSERT OR IGNORE INTO game_recon
    SELECT ?,p.token,COALESCE((
      SELECT json_group_array(json_object('cell',t.cell,'id',r.id,'name',r.nickname))
      FROM game_player t JOIN registration r ON r.token=t.token
      WHERE t.match_id=p.match_id AND t.withdrawn_round IS NULL AND t.eliminated_round IS NULL
        AND t.cell IN(SELECT value FROM json_each(?, '$.'||p.cell))
    ),'[]')
    FROM game_combat c JOIN game_player p ON p.token=c.player
    WHERE c.round=? AND c.eligible=1 AND p.match_id=? AND p.withdrawn_round IS NULL
      AND NOT EXISTS(SELECT 1 FROM assignment a WHERE a.player=p.token AND a.round=c.round
        AND (a.skill IS NULL OR EXISTS(SELECT 1 FROM score s WHERE s.code=a.code AND s.decision<>'qualified')))
      AND p.down_round IS NULL AND p.eliminated_round IS NULL AND json_type(?, '$.'||p.cell)='array'
      AND EXISTS(SELECT 1 FROM game_round WHERE id=? AND phase='settled')`).bind(round,coverage,round,match,coverage,round)];
}
