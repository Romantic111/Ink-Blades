import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const dir=mkdtempSync(join(tmpdir(),'ink-release-'));
const config='Ink & Blades-服务器/client-releases.json';
const hot='Ink & Blades-服务器/client-hot/manifest.json';
const native='apps/client/src-tauri/';
const publisher='apps/client/scripts/publish-installers.mjs';
const run=(...args)=>execFileSync(process.execPath,args,{cwd:dir,encoding:'utf8'});
const read=path=>JSON.parse(readFileSync(join(dir,path),'utf8'));
const write=(path,obj)=>writeFileSync(join(dir,path),JSON.stringify(obj));
try {
  for(const path of ['release.mjs',publisher,config,hot,native+'tauri.conf.json',native+'tauri.windows.conf.json','apps/client/package.json']){
    cpSync(path,join(dir,path));
  }
  const previous=read(config);
  assert.match(run('release.mjs','--dry-run'),/仅预览/);
  assert.deepEqual(read(config),previous);
  const change=(path,version)=>write(path,{...read(path),version});
  change(native+'tauri.windows.conf.json','9.1.10');
  change(native+'tauri.conf.json','9.1.9');
  write(hot,{...read(hot),nativeVersion:'9.1.9'});
  assert.notEqual(spawnSync(process.execPath,['release.mjs'],{cwd:dir}).status,0);
  mkdirSync(join(dir,'packages'));
  const data=Buffer.alloc(1024*1024,7);
  const names=['InkBlades_9.1.10_x64-setup.exe','InkBlades_9.1.10_x64_zh-CN.msi','InkBlades_9.1.9_android.apk'];
  for(const name of names) writeFileSync(join(dir,'packages',name),data);
  run(publisher,'packages','--prepare');
  const result=read(config);
  assert.deepEqual(result.previousPlatformVersions,previous.platformVersions);
  assert.equal(result.nativeVersion,'9.1.9');
  for(const name of names) assert.equal(result.installers.sha256[name],createHash('sha256').update(data).digest('hex'));
  assert.match(run('release.mjs'),/client-win-9\.1\.11-android-9\.1\.10/);
  writeFileSync(join(dir,'packages',names[0]),Buffer.alloc(data.length));
  const conflict=spawnSync(process.execPath,[publisher,'packages','--prepare'],{cwd:dir,encoding:'utf8'});
  assert.notEqual(conflict.status,0);
  assert.match(conflict.stderr,/同版本安装包不可覆盖/);
  assert.deepEqual(read(config),result);
  console.log('发布预览、版本一致性、清单生成及同版本防覆盖通过');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
