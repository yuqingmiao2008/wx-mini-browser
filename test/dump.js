const { browse } = require('../server/engine');
(async () => {
  const [url, ...rest] = process.argv.slice(2);
  const o = { url, ua: 'desktop' };
  if (rest.includes('raw')) o.mode = 'raw';
  const r = await browse(o);
  console.log('URL', r.url, '| mode', r.mode, '| stats', JSON.stringify(r.stats), '| cost', r.cost + 'ms');
  console.log('TITLE', r.title);
  r.blocks.forEach((b, i) => {
    if (b.t === 'img') console.log(i, '[img]', b.alt, b.src);
    else if (b.t === 'code') console.log(i, '[code]', JSON.stringify(b.text.slice(0, 160)));
    else if (b.t === 'h') console.log(i, '[h' + b.level + ']', b.segs.map((s) => s.x).join(''));
    else console.log(i, '[' + b.t + ']', b.segs.map((s) => (s.href ? `{${s.x}}>` : s.x)).join('').slice(0, 200));
    if (i > 60) { console.log('...'); process.exit(0); }
  });
  console.log('LINKS', r.links.length, JSON.stringify(r.links.slice(0, 5)));
})();