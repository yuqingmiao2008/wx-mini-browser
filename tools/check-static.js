'use strict';
// 无 AppID 时的静态校验：JSON 合法、页面四件套齐全、WXML 标签闭合、
// 事件处理函数存在、WXSS 括号平衡、JS 语法正确
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const mp = path.join(root, 'miniprogram');
const errors = [];
const warns = [];

function read(p) { return fs.readFileSync(p, 'utf8'); }

// 1. JSON
const jsonFiles = [];
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) walk(full);
    else jsonFiles.push(full);
  }
}
walk(mp);
const allFiles = Array.from(new Set(jsonFiles));
for (const f of allFiles.filter((x) => x.endsWith('.json'))) {
  try { JSON.parse(read(f)); } catch (e) { errors.push(`JSON 解析失败 ${path.relative(root, f)}: ${e.message}`); }
}

// 2. 页面四件套
const appJson = JSON.parse(read(path.join(mp, 'app.json')));
for (const p of appJson.pages) {
  for (const ext of ['.js', '.wxml', '.json', '.wxss']) {
    const f = path.join(mp, p + ext);
    if (!fs.existsSync(f)) errors.push(`缺少文件 ${path.relative(root, f)}`);
  }
}

// 3. WXML 标签平衡 + 处理函数
const VOIDISH = new Set(['image', 'input', 'icon', 'progress', 'slider', 'switch', 'textarea', 'camera', 'live-player', 'live-pusher', 'map', 'canvas', 'web-view', 'ad']);
function checkWxml(file, jsFile) {
  const src = read(file);
  const js = fs.existsSync(jsFile) ? read(jsFile) : '';
  const stack = [];
  const handlers = new Set();
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) break;
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e === -1 ? src.length : e + 3; continue; }
    const gt = src.indexOf('>', lt + 1);
    if (gt === -1) { errors.push(`${path.relative(root, file)}: 未闭合的 '<'`); break; }
    const raw = src.slice(lt + 1, gt);
    i = gt + 1;
    if (raw[0] === '/') {
      const name = raw.slice(1).trim().split(/\s/)[0];
      const top = stack.pop();
      if (top !== name) errors.push(`${path.relative(root, file)}: 闭合标签不匹配 </${name}>，期望 </${top}>`);
      continue;
    }
    if (raw[0] === '!' || raw[0] === '?') continue;
    const selfClose = /\/\s*$/.test(raw);
    const name = raw.trim().split(/[\s/]/)[0];
    // 事件处理函数
    const re = /(?:bind|catch|capture-bind|capture-catch)[:a-zA-Z]*\s*=\s*"([a-zA-Z_$][\w$]*)"/g;
    let m;
    while ((m = re.exec(raw))) handlers.add(m[1]);
    if (selfClose || VOIDISH.has(name)) continue;
    stack.push(name);
  }
  if (stack.length) errors.push(`${path.relative(root, file)}: 有未闭合标签 ${stack.join(',')}`);
  for (const h of handlers) {
    if (h === 'true' || h === 'false') continue;
    const re = new RegExp('(^|[\\s,{])(async\\s+)?' + h.replace(/\$/g, '\\$') + '\\s*[:(]');
    if (!re.test(js)) errors.push(`${path.relative(root, jsFile)}: WXML 绑定了 ${h}，但 JS 中没有该函数`);
  }
}

for (const f of allFiles.filter((x) => x.endsWith('.wxml'))) {
  const js = f.replace(/\.wxml$/, '.js');
  checkWxml(f, js);
}

// 4. WXSS 括号
for (const f of allFiles.filter((x) => x.endsWith('.wxss'))) {
  const s = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  const open = (s.match(/{/g) || []).length;
  const close = (s.match(/}/g) || []).length;
  if (open !== close) errors.push(`${path.relative(root, f)}: 花括号不平衡 {=${open} }=${close}`);
}

// 5. JS 语法
for (const f of allFiles.filter((x) => x.endsWith('.js'))) {
  try { new vm.Script(read(f), { filename: f }); } catch (e) { errors.push(`JS 语法错误 ${path.relative(root, f)}: ${e.message}`); }
}

// 6. app.json 页面声明与目录一致
const declared = new Set(appJson.pages.map((p) => p + '.js'));
walk(path.join(mp, 'pages'));
for (const f of allFiles.filter((x) => x.endsWith('.js') && x.includes('/pages/'))) {
  const rel = path.relative(mp, f).replace(/\\/g, '/');
  if (!declared.has(rel)) warns.push(`页面未在 app.json 注册: ${rel}`);
}

console.log(`检查 ${allFiles.length} 个文件`);
if (warns.length) console.log('WARN:\n  ' + warns.join('\n  '));
if (errors.length) {
  console.log('FAIL (' + errors.length + '):\n  ' + errors.join('\n  '));
  process.exit(1);
}
console.log('PASS: JSON / 页面文件 / WXML 闭合 / 事件函数 / WXSS / JS 语法 全部通过');