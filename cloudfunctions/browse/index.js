'use strict';
// 云函数：小浏览器抓取渲染（vendor/ 由 tools/sync.js 从 server/ 同步）
const { browse } = require('./vendor/engine');

exports.main = async (event) => {
  const e = event || {};
  try {
    return await browse({
      url: String(e.url || e.q || '').slice(0, 2048),
      mode: e.mode === 'raw' ? 'raw' : 'reader',
      ua: String(e.ua || 'desktop').slice(0, 20),
      engine: String(e.engine || 'baidu').slice(0, 20),
      abpText: String(e.abpText || '').slice(0, 60000),
      scripts: Array.isArray(e.scripts) ? e.scripts.slice(0, 10).map((s) => String(s).slice(0, 64000)) : [],
      maxBlocks: 400,
      timeout: 9000,
    });
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err), url: '' };
  }
};