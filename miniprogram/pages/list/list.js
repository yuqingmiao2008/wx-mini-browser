const store = require('../../utils/store');
const app = getApp();

Page({
  data: {
    dark: true,
    statusBar: 20,
    tab: 'history',
    items: [],
    counts: { history: 0, bookmark: 0 },
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ statusBar: info.statusBarHeight || 20 });
  },

  onShow() { this.refresh(); },

  refresh() {
    const hs = store.getHistory();
    const bm = store.getBookmarks();
    const src = this.data.tab === 'bookmark' ? bm : hs;
    const items = src.map((x) => ({
      url: x.url,
      title: x.title || x.url,
      host: store.hostOf(x.url),
      time: store.fmtTime(x.ts),
    }));
    this.setData({
      items,
      dark: app.globalData.theme !== 'light',
      counts: { history: hs.length, bookmark: bm.length },
    });
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    this.setData({ tab }, () => this.refresh());
  },

  open(e) {
    wx.navigateTo({ url: '/pages/browse/browse?u=' + encodeURIComponent(e.currentTarget.dataset.url) });
  },

  del(e) {
    const url = e.currentTarget.dataset.url;
    if (this.data.tab === 'bookmark') {
      const list = store.removeItem(store.getBookmarks(), url);
      wx.setStorageSync('mp.bookmark.v1', list);
    } else {
      const list = store.removeItem(store.getHistory(), url);
      wx.setStorageSync('mp.history.v1', list);
    }
    this.refresh();
    wx.showToast({ title: '已删除', icon: 'none' });
  },

  clear() {
    const isBm = this.data.tab === 'bookmark';
    wx.showModal({
      title: isBm ? '清空书签' : '清空历史',
      content: isBm ? '删除全部收藏？' : '删除全部浏览记录？',
      success: (r) => {
        if (!r.confirm) return;
        if (isBm) wx.setStorageSync('mp.bookmark.v1', []);
        else store.clearHistory();
        this.refresh();
      },
    });
  },

  back() { wx.navigateBack({ delta: 1 }); },

  onShareAppMessage() { return { title: '小浏览器', path: '/pages/home/home' }; },
});