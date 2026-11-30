'use strict';
// 服务端油猴脚本沙箱（GM 子集）：在抓到的 DOM 上执行，支持 querySelector/remove/
// textContent/setAttribute/classList/GM_addStyle。不回传浏览器执行，规避小程序限制。
const vm = require('node:vm');
const H = require('./html');

class El {
  constructor(node) { this.__n = node; }
  get tagName() { return this.__n.tag === '#root' ? 'HTML' : this.__n.tag.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get parentNode() { return this.__n.parent ? new El(this.__n.parent) : null; }
  get parentElement() { return this.parentNode; }
  get children() { return (this.__n.children || []).filter((c) => c.tag !== '#text').map((c) => new El(c)); }
  get childNodes() { return (this.__n.children || []).map((c) => new El(c)); }
  get textContent() { return H.textOf(this.__n); }
  set textContent(v) {
    this.__n.children = [{ tag: '#text', text: String(v), parent: this.__n }];
  }
  get innerText() { return H.cleanText(this.textContent); }
  get innerHTML() { return ''; }
  set innerHTML(v) { /* 沙箱里不支持写 HTML，避免引入第二次解析 */ }
  get className() { return this.__n.attrs.class || ''; }
  set className(v) { this.__n.attrs.class = String(v); }
  get id() { return this.__n.attrs.id || ''; }
  get style() { return { setProperty: (k, v) => { this.__n.attrs.style = (this.__n.attrs.style || '') + k + ':' + v + ';'; } }; }
  get classList() {
    const self = this;
    const list = () => (self.__n.attrs.class || '').split(/\s+/).filter(Boolean);
    return {
      add: (c) => { const l = list(); if (l.indexOf(c) === -1) l.push(c); self.__n.attrs.class = l.join(' '); },
      remove: (c) => { self.__n.attrs.class = list().filter((x) => x !== c).join(' '); },
      contains: (c) => list().indexOf(c) !== -1,
      toggle: (c) => { const l = list(); const i = l.indexOf(c); if (i === -1) l.push(c); else l.splice(i, 1); self.__n.attrs.class = l.join(' '); },
    };
  }
  getAttribute(k) {
    const v = this.__n.attrs[String(k).toLowerCase()];
    return v === undefined ? null : v;
  }
  setAttribute(k, v) { this.__n.attrs[String(k).toLowerCase()] = String(v); }
  removeAttribute(k) { delete this.__n.attrs[String(k).toLowerCase()]; }
  hasAttribute(k) { return String(k).toLowerCase() in this.__n.attrs; }
  remove() { H.remove(this.__n); }
  querySelector(sel) {
    const r = H.queryOne(this.__n, sel);
    return r ? new El(r) : null;
  }
  querySelectorAll(sel) { return H.select(this.__n, sel).map((n) => new El(n)); }
  closest(sel) {
    let n = this.__n;
    while (n && n.tag !== '#root') {
      if (H.select(n, sel).length || H.select(n.parent || n, sel).indexOf(n) !== -1) break;
      n = n.parent;
    }
    return n ? new El(n) : null;
  }
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  addEventListener() { /* no-op */ }
  click() { /* no-op */ }
}

function makeDocument(root) {
  const state = { title: '' };
  const doc = {
    querySelector: (sel) => { const n = H.queryOne(root, sel); return n ? new El(n) : null; },
    querySelectorAll: (sel) => H.select(root, sel).map((n) => new El(n)),
    getElementById: (id) => { const n = H.queryOne(root, '#' + id); return n ? new El(n) : null; },
    getElementsByClassName: (c) => H.select(root, '.' + c).map((n) => new El(n)),
    getElementsByTagName: (t) => H.select(root, t).map((n) => new El(n)),
    createElement: (tag) => new El({ tag: String(tag).toLowerCase(), attrs: {}, children: [], parent: null }),
    addEventListener: () => {},
    readyState: 'complete',
  };
  Object.defineProperty(doc, 'body', { get: () => new El(root) });
  Object.defineProperty(doc, 'documentElement', { get: () => new El(root) });
  Object.defineProperty(doc, 'title', {
    get: () => state.title,
    set: (v) => { state.title = String(v); },
  });
  doc.__state = state;
  return doc;
}

function runScripts(root, scripts, baseUrl) {
  const applied = [];
  const errors = [];
  const doc = makeDocument(root);
  const hiddenSelectors = [];

  const sandbox = {
    document: doc,
    window: null,
    location: { href: baseUrl || '' },
    setTimeout: () => 0,
    clearTimeout: () => {},
    console: { log: () => {}, warn: () => {}, error: () => {} },
    GM_addStyle: (css) => {
      String(css).replace(/\/\*[\s\S]*?\*\//g, '').split('}').forEach((chunk) => {
        const i = chunk.indexOf('{');
        if (i > 0) {
          const sels = chunk.slice(0, i).split(',').map((s) => s.trim()).filter(Boolean);
          hiddenSelectors.push(...sels);
        }
      });
      return {};
    },
    GM_log: () => {},
    unsafeWindow: null,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.unsafeWindow = sandbox;

  let ctx;
  try { ctx = vm.createContext(sandbox); } catch (e) { return { applied, errors: ['沙箱初始化失败: ' + e.message] }; }

  for (let k = 0; k < scripts.length; k++) {
    const src = String(scripts[k] || '').trim();
    if (!src) continue;
    const name = '脚本#' + (k + 1);
    if (src.length > 64 * 1024) { errors.push(name + '：超过 64KB 限制'); continue; }
    try {
      vm.runInContext(src, ctx, { timeout: 2500, displayErrors: true, filename: name + '.user.js' });
      applied.push(name);
    } catch (e) {
      errors.push(name + '：' + (e && e.message ? e.message : String(e)));
    }
  }

  // GM_addStyle 收集到的选择器按隐藏处理
  let hidden = 0;
  for (const sel of hiddenSelectors) {
    let hits = [];
    try { hits = H.select(root, sel); } catch (e) { hits = []; }
    for (const el of hits) { H.remove(el); hidden++; }
  }

  const newTitle = doc.__state.title;
  return { applied, errors, hidden, title: newTitle || '' };
}

module.exports = { runScripts };