const store = require('./store');
const C = require('./consts');

function splitScripts(text) {
  if (!text) return [];
  const parts = String(text).split(/\/\/\s*==UserScript==/);
  return parts.map((s) => s.trim()).filter(Boolean).slice(0, 10);
}

function unwrap(d) {
  const body = d || {};
  if (body.ok) return body;
  throw new Error(body.error || '服务返回异常');
}

function callHttp(base, payload) {
  return new Promise((resolve, reject) => {
    const url = String(base).replace(/\/$/, '') + '/api/browse';
    wx.request({
      url,
      method: 'POST',
      timeout: 25000,
      header: { 'content-type': 'application/json' },
      data: payload,
      success(res) { try { resolve(unwrap(res.data)); } catch (e) { reject(e); } },
      fail(e) { reject(new Error(e.errMsg || '网络请求失败')); },
    });
  });
}

// Cloudflare Worker（Browser Run 渲染），用 x-key 鉴权
function callCf(base, key, payload) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: String(base).replace(/\/$/, '') + '/browse',
      method: 'POST',
      timeout: 60000,
      header: { 'content-type': 'application/json', 'x-key': key || '' },
      data: payload,
      success(res) { try { resolve(unwrap(res.data)); } catch (e) { reject(e); } },
      fail(e) { reject(new Error(e.errMsg || 'Cloudflare 请求失败')); },
    });
  });
}

function callCloud(payload) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud) { reject(new Error('基础库不支持云开发')); return; }
    wx.cloud.callFunction({
      name: 'browse',
      data: payload,
      success(res) { try { resolve(unwrap(res.result)); } catch (e) { reject(e); } },
      fail(e) {
        const msg = (e && e.errMsg) || '';
        reject(new Error(/not found|不存在|-501000/.test(msg) ? '云函数 browse 未部署（见 README 第 3 步）' : (msg || '云函数调用失败')));
      },
    });
  });
}

function browse(input, overrides) {
  const s = store.getSettings();
  const o = overrides || {};
  const target = C.toTarget(input, o.engine || s.engine);
  const payload = Object.assign({
    url: target,
    q: String(input || '').trim(),
    mode: s.mode,
    ua: s.ua,
    engine: s.engine,
    abpText: String(s.abp || '').slice(0, 60000),
    scripts: splitScripts(s.scripts),
  }, o);
  if (!String(input || '').trim()) return Promise.reject(new Error('请输入网址或搜索词'));

  if (s.cfEndpoint) return callCf(s.cfEndpoint, s.cfKey, payload);
  if (s.apiBase) return callHttp(s.apiBase, payload);
  return callCloud(payload);
}

module.exports = { browse, splitScripts };