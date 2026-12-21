import {hub} from './hub.mjs';
import { callDeepSeek } from './ai-bot.mjs';

const query=(db,q,...args)=>db.prepare(q).bind(...args);
const all=(...args)=>query(...args).all().results;
const one=(...args)=>query(...args).first();
const run=(...args)=>query(...args).run().meta;
function check(ok,message,status=400){if(!ok)throw Object.assign(new Error(message),{status});}
function clean(x,max,required=false){
  check(typeof x==='string'&&x.length<=max&&(!required||x.trim()),'请检查内容和长度');
  return x.trim();
}
export function audit(db,actor,event,round,detail){
  run(db,'INSERT INTO contest_audit(actor,event,round,detail,created) VALUES(?,?,?,?,?)',actor,event,round??null,JSON.stringify(detail),Date.now());
}
export function controls(db,code){
  return {
    ...(typeof code==='string'?{
      稿件:one(db,'SELECT extra_edits,confirmed,EXISTS(SELECT 1 FROM game_heart_entry h WHERE h.code=a.code) heart FROM assignment a WHERE a.code=?',code),
      评分:all(db,'SELECT j.name,s.base,s.spirit,s.decision FROM score s JOIN account j ON j.token=s.judge WHERE s.code=? ORDER BY j.name',code)
    }:{}),
    比赛:all(db,'SELECT id,phase,deadline FROM game_round ORDER BY id'),
    投稿:all(db,'SELECT round,deadline,forfeit_incomplete FROM submission_deadline ORDER BY round'),
    报酬:one(db,'SELECT minimum,maximum FROM action_reward_setting')??null,
    题数:one(db,'SELECT count(*) n FROM question_bank').n,
    已公布:!!one(db,'SELECT 1 FROM game_publication')
  };
}
export function changes(before,after){
  const diff={};
  for(const [key,v] of Object.entries(after)){
    const old=before[key];
    if(JSON.stringify(v)===JSON.stringify(old))continue;
    if(Array.isArray(v)&&Array.isArray(old)){
      const prior=new Set(old.map(x=>JSON.stringify(x))),next=new Set(v.map(x=>JSON.stringify(x)));
      diff[key]=[old.filter(x=>!next.has(JSON.stringify(x))),v.filter(x=>!prior.has(JSON.stringify(x)))];
    }else diff[key]=[old,v];
  }
  return diff;
}
// 只快照本场受结算影响的数据。跨场奖励、后续行动、余额变更都会阻止回滚。
const localTables=['material_award','game_heart_candidate','game_combat','game_cell_result','game_knockdown','game_cash_log','game_rescue','game_drop_request'];
export function snapshot(db,id,match){
  const state={
    players:all(db,'SELECT token,cell,cash,carried,down_round,eliminated_round,withdrawn_round FROM game_player WHERE match_id=? ORDER BY token',match),
    switches:all(db,'SELECT * FROM switch_pull WHERE match_id=? ORDER BY cell',match),
    heart:all(db,'SELECT * FROM game_heart_winner'),
    paid:all(db,'SELECT * FROM game_heart_paid'),
    bounty:all(db,'SELECT * FROM game_bounty WHERE match_id=? ORDER BY team_id',match),
    drop:all(db,'SELECT * FROM game_drop_winner WHERE match_id=?',match),
    scores:all(db,'SELECT s.code,s.judge,s.base,s.spirit,s.decision FROM score s JOIN assignment a ON a.code=s.code WHERE a.round=? ORDER BY s.code,s.judge',id)
  };
  for(const table of localTables)state[table]=all(db,'SELECT * FROM '+table+' WHERE round=? ORDER BY rowid',id);
  return JSON.stringify(state);
}
export function recordSettlement(db,id,match,before){
  run(db,'INSERT INTO settlement_history(round,before_state,after_state,created) VALUES(?,?,?,?)',id,before,snapshot(db,id,match),Date.now());
  audit(db,'系统','结算',id,{阶段:['阅卷','已结算']});
}
function rollback(db,id,match){
  const h=one(db,'SELECT * FROM settlement_history WHERE round=?',id);
  check(h&&one(db,"SELECT 1 FROM game_round WHERE id=? AND phase='settled'",id),'仅可回滚更新后已有快照的已结算轮次',409);
  check(h.after_state===snapshot(db,id,match),'发生了后续操作或跨场奖励，已阻止覆盖',409);
  const next=one(db,'SELECT * FROM game_round WHERE match_id=? AND id>? ORDER BY id DESC LIMIT 1',match,id);
  if(next){
    check(next.id===id+1&&next.phase==='move'&&!['game_move','assignment','action_record','submission_deadline','game_round_automation'].some(t=>one(db,'SELECT 1 FROM '+t+' WHERE round=?',next.id))&&!one(db,'SELECT 1 FROM review_round WHERE id=?',next.id),'下一轮已有操作，无法回滚',409);
    run(db,'DELETE FROM game_round WHERE id=?',next.id);
  }
  const state=JSON.parse(h.before_state);
  for(const p of state.players)run(db,'UPDATE game_player SET cash=?,carried=?,down_round=?,eliminated_round=?,withdrawn_round=? WHERE token=?',p.cash,p.carried,p.down_round,p.eliminated_round,p.withdrawn_round,p.token);
  run(db,'DELETE FROM game_bounty WHERE match_id=?',match);
  for(const row of state.bounty)run(db,'INSERT INTO game_bounty(match_id,team_id) VALUES(?,?)',match,row.team_id);
  for(const t of [...localTables,'switch_pull']){
    const pulls=t==='switch_pull';
    run(db,'DELETE FROM '+t+' WHERE '+(pulls?'match_id':'round')+'=?',pulls?match:id);
    for(const row of pulls?state.switches:state[t]){
      const cols=Object.keys(row);
      run(db,'INSERT INTO '+t+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')',...Object.values(row));
    }
  }
  run(db,'DELETE FROM game_recon WHERE round=?',id);
  run(db,'UPDATE platform_user SET xp=xp-50 WHERE COALESCE(legacy_token,id) IN(SELECT player FROM action_record WHERE round=? AND acted=1)',id);
  run(db,"UPDATE game_round SET phase='review' WHERE id=?",id);
  run(db,'DELETE FROM game_round_automation WHERE round=?',id);
  run(db,'DELETE FROM settlement_history WHERE round=?',id);
}
function replay(db,id){
  return all(db,`SELECT COALESCE(r.nickname,u.name) name,COALESCE(p.team_name,p.team_id) team,a.cell,
    COALESCE((SELECT cell FROM action_record b WHERE b.player=a.player AND b.round=a.round-1),'') previous,
    COALESCE((SELECT ROUND(SUM(delta),2) FROM game_cash_log l WHERE l.player=a.player AND l.round=a.round),0) income,
    EXISTS(SELECT 1 FROM game_cell_result c WHERE c.round=a.round AND c.cell=a.cell) combat,
    (SELECT COUNT(*) FROM game_knockdown k WHERE k.attacker=a.player AND k.round=a.round) hits,
    p.eliminated_round=a.round eliminated,p.withdrawn_round=a.round withdrawn
    FROM action_record a JOIN game_player p ON p.token=a.player JOIN account u ON u.token=p.token
    LEFT JOIN registration r ON r.token=p.token WHERE a.round=? ORDER BY team,name`,id);
}
function profile(db,user,b){
  const target=one(db,'SELECT id,COALESCE(legacy_token,id) token FROM platform_user WHERE uid=?',b.uid);
  check(target,'用户不存在',404);
  const own=user.id===target.id;
  const posts=own?all(db,"SELECT id,substr(body,1,36) body FROM feed_post WHERE author=? AND scope='blog' ORDER BY id DESC",target.id):[];
  const medals=all(db,'SELECT id,label FROM user_medal WHERE user_id=? ORDER BY id DESC',target.id);
  if(b.op==='decorate'){
    check(own,'只能编辑自己',403);
    check(['朱砂','青竹','玄墨','琥珀'].includes(b.theme)&&Array.isArray(b.medals)&&b.medals.length<=3&&b.medals.every(id=>medals.some(m=>m.id===id))&&(!b.pinned||posts.some(p=>p.id===b.pinned)),'请重新选择展示内容');
    run(db,'INSERT OR REPLACE INTO profile_showcase VALUES(?,?,?,?,?,?,?)',target.id,b.theme,clean(b.tags,60),clean(b.motto,100),b.pinned||null,JSON.stringify([...new Set(b.medals)]),clean(b.memory,160));
  }
  const s=one(db,'SELECT * FROM profile_showcase WHERE user_id=?',target.id);
  const stats=one(db,`SELECT COUNT(*) works,ROUND(MAX(base),2) best FROM
   (SELECT SUM(s.base) base FROM assignment a JOIN score s ON s.code=a.code JOIN game_round g ON a.round=g.id
   WHERE a.player=? AND g.phase IN ('settled','finished') AND a.skill IS NOT NULL GROUP BY a.code HAVING MIN(s.decision='qualified')=1)`,target.token);
  const decoration=one(db,"SELECT title,body,extra FROM ib_item WHERE kind='profile' AND owner=?",b.uid);
  return {signature:decoration?.title||'',background:decoration?.body||'',frame:JSON.parse(decoration?.extra||'{}').frame||'',theme:s?.theme||'朱砂',motto:s?.motto||'',tags:s?.tags||'',badges:JSON.parse(s?.medals||'[]').map(id=>medals.find(m=>m.id===id)).filter(Boolean),
    featured:one(db,"SELECT id,substr(body,1,1200) body FROM feed_post WHERE id=? AND author=? AND scope='blog'",s?.pinned??null,target.id),
    stats:{...stats,posts:one(db,"SELECT COUNT(*) n FROM feed_post WHERE author=? AND scope='blog'",target.id).n,
    fans:one(db,'SELECT COUNT(*) n FROM platform_follow WHERE followee=?',target.id).n,
    likes:one(db,"SELECT COUNT(*) n FROM feed_like l JOIN feed_post p ON p.id=l.post_id WHERE p.author=? AND p.scope='blog'",target.id).n},
    ...(own?{memory:s?.memory||'',posts,medals}:{})};
}

function events(db,user,b){
  const owner=user.role==='admin',now=Date.now();
  const requests=()=>all(db,`SELECT r.id,r.spec,r.state,r.reason,r.created,u.nickname,u.uid FROM event_request r JOIN platform_user u ON u.id=r.owner WHERE ${b.op==='queue'||b.op==='decide'?"r.state='pending'":"r.owner=? AND r.state<>'approved'"} ORDER BY r.created DESC`,...(['queue','decide'].includes(b.op)?[]:[user.id])).map(r=>({...r,spec:JSON.parse(r.spec)}));
  if(b.op==='queue'||b.op==='decide'){
    check(owner,'仅版主可审核',403);
    if(b.op==='decide'){
      const row=one(db,"SELECT * FROM event_request WHERE id=? AND state='pending'",b.request);
      check(row,'该申请已处理，请刷新',409);
      const spec=JSON.parse(row.spec);
      check(typeof b.approve==='boolean','请选择审核结果');
      let eventId=null;
      if(b.approve){
        check(spec.deadline>now,'投稿截止时间已过，请退回修改');
        eventId=run(db,'INSERT INTO custom_event(title,rules,deadline,max_score) VALUES(?,?,?,?)',spec.title,spec.rules,spec.deadline,spec.max).lastInsertRowid;
        run(db,'INSERT INTO ib_event VALUES(?,?)',eventId,JSON.stringify(spec.cfg));
      }
      run(db,'UPDATE event_request SET state=?,reason=?,event=? WHERE id=?',b.approve?'approved':'rejected',b.approve?'':clean(b.reason,300,true),eventId,b.request);
      audit(db,user.nickname,b.approve?'批准设计赛':'退回设计赛',null,{申请:b.request,赛事:eventId});
    }
    return {requests:requests()};
  }
  if(b.op==='findJudges'){
    // 仅提供站内昵称与公开 UID。
    const term=clean(b.term,40,true);
    return {people:all(db,'SELECT uid,nickname FROM platform_user WHERE uid IS NOT NULL AND (uid=? OR instr(lower(nickname),lower(?))>0) ORDER BY uid=? DESC,uid LIMIT 10',term,term,term)};
  }
  function panelIds(ids){
    check(Array.isArray(ids)&&ids.length<=100&&ids.every(j=>Number.isSafeInteger(j)&&one(db,'SELECT 1 FROM platform_user WHERE uid=?',j)),'请重新选择评委');
    return [...new Set(ids)];
  }
  if(b.op==='create'){
    check(one(db,"SELECT COUNT(*) n FROM event_request WHERE owner=? AND state='pending'",user.id).n<5,'已有 5 个待审申请，请等待审核');
    check(Number.isSafeInteger(b.deadline)&&b.deadline>now&&b.deadline<now+366*86400000&&Number.isInteger(b.max)&&b.max>0&&b.max<=1000,'截止时间或满分无效');
    check(['general','single'].includes(b.format),'请选择投稿格式');
    check((!b.mode||b.mode==='个人赛')&&!b.roster?.trim?.()&&!b.previous,'快捷创建仅支持公开单人赛，请刷新客户端');
    const dimensions=clean(b.dimensions||'',600).split('\n').filter(Boolean).map(line=>{
      const [name,max,weight]=line.trim().split(/\s+/);
      check(name&&Number(max)>0&&Number(max)<=1000&&Number(weight)>0&&Number(weight)<=100,'维度格式为 名称 满分 权重');
      return {name,max:Number(max),weight:Number(weight)};
    });
    check(!dimensions.length||Math.abs(dimensions.reduce((s,d)=>s+d.weight,0)-100)<0.001,'权重合计应为 100');
    const cfg={format:b.format,panel:panelIds(b.panel??[]),mode:'个人赛',dimensions,groups:{},raw:b.dimensions||'',carry:{},judges:{}};
    const spec=JSON.stringify({title:clean(b.title,60,true),rules:clean(b.rules,3000,true),deadline:b.deadline,max:b.max,cfg});
    if(b.retry)check(run(db,"UPDATE event_request SET spec=?,created=?,state='pending',reason='' WHERE id=? AND owner=? AND state='rejected'",spec,now,b.retry,user.id).changes,'申请已更新，请刷新',409);
    else run(db,'INSERT INTO event_request(owner,spec,created) VALUES(?,?,?)',user.id,spec,now);
    audit(db,user.nickname,'提交赛事申请',null,{标题:b.title});
  }
  const list=all(db,'SELECT *, (SELECT COUNT(*) FROM custom_entry WHERE event=e.id) entries FROM custom_event e ORDER BY id DESC');
  const event=list.find(e=>e.id===b.event)??list[0];
  if(!event){
    check(['events','create'].includes(b.op),'赛事不存在',404);
    return {list,owner,requests:requests(),admin:false,judge:false};
  }
  const id=event.id;
  check(['create','events'].includes(b.op)||b.event===id,'该比赛尚未开放或不存在',409);
  const admin=owner||!!one(db,'SELECT 1 FROM event_request WHERE owner=? AND event=?',user.id,id);
  const cfg=JSON.parse(one(db,'SELECT config FROM ib_event WHERE event=?',id)?.config||'{"mode":"个人赛","groups":{},"dimensions":[],"judges":{},"carry":{}}');
  if(b.op==='setPanel'){
    check(admin&&b.event===id&&!event.published,'仅主办可修改未公示赛事的评委',403);
    const panel=panelIds(b.panel);
    const authors=all(db,'SELECT u.uid FROM custom_entry e JOIN platform_user u ON u.id=e.author WHERE e.event=?',id);
    check(!authors.some(a=>panel.includes(a.uid)),'已投稿的用户不能担任本场评委',409);
    const graded=all(db,'SELECT DISTINCT u.uid FROM custom_grade g JOIN custom_entry e ON g.entry=e.id JOIN platform_user u ON u.id=g.judge WHERE e.event=?',id);
    check(graded.every(a=>panel.includes(a.uid)),'已有打分记录的评委不能移除',409);
    check(Object.values(cfg.judges).flat().every(j=>panel.includes(j)),'请先取消该评委的指定分稿',409);
    audit(db,user.nickname,'调整本场评委',null,{赛事:id,原评委:cfg.panel??'原评委池',新评委:panel});
    cfg.panel=panel;
    run(db,'INSERT OR REPLACE INTO ib_event VALUES(?,?)',id,JSON.stringify(cfg));
  }
  // 旧比赛在首次单独设置前保留原有阅卷权限。
  const panel=cfg.panel??all(db,"SELECT u.uid FROM platform_user u JOIN account a ON a.token=COALESCE(u.legacy_token,u.id) WHERE a.role='judge'").map(r=>r.uid);
  const judge=panel.includes(user.uid);
  const groupOf=u=>Object.keys(cfg.groups).find(k=>cfg.groups[k].includes(u));
  const assigned=e=>!cfg.judges[e]||cfg.judges[e].includes(user.uid);
  if(b.op==='assign'){
    check(b.event===id,'赛事不存在');
    check(admin&&!event.published&&one(db,'SELECT 1 FROM custom_entry WHERE event=? AND id=?',id,b.entry),'不可分稿',403);
    const judges=clean(b.judges||'',500).split(/[\s,，]+/).filter(Boolean).map(Number);
    const author=one(db,'SELECT u.uid FROM custom_entry e JOIN platform_user u ON u.id=e.author WHERE e.id=?',b.entry);
    check(!judges.includes(author.uid),'评委不能评自己的投稿');
    check(judges.every(j=>panel.includes(j)),'只能分配给本场评委');
    check(!one(db,'SELECT 1 FROM custom_grade WHERE entry=?',b.entry),'已有评分，不能更换评委');
    if(judges.length)cfg.judges[b.entry]=[...new Set(judges)];else delete cfg.judges[b.entry];
    run(db,'INSERT OR REPLACE INTO ib_event VALUES(?,?)',id,JSON.stringify(cfg));
  }
  if(['enter','grade','release'].includes(b.op))check(b.event===id&&!event.published,'赛事已结束或不存在',409);
  // 保留旧赛事已公布的组队规则，快捷新建赛事无参赛限制。
  const group=groupOf(user.uid);
  const canEnter=now<event.deadline&&!event.published&&!judge&&(!Object.keys(cfg.groups).length||Boolean(group&&(cfg.mode!=='团队赛'||cfg.groups[group][0]===user.uid)));
  if(b.op==='enter'){
    check(!judge,'本场评委不能投稿',403);
    check(canEnter&&now<event.deadline,'当前不可投稿',403);
    let design,body;
    if(cfg.format){
      const d=b.design,single=cfg.format==='single';
      check(Array.isArray(d?.skills)&&d.skills.length>=1&&d.skills.length<=(single?1:12),'请检查技能数量');
      design={name:single?'':clean(d.name,60,true),hp:single?'':clean(d.hp,16,true),title:single?'':clean(d.title||'',40),
        skills:d.skills.map(x=>clean(x,1500,true)),idea:clean(d.idea||'',2000),faq:clean(d.faq||'',2000)};
      body=[design.name&&'武将名：'+design.name,design.hp&&'血量：'+design.hp,design.title&&'称号：'+design.title,
        ...design.skills.map((skill,i)=>(single?'技能':'技能 '+(i+1))+'：'+skill),design.idea&&'设计思路：'+design.idea,design.faq&&'FAQ：'+design.faq].filter(Boolean).join('\n');
      check(body.length<=8000,'稿件总长度请控制在 8000 字以内');
    }else body=clean(b.body,6000,true);
    const entry=one(db,'INSERT INTO custom_entry(event,author,body) VALUES(?,?,?) ON CONFLICT(event,author) DO UPDATE SET body=excluded.body RETURNING id',id,user.id,body);
    if(design)run(db,'INSERT OR REPLACE INTO entry_design VALUES(?,?)',entry.id,JSON.stringify(design));
  }
  if(b.op==='grade'){
    check(judge&&now>=event.deadline,'尚未开放阅卷或无权限',403);
    check(b.entry&&Number.isSafeInteger(b.entry)&&assigned(b.entry),'此稿未分配给你',403);
    if(cfg.dimensions.length){
      check(Array.isArray(b.marks)&&b.marks.length===cfg.dimensions.length&&cfg.dimensions.every((d,i)=>Number.isFinite(b.marks[i])&&b.marks[i]>=0&&b.marks[i]<=d.max),'请按各维度满分打分');
      b.points=Number((cfg.dimensions.reduce((s,d,i)=>s+b.marks[i]/d.max*d.weight,0)*event.max_score/100).toFixed(2));
      run(db,'INSERT OR REPLACE INTO ib_grade VALUES(?,?,?)',b.entry,user.id,JSON.stringify(b.marks));
    }
    check(Number.isFinite(b.points)&&b.points>=0&&b.points<=event.max_score&&one(db,'SELECT 1 FROM custom_entry WHERE id=? AND event=? AND author<>?',b.entry,id,user.id),'评分或作品无效');
    run(db,'INSERT OR REPLACE INTO custom_grade VALUES(?,?,?,?)',b.entry,user.id,b.points,clean(b.comment,1200));
  }
  const scores=all(db,`SELECT e.id,e.body,u.nickname,u.uid,ROUND(AVG(g.points),2) score,COUNT(g.entry) count
    FROM custom_entry e JOIN platform_user u ON u.id=e.author LEFT JOIN custom_grade g ON g.entry=e.id
    WHERE e.event=? GROUP BY e.id ORDER BY score DESC,e.id`,id);
  for(const e of scores){
    e.group=groupOf(e.uid)||'';
    e.total=Number(((cfg.carry[e.uid]||0)+(e.score||0)).toFixed(2));
    if(cfg.mode==='团队赛')e.nickname=cfg.groups[e.group].map(u=>one(db,'SELECT nickname FROM platform_user WHERE uid=?',u).nickname).join('、');
  }
  scores.sort((a,b)=>b.total-a.total);
  if(b.op==='award'){
    check(owner&&event.published&&b.event===id,'公示后可发奖',403);
    check(Number.isInteger(b.top)&&b.top>0&&b.top<=scores.length&&Number.isInteger(b.xp)&&b.xp>=0&&b.xp<=1000,'请检查名次和经验');
    const winners=scores.filter(e=>e.total>=scores[b.top-1].total);
    for(const e of winners)for(const u of cfg.mode==='团队赛'?cfg.groups[e.group]:[e.uid]){
      const winner=one(db,'SELECT id FROM platform_user WHERE uid=?',u);
      const grant=run(db,"INSERT OR IGNORE INTO user_medal(user_id,code,label,tier,season_name,reason,granted_by,created_at) VALUES(?,?,?,'gold',?,?,?,?)",winner.id,'custom-'+id,clean(b.label,30,true),event.title,'赛事获奖',user.id,now);
      if(grant.changes)run(db,'UPDATE platform_user SET xp=xp+? WHERE id=?',b.xp,winner.id);
    }
    audit(db,user.nickname,'赛事发奖',null,{id,名次:b.top,经验:b.xp});
  }
  if(b.op==='release'){
    check(admin&&now>=event.deadline,'不能公布',403);
    check(scores.length&&scores.every(s=>s.count&&s.count>=(cfg.judges[s.id]?.length||1)),'仍有作品未评分或无人参赛');
    run(db,'UPDATE custom_event SET published=1 WHERE id=?',id);
    event.published=1;
    audit(db,user.nickname,'发布赛事成绩',null,{编号:id,作品:scores.length});
  }
  const mine=one(db,'SELECT body,design FROM custom_entry LEFT JOIN entry_design ON entry=custom_entry.id WHERE author=? AND event=?',user.id,id);
  const blind=judge&&now>=event.deadline&&!event.published;
  const entries=blind?all(db,'SELECT e.id,e.body,g.points,g.comment FROM custom_entry e LEFT JOIN custom_grade g ON e.id=g.entry AND g.judge=? WHERE e.event=? AND e.author<>? ORDER BY e.id',user.id,id,user.id)
    :admin&&!event.published&&(!owner||judge)?scores.map(e=>({id:e.id,count:e.count,score:e.score,body:now<event.deadline?'截止后可查看匿名稿件':e.body}))
    :event.published||admin?scores.map(e=>({...e,reviews:all(db,'SELECT points,comment FROM custom_grade WHERE entry=?',e.id)})):[];
  if(blind)for(const e of entries)e.marks=JSON.parse(one(db,'SELECT marks FROM ib_grade WHERE entry=? AND judge=?',e.id,user.id)?.marks||'[]');
  const board=admin?{
    eligible:Object.keys(cfg.groups).length?(cfg.mode==='团队赛'?Object.keys(cfg.groups).length:Object.values(cfg.groups).flat().length):0,
    buckets:[0,0.6,0.8,0.9].map((low,i)=>scores.filter(e=>e.count&&e.score>=low*event.max_score&&e.score<[0.6,0.8,0.9,2][i]*event.max_score).length)
  }:null;
  return {list,event,owner,requests:requests(),admin,judge,panel:admin?panel.map(j=>one(db,'SELECT uid,nickname FROM platform_user WHERE uid=?',j)).filter(Boolean):undefined,canEnter,board,config:admin?cfg:{format:cfg.format,mode:cfg.mode,dimensions:cfg.dimensions},entries:blind?entries.filter(e=>assigned(e.id)):entries,design:mine?.design?JSON.parse(mine.design):undefined,mine:mine?.body||'',open:now<event.deadline};
}
function notifyPending(db,user,match,id,people,now){
  for(const p of people)run(db,`INSERT INTO system_notification(recipient_id,kind,title,snippet,link_tab,created_at)
    VALUES(?,'contest','三角D · 投稿提醒',?,'contest',?)`,p.id,'第'+match+'局第'+((id-1)%30+1)+'轮还有未确认的作品，请到赛事工作台提交。',now);
  run(db,'INSERT OR REPLACE INTO contest_reminder VALUES(?,?)',id,now);
  audit(db,user.nickname,'催稿',id,{通知人数:people.length});
}
function manage(db,user,b){
  const round=one(db,'SELECT * FROM game_round WHERE match_id=? ORDER BY id DESC LIMIT 1',b.match);
  const autoReport=!!one(db,'SELECT 1 FROM report_config');
  const logs=()=>all(db,'SELECT * FROM contest_audit ORDER BY id DESC LIMIT 60');
  if(b.op==='autoReport'){
    check(typeof b.enable==='boolean','请选择开关');
    if(b.enable){
      check(process.env.DEEPSEEK_API_KEY,'未配置 DeepSeek，仍可查看数据战报');
      run(db,'INSERT OR IGNORE INTO report_config VALUES(1,?)',Date.now());
    }else run(db,'DELETE FROM report_config');
    audit(db,user.nickname,'自动战报',null,{状态:[autoReport,b.enable]});
    return manage(db,user,{op:'manage',match:b.match});
  }
  const pending=(id)=>all(db,`SELECT DISTINCT u.id,r.nickname FROM assignment a JOIN game_player p ON p.token=a.player
    JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=p.token JOIN registration r ON r.token=p.token
    WHERE a.round=? AND (a.skill IS NULL OR a.confirmed=0) AND p.withdrawn_round IS NULL AND p.eliminated_round IS NULL ORDER BY u.id`,id);
  const now=Date.now();
  const reminders=Array.from({length:5},(_,i)=>{
    const match=i+1;
    const g=one(db,'SELECT id,phase FROM game_round WHERE match_id=? ORDER BY id DESC LIMIT 1',match);
    const people=g?.phase==='submission'?pending(g.id):[];
    const sent=g?one(db,'SELECT sent FROM contest_reminder WHERE round=?',g.id)?.sent:0;
    return {match,round:g?.id??0,phase:g?.phase??'waiting',people,wait:Math.max(0,Math.ceil(((sent||0)+600000-now)/1000))};
  });
  if(b.op==='remindAll'){
    check(!one(db,'SELECT 1 FROM game_publication'),'赛事已结束',409);
    const available=reminders.filter(row=>row.people.length&&!row.wait);
    check(available.length&&Array.isArray(b.targets)&&available.length===b.targets.length&&available.every((row,i)=>
      b.targets[i]?.round===row.round&&JSON.stringify(b.targets[i].names)===JSON.stringify(row.people.map(p=>p.nickname))
    ),'催稿名单或轮次有变化，请刷新后重新确认',409);
    for(const row of available)notifyPending(db,user,row.match,row.round,row.people,now);
    return manage(db,user,{op:'manage',match:b.match});
  }
  const reminderOverview=reminders.map(({people,...row})=>({...row,names:people.map(p=>p.nickname)}));
  if(!round){check(b.op==='manage','未开赛');return {logs:logs(),autoReport,reminderOverview};}
  const id=round.id,match=round.match_id;
  const last=one(db,`SELECT g.id FROM game_round g JOIN settlement_history h ON g.id=h.round
    WHERE g.match_id=? AND phase='settled' ORDER BY g.id DESC LIMIT 1`,match)?.id;
  const players=()=>all(db,`SELECT r.id uid,r.nickname,p.cash,COALESCE(p.team_name,p.team_id) team
    FROM game_player p JOIN registration r ON p.token=r.token WHERE p.match_id=? AND p.withdrawn_round IS NULL AND p.eliminated_round IS NULL ORDER BY r.id`,match);
  if(b.op!=='manage'){
    check(id===b.round&&round.phase!=='finished'&&!one(db,'SELECT 1 FROM game_publication'),'轮次已变化或赛事结束，请刷新',409);
    if(b.op==='adjust'){
      const p=players().find(p=>p.uid===b.uid);
      check(p&&p.cash===b.balance,'选手或余额已变化，请刷新',409);
      const delta=b.delta,reason=clean(b.reason,100,true);
      check(Number.isFinite(delta)&&delta!==0&&Math.abs(delta)<=1000000&&Math.abs(delta*100-Math.round(delta*100))<1e-6&&p.cash+delta>=0,'金额无效或余额不足');
      run(db,'INSERT INTO game_cash_context VALUES(1,?,?)',id,'主办调整 · '+reason);
      run(db,'UPDATE game_player SET cash=ROUND(cash+?,2) WHERE match_id=? AND token=(SELECT token FROM registration WHERE id=?)',delta,match,b.uid);
      run(db,'DELETE FROM game_cash_context WHERE id=1');
      audit(db,user.nickname,'资金调整',id,{选手:p.nickname,报名号:b.uid,余额:[p.cash,Number((p.cash+delta).toFixed(2))],原因:reason});
    }else if(b.op==='remind'){
      check(round.phase==='submission','当前未开放投稿');
      const people=pending(id);
      check(people.length&&now-(one(db,'SELECT sent FROM contest_reminder WHERE round=?',id)?.sent||0)>=600000,'无人待交或距上次提醒不足 10 分钟',409);
      notifyPending(db,user,match,id,people,now);
    }else if(b.op==='rollback'){
      check(last&&b.target===last,'没有可用快照',409);
      rollback(db,last,match);
      audit(db,user.nickname,'回滚结算',last,{阶段:['已结算','阅卷'],原因:clean(b.reason,100,true)});
      return manage(db,user,{op:'manage',match});
    }else check(false,'无效操作');
  }
  const judges=all(db,`SELECT j.name,COUNT(a.code) total,COUNT(s.code) done FROM account j
    LEFT JOIN assignment a ON a.round=? AND a.skill IS NOT NULL AND a.confirmed=1
    LEFT JOIN score s ON s.code=a.code AND s.judge=j.token WHERE j.role='judge' GROUP BY j.token ORDER BY j.name`,id);
  // 每局独立推进，只统计各局最新一轮，按账号分组避免同名评委合并。
  const overview=new Map();
  for(const row of all(db,`WITH latest AS (SELECT match_id,MAX(id) id FROM game_round GROUP BY match_id)
    SELECT j.token,j.name,g.match_id AS match,g.id AS round,g.phase,COUNT(a.code) total,COUNT(s.code) done
    FROM latest l JOIN game_round g ON g.id=l.id CROSS JOIN account j
    LEFT JOIN assignment a ON a.round=g.id AND a.skill IS NOT NULL AND a.confirmed=1
    LEFT JOIN score s ON s.code=a.code AND s.judge=j.token
    WHERE j.role='judge' GROUP BY j.token,g.id ORDER BY j.name,j.token,g.match_id`)){
    const {token,name,...part}=row;
    if(!overview.has(token))overview.set(token,{name,done:0,total:0,parts:[]});
    const judge=overview.get(token);
    judge.parts.push(part);
    judge.done+=part.done;
    judge.total+=part.total;
  }
  return {reminderOverview,autoReport,round:id,phase:round.phase,last,players:players(),judges,judgeOverview:[...overview.values()],pending:round.phase==='submission'?pending(id).map(p=>p.nickname):[],logs:logs()};
}
const generating=new Set();
// 只处理开启后新结算的数据，失败后由主办手动重试，避免循环调用模型。
export async function processReports(db){
  if(!process.env.DEEPSEEK_API_KEY||generating.size||one(db,"SELECT 1 FROM ib_item WHERE kind='policy' AND (json_extract(extra,'$.noAI') OR json_extract(extra,'$.maintenance'))"))return;
  const h=one(db,`SELECT h.round FROM settlement_history h JOIN report_config c ON h.created>=c.enabled_since
    JOIN game_round g ON g.id=h.round WHERE h.report IS NULL AND g.phase IN ('settled','finished')
    AND NOT EXISTS(SELECT 1 FROM report_attempt a WHERE a.round=h.round)
    ORDER BY h.created LIMIT 1`);
  if(!h||!run(db,'INSERT OR IGNORE INTO report_attempt VALUES(?)',h.round).changes)return;
  await toolbox(db,{role:'admin',nickname:'系统'},{op:'report',round:h.round});
}
// 将数字轮次转为中文轮次（如 1 -> 第一轮，12 -> 第十二轮），不再按局拆分
function formatChineseRoundLabel(n){
  const digits=['零','一','二','三','四','五','六','七','八','九'];
  const num=Math.max(1,Math.trunc(Number(n)||1));
  if(num<10)return `第${digits[num]}轮`;
  if(num<20)return `第十${num%10?digits[num%10]:''}轮`;
  if(num<100)return `第${digits[Math.floor(num/10)]}十${num%10?digits[num%10]:''}轮`;
  return `第${num}轮`;
}
// 只接受来源编号，作者与成绩均由服务器从已公开的赛事记录读取。
function archiveDesigns(db,user,b){
  check(user.role==='admin','仅版主可导入',403);
  check(Array.isArray(b.keys)&&b.keys.length>0&&b.keys.length<=500&&b.keys.every(k=>typeof k==='string'),'请选择 1 至 500 篇作品');
  const seasons=all(db,"SELECT id,name FROM contest_season ORDER BY slug='s1-sjd-action' DESC,id DESC");
  const season=seasons.find(s=>s.id===b.season)??seasons[0];
  check(season&&(!b.save||season.id===b.season),'请选择目标届次');
  let added=0;
  const rows=[];
  for(const key of new Set(b.keys)){
    const item=key.startsWith('custom:')?one(db,`SELECT e.title label,u.nickname author,u.uid,c.body skill,
      ROUND(AVG(g.points),2) score FROM custom_entry c JOIN custom_event e ON e.id=c.event
      JOIN platform_user u ON u.id=c.author JOIN custom_grade g ON g.entry=c.id
      WHERE e.published=1 AND c.id=? GROUP BY c.id`,Number(key.slice(7)))
      :one(db,`SELECT ((a.round-1)%30+1) roundNo,
      COALESCE(r.nickname,u.nickname,p.name) author,u.uid,a.general_name name,a.title,a.hp,a.skill,
      ROUND(SUM(s.base),2) score FROM assignment a JOIN game_round g ON g.id=a.round
      JOIN account p ON p.token=a.player LEFT JOIN registration r ON r.token=a.player
      LEFT JOIN platform_user u ON COALESCE(u.legacy_token,u.id)=a.player JOIN score s ON s.code=a.code
      WHERE a.code=? AND a.confirmed=1 AND g.phase IN ('settled','finished') AND TRIM(a.skill)<>'' GROUP BY a.code`,key);
    if(!item)continue;
    if(!key.startsWith('custom:'))item.label=formatChineseRoundLabel(item.roundNo);
    const design=key.startsWith('custom:')?JSON.parse(one(db,'SELECT design FROM entry_design WHERE entry=?',Number(key.slice(7)))?.design||'null'):null;
    if(design){
      item.name=design.name||design.skills[0].split(/[：:\n]/)[0].slice(0,60);
      item.hp=design.hp;item.title=design.title;
      item.skillsJson=JSON.stringify(design.skills.map(desc=>({name:'',desc})));
    }
    const name=item.name||item.skill.trim().split(/\r?\n/)[0].replace(/^武将名[：:]\s*/,'').slice(0,60)||'未命名作品';
    const exists=one(db,'SELECT id FROM contest_archive_entry WHERE source_key=?',key);
    if(b.save&&!exists){
      run(db,`INSERT INTO contest_archive_entry(season_id,rank_label,award_title,author_name,author_uid,work_title,title,hp,faction,summary,skills_json,score,created_at,source_key)
        VALUES(?,'',?,?,?,?,?,?,'群',?,?,?,?,?)`,season.id,item.label,item.author,item.uid,name,item.title||'',item.hp||'',item.skill,
        item.skillsJson||(item.skill.length>3000||item.skill.split('\n').some(line=>line.length>1500)?'[]':''),String(item.score),Date.now(),key);
      added++;
    }
    rows.push({key,name,author:item.author,score:item.score,exists:!!exists||!!b.save});
  }
  if(added)audit(db,user.nickname,'导入荣誉殿堂',null,{届次:season.name,数量:added});
  return {seasons,rows,added};
}
// 只按当前会话的账号关联稿件，不按昵称匹配或接受他人的 UID。
function mySubmissions(db,user){
  const items=[];
  const sources=new Set();
  const card=(name,hp,title)=>[name,hp&&('体力 '+hp),title].filter(Boolean).join(' · ');
  const drafts=all(db,`SELECT a.code,a.round,a.kind,a.prompt,a.general_name,a.hp,a.title,a.skill,a.design_idea,a.faq,
    a.explanation,a.example,t.submitted_at,a.confirmed,0 AS revision,g.phase
    FROM assignment a LEFT JOIN game_round g ON g.id=a.round LEFT JOIN submission_time t ON t.code=a.code
    WHERE a.player=? AND a.skill IS NOT NULL
    UNION ALL SELECT a.old_code,a.round,a.kind,a.prompt,a.general_name,a.hp,a.title,a.skill,a.design_idea,a.faq,
    a.explanation,a.example,t.submitted_at,0,1,NULL FROM question_revision a LEFT JOIN submission_time t ON t.code=a.old_code
    WHERE a.player=? AND a.skill IS NOT NULL ORDER BY round DESC,revision ASC`,user.token,user.token);
  for(const a of drafts){
    if(!a.skill.trim())continue;
    sources.add(a.code);
    const status=a.revision?'换题旧稿':!a.confirmed?'待确认':({settled:'已结算',finished:'已结束',review:'阅卷中'})[a.phase]||'已投稿';
    items.push({category:'三角D',title:card(a.general_name,a.hp,a.title)||'武将设计',
      event:'第'+Math.ceil(a.round/30)+'局 · 第'+((a.round-1)%30+1)+'轮 · '+(a.kind==='switch'?'拉闸题':'格位题'),
      status,time:a.submitted_at,prompt:a.prompt,
      body:[a.skill,a.design_idea&&'设计思路\n'+a.design_idea,a.faq&&'FAQ\n'+a.faq,a.explanation,a.example].filter(Boolean).join('\n\n')});
  }
  for(const e of all(db,`SELECT c.id,c.body,e.title,e.deadline,e.published FROM custom_entry c
    JOIN custom_event e ON e.id=c.event WHERE c.author=? ORDER BY c.id DESC`,user.id)){
    sources.add('custom:'+e.id);
    items.push({category:'自定义设计赛',title:e.title,event:'个人赛',body:e.body,
      status:e.published?'已公示':Date.now()<e.deadline?'已投稿':'阅卷中'});
  }
  for(const e of all(db,`SELECT a.*,s.name season FROM contest_archive_entry a JOIN contest_season s ON s.id=a.season_id
    WHERE a.author_uid=? ORDER BY a.id DESC`,user.uid)){
    if(sources.has(e.source_key))continue;
    let skills=[];
    try{skills=JSON.parse(e.skills_json||'[]')}catch{}
    const text=Array.isArray(skills)?skills.map(k=>[k?.name,k?.desc].filter(Boolean).join('——')).join('\n'):'';
    items.push({category:'荣誉殿堂',title:card(e.work_title,e.hp,e.title),event:e.season,status:'已收录',
      body:[e.summary,text!==e.summary&&text].filter(Boolean).join('\n\n')||'暂无作品正文'});
  }
  return {items};
}

export async function toolbox(db,user,b){
  check(user,'请先登录',401);
  check(typeof b.op==='string','无效操作');
  if(b.op==='mySubmissions')return mySubmissions(db,user);
  if(b.op==='hub')return hub(db,user,b);
  if(b.op==='archiveDesigns')return db.transaction(()=>archiveDesigns(db,user,b));
  if(['profile','decorate'].includes(b.op))return profile(db,user,b);
  if(['events','create','enter','grade','release','award','assign','setPanel','findJudges','queue','decide'].includes(b.op))return db.transaction(()=>events(db,user,b));
  if(b.op==='watch'||b.op==='report'){
    const rounds=all(db,`SELECT g.id,g.match_id AS match,((g.id-1)%30)+1 stage,h.report,h.created FROM game_round g
      LEFT JOIN settlement_history h ON h.round=g.id WHERE g.phase IN ('settled','finished') ORDER BY h.created DESC,g.id DESC`);
    const row=rounds.find(x=>x.id===b.round)||rounds[0];
    const players=row?replay(db,row.id):[];
    const teamNumbers=new Map();
    for(const p of players)if(!teamNumbers.has(p.team))teamNumbers.set(p.team,teamNumbers.size+1);
    if(b.op==='report'){
      check(user.role==='admin'&&row&&row.id===b.round&&row.created,'仅主办可为新版结算轮次生成战报',403);
      const id=row.id,apiKey=process.env.DEEPSEEK_API_KEY;
      check(apiKey,'未配置 DeepSeek，仍可查看数据战报');
      check(players.length,'没有可播报的行动记录');
      check(!generating.has(id)&&!row.report,'战报已生成或生成中',409);
      generating.add(id);
      try{
        const result=await callDeepSeek([{role:'system',content:'根据匿名赛况写一段150字内的中文赛事战报。只陈述数据中出现的移动、击倒、淘汰和净收益，编号用选手1等，不推测因果。'},
          {role:'user',content:JSON.stringify(players.map(({name,team,...rest},i)=>({编号:i+1,队号:teamNumbers.get(team),...rest})))}],
          {usage:db,apiKey,model:process.env.DEEPSEEK_MODEL||'deepseek-chat',baseUrl:process.env.DEEPSEEK_BASE_URL||'https://api.deepseek.com',maxTokens:450,temperature:0.3});
        row.report=clean(result,2000,true);
        check(run(db,'UPDATE settlement_history SET report=? WHERE round=? AND created=? AND report IS NULL',row.report,id,row.created).changes,'轮次已变化',409);
        audit(db,user.nickname,'生成战报',id,{});
      }finally{generating.delete(id);}
    }
    return {rounds:rounds.map(({id,match,stage})=>({id,match,stage})),row,players,admin:user.role==='admin'};
  }
  check(user.role==='admin','需要主办权限',403);
  return b.op==='manage'?manage(db,user,b):db.transaction(()=>manage(db,user,b));
}
