import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ink-native-'));
const output = join(dir, 'Content');
const wix = join(dir, 'content.wxs');
try {
  execFileSync(process.execPath, ['desktop/native/export-content.mjs', output, wix]);
  const msi = readFileSync(wix, 'utf8');
  const exe = readFileSync(output + '.nsh', 'utf8');
  const source = readFileSync('desktop/native/Community.cs', 'utf8');
  const names = new Set([...source.matchAll(/"([\w.-]+\.(?:png|jpg|docx|json))"/g)].map(m => m[1]));
  assert.ok(names.size >= 11);
  for (const name of names) {
    assert.ok(readFileSync(join(output, name)).length, name);
    assert.ok(msi.includes('$(var.Content)\\' + name + '"'), name);
    assert.ok(exe.includes('File "${CONTENT}\\' + name + '"'), name);
    assert.ok(exe.includes('Delete "$INSTDIR\\Content\\' + name + '"'), name);
  }
  const guide = JSON.parse(readFileSync(join(output, 'guide.json')));
  for (const title of ['赛事公告', '比赛规则', '赛事人员', '比赛地图']) assert.ok(guide[title]?.trim(), title);
  assert.deepEqual(readFileSync(join(output, 'competition-rules.docx')), readFileSync('apps/client/public/competition-rules.docx'));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
