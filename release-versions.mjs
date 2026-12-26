import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const native='apps/client/src-tauri/';
const cargo=native+'Cargo.toml', lock=native+'Cargo.lock';
const windows=native+'tauri.windows.conf.json', android=native+'tauri.conf.json';
const hot='Ink & Blades-服务器/client-hot/manifest.json';
const text=file=>readFileSync(file,'utf8');
const json=file=>JSON.parse(text(file));
const version=/^\d+\.\d+\.\d+$/;
const crate=/^\[package\]\s+name = "ink-blades-client"\s+version = "(\d+\.\d+\.\d+)"/m;
const locked=/^\[\[package\]\]\s+name = "ink-blades-client"\s+version = "(\d+\.\d+\.\d+)"/m;
export const versionFiles=[windows,android,hot,cargo,lock];

export function inventory(){
  const meta=json('Ink & Blades-服务器/client-releases.json');
  const manifest=json(hot);
  const rows={
    '网页客户端':json('apps/client/package.json').version,
    'Windows 客户端':json(windows).version,
    'Android 客户端':json(android).version,
    '热更新兼容版本':manifest.nativeVersion,
    '服务端兼容版本':meta.nativeVersion,
    'Rust 工程':text(cargo).match(crate)?.[1],
    'C# 原生客户端':text('desktop/native/MainWindow.cs').match(/AssemblyVersion\("(\d+\.\d+\.\d+)\.0"\)/)?.[1]
  };
  for(const [key,value] of Object.entries(rows)) assert.match(value??'',version,key+' 版本格式无效');
  assert.equal(rows['网页客户端'],manifest.uiVersion,'网页和热更新包版本不一致');
  assert.equal(rows['Windows 客户端'],meta.platformVersions.windows,'Windows 发布版本不一致');
  for(const key of ['Android 客户端','热更新兼容版本','服务端兼容版本'])
    assert.equal(rows[key],meta.platformVersions.android,key+' 与 Android 发布版本不一致');
  assert.equal(rows['Rust 工程'],text(lock).match(locked)?.[1],'Cargo 锁文件中的工程版本不一致');
  if(meta.platformVersions.windows===meta.platformVersions.android)
    assert.equal(rows['Rust 工程'],meta.platformVersions.android,'Rust 工程与双端统一版本不一致');
  return rows;
}

export function nextVersion(rows){
  const values=['Windows 客户端','Android 客户端','Rust 工程'].map(key=>rows[key].split('.').map(Number));
  const parts=values.sort((a,b)=>b[0]-a[0] || b[1]-a[1] || b[2]-a[2])[0];
  if(++parts[2]>=1000) throw Error('补丁号超出范围，请规划次版本');
  return parts.join('.');
}

// 仅更新当前工程的条目，保留依赖版本、格式及换行。
export function stageVersions(value){
  assert.match(value,version);
  const edits=[
    [windows,/"version"\s*:\s*"(\d+\.\d+\.\d+)"/],
    [android,/"version"\s*:\s*"(\d+\.\d+\.\d+)"/],
    [hot,/"nativeVersion"\s*:\s*"(\d+\.\d+\.\d+)"/],
    [cargo,crate],[lock,locked]
  ].map(([file,pattern])=>{
    const source=text(file);
    const updated=source.replace(pattern,(line,old)=>line.replace(old,value));
    assert.notEqual(updated,source,'无法更新 '+file);
    return [file,updated];
  });
  for(const [file,updated] of edits) writeFileSync(file,updated);
}
