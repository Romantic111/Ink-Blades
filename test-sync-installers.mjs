import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sync } from './Ink & Blades-服务器/sync-installers.mjs';

const root=mkdtempSync(join(tmpdir(),'ink-sync-'));
const dir=join(root,'downloads');
const names=['InkBlades_2.0.1_x64-setup.exe','InkBlades_2.0.1_x64_zh-CN.msi','InkBlades_1.0.1_android.apk'];
const config={platformVersions:{windows:'2.0.1',android:'1.0.1'},installers:{
  tag:'client-win-2.0.1-android-1.0.1',
  sha256:Object.fromEntries(names.map(name=>[name,createHash('sha256').update(name).digest('hex')]))
}};
let calls=0;
function fetchFile(url,file) {
  calls++;
  assert.ok(url.startsWith('https://github.com/Romantic111/Ink-Blades/releases/download/'+config.installers.tag+'/'));
  writeFileSync(file,url.split('/').pop());
}
try {
  await assert.rejects(sync(config,dir,(url,file)=>url.endsWith('.apk')?writeFileSync(file,'bad'):fetchFile(url,file)),/校验失败/);
  assert.deepEqual(readdirSync(dir),[]);
  calls=0;
  await sync(config,dir,fetchFile);
  await sync(config,dir,fetchFile);
  assert.equal(calls,3);
  writeFileSync(join(dir,'old.apk'),'old');
  writeFileSync(join(dir,names[0]),'bad');
  await assert.rejects(sync(config,dir,()=>{throw Error('offline')}),/offline/);
  await sync(config,dir,fetchFile);
  assert.equal(calls,4);
  for (const name of names) assert.equal(readFileSync(join(dir,name),'utf8'),name);
  assert.equal(readFileSync(join(dir,'old.apk'),'utf8'),'old');
  console.log('安装包同步测试通过');
} finally {
  rmSync(root,{recursive:true,force:true});
}
