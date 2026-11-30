const store = require('./utils/store');

App({
  globalData: {
    theme: 'dark',
    tabs: [],
    lastDoc: null,
  },
  onLaunch() {
    const s = store.getSettings();
    this.globalData.theme = s.theme || 'dark';
    if (wx.cloud) {
      try {
        wx.cloud.init({ env: s.cloudEnv || wx.cloud.DYNAMIC_CURRENT_ENV, traceUser: true });
      } catch (e) { /* 未开通云开发时忽略 */ }
    }
  },
});