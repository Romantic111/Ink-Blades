import { randomInt } from 'node:crypto';
import { chatText } from './chat-quote.mjs';
import { pushNotification } from './community-feed.mjs';
import { profileArchiveWorks, profileMedals } from './platform-expansion.mjs';

const sizes=['单人','双人','三人'];
const operators=['威龙','骇爪','乌鲁鲁','蜂医'];
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const stmt=(db,query,...args)=>db.prepare(query).bind(...args);
const one=(db,query,...args)=>stmt(db,query,...args).first();
const rows=(db,query,...args)=>stmt(db,query,...args).all().results;
const run=(db,query,...args)=>stmt(db,query,...args).run().meta;
const current=(db,id)=>one(db,'SELECT t.*,m.operator FROM contest_team t JOIN contest_member m ON m.team_id=t.id WHERE m.user_id=?',id);
const registration=(db,token)=>one(db,"SELECT id,status,team,operator,teammate1,teammate2 FROM registration WHERE token=? AND status<>'cancelled'",token);
const tokenOf='COALESCE(u.legacy_token,u.id)';
const memberList=(db,id)=>rows(db,`SELECT u.id,u.uid,u.nickname,u.qq,${tokenOf} AS token,m.operator
  FROM contest_member m JOIN platform_user u ON u.id=m.user_id WHERE m.team_id=? ORDER BY u.uid`,id);
const didStart=db=>Boolean(one(db,'SELECT 1 FROM game_round LIMIT 1'));
const open=(db,phase)=>{if(phase!=='open'||didStart(db))fail(409,'报名已截止或比赛已开始。');};
const canEnter=(db,u)=>!u.organizer&&!one(db,"SELECT 1 FROM account WHERE token=? AND role IN('admin','judge')",u.token);
function target(db,uid){
  const value=Number(uid);
  if(!/^\d{4,14}$/.test(String(uid))||!Number.isSafeInteger(value))fail(400,'请输入有效的平台 UID。');
  const u=one(db,`SELECT u.id,u.uid,u.nickname,u.qq,u.organizer,${tokenOf} AS token FROM platform_user u WHERE u.uid=?`,value);
  if(!u)fail(404,'找不到该平台用户。');
  return u;
}
function operator(value){
  if(!operators.includes(value))fail(400,'请选择有效干员。');
  return value;
}
function syncTeam(db,team){
  const members=memberList(db,team.id);
  for(const u of members){
    const peers=members.filter(v=>v.id!==u.id).map(v=>v.qq);
    run(db,'UPDATE registration SET team=?,operator=?,teammate1=?,teammate2=? WHERE token=?',
      sizes[team.size-1],u.operator,peers[0]??'',peers[1]??'',u.token);
  }
}

export function removeForfeitedMembers(db,tokens){
  const affected=new Set();
  for(const token of tokens){
    const member=one(db,`SELECT m.user_id,m.team_id FROM contest_member m
      JOIN platform_user u ON u.id=m.user_id WHERE ${tokenOf}=?`,token);
    if(member){
      affected.add(member.team_id);
      run(db,'DELETE FROM contest_member WHERE user_id=?',member.user_id);
    }
    const entry=registration(db,token);
    if(entry){
      const {qq}=one(db,'SELECT qq FROM registration WHERE id=?',entry.id);
      run(db,"UPDATE registration SET teammate1=CASE WHEN teammate1=? THEN '' ELSE teammate1 END,teammate2=CASE WHEN teammate2=? THEN '' ELSE teammate2 END WHERE teammate1=? OR teammate2=?",qq,qq,qq,qq);
      run(db,"UPDATE registration SET status='cancelled',teammate1='',teammate2='' WHERE token=?",token);
    }
  }
  for(const id of affected){
    const team=one(db,'SELECT captain FROM contest_team WHERE id=?',id);
    const members=memberList(db,id);
    if(!members.length){
      run(db,'DELETE FROM contest_team WHERE id=?',id);
      continue;
    }
    const captain=members.find(member=>member.id===team.captain)??members[0];
    run(db,'UPDATE contest_team SET captain=?,size=?,matching=0 WHERE id=?',captain.id,members.length,id);
    run(db,'DELETE FROM contest_invite WHERE team_id=?',id);
    syncTeam(db,{id,size:members.length});
  }
}
function sendInvite(db,team,u){
  if(!canEnter(db,u)||current(db,u.id)||registration(db,u.token))fail(409,'该用户已报名、已入队或不能参赛。');
  run(db,'INSERT OR IGNORE INTO contest_invite VALUES (?,?)',team.id,u.id);
}
export function organizerAddMember(db,teamId,uid,selectedOperator){
  if(!Number.isSafeInteger(teamId)||teamId<1)fail(400,'请选择有效队伍。');
  return db.transaction(()=>{
    const team=one(db,'SELECT * FROM contest_team WHERE id=?',teamId);
    if(!team)fail(404,'队伍不存在，请刷新名单。');
    const members=memberList(db,team.id);
    if(members.some(member=>one(db,'SELECT 1 FROM game_player WHERE token=?',member.token)))fail(409,'该队伍已开赛，无法调整队伍。');
    const captain=members.find(member=>member.id===team.captain);
    if(!captain||!['pending','approved'].includes(registration(db,captain.token)?.status))
      fail(409,'仅可调整待审核或已通过的队伍。');
    if(members.length>=team.size)fail(409,'队伍已满。');
    const user=target(db,uid);
    if(!/^\d{5,20}$/.test(user.qq)||!canEnter(db,user)||current(db,user.id)||registration(db,user.token))
      fail(409,'该用户已报名、已入队或不能参赛。');
    const role=operator(selectedOperator);
    if(members.some(member=>member.operator===role))fail(409,'该干员已被队友选用。');
    run(db,'INSERT INTO contest_member VALUES (?,?,?)',user.id,team.id,role);
    run(db,'DELETE FROM contest_invite WHERE user_id=?',user.id);
    if(members.length+1===team.size){
      run(db,'DELETE FROM contest_invite WHERE team_id=?',team.id);
      run(db,'UPDATE contest_team SET matching=0 WHERE id=?',team.id);
      run(db,'DELETE FROM contest_recruitment WHERE team_id=?',team.id);
    }
    syncTeam(db,team);
    return {nickname:user.nickname};
  });
}
function matchTeams(db,team){
  if(!team.matching||team.size===1)return;
  const mine=memberList(db,team.id);
  const candidates=rows(db,`SELECT t.*,r.status,m.operator FROM contest_team t
    JOIN platform_user u ON u.id=t.captain JOIN registration r ON r.token=${tokenOf}
    JOIN contest_member m ON m.user_id=t.captain
    WHERE t.id<>? AND t.size=? AND t.matching=1 AND r.status IN ('pending','approved')
    AND (SELECT COUNT(*) FROM contest_member WHERE team_id=t.id)=1`,team.id,team.size);
  const used=new Set(mine.map(m=>m.operator));
  const chosen=[];
  while(mine.length+chosen.length<team.size){
    const compatible=candidates.filter(c=>!used.has(c.operator));
    if(!compatible.length)return;
    const next=compatible[randomInt(compatible.length)];
    chosen.push(next);
    used.add(next.operator);
  }
  for(const other of chosen){
    run(db,'UPDATE contest_member SET team_id=? WHERE user_id=?',team.id,other.captain);
    run(db,'DELETE FROM contest_team WHERE id=?',other.id);
    run(db,'DELETE FROM contest_invite WHERE user_id=?',other.captain);
  }
  const roster=memberList(db,team.id);
  const captain=roster.find(u=>u.id===team.captain);
  const status=registration(db,captain.token).status;
  for(const u of roster){
    if(u.id===captain.id)continue;
    run(db,'UPDATE registration SET status=? WHERE token=?',status,u.token);
  }
  run(db,'UPDATE contest_team SET matching=0 WHERE id=?',team.id);
  run(db,'DELETE FROM contest_invite WHERE team_id=?',team.id);
  syncTeam(db,team);
}
export function signupState(db,user,phase){
  const team=user?current(db,user.id):null;
  const captain=team&&one(db,`SELECT ${tokenOf} AS token FROM platform_user u WHERE id=?`,team.captain);
  const existing=user?registration(db,captain?.token??user.token):null;
  const own=user?registration(db,user.token):null;
  return {phase,canCancel:Boolean(user&&phase==='open'&&!didStart(db)&&cancellationEligible(db,user,team,own)),editable:Boolean(user&&phase==='open'&&!didStart(db)&&canEnter(db,user)&&(!team||team.captain===user.id)&&existing?.status!=='rejected'),
    registration:existing?{id:own?.id??existing.id,status:existing.status,team:existing.team,operator:existing.operator}:null,
    team:team?{name:team.name,size:team.size,captain:team.captain===user.id,matching:Boolean(team.matching),operator:team.operator}:null};
}
export function saveSignup(db,user,phase,data){
  return db.transaction(()=>{
    open(db,phase);
    if(!canEnter(db,user))fail(403,'当前账号不能作为选手报名。');
    const existing=registration(db,user.token);
    const team=current(db,user.id);
    if(team&&team.captain!==user.id)fail(403,'由队长修改队伍报名。');
    if(existing?.status==='rejected')fail(409,'此报名已关闭，请联系主办。');
    const size=sizes.indexOf(data.team)+1;
    if(!size)fail(400,'请选择队伍人数。');
    const role=operator(data.operator);
    const name=String(data.teamName??team?.name??user.nickname).trim().normalize('NFKC');
    if(!name||Array.from(name).length>32||/[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u.test(name))fail(400,'队名须为 1–32 字。');
    const owner=one(db,'SELECT captain FROM contest_team WHERE name_key=?',name.toLowerCase());
    if(owner&&owner.captain!==user.id)fail(409,'该队名已被使用。');
    const qq=[data.teammate1,data.teammate2].filter(Boolean).map(String);
    if(qq.length>=size||new Set(qq).size!==qq.length||qq.some(v=>!/^\d{5,20}$/.test(v)||v===user.qq))fail(400,'队友 QQ 无效或重复。');
    const teammates=team?memberList(db,team.id).filter(m=>m.id!==user.id):[];
    if(teammates.length>=size)fail(409,'当前队员人数超过所选人数，请先移除队员。');
    if(teammates.some(m=>m.operator===role))fail(409,'同队干员不能重复。');
    run(db,`INSERT INTO contest_team(captain,name,name_key,size,matching) VALUES(?,?,?,?,?)
      ON CONFLICT(captain) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,size=excluded.size,matching=excluded.matching`,
      user.id,name,name.toLowerCase(),size,Number(size>1&&!qq.length&&data.matching!==false));
    const saved=one(db,'SELECT * FROM contest_team WHERE captain=?',user.id);
    run(db,'INSERT INTO contest_member VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET operator=excluded.operator',user.id,saved.id,role);
    if(!existing)run(db,`INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at) VALUES (?,?,?,?,?,?,?,'approved',?)
      ON CONFLICT(token) DO UPDATE SET nickname=excluded.nickname,team=excluded.team,operator=excluded.operator,teammate1='',teammate2='',status='approved',submitted_at=excluded.submitted_at WHERE registration.status='cancelled'`,
      user.token,user.nickname,user.qq,data.team,role,'','',new Date().toISOString());
    run(db,`UPDATE registration SET status='approved' WHERE token=? AND status='pending'`,user.token);
    run(db,`INSERT INTO account(token,role,name) SELECT token,'player',nickname||'（报名 '||id||'）'
      FROM registration WHERE token=? AND status='approved' ON CONFLICT(token) DO NOTHING`,user.token);
    if(size===1)run(db,'DELETE FROM contest_invite WHERE team_id=?',saved.id);
    for(const value of qq){
      const peer=one(db,`SELECT u.id,u.organizer,${tokenOf} AS token FROM platform_user u WHERE u.qq=?`,value);
      if(!peer)fail(400,'该队友 QQ 尚未注册，请让对方先注册，或留空自动匹配。');
      if(!teammates.some(m=>m.id===peer.id))sendInvite(db,saved,peer);
    }
    syncTeam(db,saved);
    if(saved.matching){
      const waiting=rows(db,'SELECT * FROM contest_team WHERE size=? AND matching=1 AND id<>? AND (SELECT COUNT(*) FROM contest_member WHERE team_id=contest_team.id)>1',saved.size,saved.id);
      for(const candidate of waiting){
        if(current(db,user.id)?.id!==saved.id)break;
        matchTeams(db,candidate);
      }
      if(current(db,user.id)?.id===saved.id)matchTeams(db,saved);
    }
    return signupState(db,user,phase);
  });
}
export function teamApi(db,user,phase,data){
  if(!data){
    const team=current(db,user.id);
    return {editable:phase==='open'&&!didStart(db),team:team?{id:team.id,name:team.name,size:team.size,matching:Boolean(team.matching),
      captain:team.captain===user.id,members:memberList(db,team.id).map(m=>({uid:m.uid,nickname:m.nickname,operator:m.operator,captain:m.id===team.captain})),
      outgoing:rows(db,'SELECT u.uid,u.nickname FROM contest_invite i JOIN platform_user u ON u.id=i.user_id WHERE team_id=?',team.id)}:null,
      invitations:rows(db,'SELECT t.id,t.name,u.nickname FROM contest_invite i JOIN contest_team t ON t.id=i.team_id JOIN platform_user u ON u.id=t.captain WHERE i.user_id=?',user.id)};
  }
  return db.transaction(()=>{
    open(db,phase);
    const team=current(db,user.id);
    if(data.action==='decline'){
      run(db,'DELETE FROM contest_invite WHERE team_id=? AND user_id=?',Number(data.team),user.id);
      return {};
    }
    if(data.action==='accept'){
      if(!canEnter(db,user)||team||registration(db,user.token))fail(409,'该账号已报名、已入队或不能参赛。');
      const invitation=one(db,'SELECT t.* FROM contest_invite i JOIN contest_team t ON t.id=i.team_id WHERE i.team_id=? AND i.user_id=?',Number(data.team),user.id);
      if(!invitation)fail(404,'该邀请已失效。');
      const members=memberList(db,invitation.id);
      if(members.length>=invitation.size)fail(409,'队伍已满。');
      const role=operator(data.operator);
      if(members.some(m=>m.operator===role))fail(409,'该干员已被队友选用。');
      run(db,'INSERT INTO contest_member VALUES (?,?,?)',user.id,invitation.id,role);
      run(db,'DELETE FROM contest_invite WHERE user_id=?',user.id);
      if(members.length+1===invitation.size){
        run(db,'DELETE FROM contest_invite WHERE team_id=?',invitation.id);
        run(db,'UPDATE contest_team SET matching=0 WHERE id=?',invitation.id);
      }
      syncTeam(db,invitation);
      return {};
    }
    if(['leave','disband','transfer'].includes(data.action)){
      if(!team||team.id!==data.team)fail(409,'队伍已变化，请刷新后重试。');
      const members=memberList(db,team.id);
      const captain=members.find(m=>m.id===team.captain);
      const entry=one(db,'SELECT status,submitted_at FROM registration WHERE token=?',captain.token);
      if(!entry||!['pending','approved'].includes(entry.status))fail(409,'当前报名状态不能调整队伍，请联系主办。');
      if(data.action==='transfer'){
        if(team.captain!==user.id)fail(403,'只有队长可以转让队长。');
        const next=members.find(m=>m.uid===data.uid&&m.id!==user.id);
        if(!next)fail(400,'请选择当前队伍中的其他成员。');
        run(db,`INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at)
          VALUES(?,?,?,?,?,'','',?,?) ON CONFLICT(token) DO UPDATE SET status=excluded.status,submitted_at=excluded.submitted_at`,
          next.token,next.nickname,next.qq,sizes[team.size-1],next.operator,entry.status,entry.submitted_at);
        run(db,'UPDATE contest_team SET captain=? WHERE id=?',next.id,team.id);
      }else{
        if(data.action==='disband'&&(team.captain!==user.id||members.length!==1))fail(409,'只有最后一名成员可以解散队伍。');
        if(data.action==='leave'&&team.captain===user.id)fail(409,'请先转让队长，或在仅剩自己时解散队伍。');
        run(db,"UPDATE registration SET status='cancelled',teammate1='',teammate2='' WHERE token=?",user.token);
        if(data.action==='disband')run(db,'DELETE FROM contest_team WHERE id=?',team.id);
        else run(db,'DELETE FROM contest_member WHERE team_id=? AND user_id=?',team.id,user.id);
      }
      syncTeam(db,team);
      return {};
    }
    if(data.action==='operator'){
      if(!team)fail(409,'请先加入队伍。');
      const role=operator(data.operator);
      if(memberList(db,team.id).some(m=>m.id!==user.id&&m.operator===role))fail(409,'同队干员不能重复。');
      run(db,'UPDATE contest_member SET operator=? WHERE user_id=?',role,user.id);
      syncTeam(db,team);
      return {};
    }
    if(!team||team.captain!==user.id)fail(403,'只有队长可以管理队伍。');
    if(data.action==='invite'){
      const uids=Array.isArray(data.uids)?[...new Set(data.uids)]:[];
      if(!uids.length||uids.length>2||memberList(db,team.id).length>=team.size)fail(409,'请填写队友 UID，并确认队伍有空位。');
      for(const uid of uids)sendInvite(db,team,target(db,uid));
      run(db,'UPDATE contest_team SET matching=0 WHERE id=?',team.id);
    }else if(data.action==='remove'){
      const u=target(db,data.uid);
      if(u.id===user.id||current(db,u.id)?.id!==team.id)fail(400,'请选择一位队友。');
      if(registration(db,u.token))fail(409,'随机匹配队友已绑定本届报名，请联系主办调整。');
      run(db,'DELETE FROM contest_member WHERE user_id=?',u.id);
      syncTeam(db,team);
    }else if(data.action==='match'){
      if(team.size===1||memberList(db,team.id).length>=team.size)fail(409,'当前队伍没有可匹配的席位。');
      run(db,'UPDATE contest_team SET matching=1 WHERE id=?',team.id);
      matchTeams(db,{...team,matching:1});
    }else fail(400,'未知队伍操作。');
    return {};
  });
}

export function managedRoster(db,legacyPlayers){
  const membership=rows(db,`SELECT ${tokenOf} AS token FROM contest_member m JOIN platform_user u ON u.id=m.user_id`);
  const managed=new Set(membership.map(m=>m.token));
  const ready=rows(db,`SELECT t.* FROM contest_team t JOIN platform_user u ON u.id=t.captain
    JOIN registration r ON r.token=${tokenOf} WHERE r.status IN ('pending','approved')
    AND NOT EXISTS(SELECT 1 FROM game_player p WHERE p.token=r.token) ORDER BY t.id`);
  const statements=[];
  const groups=ready.flatMap(team=>{
    const members=memberList(db,team.id);
    if(members.length!==team.size)return [];
    for(const u of members){
      if(!canEnter(db,{...u,organizer:one(db,'SELECT organizer FROM platform_user WHERE id=?',u.id).organizer}))fail(409,'队伍含有主办或评委账号。');
      const peers=members.filter(v=>v.id!==u.id).map(v=>v.qq);
      statements.push(stmt(db,`INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at)
        VALUES (?,?,?,?,?,?,?,'approved',?) ON CONFLICT(token) DO UPDATE SET status='approved',team=excluded.team,
        operator=excluded.operator,teammate1=excluded.teammate1,teammate2=excluded.teammate2`,
        u.token,u.nickname,u.qq,sizes[team.size-1],u.operator,peers[0]??'',peers[1]??'',new Date().toISOString()));
      statements.push(stmt(db,`INSERT INTO account(token,role,name) SELECT token,'player',nickname||'（报名 '||id||'）'
        FROM registration WHERE token=? ON CONFLICT(token) DO NOTHING`,u.token));
    }
    return [members.map(u=>({...u,teamName:team.name}))];
  });
  return {groups,statements,legacy:legacyPlayers.filter(p=>!managed.has(p.token)&&!one(db,"SELECT 1 FROM registration WHERE token=? AND status<>'approved'",p.token))};
}

const userCard=row=>({uid:row.uid,nickname:row.nickname,level:row.uid===8888?99:Math.min(99,1+Math.floor(row.xp/100)),hasAvatar:Boolean(row.hasAvatar)});
export function socialApi(db,user,route,data,params){
  const card=`u.uid,u.nickname,u.xp,u.avatar IS NOT NULL AS hasAvatar`;
  if(route==='profile'){
    const peer=target(db,params.get('uid'));
    const row=one(db,`SELECT ${card},u.id,u.organizer,
      EXISTS(SELECT 1 FROM platform_moderator pm WHERE pm.user_id=u.id) AS isModerator,
      (SELECT role FROM account WHERE token=${tokenOf}) AS role FROM platform_user u WHERE u.id=?`,peer.id);
    const followersCount=one(db,'SELECT COUNT(*) AS n FROM platform_follow WHERE followee=?',peer.id).n;
    const followingCount=one(db,'SELECT COUNT(*) AS n FROM platform_follow WHERE follower=?',peer.id).n;
    const postsCount=one(db,"SELECT COUNT(*) AS n FROM feed_post WHERE author=? AND scope='blog'",peer.id).n;
    const bookmarksCount=peer.id===user.id?one(db,'SELECT COUNT(*) AS n FROM feed_bookmark WHERE author=?',peer.id).n:0;
    const following=Boolean(one(db,'SELECT 1 FROM platform_follow WHERE follower=? AND followee=?',user.id,peer.id));
    let friendState='none';
    if(peer.id!==user.id){
      const [low,high]=[user.id,peer.id].sort();
      const rel=one(db,'SELECT accepted,sender FROM platform_friend WHERE low=? AND high=?',low,high);
      if(rel)friendState=rel.accepted?'friends':rel.sender===user.id?'outgoing':'incoming';
    }
    return {profile:{...userCard(row),followersCount,followingCount,postsCount,bookmarksCount,following,friendState,
      medals:profileMedals(db,row),archiveWorks:profileArchiveWorks(db,row)}};
  }
  if(route==='friends'&&!data){
    const friends=rows(db,`SELECT ${card},f.accepted,f.sender=? AS outgoing,fcm.category_id AS categoryId,
      (SELECT COUNT(*) FROM user_notification n WHERE n.recipient=? AND n.actor=u.id AND n.kind='dm' AND n.target_id=u.uid AND n.read=0) AS unread
      FROM platform_friend f JOIN platform_user u ON u.id=CASE WHEN f.low=? THEN f.high ELSE f.low END
      LEFT JOIN friend_category_member fcm ON fcm.user_id=? AND fcm.friend_id=u.id
      WHERE f.low=? OR f.high=? ORDER BY f.accepted DESC,u.nickname`,user.id,user.id,user.id,user.id,user.id,user.id)
      .map(r=>({...userCard(r),accepted:Boolean(r.accepted),outgoing:Boolean(r.outgoing),unread:r.unread,categoryId:r.categoryId??null}));
    const categories=rows(db,'SELECT id,name,position FROM friend_category WHERE user_id=? ORDER BY position ASC,id ASC',user.id);
    return {friends,categories};
  }
  return db.transaction(()=>{
    if(route==='friends'&&['create-category','rename-category','delete-category'].includes(data?.action)){
      const cleanCatName=raw=>{
        const n=typeof raw==='string'?raw.trim():'';
        if(!n||Array.from(n).length>16||/[\p{Cc}]|(?![\u200D\uFE0E\uFE0F])\p{Cf}/u.test(n))fail(400,'分组名称须为 1–16 个字符。');
        return n;
      };
      if(data.action==='create-category'){
        const name=cleanCatName(data.name);
        if(one(db,'SELECT COUNT(*) AS n FROM friend_category WHERE user_id=?',user.id).n>=20)fail(409,'最多只能创建 20 个好友分组。');
        const pos=one(db,'SELECT COALESCE(MAX(position),0) AS p FROM friend_category WHERE user_id=?',user.id).p+1;
        const res=run(db,'INSERT OR IGNORE INTO friend_category(user_id,name,position,created_at) VALUES(?,?,?,?)',user.id,name,pos,Date.now());
        if(!res.changes)fail(409,'该分组名称已存在。');
        return {id:Number(res.lastInsertRowid),name};
      }
      const catId=Number(data.categoryId);
      if(!Number.isSafeInteger(catId)||catId<1)fail(400,'分组编号无效。');
      if(data.action==='rename-category'){
        const name=cleanCatName(data.name);
        if(!one(db,'SELECT 1 FROM friend_category WHERE id=? AND user_id=?',catId,user.id))fail(404,'分组不存在。');
        if(one(db,'SELECT 1 FROM friend_category WHERE user_id=? AND name=? AND id<>?',user.id,name,catId))fail(409,'该分组名称已存在。');
        run(db,'UPDATE friend_category SET name=? WHERE id=? AND user_id=?',name,catId,user.id);
        return {ok:true};
      }
      const del=run(db,'DELETE FROM friend_category WHERE id=? AND user_id=?',catId,user.id);
      if(!del.changes)fail(404,'分组不存在。');
      return {ok:true};
    }
    const peer=target(db,data?.uid??params.get('uid'));
    if(peer.id===user.id)fail(400,'请选择其他平台用户。');
    const [low,high]=[user.id,peer.id].sort();
    const relation=one(db,'SELECT * FROM platform_friend WHERE low=? AND high=?',low,high);
    const isBot=peer.uid===9178 && peer.qq==='bot9178';
    if(route==='friends'){
      if(data.action==='chat-bot'){
        if(!isBot)fail(403,'貂蝉账号暂不可用。');
        run(db,`INSERT INTO platform_friend(low,high,sender,accepted) VALUES(?,?,?,1)
          ON CONFLICT(low,high) DO UPDATE SET accepted=1`,low,high,user.id);
        return {ok:true};
      }
      if(data.action==='request'){
        if(relation&&!relation.accepted&&relation.sender!==user.id){
          run(db,'UPDATE platform_friend SET accepted=1 WHERE low=? AND high=?',low,high);
          pushNotification(db,peer.id,user.id,'friend_ok',user.uid??null,'');
        }else{
          const res=run(db,'INSERT OR IGNORE INTO platform_friend(low,high,sender) VALUES(?,?,?)',low,high,user.id);
          if(res.changes)pushNotification(db,peer.id,user.id,'friend_req',user.uid??null,'');
        }
      }else if(data.action==='accept'){
        if(!relation||relation.sender===user.id||relation.accepted)fail(409,'没有可接受的好友申请。');
        run(db,'UPDATE platform_friend SET accepted=1 WHERE low=? AND high=?',low,high);
        pushNotification(db,peer.id,user.id,'friend_ok',user.uid??null,'');
      }else if(data.action==='move-category'){
        if(!relation?.accepted)fail(403,'只有互为好友才可分组。');
        if(data.categoryId===null||data.categoryId===undefined||data.categoryId===''){
          run(db,'DELETE FROM friend_category_member WHERE user_id=? AND friend_id=?',user.id,peer.id);
        }else{
          const catId=Number(data.categoryId);
          if(!Number.isSafeInteger(catId)||catId<1)fail(400,'分组编号无效。');
          if(!one(db,'SELECT 1 FROM friend_category WHERE id=? AND user_id=?',catId,user.id))fail(404,'分组不存在。');
          run(db,'INSERT INTO friend_category_member(user_id,friend_id,category_id) VALUES(?,?,?) ON CONFLICT(user_id,friend_id) DO UPDATE SET category_id=excluded.category_id',user.id,peer.id,catId);
        }
      }else if(data.action==='remove'){
        if(isBot)run(db,'DELETE FROM bot_dm_pending WHERE sender=?',user.id);
        run(db,'DELETE FROM platform_friend WHERE low=? AND high=?',low,high);
        run(db,'DELETE FROM friend_category_member WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)',user.id,peer.id,peer.id,user.id);
      }else fail(400,'未知好友操作。');
      return {};
    }
    if(!relation?.accepted)fail(403,'只有互为好友方可私聊。');
    if(!data){
      const before=params.has('before')?Number(params.get('before')):Number.MAX_SAFE_INTEGER;
      if(!Number.isSafeInteger(before)||before<1)fail(400,'消息分页参数无效。');
      const messages=rows(db,`SELECT * FROM (SELECT id,body,posted,sender=? AS mine FROM platform_dm
        WHERE id<? AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) ORDER BY id DESC LIMIT 100) ORDER BY id`,
        user.id,before,user.id,peer.id,peer.id,user.id);
      if(params.get('read')==='1'&&!params.has('before'))
        run(db,"UPDATE user_notification SET read=1 WHERE recipient=? AND actor=? AND kind='dm' AND target_id=?",
          user.id,peer.id,peer.uid);
      return {messages};
    }
    const body=typeof data.body==='string'?data.body.trim():'';
    const text=chatText(body);
    if(!text.trim()||text.length>1000)fail(400,'私聊内容须为 1–1000 字。');
    if(isBot){
      const settings=JSON.parse(one(db,'SELECT settings FROM ai_bot_settings WHERE id=1')?.settings||'{}');
      const policy=JSON.parse(one(db,"SELECT extra FROM ib_item WHERE kind='policy'")?.extra||'{}');
      if(!process.env.DEEPSEEK_API_KEY?.trim()||process.env.DAQIAO_BOT_ENABLED==='0'||settings.chatMode==='off'||policy.noAI||policy.maintenance)
        fail(503,'貂蝉暂时离线，请稍后再试。');
      if(/\[\[(img|file):/.test(body))fail(400,'貂蝉私聊目前只支持文字和表情。');
      if(one(db,'SELECT COUNT(*) n FROM platform_dm WHERE sender=? AND recipient=? AND posted>?',user.id,peer.id,Date.now()-60000).n>=12)
        fail(429,'发给貂蝉的消息过于频繁，请稍后再试。');
    }
    const now=Date.now();
    if(one(db,'SELECT 1 FROM platform_dm WHERE sender=? AND posted>? LIMIT 1',user.id,now-1000))fail(429,'发送太快，请稍后重试。');
    run(db,'INSERT INTO platform_dm(sender,recipient,body,posted) VALUES(?,?,?,?)',user.id,peer.id,body,now);
    if(isBot)run(db,'INSERT OR REPLACE INTO bot_dm_pending(sender,msg) VALUES(?,last_insert_rowid())',user.id);
    else pushNotification(db,peer.id,user.id,'dm',user.uid??null,body);
    return {};
  });
}

export function publishedTeams(db){
  const entries=rows(db,`SELECT t.id,t.name,t.size,u.nickname,m.operator,m.user_id=t.captain AS captain
    FROM contest_team t
    JOIN platform_user leader ON leader.id=t.captain
    JOIN registration r ON r.token=COALESCE(leader.legacy_token,leader.id)
    JOIN contest_member m ON m.team_id=t.id
    JOIN platform_user u ON u.id=m.user_id
    WHERE r.status IN('pending','approved')
    ORDER BY t.id,captain DESC,u.uid`);
  const teams=new Map();
  for(const {id,name,size,nickname,operator,captain} of entries){
    const key='team-'+id;
    if(!teams.has(key))teams.set(key,{id:key,name,size,members:[]});
    teams.get(key).members.push({nickname,operator,captain:Boolean(captain)});
  }
  const legacy=rows(db,`SELECT r.id,r.nickname,r.qq,r.team,r.operator,r.teammate1,r.teammate2
    FROM registration r WHERE r.status IN('pending','approved') AND NOT EXISTS(
      SELECT 1 FROM platform_user u JOIN contest_member m ON m.user_id=u.id WHERE ${tokenOf}=r.token
    ) ORDER BY r.id`);
  for(const player of legacy){
    const key=legacyRosterKey(player);
    if(!teams.has(key)){
      teams.set(key,{id:'registration-'+player.id,name:'报名 #'+player.id,size:sizes.indexOf(player.team)+1||1,members:[]});
    }
    teams.get(key).members.push({nickname:player.nickname,operator:player.operator,captain:false});
  }
  return {teams:[...teams.values()]};
}

export function recruitmentApi(db,user,phase,data){
  const query=`SELECT t.id,t.name,t.size,u.uid,u.nickname,r.id AS playerId,m.operator,ad.published_at AS posted,
    (SELECT COUNT(*) FROM contest_member WHERE team_id=t.id) AS members
    FROM contest_team t JOIN platform_user u ON u.id=t.captain
    JOIN contest_member m ON m.user_id=t.captain
    JOIN registration r ON r.token=COALESCE(u.legacy_token,u.id)
    LEFT JOIN contest_recruitment ad ON ad.team_id=t.id
    WHERE t.size IN(2,3) AND r.status IN('pending','approved')`;
  const available=phase==='open'&&!didStart(db);
  const mine=one(db,query+' AND t.captain=?',user.id);
  if(data===null){
    const listings=available?rows(db,'SELECT * FROM ('+query+') WHERE posted IS NOT NULL AND members<size ORDER BY posted DESC,id DESC LIMIT 100'):[];
    return {available,mine:mine?{...mine,canPublish:available&&mine.members<mine.size}:null,listings};
  }
  if(!['publish','remove'].includes(data.action))fail(400,'未知招募操作。');
  return db.transaction(()=>{
    if(!mine)fail(403,'只有已报名双人或三人队的队长可以管理招募。');
    if(data.action==='remove'){
      run(db,'DELETE FROM contest_recruitment WHERE team_id=?',mine.id);
      return {};
    }
    if(!available||mine.members>=mine.size)fail(409,'报名已关闭或队伍已满。');
    run(db,'INSERT OR IGNORE INTO contest_recruitment(team_id,published_at) VALUES(?,?)',mine.id,Date.now());
    return {};
  });
}

function legacyRosterKey(row){
  const peers=[row.teammate1,row.teammate2].filter(Boolean);
  return peers.length?JSON.stringify([row.team,...[row.qq,...peers].sort()]):String(row.id);
}

export function cancelTeam(db,id,expectedIds,expectedUids){
  if(!Number.isSafeInteger(id)||id<1||!Array.isArray(expectedIds)||!Array.isArray(expectedUids)
    ||expectedIds.some(v=>!Number.isSafeInteger(v))||expectedUids.some(v=>!Number.isSafeInteger(v)))fail(400,'请选择要取消的队伍。');
  const equal=(a,b)=>JSON.stringify([...a].sort((x,y)=>x-y))===JSON.stringify([...b].sort((x,y)=>x-y));
  return db.transaction(()=>{
    if(didStart(db))fail(409,'赛事已开赛，无法取消队伍。');
    const row=one(db,`SELECT r.*,t.id AS teamId,t.captain,u.id AS userId
      FROM registration r LEFT JOIN platform_user u ON ${tokenOf}=r.token
      LEFT JOIN contest_member m ON m.user_id=u.id LEFT JOIN contest_team t ON t.id=m.team_id
      WHERE r.id=? AND r.status<>'cancelled'`,id);
    if(!row)fail(404,'报名不存在或已经取消。');
    if(row.teamId&&row.captain!==row.userId)fail(409,'请从队长报名卡片取消队伍。');
    const members=row.teamId?memberList(db,row.teamId):[];
    const registrations=row.teamId?[row]:rows(db,`SELECT r.* FROM registration r
      WHERE r.status<>'cancelled' AND NOT EXISTS(SELECT 1 FROM contest_member m JOIN platform_user u ON u.id=m.user_id WHERE ${tokenOf}=r.token)`)
      .filter(r=>legacyRosterKey(r)===legacyRosterKey(row));
    const uids=members.filter(m=>m.id!==row.captain).map(m=>m.uid);
    if(!equal(registrations.map(r=>r.id),expectedIds)||!equal(uids,expectedUids))fail(409,'队伍名单已有变化，请刷新后重新确认。');
    const tokens=new Set([...registrations.map(r=>r.token),...members.map(m=>m.token)]);
    for(const token of tokens){
      run(db,"UPDATE registration SET status='cancelled',teammate1='',teammate2='' WHERE token=?",token);
    }
    if(row.teamId)run(db,'DELETE FROM contest_team WHERE id=?',row.teamId);
    return {members:tokens.size};
  });
}

function cancellationEligible(db,user,team,own){
  return own&&own.status!=='rejected'&&canEnter(db,user)&&(
    team ? team.captain===user.id&&memberList(db,team.id).length===1
      : own.team==='单人'&&!own.teammate1&&!own.teammate2
  );
}

export function cancelSignup(db,user,phase,id){
  open(db,phase);
  const own=registration(db,user.token);
  if(!own||own.id!==id)fail(404,'找不到你的当前报名。');
  if(!cancellationEligible(db,user,current(db,user.id),own))
    fail(409,'已有其他队员的队伍，请联系主办取消。');
  return cancelTeam(db,own.id,[own.id],[]);
}

// 同一事务内校验原题、恢复队伍并确认稿件。
export function proxySubmit(db,data){
  const field=(key,max,required=false)=>{
    const value=typeof data[key]==='string'?data[key].trim():'';
    if((required&&!value)||value.length>max)fail(400,'请检查武将名、血量、技能和各字段长度。');
    return value;
  };
  const values=[field('generalName',60,true),field('hp',30,true),field('title',60),field('skill',20000,true),field('faq',20000),field('designIdea',20000)];
  const a=one(db,`SELECT a.*,p.team_id,p.team_name,p.match_id,p.withdrawn_round,u.id AS userId,u.uid,r.operator,r.status,
    f.player AS forfeited FROM assignment a JOIN game_round g ON g.id=a.round
    JOIN review_round rr ON rr.id=a.round JOIN game_player p ON p.token=a.player AND p.match_id=g.match_id
    JOIN platform_user u ON ${tokenOf}=p.token JOIN registration r ON r.token=p.token
    LEFT JOIN submission_forfeit f ON f.player=p.token AND f.round=a.round
    WHERE a.code=? AND a.round=? AND a.confirmed=0 AND g.phase IN ('submission','review')
    AND p.down_round IS NULL AND p.eliminated_round IS NULL
    AND NOT EXISTS(SELECT 1 FROM score WHERE code=a.code)`,field('code',128,true),Number(data.round));
  if(!a||a.prompt!==data.prompt||a.uid!==data.uid||Boolean(a.forfeited)!==data.restore||
    (a.skill??'')!==data.previousSkill)fail(409,'稿件、选手或轮次状态已变化，请刷新后核对。');
  if(a.forfeited){
    if(a.withdrawn_round!==a.round||a.status!=='cancelled'||current(db,a.userId)||!a.team_name)
      fail(409,'弃权状态或原队伍异常，无法自动恢复。');
    if(one(db,`SELECT 1 FROM assignment WHERE player=? AND round=? AND code<>? AND (confirmed=0 OR skill IS NULL)`,a.player,a.round,a.code))
      fail(409,'该选手还有其他未交题目，无法仅凭这一稿恢复。');
    restoreContestMember(db,a);
  }else if(a.withdrawn_round!=null||a.status!=='approved')fail(409,'选手不在赛。');
  run(db,`UPDATE assignment SET general_name=?,hp=?,title=?,skill=?,faq=?,design_idea=?,confirmed=1 WHERE code=?`,...values,a.code);
  return {restored:Boolean(a.forfeited)};
}

// 调用方先核对弃权原因，并在同一事务内恢复队籍与报名。
export function restoreContestMember(db,a){
  let team=one(db,'SELECT * FROM contest_team WHERE name_key=?',a.team_name.toLowerCase());
  const peers=rows(db,`SELECT m.team_id FROM game_player p JOIN platform_user u ON ${tokenOf}=p.token
    JOIN contest_member m ON m.user_id=u.id WHERE p.match_id=? AND p.team_id=?`,a.match_id,a.team_id);
  if(peers.some(m=>m.team_id!==team?.id))fail(409,'原队友已变更队伍。');
  if(team){
    const members=memberList(db,team.id);
    if(!peers.length||members.length!==peers.length||members.length>=3||members.some(m=>m.operator===a.operator))
      fail(409,'队伍成员、人数或干员冲突。');
    team.size=members.length+1;
    run(db,'UPDATE contest_team SET size=?,matching=0 WHERE id=?',team.size,team.id);
  }else{
    run(db,'INSERT INTO contest_team(captain,name,name_key,size,matching) VALUES(?,?,?,1,0)',a.userId,a.team_name,a.team_name.toLowerCase());
    team=one(db,'SELECT id,size FROM contest_team WHERE captain=?',a.userId);
  }
  run(db,'INSERT INTO contest_member(user_id,team_id,operator) VALUES(?,?,?)',a.userId,team.id,a.operator);
  run(db,"UPDATE registration SET status='approved' WHERE token=?",a.player);
  syncTeam(db,team);
  run(db,'DELETE FROM submission_forfeit WHERE player=? AND round=?',a.player,a.round);
  run(db,'UPDATE game_player SET withdrawn_round=NULL WHERE token=?',a.player);
}
