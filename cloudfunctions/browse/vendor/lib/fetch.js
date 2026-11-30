'use strict';
// 服务端抓取：UA 预设、重定向、编码识别、SSRF 防护、体积/时长上限
// 只用 node:http(s)，不依赖全局 fetch —— 云函数 Node 16/18 都能跑
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');

const UA_PRESETS = {
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  wechat: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
};

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 12000;
const MAX_REDIRECTS = 5;

function isPrivateHost(hostname) {
  const h = (hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  if (h === '::1' || h === '::' || h.startsWith('fe80') || h.startsWith('fc') || h.startsWith('fd')) return true;
  return false;
}

function normalizeUrl(input) {
  let url = String(input || '').trim();
  if (!url) throw new Error('请输入网址');
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) {
    url = 'https://' + url;
  }
  let u;
  try { u = new URL(url); } catch (e) { throw new Error('网址格式不正确'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('只支持 http/https');
  if (isPrivateHost(u.hostname)) throw new Error('不允许访问内网地址');
  return u.toString();
}

function decompress(buf, encoding) {
  const enc = String(encoding || '').toLowerCase();
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return zlib.gunzipSync(buf);
    if (enc === 'deflate') return zlib.inflateSync(buf);
    if (enc === 'br') return zlib.brotliDecompressSync(buf);
  } catch (e) { /* 解压失败就用原始内容 */ }
  return buf;
}

function requestOnce(url, opts) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { reject(new Error('网址格式不正确')); return; }
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'user-agent': opts.ua,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'accept-encoding': 'gzip, deflate, br',
        'cache-control': 'no-cache',
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
      },
    }, (res) => {
      const chunks = [];
      let size = 0;
      let aborted = false;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) { aborted = true; req.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: decompress(Buffer.concat(chunks), res.headers['content-encoding']),
          truncated: aborted,
        });
      });
    });
    req.setTimeout(opts.timeout || TIMEOUT_MS, () => { req.destroy(new Error('抓取超时')); });
    req.on('error', (e) => reject(new Error(e.code === 'ENOTFOUND' ? '域名解析失败' : (e.message || '网络错误'))));
    req.end();
  });
}

function detectCharset(buf, contentType) {
  let cs = '';
  const m = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType || '');
  if (m) cs = m[1];
  if (!cs) {
    const head = Buffer.from(buf.slice(0, 4096)).toString('latin1');
    const mm = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
    if (mm) cs = mm[1];
  }
  cs = (cs || 'utf-8').toLowerCase();
  if (cs === 'gb2312' || cs === 'gbk') cs = 'gb18030';
  return cs;
}

function decodeBody(buf, contentType) {
  const cs = detectCharset(buf, contentType);
  try {
    return new TextDecoder(cs, { fatal: false }).decode(buf);
  } catch (e) {
    return new TextDecoder('utf-8', { fatal: false }).decode(buf);
  }
}

async function fetchPage(input, options) {
  const o = options || {};
  const started = Date.now();
  const ua = UA_PRESETS[o.ua] || UA_PRESETS.desktop;
  let url = normalizeUrl(input);
  const chain = [];
  let res = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (hop === MAX_REDIRECTS) throw new Error('重定向次数过多');
    res = await requestOnce(url, { ua, timeout: o.timeout || TIMEOUT_MS, cookie: o.cookie });
    const loc = res.headers.location;
    if ([301, 302, 303, 307, 308].includes(res.status) && loc) {
      const next = new URL(loc, url).toString();
      if (isPrivateHost(new URL(next).hostname)) throw new Error('不允许访问内网地址');
      chain.push(next);
      url = next;
      continue;
    }
    break;
  }

  const contentType = res.headers['content-type'] || '';
  const charset = detectCharset(res.body, contentType);
  const body = decodeBody(res.body, contentType);
  const finalUrl = chain.length ? chain[chain.length - 1] : url;

  if (!/text\/html|application\/xhtml|text\/plain|application\/xml|text\/xml/i.test(contentType) && body.indexOf('<') === -1) {
    throw new Error('目标不是 HTML 页面（' + (contentType || '未知类型') + '）');
  }

  return {
    ok: res.status >= 200 && res.status < 400,
    status: res.status,
    url: finalUrl,
    requested: input,
    chain,
    contentType,
    charset,
    bytes: res.body.length,
    truncated: !!res.truncated,
    html: body,
    elapsed: Date.now() - started,
    ua: ua.slice(0, 40),
  };
}

module.exports = { fetchPage, normalizeUrl, UA_PRESETS, isPrivateHost };