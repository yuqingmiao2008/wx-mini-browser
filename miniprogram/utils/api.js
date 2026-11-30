const store = require('./store');

function splitScripts(text) {
  if (!text) return [];
  const parts = String(text).split(/\/\/\s*==UserScript==/);
  return parts.map((s) => s.trim()).filter(Boolean).slice(0, 10);
}

function callHttp(base, payload) {
  return new Promise((resolve, reject) => {
    const url = String(base).replace(/\/$/, '') + '/api/browse';
    wx.request({
      url,
      method: 'POST',
      timeout: 20000,
      header: { 'content-type': 'application/json' },
      data: payload,
      success(res) {
        const d = res.data || {};
        if (d.ok) resolve(d);
        else reject(new Error(d.error || '服务返回异常'));
      },
      fail(e) { reject(new Error(e.errMsg || '网络请求失败')); },
    });
  });
}

function callCloud(payload) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud) { reject(new Error('基础库不支持云开发')); return; }
    wx.cloud.callFunction({
      name: 'browse',
      data: payload,
      success(res) {
        const d = res.result || {};
        if (d.ok) resolve(d);
        else reject(new Error(d.error || '云函数返回异常'));
      },
      fail(e) {
        const msg = (e && e.errMsg) || '';
        reject(new Error(/not found|不存在|-501000/.test(msg) ? '云函数 browse 未部署（见 README 第 3 步）' : (msg || '云函数调用失败')));
      },
    });
  });
}

function browse(input, overrides) {
  const s = store.getSettings();
  const payload = Object.assign({
    url: String(input || '').trim(),
    mode: s.mode,
    ua: s.ua,
    engine: s.engine,
    abpText: String(s.abp || '').slice(0, 60000),
    scripts: splitScripts(s.scripts),
  }, overrides || {});
  if (!payload.url) return Promise.reject(new Error('请输入网址或搜索词'));
  if (s.apiBase) return callHttp(s.apiBase, payload);
  return callCloud(payload);
}

module.exports = { browse, splitScripts };