'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { extract } = require('../server/lib/reader');
const { Adblock } = require('../server/lib/abp');
const { runScripts } = require('../server/lib/userscript');
const { toUrl, isSearch } = require('../server/engine');
const { normalizeUrl } = require('../server/lib/fetch');

const HTML = fs.readFileSync(path.join(__dirname, 'fixtures', 'article.html'), 'utf8');
const BASE = 'https://example.org/post/1';

test('正文抽取：标题/段落/链接绝对化/图片', () => {
  const d = extract(HTML, { url: BASE });
  assert.strictEqual(d.title, '测试文章标题 - 示例站');
  assert.strictEqual(d.mode, 'reader');
  const types = d.blocks.map((b) => b.t);
  assert.ok(types.includes('h'));
  assert.ok(types.includes('p'));
  assert.ok(types.includes('li'));
  assert.ok(types.includes('quote'));
  assert.ok(types.includes('code'));
  assert.ok(d.blocks.some((b) => b.t === 'img' && b.src === 'https://example.org/img/pic1.jpg'), '图片应转成绝对地址');
  const link = d.links.find((l) => l.text === '相对链接');
  assert.ok(link, '应保留正文链接');
  assert.strictEqual(link.href, 'https://example.org/rel/link');
  assert.ok(!d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('评论区'))), '评论区应被过滤');
  assert.ok(!d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('广告位'))), '广告位应被过滤');
});

test('原文模式：不做正文挑选，保留导航文本但去掉脚本/表单', () => {
  const d = extract(HTML, { url: BASE, mode: 'raw' });
  assert.strictEqual(d.mode, 'raw');
  assert.ok(d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('首页'))), '原文模式应包含导航');
});

test('ABP：网络规则拦截 + 元素隐藏', () => {
  const rules = ['||doubleclick.net^', 'example.org##.ad-banner', '##.comments'];
  const abp = new Adblock(rules.join('\n'));
  assert.strictEqual(abp.count, 3);
  assert.ok(abp.match('https://ads.doubleclick.net/pixel.gif', 'image'));
  assert.ok(!abp.match('https://example.org/doubleclick.net.txt', 'image'));

  const stats = { removed: 0, hidden: 0 };
  const d = extract(HTML, {
    url: BASE,
    before: (root, base) => abp.applyToDom(root, base, stats),
  });
  assert.ok(stats.hidden >= 2, '元素隐藏应命中 ad-banner/comments，实际 ' + stats.hidden);
  assert.ok(!d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('广告位'))));
  assert.ok(!d.images.some((i) => i.src.includes('doubleclick.net')), '广告图应被移除');
});

test('ABP：@@ 例外规则放行', () => {
  const abp = new Adblock('||example.org/ads^\n@@||example.org/ads/allow^');
  assert.ok(abp.match('https://example.org/ads/x.js', 'script'));
  assert.ok(!abp.match('https://example.org/ads/allow/x.js', 'script'));
});

test('油猴脚本：删除付费墙 + 修改标题', () => {
  const src = [
    "document.querySelectorAll('.paywall, .comments').forEach(function (el) { el.remove(); });",
    "document.title = '脚本改过的标题';",
  ].join('\n');
  const html = HTML.replace('<h2>小标题</h2>', '<div class="paywall">付费墙内容</div><h2>小标题</h2>');
  let out;
  const d = extract(html, {
    url: BASE,
    before: (root, base) => { out = runScripts(root, [src], base); return out; },
  });
  assert.deepStrictEqual(out.errors, []);
  assert.strictEqual(out.applied.length, 1);
  assert.strictEqual(d.title, '脚本改过的标题');
  assert.ok(!d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('付费墙'))));
});

test('油猴脚本：坏脚本不拖垮整页', () => {
  let out;
  const d = extract(HTML, { url: BASE, before: (root, base) => { out = runScripts(root, ['while(true){}'], base); } });
  assert.ok(out.errors.length === 1, '死循环应被超时中断');
  assert.ok(d.blocks.length > 0, '正文仍应正常抽出');
});

test('搜索词与网址判定', () => {
  assert.strictEqual(toUrl('https://a.com/x'), 'https://a.com/x');
  assert.strictEqual(toUrl('example.com/x'), 'https://example.com/x');
  assert.strictEqual(toUrl('今天 新闻', 'baidu'), 'https://www.baidu.com/s?wd=' + encodeURIComponent('今天 新闻'));
  assert.strictEqual(toUrl('人工智能', 'bing'), 'https://cn.bing.com/search?q=' + encodeURIComponent('人工智能'));
  assert.ok(isSearch('人工智能'));
  assert.ok(!isSearch('example.com'));
});

test('SSRF 防护：拒绝内网与非法协议', () => {
  assert.throws(() => normalizeUrl('http://127.0.0.1:8080/'), /内网/);
  assert.throws(() => normalizeUrl('http://192.168.1.1/'), /内网/);
  assert.throws(() => normalizeUrl('file:///etc/passwd'), /只支持/);
  assert.strictEqual(normalizeUrl('example.com'), 'https://example.com/');
});