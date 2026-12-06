import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPlatformPassword, isPlatformPassword } from './platform.mjs';

try {
  const rawUid = process.argv[2];
  const uid = Number(rawUid);
  if (process.argv.length !== 3 || !/^[0-9]+$/.test(rawUid) || !Number.isSafeInteger(uid) || uid < 1) {
    throw new Error('请输入有效的平台 UID。');
  }
  const password = readFileSync(0, 'utf8');
  if (!isPlatformPassword(password)) throw new Error('密码长度须为 8–128 位。');
  const path = join(process.env.TRID_DATA || '/var/lib/sjd-action', 'competition.sqlite');
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error('找不到数据库：' + path);

  const hash = await hashPlatformPassword(password);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
    try {
      const user = db.prepare('SELECT id FROM platform_user WHERE uid=?').get(uid);
      if (!user) throw new Error('找不到 UID ' + uid + '。');
      db.prepare('UPDATE platform_user SET password_hash=? WHERE id=?').run(hash, user.id);
      db.prepare('DELETE FROM platform_session WHERE user_id=?').run(user.id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
  console.log('已重置 UID ' + uid + ' 的密码，原登录会话已失效。');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
