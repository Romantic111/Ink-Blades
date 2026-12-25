import {isDeepStrictEqual} from 'node:util';
import {awardHeart,pickDrop,cashContext,clearCashContext} from './complete-rules.mjs';
import {captureRecon,expireDowned} from './field-actions.mjs';

const groups=[{name:'A',id:6,sources:[1,4]},{name:'B',id:7,sources:[2,3,5]}];
const sql=(db,q,...args)=>db.prepare(q).bind(...args);
const get=(...args)=>sql(...args).first();
const rows=(...args)=>sql(...args).all().results;
const run=(...args)=>sql(...args).run();
function requireState(ok,message){
  if(!ok)throw Object.assign(new Error(message),{status:409});
}
export const mergeState=db=>get(db,'SELECT state FROM match_merge WHERE id=1')?.state;
export const held=(db,match)=>match<=5&&mergeState(db)==='held';
const latest=(db,m)=>get(db,'SELECT * FROM game_round WHERE match_id=? ORDER BY id DESC LIMIT 1',m);
function untouched(db,g){
  return g.phase==='move'&& !['game_move','assignment','action_record','submission_deadline','game_round_automation']
    .some(t=>get(db,'SELECT 1 FROM '+t+' WHERE round=?',g.id))&&!get(db,'SELECT 1 FROM review_round WHERE id=?',g.id);
}
function preview(db,merged){
  return groups.map(({id,name,sources})=>{
    const players=rows(db,`SELECT cell,team_id,down_round FROM game_player
      WHERE match_id IN (SELECT value FROM json_each(?)) AND withdrawn_round IS NULL AND eliminated_round IS NULL`,
      JSON.stringify(merged?[id]:sources));
    const cells=new Map();
    for(const p of players){
      if(!cells.has(p.cell))cells.set(p.cell,new Set());
      cells.get(p.cell).add(p.team_id);
    }
    return {name,sources,players:players.length,teams:new Set(players.map(p=>p.team_id)).size,
      down:players.filter(p=>p.down_round!=null).length,
      collisions:[...cells].filter(([,teams])=>teams.size>1).map(([cell])=>cell).sort()};
  });
}
export function mergeInfo(db){
  const state=mergeState(db)??'idle';
  if(state==='merged'){
    const undo=groups.every(({id})=>{
      const g=latest(db,id);
      return g?.id===(id-1)*30+4&&untouched(db,g);
    });
    return {state,undo,groups:preview(db,true)};
  }
  const rounds=[1,2,3,4,5].map(m=>latest(db,m));
  if(state==='idle'&&(rounds.some(g=>!g)||get(db,'SELECT 1 FROM game_round WHERE match_id>5')))return;
  const blocked=[],waiting=[];
  for(const [i,g] of rounds.entries()){
    const stage=g?.id-i*30;
    if(!g||g.rules_version!==2||g.map_version!==2||
       !(stage===3&&['move','submission','review','settled'].includes(g.phase)||
         stage===4&&untouched(db,g)&&get(db,"SELECT 1 FROM game_round WHERE id=? AND phase='settled'",g.id-1))){
      blocked.push(i+1);
    }else if(stage===3&&g.phase!=='settled')waiting.push(i+1);
  }
  const teams=preview(db,false);
  const reason=blocked.length?'第 '+blocked.join('、')+' 局不在第三轮或第四轮已有操作':
    get(db,'SELECT 1 FROM game_round WHERE match_id>5 UNION ALL SELECT 1 FROM game_publication')?'场次已变化或赛事已结束':
    teams.some(t=>!t.players)?'合并后存在空局':'';
  return {state,reason,waiting,groups:teams};
}

// 结算后的收尾顺序与正常推进相同。已进入空白第四轮的场次不重复发奖。
function finishSource(db,m){
  const g=latest(db,m),id=(m-1)*30+3;
  if(g.id===id+1){
    run(db,'DELETE FROM game_round WHERE id=?',g.id);
  }else{
    for(const stmt of [...awardHeart(db,id),...pickDrop(db,id,m),cashContext(db,id,'濒死到期淘汰'),
      ...expireDowned(db,id,m),...captureRecon(db,id,m),clearCashContext(db)])stmt.run();
  }
  run(db,"UPDATE game_round SET phase='finished' WHERE id=?",id);
}
function openFourth(db,m,deadline){
  run(db,"INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version,extra_fields) VALUES(?,?,'move',2,?,2,1)",(m-1)*30+4,deadline,m);
}
function combine(db,{id,sources},deadline){
  const list=JSON.stringify(sources),base=(id-1)*30;
  // 物资取并集，重复格只标记一次，不触发任何再次发放。闸门按最早拉闸的逻辑轮次继承。
  run(db,`INSERT OR IGNORE INTO material_award(match_id,cell,round,player,cash)
    SELECT ?,cell,?+1+(round-1)%30,player,cash FROM material_award
    WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY (round-1)%30,round`,id,base,list);
  run(db,`INSERT OR IGNORE INTO switch_pull(match_id,cell,round,player)
    SELECT ?,cell,?+1+(round-1)%30,player FROM switch_pull
    WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY (round-1)%30,round`,id,base,list);
  run(db,'INSERT INTO game_bounty SELECT DISTINCT ?,team_id FROM game_bounty WHERE match_id IN (SELECT value FROM json_each(?))',id,list);
  run(db,`INSERT INTO match_origin SELECT token,match_id,?,priority,down_round FROM game_player
    WHERE match_id IN (SELECT value FROM json_each(?))`,id,list);
  // 倒地剩余救援轮次沿用，复制击倒归属以便到期分配物资。
  run(db,`INSERT INTO game_knockdown SELECT k.player,?+1+(k.round-1)%30,k.attacker,k.rank
    FROM game_knockdown k JOIN match_origin o ON o.token=k.player AND o.old_down=k.round
    JOIN game_player p ON p.token=o.token WHERE o.destination=? AND p.eliminated_round IS NULL`,base,id);
  run(db,`WITH ordered AS MATERIALIZED (
    SELECT token,ROW_NUMBER() OVER(ORDER BY old_priority,source,token) n FROM match_origin WHERE destination=?
  ) UPDATE game_player SET match_id=?,priority=ordered.n,
    down_round=CASE WHEN eliminated_round IS NULL THEN ?+1+(down_round-1)%30 ELSE down_round END
    FROM ordered WHERE game_player.token=ordered.token`,id,id,base);
  openFourth(db,id,deadline);
}
function undoMerge(db,deadline){
  for(const m of [6,7]){
    const base=(m-1)*30;
    for(const table of ['game_bounty','switch_pull','material_award','switch_question','match_question'])
      run(db,'DELETE FROM '+table+' WHERE match_id=?',m);
    run(db,'DELETE FROM game_knockdown WHERE round BETWEEN ? AND ?',base+1,base+3);
    run(db,'DELETE FROM game_round WHERE id=?',base+4);
  }
  run(db,`UPDATE game_player SET match_id=o.source,priority=o.old_priority,down_round=o.old_down
    FROM match_origin o WHERE game_player.token=o.token`);
  run(db,'DELETE FROM match_origin');
  run(db,'DELETE FROM match_merge');
  for(let m=1;m<=5;m++){
    run(db,"UPDATE game_round SET phase='settled' WHERE id=?",(m-1)*30+3);
    openFourth(db,m,deadline);
  }
}
export function changeMerge(db,op,expected){
  const info=mergeInfo(db);
  const deadline=Date.now()+86400000;
  requireState(info,'当前不是五局赛事');
  if(op==='unhold'){
    requireState(info.state==='held','未预约');
    run(db,'DELETE FROM match_merge');
    return '已取消预约';
  }
  if(op==='undoMerge'){
    requireState(info.undo,'第四轮已有操作，不能撤销');
    undoMerge(db,deadline);
    return '已恢复五局第四轮';
  }
  requireState(!info.reason&&info.state!=='merged',info.reason||'已合局');
  if(op==='hold'){
    requireState(info.state==='idle','已预约');
    run(db,"INSERT INTO match_merge VALUES(1,'held',?)",Date.now());
    return '已预约五合二';
  }
  requireState(op==='merge'&&info.state==='held'&&!info.waiting.length,'请先预约并等待第三轮全部结算');
  requireState(isDeepStrictEqual(info.groups,expected),'人数或同格情况变化，请刷新预览');
  requireState(!get(db,'SELECT 1 FROM game_player WHERE match_id>5 UNION ALL SELECT 1 FROM review_round WHERE id>150'),'目标局已有数据');
  for(const table of ['material_award','game_bounty','game_drop_winner','switch_pull','switch_question','match_question']){
    requireState(!get(db,'SELECT 1 FROM '+table+' WHERE match_id IN (6,7)'),'目标局已有地图数据');
  }
  requireState(!get(db,'SELECT 1 FROM game_drop_winner'),'已有特殊撤离记录，请核查赛程');
  for(let m=1;m<=5;m++)finishSource(db,m);
  for(const group of groups)combine(db,group,deadline);
  run(db,"UPDATE match_merge SET state='merged'");
  return '已合并为 A、B 两局并开启第四轮';
}
