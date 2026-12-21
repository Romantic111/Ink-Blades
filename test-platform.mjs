import {managedRoster,saveSignup} from './Ink & Blades-服务器/teams-social.mjs';
import {DatabaseSync} from 'node:sqlite';
import {allocateUid,backfillProfiles} from './Ink & Blades-服务器/platform.mjs';
import {operatorMoves} from './Ink & Blades-服务器/field-actions.mjs';
import {BOT_ID,startDaqiaoBot} from './Ink & Blades-服务器/ai-bot.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {Script} from 'node:vm';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'sjd-platform-'));
const legacy='A'.repeat(32);
const child=spawn(process.execPath,['Ink & Blades-服务器/server.mjs'],{env:{...process.env,DEEPSEEK_API_KEY:'',TRID_DATA:dir,TRID_PORT:'18769'},stdio:['ignore','pipe','inherit']});
let db;
try{
await new Promise((ok,err)=>{const timer=setTimeout(()=>err(Error('startup timeout')),7000);child.once('exit',code=>{clearTimeout(timer);err(Error(String(code)));});child.stdout.on('data',data=>{if(String(data).includes('Local origin ready')){clearTimeout(timer);ok();}});});
let fixtureIP=1;
async function request(path,{data,cookie,status=200,csrf=true}={}){
  const headers={'X-Forwarded-For':'192.0.2.'+(fixtureIP++)};
  if(cookie)headers.Cookie=cookie;
  if(data){headers['Content-Type']='application/json';if(csrf)headers['X-SJD-Request']='1';}
  const response=await fetch('http://127.0.0.1:18769'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined});
  const json=await response.json();
  assert.equal(response.status,status,JSON.stringify(json));
  return {json,set:response.headers.get('set-cookie')};
}
const p='/api/platform/';
const alice={qq:'12345678',password:'test-password-42',nickname:'选手A',remember:true};
const bob={qq:'12345679',password:'test-password-43',nickname:'评委B'};
const admin={qq:'12345677',password:'admin-password-44',nickname:'主办C'};
const u=(await request(p+'register',{data:alice})).set;
assert.match(u,/Secure; HttpOnly; SameSite=Strict; Max-Age=2592000/);
const cookie=u.split(';')[0];
const b=(await request(p+'register',{data:bob})).set.split(';')[0];
const organizer=(await request(p+'register',{data:admin})).set.split(';')[0];
await request(p+'register',{data:{...alice,qq:'12345674',nickname:'选手Ａ'},status:409});
await request(p+'register',{data:{...alice,nickname:'新名称'},status:409});
await request(p+'login',{data:{qq:alice.qq,password:'wrong-password'},status:401});
assert((await request(p+'login',{data:alice})).set);
await request(p+'register',{data:{...admin,legacy},status:400});
assert.notEqual((await request(p+'session',{cookie:organizer})).json.user.role,'admin');
{
  const bootstrap=new DatabaseSync(join(dir,'competition.sqlite'));
  bootstrap.prepare('UPDATE platform_user SET organizer=1 WHERE qq=?').run(admin.qq);
  bootstrap.close();
}
await request('/review/api/admin',{cookie,status:403});
await request(p+'grant-judge',{data:{qq:bob.qq},cookie,status:403});
await request(p+'grant-judge',{data:{qq:bob.qq},cookie:organizer});
assert.equal((await request('/review/api/me',{cookie:b})).json.role,'judge');
assert.equal((await request('/review/api/me',{cookie:organizer})).json.role,'admin');
await request(p+'chat',{status:401});
await request(p+'chat',{data:{body:'测试'},cookie,status:403,csrf:false});
await request(p+'chat',{data:{body:'第一个消息'},cookie});
await request(p+'chat',{data:{body:'太快'},cookie,status:429});
const chat=(await request(p+'chat',{cookie:b})).json.messages;
assert.equal(chat[0].nickname,alice.nickname);
assert.equal(chat[0].body,'第一个消息');
assert(!JSON.stringify(chat).includes(alice.qq));
const phase=(await request('/api/registration',{cookie})).json.phase;
if(phase==='open'){
  await request('/api/registration',{data:{team:'双人',operator:'威龙',teammate1:alice.qq},cookie,status:400});
  await request('/api/registration',{data:{team:'单人',operator:'威龙',teamName:'测试队伍'},cookie});
  assert.equal((await request('/api/registration',{cookie})).json.registration.status,'approved');
} else await request('/api/registration',{data:{team:'单人',operator:'威龙'},cookie,status:409});

const community='/api/community/';
const member=(await request(p+'session',{cookie})).json.user;
if(phase==='open'){
  const captain=(await request('/api/registration',{cookie})).json.registration;
  assert.equal((await request('/review/api/me',{cookie})).json.role,'player');
  await request('/api/registration',{cookie,data:{team:'三人',operator:'骇爪',teamName:'测试三人队',matching:false}});
  assert.equal((await request('/api/registration',{cookie})).json.registration.status,'approved');
  const users=[];
  for(let i=0;i<5;i++){
    const data={qq:String(72818900+i),nickname:'组队'+i,password:'password-test-77'};
    const c=(await request(p+'register',{data})).set.split(';')[0];
    const {uid}= (await request(p+'session',{cookie:c})).json.user;
    users.push({cookie:c,uid});
  }
  const [friend, teammate,...queued]=users;
  await request(community+'recruitment',{status:401});
  await request(community+'recruitment',{cookie:friend.cookie,data:{action:'publish'},status:403});
  await request(community+'recruitment',{cookie,data:{action:'publish'}});
  const list=()=>request(community+'recruitment',{cookie:friend.cookie}).then(r=>r.json.listings);
  const entry=(await list())[0];
  assert.equal(entry.uid,member.uid);
  assert.equal(entry.playerId,captain.id);
  assert.equal(entry.operator,'骇爪');
  assert.deepEqual([entry.members,entry.size-entry.members],[1,2]);
  assert(!('qq' in entry));
  await request('/api/registration',{cookie:friend.cookie,data:{team:'单人',operator:'蜂医',teamName:'测试转队单人'}});
  const solo=(await request('/api/registration',{cookie:friend.cookie})).json;
  assert.equal(solo.canCancel,true);
  assert.equal(solo.registration.status,'approved');
  await request(community+'team',{cookie,data:{action:'invite',uids:[friend.uid]},status:409});
  await request('/api/registration',{cookie:friend.cookie,data:{action:'cancel',id:captain.id},status:404});
  await request('/api/registration',{cookie:friend.cookie,data:{action:'cancel',id:solo.registration.id}});
  assert.equal((await request('/api/registration',{cookie:friend.cookie})).json.registration,null);
  assert.equal((await request(community+'team',{cookie:friend.cookie})).json.team,null);
  await request(community+'team',{cookie,data:{action:'invite',uids:[friend.uid,teammate.uid]}});
  const {invitations}= (await request(community+'team',{cookie:friend.cookie})).json;
  assert.equal(invitations.length,1);
  const teamId=invitations[0].id;
  await request(community+'team',{cookie:friend.cookie,data:{action:'accept',team:teamId,operator:'骇爪'},status:409});
  await request(community+'team',{cookie:friend.cookie,data:{action:'accept',team:teamId,operator:'蜂医'}});
  const act=(c,action,uid,status=200)=>request(community+'team',{cookie:c,data:{action,team:teamId,uid},status});
  await act(cookie,'leave',undefined,409);
  await act(friend.cookie,'transfer',member.uid,403);
  await act(cookie,'transfer',teammate.uid,400);
  await act(cookie,'transfer',friend.uid);
  assert.equal((await list())[0].uid,friend.uid);
  assert.equal((await request('/api/registration',{cookie:friend.cookie})).json.registration.status,'approved');
  await act(cookie,'transfer',friend.uid,403);
  await act(friend.cookie,'transfer',member.uid);
  await act(friend.cookie,'leave');
  assert.equal((await request('/api/registration',{cookie:friend.cookie})).json.registration,null);
  await request(community+'team',{cookie,data:{action:'invite',uids:[friend.uid]}});
  await request(community+'team',{cookie:friend.cookie,data:{action:'accept',team:teamId,operator:'蜂医'}});

  const partial=(await list())[0];
  assert.deepEqual([partial.members,partial.size-partial.members],[2,1]);
  await request(community+'team',{cookie,data:{action:'remove',uid:friend.uid}});
  await request('/api/registration',{cookie,data:{team:'双人',operator:'骇爪',teamName:'测试三人队',matching:false}});
  const duo=(await list())[0];
  assert.deepEqual([duo.members,duo.size-duo.members],[1,1]);
  await request('/api/registration',{cookie,data:{team:'三人',operator:'骇爪',teamName:'测试三人队',matching:false}});
  const adminMember={teamId,uid:teammate.uid,operator:'乌鲁鲁'};
  await request('/review/api/organizerAddMember',{cookie,data:adminMember,status:403});
  await request('/review/api/organizerAddMember',{cookie:organizer,data:{...adminMember,operator:'骇爪'},status:409});
  await request(community+'team',{cookie,data:{action:'invite',uids:[friend.uid]}});
  await request(community+'team',{cookie:friend.cookie,data:{action:'accept',team:teamId,operator:'蜂医'}});
  await request('/review/api/organizerAddMember',{cookie:organizer,data:adminMember});
  await request('/review/api/organizerAddMember',{cookie:organizer,data:adminMember,status:409});
  assert.equal((await list()).length,0);
  await request(community+'recruitment',{cookie,data:{action:'remove'}});
  assert.equal((await request(community+'team',{cookie})).json.team.members.length,3);
  const {registrations}= (await request('/review/api/registrations',{cookie:organizer})).json;
  const captainRow=registrations.find(r=>r.id===captain.id);
  assert.equal(captainRow.teamName,'测试三人队');
  assert.equal(JSON.parse(captainRow.members).length,2);
  assert.equal((await request('/api/registration',{cookie:friend.cookie})).json.registration.status,'approved');
  for(const [index,u] of queued.entries()){
    await request('/api/registration',{cookie:u.cookie,data:{team:'三人',operator:['威龙','蜂医','乌鲁鲁'][index],teamName:'随机测试'+index}});
  }
  assert.equal((await request(community+'team',{cookie:queued[0].cookie})).json.team.members.length,3);
  await request(community+'messages',{cookie,data:{uid:friend.uid,body:'不是好友'},status:403});
  await request(community+'friends',{cookie,data:{action:'request',uid:friend.uid}});
  await request(community+'friends',{cookie:friend.cookie,data:{action:'accept',uid:member.uid}});
  await request(community+'messages',{cookie,data:{uid:friend.uid,body:'这是私聊测试'}});
  assert.equal((await request(community+'friends',{cookie:friend.cookie})).json.friends.find(f=>f.uid===member.uid).unread,1);
  await request(community+'messages?read=1&uid='+member.uid,{cookie:friend.cookie});
  assert.equal((await request(community+'friends',{cookie:friend.cookie})).json.friends.find(f=>f.uid===member.uid).unread,0);
  const groups='/api/groups';
  const {id: groupId}=(await request(groups,{cookie,data:{name:'邀请测试',uids:[friend.uid,teammate.uid]}})).json;
  assert.equal((await request(groups,{cookie:friend.cookie})).json.groups.length,0);
  assert.equal((await request(groups+'/invitations',{cookie:friend.cookie})).json.invitations[0].id,groupId);
  await request(groups+'/invitations',{cookie:friend.cookie,data:{id:groupId,action:'accept'}});
  await request(groups+'/invitations',{cookie:teammate.cookie,data:{id:groupId,action:'decline'}});
  await request(groups+'/messages',{cookie,data:{id:groupId,body:'群聊未读测试'}});
  assert.equal((await request(groups,{cookie:friend.cookie})).json.groups[0].unread,1);
  assert.equal((await request(groups,{cookie:teammate.cookie})).json.groups.length,0);
  const groupMessages=await fetch('http://127.0.0.1:18769'+groups+'/messages?id='+groupId,
    {headers:{Cookie:friend.cookie,'X-SJD-Request':'1'}});
  assert.equal(groupMessages.status,200);
  assert.equal((await request(groups,{cookie:friend.cookie})).json.groups[0].unread,0);
  assert.equal((await request(community+'messages?uid='+member.uid,{cookie:friend.cookie})).json.messages[0].body,'这是私聊测试');
  await request(community+'messages?uid='+member.uid,{cookie:teammate.cookie,status:403});
  const profile=(await request(community+'profile?uid='+friend.uid,{cookie})).json.profile;
  assert.equal(profile.uid,friend.uid);
  assert(!('qq' in profile));
  const feed='/api/feed';
  const image="/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAGAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z";
  const pic=async(id,kind,cookie,status)=>{
    const result=await fetch('http://127.0.0.1:18769'+feed+'/image?kind='+kind+'&id='+id,{headers:cookie?{Cookie:cookie}:{}});
    assert.equal(result.status,status);
    if(status===200){
      assert.equal(result.headers.get('content-type'),'image/jpeg');
      assert.equal(Buffer.from(await result.arrayBuffer()).toString('base64'),image);
    }
  };
  await request(feed,{data:{scope:'blog',body:'guest'},status:401});
  await request(feed,{cookie,data:{scope:'blog',body:'csrf'},csrf:false,status:403});
  await request(feed,{cookie,data:{scope:'blog',body:'invalid',image:'YmFk'},status:400});
  const privatePost=(await request(feed,{cookie,data:{scope:'friends',body:'朋友圈测试',image}})).json.id;
  const blogPost=(await request(feed,{cookie:friend.cookie,data:{scope:'blog',body:'公开博客',image}})).json.id;
  assert.equal(typeof blogPost,'number');
  assert.equal(typeof privatePost,'number');
  assert.equal((await request(feed)).json.posts[0].id,blogPost);
  assert.equal((await request(feed+'?scope=friends',{cookie:friend.cookie})).json.posts[0].id,privatePost);
  assert.equal((await request(feed+'?scope=friends',{cookie:teammate.cookie})).json.posts.length,0);
  await request(feed+'?scope=friends',{status:401});
  await pic(privatePost,'post',friend.cookie,200);
  await pic(privatePost,'post',teammate.cookie,404);
  await pic(privatePost,'post',null,404);
  await pic(blogPost,'post',null,200);
  assert.equal((await request(feed+'/like',{cookie:friend.cookie,data:{id:privatePost,liked:true}})).json.likes,1);
  assert.equal((await request(feed+'/like',{cookie:friend.cookie,data:{id:privatePost,liked:true}})).json.likes,1);
  await request(feed+'/like',{cookie:teammate.cookie,data:{id:privatePost,liked:true},status:404});
  await request(feed+'/comments',{cookie:friend.cookie,data:{id:privatePost,body:'图片评论',image}});
  const comment=(await request(feed+'/comments?id='+privatePost,{cookie})).json.comments[0];
  assert.equal(comment.body,'图片评论');
  await pic(comment.id,'comment',cookie,200);
  await pic(comment.id,'comment',null,404);
  await request(feed+'/remove',{cookie:friend.cookie,data:{id:privatePost},status:403});
  await request(community+'friends',{cookie,data:{action:'remove',uid:friend.uid}});
  await pic(privatePost,'post',friend.cookie,404);
  await pic(comment.id,'comment',friend.cookie,404);
  await request(feed+'/comments?id='+privatePost,{cookie:friend.cookie,status:404});
  await request(feed+'/remove',{cookie,data:{id:privatePost}});
  await pic(comment.id,'comment',cookie,404);
  console.log('PASS public blogs, friends-only posts/comments/images, likes, deleting content and revoking former-friend access.');
  await request(community+'messages?uid='+friend.uid,{cookie,status:403});
}

assert.equal(member.xp,5);
assert.equal(member.level,1);
assert(member.uid>=1000&&member.uid<=9999&&member.uid!==8888);
const neighborData={qq:'22345671',password:'team-password-555',nickname:'阴雨天'};
const special=(await request(p+'register',{data:neighborData})).set.split(';')[0];
const specialProfile=(await request(p+'session',{cookie:special})).json.user;
assert.equal(specialProfile.uid,8888);
assert.equal(specialProfile.level,99);
assert.equal(chat[0].uid,member.uid);
assert.equal(chat[0].level,1);
const avatar='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/BFsAAAAASUVORK5CYII=';
await request(p+'avatar',{data:{avatar},cookie});
assert((await request(p+'session',{cookie})).json.user.hasAvatar);
assert((await request(p+'chat',{cookie:b})).json.messages[0].hasAvatar);
const avatarResponse=await fetch('http://127.0.0.1:18769'+p+'avatar/'+member.uid,{headers:{Cookie:b}});
assert.equal(avatarResponse.headers.get('content-type'),'image/png');
assert.equal(Buffer.from(await avatarResponse.arrayBuffer()).toString('base64'),avatar);
const full=new Set(Array.from({length:9000},(_,i)=>1000+i));
assert(allocateUid(full)>=10000);
db=new DatabaseSync(join(dir,'competition.sqlite'));
db.prepare("INSERT INTO platform_user(id,qq,nickname,nickname_key,password_hash) VALUES('old','99990001','旧选手','旧选手','unused')").run();
backfillProfiles(db);
assert(db.prepare("SELECT uid FROM platform_user WHERE id='old'").get().uid>=1000);
{
  const adapter={
    prepare(query){const q=db.prepare(query);return{bind(...args){return{
      first:()=>q.get(...args),all:()=>({results:q.all(...args)}),run:()=>({meta:q.run(...args)})
    };}};},
    transaction:callback=>callback(),
  };
  db.exec('SAVEPOINT signup_test');
  try{
    const user=db.prepare("SELECT *,id AS token FROM platform_user WHERE id='old'").get();
    assert.equal(saveSignup(adapter,user,'open',{team:'单人',operator:'威龙'}).registration.status,'approved');
    assert.equal(db.prepare("SELECT role FROM account WHERE token='old'").get().role,'player');
  }finally{
    db.exec('ROLLBACK TO signup_test');
    db.exec('RELEASE signup_test');
  }
}
if(phase==='open'){
  const adapter={prepare(query){const q=db.prepare(query);return{bind(...args){return{
    first:()=>q.get(...args),all:()=>({results:q.all(...args)}),run:()=>({meta:q.run(...args)})
  };}};}};
  const captainOnly=db.prepare("SELECT token FROM registration WHERE nickname='选手A'").get().token;
  assert.equal(db.prepare("SELECT count(*) n FROM registration WHERE nickname IN('组队0','组队1') AND status<>'cancelled'").get().n,0);
  const roster=managedRoster(adapter,[{token:captainOnly}]);
  assert.equal(roster.groups[0].length,3);
  assert.equal(roster.legacy.length,0);
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const statement of roster.statements)statement.run();
    assert.equal(db.prepare("SELECT count(*) n FROM registration WHERE nickname IN('组队0','组队1') AND status='approved'").get().n,2);
  }finally{db.exec('ROLLBACK');}
  const row=(await request('/review/api/registrations',{cookie:organizer})).json.registrations.find(r=>r.nickname==='选手A');
  const payload={id:row.id,ids:[row.id],uids:JSON.parse(row.members).map(m=>m.uid)};
  await request('/review/api/cancelContestTeam',{cookie,data:payload,status:403});
  await request('/review/api/cancelContestTeam',{cookie:organizer,data:{...payload,uids:[]},status:409});
  assert.equal((await request('/review/api/cancelContestTeam',{cookie:organizer,data:payload})).json.members,3);
  assert.equal((await request(community+'team',{cookie})).json.team,null);
  assert.equal((await request('/api/registration',{cookie})).json.registration,null);
  await request('/api/registration',{cookie,data:{team:'单人',operator:'威龙',teamName:'重新报名测试'}});
  assert.equal((await request('/api/registration',{cookie})).json.registration.status,'pending');
  console.log('PASS approved signup edits, two UID invites, three-player queue, captain-only enrollment, friend requests, private messages and QQ privacy.');
}


const review='/review/api/';
const fixtures=[
  ['w','威龙','A','G7'],['down','蜂医','B','G7'],['helper','骇爪','B','F7'],
  ['u','乌鲁鲁','C','H7'],['opp','蜂医','D','H7'],['med','蜂医','E','G6']
];
const accounts={};
for(const [name,operator,team,cell] of fixtures){
  const q=String(22345680+Object.keys(accounts).length);
  const login=(await request(p+'register',{data:{qq:q,password:'fixture-1256',nickname:name}})).set.split(';')[0];
  accounts[name]=login;
  const {id}=db.prepare('SELECT id FROM platform_user WHERE qq=?').get(q);
  db.prepare("INSERT INTO account VALUES(?,'player',?)").run(id,name);
  db.prepare("INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at) VALUES(?,?,?,'单人',?,'','','accepted','')").run(id,name,q,operator);
  db.prepare('INSERT INTO game_player(token,team_id,cell,cash) VALUES(?,?,?,10)').run(id,team,cell);
}
await request(review+'saveQuestionBank',{cookie:organizer,data:{紫:Array.from({length:30},(_,i)=>'题目 '+i).join('\n'),金:'',红:'',minimum:1,maximum:2}});
db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(1,0,'move',2,1,2)");
const token=name=>db.prepare('SELECT id FROM platform_user WHERE nickname=?').get(name).id;
db.prepare("INSERT INTO game_move VALUES(1,?,'G7')").run(token('w'));
const status=name=>request(review+'gameStatus',{cookie:accounts[name]}).then(r=>r.json);
const adminAction=(route,round)=>request(review+route,{cookie:organizer,data:{round,match:1}});
const toolsApi=async (cookie,op,data={},status=200)=>(await request('/api/tools',{cookie,data:{op,...data},status})).json;
await toolsApi(b,'manage',{match:1},403);
await toolsApi(cookie,'queue',{},403);
const judgeUid=(await request(p+'session',{cookie:b})).json.user.uid;
const approveEvent=async(args)=>{
 const requestId=(await toolsApi(organizer,'create',{format:'general',panel:[judgeUid],...args})).requests[0].id;
 await toolsApi(organizer,'decide',{request:requestId,approve:true});
 return toolsApi(organizer,'events');
};
{
const hub=(c,action,args={},status=200)=>toolsApi(c,'hub',{action,...args},status);
const draft=await hub(cookie,'draft',{title:'旧版',body:'私密'});
assert(!(await hub(b,'list')).cards.some(x=>x.id===draft.id));
await hub(b,'versions',{target:draft.id},403);
await hub(cookie,'work',{target:draft.id,title:'新版',body:'设计',updated:draft.updated});
assert.equal((await hub(cookie,'versions',{target:draft.id})).versions[0].body,'私密');
await hub(cookie,'review',{target:draft.id,marks:[4,4,4,4]},403);
await hub(b,'review',{target:draft.id,marks:[4,4,4,4]});
await hub(cookie,'policy',{},403);
await hub(cookie,'ops',{},403);
assert((await hub(organizer,'ops')).counts.active>0);
await hub(cookie,'poll',{title:'投票',body:'甲\n乙'});
const poll=(await hub(b,'list')).cards.find(x=>x.kind==='poll');
await hub(b,'vote',{target:poll.id,title:'甲'});
await hub(b,'vote',{target:poll.id,title:'乙'});
assert.equal((await hub(cookie,'list')).cards.filter(x=>x.kind==='vote').length,1);
const judgeId=(await hub(b,'list')).uid;
const openArgs={title:'公开赛',format:'single',rules:'测试',deadline:Date.now()+120000,max:10};
await toolsApi(organizer,'create',{...openArgs,mode:'团队赛'},400);
await toolsApi(organizer,'create',{...openArgs,roster:'甲 1001'},400);
const pending=await toolsApi(cookie,'create',openArgs);
assert.equal(pending.list.length,0);
const req=pending.requests[0].id;
await toolsApi(cookie,'decide',{request:req,approve:true},403);
await toolsApi(organizer,'decide',{request:req,approve:false,reason:'补充规则'});
assert.equal((await toolsApi(cookie,'events')).requests[0].reason,'补充规则');
await toolsApi(cookie,'create',{...openArgs,retry:req});
await toolsApi(organizer,'decide',{request:req,approve:true});
await toolsApi(organizer,'decide',{request:req,approve:true},409);
const openId=(await toolsApi(cookie,'events')).event.id;
const playerUid=(await hub(cookie,'list')).uid;
await toolsApi(b,'setPanel',{event:openId,panel:[playerUid]},403);
await toolsApi(cookie,'setPanel',{event:openId,panel:[playerUid]});
await toolsApi(cookie,'enter',{event:openId,design:{skills:['技能']}},403);
await toolsApi(b,'enter',{event:openId,design:{skills:['甲','乙']}},400);
const single=await toolsApi(b,'enter',{event:openId,design:{skills:['技能'],name:'隐藏',idea:'思路'}});
assert.equal(single.design.name,'');
const hidden=(await toolsApi(cookie,'events',{event:openId})).entries[0];
assert.equal(hidden.uid,undefined);
assert(!hidden.body.includes('思路'));
await toolsApi(cookie,'setPanel',{event:openId,panel:[judgeId]},409);
db.prepare('UPDATE custom_event SET deadline=1 WHERE id=?').run(openId);
assert.equal((await toolsApi(b,'events',{event:openId})).entries.length,0);
await toolsApi(b,'enter',{event:openId,body:'过期投稿'},403);
const next=await approveEvent({title:'加权赛',dimensions:'创意 10 60\n平衡 5 40',rules:'测试',deadline:Date.now()+120000,max:100});
const event=next.event.id;
await toolsApi(cookie,'enter',{event,design:{skills:['甲']}},400);
const design={name:'武将',hp:'3/4',skills:['甲','乙'],title:'称号',idea:'思路',faq:'问答'};
assert.deepEqual((await toolsApi(cookie,'enter',{event,design})).design,design);
await toolsApi(b,'enter',{event,design},403);
const entry=(await toolsApi(organizer,'events',{event})).entries[0].id;
await toolsApi(organizer,'assign',{event,entry,judges:String(judgeId)});
db.prepare('UPDATE custom_event SET deadline=1 WHERE id=?').run(event);
await toolsApi(b,'grade',{event,entry,marks:[10,6],comment:''},400);
await toolsApi(b,'grade',{event,entry,marks:[10,2],comment:''});
assert.equal((await toolsApi(organizer,'release',{event})).entries[0].score,76);
for(let i=0;i<2;i++)await toolsApi(organizer,'award',{event,label:'测试冠军',top:1,xp:0});
assert.equal(db.prepare('SELECT count(*) n FROM user_medal WHERE code=?').get('custom-'+event).n,1);
db.prepare('DELETE FROM user_medal WHERE code=?').run('custom-'+event);
console.log('PASS 草稿隔离、历史版本、自评限制、投票防重、权限、加权评分和发奖。');
}
const custom=await approveEvent({title:'独立赛事',rules:'匿名设计',deadline:Date.now()+120000,max:10});
const event=custom.event.id;
await toolsApi(cookie,'enter',{event,design:{name:'测试设计',hp:'4',skills:['技能一','技能二']}});
assert((await toolsApi(cookie,'mySubmissions')).items.some(row=>row.title==='独立赛事'&&row.body.includes('技能二')));
assert(!(await toolsApi(b,'mySubmissions',{uid:1})).items.some(row=>row.title==='独立赛事'));
assert.equal((await toolsApi(b,'events',{event})).entries.length,0);
db.prepare('UPDATE custom_event SET deadline=1 WHERE id=?').run(event);
const entry=(await toolsApi(b,'events',{event})).entries[0];
assert(!entry.nickname);
await toolsApi(b,'grade',{event,entry:entry.id,points:11,comment:''},400);
await toolsApi(b,'grade',{event,entry:entry.id,points:8,comment:'不错'});
assert.equal((await toolsApi(organizer,'release',{event})).entries[0].score,8);
await toolsApi(cookie,'enter',{event,body:'替换'},409);
const keys=['custom:'+entry.id];
await toolsApi(cookie,'archiveDesigns',{keys},403);
const preview=await toolsApi(organizer,'archiveDesigns',{keys});
assert.equal(preview.rows[0].score,8);
const season=preview.seasons[0].id;
const archiveKeys=keys=>toolsApi(organizer,'archiveDesigns',{keys,season,save:true});
assert.equal((await archiveKeys(keys)).added,1);
assert.equal((await archiveKeys(keys)).added,0);
assert.equal(db.prepare('SELECT award_title FROM contest_archive_entry WHERE source_key=?').get(keys[0]).award_title,'独立赛事');
assert.ok(db.prepare('SELECT author_uid FROM contest_archive_entry WHERE source_key=?').get(keys[0]).author_uid);
const designFields={generalName:'测试武将',hp:'4',skill:'技能'};
async function settle(round,entries,heart=[]){
  if(round===1){
    await status('w');
    const beforeReminder=await toolsApi(organizer,'manage',{match:1});
    assert(beforeReminder.pending.length>0);
    assert.deepEqual(beforeReminder.reminderOverview.map(row=>row.match),[1,2,3,4,5]);
    const targets=beforeReminder.reminderOverview.filter(row=>row.names.length).map(({round,names})=>({round,names}));
    await toolsApi(organizer,'remindAll',{match:1,targets:[]},409);
    await toolsApi(organizer,'remindAll',{match:1,targets});
    await toolsApi(organizer,'remindAll',{match:1,targets},409);
    await toolsApi(organizer,'remind',{match:1,round},409);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM system_notification WHERE title='三角D · 投稿提醒'").get().n,beforeReminder.pending.length);
  }
  for(const [name,base,spirit] of entries){
    const current=await status(name);
    assert(current.questions.some(question=>question.kind==='normal'), name+' needs submission');
    await request(review+'submit',{cookie:accounts[name],data:{...designFields,round,kind:'normal',prompt:current.questions.find(question=>question.kind==='normal').prompt}});
    assert(db.prepare('SELECT code FROM assignment WHERE round=? AND player=?').get(round,token(name)));
  }
  await adminAction('lock',round);
  for(const [name,base,spirit] of entries){
    const {code}=db.prepare('SELECT code FROM assignment WHERE round=? AND player=?').get(round,token(name));
    await request(review+'score',{cookie:b,data:{code,decision:'qualified',base,spirit,comment:'测试评语'}});
    if(heart.includes(name))await request(review+'gameHeartMark',{cookie:organizer,data:{code,eligible:true}});
  }
  await adminAction('gameSettle',round);
}
const fundsPlayer=db.prepare("SELECT id uid FROM registration WHERE nickname='w'").get();
const adjustment={...fundsPlayer,round:1,match:1,balance:10,delta:5,reason:'测试'};
await toolsApi(organizer,'adjust',adjustment);
await toolsApi(organizer,'adjust',adjustment,409);
await toolsApi(organizer,'adjust',{...adjustment,balance:15,delta:-5});
await settle(1,[['w',5,2],['down',6,0],['u',7,0],['opp',6,0]]);
const played=await toolsApi(cookie,'watch',{round:1});
assert(played.players.length&&!played.players[0].token);
const preUndo=await toolsApi(organizer,'manage',{match:1});
assert(preUndo.judges[0].done>0&&preUndo.logs.length);
await toolsApi(cookie,'rollback',{round:1,target:1,match:1,reason:'测试'},403);
await toolsApi(organizer,'rollback',{round:1,target:1,match:1,reason:'测试'});
assert.equal((await status('down')).phase,'review');
assert.deepEqual((await status('helper')).clues,[]);
await adminAction('gameSettle',1);
assert((await status('down')).downed);
assert.equal((await status('w')).recon,null);
assert((await status('opp')).eliminated);
assert((await status('u')).cash>=105);
const helperR1=await status('helper');
assert.equal(helperR1.operator,'骇爪');
assert(['使用持恒技','含有“每局游戏限一次”，并与限定技做出区分','武将为西势力','含有置灰与高亮'].includes(helperR1.action.clue));
assert.deepEqual(helperR1.clues,[{round:1,roundIndex:1,clue:helperR1.action.clue}]);
assert.equal((await request(p+'session',{cookie:accounts.w})).json.user.xp,50);
await adminAction('gameNext',1);
assert.deepEqual((await status('helper')).clues,[{round:1,roundIndex:1,clue:helperR1.action.clue}]);
const intel=await status('w');
assert.equal(intel.reconRound,1);
assert(intel.recon.some(entry=>entry.cell==='G7'&&entry.name));
assert(intel.recon.every(entry=>entry.name && !entry.token && !entry.qq));
db.prepare('UPDATE game_recon SET intel=? WHERE player=? AND round=1').run(JSON.stringify(intel.recon.map(({cell,id})=>({cell,id}))),token('w'));
assert.deepEqual((await status('w')).recon,intel.recon);
assert((await status('med')).allowed.includes('I7'));
assert(!(await status('med')).allowed.includes('J7'));
assert(!operatorMoves('G6',['G6','H6','I7'],c=>({G6:['G6','H6'],H6:['G6','H6','I7'],I7:['H6','I7']})[c],'蜂医',true).includes('I7'));
await request(review+'gameMove',{cookie:accounts.helper,data:{round:2,cell:'G7'}});
await toolsApi(organizer,'rollback',{round:2,target:1,match:1,reason:'下一轮已开始'},409);
await request(review+'gameMove',{cookie:accounts.w,data:{round:2,cell:'F7'}});
db.exec('UPDATE game_round SET deadline=0 WHERE id=2');
const selectedCodes=db.prepare("SELECT code FROM assignment WHERE round=1 AND confirmed=1").all().map(r=>r.code);
assert.ok(selectedCodes.length);
assert.ok((await archiveKeys(selectedCodes)).added>0);
assert.equal((await archiveKeys(selectedCodes)).added,0);
await settle(2,[['helper',7,0]]);
const helperR2=await status('helper');
assert.equal(helperR2.clues.length,2);
assert.deepEqual(helperR2.clues.map(c=>c.round),[1,2]);
assert.equal(helperR2.clues[1].clue,helperR2.action.clue);
assert.equal(helperR2.clues[1].roundIndex,2);
// 模拟历史已结算轮次缺少 settlement_history 快照，验证可从 action_record 直接补回
const round1History=db.prepare('SELECT * FROM settlement_history WHERE round=1').get();
db.prepare('DELETE FROM settlement_history WHERE round=1').run();
try{
  assert.deepEqual((await status('helper')).clues.map(c=>c.round),[1,2]);
}finally{
  if(round1History){
    db.prepare('INSERT INTO settlement_history(round,before_state,after_state,report,created) VALUES(?,?,?,?,?)')
      .run(round1History.round,round1History.before_state,round1History.after_state,round1History.report,round1History.created);
  }
}
const target=(await status('helper')).rescueTargets[0].id;
await request(review+'gameRescue',{cookie:accounts.helper,data:{round:2,target}});
assert(!(await status('down')).downed);
assert(!(await status('helper')).rescueTargets.length);
assert((await status('helper')).scores.some(x=>x.base===7));
assert(!(await status('helper')).ledger.some(x=>x.reason==='首步题级奖励'));
assert(!(await status('helper')).searched.some(x=>x.cell==='G7'));
await request(review+'gameAppeal',{cookie:accounts.helper,data:{},status:404});
await request(review+'gameAppeals',{cookie:organizer,status:404});
await request(review+'gameResolveAppeal',{cookie:organizer,data:{},status:404});
db.prepare("INSERT INTO game_appeal(player,match_id,round,kind,body) VALUES(?,1,2,'评分','历史记录')").run(token('helper'));
const preRanking=(await request('/api/rankings')).json;
assert.equal(preRanking.published,false);
assert.equal(preRanking.live.limit,20);
assert(preRanking.live.prodigy.length>0&&preRanking.live.prodigy.length<=20);
assert(preRanking.live.teamSupplies.length>0&&preRanking.live.teamSupplies.length<=20);
assert(preRanking.live.wealth.length>0&&preRanking.live.wealth.length<=20);
assert.equal(preRanking.live.prodigy[0].totalScore,7);
assert.equal(preRanking.live.prodigy[0].rank,1);
assert.equal(preRanking.live.prodigy[0].design.skill,'技能');
assert.equal(preRanking.live.prodigy[0].design.reviews[0].comment,'测试评语');
assert.equal(preRanking.live.prodigy[0].design.reviews[0].base,7);
assert(!('judge' in preRanking.live.prodigy[0].design.reviews[0]));
assert(preRanking.live.teamSupplies[0].harvest>=preRanking.live.teamSupplies.at(-1).harvest);
assert(preRanking.live.wealth[0].harvest>=preRanking.live.wealth.at(-1).harvest);
await request(review+'gamePublish',{cookie:organizer,data:{},status:409});

db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(3,0,'move',2,1,2)");
db.prepare("INSERT INTO match_question VALUES(1,'E5',0,'E5 固定保险题','紫',5)").run();
db.prepare("UPDATE game_player SET cell='E5' WHERE token=?").run(token('helper'));
db.prepare("UPDATE game_player SET cell='G3' WHERE token=?").run(token('w'));
db.prepare("UPDATE game_player SET cell='F6' WHERE token=?").run(token('u'));
assert.equal((await status('helper')).questions.length,1);
assert.equal((await status('helper')).questions[0].prompt,'E5 固定保险题');
assert(!(await status('helper')).safes.some(q=>q.prompt==='E5 固定保险题'));
await request(review+'gameSwitch',{cookie:accounts.helper,data:{round:3}});
await request(review+'gameSwitch',{cookie:accounts.w,data:{round:3}});
const e5=(await status('helper')).questions;
assert.equal(e5.length,2);
assert.notEqual(e5[0].prompt,e5[1].prompt);
assert(!(await status('down')).questions.some(q=>q.kind==='switch'));
for(const name of ['helper','w']){
  for(const task of (await status(name)).questions){
    await request(review+'submit',{cookie:accounts[name],data:{...designFields,round:3,kind:task.kind,prompt:task.prompt}});
  }
}
const redCode=db.prepare("UPDATE assignment SET rarity='红',reward=NULL WHERE round=3 AND kind='normal' AND player=? RETURNING code").get(token('helper')).code;
await adminAction('lock',3);
for(const {code} of db.prepare('SELECT code FROM assignment WHERE round=3 AND skill IS NOT NULL').all()){
  await request(review+'score',{cookie:b,data:{code,decision:'qualified',base:code===redCode?9:6,spirit:0,comment:'结构紧凑，节奏明快'}});
}
assert.equal((await request('/api/rankings')).json.live.prodigy.some(item=>item.round===3),false,'盲审中的第 3 轮不得提前泄露到天骄榜');
await adminAction('gameSettle',3);
assert.equal(db.prepare("SELECT cash FROM material_award WHERE round=3 AND cell='E5'").get().cash,50);
assert.equal((await request('/api/rankings')).json.live.prodigy.some(item=>item.round===3),true,'第 3 轮结算后应立即计入天骄榜');
const exportedResults=(await request(review+'results',{cookie:organizer})).json;
assert(exportedResults.judges.includes('评委B'));
assert(exportedResults.designs.some(item=>item.scores.some(s=>s.judge==='评委B'&&s.base===6&&s.comment==='结构紧凑，节奏明快')));
assert.equal((await status('u')).opens,6);
assert.equal((await status('u')).canExit,false);
db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(6,0,'settled',2,1,2)");
const normalWithdrawal=(await status('u')).cash;
assert((await status('u')).canExit);
await request(review+'gameWithdraw',{cookie:accounts.u,data:{round:6}});
assert.equal((await status('u')).carried,normalWithdrawal);
await request(review+'gameWithdraw',{cookie:accounts.u,data:{round:6},status:409});

db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(9,0,'move',2,1,2)");

db.prepare("UPDATE game_player SET cell=CASE WHEN token=? THEN 'I7' WHEN token=? THEN 'H6' ELSE 'F3' END WHERE token IN(?,?,?,?)")
  .run(token('med'),token('w'),token('med'),token('w'),token('helper'),token('down'));
db.prepare("UPDATE game_player SET cell='B3' WHERE token=?").run(token('u'));
db.prepare("UPDATE game_player SET cell='H5' WHERE token=?").run(token('down'));
db.prepare("INSERT INTO game_move VALUES(9,?,'I7')").run(token('med'));
await settle(9,[['med',8,0]],['med']);
const beforeDrop=(await status('med')).cash;
assert((await status('med')).canDrop);
await request(review+'gameDrop',{cookie:accounts.med,data:{round:9}});
await request(review+'gameDrop',{cookie:accounts.med,data:{round:9},status:409});

db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(39,0,'review',2,2,2)");
await request(review+'gameNext',{cookie:organizer,data:{round:9,match:1},status:409});
db.exec("UPDATE game_round SET phase='settled' WHERE id=39");
await adminAction('gameNext',9);
assert.equal(db.prepare('SELECT COUNT(*) n FROM game_heart_winner').get().n,1);
assert.equal(db.prepare("SELECT COUNT(*) n FROM game_cash_log WHERE reason='非洲之心'").get().n,1);
await request(review+'gameNext',{cookie:organizer,data:{round:9,match:1},status:409});

assert.equal((await status('med')).carried,(beforeDrop+1314)/2);
assert((await status('med')).withdrawn);
assert((await status('med')).ledger.some(x=>x.reason==='丢包撤离'));
db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(30,0,'settled',2,1,2)");
await adminAction('gameNext',30);
assert.equal((await status('down')).carried,0);
assert.equal((await status('med')).phase,'finished');
db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(60,0,'finished',2,2,2)");
await request(review+'gamePublish',{cookie:organizer,data:{}});
const ranking=(await request('/api/rankings')).json;
assert(ranking.published&&ranking.heartClues.length===4&&ranking.live&&ranking.live.prodigy.length<=20);
assert.equal(ranking.people.find(p=>p.nickname==='med').carried,(beforeDrop+1314)/2);

{
  const nicknamePath=p+'nickname';
  await request(nicknamePath,{data:{nickname:'测试新昵称'},status:401});
  await request(nicknamePath,{cookie,data:{nickname:'测试新昵称'},csrf:false,status:403});
  await request(nicknamePath,{cookie,data:{nickname:'评委Ｂ'},status:409});
  await request(nicknamePath,{cookie,data:{nickname:'１２３'},status:400});
  const updated=(await request(nicknamePath,{cookie,data:{nickname:'  测试新昵称  '}})).json.user;
  assert.equal(updated.uid,member.uid);
  assert.equal(updated.nickname,'测试新昵称');
  assert.equal((await request(p+'session',{cookie})).json.user.nickname,updated.nickname);
  assert.equal((await request(nicknamePath,{cookie:special,data:{nickname:'夜雨'}})).json.user.level,99);
  await request(nicknamePath,{cookie,data:{nickname:'阴雨天'},status:409});
  const profilePath='/api/community/profile?uid='+member.uid;
  const sectionsPath='/api/admin/featured-sections';
  await request(sectionsPath,{cookie:b,data:{name:'精品设计'},status:403});
  await request(sectionsPath,{cookie:organizer,data:{name:'精品设计'}});
  await request(sectionsPath,{cookie:organizer,data:{name:'精品设计'},status:409});
  await request(sectionsPath,{cookie:organizer,data:{name:'经验交流'}});
  const list=(await request('/api/feed?scope=featured')).json.sections;
  const [designSection, experienceSection]=list.map(item=>item.id);
  const featuredId=(await request('/api/feed',{cookie,data:{scope:'blog',body:'精华分类测试'}})).json.id;
  const moderate=(action,sectionId)=>request('/api/admin/posts/moderate',{cookie:organizer,data:{postId:featuredId,action,sectionId}});
  const featuredPosts=section=>request('/api/feed?scope=featured'+(section?'&section='+section:'')).then(result=>result.json.posts);
  await moderate('feature',designSection);
  assert.deepEqual((await featuredPosts(designSection)).map(post=>post.id),[featuredId]);
  assert.deepEqual(await featuredPosts(experienceSection),[]);
  await request(sectionsPath,{cookie:organizer,data:{id:designSection,name:'优秀设计'}});
  assert.equal((await request('/api/feed?scope=featured')).json.sections[0].name,'优秀设计');
  await moderate('feature',experienceSection);
  assert.deepEqual(await featuredPosts(designSection),[]);
  assert.deepEqual((await featuredPosts(experienceSection)).map(post=>post.id),[featuredId]);
  await moderate('unfeature');
  assert(!(await featuredPosts()).some(post=>post.id===featuredId));
  const seasonId=db.prepare('SELECT id FROM contest_season ORDER BY id LIMIT 1').get().id;
  const addArchive=db.prepare(`INSERT INTO contest_archive_entry(season_id,rank_label,award_title,author_name,author_uid,work_title,summary,score,created_at)
    VALUES(?,'入选','设计荣誉',?,?,?,'测试',24.5,?)`);
  addArchive.run(seasonId,'改名前的署名',member.uid,'绑定作品',Date.now());
  addArchive.run(seasonId,updated.nickname,8888,'另一位作者的作品',Date.now());
  addArchive.run(seasonId,updated.nickname,null,'尚未绑定的作品',Date.now());
  const medal={uid:member.uid,label:'测试荣誉',tier:'gold',seasonName:'测试赛事',reason:'优秀设计'};
  await request('/api/admin/medals/grant',{cookie:organizer,data:medal});
  const uid=db.prepare('SELECT uid FROM platform_user WHERE qq=?').get(alice.qq).uid;
  const showcase={uid,motto:'名片测试',tags:'机制流',theme:'青竹',memory:'喜欢短技能',medals:[],pinned:0};
  await toolsApi(b,'decorate',showcase,403);
  await toolsApi(cookie,'decorate',showcase);
  const publicCard=await toolsApi(b,'profile',{uid});
  assert.equal(publicCard.motto,showcase.motto);
  assert(!('memory' in publicCard));
  const visitor=(await request(profilePath,{cookie:b})).json.profile;
  assert.equal(visitor.nickname,updated.nickname);
  assert.deepEqual(visitor.archiveWorks.map(work=>work.workTitle),['绑定作品','测试设计']);
  assert.equal(visitor.archiveWorks[0].score,'24.5');
  assert.equal(visitor.medals[0].label,medal.label);
  assert.equal(visitor.medals[0].seasonName,medal.seasonName);
  assert.equal(visitor.medals[0].reason,medal.reason);
  assert.equal('qq' in visitor,false);
  await request('/api/admin/medals/revoke',{cookie:organizer,data:{id:visitor.medals[0].id}});
  assert.deepEqual((await request(profilePath,{cookie:b})).json.profile.medals,[]);
  console.log('PASS 昵称修改、昵称查重与访客查看已颁发勋章。');
}

{
  const path='/api/admin/bot/settings', save=path;
  await request(review+'botSettings',{cookie:organizer,status:404});
  await request(review+'saveBotSettings',{cookie:organizer,data:{},status:404});
  await request(path,{status:401});
  await request(path,{cookie:b,status:403});
  const state=(await request(path,{cookie:organizer})).json;
  assert.equal(state.providerReady,false);
  const settings={...state.settings,persona:'测试人设',chatPersona:'闲聊口吻',postPersona:'评议口吻',sleepFrom:22,sleepTo:7,examples:'怎么触发呀',style:'一句话，说具体点',chatMode:'off',postMode:'off'};
  await request(save,{cookie:b,data:settings,status:403});
  await request(save,{cookie:organizer,data:settings,csrf:false,status:403});
  await request(save,{cookie:organizer,data:{...settings,chatMin:30,chatMax:20},status:400});
  assert.deepEqual((await request(save,{cookie:organizer,data:settings})).json.settings,settings);
  assert.deepEqual((await request(path,{cookie:organizer})).json.settings,settings);
  const {isResting}=await import('./Ink & Blades-服务器/ai-bot.mjs');
  assert(isResting(settings,Date.parse('2026-12-14T23:30:00+08:00')));
  assert(!isResting(settings,Date.parse('2026-12-14T07:00:00+08:00')));
  const realFetch=globalThis.fetch;
  const outbound=[];
  globalThis.fetch=async (url,options)=>{
    if(url!=='https://model.test/chat/completions')return realFetch(url,options);
    outbound.push(JSON.parse(options.body));
    return Response.json({choices:[{message:{content:'可以先试一下这个触发时机。'}}]});
  };
  const {processReports}=await import('./Ink & Blades-服务器/community-tools.mjs');
  const reportDb={prepare(q){const stmt=db.prepare(q);return {bind(...a){return {
    first:()=>stmt.get(...a),all:()=>({results:stmt.all(...a)}),run:()=>({meta:stmt.run(...a)})
  }}}}};
  const originalKey=process.env.DEEPSEEK_API_KEY,originalBase=process.env.DEEPSEEK_BASE_URL;
  try{
    process.env.DEEPSEEK_API_KEY='mock';
    process.env.DEEPSEEK_BASE_URL='https://model.test';
    await processReports(reportDb);
    assert.equal(outbound.length,0);
    db.exec('INSERT INTO report_config VALUES(1,1)');
    await processReports(reportDb);
    assert.equal(outbound.length,1);
    const summary=JSON.parse(outbound[0].messages[1].content);
    assert(summary.length&&!('team' in summary[0])&&!('name' in summary[0]));
    assert.equal((await toolsApi(cookie,'watch',{round:1})).row.report,'可以先试一下这个触发时机。');
    outbound.length=0;
  }finally{
    db.exec('DELETE FROM report_config');
    if(originalKey===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=originalKey;
    if(originalBase===undefined)delete process.env.DEEPSEEK_BASE_URL;else process.env.DEEPSEEK_BASE_URL=originalBase;
  }
  const bot=startDaqiaoBot(db,{DEEPSEEK_API_KEY:'fixture-key',DEEPSEEK_BASE_URL:'https://model.test',DAQIAO_MENTION_POLL_MS:'500'});
  try{
    const userId=db.prepare('SELECT id FROM platform_user WHERE qq=?').get(alice.qq).id;
    const send=body=>db.prepare('INSERT INTO platform_chat(user_id,body,posted) VALUES(?,?,?)').run(userId,body,Date.now());
    send('@貂蝉 暂停时不要发言');
    await delay(600);
    assert.equal(outbound.length,0);
    await request(save,{cookie:organizer,data:{...settings,chatMode:'mentions'}});
    await delay(600);
    assert.equal(outbound.length,0,'重新开启后不补发暂停期间的提及');
    send('这条普通消息不应触发');
    await delay(600);
    assert.equal(outbound.length,0);
    send('@貂蝉 想聊聊这个触发时机');
    const latest=()=>db.prepare('SELECT body FROM platform_chat WHERE user_id=? ORDER BY id DESC LIMIT 1').get(BOT_ID)?.body;
    for(let i=0;i<30&&!latest();i++)await delay(100);
    assert.equal(outbound.length,1);
    assert.match(outbound[0].messages[0].content,/测试人设[\s\S]*一句话，说具体点/);
    assert.match(outbound[0].messages[0].content,/闲聊口吻/);
    assert.match(outbound[0].messages[1].content,/喜欢短技能/);
    assert.equal(latest(),'可以先试一下这个触发时机。');
  }finally{
    bot.stop();
    globalThis.fetch=realFetch;
  }
  console.log('PASS 个人名片隐私、主动发言时段、单次提及只调用一次模型、独立办赛、催稿防重、余额校验、回滚保护与观战。');
  const legacyScript=await (await fetch('http://127.0.0.1:18769/review/app.js')).text();
  assert.doesNotThrow(()=>new Script(legacyScript));
  const legacyReview=await (await fetch('http://127.0.0.1:18769/review/')).text();
  assert.doesNotMatch(legacyReview,/data-tab="bot"|id="bot-settings"/);
  console.log('PASS 平台版主机器人人设、权限与发言模式即时生效。');
}

const {correctRoundTwo}=await import('./Ink & Blades-服务器/correct-round-two.mjs');
const {playerRecords}=await import('./Ink & Blades-服务器/complete-rules.mjs');
// 专项校验骇爪累计线索在未结算阶段防泄露、倒地/撤离/淘汰与 Match 2 轮次编号行为
{
  const dbWrap={
    prepare(query){
      const stmt=db.prepare(query);
      return {
        bind(...args){
          return {
            first:()=>stmt.get(...args),
            all:()=>({results:stmt.all(...args)}),
            run:()=>({meta:stmt.run(...args)}),
          };
        },
      };
    },
  };
  const clueTok='clue-fixture-player';
  db.prepare("INSERT INTO account(token,role,name) VALUES(?,'player','线索测试员')").run(clueTok);
  db.prepare("INSERT INTO game_player(token,match_id,team_id,team_name,cell,cash) VALUES(?,99,'CT1','线索队','A1',0)").run(clueTok);
  db.exec(`
    INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES
      (2941,0,'settled',2,99,2),
      (2942,0,'settled',2,99,2),
      (2943,0,'submission',2,99,2);
    INSERT INTO action_record(round,player,cell,cash,clue,acted) VALUES
      (2941,'${clueTok}','A1',0,'使用持恒技',1),
      (2942,'${clueTok}','A2',0,'武将为西势力',1),
      (2943,'${clueTok}','A3',0,'含有置灰与高亮',1);
  `);
  // 2943 处于 submission 阶段，不应提前泄露 2943 的线索；Match 99 的局内轮次号从 1 起
  const subRec=await playerRecords(dbWrap,{token:clueTok,match_id:99,down_round:null,eliminated_round:null,withdrawn_round:null,carried:null},'submission',2943);
  assert.deepEqual(subRec.clues,[{round:2941,roundIndex:1,clue:'使用持恒技'},{round:2942,roundIndex:2,clue:'武将为西势力'}]);
  // 若 2942 当轮倒地未救起（down_round=2942），保留 2941、排除 2942
  const downRec=await playerRecords(dbWrap,{token:clueTok,match_id:99,down_round:2942,eliminated_round:null,withdrawn_round:null,carried:null},'settled',2942);
  assert.deepEqual(downRec.clues,[{round:2941,roundIndex:1,clue:'使用持恒技'}]);
  // 若 2942 当轮撤离（withdrawn_round=2942），保留 2941、排除 2942
  const wdRec=await playerRecords(dbWrap,{token:clueTok,match_id:99,down_round:null,eliminated_round:null,withdrawn_round:2942,carried:0},'settled',2942);
  assert.deepEqual(wdRec.clues,[{round:2941,roundIndex:1,clue:'使用持恒技'}]);
  // 若 2942 曾被击倒（game_knockdown）但后来获救（当前 down_round=null），仍排除 2942、保留 2941
  db.prepare('INSERT INTO game_knockdown(player,round,attacker,rank) VALUES(?,2942,?,0)').run(clueTok,token('w'));
  const revivedRec=await playerRecords(dbWrap,{token:clueTok,match_id:99,down_round:null,eliminated_round:null,withdrawn_round:null,carried:null},'submission',2943);
  assert.deepEqual(revivedRec.clues,[{round:2941,roundIndex:1,clue:'使用持恒技'}]);
  db.exec(`DELETE FROM game_knockdown WHERE player='${clueTok}'; DELETE FROM action_record WHERE player='${clueTok}'; DELETE FROM game_round WHERE match_id=99; DELETE FROM game_player WHERE token='${clueTok}'; DELETE FROM account WHERE token='${clueTok}';`);
}
db.exec("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(32,0,'settled',2,2,2)");
const testPlayer=token('helper');
db.prepare('UPDATE game_player SET match_id=2, cash=350, carried=NULL, withdrawn_round=NULL, eliminated_round=NULL WHERE token=?').run(testPlayer);
db.prepare("INSERT OR REPLACE INTO action_record(round,player,cell,cash,acted) VALUES(32,?,'E5',300,1)").run(testPlayer);
db.prepare("INSERT INTO game_cash_log(round,player,delta,balance,reason) VALUES(32,?,300,300,'行动报酬')").run(testPlayer);
const balance=()=>db.prepare('SELECT cash FROM game_player WHERE token=?').get(testPlayer).cash;
correctRoundTwo(db);
assert.equal(balance(),350);
db.exec('INSERT OR REPLACE INTO action_reward_setting VALUES(1,20,300)');
correctRoundTwo(db,true,true);
assert.equal(db.prepare('SELECT minimum*1000+maximum AS limits FROM action_reward_setting WHERE id=1').get().limits,10100);
assert.equal(db.prepare('SELECT cash FROM action_record WHERE round=32 AND player=?').get(testPlayer).cash,100);
assert.deepEqual(correctRoundTwo(db,true,true),[]);
assert.equal(balance(),150);
correctRoundTwo(db,true);
assert.equal(balance(),150);
console.log('PASS profile, avatar, UID, XP, lookout, rescue, all operators, independent E5 switch task, withdrawal +3 rounds, drop, cross-match Heart, repeat protection, retired appeals and publication.');
for(const path of ['/','/review/','/chat.html','/platform-client.js','/profile.html','/map.html','/rules.html','/team.html','/friends.html','/member.html','/recruitment.html','/feed.html','/compose.html']){
  const response=await fetch('http://127.0.0.1:18769'+path);
  assert.equal(response.status,200);
  assert(response.headers.get('content-security-policy'));
}
await request(p+'logout',{data:{},cookie});
assert.equal((await request(p+'session',{cookie})).json.user,null);
console.log('PASS auth, duplicates, organizer binding, judge permissions, chat restricted and rate limited, registration phase '+phase+', logout and pages.');
}finally{
db?.close();
const ended=new Promise(resolve=>child.once('exit',resolve));
child.kill();
await ended;
rmSync(dir,{recursive:true,force:true});
}
