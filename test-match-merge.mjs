import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {toolbox} from './Ink & Blades-服务器/community-tools.mjs';
import {awardHeart,playerRecords} from './Ink & Blades-服务器/complete-rules.mjs';
const db=new DatabaseSync(':memory:');
const read=file=>readFileSync(new URL('./Ink & Blades-服务器/'+file,import.meta.url),'utf8');
for(const [,file] of read('server.mjs').matchAll(/'(\d{4}_[\w]+\.sql)'/g))db.exec(read(file));
let backups=0;
const session={
  backupMerge(){backups++},
  transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value}
    catch(e){db.exec('ROLLBACK');throw e}
  },
  prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),
    all:()=>({results:db.prepare(q).all(...args)}),run:()=>({meta:db.prepare(q).run(...args)})})})
};
const api=(op,groups,role='admin')=>toolbox(session,{nickname:'主办',role},{op,match:1,groups});
const one=q=>db.prepare(q).get();
for(let m=1;m<=5;m++){
  const r=(m-1)*30+3;
  db.exec(`INSERT INTO game_round(id,match_id,phase,deadline,map_version,rules_version) VALUES(${r},${m},'settled',0,2,2);
    INSERT INTO review_round(id,locked) VALUES(${r},1);
    INSERT INTO game_round_automation(round) VALUES(${r});
    INSERT INTO material_award VALUES(${m},'E4',${r},'p${m}_0',10);
    INSERT INTO switch_pull VALUES(${m},'${m===4?'E5':'G3'}',${r},'p${m}_0');`);
  for(let i=0;i<[0,11,6,7,10,6][m];i++){
    const t='p'+m+'_'+i;
    db.exec(`INSERT INTO account(token,role,name) VALUES('${t}','player','${t}');
      INSERT INTO game_player(token,team_id,cell,cash,match_id,priority) VALUES('${t}','M${m}-T${i%[0,8,4,4,4,5][m]}','H2',21.5,${m},${i})`);
  }
}
db.exec(`UPDATE game_round SET phase='review' WHERE id=63;
  UPDATE game_player SET down_round=93 WHERE token='p4_0';
  INSERT INTO game_knockdown VALUES('p4_0',93,'p4_1',1);
  INSERT INTO action_record VALUES(93,'p4_1','H2',0,'线索',1);`);
await assert.rejects(api('hold',null,'player'));
const plan=await api('hold');
assert.deepEqual(plan.merge.waiting,[3]);
assert.deepEqual(plan.merge.groups.map(x=>[x.players,x.teams]),[[21,12],[19,13]]);
await assert.rejects(api('merge',plan.merge.groups));
db.exec("UPDATE game_round SET phase='settled' WHERE id=63");
await assert.rejects(api('merge',[]));
db.exec("CREATE TRIGGER interrupt BEFORE INSERT ON game_round WHEN NEW.id=184 BEGIN SELECT RAISE(ABORT,'测试回滚'); END;");
await assert.rejects(api('merge',plan.merge.groups),/测试回滚/);
assert.equal(one("SELECT count(*) n FROM game_round WHERE phase='settled'").n,5);
db.exec('DROP TRIGGER interrupt');
// 管理页按前端结构序列化，队伍数字段在人数之前。
const preview=plan.merge.groups.map(({name,sources,teams,players,down,collisions})=>({name,sources,teams,players,down,collisions}));
await assert.rejects(api('merge',preview.map(g=>({...g,players:g.players+1}))),/人数或同格情况变化/);
const result=await api('merge',preview);
assert.equal(result.round,154);
assert.deepEqual(result.reminderOverview.map(x=>x.match),[6,7]);
assert.equal(one("SELECT count(*) n FROM game_player WHERE cell='H2' AND cash=21.5").n,40);
assert.equal(one("SELECT count(*) n FROM switch_pull WHERE match_id=6").n,2);
assert.equal(one("SELECT count(*) n FROM material_award WHERE match_id=6").n,1);
assert.equal(one("SELECT down_round FROM game_player WHERE token='p4_0'").down_round,153);
assert.equal(one("SELECT count(*) n FROM game_knockdown WHERE round=153").n,1);
assert.equal(one("SELECT count(*) n FROM assignment").n,0);
const record=await playerRecords(session,one("SELECT * FROM game_player WHERE token='p4_1'"),'move',154);
assert.equal(record.clues.length,1);
await api('undoMerge');
assert.equal(one("SELECT down_round FROM game_player WHERE token='p4_0'").down_round,93);
assert.equal(one("SELECT count(*) n FROM game_round WHERE phase='move'").n,5);
db.exec("INSERT INTO game_move VALUES(4,'p1_0','F2')");
await assert.rejects(api('hold'));
db.exec("DELETE FROM game_move");
await api('hold');
await api('merge',plan.merge.groups);
db.exec("INSERT INTO game_move VALUES(184,'p2_0','F2')");
await assert.rejects(api('undoMerge'));
db.exec("UPDATE game_round SET phase='settled' WHERE id IN (154,184); INSERT INTO game_heart_candidate VALUES(154,'p1_0',99,1)");
for(const stmt of awardHeart(session,154))stmt.run();
assert.equal(one('SELECT player FROM game_heart_winner').player,'p1_0');
assert.ok(backups>=3);
db.close();
console.log('PASS 五合二预约、阶段校验、合并回滚、第四轮撤销、物资去重、救援归属、线索和跨局奖励');
