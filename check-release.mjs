import { readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, delimiter } from 'node:path';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('.', import.meta.url));
const options = ['help', 'tests-only', 'native', 'windows', 'android'];
const { values } = parseArgs({ options: Object.fromEntries(options.map(name => [name, { type: 'boolean' }])) });
if (values.help) {
  console.log('node check-release.mjs [--tests-only | --native --windows --android]\n默认运行全部测试、客户端构建和热更新校验。可组合追加原生 Windows、Tauri Windows 和 Android 发布打包。');
  process.exit(0);
}
if (values['tests-only'] && (values.native || values.windows || values.android)) {
  throw new Error('--tests-only 不能与安装包选项同时使用');
}
const tests = readdirSync(root).filter(name => /^test-.*\.mjs$/.test(name)).sort();
if (!tests.length) throw new Error('没有找到测试文件');
const env = { ...process.env };
const localTools = join(root, 'desktop/dist/test-tools/node_modules');
if (existsSync(localTools)) env.NODE_PATH = [env.NODE_PATH, localTools].filter(Boolean).join(delimiter);
const results = [];
function run(title, command, args) {
  console.log('\n▶ ' + title);
  const start = Date.now();
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  results.push({ title, ok: result.status === 0, seconds: ((Date.now() - start) / 1000).toFixed(1) });
}
function pack(title, script, ...args) {
  run(title, 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args]);
}
run('回归测试（' + tests.length + ' 个脚本）', process.execPath, ['--test', '--test-concurrency=1', ...tests]);
if (!values['tests-only']) {
  run('独立客户端构建', process.execPath, ['build-ui.mjs']);
  run('现有热更新包校验', process.execPath, ['build-ui.mjs', '--verify-hot-bundle']);
}
const packaging = values.native || values.windows || values.android;
if (packaging && results.some(item => !item.ok)) {
  console.error('基础检查未通过，已跳过打包。');
} else if (packaging) {
  if (values.native) {
    const tools = join(env.LOCALAPPDATA || '', 'tauri');
    pack('原生 MSI', 'desktop/build-native.ps1', '-Wix', env.INK_WIX_DIR || join(tools, 'WixTools-3.14.1'));
    pack('原生 EXE', 'desktop/build-native.ps1', '-MakeNsis', env.INK_MAKENSIS || join(tools, 'NSIS-3.13/makensis.exe'));
  }
  if (values.windows) pack('Tauri Windows', 'apps/client/scripts/build-win.ps1', '-Bundles', 'all');
  if (values.android) pack('Android 发布签名', 'apps/client/scripts/build-android.ps1');
}
console.log('\n检查结果');
for (const { title, ok, seconds } of results) console.log(ok ? '通过' : '失败', title, seconds + 's');
if (results.some(item => !item.ok)) process.exitCode = 1;
