const api = require('../../utils/api');
const store = require('../../utils/store');
const C = require('../../utils/consts');
const app = getApp();

const UAS = C.UAS;
const ENGINES = C.ENGINES;

Page({
  data: {
    dark: true,
    statusBar: 20,
    safeBottom: 0,
    url: '',
    displayUrl: '',
    input: '',
    editing: false,
    loading: true,
    error: '',
    doc: null,
    blocks: [],
    links: [],
    bookmarked: false,
    sheet: '',
    mode: 'reader',
    ua: 'desktop',
    uaName: '桌面 Chrome',
    engine: 'baidu',
    engineName: '百度',
    stats: '',
  },

  onLoad(q) {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const s = store.getSettings();
    const u = q && q.u ? decodeURIComponent(q.u) : '';
    this.hist = [];
    this.setData({
      statusBar: info.statusBarHeight || 20,
      safeBottom: info.safeArea ? Math.max(0, info.screenHeight - info.safeArea.bottom) : 0,
      dark: s.theme !== 'light',
      mode: s.mode,
      ua: s.ua,
      uaName: (UAS.find((x) => x.k === s.ua) || UAS[0]).n,
      engine: s.engine,
      engineName: (ENGINES.find((x) => x.k === s.engine) || ENGINES[0]).n,
    });
    if (u) this.load(u);
    else this.setData({ loading: false, error: '没有指定网址' });

    wx.setNavigationBarTitle({ title: '小浏览器' });
  },

  onShow() {
    const s = store.getSettings();
    this.setData({ dark: s.theme !== 'light' });
    if (this.data.doc) this.setData({ bookmarked: store.isBookmarked(this.data.doc.url) });
  },

  load(input, opts) {
    const s = store.getSettings();
    const o = Object.assign({ mode: s.mode, ua: s.ua, engine: s.engine }, opts || {});
    this.setData({ loading: true, error: '', input: String(input || ''), sheet: '' });
    api.browse(input, o).then((doc) => {
      const blocks = (doc.blocks || []).map((b, i) => {
        const out = Object.assign({}, b, { k: i });
        if (b.segs) out.segs = b.segs.map((sg, j) => ({ x: sg.x, href: sg.href || '', k: j }));
        return out;
      });
      this.setData({
        loading: false,
        doc,
        blocks,
        links: doc.links || [],
        url: doc.url,
        displayUrl: doc.url,
        input: doc.url,
        bookmarked: store.isBookmarked(doc.url),
        stats: `${doc.stats.chars} 字 · ${doc.stats.minutes} 分钟 · ${doc.mode === 'reader' ? '阅读模式' : '原文模式'}`,
        dark: store.getSettings().theme !== 'light',
      });
      store.addHistory(doc);
      app.globalData.lastDoc = doc;
      wx.setNavigationBarTitle({ title: (doc.title || '小浏览器').slice(0, 18) });
    }).catch((e) => {
      this.setData({ loading: false, error: e.message || '打开失败' });
    });
  },

  back() {
    if (this.hist && this.hist.length) {
      const prev = this.hist.pop();
      this.load(prev, {});
      return;
    }
    wx.navigateBack({ delta: 1 });
  },

  startEdit() { this.setData({ editing: true, input: this.data.url }); },
  onInput(e) { this.setData({ input: e.detail.value }); },
  endEdit() { this.setData({ editing: false }); },
  confirmEdit(e) {
    const v = ((e.detail && e.detail.value) || this.data.input || '').trim();
    this.setData({ editing: false });
    if (v) this.load(v);
  },
  go() {
    const v = (this.data.input || '').trim();
    if (v) this.load(v);
  },

  reload() {
    this.setData({ sheet: '' });
    if (this.data.url) this.load(this.data.url);
  },

  onSeg(e) {
    const href = e.currentTarget.dataset.href;
    if (!href) return;
    if (this.data.url) this.hist.push(this.data.url);
    this.load(href);
  },

  onLinkTap(e) {
    const href = e.currentTarget.dataset.href;
    this.setData({ sheet: '' });
    if (!href) return;
    if (this.data.url) this.hist.push(this.data.url);
    this.load(href);
  },

  previewImg(e) {
    const src = e.currentTarget.dataset.src;
    const urls = (this.data.doc && this.data.doc.images ? this.data.doc.images.map((x) => x.src) : []);
    if (!urls.length) return;
    wx.previewImage({ current: src, urls });
  },

  toggleStar() {
    if (!this.data.doc) return;
    const on = store.toggleBookmark(this.data.doc);
    this.setData({ bookmarked: on });
    wx.showToast({ title: on ? '已收藏' : '已取消', icon: 'none' });
  },

  toggleMode() {
    const next = this.data.mode === 'reader' ? 'raw' : 'reader';
    store.saveSettings({ mode: next });
    this.setData({ mode: next });
    const cur = this.data.url;
    if (cur) this.load(cur, { mode: next });
    else this.setData({ sheet: '' });
  },

  openMenu() { this.setData({ sheet: this.data.sheet === 'menu' ? '' : 'menu' }); },
  openLinks() {
    if (!this.data.doc) return;
    this.setData({ sheet: this.data.sheet === 'links' ? '' : 'links' });
  },
  closeSheet() { this.setData({ sheet: '' }); },
  stop() {},

  pickUA() {
    wx.showActionSheet({
      itemList: UAS.map((x) => x.n),
      success: (r) => {
        const item = UAS[r.tapIndex];
        store.saveSettings({ ua: item.k });
        this.setData({ ua: item.k, uaName: item.n, sheet: '' });
        if (this.data.url) this.load(this.data.url, { ua: item.k });
      },
    });
  },

  pickEngine() {
    wx.showActionSheet({
      itemList: ENGINES.map((x) => x.n),
      success: (r) => {
        const item = ENGINES[r.tapIndex];
        store.saveSettings({ engine: item.k });
        this.setData({ engine: item.k, engineName: item.n, sheet: '' });
      },
    });
  },

  toggleTheme() {
    const next = this.data.dark ? 'light' : 'dark';
    store.saveSettings({ theme: next });
    app.globalData.theme = next;
    this.setData({ dark: next === 'dark', sheet: '' });
  },

  copyUrl() {
    if (!this.data.url) return;
    wx.setClipboardData({ data: this.data.url });
    this.setData({ sheet: '' });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },

  openDirect() {
    this.setData({ sheet: '' });
    if (!this.data.url) return;
    const s = store.getSettings();
    if (!s.webview) {
      wx.showModal({
        title: '未启用直连',
        content: '直连依赖 web-view：只有非个人主体小程序可用，且目标域名必须已在小程序后台配置为「业务域名」（需 ICP 备案、HTTPS、根目录校验文件）。可在设置里开启。',
        showCancel: false,
      });
      return;
    }
    wx.navigateTo({ url: '/pages/webview/webview?u=' + encodeURIComponent(this.data.url) });
  },

  onShareAppMessage() {
    const d = this.data.doc;
    return {
      title: d ? d.title : '小浏览器',
      path: d ? '/pages/browse/browse?u=' + encodeURIComponent(d.url) : '/pages/home/home',
    };
  },

  onPullDownRefresh() {
    const p = this.data.url ? this.load(this.data.url) : Promise.resolve();
    Promise.resolve(p).then(() => wx.stopPullDownRefresh());
  },
});