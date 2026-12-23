// Windows 发布专用构建配置。所有生成文件都位于构建目录。
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const client = fileURLToPath(new URL('../', import.meta.url));
const src = join(client, 'src-tauri');
const output = join(src, 'target/release');
const target = resolve(process.env.CARGO_TARGET_DIR);
const release = join(target, 'release');
const stage = mkdtempSync(join(target, 'windows-'));
const crate = join(stage, 'src-tauri');
const layout = join(crate, 'layout');
const read = file => readFileSync(file, 'utf8');
const write = (file, text) => writeFileSync(file, text);
const run = (cmd, args, cwd = crate) => execFileSync(cmd, args, {cwd, stdio: 'inherit'});
const config = JSON.parse(read(join(src, 'tauri.conf.json')));
const win = JSON.parse(read(join(src, 'tauri.windows.conf.json')));
const version = win.version;
const ui = JSON.parse(read(join(client, 'package.json'))).version;
const bundles = process.argv[2] === 'all' ? ['msi','nsis'] : [process.argv[2]];
if (!bundles.every(b => ['msi','nsis'].includes(b))) throw Error('未知安装包类型');
const exe = 'ink-blades-client.exe';
const dll = 'ink_blades_client_lib.dll';
const dirs = ['resources','libs','versions'];
for (const dir of dirs) mkdirSync(join(layout, dir), {recursive:true});
for (const name of ['Cargo.toml','Cargo.lock','build.rs','src','capabilities','icons']) {
  cpSync(join(src,name), join(crate,name), {recursive:true});
}
process.env.TAURI_ENV_PLATFORM = 'windows';
process.chdir(client);
run(process.execPath, [join(client,'node_modules/vue-tsc/bin/vue-tsc.js'),'--noEmit'], client);
await build({
  root:client,
  build:{
    outDir:join(layout,'resources/web'), emptyOutDir:false, minify:false,
    cssMinify:false, assetsInlineLimit:0, reportCompressedSize:false,
    rollupOptions:{output:{manualChunks(id){if(id.includes('/node_modules/')) return 'vendor';}}}
  }
});
cpSync(join(src,'icons'),join(layout,'resources/icons'),{recursive:true});
write(join(layout,'versions/installed.json'),JSON.stringify({native:version,ui},null,2));
if (existsSync(join(client,'extensions'))) {
  dirs.push('extensions');
  cpSync(join(client,'extensions'),join(layout,'extensions'),{recursive:true});
}
if (process.env.INK_WEBVIEW2_FIXED) {
  const fixed = resolve(process.env.INK_WEBVIEW2_FIXED);
  if (!existsSync(join(fixed,'msedgewebview2.exe'))) throw Error('缺少固定版 WebView2 运行时');
  dirs.push('runtime');
  cpSync(fixed,join(layout,'runtime/WebView2'),{recursive:true});
  config.bundle.windows.webviewInstallMode = {type:'skip'};
}
config.version = version;
config.bundle.windows.nsis.compression = win.bundle.windows.nsis.compression;
config.build = {frontendDist:[]};
write(join(crate,'tauri.conf.json'),JSON.stringify(config));
const manifest = join(crate,'Cargo.toml');
write(manifest,read(manifest).replace(/^crate-type = .*$/m,'crate-type = ["cdylib"]'));
const lib = join(crate,'src/lib.rs');
const source = read(lib);
if (!source.includes('tauri::generate_context!()')) throw Error('请核对 Tauri 的构建上下文');
// 只替换暂存副本的资源打包宏，原有热更新层仍在磁盘资源层之前。
write(lib,source.replace('tauri::generate_context!()', 'tauri::generate_context!(assets = InstalledFiles)') + diskAssets());
write(join(crate,'src/main.rs'),launcher());
run('cargo',['build','--release','--locked','--features','tauri/custom-protocol','--lib','--bins']);
cpSync(join(release,dll),join(layout,'libs',dll));
config.bundle.resources = Object.fromEntries(dirs.map(dir=>['layout/'+dir+'/', dir+'/']));
write(join(crate,'tauri.conf.json'),JSON.stringify(config));
// 分别写入安装类型，保证启动器和承载 Tauri 的动态库一致。
const original = readFileSync(join(release,exe));
const binary = readFileSync(join(release,dll));
const marker = '__TAURI_BUNDLE_TYPE_VAR_UNK';
const offset = binary.indexOf(marker);
if (offset < 0 || binary.lastIndexOf(marker) !== offset) throw Error('无法定位客户端安装类型');

for (const kind of bundles) {
  write(join(release,exe),original);
  const tag = marker.slice(0,-3)+(kind==='msi'?'MSI':'NSS');
  binary.write(tag,offset,'ascii');
  write(join(layout,'libs',dll),binary);
  run(process.execPath,[join(client,'node_modules/@tauri-apps/cli/tauri.js'),'bundle','--bundles',kind],stage);
  const folder = join(release,'bundle',kind);
  const file = kind === 'nsis' ? 'InkBlades_'+version+'_x64-setup.exe' : 'InkBlades_'+version+'_x64_zh-CN.msi';
  mkdirSync(join(output,'bundle',kind),{recursive:true});
  if (kind === 'msi') {
    // 使用本次构建生成的 WiX 对象，关闭内置文件柜压缩。
    const wix = join(process.env.LOCALAPPDATA,'tauri','WixTools-3.14.1');
    // Tauri 打包后会还原启动器，重新链接前同步恢复 MSI 标记。
    const stamped = Buffer.from(original);
    const index = stamped.indexOf(marker);
    if (index < 0 || stamped.lastIndexOf(marker) !== index) throw Error('无法定位启动器安装类型');
    stamped.write(tag,index,'ascii');
    write(join(release,exe),stamped);
    try {
      run(join(wix,'light.exe'),['-nologo','-dcl:none','-sval','-spdb','-cultures:zh-cn',
      '-ext',join(wix,'WixUIExtension.dll'),'-ext',join(wix,'WixUtilExtension.dll'),
      '-loc','locale.wxl','-out',join(output,'bundle',kind,file),'main.wixobj'],join(release,'wix/x64'));
    } finally {
      write(join(release,exe),original);
    }
  } else cpSync(join(folder,file),join(output,'bundle',kind,file));
  const contents = readFileSync(join(output,'bundle',kind,file));
  if (contents.indexOf(tag) < 0 || contents.indexOf(tag) === contents.lastIndexOf(tag) || contents.includes(marker)) {
    throw Error('安装包类型标记不一致，已停止发布');
  }
  console.log('安装包',join(output,'bundle',kind,file));
}
write(join(release,exe),original);
cpSync(join(release,dll),join(layout,'libs',dll));
const unpacked = mkdtempSync(join(output,'unpacked-'+version+'-'));
cpSync(layout,unpacked,{recursive:true});
cpSync(join(release,exe),join(unpacked,exe));
console.log('免安装目录',unpacked);

function diskAssets(){
  const paths = readdirSync(join(layout,'resources/web'),{recursive:true,withFileTypes:true})
    .filter(f=>f.isFile()).map(f=>JSON.stringify(join(f.parentPath,f.name).slice(join(layout,'resources/web').length+1).replaceAll('\\','/')));
  return `
struct InstalledFiles;
impl tauri::Assets<tauri::Wry> for InstalledFiles {
    fn get(&self,key:&tauri::utils::assets::AssetKey)->Option<std::borrow::Cow<'_,[u8]>> {
        let path = key.as_ref().trim_start_matches('/');
        let path = if path.is_empty() {"index.html"} else {path};
        if !matches!(path,${paths.join(' | ')}) {return None}
        let root=std::env::current_exe().ok()?;
        std::fs::read(root.parent()?.join("resources/web").join(path)).ok().map(std::borrow::Cow::Owned)
    }
    fn iter(&self)->Box<tauri::utils::assets::AssetsIter<'_>> {Box::new(std::iter::empty())}
    fn csp_hashes(&self,_:&tauri::utils::assets::AssetKey)->Box<dyn Iterator<Item=tauri::utils::assets::CspHash<'_>>+'_> {
        Box::new(std::iter::empty())
    }
}
#[no_mangle]
pub extern "C" fn ink_start(){run()}
`;
}

// 启动器仅加载安装目录下的客户端动态库，不从当前工作目录查找。
function launcher(){
  return String.raw`
#![windows_subsystem="windows"]
use std::os::windows::ffi::OsStrExt;
#[link(name="kernel32")]
extern "system" {
    fn LoadLibraryExW(path:*const u16,file:usize,flags:u32)->usize;
    fn GetProcAddress(module:usize,symbol:*const u8)->*const ();
}
static INSTALLER: [u8;27] = *b"__TAURI_BUNDLE_TYPE_VAR_UNK";
fn main(){
    unsafe { std::ptr::read_volatile(&INSTALLER); }
    let exe=std::env::current_exe().unwrap();
    let root=exe.parent().unwrap();
    let runtime=root.join("runtime/WebView2");
    if runtime.join("msedgewebview2.exe").is_file(){
        std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER",runtime);
    }
    let file=root.join("libs").join("${dll}");
    let wide:Vec<u16>=file.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe{
        let module=LoadLibraryExW(wide.as_ptr(),0,0x100|0x1000);
        if module==0 {std::process::exit(2)}
        let entry=GetProcAddress(module,b"ink_start\0".as_ptr());
        if entry.is_null(){std::process::exit(3)}
        let start:extern "C" fn()=std::mem::transmute(entry);
        start();
    }
}
`;
}
