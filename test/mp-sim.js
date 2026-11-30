'use strict';
// 无微信客户端时，用 mock wx + 真实 HTTP 后端跑页面逻辑
const path = require('node:path');
const http = require('node:http');

const BASE = 'http://127.0.0.1:8088';
const mem = {};
const logs = [];

global.wx = {
  getWindowInfo: () => ({ statusBarHeight: 24, screenHeight: 800, safeArea: { bottom: 780 } }),
  getStorageSync: (k) => (mem[k] === undefined ? '' : mem[k]),
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: (k) => { delete mem[k]; },
  getClipboardData: (o) => o.success({ data: 'https://example.com' }),
  request: (o) => {
    const body = JSON.stringify(o.data || {});
    const u = new URL(o.url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: o.method || 'GET',
      headers: Object.assign({ 'content-type': 'application/json' }, o.header || {}),
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { o.success({ statusCode: res.statusCode, data: JSON.parse(Buffer.concat(chunks).toString()) }); }
        catch (e) { o.fail({ errMsg: 'bad json' }); }
      });
    });
    req.on('error', (e) => o.fail({ errMsg: e.message }));
    req.end(body);
  },
  navigateTo: (o) => logs.push('navigateTo ' + o.url),
  navigateBack: () => logs.push('navigateBack'),
  setNavigationBarTitle: (o) => logs.push('title ' + o.title),
  showToast: (o) => logs.push('toast ' + o.title),
  showModal: (o) => { logs.push('modal ' + o.title); if (o.success) o.success({ confirm: true }); },
  showActionSheet: (o) => { if (o.success) o.success({ tapIndex: 0 }); },
  previewImage: () => {},
  setClipboardData: () => {},
  stopPullDownRefresh: () => {},
};

const appStub = { globalData: { theme: 'dark', lastDoc: null } };
global.getApp = () => appStub;

let captured = null;
global.Page = (def) => { captured = def; };
global.App = () => {};

function loadPage(rel, options) {
  const full = path.join(__dirname, '..', rel);
  delete require.cache[require.resolve(full)];
  captured = null;
  require(full);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data));
  page.setData = function (patch, cb) {
    Object.keys(patch).forEach((k) => {
      if (k.indexOf('.') > 0) {
        const parts = k.split('.');
        let cur = this.data;
        for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
        cur[parts[parts.length - 1]] = patch[k];
      } else this.data[k] = patch[k];
    });
    if (cb) cb();
  };
  if (page.onLoad) page.onLoad(options || {});
  if (page.onShow) page.onShow();
  return page;
}

function waitFor(fn, timeout) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      let v;
      try { v = fn(); } catch (e) { v = false; }
      if (v) return resolve(v);
      if (Date.now() - t0 > (timeout || 15000)) return reject(new Error('等待超时'));
      setTimeout(tick, 100);
    };
    tick();
  });
}

(async () => {
  mem['mp.setting.v1'] = { apiBase: BASE, ua: 'desktop', mode: 'reader', engine: 'baidu', theme: 'dark' };

  // 1. 主页
  const home = loadPage('miniprogram/pages/home/home.js');
  console.log('HOME: quick =', home.data.quick.length, '| recent =', home.data.recent.length, '| statusBar =', home.data.statusBar);
  home.onInput({ detail: { value: '今天有什么新闻' } });
  home.go();
  console.log('HOME go ->', logs.filter((x) => x.startsWith('navigateTo')).pop());

  // 2. 浏览页（真实抓取）
  const browse = loadPage('miniprogram/pages/browse/browse.js', { u: encodeURIComponent('https://www.ruanyifeng.com/blog/2026/11/weekly-issue-421.html') });
  console.log('BROWSE initial loading =', browse.data.loading);
  const t0 = Date.now();
  await waitFor(() => !browse.data.loading && (browse.data.doc || browse.data.error));
  if (browse.data.error) throw new Error('页面报错: ' + browse.data.error);
  console.log('BROWSE ok in', Date.now() - t0, 'ms | title =', browse.data.doc.title.slice(0, 40));
  console.log('  blocks =', browse.data.blocks.length, '| links =', browse.data.links.length, '| stats =', browse.data.stats);
  const types = {};
  browse.data.blocks.forEach((b) => { types[b.t] = (types[b.t] || 0) + 1; });
  console.log('  block types =', JSON.stringify(types));

  // 3. 链接点击 → 新页面抓取
  const seg = browse.data.blocks.find((b) => (b.segs || []).some((s) => s.href));
  const href = seg.segs.find((s) => s.href).href;
  browse.onSeg({ currentTarget: { dataset: { href } } });
  await waitFor(() => !browse.data.loading);
  console.log('BROWSE link ->', href.slice(0, 60), '| now =', browse.data.doc.title.slice(0, 40), '| hist =', browse.hist.length);

  // 4. 模式切换（原文）
  browse.toggleMode();
  await waitFor(() => !browse.data.loading);
  console.log('BROWSE raw mode =', browse.data.doc.mode, '| blocks =', browse.data.blocks.length);

  // 5. 收藏/书签
  const on = require('../miniprogram/utils/store').toggleBookmark(browse.data.doc);
  console.log('STAR =', on, '| bookmarks =', require('../miniprogram/utils/store').getBookmarks().length);

  // 6. 列表页
  const list = loadPage('miniprogram/pages/list/list.js');
  console.log('LIST: history =', list.data.counts.history, '| tab items =', list.data.items.length);

  // 7. 设置页
  const settings = loadPage('miniprogram/pages/settings/settings.js');
  settings.field({ currentTarget: { dataset: { f: 'abp' } }, detail: { value: '||doubleclick.net^\nexample.com##.ad' } });
  settings.save();
  console.log('SETTINGS saved =', JSON.stringify(mem['mp.setting.v1']).slice(0, 120));

  console.log('ALL PAGE LOGIC OK');
})().catch((e) => { console.error('SIM FAIL:', e.message); process.exit(1); });