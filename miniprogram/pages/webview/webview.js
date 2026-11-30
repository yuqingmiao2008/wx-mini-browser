// 可选：企业主体 + 已配置业务域名时，用微信内置内核直接加载原网页
Page({
  data: { url: '' },
  onLoad(q) {
    const u = q && q.u ? decodeURIComponent(q.u) : '';
    this.setData({ url: u });
    if (!u) wx.showToast({ title: '缺少网址', icon: 'none' });
  },
  onShareAppMessage() {
    return { title: '网页直连', path: '/pages/webview/webview?u=' + encodeURIComponent(this.data.url) };
  },
});