import { hashPlatformPassword } from './Ink & Blades-服务器/platform.mjs';
import {DatabaseSync} from 'node:sqlite';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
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

const rewards={紫:5,金:10,红:50};
assert.equal(other.reward,rewards[other.rarity]);
assert.equal(locked.questions[0].cash,rewards[locked.questions[0].rarity]);
assert.equal(locked.questions[0].firstTask,1);
db.prepare("UPDATE assignment SET skill='测试',explanation='测试',example='测试' WHERE code=?").run(other.code);
assert.deepEqual(locked.allowed,[]);
await request('/review/api/gameMove',{cookie:player,data:{cell:first.cell,round:first.round},status:409});
const judgeAccount={qq:'22345678',password:'judge-password-88',nickname:'测试评委甲'};
const judgeCookie=(await request(p+'register',{data:judgeAccount})).set.split(';')[0];
await request(p+'grant-judge',{cookie:organizer,data:{qq:judgeAccount.qq}});
const design={round:first.round,kind:'normal',generalName:'界测试',hp:'4',title:'智勇',skill:'即时投稿技能',faq:'不应被写入的FAQ',designIdea:'不应被写入的思路'};
// 模拟迁移前既有当前轮（extra_fields=0）：本轮不展示也不保存 FAQ 与设计思路
db.prepare('UPDATE game_round SET extra_fields=0 WHERE id=?').run(first.round);
assert.equal((await playerState()).extraFields,false);
await request('/review/api/submit',{cookie:player,data:design});
// 确认提交后不可再次修改（即使未锁稿）
await request('/review/api/submit',{cookie:player,data:{...design,skill:'尝试修改'},status:409});
// 未锁稿时已确认稿件直接进入评委后台，且隐去格位字段；未确认旧稿不进入评委后台
const judgeBeforeLock=(await request('/review/api/review',{cookie:judgeCookie})).json.entries;
const captainJudgeItem=judgeBeforeLock.find(entry=>entry.generalName==='界测试'&&entry.skill===design.skill);
assert(captainJudgeItem,'已确认投稿应立即出现在评委后台');
assert.equal(captainJudgeItem.hp,'4');
assert.equal(captainJudgeItem.title,'智勇');
assert.equal(captainJudgeItem.faq,'');
assert.equal(captainJudgeItem.designIdea,'');
assert.equal(captainJudgeItem.canScoreSpirit,1);
assert.equal('operator' in captainJudgeItem,false);
assert.equal('cell' in captainJudgeItem,false,'评委后台不应暴露格位');
assert.equal(judgeBeforeLock.some(entry=>entry.code===other.code),false,'未确认旧稿不应出现在评委后台');
{
  const legacyPage = await (await fetch('http://127.0.0.1:18771/review/')).text();
  assert.doesNotMatch(legacyPage, /id="cells"|name="decision"/);
  assert.match(legacyPage, /name="generalName"[^>]*required/);
  assert.match(legacyPage, /name="hp"[^>]*required/);
  const legacyScript = await (await fetch('http://127.0.0.1:18771/review/app.js')).text();
  const judgeScriptEnd = legacyScript.indexOf("action('reload',");
  assert.ok(judgeScriptEnd > 0);
  const element = () => ({
    children: [], style: {}, dataset: {}, classList: { add() {} },
    append(child) { this.children.push(child); },
    replaceChildren() { this.children.length = 0; },
    setAttribute() {},
  });
  const nodes = Object.fromEntries([
    'judge-progress-text', 'judge-progress-bar', 'judge-next-todo',
    'cell-title', 'queue', 'work', 'score', 'judge-score-fields', 'judge-spirit-field', 'work-badge',
  ].map(id => [id, element()]));
  nodes.score.elements = { base: {}, spirit: {}, comment: {} };
  runInNewContext(legacyScript.slice(0, judgeScriptEnd) + '\nentries = judgeEntries; renderJudge();', {
    judgeEntries: [captainJudgeItem, {...captainJudgeItem,round:first.round+30,code:other.code,canScoreSpirit:0}],
    document: {
      createElement: element,
      getElementById(id) { assert.ok(nodes[id], `阅卷台访问了不存在的元素 ${id}`); return nodes[id]; },
    },
  });
  assert.equal(nodes.queue.children[0].textContent, captainJudgeItem.code + ' · 待评');
  assert.equal(nodes['judge-score-fields'].disabled, false);
  assert.equal(nodes['judge-spirit-field'].hidden, false);
  assert.equal(nodes.score.elements.spirit.disabled, false);
  nodes.queue.children[1].onclick();
  assert.equal(nodes['judge-spirit-field'].hidden, true);
  assert.equal(nodes.score.elements.spirit.disabled, true);
}
// 主办后台列表包含题目与投稿设计详情
const adminList=(await request('/review/api/admin',{cookie:organizer})).json.assignments;
const adminRow=adminList.find(r=>r.code===captainJudgeItem.code);
assert(adminRow&&adminRow.prompt===captainJudgeItem.prompt&&adminRow.generalName==='界测试'&&adminRow.skill===design.skill);
// 未确认旧稿不可被评分；已确认稿件在未锁稿阶段即可由评委直接打分
await request('/review/api/score',{cookie:judgeCookie,data:{code:other.code,decision:'qualified',base:8,spirit:0,comment:''},status:409});
await request('/review/api/score',{cookie:judgeCookie,data:{code:captainJudgeItem.code,decision:'qualified',base:10,spirit:0,comment:'结构清晰'}});
// 为已确认选手追加 1 次额外修改机会：可再修改 1 次、旧评分被清理、评委读到新稿，用完后再次提交 409
db.prepare('UPDATE assignment SET extra_edits=1 WHERE code=?').run(captainJudgeItem.code);
const playerBeforeExtra=(await request('/review/api/player',{cookie:player})).json.assignments.find(a=>a.round===first.round&&a.kind==='normal');
assert.equal(playerBeforeExtra.extraEdits,1);
design.skill='即时投稿技能-修订';
await request('/review/api/submit',{cookie:player,data:design});
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM score WHERE code=?').get(captainJudgeItem.code).count,0);
const judgeAfterRevised=(await request('/review/api/review',{cookie:judgeCookie})).json.entries.find(e=>e.code===captainJudgeItem.code);
assert.equal(judgeAfterRevised.skill,'即时投稿技能-修订');
await request('/review/api/submit',{cookie:player,data:{...design,skill:'超出次数'},status:409});
await request('/review/api/score',{cookie:judgeCookie,data:{code:captainJudgeItem.code,decision:'qualified',base:10,spirit:0,comment:'重评合格'}});
// 未确认旧稿保留一次修改机会，未确认前即使全员已选格也不提前自动锁稿
db.prepare('UPDATE game_round SET deadline=0 WHERE id=?').run(first.round);
const afterMove=await playerState();
assert.equal(afterMove.phase,'submission');
assert.equal(afterMove.questions[0].prompt,captainJudgeItem.prompt);
// 不同选手已有的同题投稿保持有效。
const previousCode=other.code;
db.prepare("UPDATE game_player SET priority=-1 WHERE token='captain'").run();
db.prepare('UPDATE assignment SET prompt=?,rarity=NULL,reward=NULL WHERE code=?').run(locked.questions[0].prompt,previousCode);
db.prepare('INSERT OR IGNORE INTO game_question VALUES (?,?,?,?,?)')
  .run(first.round,cell,locked.questions[0].prompt,locked.questions[0].rarity,locked.questions[0].cash);
const host=(await request('/review/api/gameStatus?match=5',{cookie:organizer})).json;
const task=host.boardPlayers.find(p=>p.nickname==='队长甲').tasks[0];
assert.equal(task.prompt,locked.questions[0].prompt);
assert.equal(task.submitted,1);
assert.equal(task.confirmed,1);
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM question_revision WHERE old_code=?').get(previousCode).count,0);
assert.equal(db.prepare('SELECT prompt FROM assignment WHERE code=?').get(previousCode).prompt,task.prompt);
const details='/review/api/submissionDetails?code='+encodeURIComponent(task.code);
assert.equal((await request(details,{cookie:organizer})).json.submission.skill,design.skill);
assert.equal((await request(details,{cookie:organizer})).json.submission.generalName,design.generalName);
await request(details,{cookie:player,status:403});
// 该场其余选手退出后，应独立推进，其他场次继续等待选格。
db.prepare("UPDATE assignment SET confirmed=1 WHERE code=?").run(other.code);
db.prepare("UPDATE game_player SET withdrawn_round=? WHERE match_id=5 AND token<>'captain'").run(first.round);
const review=await playerState();
assert.equal(review.phase,'review');
await request('/review/api/submit',{cookie:player,data:design,status:409});

db.prepare("UPDATE registration SET operator='骇爪' WHERE token=?").run(second);
const otherJudgeItem=(await request('/review/api/review',{cookie:judgeCookie})).json.entries.find(entry=>entry.code===other.code);
assert.equal(otherJudgeItem.canScoreSpirit,0);

assert.equal((await playerState()).phase,'review');
const grantEdit='/review/api/grantSubmissionEdit';
await request(grantEdit,{cookie:judgeCookie,data:{code:captainJudgeItem.code},status:403});
await request(grantEdit,{cookie:organizer,data:{code:captainJudgeItem.code}});
const grantedAssignment=(await request('/review/api/player',{cookie:player})).json.assignments.find(row=>row.round===first.round && row.kind==='normal');
assert.equal(grantedAssignment.locked,1);
assert.equal(grantedAssignment.extraEdits,1);
await request('/review/api/submit',{cookie:player,data:{...design,skill:'锁稿后重投'}});
assert.equal(db.prepare('SELECT extra_edits FROM assignment WHERE code=?').get(captainJudgeItem.code).extra_edits,0);
assert.equal(db.prepare('SELECT COUNT(*) AS count FROM score WHERE code=?').get(captainJudgeItem.code).count,0);
await request('/review/api/submit',{cookie:player,data:design,status:409});
await request('/review/api/score',{cookie:judgeCookie,data:{code:other.code,decision:'disqualified',base:0,spirit:0,comment:'测试未通过'}});
await request('/review/api/score',{cookie:judgeCookie,data:{code:captainJudgeItem.code,decision:'qualified',base:9.25,spirit:0,comment:''}});
assert.equal(db.prepare('SELECT base FROM score WHERE code=?').get(captainJudgeItem.code).base,9.25);
const nextRound=await playerState();
assert.equal(nextRound.round,first.round+1);
assert.equal(nextRound.phase,'move');
assert.equal(nextRound.extraFields,true,'下轮起应自动启用 FAQ 与设计思路');
assert.equal(nextRound.ledger.some(row=>row.reason==='首步题级奖励'),9.25>=locked.questions[0].materialFloor);
await request(grantEdit,{cookie:organizer,data:{code:captainJudgeItem.code},status:409});
db.prepare('INSERT INTO review_round(id) VALUES (?)').run(901);
db.prepare("INSERT INTO assignment(player,round,cell,prompt,code,skill,confirmed) VALUES ('captain',901,'I7','旧轮题目','legacy-judge-entry','旧稿技能',1)").run();
const legacyEntry=(await request('/review/api/review',{cookie:judgeCookie})).json.entries.find(entry=>entry.code==='legacy-judge-entry');
assert.equal(legacyEntry.phase,'review');
await request('/review/api/score',{cookie:judgeCookie,data:{code:legacyEntry.code,decision:'qualified',base:8.15,spirit:0,comment:''}});
assert.equal(db.prepare('SELECT base FROM score WHERE code=?').get(legacyEntry.code).base,8.15);
await request('/review/api/registrationDecision',{cookie:organizer,data:{id:1,decision:'approved'},status:404});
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
const judgeToken=db.prepare("SELECT token FROM account WHERE role='judge' LIMIT 1").get().token;
for(const [index,participant] of reviewPlayers.entries()){
  db.prepare('INSERT INTO game_move VALUES(1,?,?)').run(participant.token,participant.cell);
  db.prepare("INSERT INTO assignment(player,round,cell,prompt,code,skill,explanation,example,rarity,reward,confirmed) VALUES(?,1,?,'旧版重复题',?,'旧稿','说明','示例','紫',5,1)")
    .run(participant.token,participant.cell,'old-review-'+index);
  db.prepare("INSERT INTO score VALUES(?,?,6,0,'qualified','')").run(judgeToken,'old-review-'+index);
}
db.prepare("INSERT INTO assignment(player,round,cell,prompt,code,kind,skill,explanation,example,rarity,reward,confirmed) VALUES(?,1,?,'旧版重复题','same-player-switch','switch','旧稿','说明','示例','紫',5,1)").run(reviewPlayers[0].token,reviewPlayers[0].cell);
db.prepare("INSERT INTO score VALUES(?,'same-player-switch',6,0,'qualified','')").run(judgeToken);
db.exec('COMMIT');
const reopened=(await request('/review/api/gameStatus?match=1',{cookie:organizer})).json;
assert.equal(reopened.phase,'submission');
assert.equal(db.prepare('SELECT locked FROM review_round WHERE id=1').get().locked,0);
assert.equal(db.prepare("SELECT COUNT(*) AS count FROM score WHERE code LIKE 'old-review-%'").get().count,2);
assert.equal(JSON.parse(db.prepare('SELECT scores FROM question_revision WHERE round=1').get().scores)[0].base,6);
// 两名同格选手可以共用固定题，再次经过该格时各自换题。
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
assert(round31.every(a=>a.prompt===reserved));
db.prepare("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(32,0,'move',2,2,2)").run();
await request('/review/api/gameStatus?match=2',{cookie:organizer});
for(const participant of ordinary){
  const used=db.prepare('SELECT a.prompt FROM assignment a JOIN game_round g ON g.id=a.round WHERE g.match_id=2 AND a.player=?').all(participant.token);
  assert.equal(used.length,2);
  assert.notEqual(used[0].prompt,used[1].prompt);
}

// 同一个闸点再次开启时，也必须发一道新题。
const switchQuestion=async round=>{
  db.prepare("UPDATE game_player SET cell='E5' WHERE token='captain'").run();
  db.prepare('INSERT OR IGNORE INTO review_round(id) VALUES(?)').run(round);
  await request('/review/api/gameSwitch',{cookie:player,data:{round}});
  return db.prepare("SELECT prompt FROM assignment WHERE round=? AND player='captain' AND kind='switch'").get(round).prompt;
};
db.prepare("UPDATE game_round SET phase='submission' WHERE id=?").run(afterPlain.round);
const firstSwitch=await switchQuestion(afterPlain.round);
assert.equal((await playerState()).extraFields,true);
await request('/review/api/submit',{cookie:player,data:{
  round:afterPlain.round,kind:'switch',generalName:'界闸点',hp:'3',title:'',skill:'拉闸技能描述',
  faq:'关于拉闸的FAQ',designIdea:'设计思路阐述',
}});
const judgeAfterExtra=(await request('/review/api/review',{cookie:judgeCookie})).json.entries;
const extraItem=judgeAfterExtra.find(e=>e.round===afterPlain.round&&e.generalName==='界闸点');
assert(extraItem&&extraItem.faq==='关于拉闸的FAQ'&&extraItem.designIdea==='设计思路阐述');
assert.equal('cell' in extraItem,false);
db.prepare("DELETE FROM switch_pull WHERE match_id=5 AND cell='E5'").run();
db.prepare("INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version) VALUES(?,0,'submission',2,5,2)").run(afterPlain.round+1);
const secondSwitch=await switchQuestion(afterPlain.round+1);
assert.notEqual(secondSwitch,firstSwitch);
{
  const firstDeadlineRound=2710, secondDeadlineRound=2740;
  db.exec(`INSERT INTO game_round(id,deadline,phase,map_version,match_id,rules_version)
    VALUES(2710,0,'submission',2,91,2),(2740,0,'submission',2,92,2),(2770,0,'review',2,93,2);
    INSERT INTO review_round(id) VALUES(2710),(2740),(2770);
    UPDATE game_player SET match_id=91,team_id='deadline-team' WHERE token='captain';
    UPDATE contest_team SET size=3 WHERE id=1;`);
  for(const [token,qq,operator] of [['deadline-keep','85555001','蜂医'],['deadline-no-move','85555002','骇爪']]){
    db.prepare('INSERT INTO platform_user(id,qq,nickname,nickname_key,password_hash) VALUES(?,?,?,?,?)').run(token,qq,token,token,'fixture');
    db.prepare("INSERT INTO account(token,role,name) VALUES(?,'player',?)").run(token,token);
    db.prepare("INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at) VALUES(?,?,?,'三人',?,'','','approved','')").run(token,token,qq,operator);
    db.prepare('INSERT INTO contest_member VALUES(?,1,?)').run(token,operator);
    db.prepare("INSERT INTO game_player(token,team_id,cell,match_id,cash) VALUES(?,'deadline-team','I7',91,10)").run(token);
  }
  db.exec(`INSERT INTO game_move(round,player,cell) VALUES(2710,'captain','I7'),(2710,'deadline-keep','I7');
    INSERT INTO assignment(player,round,cell,prompt,code,skill,confirmed,rarity,reward) VALUES
      ('captain',2710,'I7','未确认','deadline-draft','测试草稿',0,'紫',5),
      ('deadline-keep',2710,'I7','已提交','deadline-keep-entry','测试正文',1,'紫',5),
      ('deadline-no-move',2710,'I7','未选格','deadline-no-move-entry','现有已交稿件',1,'紫',5);`);
  const path='/review/api/setSubmissionDeadline';
  const data={roundIndex:10,endsAt:beijingMinute(Date.now()+60*60_000),forfeitIncomplete:true};
  await request(path,{cookie:judgeCookie,data,status:403});
  assert.equal((await request(path,{cookie:organizer,data})).json.changed,2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submission_deadline WHERE forfeit_incomplete=1').get().n,2);
  db.exec(`INSERT INTO account(token,role,name) VALUES('deadline-no-forfeit','player','仅锁稿测试');
    INSERT INTO game_player(token,team_id,cell,match_id,cash) VALUES('deadline-no-forfeit','only-lock','I7',92,10);
    UPDATE submission_deadline SET forfeit_incomplete=0 WHERE round=2740;`);
  assert.equal((await request('/review/api/gameStatus?match=91',{cookie:organizer})).json.phase,'submission');
  await request('/review/api/lock',{cookie:organizer,data:{round:firstDeadlineRound},status:409});
  db.prepare('UPDATE submission_deadline SET deadline=? WHERE round IN (?,?)').run(Date.now()-60_000,firstDeadlineRound,secondDeadlineRound);
  await request('/review/api/submit',{cookie:player,data:{...design,round:firstDeadlineRound},status:409});
  const cutoff=await request('/review/api/gameStatus?match=91',{cookie:organizer});
  assert.equal(cutoff.json.phase,'review');
  assert.deepEqual(cutoff.json.boardPlayers.map(row=>row.nickname),['deadline-keep']);
  assert.equal(db.prepare('SELECT locked FROM review_round WHERE id=?').get(firstDeadlineRound).locked,1);
  assert.equal(db.prepare('SELECT captain FROM contest_team WHERE id=1').get().captain,'deadline-keep');
  assert.deepEqual(db.prepare('SELECT user_id FROM contest_member WHERE team_id=1').all().map(row=>row.user_id),['deadline-keep']);
  assert.equal((await playerState()).forfeited,true);
  await request('/review/api/submit',{cookie:player,data:{...design,round:firstDeadlineRound},status:403});
  const entries=(await request('/review/api/review',{cookie:judgeCookie})).json.entries;
  assert.deepEqual(entries.filter(row=>row.round===firstDeadlineRound).map(row=>row.code),['deadline-keep-entry','deadline-no-move-entry']);
  await request('/review/api/gameStatus?match=92',{cookie:organizer});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submission_deadline WHERE enforced_at IS NOT NULL').get().n,2);
  assert.equal(db.prepare("SELECT withdrawn_round FROM game_player WHERE token='deadline-no-forfeit'").get().withdrawn_round,null);
  db.exec("UPDATE game_player SET team_name='第39队' WHERE team_id='deadline-team'");
  const proxy={code:'deadline-draft',round:2710,restore:true,previousSkill:'测试草稿',prompt:'未确认',
    uid:db.prepare("SELECT uid FROM platform_user WHERE id='captain'").get().uid,
    generalName:'补稿',hp:'5',skill:'代投技能'};
  const postProxy=(cookie,data,status=200)=>request('/review/api/proxySubmit',{cookie,data,status});
  const listed=(await request('/review/api/admin',{cookie:organizer})).json.assignments.find(r=>r.code===proxy.code);
  assert.ok(listed.canProxy && listed.forfeited);
  await postProxy(judgeCookie,proxy,403);
  await postProxy(organizer,{...proxy,prompt:'旧题'},409);
  assert.equal(listed.submittedAt,null);
  await postProxy(organizer,proxy);
  const afterProxy=(await request('/review/api/admin',{cookie:organizer})).json.assignments.find(r=>r.code===proxy.code);
  assert.ok(afterProxy.submittedAt>0 && afterProxy.submittedAt<=Date.now());
  assert.equal(afterProxy.scoreTotal,null);
  const mine=(await request('/api/tools',{cookie:player,data:{op:'mySubmissions'}})).json.items;
  assert.ok(mine.some(row=>row.body==='代投技能'&&row.event.includes('第91局')&&row.time===afterProxy.submittedAt));
  await postProxy(organizer,proxy,409);
  assert.equal(db.prepare("SELECT withdrawn_round FROM game_player WHERE token='captain'").get().withdrawn_round,null);
  assert.equal(db.prepare('SELECT size FROM contest_team WHERE id=1').get().size,2);
  assert.equal(db.prepare("SELECT status FROM registration WHERE token='captain'").get().status,'approved');
  assert.ok((await request('/review/api/review',{cookie:judgeCookie})).json.entries.some(r=>r.code===proxy.code&&r.skill===proxy.skill));
  const progress=async match=>(await request('/api/tools',{cookie:organizer,data:{op:'manage',match}})).json.judgeOverview;
  const overview=await progress(91);
  assert.ok(overview.length);
  assert.deepEqual(await progress(92),overview);
  for(const judge of overview){
    assert.equal(judge.parts.find(p=>p.match===91).total,3);
    assert.equal(judge.parts.find(p=>p.match===92).total,0);
    assert.equal(judge.total,judge.parts.reduce((n,p)=>n+p.total,0));
    assert.equal(judge.done,judge.parts.reduce((n,p)=>n+p.done,0));
    assert.equal(new Set(judge.parts.map(p=>p.match)).size,judge.parts.length);
  }
  console.log('PASS 批量投稿截止、到期锁稿、弃权名单、队长交接和已确认稿件留存。');
}
console.log('PASS 队伍公示、不同选手可同题、个人重题换题及旧稿留存、按题级结算、投稿、跨轮次题目去重及无题轮次自动推进。');
}finally{
db?.close();
const ended=new Promise(resolve=>child.once('exit',resolve));
child.kill();
await ended;
rmSync(dir,{recursive:true,force:true});
}
