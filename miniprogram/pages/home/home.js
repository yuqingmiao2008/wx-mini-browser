const store = require('../../utils/store');
const app = getApp();

const QUICK = [
  { name: '百度', icon: '🔍', url: 'https://www.baidu.com/' },
  { name: '微信热文', icon: '📰', url: 'https://weixin.sogou.com/' },
  { name: '知乎', icon: '💡', url: 'https://www.zhihu.com/' },
  { name: 'IT之家', icon: '📱', url: 'https://www.ithome.com/' },
  { name: 'GitHub', icon: '🐙', url: 'https://github.com/trending' },
  { name: 'HN', icon: '💻', url: 'https://news.ycombinator.com/' },
];

Page({
  data: {
    dark: true,
    statusBar: 20,
    input: '',
    quick: QUICK,
    recent: [],
    autofocus: false,
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({
      statusBar: info.statusBarHeight || 20,
      dark: app.globalData.theme !== 'light',
    });
  },

  onShow() {
    const recent = store.getHistory().slice(0, 6).map((x) => ({
      url: x.url, title: x.title || x.url, host: store.hostOf(x.url), time: store.fmtTime(x.ts),
    }));
    this.setData({ recent, dark: app.globalData.theme !== 'light' });
  },

  onInput(e) { this.setData({ input: e.detail.value }); },

  go() {
    const v = (this.data.input || '').trim();
    if (!v) { wx.showToast({ title: '输入网址或搜索词', icon: 'none' }); return; }
    this.open(v);
  },

  open(u) {
    wx.navigateTo({ url: '/pages/browse/browse?u=' + encodeURIComponent(u) });
    this.setData({ input: '', autofocus: false });
  },

  quickTap(e) { this.open(e.currentTarget.dataset.url); },
  openRecent(e) { this.open(e.currentTarget.dataset.url); },

  paste() {
    wx.getClipboardData({
      success: (r) => {
        const text = (r.data || '').trim();
        if (!text) { wx.showToast({ title: '剪贴板为空', icon: 'none' }); return; }
        this.setData({ input: text });
      },
    });
  },

  openMenu() {
    wx.showActionSheet({
      itemList: ['书签与历史', '设置', '清空历史记录'],
      success: (r) => {
        if (r.tapIndex === 0) wx.navigateTo({ url: '/pages/list/list' });
        else if (r.tapIndex === 1) wx.navigateTo({ url: '/pages/settings/settings' });
        else {
          wx.showModal({
            title: '清空历史记录', content: '确定清空全部浏览记录？',
            success: (m) => { if (m.confirm) { store.clearHistory(); this.onShow(); wx.showToast({ title: '已清空', icon: 'none' }); } },
          });
        }
      },
    });
  },

  onShareAppMessage() {
    return { title: '小浏览器 · 微信里直接看网页', path: '/pages/home/home' };
  },
});