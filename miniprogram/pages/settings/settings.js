const store = require('../../utils/store');
const api = require('../../utils/api');
const C = require('../../utils/consts');
const app = getApp();

Page({
  data: {
    dark: true,
    statusBar: 20,
    ua: 'desktop',
    uaName: '桌面 Chrome',
    engine: 'baidu',
    engineName: '百度',
    theme: 'dark',
    abp: '',
    scripts: '',
    apiBase: '',
    cloudEnv: '',
    cfEndpoint: '',
    cfKey: '',
    webview: false,
    testing: false,
    version: '1.0.0',
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const s = store.getSettings();
    this.setData({
      statusBar: info.statusBarHeight || 20,
      dark: s.theme !== 'light',
      theme: s.theme,
      ua: s.ua,
      uaName: C.uaName(s.ua),
      engine: s.engine,
      engineName: C.engineName(s.engine),
      abp: s.abp || '',
      scripts: s.scripts || '',
      apiBase: s.apiBase || '',
      cloudEnv: s.cloudEnv || '',
      cfEndpoint: s.cfEndpoint || '',
      cfKey: s.cfKey || '',
      webview: !!s.webview,
    });
    this.timer = setTimeout(() => this.setData({ dark: store.getSettings().theme !== 'light' }), 50);
  },

  onUnload() { if (this.timer) clearTimeout(this.timer); },

  field(e) {
    const key = e.currentTarget.dataset.f;
    this.setData({ [key]: e.detail.value });
  },

  pickUA() {
    wx.showActionSheet({
      itemList: C.UAS.map((x) => x.n),
      success: (r) => {
        const it = C.UAS[r.tapIndex];
        this.setData({ ua: it.k, uaName: it.n });
      },
    });
  },

  pickEngine() {
    wx.showActionSheet({
      itemList: C.ENGINES.map((x) => x.n),
      success: (r) => {
        const it = C.ENGINES[r.tapIndex];
        this.setData({ engine: it.k, engineName: it.n });
      },
    });
  },

  toggleTheme() {
    const next = this.data.theme === 'dark' ? 'light' : 'dark';
    this.setData({ theme: next, dark: next === 'dark' });
    app.globalData.theme = next;
    store.saveSettings({ theme: next });
  },

  toggleWebview() {
    const next = !this.data.webview;
    this.setData({ webview: next });
    store.saveSettings({ webview: next });
    if (next) {
      wx.showModal({
        title: '已开启直连',
        content: '请确认：1) 小程序为非个人主体；2) 目标域名已在小程序后台「开发管理 → 开发设置 → 业务域名」完成配置。否则 web-view 会显示空白。',
        showCancel: false,
      });
    }
  },

  save() {
    store.saveSettings({
      ua: this.data.ua,
      engine: this.data.engine,
      abp: this.data.abp,
      scripts: this.data.scripts,
      apiBase: (this.data.apiBase || '').trim(),
      cloudEnv: (this.data.cloudEnv || '').trim(),
      cfEndpoint: (this.data.cfEndpoint || '').trim(),
      cfKey: (this.data.cfKey || '').trim(),
      theme: this.data.theme,
      webview: !!this.data.webview,
    });
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  test() {
    if (this.data.testing) return;
    this.setData({ testing: true });
    const t0 = Date.now();
    api.browse('https://example.com', {}).then((d) => {
      this.setData({ testing: false });
      wx.showModal({
        title: '后端正常',
        content: '抓取成功：' + (d.title || '') + '\n耗时 ' + (Date.now() - t0) + ' ms\n模式 ' + d.mode,
        showCancel: false,
      });
    }).catch((e) => {
      this.setData({ testing: false });
      wx.showModal({
        title: '后端不可用',
        content: e.message + '\n\n云开发需部署云函数 browse；自托管需在下方填写接口地址。',
        showCancel: false,
      });
    });
  },

  clearData() {
    wx.showModal({
      title: '清除全部数据',
      content: '书签、历史、设置全部删除，不可恢复。',
      confirmText: '删除',
      confirmColor: '#ef4444',
      success: (r) => {
        if (!r.confirm) return;
        wx.removeStorageSync('mp.setting.v1');
        wx.removeStorageSync('mp.history.v1');
        wx.removeStorageSync('mp.bookmark.v1');
        app.globalData.theme = 'dark';
        this.setData({ dark: true, theme: 'dark', abp: '', scripts: '', apiBase: '', cloudEnv: '' });
        wx.showToast({ title: '已清除', icon: 'none' });
      },
    });
  },

  back() { wx.navigateBack({ delta: 1 }); },

  onShareAppMessage() { return { title: '小浏览器', path: '/pages/home/home' }; },
});