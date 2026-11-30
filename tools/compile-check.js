process.env.NODE_PATH = process.env.NODE_PATH || '';
const path = require('path');
const ci = require('miniprogram-ci');

(async () => {
  const root = path.join(__dirname, '..');
  const project = new ci.Project({
    appid: 'wx1234567890abcdef',
    type: 'miniProgram',
    projectPath: root + '/',
    privateKeyPath: '/data/data/com.termux/files/home/mp-test/private.key',
    ignores: ['node_modules/**/*', 'server/**/*', 'test/**/*', 'tools/**/*'],
  });
  // 离线校验：跳过 appid 远程校验（无真实 AppID 时仍跑本地编译）
  try {
    const cfg = require('miniprogram-ci/dist/config/config');
    project.attr = async () => cfg.DefaultProjectAttr;
  } catch (e) { console.log('patch attr failed', e.message); }

  try {
    const out = await ci.getCompiledResult({ project, setting: { es6: true, minify: false } });
    const keys = Object.keys(out);
    console.log('COMPILE OK, files:', keys.length);
    console.log(keys.filter((k) => /app\.json|home|browse|settings|list/.test(k)).slice(0, 20).join('\n'));
    for (const k of keys.filter((x) => x.endsWith('.json') && !x.includes('project.config')).slice(0, 3)) {
      console.log('---', k, out[k].toString().slice(0, 120));
    }
  } catch (e) {
    console.log('COMPILE FAIL:', e.message);
    if (e.stack) console.log(e.stack.split('\n').slice(0, 6).join('\n'));
  }
})();