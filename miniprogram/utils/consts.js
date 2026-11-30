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

function nameOf(list, key) {
  const hit = list.find((x) => x.k === key);
  return hit ? hit.n : list[0].n;
}

module.exports = {
  UAS, ENGINES, MODES,
  uaName: (k) => nameOf(UAS, k),
  engineName: (k) => nameOf(ENGINES, k),
};