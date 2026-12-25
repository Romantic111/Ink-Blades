import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {auditCombat} from './Ink & Blades-服务器/audit-combat.mjs';
import {rankCombat,settleField} from './Ink & Blades-服务器/field-actions.mjs';
const loss=(scores,reverse=false)=>{
  const group=scores.map((v,i)=>({base:v??0,token:i,team_id:i,qualified:v!==null,...(typeof v==='object'?v:{})}));
  const order=group.map(p=>p.token);
  return rankCombat(group,reverse?order.reverse():order).losers.map(p=>p.token);
};
for(const reverse of [true,false]){
  assert.deepEqual(loss([13.5,13.5],reverse),[]);
  assert.deepEqual(loss([16,13.5,13.5,10],reverse),[3]);
  assert.deepEqual(loss([13.5,{base:13,operator:'威龙',spirit:0.5}],reverse),[]);
  assert.deepEqual(loss([13.5,{base:13.5,operator:'威龙',spirit:1}],reverse),[0]);
  assert.deepEqual(loss([13.5,13.5,null],reverse),[2]);
  assert.deepEqual(loss([0.1+0.2,0.3],reverse),[]);
}
assert.deepEqual(loss([16,15,10,10]),[2,3]);
assert.deepEqual(loss([null,null]),[]);
const db=new DatabaseSync(':memory:');
const read=file=>readFileSync(new URL('./Ink & Blades-服务器/'+file,import.meta.url),'utf8');
for(const [,file] of read('server.mjs').matchAll(/'(\d{4}_[\w]+\.sql)'/g))db.exec(read(file));
const session={prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})})};
db.exec(`INSERT INTO game_round(id,match_id,phase,deadline,map_version,rules_version) VALUES(3,1,'review',0,2,2);
INSERT INTO review_round VALUES(3,1);
INSERT INTO account VALUES ('j','judge','甲'),('k','judge','乙'),('l','judge','丙');`);
for(const t of ['a','b']){
  db.exec(`INSERT INTO account VALUES('${t}','player','${t}');
    INSERT INTO registration(token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at) VALUES('${t}','${t}','${t}','${t}','蜂医','','','approved','0');
    INSERT INTO game_player(token,team_id,cell,cash,match_id,priority) VALUES('${t}','${t}','H2',21.5,1,${t==='a'?1:2});
    INSERT INTO action_record VALUES(3,'${t}','H2',0,'',1);
    INSERT INTO assignment(player,round,cell,prompt,code,kind,skill,confirmed) VALUES('${t}',3,'H2','题','${t}','normal','稿',1);
    INSERT INTO score(judge,code,base,spirit,decision,comment) SELECT token,'${t}',4.5,0,'qualified','通过' FROM account WHERE role='judge';`);
}
for(const stmt of await settleField(session,3,1))stmt.run();
assert.equal(db.prepare('SELECT COUNT(*) n FROM game_player WHERE down_round IS NOT NULL OR eliminated_round IS NOT NULL OR cash<>21.5').get().n,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM game_knockdown').get().n,0);
db.exec(`UPDATE game_player SET down_round=3,eliminated_round=3 WHERE token='b';
INSERT INTO game_knockdown VALUES('b',3,'a',0);
INSERT INTO match_origin SELECT token,1,6,priority,down_round FROM game_player;
UPDATE game_player SET match_id=6,down_round=down_round+150;`);
const report=auditCombat(db,'b');
assert.match(report.同分核查,/应受同分保护/);
assert.equal(report.同格复核.length,2);
assert.equal(report.实际对决,'第1局第3轮');
console.log('同分、威龙、弃权、实际结算及合局前记录复核通过');
