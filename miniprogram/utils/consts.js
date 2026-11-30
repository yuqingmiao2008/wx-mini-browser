const UAS = [
  { k: 'desktop', n: '桌面 Chrome' },
  { k: 'mac', n: 'Mac Safari' },
  { k: 'iphone', n: 'iPhone Safari' },
  { k: 'android', n: 'Android Chrome' },
  { k: 'wechat', n: '微信内置' },
  { k: 'googlebot', n: 'Googlebot' },
];

const ENGINES = [
  { k: 'baidu', n: '百度' },
  { k: 'bing', n: 'Bing' },
  { k: 'sogou', n: '搜狗' },
  { k: 'so360', n: '360' },
  { k: 'google', n: 'Google' },
  { k: 'ddg', n: 'DuckDuckGo' },
];

const MODES = [
  { k: 'reader', n: '阅读模式' },
  { k: 'raw', n: '原文模式' },
];

const ENGINE_URLS = {
  baidu: 'https://www.baidu.com/s?wd=',
  bing: 'https://cn.bing.com/search?q=',
  sogou: 'https://www.sogou.com/web?query=',
  so360: 'https://www.so.com/s?q=',
  google: 'https://www.google.com/search?q=',
  ddg: 'https://html.duckduckgo.com/html/?q=',
};

function looksLikeUrl(s) {
  const v = String(s || '').trim();
  if (!v) return false;
  if (/^https?:\/\//i.test(v)) return true;
  return !/\s/.test(v) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(v);
}

function toTarget(input, engine) {
  const v = String(input || '').trim();
  if (/^https?:\/\//i.test(v)) return v;
  if (looksLikeUrl(v)) return 'https://' + v;
  return (ENGINE_URLS[engine] || ENGINE_URLS.baidu) + encodeURIComponent(v);
}

function nameOf(list, key) {
  const hit = list.find((x) => x.k === key);
  return hit ? hit.n : list[0].n;
}

module.exports = {
  UAS, ENGINES, MODES, ENGINE_URLS,
  uaName: (k) => nameOf(UAS, k),
  engineName: (k) => nameOf(ENGINES, k),
  looksLikeUrl, toTarget,
};