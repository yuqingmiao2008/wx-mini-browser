const { browse } = require('../server/engine');

const targets = [
  ['新闻正文', 'https://www.ithome.com/0/700/000.htm'],
  ['博客正文', 'https://www.ruanyifeng.com/blog/2026/11/weekly-issue-421.html'],
  ['GitHub 仓库', 'https://github.com/yuqingmiao2008/winlator-cn'],
  ['豆瓣首页', 'https://www.douban.com/'],
  ['知乎专栏', 'https://zhuanlan.zhihu.com/p/20445694'],
  ['B站视频页', 'https://www.bilibili.com/video/BV1xx411c7mD'],
  ['微博首页', 'https://weibo.com/'],
  ['小红书', 'https://www.xiaohongshu.com/explore'],
  ['淘宝', 'https://www.taobao.com/'],
  ['12306', 'https://www.12306.cn/index/'],
  ['腾讯文档', 'https://docs.qq.com/'],
];

const SUSPECT = /登录|注册|验证|安全校验|滑动|拖动|扫码|请开启JavaScript|enable javascript|访问异常|环境异常/i;

(async () => {
  for (const [name, url] of targets) {
    const t0 = Date.now();
    try {
      const r = await browse({ url, ua: 'desktop', timeout: 10000 });
      const text = r.blocks.map((b) => (b.text || (b.segs || []).map((s) => s.x).join(''))).join(' ');
      const flag = SUSPECT.test(text) ? ' ⚠️疑似验证/登录' : '';
      const empty = r.stats.chars < 80 ? ' ⚠️几乎空白' : '';
      console.log(`${name.padEnd(10, '　')} | ${r.mode} | ${String(r.stats.chars).padStart(5)}字 ${String(r.stats.images).padStart(2)}图 | ${(Date.now() - t0)}ms | ${r.title.slice(0, 34)}${flag}${empty}`);
      console.log('   ' + text.replace(/\s+/g, ' ').slice(0, 110));
    } catch (e) {
      console.log(`${name.padEnd(10, '　')} | 失败 | ${e.message.slice(0, 60)}`);
    }
  }
})();