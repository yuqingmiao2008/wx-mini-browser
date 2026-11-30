'use strict';
// 容错 HTML 解析器 + 选择器引擎（零依赖，云函数与本地服务共用）

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noscript']);
const AUTO_CLOSE = new Set(['p', 'li', 'dd', 'dt', 'option', 'tr', 'td', 'th']);

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ',
  copy: '\u00a9', reg: '\u00ae', trade: '\u2122', hellip: '\u2026', mdash: '\u2014',
  ndash: '\u2013', ldquo: '\u201c', rdquo: '\u201d', lsquo: '\u2018', rsquo: '\u2019',
  middot: '\u00b7', times: '\u00d7', divide: '\u00f7', laquo: '\u00ab', raquo: '\u00bb',
  deg: '\u00b0', plusmn: '\u00b1', frac12: '\u00bd', bull: '\u2022', prime: '\u2032',
  shy: '\u00ad', zwj: '', zwnj: '', lrm: '', rlm: '',
};

function decodeEntities(s) {
  if (!s || s.indexOf('&') === -1) return s;
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!isFinite(code) || code <= 0 || code > 0x10ffff) return m;
      try { return String.fromCodePoint(code); } catch (e) { return m; }
    }
    const k = body.toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENTITIES, k) ? ENTITIES[k] : m;
  });
}

function parseAttrs(str) {
  const attrs = {};
  const re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(str))) {
    const name = m[1].toLowerCase();
    if (!name || name === '/') continue;
    const val = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    attrs[name] = decodeEntities(val);
  }
  return attrs;
}

function findTagEnd(html, start) {
  let quote = 0;
  for (let j = start + 1; j < html.length; j++) {
    const c = html.charCodeAt(j);
    if (quote) { if (c === quote) quote = 0; continue; }
    if (c === 34 || c === 39) { quote = c; continue; }
    if (c === 62) return j;
    if (j - start > 200000) return -1;
  }
  return -1;
}

function parse(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let cur = root;
  const stack = [root];
  let i = 0;

  const pushText = (raw) => {
    const t = decodeEntities(raw);
    if (t && /\S/.test(t)) cur.children.push({ tag: '#text', text: t, parent: cur });
  };
  const closeTag = (name) => {
    for (let k = stack.length - 1; k >= 1; k--) {
      if (stack[k].tag === name) { stack.length = k; cur = stack[k - 1]; return true; }
    }
    return false;
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) { pushText(html.slice(i)); break; }
    if (lt > i) pushText(html.slice(i, lt));

    if (html.startsWith('<!--', lt)) {
      const e = html.indexOf('-->', lt + 4);
      i = e === -1 ? html.length : e + 3;
      continue;
    }
    const end = findTagEnd(html, lt);
    if (end === -1) { pushText(html.slice(lt)); break; }
    const rawTag = html.slice(lt, end + 1);
    i = end + 1;

    if (/^<\s*[!?]/.test(rawTag)) continue;

    const closeM = /^<\s*\/\s*([a-zA-Z][\w:-]*)/.exec(rawTag);
    if (closeM) { closeTag(closeM[1].toLowerCase()); continue; }

    const openM = /^<\s*([a-zA-Z][\w:-]*)/.exec(rawTag);
    if (!openM) { pushText('<'); i = lt + 1; continue; }

    const tag = openM[1].toLowerCase();
    const attrText = rawTag.slice(openM[0].length, rawTag.length - 1);
    const attrs = parseAttrs(attrText);

    if (AUTO_CLOSE.has(tag) && cur.tag === tag) closeTag(tag);

    const node = { tag, attrs, children: [], parent: cur };
    cur.children.push(node);

    if (RAW_TEXT.has(tag)) {
      const re = new RegExp('</\\s*' + tag + '\\s*>', 'i');
      const tail = html.slice(i);
      const m = re.exec(tail);
      node.text = decodeEntities(m ? tail.slice(0, m.index) : tail);
      i = m ? i + m.index + m[0].length : html.length;
      continue;
    }
    if (VOID.has(tag) || /\/\s*$/.test(attrText)) continue;

    stack.push(node);
    cur = node;
  }
  return root;
}

function walk(node, fn) {
  fn(node);
  const kids = node.children;
  if (!kids) return;
  for (let k = 0; k < kids.length; k++) walk(kids[k], fn);
}

function textOf(node) {
  if (!node) return '';
  if (node.tag === '#text') return node.text || '';
  if (node.text) return node.text;
  let out = '';
  const kids = node.children || [];
  for (let k = 0; k < kids.length; k++) {
    const c = kids[k];
    if (c.tag === 'br') out += '\n';
    else out += textOf(c);
  }
  return out;
}

function cleanText(s) {
  if (!s) return '';
  return s.replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[\t\f\r]+/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function elements(root) {
  const out = [];
  walk(root, (n) => { if (n.tag && n.tag !== '#text' && n.tag !== '#root') out.push(n); });
  return out;
}

function remove(node) {
  const p = node && node.parent;
  if (!p || !p.children) return;
  const k = p.children.indexOf(node);
  if (k >= 0) p.children.splice(k, 1);
}

// ---------- 选择器（子集：tag, .cls, #id, [attr], [attr=v], [attr^=v], [attr*=v], 后代, >） ----------
const CACHE = new Map();

function parseCompound(s) {
  if (CACHE.has(s)) return CACHE.get(s);
  const out = { tag: null, id: null, cls: [], attrs: [] };
  const tagM = /^([a-zA-Z][\w-]*|\*)/.exec(s);
  let pos = 0;
  if (tagM) { out.tag = tagM[1] === '*' ? null : tagM[1].toLowerCase(); pos = tagM[0].length; }
  const re = /([.#])([\w-]+)|\[\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\s*\]/g;
  re.lastIndex = pos;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] === '.') out.cls.push(m[2]);
    else if (m[1] === '#') out.id = m[2];
    else {
      const v = m[5] !== undefined ? m[5] : m[6] !== undefined ? m[6] : m[7] !== undefined ? m[7] : null;
      out.attrs.push({ name: m[3].toLowerCase(), op: m[4] || null, val: v });
    }
  }
  CACHE.set(s, out);
  return out;
}

function matchSimple(el, s) {
  const c = parseCompound(s);
  if (c.tag && el.tag !== c.tag) return false;
  if (c.id && (el.attrs.id || '') !== c.id) return false;
  if (c.cls.length) {
    const have = (el.attrs.class || '').split(/\s+/);
    for (let k = 0; k < c.cls.length; k++) if (have.indexOf(c.cls[k]) === -1) return false;
  }
  for (let k = 0; k < c.attrs.length; k++) {
    const a = c.attrs[k];
    if (!(a.name in el.attrs)) return false;
    const v = el.attrs[a.name] || '';
    if (a.op === '=' && v !== a.val) return false;
    if (a.op === '^=' && v.indexOf(a.val) !== 0) return false;
    if (a.op === '$=' && v.slice(-a.val.length) !== a.val) return false;
    if (a.op === '*=' && v.indexOf(a.val) === -1) return false;
    if (a.op === '~=' && v.split(/\s+/).indexOf(a.val) === -1) return false;
  }
  return true;
}

function normSelector(sel) {
  return sel.replace(/\s*>\s*/g, ' > ').trim().split(/\s+/);
}

function matchChain(el, chain, root) {
  let idx = chain.length - 1;
  if (!matchSimple(el, chain[idx])) return false;
  idx--;
  let node = el.parent;
  while (idx >= 0) {
    if (chain[idx] === '>') {
      idx--;
      if (idx < 0 || !node || node.tag === '#root') return false;
      if (!matchSimple(node, chain[idx])) return false;
      node = node.parent; idx--;
      continue;
    }
    let found = false;
    while (node && node.tag !== '#root') {
      if (matchSimple(node, chain[idx])) { found = true; node = node.parent; break; }
      node = node.parent;
    }
    if (!found) return false;
    idx--;
  }
  return true;
}

function select(root, selector) {
  const groups = selector.split(',').map((s) => s.trim()).filter(Boolean)
    .map(normSelector).filter((c) => c.length);
  if (!groups.length) return [];
  const out = [];
  const all = elements(root);
  for (let k = 0; k < all.length; k++) {
    for (let g = 0; g < groups.length; g++) {
      if (matchChain(all[k], groups[g], root)) { out.push(all[k]); break; }
    }
  }
  return out;
}

function queryOne(root, selector) {
  const groups = selector.split(',').map((s) => s.trim()).filter(Boolean).map(normSelector);
  const all = elements(root);
  for (let k = 0; k < all.length; k++) {
    for (let g = 0; g < groups.length; g++) if (matchChain(all[k], groups[g], root)) return all[k];
  }
  return null;
}

// 常用：取 meta / title
function getMeta(root, name) {
  const metas = select(root, 'meta');
  for (let k = 0; k < metas.length; k++) {
    const a = metas[k].attrs;
    const key = (a.property || a.name || '').toLowerCase();
    if (key === name && a.content) return cleanText(a.content);
  }
  return '';
}

module.exports = {
  parse, walk, textOf, cleanText, elements, remove, select, queryOne,
  decodeEntities, getMeta,
};