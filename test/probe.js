const { browse } = require('../server/engine');
(async () => {
  const targets = process.argv.slice(2).length ? process.argv.slice(2)
    : ['https://example.com', 'https://www.ruanyifeng.com/blog/', 'https://www.ithome.com/', '今天有什么新闻', 'https://news.ycombinator.com/'];
  for (const t of targets) {
    const t0 = Date.now();
    try {
      const r = await browse({ url: t, engine: 'baidu', ua: 'desktop' });
      console.log('==', t, '=>', r.url.slice(0, 90), '| mode', r.mode, '| chars', r.stats.chars, '| blocks', r.stats.blocks, '| imgs', r.stats.images, '|', Date.now() - t0 + 'ms');
      console.log('   title:', r.title.slice(0, 70));
      console.log('   first:', JSON.stringify(r.blocks.slice(0, 3)).slice(0, 320));
      if (r.filter.abp) console.log('   abp:', JSON.stringify(r.filter.abp));
    } catch (e) {
      console.log('==', t, 'ERROR', e.message);
    }
  }
})();