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
const start=(status=200)=>request('/review/api/gameStart',{cookie:organizer,data:{},status}).then(r=>r.json);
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
assert.deepEqual(await start(),{startedMatches:5,waitingTeams:0});
assert.deepEqual(counts(),[8,8,8,8,6]);
db.exec("INSERT INTO review_round(id) VALUES(1)");
addTeams(9);
assert.deepEqual(await start(),{startedMatches:1,waitingTeams:1});
assert.match((await start(409)).error,/1 支队伍/);
addTeams(5);
assert.deepEqual(await start(),{startedMatches:1,waitingTeams:0});
assert.deepEqual(counts(),[8,8,8,8,6,8,6]);
assert.deepEqual(db.prepare('SELECT id FROM game_round ORDER BY id').all().map(row=>row.id),[1,31,61,91,121,151,181]);
console.log('PASS 38 teams fit five matches, partial batches leave a queue, late starts preserve earlier matches.');
}finally{
db?.close();
const ended=new Promise(resolve=>child.once('exit',resolve));
child.kill();
await ended;
rmSync(dir,{recursive:true,force:true});
}
