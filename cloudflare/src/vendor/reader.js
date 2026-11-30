'use strict';
// 正文抽取 / 原文模式 → 结构化块（小程序端按块渲染，不走 rich-text，链接可点）
const H = require('./html');

const INLINE = new Set(['a', 'span', 'em', 'strong', 'b', 'i', 'u', 's', 'small', 'big',
  'code', 'mark', 'sub', 'sup', 'abbr', 'cite', 'q', 'time', 'font', 'label', 'del', 'ins', 'kbd', 'var', 'wbr']);
const HEAD = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };
const DROP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'canvas', 'form',
  'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed', 'map', 'area']);
const CHROME = new Set(['nav', 'header', 'footer', 'aside']);
const NOISE_CLASS = /(^|[\s_-])(ad|ads|adv|advert|advertisement|banner|promo|sponsor|comment|comments|share|social|related|recommend|sidebar|footer|header|nav|menu|popup|modal|paywall|subscribe|newsletter|toolbar|breadcrumb|cookie)([\s_-]|$)/i;
const GOOD_CLASS = /(article|content|main|post|entry|text|body|story|detail|read|markdown|rich)/i;

function resolveUrl(href, base) {
  if (!href) return '';
  const h = String(href).trim();
  if (!h || h[0] === '#' || /^(javascript|mailto|tel|data|about|blob):/i.test(h)) return '';
  try { return new URL(h, base).toString(); } catch (e) { return ''; }
}

function norm(s) { return H.cleanText(s || '').replace(/\n+/g, ' '); }

function segsOf(node, ctx) {
  const segs = [];
  let lastHref = null;
  const push = (text, href) => {
    const t = String(text).replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ');
    if (!t) return;
    if (href && href === lastHref && segs.length) segs[segs.length - 1].x += t;
    else segs.push(href ? { x: t, href } : { x: t });
    lastHref = href || null;
  };
  const walk = (n) => {
    if (n.tag === '#text') { push(n.text, null); return; }
    if (n.tag === 'br') { push('\n', null); return; }
    if (n.tag === 'img') { collectImg(n, ctx, segs); return; }
    if (n.tag === 'a') {
      const href = resolveUrl(n.attrs.href, ctx.base);
      const t = H.cleanText(H.textOf(n));
      if (t) {
        push(t, href || null);
        if (href) ctx.links.push({ text: t, href });
      } else if (href) {
        const imgs = (n.children || []).filter((x) => x.tag === 'img');
        if (imgs.length) { for (const im of imgs) collectImg(im, ctx, segs); }
        else { push(href, href); ctx.links.push({ text: href, href }); }
      }
      return;
    }
    const kids = n.children || [];
    for (let k = 0; k < kids.length; k++) walk(kids[k]);
  };
  walk(node);
  // 修剪段首尾空白
  if (segs.length) {
    segs[0].x = segs[0].x.replace(/^\s+/, '');
    const last = segs[segs.length - 1];
    last.x = last.x.replace(/\s+$/, '');
  }
  return segs.filter((s) => s.x !== '');
}

function pickImgSrc(el) {
  const a = el.attrs || {};
  let src = a.src || a['data-src'] || a['data-original'] || a['data-actualsrc'] || a['data-lazy-src'] || '';
  if (!src && a.srcset) src = String(a.srcset).split(',')[0].trim().split(/\s+/)[0];
  return src;
}

function collectImg(el, ctx, segs) {
  const raw = pickImgSrc(el);
  const w = parseInt(el.attrs.width, 10) || 0;
  const h = parseInt(el.attrs.height, 10) || 0;
  if (w && h && w <= 3 && h <= 3) return;
  if (raw && /\.(gif|svg)(\?|$)/i.test(raw) && w <= 32) return;
  const src = resolveUrl(raw, ctx.base);
  if (!src || src.startsWith('data:')) return;
  ctx.pendingImages.push({ t: 'img', src, alt: norm(el.attrs.alt || el.attrs.title || '') });
}

function flushInline(segs, out, ctx) {
  const text = segs.map((s) => s.x).join('');
  if (!H.cleanText(text)) return;
  out.push({ t: 'p', segs });
}

function collect(node, out, ctx) {
  const kids = node.children || [];
  let buf = [];
  const flush = () => {
    if (!buf.length) return;
    flushInline(buf, out, ctx);
    buf = [];
    while (ctx.pendingImages.length) out.push(ctx.pendingImages.shift());
  };

  for (let k = 0; k < kids.length; k++) {
    const c = kids[k];
    if (out.length > ctx.maxBlocks) return;

    if (c.tag === '#text' || INLINE.has(c.tag)) {
      const before = buf.length;
      const tmp = segsOf(c, ctx);
      if (c.tag === '#text') {
        const t = String(c.text).replace(/[\u200b-\u200f\ufeff]/g, '').replace(/\s+/g, ' ');
        if (t) buf.push({ x: t });
      } else if (tmp.length) {
        for (const s of tmp) buf.push(s);
      }
      if (c.tag === 'a' && tmp.length === 0 && before === buf.length) { /* 空链接 */ }
      continue;
    }

    if (c.tag === 'br') { flush(); continue; }
    if (c.tag === 'img') { flush(); collectImg(c, ctx, buf); while (ctx.pendingImages.length) out.push(ctx.pendingImages.shift()); continue; }
    if (c.tag === 'picture') {
      const img = (c.children || []).find((x) => x.tag === 'img');
      if (img) { flush(); collectImg(img, ctx, buf); while (ctx.pendingImages.length) out.push(ctx.pendingImages.shift()); }
      continue;
    }
    if (c.tag === 'figure') {
      flush();
      const img = H.queryOne(c, 'img');
      if (img) { collectImg(img, ctx, buf); while (ctx.pendingImages.length) out.push(ctx.pendingImages.shift()); }
      const cap = H.queryOne(c, 'figcaption');
      if (cap) { const t = norm(H.textOf(cap)); if (t) out.push({ t: 'cap', text: t }); }
      continue;
    }

    flush();

    if (HEAD[c.tag]) {
      const segs = segsOf(c, ctx);
      const text = H.cleanText(segs.map((s) => s.x).join(''));
      if (text) out.push({ t: 'h', level: HEAD[c.tag], segs });
      continue;
    }
    if (c.tag === 'pre') {
      const t = H.textOf(c).replace(/\t/g, '  ').replace(/^\n+|\n+$/g, '');
      if (H.cleanText(t)) out.push({ t: 'code', text: t.slice(0, 4000) });
      continue;
    }
    if (c.tag === 'blockquote') {
      const segs = segsOf(c, ctx);
      if (H.cleanText(segs.map((s) => s.x).join(''))) out.push({ t: 'quote', segs });
      continue;
    }
    if (c.tag === 'li') {
      const segs = segsOf(c, ctx);
      if (H.cleanText(segs.map((s) => s.x).join(''))) out.push({ t: 'li', segs });
      // 嵌套列表
      const sub = (c.children || []).filter((x) => x.tag === 'ul' || x.tag === 'ol');
      for (const s of sub) collect(s, out, ctx);
      continue;
    }
    if (c.tag === 'ul' || c.tag === 'ol') { collect(c, out, ctx); continue; }
    if (c.tag === 'table') {
      const rows = H.select(c, 'tr');
      let n = 0;
      for (const tr of rows) {
        const cells = (tr.children || []).filter((x) => x.tag === 'td' || x.tag === 'th');
        const segs = [];
        for (const cell of cells) {
          const s = segsOf(cell, ctx).filter((x) => x.x.trim());
          if (!s.length) continue;
          if (segs.length) segs.push({ x: ' \u00b7 ' });
          for (const x of s) segs.push({ x: x.x.slice(0, 400), ...(x.href ? { href: x.href } : {}) });
        }
        const text = segs.map((x) => x.x).join('');
        if (H.cleanText(text).length > 1) { out.push({ t: 'p', segs }); n++; }
        if (n >= 80) break;
      }
      continue;
    }
    if (c.tag === 'hr') { out.push({ t: 'sep' }); continue; }
    if (c.tag === 'dl') {
      for (const d of c.children || []) {
        const t = norm(H.textOf(d));
        if (t) out.push({ t: 'p', segs: [{ x: t }] });
      }
      continue;
    }
    if (c.tag === 'figcaption') {
      const t = norm(H.textOf(c));
      if (t) out.push({ t: 'cap', text: t });
      continue;
    }
    if (DROP.has(c.tag)) continue;

    collect(c, out, ctx);
  }
  flush();
  while (ctx.pendingImages.length) out.push(ctx.pendingImages.shift());
}

function scoreNode(el) {
  const text = H.cleanText(H.textOf(el));
  const len = text.length;
  if (len < 120) return -1;
  const links = H.select(el, 'a');
  let linkLen = 0;
  for (const a of links) linkLen += H.cleanText(H.textOf(a)).length;
  const density = linkLen / Math.max(len, 1);
  const ps = H.select(el, 'p').filter((p) => H.cleanText(H.textOf(p)).length > 25).length;
  const imgs = H.select(el, 'img').length;
  const cls = (el.attrs.class || '') + ' ' + (el.attrs.id || '');
  let s = len * (1 - Math.min(density, 0.92)) + ps * 60 + Math.min(imgs, 8) * 8;
  if (GOOD_CLASS.test(cls)) s += 90;
  if (NOISE_CLASS.test(cls)) s -= 260;
  if (el.tag === 'article' || el.tag === 'main') s += 60;
  if (el.tag === 'body' || el.tag === '#root') s -= 40;
  if (density > 0.5 && el.tag !== 'article') s *= 0.35;
  if (density > 0.35 && ps < 3 && el.tag !== 'article') s *= 0.5;
  return s;
}

const SITE_RULES = [
  [/mp\.weixin\.qq\.com$/, ['#js_content']],
  [/(^|\.)baidu\.com$/, ['#content_left', '#results']],
  [/(^|\.)bing\.com$/, ['#b_results']],
  [/(^|\.)sogou\.com$/, ['.results', '#main']],
  [/(^|\.)so\.com$/, ['#main', '.result']],
  [/(^|\.)zhihu\.com$/, ['.RichText', '.Post-RichText', 'article']],
  [/(^|\.)ithome\.com$/, ['.post_content', '#paragraph']],
  [/(^|\.)sspai\.com$/, ['.article-body', '.content', 'article']],
  [/(^|\.)github\.com$/, ['article.markdown-body', '.markdown-body']],
  [/(^|\.)36kr\.com$/, ['.articleDetailContent', '.article-content']],
  [/(^|\.)douban\.com$/, ['#link-report', '.note', 'article']],
  [/(^|\.)jianshu\.com$/, ['article', '.show-content']],
  [/(^|\.)csdn\.net$/, ['#content_views']],
  [/(^|\.)cnblogs\.com$/, ['#cnblogs_post_body']],
  [/(^|\.)weibo\.(com|cn)$/, ['.article', '#v6_content_home']],
  [/(^|\.)toutiao\.com$/, ['article', '.article-content']],
];

function siteTarget(root, url) {
  let host = '';
  try { host = new URL(url).hostname; } catch (e) { return null; }
  for (const [re, sels] of SITE_RULES) {
    if (!re.test(host)) continue;
    for (const sel of sels) {
      let node = null;
      try { node = H.queryOne(root, sel); } catch (e) { node = null; }
      if (node && H.cleanText(H.textOf(node)).length > 80) return node;
    }
  }
  return null;
}

function pickCandidate(root) {
  const all = H.elements(root);
  let best = null;
  let bestScore = -1;
  for (const el of all) {
    if (!['article', 'main', 'div', 'section', 'td', 'body'].includes(el.tag)) continue;
    const s = scoreNode(el);
    if (s > bestScore) { bestScore = s; best = el; }
  }
  return { best, bestScore };
}

function stripJunk(root) {
  const junk = H.select(root, 'script, style, noscript, template, svg, canvas, form, input, button, select, textarea, iframe, object, embed');
  for (const el of junk) H.remove(el);
}

function stripChrome(root) {
  const chrome = H.select(root, 'nav, aside, footer');
  for (const el of chrome) H.remove(el);
  // class/id 明显是广告/评论/分享的块
  for (const el of H.elements(root)) {
    if (!el.parent) continue;
    const cls = (el.attrs.class || '') + ' ' + (el.attrs.id || '');
    if (!cls.trim()) continue;
    if (NOISE_CLASS.test(cls) && H.cleanText(H.textOf(el)).length < 1200) H.remove(el);
  }
}

function extract(html, options) {
  const o = options || {};
  const base = o.url || '';
  const root = H.parse(html);
  const docTitle = H.cleanText((H.queryOne(root, 'title') || {}).text || '');
  const ogTitle = H.getMeta(root, 'og:title');
  const ogSite = H.getMeta(root, 'og:site_name');
  const ogDesc = H.getMeta(root, 'og:description') || H.getMeta(root, 'description');
  const canonical = (H.queryOne(root, 'link[rel=canonical]') || { attrs: {} }).attrs.href || '';
  const hookBase = o.url || canonical || '';

  stripJunk(root);
  let hookTitle = '';
  const runHook = (r, phase) => {
    if (typeof o.before !== 'function') return;
    try {
      const out = o.before(r, hookBase, phase);
      if (out && out.title) hookTitle = out.title;
    } catch (e) { /* 注入失败不影响正文 */ }
  };
  runHook(root, 1);

  const maxBlocks = o.maxBlocks || 400;
  const ctx = { base: hookBase, links: [], pendingImages: [], maxBlocks };
  let blocks = [];
  let mode = o.mode === 'raw' ? 'raw' : 'reader';

  if (mode === 'reader') {
    stripChrome(root);
    const forced = siteTarget(root, base);
    if (forced) {
      collect(forced, blocks, ctx);
    } else {
      const { best, bestScore } = pickCandidate(root);
      if (best && bestScore > 0) collect(best, blocks, ctx);
    }
  }

  const measure = (list) => list.reduce((n, b) => n + (b.text ? b.text.length : b.segs ? b.segs.map((s) => s.x).join('').length : 0), 0);
  const readerLen = measure(blocks);

  // 正文太短（或强制原文）→ 用未删导航的完整 DOM 重来一遍
  if (mode === 'raw' || readerLen < 120) {
    const full = H.parse(html);
    stripJunk(full);
    runHook(full, 2);
    blocks = [];
    ctx.links = [];
    ctx.pendingImages = [];
    const body = H.queryOne(full, 'body') || full;
    collect(body, blocks, ctx);
    mode = 'raw';
  }

  // 清理块：去空、去重、限制
  const clean = [];
  let lastKey = '';
  for (const b of blocks) {
    if (b.t === 'p' || b.t === 'li' || b.t === 'h' || b.t === 'quote') {
      const text = H.cleanText(b.segs.map((s) => s.x).join(''));
      if (!text || text.length < 1) continue;
      const key = b.t + text.slice(0, 80);
      if (key === lastKey) continue;
      lastKey = key;
      if (b.t === 'p' && text.length <= 2) continue;
      b.segs = b.segs.filter((s) => s.x.trim() !== '');
    }
    if (b.t === 'img' && !b.src) continue;
    clean.push(b);
    if (clean.length >= ctx.maxBlocks) break;
  }

  // 正文里的链接 & 图片
  const seen = new Set();
  const links = [];
  for (const l of ctx.links) {
    if (!l.href || seen.has(l.href)) continue;
    seen.add(l.href);
    links.push(l);
    if (links.length >= 120) break;
  }
  const images = clean.filter((b) => b.t === 'img');

  const title = hookTitle || ogTitle || docTitle || (clean.find((b) => b.t === 'h') ? H.cleanText(clean.find((b) => b.t === 'h').segs.map((s) => s.x).join('')) : '') || base;
  const textLen = clean.reduce((n, b) => n + (b.text ? b.text.length : b.segs ? b.segs.map((s) => s.x).join('').length : 0), 0);

  return {
    url: base, title: title.replace(/\s+/g, ' ').slice(0, 200),
    siteName: ogSite || (base ? new URL(base).hostname : ''),
    description: ogDesc.slice(0, 200),
    mode, blocks: clean, links, images,
    stats: { blocks: clean.length, chars: textLen, images: images.length, links: links.length,
      minutes: Math.max(1, Math.round(textLen / 400)) },
  };
}

module.exports = { extract, resolveUrl };