'use strict';
// 统一入口：网址/搜索词 → 抓取 → ABP 过滤 → 油猴脚本 → 正文抽取
const { fetchPage } = require('./lib/fetch');
const { extract } = require('./lib/reader');
const { Adblock } = require('./lib/abp');
const { runScripts } = require('./lib/userscript');

const SEARCH = {
  baidu: { name: '百度', url: 'https://www.baidu.com/s?wd=' },
  bing: { name: 'Bing', url: 'https://cn.bing.com/search?q=' },
  sogou: { name: '搜狗', url: 'https://www.sogou.com/web?query=' },
  so360: { name: '360', url: 'https://www.so.com/s?q=' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  ddg: { name: 'DuckDuckGo', url: 'https://html.duckduckgo.com/html/?q=' },
};

const URL_LIKE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;

function toUrl(input, engine) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('请输入网址或搜索词');
  if (URL_LIKE.test(raw)) return raw;
  if (!/\s/.test(raw) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(raw)) return 'https://' + raw;
  if (raw.startsWith('localhost')) return 'http://' + raw;
  const e = SEARCH[engine] || SEARCH.baidu;
  return e.url + encodeURIComponent(raw);
}

function isSearch(input) {
  const raw = String(input || '').trim();
  if (URL_LIKE.test(raw)) return false;
  if (!/\s/.test(raw) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(raw)) return false;
  return raw.length > 0;
}

async function browse(opts) {
  const o = opts || {};
  const t0 = Date.now();
  const target = toUrl(o.url || o.q, o.engine);
  const abpStats = { removed: 0, hidden: 0 };
  const scripts = Array.isArray(o.scripts) ? o.scripts.filter((s) => s && String(s).trim()) : [];
  const abp = o.abpText ? new Adblock(o.abpText) : null;

  const page = await fetchPage(target, { ua: o.ua || 'desktop', timeout: o.timeout, cookie: o.cookie });

  let scriptResult = { applied: [], errors: [], hidden: 0, title: '' };
  const doc = extract(page.html, {
    url: page.url,
    mode: o.mode,
    maxBlocks: Math.min(Math.max(parseInt(o.maxBlocks, 10) || 400, 20), 800),
    before: (root, base, phase) => {
      if (abp) {
        const st = { removed: 0, hidden: 0 };
        abp.applyToDom(root, base, st);
        if (phase === 1) abpStats = st;
      }
      if (scripts.length) {
        const r = runScripts(root, scripts, base);
        if (phase === 1) scriptResult = r;
        return r.title ? { title: r.title } : undefined;
      }
      return undefined;
    },
  });

  if (scriptResult.title && !doc.title) doc.title = scriptResult.title.slice(0, 200).replace(/\s+/g, ' ');

  return {
    ok: true,
    query: String(o.url || o.q || ''),
    searched: isSearch(o.url || o.q),
    engine: (SEARCH[o.engine] || SEARCH.baidu).name,
    ...doc,
    page: {
      status: page.status, charset: page.charset, bytes: page.bytes, truncated: page.truncated,
      elapsed: page.elapsed, ua: o.ua || 'desktop', chain: page.chain,
    },
    filter: {
      abp: abp ? { rules: abp.count, removed: abpStats.removed, hidden: abpStats.hidden } : null,
      scripts: scriptResult,
    },
    cost: Date.now() - t0,
  };
}

module.exports = { browse, toUrl, SEARCH, isSearch };