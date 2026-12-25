import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import site from './Ink & Blades-服务器/site.mjs';
import { openDesign, designEntries, gradeDesign } from './Ink & Blades-服务器/open-design.mjs';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE platform_user(id TEXT PRIMARY KEY,qq TEXT,nickname TEXT,uid INTEGER,xp INTEGER,avatar TEXT,legacy_token TEXT,organizer INTEGER);
CREATE TABLE account(token TEXT,name TEXT,role TEXT);
CREATE TABLE platform_session(digest TEXT,user_id TEXT,expires INTEGER);
CREATE TABLE platform_moderator(user_id TEXT);
CREATE TABLE game_player(token TEXT PRIMARY KEY,match_id INTEGER,withdrawn_round INTEGER,down_round INTEGER,eliminated_round INTEGER,carried REAL,cash REAL);
CREATE TABLE game_round(id INTEGER PRIMARY KEY,match_id INTEGER,phase TEXT);
CREATE TABLE submission_forfeit(player TEXT);
INSERT INTO game_player VALUES('b',1,NULL,NULL,NULL,NULL,21.5);
INSERT INTO game_round VALUES(1,1,'submission');
CREATE TABLE question_bank(id INTEGER PRIMARY KEY,rarity TEXT,prompt TEXT UNIQUE);
INSERT INTO question_bank VALUES(1,'紫','紫题');
INSERT INTO platform_user(id,nickname,organizer) VALUES('a','主办',1),('b','观众',0);`);
db.exec(readFileSync(new URL('./Ink & Blades-服务器/0052_open_design.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('./Ink & Blades-服务器/0053_open_design_prize.sql',import.meta.url),'utf8'));
db.exec("CREATE TABLE game_cash_context(id INTEGER PRIMARY KEY,round INTEGER,reason TEXT)");
const session = { transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result=fn();db.exec('COMMIT');return result; }
  catch(e){ db.exec('ROLLBACK'); throw e; }
}, prepare(query) {
  const stmt = db.prepare(query);
  return {bind: (...args) => ({
    first: () => stmt.get(...args), run: () => stmt.run(...args), all: () => ({results:stmt.all(...args)}),
  })};
}};
const admin = { id:'a', role:'admin' }, member = { id:'b', role:'player', token:'b' };
const start = Date.parse('2026-12-25T08:00:00+08:00');
const next = start + 72 * 3600000;
const call = (actor,input,now=start) => openDesign(session,actor,input,now);
const set = {action:'set', round:1, revision:0, prompt:'金题'};
assert.equal(call(member).question,null);
db.exec("INSERT INTO question_bank VALUES(2,'金','金题'),(3,'红','红题')");
assert.throws(()=>call(admin,{...set,prompt:'紫题'},start-1),{status:400});
assert.throws(()=>call(member,set,start-1),{status:403});
assert.equal(call(admin,set,start-1).question.prompt,'金题');
assert.equal(call(member,null,start-1).question,null);
const post = {action:'submit',round:1,revision:1,body:'作品'};
assert.throws(()=>call(member,post,start-1),{status:409});
assert.equal(call(member).prize,500);
assert.throws(()=>call({...member,role:'member'},post),{status:403});
assert.throws(()=>call({...member,token:'absent'},post),{status:403});
assert.throws(()=>call(admin,post),{status:403});
for (const field of ['withdrawn_round','down_round','eliminated_round','carried']) {
  db.exec(`UPDATE game_player SET ${field}=1`);
  assert.equal(call(member).eligible,false);
  assert.throws(()=>call(member,post),{status:403});
  db.exec(`UPDATE game_player SET ${field}=NULL`);
}
db.exec("INSERT INTO submission_forfeit VALUES('b')");
assert.throws(()=>call(member,post),{status:403});
db.exec('DELETE FROM submission_forfeit');
assert.equal(call(member,post).mine.body,'作品');
assert.equal(call(member,{...post,body:'修改'}).count,1);
db.exec("UPDATE game_player SET down_round=1");
assert.throws(()=>call(member,post),{status:403});
assert.equal(call(member).mine.body,'修改');
db.exec("UPDATE game_player SET down_round=NULL");
assert.equal(call(admin).mine,null);
assert.throws(()=>designEntries(session,member,1,0),{status:403});
call(admin,{...set,revision:1,prompt:'红题'});
assert.throws(()=>call(member,post),{status:409});
assert.equal(call(member,null,next-1).mine.prompt,'金题');
assert.throws(()=>call(member,post,next),{status:409});
const r = call(member,null,next);
assert.equal(r.round,2);
assert.equal(r.count,0);
assert.ok(['金','红'].includes(r.question.rarity));
assert.equal(call(member,null,next+1).question.prompt,r.question.prompt);
assert.equal(designEntries(session,admin,1,0).entries[0].body,'修改');
const judge = n=>({role:'judge',token:'judge'+n});
const read = ()=>designEntries(session,judge(1),2,0).entries;
const grade=(code,n,points,now=next)=>gradeDesign(session,judge(n),{code,points,round:2},now);
const submit=(id,body)=>call({...member,token:id,id},{...post,round:2,body},next);
submit('b','原稿');
const obsolete=read()[0].code;
grade(obsolete,1,0);
submit('b','新版');
assert.throws(()=>grade(obsolete,2,8),{status:409});
assert.equal(read()[0].graded,0);
for(const id of ['c','d','e']){
  db.prepare('INSERT INTO platform_user(id,nickname) VALUES(?,?)').run(id,id);
  db.prepare('INSERT INTO game_player VALUES(?,1,NULL,NULL,NULL,NULL,0)').run(id);
  submit(id,id);
}
for(const entry of read()){
  assert.equal(entry.nickname,'');
  assert.throws(()=>grade(entry.code,1,11),{status:400});
  assert.throws(()=>gradeDesign(session,member,{code:entry.code,points:10,round:2},next),{status:403});
  for(const n of [1,2,3]) grade(entry.code,n,entry.body==='e'?10:8.5);
  assert.throws(()=>grade(entry.code,4,7),{status:403});
}
db.exec("UPDATE game_player SET eliminated_round=1 WHERE token='e'");
const third=next+72*3600000;
const result=call(member,null,third).results[0];
assert.equal(result.winners.length,3);
assert.equal(result.winners.reduce((a,w)=>a+Math.round(w.amount*100),0),50000);
call(member,null,third);
assert.equal(db.prepare("SELECT ROUND(SUM(cash),2) AS n FROM game_player").get().n,521.5);
assert.equal(db.prepare("SELECT cash FROM game_player WHERE token='e'").get().cash,0);
assert.throws(()=>grade(read()[0].code,1,10,third),{status:409});
const fourth=third+72*3600000;
call(member,{...post,round:3},third);
const single=designEntries(session,judge(1),3,0).entries[0];
const scoreSingle=(n,now)=>gradeDesign(session,judge(n),{round:3,code:single.code,points:0},now);
scoreSingle(1,third);
scoreSingle(2,third);
const before=db.prepare("SELECT cash FROM game_player WHERE token='b'").get().cash;
assert.equal(call(member,null,fourth).results[0].round,2);
scoreSingle(3,fourth+1000);
assert.equal(db.prepare("SELECT cash FROM game_player WHERE token='b'").get().cash,Math.round((before+500)*100)/100);
assert.equal(call(member,null,fourth+2000).results[0].winners[0].amount,500);
db.exec("UPDATE game_round SET phase='finished'");
assert.equal(call(member,null,third+72*3600000).ended,true);
assert.equal(db.prepare('SELECT MAX(round) AS r FROM open_design_round').get().r,4);
const token='b'.repeat(64);
db.prepare('INSERT INTO platform_session VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),'b',Date.now()+60000);
const get = route => site.fetch(new Request('https://sjd-action.top/review/api/'+route,{headers:{authorization:'Bearer '+token}}),{DB:{withSession:()=>session}});
const res = await get('openDesign');
const data = await res.json();
assert.equal(res.status,200,JSON.stringify(data));
assert.deepEqual(data.bank,[]);
assert.equal(data.eligible,false);
assert.equal(data.prize,500);
assert.equal((await get('designEntries?round=1&page=0')).status,403);
console.log('跨局大比轮次、抽题、权限、投稿、改题及登录接口测试通过');
