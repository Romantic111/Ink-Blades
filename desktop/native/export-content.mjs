import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const output = process.argv[2];
fs.mkdirSync(output, { recursive: true });
const client = path.join(repo, 'apps/client');
const publicDir = path.join(repo, 'Ink & Blades-前端源码/public');
function body(key) {
  return fs.readFileSync(path.join(publicDir, key), 'utf8').replaceAll('\r\n', '\n');
}
const images = ['match-map.png', 'organizer.jpg', 'judge.jpg', 'judge-fanye.jpg', 'judge-zhongzh.jpg',
  'operator-vyron.jpg', 'operator-claw.jpg', 'operator-uluru.jpg', 'operator-medic.jpg'];
for (const name of images) {
  fs.copyFileSync(path.join(client, 'src/assets/contest', name), path.join(output, name));
}
fs.copyFileSync(path.join(client, 'public/competition-rules.docx'), path.join(output, 'competition-rules.docx'));
const sections = {};
for (const [key, title] of Object.entries({
  announcements: '赛事公告', rules: '比赛规则', people: '赛事人员', map: '比赛地图',
})) {
  const main = body('/' + key + '.html').match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)[1];
  sections[title] = main.replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
    .replace(/<!--[^]*?-->/g, '').replace(/\s+/g, ' ')
    .replace(/<\/(?:h\d|p|li|tr|summary|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '   ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<')
    .split('\n').map(line => line.trim()).filter(Boolean).join('\r\n\r\n');
}
const roster = body('/operators.js').match(/const roster = \{([\s\S]*?)\n\};/)[1];
for (const row of roster.matchAll(/(\w+):\s*\[([^\]]+)\]/g)) {
  const [name,,role,skill,description,note] = Array.from(row[2].matchAll(/'([^']*)'/g), match => match[1]);
  sections['干员 · ' + name] = [role, skill, description, note].join('\r\n\r\n');
}
fs.writeFileSync(path.join(output, 'guide.json'), JSON.stringify(sections));
const files = ['guide.json', 'competition-rules.docx', ...images];
for (const name of files) {
  if (!fs.statSync(path.join(output, name)).size) throw new Error('资源为空：' + name);
}
for (const name of ['威龙', '骇爪', '乌鲁鲁', '蜂医']) {
  if (!sections['干员 · ' + name]?.trim()) throw new Error('缺少干员资料：' + name);
}
fs.writeFileSync(output + '.nsh', [
  '!macro InstallContent',
  ...files.map(name => '  File "${CONTENT}\\' + name + '"'),
  '!macroend',
  '!macro RemoveContent',
  ...files.map(name => '  Delete "$INSTDIR\\Content\\' + name + '"'),
  '!macroend', ''
].join('\n'));
const entries = files.map(name => '<File Source="$(var.Content)\\' + name + '" />');
fs.writeFileSync(process.argv[3], [
  '<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi"><Fragment>',
  '<DirectoryRef Id="INSTALLFOLDER"><Directory Id="AppContent" Name="Content" /></DirectoryRef>',
  '<ComponentGroup Id="ContentFiles">',
  '<Component Id="NativeContent" Directory="AppContent" Guid="{8aab00cc-bdcb-4d84-8744-e0731039bd34}" Win64="yes">',
  ...entries,
  '<RegistryValue Root="HKCU" Key="Software\\InkBlades\\NativeMSI" Name="Content" Value="1" Type="integer" KeyPath="yes" />',
  '<RemoveFolder Id="RemoveContent" On="uninstall" />',
  '</Component></ComponentGroup></Fragment></Wix>'
].join('\n'));
