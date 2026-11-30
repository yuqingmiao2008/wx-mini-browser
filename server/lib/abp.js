'use strict';
// Adblock Plus 规则子集：网络规则 + 元素隐藏规则（服务端过滤）
const { select, remove } = require('./html');

function escChar(c) { return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function ruleToRegex(pattern) {
  let p = pattern;
  let out = '';
  let anchorStart = false;
  if (p.startsWith('||')) { out = '^[a-z][a-z0-9+.-]*:\\/\\/(?:[^\\/?#@]*\\.)?'; p = p.slice(2); anchorStart = true; }
  else if (p.startsWith('|')) { out = '^'; p = p.slice(1); anchorStart = true; }
  let anchorEnd = false;
  if (p.endsWith('|')) { anchorEnd = true; p = p.slice(0, -1); }
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') out += '.*';
    else if (c === '^') out += '(?:[^a-zA-Z0-9_.%-]|$)';
    else out += escChar(c);
  }
  if (anchorEnd) out += '$';
  return new RegExp(out, anchorStart ? 'i' : 'i');
}

const TYPE_ALIAS = {
  script: 'script', image: 'image', stylesheet: 'stylesheet', css: 'stylesheet',
  subdocument: 'subdocument', frame: 'subdocument', object: 'object', xmlhttprequest: 'xhr',
  xhr: 'xhr', media: 'media', font: 'font', other: 'other',
};

class Adblock {
  constructor(text) {
    this.rules = [];
    this.hide = [];
    this.hideExceptions = [];
    this.count = 0;
    this.parse(text || '');
  }

  parse(text) {
    const lines = String(text).split(/\r?\n/);
    for (let raw of lines) {
      const line = raw.trim();
      if (!line || line[0] === '!' || line[0] === '[') continue;
      if (line.indexOf('#@#') !== -1) {
        const sel = line.split('#@#')[1];
        if (sel) { this.hideExceptions.push(sel.trim()); this.count++; }
        continue;
      }
      if (line.indexOf('##') !== -1) {
        const sel = line.split('##')[1];
        if (sel) { this.hide.push(sel.trim()); this.count++; }
        continue;
      }
      if (line.indexOf('#?#') !== -1 || line.indexOf('#$#') !== -1) continue;
      let pattern = line;
      let types = null;
      let isException = false;
      if (pattern.startsWith('@@')) { isException = true; pattern = pattern.slice(2); }
      const dollar = pattern.lastIndexOf('$');
      if (dollar > 0 && dollar > pattern.lastIndexOf('/')) {
        const opts = pattern.slice(dollar + 1);
        pattern = pattern.slice(0, dollar);
        const list = opts.split(',').map((s) => s.trim().toLowerCase());
        const keep = [];
        for (const t of list) {
          if (t.startsWith('~')) continue;
          if (TYPE_ALIAS[t]) keep.push(TYPE_ALIAS[t]);
        }
        if (keep.length) types = keep;
      }
      if (!pattern) continue;
      try {
        this.rules.push({ re: ruleToRegex(pattern), types, isException });
        this.count++;
      } catch (e) { /* 坏规则跳过 */ }
    }
  }

  match(url, type) {
    if (!url) return false;
    const t = type || 'other';
    let blocked = false;
    for (let k = 0; k < this.rules.length; k++) {
      const r = this.rules[k];
      if (r.types && r.types.indexOf(t) === -1) continue;
      if (!r.re.test(url)) continue;
      if (r.isException) return false;
      blocked = true;
    }
    return blocked;
  }

  applyToDom(root, baseUrl, stats) {
    const s = stats || { removed: 0, hidden: 0 };
    // 1) 元素隐藏
    for (const sel of this.hide) {
      if (this.hideExceptions.indexOf(sel) !== -1) continue;
      let hits = [];
      try { hits = select(root, sel); } catch (e) { hits = []; }
      for (const el of hits) { remove(el); s.hidden++; }
    }
    // 2) 资源拦截（script/img/iframe/link/media/source）
    const RES = [
      ['script', 'script', 'src'],
      ['img', 'image', 'src'],
      ['iframe', 'subdocument', 'src'],
      ['link', 'stylesheet', 'href'],
      ['source', 'media', 'src'],
      ['video', 'media', 'src'],
      ['audio', 'media', 'src'],
      ['embed', 'object', 'src'],
    ];
    for (const [tag, type, attr] of RES) {
      let els = [];
      try { els = select(root, tag); } catch (e) { els = []; }
      for (const el of els) {
        const raw = el.attrs[attr] || el.attrs['data-src'] || '';
        if (!raw) continue;
        let abs = raw;
        try { abs = new URL(raw, baseUrl).toString(); } catch (e) { continue; }
        if (this.match(abs, type)) { remove(el); s.removed++; }
      }
    }
    return s;
  }
}

module.exports = { Adblock, ruleToRegex };