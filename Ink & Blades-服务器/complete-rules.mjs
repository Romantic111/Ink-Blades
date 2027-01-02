import { parseOpenDesignHeading } from './open-design.mjs';

const sql = (db,query,...args)=>db.prepare(query).bind(...args);
const rows = async (db,query,...args)=>(await sql(db,query,...args).all()).results;
const one = (db,query,...args)=>sql(db,query,...args).first();
const guard="EXISTS(SELECT 1 FROM game_round WHERE id=? AND phase='settled')";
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
async function playerClues(db,player,visibility){
  if(visibility<1)return [];
  const raw=await rows(db,`SELECT a.round,
      ((a.round-1)%30)+1 AS roundIndex,
      a.clue,
      EXISTS(SELECT 1 FROM game_knockdown k WHERE k.player=a.player AND k.round=a.round) AS knockedDown,
      EXISTS(SELECT 1 FROM game_rescue rs WHERE rs.player=a.player AND rs.round=a.round) AS rescued,
      sh.after_state AS afterState
    FROM action_record a
    JOIN game_round g ON g.id=a.round
    LEFT JOIN settlement_history sh ON sh.round=a.round
    WHERE a.player=?
      AND (g.match_id=? OR EXISTS(SELECT 1 FROM match_origin o WHERE o.token=a.player AND o.source=g.match_id))
      AND a.round<=?
      AND g.phase IN ('settled','finished')
      AND a.clue IS NOT NULL
      AND a.clue<>''
      AND (? IS NULL OR a.round<?)
      AND (? IS NULL OR a.round<?)
      AND (? IS NULL OR a.round<?)
      AND NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=a.player AND a.round>=f.round)
    ORDER BY a.round ASC`,
    player.token,player.match_id,visibility,
    player.eliminated_round,player.eliminated_round,
    player.down_round,player.down_round,
    player.withdrawn_round,player.withdrawn_round);
  const result=[];
  for(const row of raw){
    let activeAtEnd=!row.knockedDown;
    if(!row.rescued&&row.afterState){
      try{
        const snap=JSON.parse(row.afterState);
        const me=Array.isArray(snap?.players)?snap.players.find(p=>p.token===player.token):null;
        if(me&&(me.down_round!=null||me.eliminated_round!=null||me.withdrawn_round!=null)){
          activeAtEnd=false;
        }
      }catch{
        // 快照解析失败时退回基于 game_knockdown 与当前状态的判断
      }
    }
    if(row.rescued||activeAtEnd){
      result.push({round:Number(row.round),roundIndex:Number(row.roundIndex),clue:String(row.clue)});
    }
  }
  return result;
}
export async function playerRecords(db,player,phase,round){
  const visibility=phase==='settled'||phase==='finished'?round:round-1;
  const [normalScores, openScores] = await Promise.all([
    rows(db,`SELECT a.round,a.cell,a.kind,j.name AS judge,s.base,s.spirit,s.decision,s.comment
      FROM assignment a JOIN score s ON s.code=a.code JOIN account j ON j.token=s.judge
      WHERE a.player=? AND a.round<=? ORDER BY a.round DESC,a.kind,j.name`,player.token,visibility),
    rows(db,`SELECT p.round,'跨局大比' AS cell,'open_design' AS kind,COALESCE(j.name,'评委') AS judge,
      ROUND(s.points/100.0,2) AS base,0 AS spirit,'qualified' AS decision,COALESCE(s.comment,'') AS comment
      FROM open_design_paper p
      JOIN open_design_result res ON res.round=p.round
      JOIN open_design_score s ON s.code=p.code
      JOIN platform_user u ON u.id=p.author
      LEFT JOIN account j ON j.token=s.judge
      WHERE COALESCE(u.legacy_token,u.id)=?
      ORDER BY p.round DESC,j.name`,player.token),
  ]);
  return {
    searched: await rows(db,'SELECT cell,ROUND((round-1)%30+1) AS round FROM material_award WHERE match_id=? AND round<=? ORDER BY round,cell',player.match_id,visibility),
    scores: [...normalScores, ...openScores],
    clues: await playerClues(db,player,visibility),
    ledger: await rows(db,'SELECT round,delta,balance,reason FROM game_cash_log WHERE player=? ORDER BY id DESC',player.token),
    dropRequested:Boolean(await one(db,'SELECT 1 FROM game_drop_request WHERE round=? AND player=?',round,player.token)),
    carried:player.carried,
    published:Boolean(await one(db,"SELECT 1 FROM game_publication")),
  };
}
// 按分值降序列表分配标准并列排名（同分同排名，下一名顺延）
function assignCompetitionRanks(list, scoreField) {
  let lastScore = null;
  let lastRank = 0;
  return list.map((item, idx) => {
    const score = Number(item[scoreField] ?? 0);
    const rank = idx === 0 ? 1 : (score === lastScore ? lastRank : idx + 1);
    lastScore = score;
    lastRank = rank;
    return { ...item, rank };
  });
}

export async function rankings(db) {
  const published=Boolean(await one(db,'SELECT 1 FROM game_publication'));

  // 实时三榜（天骄榜 / 小队物资榜 / 富豪榜），每榜仅取前 20 名
  const [normalProdigyRows, openDesignProdigyRaw, teamSupplyRows, wealthRows, eliminationRows] = await Promise.all([
    // 天骄榜（正赛）：所有已结算轮次中单个合格设计的综合总分（基础评审总分 + 威龙豪意值）最高前 20（严禁包含 review 盲审中轮次）
    rows(db,`SELECT a.code,
      ((a.round-1)/30)+1 AS match,
      ((a.round-1)%30)+1 AS round,
      CASE WHEN EXISTS(SELECT 1 FROM game_publication) THEN a.cell ELSE '' END AS cell,
      CASE a.kind WHEN 'switch' THEN '拉闸题' ELSE '格位题' END AS topicType,
      a.prompt,
      COALESCE(a.general_name,'') AS generalName,
      COALESCE(a.title,'') AS title,
      r.id AS playerId,
      MAX(u.uid) AS uid,
      COALESCE(r.nickname,p.name) AS nickname,
      COALESCE(gp.team_name,gp.team_id,r.team,'') AS team,
      ROUND(SUM(COALESCE(s.base,0)),2) AS baseScore,
      ROUND(SUM(CASE WHEN r.operator='威龙' THEN COALESCE(s.spirit,0) ELSE 0 END),2) AS spiritScore,
      ROUND(SUM(COALESCE(s.base,0) + CASE WHEN r.operator='威龙' THEN COALESCE(s.spirit,0) ELSE 0 END),2) AS totalScore,
      COUNT(s.judge) AS judgeCount
      FROM assignment a
      JOIN game_round g ON g.id=a.round
      JOIN score s ON s.code=a.code
      JOIN account p ON p.token=a.player
      LEFT JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=a.player
      LEFT JOIN registration r ON r.token=a.player
      LEFT JOIN game_player gp ON gp.token=a.player
      WHERE a.skill IS NOT NULL
        AND g.phase IN ('settled','finished')
        AND NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=a.player)
      GROUP BY a.code
      HAVING COUNT(s.judge)>0 AND SUM(CASE WHEN s.decision='qualified' THEN 0 ELSE 1 END)=0
      ORDER BY totalScore DESC, baseScore DESC, a.round ASC, a.code ASC
      LIMIT 20`),
    // 天骄榜（跨局大比）：仅取已结算轮次的评分作品，按三位评委总分（0–30 分制，与正赛基础分同尺度）并入排名
    rows(db,`SELECT 'OD-' || p.code AS code,
      p.code AS rawCode,
      0 AS match,
      e.round AS round,
      '' AS cell,
      '跨局大比' AS topicType,
      e.prompt,
      e.body AS rawBody,
      (SELECT r.id FROM registration r WHERE r.token=COALESCE(u.legacy_token,u.id) ORDER BY r.id DESC LIMIT 1) AS playerId,
      u.uid AS uid,
      COALESCE((SELECT r.nickname FROM registration r WHERE r.token=COALESCE(u.legacy_token,u.id) ORDER BY r.id DESC LIMIT 1),u.nickname) AS nickname,
      COALESCE((SELECT gp.team_name FROM game_player gp WHERE gp.token=COALESCE(u.legacy_token,u.id) ORDER BY gp.rowid DESC LIMIT 1),'') AS team,
      ROUND(SUM(s.points)/100.0,2) AS baseScore,
      0 AS spiritScore,
      ROUND(SUM(s.points)/100.0,2) AS totalScore,
      COUNT(s.judge) AS judgeCount
      FROM open_design_paper p
      JOIN open_design_entry e ON e.round=p.round AND e.author=p.author
      JOIN open_design_result res ON res.round=p.round
      JOIN open_design_score s ON s.code=p.code
      JOIN platform_user u ON u.id=p.author
      WHERE TRIM(e.body)<>''
        AND NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=COALESCE(u.legacy_token,u.id))
      GROUP BY p.code
      HAVING COUNT(s.judge)>0
      ORDER BY totalScore DESC, e.round ASC, p.code ASC
      LIMIT 20`),
    // 小队物资榜：小队局内实时收获前 20（已撤离/终局取 carried，其余取当前 cash）
    rows(db,`SELECT p.match_id AS match,
      p.team_id AS teamId,
      COALESCE(MAX(p.team_name),p.team_id) AS team,
      ROUND(SUM(COALESCE(p.carried,p.cash,0)),2) AS harvest,
      COUNT(*) AS memberCount,
      SUM(CASE WHEN p.withdrawn_round IS NULL AND p.eliminated_round IS NULL THEN 1 ELSE 0 END) AS activeCount,
      SUM(CASE WHEN p.withdrawn_round IS NOT NULL THEN 1 ELSE 0 END) AS withdrawnCount,
      SUM(CASE WHEN p.eliminated_round IS NOT NULL THEN 1 ELSE 0 END) AS eliminatedCount,
      GROUP_CONCAT(COALESCE(r.nickname,a.name),'、') AS members
      FROM game_player p
      JOIN account a ON a.token=p.token
      LEFT JOIN registration r ON r.token=p.token
      WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token)
      GROUP BY p.match_id, p.team_id
      ORDER BY harvest DESC, p.match_id ASC, p.team_id ASC
      LIMIT 20`),
    // 富豪榜：个人局内实时收获前 20
    rows(db,`SELECT p.match_id AS match,
      r.id AS playerId,
      u.uid AS uid,
      COALESCE(r.nickname,a.name) AS nickname,
      COALESCE(p.team_name,p.team_id,r.team,'') AS team,
      COALESCE(r.operator,'') AS operator,
      ROUND(COALESCE(p.carried,p.cash,0),2) AS harvest,
      CASE
        WHEN p.withdrawn_round IS NOT NULL THEN 'withdrawn'
        WHEN p.eliminated_round IS NOT NULL THEN 'eliminated'
        WHEN p.down_round IS NOT NULL THEN 'downed'
        ELSE 'active'
      END AS status
      FROM game_player p
      JOIN account a ON a.token=p.token
      LEFT JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=p.token
      LEFT JOIN registration r ON r.token=p.token
      WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token)
      ORDER BY harvest DESC, COALESCE(r.id,999999999) ASC, a.name ASC
      LIMIT 20`),
    // 只归属最终导致淘汰的那次击倒，参与者各计一次。
    rows(db,`SELECT r.id AS playerId, r.nickname, u.uid, COALESCE(p.team_name,p.team_id,'') AS team,
      COALESCE(r.operator,'') AS operator, COUNT(DISTINCT k.player) AS eliminations
      FROM game_knockdown k
      JOIN game_player v ON v.token=k.player AND v.down_round=k.round AND v.eliminated_round IS NOT NULL
      JOIN game_player p ON p.token=k.attacker
      JOIN registration r ON r.token=p.token
      LEFT JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=p.token
      WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player IN (k.player,k.attacker))
      GROUP BY k.attacker ORDER BY eliminations DESC,r.id LIMIT 20`),
  ]);

  const openDesignProdigyRows = openDesignProdigyRaw.map(({ rawCode, rawBody, ...item }) => ({
    ...item,
    generalName: parseOpenDesignHeading(rawBody),
    title: '',
    _openCode: rawCode,
  }));

  const prodigyRows = [...normalProdigyRows, ...openDesignProdigyRows]
    .sort((a, b) =>
      (Number(b.totalScore) - Number(a.totalScore)) ||
      (Number(b.baseScore) - Number(a.baseScore)) ||
      (Number(a.round) - Number(b.round)) ||
      String(a.code).localeCompare(String(b.code)),
    )
    .slice(0, 20);

  // 仅返回已结算上榜作品的公开字段，评委按序号展示。
  const normalCodes = prodigyRows.filter(item => !item._openCode).map(item => item.code);
  const openCodes = prodigyRows.filter(item => item._openCode).map(item => item._openCode);
  const byCode = new Map(prodigyRows.map(item => [item.code, item]));

  if (normalCodes.length) {
    const details = await rows(db, `SELECT a.code,a.skill,a.hp,a.faq,a.design_idea AS designIdea,
      a.explanation,a.example,s.base,s.comment,
      CASE WHEN r.operator='威龙' THEN s.spirit END AS spirit
      FROM assignment a JOIN score s ON s.code=a.code
      JOIN game_round g ON g.id=a.round LEFT JOIN registration r ON r.token=a.player
      WHERE a.code IN (SELECT value FROM json_each(?)) AND g.phase IN ('settled','finished')
      ORDER BY a.code,s.judge`, JSON.stringify(normalCodes));
    for (const {code,base,comment,spirit,...design} of details) {
      const item = byCode.get(code);
      if (!item) continue;
      item.design ??= {...design, reviews: []};
      item.design.reviews.push({base,comment,spirit});
    }
  }

  if (openCodes.length) {
    const openDetails = await rows(db, `SELECT 'OD-' || p.code AS code, e.body AS skill,
      ROUND(s.points / 100.0, 2) AS base, COALESCE(s.comment, '') AS comment
      FROM open_design_paper p
      JOIN open_design_entry e ON e.round=p.round AND e.author=p.author
      JOIN open_design_result res ON res.round=p.round
      JOIN open_design_score s ON s.code=p.code
      WHERE p.code IN (SELECT value FROM json_each(?))
      ORDER BY p.code, s.judge`, JSON.stringify(openCodes));
    for (const { code, skill, base, comment } of openDetails) {
      const item = byCode.get(code);
      if (!item) continue;
      item.design ??= { skill, hp: '', faq: '', designIdea: '', explanation: '', example: '', reviews: [] };
      item.design.reviews.push({ base, comment, spirit: null });
    }
  }

  for (const item of prodigyRows) delete item._openCode;

  const live = {
    updatedAt: Date.now(),
    limit: 20,
    prodigy: assignCompetitionRanks(prodigyRows, 'totalScore'),
    teamSupplies: assignCompetitionRanks(teamSupplyRows, 'harvest'),
    eliminations: assignCompetitionRanks(eliminationRows, 'eliminations'),
    wealth: assignCompetitionRanks(wealthRows, 'harvest'),
  };

  if(!published)return {published:false,live};
  const people=await rows(db,`SELECT p.match_id AS match,COALESCE(p.team_name,p.team_id) AS team,r.id,r.nickname,
    COALESCE(p.carried,0) AS carried,ROUND(COALESCE(p.carried,0)/100,2) AS prize
    FROM game_player p JOIN registration r ON r.token=p.token
    WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token) ORDER BY carried DESC,r.id`);
  const teams=await rows(db,`SELECT match_id AS match,COALESCE(MAX(team_name),team_id) AS team,ROUND(SUM(COALESCE(carried,0)),2) AS carried
    FROM game_player p WHERE NOT EXISTS(SELECT 1 FROM submission_forfeit f WHERE f.player=p.token)
    GROUP BY match_id,team_id ORDER BY carried DESC,team`);
  return {published,people,teams,live};
}
export async function competitionApi(db,route,token,data={}){
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
  if(route==='gamePublish'){
    const result=await sql(db,`INSERT OR IGNORE INTO game_publication
      SELECT 1,? WHERE EXISTS(SELECT 1 FROM game_round)
      AND NOT EXISTS(SELECT 1 FROM game_round g WHERE g.id=(SELECT MAX(id) FROM game_round WHERE match_id=g.match_id) AND g.phase<>'finished')`,Date.now()).run();
    if(!result.meta.changes)fail(409,'请先结束所有场次。');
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
        AND NOT EXISTS(SELECT 1 FROM match_origin WHERE source=g.match_id)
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
