// 停服前完成所有安装包的校验。新版本使用独立文件名，保留旧版以便回滚。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, readFileSync, mkdirSync, mkdtempSync, chmodSync, renameSync, rmSync, lstatSync } from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

async function digest(file) {
  if (!lstatSync(file,{throwIfNoEntry:false})?.isFile()) return '';
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function download(url,file) {
  execFileSync('curl',['--fail','--show-error','--silent','--location','--proto','=https',
    '--proto-redir','=https','--retry','3','--connect-timeout','20','--max-time','600',
    '--max-filesize','536870912','--output',file,url],{stdio:'inherit'});
}

export async function sync(config,dir,get=download) {
  const {windows,android}=config.platformVersions;
  const {tag,sha256}=config.installers;
  if (!isAbsolute(dir) || ![windows,android].every(v=>/^\d+\.\d+\.\d+$/.test(v)) ||
      tag!=='client-win-'+windows+'-android-'+android) throw Error('安装包版本或目录配置错误');
  const names=['InkBlades_'+windows+'_x64-setup.exe','InkBlades_'+windows+'_x64_zh-CN.msi',
    'InkBlades_'+android+'_android.apk'];
  if (!lstatSync(dir,{throwIfNoEntry:false})) {
    mkdirSync(dir,{recursive:true});
    chmodSync(dir,0o755);
  }
  const stage=mkdtempSync(join(dir,'.incoming-'));
  const pending=[];
  try {
    for (const name of names) {
      const expected=sha256[name];
      if (!/^[a-f0-9]{64}$/.test(expected)) throw Error('缺少校验值 '+name);
      if (await digest(join(dir,name))===expected) continue;
      console.log('下载并校验',name);
      const file=join(stage,name);
      await get('https://github.com/Romantic111/Ink-Blades/releases/download/'+tag+'/'+name,file);
      if (await digest(file)!==expected) throw Error('安装包校验失败 '+name);
      chmodSync(file,0o644);
      pending.push(name);
    }
    for (const name of pending) renameSync(join(stage,name),join(dir,name));
    console.log('客户端安装包已校验，新增或修复 '+pending.length+' 个');
  } finally {
    rmSync(stage,{recursive:true,force:true});
  }
}

if (import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const config=JSON.parse(readFileSync(new URL('./client-releases.json',import.meta.url),'utf8'));
  if (process.argv[2]==='--verify') {
    const payload=JSON.parse(readFileSync(0,'utf8'));
    for (const [key,url] of Object.entries(payload.downloads)) {
      const hash=config.installers.sha256[url.slice('/downloads/'.length)];
      if (!hash || payload.sha256?.[key]!==hash) process.exit(1);
    }
    if (Object.keys(payload.downloads).length!==3) process.exit(1);
  } else {
    await sync(config,process.argv[2]);
  }
}
