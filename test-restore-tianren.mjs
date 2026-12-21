import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { restoreTianren } from './Ink & Blades-服务器/restore-tianren.mjs';

const db=new DatabaseSync(':memory:');
const read=name=>readFileSync(new URL('./Ink & Blades-服务器/'+name,import.meta.url),'utf8');
for(const [,file] of read('server.mjs').matchAll(/'(\d{4}_[\w]+\.sql)'/g)) db.exec(read(file));
db.exec(`
  INSERT INTO account(token,role,name) VALUES('a','player','天任');
  INSERT INTO platform_user(id,qq,nickname,nickname_key,password_hash,uid) VALUES('a','10001','天任','天任','test',1001);
  INSERT INTO registration(id,token,nickname,qq,team,operator,teammate1,teammate2,status,submitted_at)
    VALUES(25,'a','天任','10001','单人','威龙','','','cancelled','test');
  INSERT INTO game_round(id,deadline,phase,match_id) VALUES(3,0,'settled',1),(4,0,'move',1);
  INSERT INTO game_player(token,team_id,cell,cash,team_name,withdrawn_round,carried)
    VALUES('a','M1-T2','E2',88,'小队',3,0);
  INSERT INTO submission_deadline(round,deadline) VALUES(3,0);
  INSERT INTO submission_forfeit VALUES('a',3);
  INSERT INTO game_move VALUES(3,'a','D1');
`);
assert.throws(()=>restoreTianren(db),/已有选格/);
db.exec("DELETE FROM game_move; CREATE TRIGGER stop_update BEFORE UPDATE OF cell ON game_player BEGIN SELECT RAISE(ABORT,'中止'); END;");
assert.throws(()=>restoreTianren(db),/中止/);
assert.equal(db.prepare('SELECT status FROM registration WHERE id=25').get().status,'cancelled');
assert.equal(db.prepare('SELECT count(*) n FROM contest_member').get().n,0);
db.exec('DROP TRIGGER stop_update');
assert.match(restoreTianren(db),/已恢复/);
assert.equal(db.prepare("SELECT cell FROM game_move WHERE round=4 AND player='a'").get().cell,'H2');
assert.equal(db.prepare("SELECT cash FROM game_player WHERE token='a'").get().cash,88);
db.exec("UPDATE game_player SET cell='I2' WHERE token='a'");
assert.match(restoreTianren(db),/未重复/);
assert.equal(db.prepare("SELECT cell FROM game_player WHERE token='a'").get().cell,'I2');
// 模拟此前迁移已恢复队籍、第三轮未选格的情况。
db.exec(`
  DELETE FROM contest_audit;
  DELETE FROM game_move;
  INSERT INTO game_round(id,deadline,phase,match_id) VALUES(63,0,'submission',3);
  UPDATE game_player SET match_id=3,cell='F2',cash=21.5 WHERE token='a';
  INSERT INTO action_record VALUES(63,'a','F2',0,NULL,0);
  INSERT INTO game_move VALUES(63,'a','D2');
`);
assert.throws(()=>restoreTianren(db),/已有选格/);
db.exec("DELETE FROM game_move WHERE round=63");
assert.match(restoreTianren(db),/已补选/);
assert.equal(db.prepare("SELECT cell FROM game_move WHERE round=63 AND player='a'").get().cell,'H2');
assert.equal(db.prepare("SELECT cell FROM action_record WHERE round=63 AND acted=1").get().cell,'H2');
assert.equal(db.prepare("SELECT cash FROM game_player WHERE cell='H2'").get().cash,21.5);
db.close();
console.log('通过：漏选格身份校验、恢复队籍与位置、异常回滚和重复执行。');
