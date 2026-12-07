import { hashPlatformPassword } from './Ink & Blades-服务器/platform.mjs';
import {DatabaseSync} from 'node:sqlite';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'sjd-p1-'));
const child=spawn(process.execPath,['Ink & Blades-服务器/server.mjs'],{env:{...process.env,TRID_DATA:dir,TRID_PORT:'18771'},stdio:['ignore','pipe','inherit']});
let db;
try{
await new Promise((ok,err)=>{const timer=setTimeout(()=>err(Error('startup timeout')),7000);child.once('exit',code=>{clearTimeout(timer);err(Error(String(code)));});child.stdout.on('data',data=>{if(String(data).includes('Local origin ready')){clearTimeout(timer);ok();}});});
let fixtureIP=1;
async function request(path,{data,cookie,status=200,csrf=true}={}){
  const headers={'X-Forwarded-For':'192.0.2.'+(fixtureIP++)};
  if(cookie)headers.Cookie=cookie;
  if(data){headers['Content-Type']='application/json';if(csrf)headers['X-SJD-Request']='1';}
  const response=await fetch('http://127.0.0.1:18771'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined});
  const json=await response.json();
  assert.equal(response.status,status,JSON.stringify(json));
  return {json,set:response.headers.get('set-cookie')};
}
const p='/api/platform/';
const admin={qq:'12345677',password:'admin-password-44',nickname:'主办C'};
const organizer=(await request(p+'register',{data:admin})).set.split(';')[0];
assert.notEqual((await request(p+'session',{cookie:organizer})).json.user.role,'admin');
{
  const bootstrap=new DatabaseSync(join(dir,'competition.sqlite'));
  bootstrap.prepare('UPDATE platform_user SET organizer=1 WHERE qq=?').run(admin.qq);
  bootstrap.close();
}

db=new DatabaseSync(join(dir,'competition.sqlite'));
const counts=()=>db.prepare('SELECT COUNT(DISTINCT team_id) AS teams FROM game_player GROUP BY match_id ORDER BY match_id').all().map(row=>row.teams);
const beijingMinute=timestamp=>new Date(timestamp+8*3_600_000).toISOString().slice(0,16);
const startDeadline=beijingMinute(Date.now()+90*60_000);
const start=(status=200)=>request('/review/api/gameStart',{cookie:organizer,data:{endsAt:startDeadline},status}).then(r=>r.json);
let next=1;
function addTeams(n){
  for(let i=0;i<n;i++){
    const name='test-player-'+next++;
    db.prepare("INSERT INTO account(token,role,name) VALUES(?,'player',?)").run(name,name);
  }
}
addTeams(38);
await request('/review/api/saveQuestionBank',{cookie:organizer,data:{
  紫:Array.from({length:30},(_,i)=>'紫题 '+i).join('\n'),金:'金题',红:'红题',minimum:1,maximum:2,
}});
assert.deepEqual(await start(),{startedMatches:5,addedTeams:0,waitingTeams:0});
assert.deepEqual(counts(),[8,8,8,8,6]);
const originalPlayers=db.prepare('SELECT token,team_id,cell FROM game_player ORDER BY token').all();
db.exec("INSERT INTO review_round(id) VALUES(1)");

db.prepare("INSERT INTO platform_user(id,qq,nickname,nickname_key,password_hash,uid) VALUES('captain','123456789','队长甲','队长甲',?,12345)").run(await hashPlatformPassword('captain-test-password'));
db.prepare("INSERT INTO contest_team(id,captain,name,name_key,size) VALUES(1,'captain','第39队','第39队',1)").run();
db.exec("INSERT INTO contest_member VALUES('captain',1,'威龙')");
db.exec("INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,submitted_at) VALUES('captain','队长甲','123456789','单人','威龙','','','')");
db.exec("INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at) VALUES('old-a','旧队员甲','987654321','双人','蜂医','987654322','','pending',''),('old-b','旧队员乙','987654322','双人','威龙','987654321','','pending',''),('cancelled','已取消','987654323','单人','威龙','','','cancelled','')");
const publication=(await request('/api/community/team-publication')).json;
assert.equal(publication.teams.length,2);
assert.deepEqual(publication.teams[0],{id:'team-1',name:'第39队',size:1,members:[{nickname:'队长甲',operator:'威龙',captain:true}]});
assert.equal(publication.teams[1].members.length,2);
assert.doesNotMatch(JSON.stringify(publication),/123456789|987654321|987654322|已取消/);
const legacyPage=await fetch('http://127.0.0.1:18771/recruitment.html');
assert.equal(legacyPage.status,200);
assert.match(await legacyPage.text(),/<h1>队伍公示<\/h1>/);

assert.match((await start(409)).error,/0 支/);
const registration=db.prepare("SELECT id FROM registration WHERE token='captain'").get();
await request('/review/api/approveRegistrations',{cookie:organizer,data:{ids:[registration.id]}});
assert.deepEqual(await start(),{startedMatches:0,addedTeams:1,waitingTeams:0});
assert.deepEqual(counts(),[8,8,8,8,7]);
assert.deepEqual(db.prepare("SELECT token,team_id,cell FROM game_player WHERE token<>'captain' ORDER BY token").all(),originalPlayers);
const before=(await request('/review/api/gameStatus?match=5',{cookie:organizer})).json;
assert.equal(before.boardPlayers.length,7);
assert(before.boardPlayers.some(player=>player.nickname==='队长甲'));
assert.equal(before.deadline,Date.parse(startDeadline+'+08:00'));
for(const endsAt of ['2026-02-30T12:13',beijingMinute(Date.now()-60_000)]){
  await request('/review/api/gameDeadline',{cookie:organizer,data:{match:5,round:before.round,endsAt},status:400});
}
const newDeadline=beijingMinute(Date.now()+30*60_000);
await request('/review/api/gameDeadline',{cookie:organizer,data:{match:5,round:before.round,endsAt:newDeadline}});
const after=(await request('/review/api/gameStatus?match=5',{cookie:organizer})).json;
assert.equal(after.deadline,Date.parse(newDeadline+'+08:00'));

addTeams(9);
assert.deepEqual(await start(),{startedMatches:1,addedTeams:1,waitingTeams:0});
addTeams(9);
assert.deepEqual(await start(),{startedMatches:1,addedTeams:0,waitingTeams:1});
assert.match((await start(409)).error,/1 支/);
addTeams(5);
assert.deepEqual(await start(),{startedMatches:1,addedTeams:0,waitingTeams:0});
assert.deepEqual(counts(),[8,8,8,8,8,8,8,6]);
assert.deepEqual(db.prepare('SELECT id FROM game_round ORDER BY id').all().map(row=>row.id),[1,31,61,91,121,151,181,211]);
const player=(await request('/api/platform/login',{data:{qq:'123456789',password:'captain-test-password'}})).set.split(';')[0];
const playerState=()=>request('/review/api/gameStatus',{cookie:player}).then(r=>r.json);
const first=await playerState();
assert.equal(first.firstMove,true);
assert.deepEqual(first.questions,[]);
const occupied=new Set(db.prepare("SELECT cell FROM game_player WHERE match_id=5 AND token<>'captain'").all().map(p=>p.cell));
const cell=first.allowed.find(cell=>cell!==first.cell&&!['G3','E5'].includes(cell)&&!occupied.has(cell))??first.cell;
const second=db.prepare("SELECT token FROM game_player WHERE match_id=5 AND token<>'captain' LIMIT 1").get().token;
db.prepare("UPDATE game_player SET team_id=(SELECT team_id FROM game_player WHERE token='captain') WHERE token=?").run(second);
// 模拟更新前已保存的预选，首次刷新应自动补题并锁定。
db.prepare('INSERT INTO game_move(round,player,cell) VALUES (?,?,?)').run(first.round,'captain',cell);
db.prepare('INSERT INTO game_move(round,player,cell) VALUES (?,?,?)').run(first.round,second,cell);
const locked=await playerState();
assert.equal(locked.phase,'move');
assert.equal(locked.moveLocked,true);
assert.equal(locked.cell,cell);
assert.equal(locked.questions.length,1);
let other=db.prepare('SELECT prompt,rarity,reward,code FROM assignment WHERE player=? AND round=?').get(second,first.round);
assert.notEqual(other.prompt,locked.questions[0].prompt);
const rewards={紫:5,金:10,红:50};
assert.equal(other.reward,rewards[other.rarity]);
assert.equal(locked.questions[0].cash,rewards[locked.questions[0].rarity]);
assert.equal(locked.questions[0].firstTask,1);
db.prepare("UPDATE assignment SET skill='测试',explanation='测试',example='测试' WHERE code=?").run(other.code);
assert.deepEqual(locked.allowed,[]);
await request('/review/api/gameMove',{cookie:player,data:{cell:first.cell,round:first.round},status:409});
const design={round:first.round,kind:'normal',skill:'即时投稿技能',explanation:'说明',example:'示例'};
await request('/review/api/submit',{cookie:player,data:design});
// 模拟旧版在同一格上已发出并提交了两份同题作品。
const previousCode=other.code;
db.prepare("UPDATE game_player SET priority=-1 WHERE token='captain'").run();
db.prepare('UPDATE assignment SET prompt=?,rarity=NULL,reward=NULL WHERE code=?').run(locked.questions[0].prompt,previousCode);
db.prepare('INSERT OR IGNORE INTO game_question VALUES (?,?,?,?,?)')
  .run(first.round,cell,locked.questions[0].prompt,locked.questions[0].rarity,locked.questions[0].cash);
const host=(await request('/review/api/gameStatus?match=5',{cookie:organizer})).json;
const task=host.boardPlayers.find(p=>p.nickname==='队长甲').tasks[0];
assert.equal(task.prompt,locked.questions[0].prompt);
assert.equal(task.submitted,1);
const archive=db.prepare('SELECT prompt,skill FROM question_revision WHERE old_code=?').get(previousCode);
assert.equal(archive.prompt,task.prompt);
assert.equal(archive.skill,'测试');
other=db.prepare('SELECT prompt,code,skill FROM assignment WHERE player=? AND round=?').get(second,first.round);
assert.notEqual(other.prompt,task.prompt);
assert.notEqual(other.code,previousCode);
assert.equal(other.skill,null);
await request('/review/api/gameStatus?match=5',{cookie:organizer});
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM question_revision WHERE player=? AND round=?').get(second,first.round).count,1);
db.prepare("UPDATE assignment SET skill='新稿',explanation='测试',example='测试' WHERE code=?").run(other.code);
const details='/review/api/submissionDetails?code='+encodeURIComponent(task.code);
assert.equal((await request(details,{cookie:organizer})).json.submission.skill,design.skill);
await request(details,{cookie:player,status:403});
db.prepare('UPDATE game_round SET deadline=0 WHERE id=?').run(first.round);
const afterMove=await playerState();
assert.equal(afterMove.phase,'submission');
assert.equal(afterMove.questions[0].prompt,task.prompt);
assert.equal((await request(details,{cookie:organizer})).json.submission.skill,design.skill);
// 该场其余选手退出后，应独立推进，其他场次继续等待选格。
db.prepare("UPDATE game_player SET withdrawn_round=? WHERE match_id=5 AND token<>'captain'").run(first.round);
const review=await playerState();
assert.equal(review.phase,'review');
await request('/review/api/submit',{cookie:player,data:design,status:409});
db.prepare("INSERT INTO account VALUES('judge','judge','测试评委')").run();
db.prepare("INSERT INTO score VALUES('judge',?,10,0,'qualified','')").run(task.code);
db.prepare("INSERT INTO score VALUES('judge',?,NULL,NULL,'disqualified','测试未通过')").run(other.code);
assert.equal((await playerState()).phase,'review');
db.prepare('UPDATE game_round_automation SET ready_at=? WHERE round=?').run(Date.now()-301_000,first.round);
const nextRound=await playerState();
assert.equal(nextRound.round,first.round+1);
assert.equal(nextRound.phase,'move');
assert(nextRound.ledger.some(row=>row.reason==='首步题级奖励'&&row.delta===locked.questions[0].cash));
assert.equal(db.prepare('SELECT cash FROM game_player WHERE token=?').get(second).cash,0);
assert.equal(db.prepare('SELECT MAX(id) AS round FROM game_round WHERE match_id=1').get().round,1);

const plainCell=nextRound.allowed.find(cell=>!['F1','K2','E4','F4','G4','E5','G5','E6','G3','G7'].includes(cell));
assert(plainCell,'应存在无需设计的落点');
await request('/review/api/gameMove',{cookie:player,data:{cell:plainCell,round:nextRound.round}});
const afterPlain=await playerState();
assert.equal(afterPlain.round,nextRound.round+1);
assert.equal(afterPlain.phase,'move');
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM assignment WHERE round=?').get(nextRound.round).count,0);
const reviewPlayers=db.prepare('SELECT token,cell FROM game_player WHERE match_id=1 ORDER BY priority LIMIT 2').all();
db.exec('BEGIN IMMEDIATE');
db.prepare("UPDATE game_round SET phase='review' WHERE id=1").run();
db.prepare('UPDATE review_round SET locked=1 WHERE id=1').run();
for(const [index,participant] of reviewPlayers.entries()){
  db.prepare('INSERT INTO game_move VALUES(1,?,?)').run(participant.token,participant.cell);
  db.prepare("INSERT INTO assignment(player,round,cell,prompt,code,skill,explanation,example,rarity,reward) VALUES(?,1,?,'旧版重复题',?,'旧稿','说明','示例','紫',5)")
    .run(participant.token,participant.cell,'old-review-'+index);
  db.prepare("INSERT INTO score VALUES('judge',?,6,0,'qualified','')").run('old-review-'+index);
}
db.exec('COMMIT');
const reopened=(await request('/review/api/gameStatus?match=1',{cookie:organizer})).json;
assert.equal(reopened.phase,'submission');
assert.equal(db.prepare('SELECT locked FROM review_round WHERE id=1').get().locked,0);
assert.equal(db.prepare("SELECT COUNT(*) AS count FROM score WHERE code LIKE 'old-review-%'").get().count,1);
assert.equal(JSON.parse(db.prepare('SELECT scores FROM question_revision WHERE round=1').get().scores)[0].base,6);
// 两名已行动过的对手连续两轮同格，固定题只使用一次。
const ordinary=db.prepare('SELECT token FROM game_player WHERE match_id=2 ORDER BY priority LIMIT 2').all();
db.exec('BEGIN IMMEDIATE');
db.prepare("UPDATE game_player SET withdrawn_round=31 WHERE match_id=2 AND token NOT IN (?,?)").run(...ordinary.map(p=>p.token));
for(const participant of ordinary){
  db.prepare("UPDATE game_player SET cell='F1' WHERE token=?").run(participant.token);
  db.prepare("INSERT INTO action_record VALUES(1,?,'F1',0,NULL,1)").run(participant.token);
}
const reserved=db.prepare("SELECT prompt FROM match_question WHERE match_id=2 AND cell='F1' AND draw_round=0").get().prompt;
db.prepare('UPDATE game_round SET deadline=0 WHERE id=31').run();
db.exec('COMMIT');
await request('/review/api/gameStatus?match=2',{cookie:organizer});
const round31=db.prepare('SELECT prompt,reward FROM assignment WHERE round=31').all();
assert.equal(round31.length,2);
assert(round31.some(a=>a.prompt===reserved));
assert(round31.every(a=>a.reward===null));
assert.equal(new Set(round31.map(a=>a.prompt)).size,2);
db.prepare("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(32,0,'move',2,2,2)").run();
await request('/review/api/gameStatus?match=2',{cookie:organizer});
const used=db.prepare('SELECT a.prompt FROM assignment a JOIN game_round g ON g.id=a.round WHERE g.match_id=2').all();
assert.equal(used.length,4);
assert.equal(new Set(used.map(a=>a.prompt)).size,4);

// 同一个闸点再次开启时，也必须发一道新题。
const switchQuestion=async round=>{
  db.prepare("UPDATE game_player SET cell='E5' WHERE token='captain'").run();
  db.prepare('INSERT OR IGNORE INTO review_round(id) VALUES(?)').run(round);
  await request('/review/api/gameSwitch',{cookie:player,data:{round}});
  return db.prepare("SELECT prompt FROM assignment WHERE round=? AND player='captain' AND kind='switch'").get(round).prompt;
};
db.prepare("UPDATE game_round SET phase='submission' WHERE id=?").run(afterPlain.round);
const firstSwitch=await switchQuestion(afterPlain.round);
db.prepare("DELETE FROM switch_pull WHERE match_id=5 AND cell='E5'").run();
db.prepare("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(?,0,'submission',2,5,2)").run(afterPlain.round+1);
const secondSwitch=await switchQuestion(afterPlain.round+1);
assert.notEqual(secondSwitch,firstSwitch);
console.log('PASS 队伍公示、同格首步题不重复、已发重题换题及旧稿留存、按题级结算、投稿、跨轮次题目去重及无题轮次自动推进。');
}finally{
db?.close();
const ended=new Promise(resolve=>child.once('exit',resolve));
child.kill();
await ended;
rmSync(dir,{recursive:true,force:true});
}
