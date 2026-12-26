// 在发布机执行，安装包仅作为 GitHub Release 附件上传。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = 'Romantic111/Ink-Blades';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const config = join(root,'Ink & Blades-服务器/client-releases.json');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const release = read(config);
const native = join(root,'apps/client/src-tauri');
const windows = read(join(native,'tauri.windows.conf.json')).version;
const android = read(join(native,'tauri.conf.json')).version;
if (![windows,android].every(v => /^\d+\.\d+\.\d+$/.test(v))) throw Error('版本号无效');
const tag = 'client-win-' + windows + '-android-' + android;
const files = [
  'InkBlades_' + windows + '_x64-setup.exe',
  'InkBlades_' + windows + '_x64_zh-CN.msi',
  'InkBlades_' + android + '_android.apk',
];
if (!process.argv[2]) throw Error('请指定包含三个已签发安装包的目录');
const packages = files.map(name => {
  const data = readFileSync(join(process.argv[2], name));
  if (data.length < 1024*1024) throw Error('安装包不完整 ' + name);
  return {name,data,hash:createHash('sha256').update(data).digest('hex')};
});
for (const {name,hash} of packages) {
  const previous = release.installers?.sha256?.[name];
  if (previous && previous !== hash) throw Error('同版本安装包不可覆盖，请递增版本或沿用原文件 '+name);
}
function saveManifest() {
  release.nativeVersion = android;
  if (release.platformVersions.windows!==windows || release.platformVersions.android!==android) {
    release.previousPlatformVersions = release.platformVersions;
  }
  release.platformVersions = {windows,android};
  release.installers = {tag,sha256:Object.fromEntries(packages.map(p=>[p.name,p.hash]))};
  writeFileSync(config,JSON.stringify(release,null,2)+'\n');
}
if (process.argv[3] === '--prepare') {
  release.notes = process.env.INK_RELEASE_NOTES || ('Windows '+windows+' 与 Android '+android+'，内置网页 '+read(join(root,'apps/client/package.json')).version+'。');
  saveManifest();
  process.exit(0);
}
const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const commit = git('rev-parse','HEAD');
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || execFileSync('git',['credential','fill'],{
  input:'protocol=https\nhost=github.com\npath='+repo+'.git\n\n',encoding:'utf8',cwd:root,
  env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}
}).match(/^password=(.+)$/m)?.[1];
if (!token) throw Error('请在发布机登录 GitHub');
async function api(path,method='GET',body) {
  const upload = Buffer.isBuffer(body);
  const host = upload ? 'uploads.github.com' : 'api.github.com';
  const response = await fetch('https://'+host+'/repos/'+repo+'/releases'+path,{
    method, redirect:'error',signal:AbortSignal.timeout(600000),
    headers:{Authorization:'Bearer '+token,'Content-Type':upload?'application/octet-stream':'application/json'},
    body:upload?body:JSON.stringify(body),
  });
  if (!response.ok) throw Error(method+' '+path+' HTTP '+response.status+' '+(await response.json()).message);
  return response.json();
}
let item = (await api('?per_page=100')).find(r=>r.tag_name===tag);
if (!item) item = await api('','POST',{tag_name:tag,target_commitish:commit,draft:true,
  name:'Ink & Blades Windows '+windows+' / Android '+android,body:release.notes});
for (const {name,data,hash} of packages) {
  let asset = item.assets.find(a=>a.name===name);
  if (!asset && item.draft) asset = await api('/'+item.id+'/assets?name='+encodeURIComponent(name),'POST',data);
  if (asset?.digest !== 'sha256:'+hash || asset.size !== data.length) throw Error('附件校验失败，请检查版本与文件 '+name);
  console.log('附件已校验',name);
}
if (item.draft) item = await api('/'+item.id,'PATCH',{draft:false});
if (item.draft) throw Error('发布仍为草稿');
saveManifest();
console.log(item.html_url);
