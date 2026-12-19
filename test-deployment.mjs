import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

// 只复制部署清单中的文件，防止开发目录掩盖缺失依赖。
const source = new URL('./Ink & Blades-服务器/', import.meta.url);
const script = readFileSync(new URL('update-platform.sh', source), 'utf8');
const files = [...script.matchAll(/^files\+?=\(([^)]+)\)/gm)].flatMap(m => m[1].trim().split(/\s+/));
const dir = mkdtempSync(join(tmpdir(), 'ib-deploy-'));
let child;
try {
  for (const file of files) copyFileSync(new URL(file, source), join(dir, file));
  cpSync(new URL('client-hot/', source), join(dir, 'client-hot'), {recursive:true});
  child = spawn(process.execPath, ['server.mjs'], {
    cwd:dir, env:{SystemRoot:process.env.SystemRoot, TRID_PORT:'0', TRID_DATA:join(dir,'data')},
    stdio:['ignore','pipe','inherit']
  });
  const port = await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(Error('服务启动超时')), 15000);
    child.once('exit', code => { clearTimeout(timer); reject(Error('服务退出 '+code)); });
    child.stdout.on('data', data => {
      const match = String(data).match(/Local origin ready\s+\S+\s+(\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  for (const [path, marker] of [['/review/','id="review-access"'],['/profile.html','id="profile-card"'],['/api/platform/session','"user":null']]) {
    const res = await fetch('http://127.0.0.1:'+port+path);
    assert.ok(res.ok && (await res.text()).includes(marker), path);
  }
  const base = 'http://127.0.0.1:'+port;
  const manifest = JSON.parse(readFileSync(new URL('client-hot/manifest.json',source),'utf8'));
  const meta = await (await fetch(base+'/api/client/update')).json();
  assert.equal(meta.hotUpdate.hash,manifest.hash);
  assert.equal(meta.uiVersion,manifest.uiVersion);
  const html = readFileSync(new URL('client-hot/index.html',source),'utf8');
  for (const route of ['/','/client-hot/index.html']) {
    assert.equal(await (await fetch(base+route)).text(),html);
  }
  const main = html.match(/src="\.\/(assets\/index-[^"]+\.js)"/)[1];
  const js = await (await fetch(base+'/'+main)).text();
  const studio = js.match(/Studio-[\w-]+\.js/)[0];
  for (const prefix of ['/assets/','/client-hot/assets/']) {
    const chunk = await fetch(base+prefix+studio);
    assert.equal(chunk.status,200);
    assert.ok((await chunk.text()).includes('/api/portfolio/versions'));
  }
  console.log('部署清单、网页入口、工坊资源及版本检查通过');
} finally {
  if (child && child.exitCode === null && !child.signalCode) {
    const done = once(child,'exit');
    child.kill();
    await done;
  }
  rmSync(dir,{recursive:true,force:true});
}
