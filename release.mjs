import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const {values: args}=parseArgs({options:{
  publish:{type:'boolean'},resume:{type:'boolean'},'verify-online':{type:'boolean'},
  'verify-local':{type:'string'},'dry-run':{type:'boolean'},help:{type:'boolean'}
}});
if(Object.keys(args).length>1) throw Error('请只选择一种操作');
if(args.help){
  console.log('node release.mjs [--dry-run | --publish | --resume | --verify-online | --verify-local <目录>]');
  process.exit(0);
}
const native='apps/client/src-tauri', scripts='apps/client/scripts/';
const win=native+'/tauri.windows.conf.json', android=native+'/tauri.conf.json';
const server='Ink & Blades-服务器/', config=server+'client-releases.json', hot=server+'client-hot/manifest.json';
const paths=[win,android,hot,config];
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const git=(...params)=>execFileSync('git',params,{encoding:'utf8'}).trim();
const run=(program,...params)=>execFileSync(program,params,{stdio:'inherit'});
const node=(...params)=>run(process.execPath,...params);
const ps=(file,...params)=>run('powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',scripts+file,...params);
const release=read(config);
const current=release.platformVersions;
const tagOf=v=>'client-win-'+v.windows+'-android-'+v.android;
const files=v=>({
  windowsExe:'InkBlades_'+v.windows+'_x64-setup.exe',
  windowsMsi:'InkBlades_'+v.windows+'_x64_zh-CN.msi',
  androidApk:'InkBlades_'+v.android+'_android.apk'
});
function bump(version){
  assert.match(version,/^\d+\.\d+\.\d+$/);
  const parts=version.split('.').map(Number);
  if(++parts[2]>=1000) throw Error('补丁号超出范围，请规划次版本');
  return parts.join('.');
}
function checkVersions(v){
  assert.equal(read(win).version,v.windows);
  assert.equal(read(android).version,v.android);
  assert.equal(read(hot).nativeVersion,v.android);
  const meta=read(config);
  assert.equal(meta.nativeVersion,v.android);
  assert.equal(meta.installers.tag,tagOf(v));
  assert.deepEqual(Object.keys(meta.installers.sha256).sort(),Object.values(files(v)).sort());
}
function verifyLocal(dir,v){
  checkVersions(v);
  for(const name of Object.values(files(v))){
    const hash=createHash('sha256').update(readFileSync(join(dir,name))).digest('hex');
    assert.equal(hash,read(config).installers.sha256[name],name+' 校验失败');
    console.log('已校验',name);
  }
  ps('verify-apk.ps1',join(dir,files(v).androidApk),v.android);
}
async function verifyOnline(){
  const base='https://sjd-action.top';
  const get=async path=>{
    const response=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(300000)});
    assert.equal(response.status,200,path);
    return response;
  };
  const meta=await (await get('/api/client/update')).json();
  assert.deepEqual(meta.platformVersions,current);
  for(const [key,name] of Object.entries(files(current))){
    const path='/downloads/'+name;
    assert.equal(meta.downloads[key],path);
    const sha=createHash('sha256');
    for await(const chunk of (await get(path)).body) sha.update(chunk);
    assert.equal(sha.digest('hex'),release.installers.sha256[name],name);
    console.log('官网下载校验通过',name);
  }
}
function setVersion(path,key,value){
  const source=readFileSync(path,'utf8');
  const pattern=new RegExp('("'+key+'"\\s*:\\s*")[\\d.]+(")');
  const changed=source.replace(pattern,(_,start,end)=>start+value+end);
  assert.notEqual(source,changed,path);
  writeFileSync(path,changed);
}
function build(dir,v){
  const names=files(v);
  const historical=!process.env.INK_ANDROID_KEYSTORE;
  if(historical && !existsSync(native+'/gen/android/debug.keystore')) throw Error('缺少历史签名密钥，禁止重新生成');
  if(!historical && !process.env.INK_ANDROID_KEY_ALIAS) throw Error('缺少签名别名');
  mkdirSync(dir,{recursive:true});
  setVersion(win,'version',v.windows);
  setVersion(android,'version',v.android);
  setVersion(hot,'nativeVersion',v.android);
  ps('build-win.ps1','-Bundles','all');
  const bundle=native+'/target/release/bundle/';
  copyFileSync(bundle+'nsis/'+names.windowsExe,join(dir,names.windowsExe));
  copyFileSync(bundle+'msi/'+names.windowsMsi,join(dir,names.windowsMsi));
  if(historical) console.log('沿用线上调试签名，构建后核对证书指纹');
  ps('build-android.ps1',...(historical?['-TestSigning']:[]));
  const apk=native+'/gen/android/app/build/outputs/apk/universal/release/app-universal-'+(historical?'test':'release')+'-signed.apk';
  copyFileSync(apk,join(dir,names.androidApk));
  node(scripts+'publish-installers.mjs',dir,'--prepare');
}
function publish(){
  assert.equal(git('branch','--show-current'),'main');
  assert.equal(git('status','--porcelain','--untracked-files=no'),'','请先提交已跟踪文件的改动');
  assert.ok(['https://github.com/Romantic111/Ink-Blades.git','git@github.com:Romantic111/Ink-Blades.git'].includes(git('remote','get-url','--push','origin')));
  // 发布机可能只配置了 GitHub 登录，未配置本地提交署名。
  const identity = git('config','--list','--name-only').split('\n');
  if(!identity.some(line=>line.startsWith('user.name')) && !process.env.GIT_AUTHOR_NAME && !process.env.GIT_COMMITTER_NAME)
    process.env.GIT_AUTHOR_NAME=process.env.GIT_COMMITTER_NAME='Ink & Blades Release';
  if(!identity.some(line=>line.startsWith('user.email')) && !process.env.GIT_AUTHOR_EMAIL && !process.env.GIT_COMMITTER_EMAIL)
    process.env.GIT_AUTHOR_EMAIL=process.env.GIT_COMMITTER_EMAIL='release@ink-blades.invalid';
  git('var','GIT_AUTHOR_IDENT');
  git('var','GIT_COMMITTER_IDENT');
  git('fetch','origin','main');
  const head=git('rev-parse','HEAD');
  const remote=git('rev-parse','origin/main');
  const v=args.resume?current:next;
  const tag=tagOf(v),dir=resolve('desktop/dist',tag);
  if(args.resume){
    assert.equal(git('log','-1','--format=%s'),'发布 '+tag);
    assert.ok(remote===head || remote===git('rev-parse','HEAD^'));
  } else {
    assert.equal(head,remote,'请先同步主分支');
    assert.equal(git('ls-remote','--tags','origin','refs/tags/'+tag),'','版本标签已存在');
    node('build-ui.mjs','--verify-hot-bundle');
  }
  const backup=paths.map(p=>[p,readFileSync(p)]);
  try {
    if(!args.resume) build(dir,v);
    verifyLocal(dir,v);
    node('check-release.mjs');
    process.env.NODE_PATH=[process.env.NODE_PATH,resolve('desktop/dist/test-tools/node_modules')].filter(Boolean).join(delimiter);
    node('test-mobile-navigation.mjs','--upgrade');
    if(!args.resume){
      git('diff','--check','--',...paths);
      git('commit','-m','发布 '+tag,'--',...paths);
    }
  } catch(error){
    if(!args.resume && git('rev-parse','HEAD')===head) for(const [p,bytes] of backup) writeFileSync(p,bytes);
    throw error;
  }
  // 标签和附件完成后才更新主分支，上传中断时复用同一批文件。
  try {
    run('git','push','origin','HEAD:refs/tags/'+tag);
    node(scripts+'publish-installers.mjs',dir);
    git('diff','--exit-code','--',...paths);
    run('git','push','origin','main');
  } catch(error){
    console.error('保留安装包及发布提交，排除问题后执行 node release.mjs --resume');
    throw error;
  }
  console.log('服务器执行 sudo ink-admin update 后，在本地运行 node release.mjs --verify-online');
}
checkVersions(current);
const next=args.resume ? current : {windows:bump(current.windows),android:bump(current.android)};
if(args['verify-online']) await verifyOnline();
else if(args['verify-local']!==undefined) verifyLocal(resolve(args['verify-local']),current);
else if(args.publish || args.resume) publish();
else console.log('仅预览，未修改或上传文件。下一版',tagOf(next),Object.values(files(next)));
