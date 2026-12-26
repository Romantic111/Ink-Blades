import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const root = new URL('./Ink & Blades-服务器/', import.meta.url);
const files = readdirSync(root).filter(name => /^\d{4}_.*\.sql$/.test(name)).sort();
const server = readFileSync(new URL('server.mjs', root), 'utf8');
const registered = [...server.matchAll(/['"](\d{4}_[\w-]+\.sql)['"]/g)].map(match => match[1]);
assert.ok(files.length > 0, '没有找到迁移文件');
assert.deepEqual(registered, files, '服务端迁移清单与目录文件或执行顺序不一致');
const db = new DatabaseSync(':memory:');
try {
  for (const [index, name] of files.entries()) {
    assert.equal(Number(name.slice(0, 4)), index, '迁移编号重复或不连续：' + name);
    db.exec(readFileSync(new URL(name, root), 'utf8'));
  }
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  console.log(files.length + ' 个迁移文件及空库完整性检查通过');
} finally {
  db.close();
}
