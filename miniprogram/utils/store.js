const KEY = 'mp.setting.v1';
const HKEY = 'mp.history.v1';
const BKEY = 'mp.bookmark.v1';
const MAX_HISTORY = 200;

const DEFAULTS = {
  mode: 'reader',
  ua: 'desktop',
  engine: 'baidu',
  theme: 'dark',
  abp: '',
  scripts: '',
  apiBase: '',
  cloudEnv: '',
  cfEndpoint: '',
  cfKey: '',
  webview: false,
};

function getSettings() {
  let saved = {};
  try { saved = wx.getStorageSync(KEY) || {}; } catch (e) { saved = {}; }
  return Object.assign({}, DEFAULTS, saved);
}

function saveSettings(patch) {
  const next = Object.assign(getSettings(), patch || {});
  try { wx.setStorageSync(KEY, next); } catch (e) {}
  return next;
}

function getHistory() {
  try { return wx.getStorageSync(HKEY) || []; } catch (e) { return []; }
}

function addHistory(doc) {
  if (!doc || !doc.url) return;
  const list = getHistory().filter((x) => x.url !== doc.url);
  list.unshift({ url: doc.url, title: doc.title || doc.url, ts: Date.now() });
  try { wx.setStorageSync(HKEY, list.slice(0, MAX_HISTORY)); } catch (e) {}
}

function clearHistory() {
  try { wx.setStorageSync(HKEY, []); } catch (e) {}
}

function getBookmarks() {
  try { return wx.getStorageSync(BKEY) || []; } catch (e) { return []; }
}

function isBookmarked(url) {
  return getBookmarks().some((x) => x.url === url);
}

function toggleBookmark(doc) {
  if (!doc || !doc.url) return false;
  const list = getBookmarks();
  const i = list.findIndex((x) => x.url === doc.url);
  if (i >= 0) {
    list.splice(i, 1);
    try { wx.setStorageSync(BKEY, list); } catch (e) {}
    return false;
  }
  list.unshift({ url: doc.url, title: doc.title || doc.url, ts: Date.now() });
  try { wx.setStorageSync(BKEY, list.slice(0, 200)); } catch (e) {}
  return true;
}

function removeItem(list, url) {
  return list.filter((x) => x.url !== url);
}

function fmtTime(ts) {
  const d = new Date(ts || Date.now());
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function hostOf(url) {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url || '');
  return m ? m[1] : '';
}

module.exports = {
  getSettings, saveSettings, getHistory, addHistory, clearHistory,
  getBookmarks, isBookmarked, toggleBookmark, removeItem, fmtTime, hostOf,
  DEFAULTS, MAX_HISTORY,
};