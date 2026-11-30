// Cloudflare Worker：Browser Run 渲染 + 本地正文抽取
// 部署：wrangler deploy（见 README）。环境变量：CF_ACCOUNT_ID / CF_API_TOKEN / SHARED_KEY
import readerMod from './vendor/reader.js';
import abpMod from './vendor/abp.js';

const { extract } = readerMod;
const { Adblock } = abpMod;

const UA = {
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  wechat: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50.2701(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type,x-key',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS },
  });
}

function badUrl(raw) {
  let u;
  try { u = new URL(String(raw)); } catch (e) { return true; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return true;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.endsWith('.local') || h.endsWith('.internal')) return true;
  return false;
}

async function browserRun(path, payload, env) {
  const acct = env.CF_ACCOUNT_ID;
  const token = env.CF_API_TOKEN;
  if (!acct || !token) throw new Error('缺少 CF_ACCOUNT_ID / CF_API_TOKEN，见 wrangler secret put');
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/browser-rendering/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return res;
}

async function renderHtml(target, opts, env) {
  const body = {
    url: target,
    userAgent: UA[opts.ua] || UA.desktop,
    gotoOptions: { waitUntil: opts.waitUntil || 'networkidle2', timeout: 20000 },
    rejectResourceTypes: ['media', 'font'],
  };
  if (opts.waitSelector) body.waitForSelector = { selector: opts.waitSelector, timeout: 8000 };
  if (opts.cookie) body.cookies = [{ name: 'x', value: opts.cookie, domain: new URL(target).hostname, path: '/' }];

  const res = await browserRun('content', body, env);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('Browser Run 返回非 JSON：' + text.slice(0, 120)); }
  if (!data.success) {
    const msg = (data.errors && data.errors[0] && data.errors[0].message) || `HTTP ${res.status}`;
    throw new Error('Browser Run: ' + msg);
  }
  const r = data.result;
  return typeof r === 'string' ? r : (r && (r.content || r.html)) || '';
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (u.pathname === '/health') return json({ ok: true, engine: 'cloudflare-browser-run' });

    if (u.pathname === '/shot') {
      if (env.SHARED_KEY && u.searchParams.get('key') !== env.SHARED_KEY) return json({ ok: false, error: 'unauthorized' }, 401);
      const target = u.searchParams.get('url') || '';
      if (badUrl(target)) return json({ ok: false, error: '网址不合法' }, 400);
      const res = await browserRun('screenshot', {
        url: target,
        userAgent: UA[u.searchParams.get('ua')] || UA.desktop,
        gotoOptions: { waitUntil: 'networkidle2', timeout: 20000 },
        viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
        fullPage: true,
      }, env);
      return new Response(res.body, {
        status: res.status,
        headers: { 'content-type': res.headers.get('content-type') || 'image/png', 'cache-control': 'public, max-age=600', ...CORS },
      });
    }

    if (u.pathname !== '/browse') return json({ ok: false, error: 'not found' }, 404);
    if (env.SHARED_KEY && request.headers.get('x-key') !== env.SHARED_KEY) return json({ ok: false, error: 'unauthorized' }, 401);

    let input = {};
    try {
      if (request.method === 'POST') input = await request.json();
      else input = Object.fromEntries(u.searchParams.entries());
    } catch (e) { return json({ ok: false, error: '请求体不是 JSON' }, 400); }

    const target = String(input.url || input.q || '').trim();
    if (!target || badUrl(target)) return json({ ok: false, error: '请输入合法网址' }, 400);
    if (!/^https?:\/\//i.test(target)) {
      return json({ ok: false, error: '这里只接受完整网址；搜索词请在客户端换成搜索引擎 URL' }, 400);
    }

    const t0 = Date.now();
    try {
      const html = await renderHtml(target, {
        ua: input.ua, waitUntil: input.waitUntil, waitSelector: input.waitSelector, cookie: input.cookie,
      }, env);
      if (!html || html.length < 80) throw new Error('渲染结果为空');

      const abpStats = { removed: 0, hidden: 0 };
      const abp = input.abpText ? new Adblock(String(input.abpText).slice(0, 60000)) : null;
      const doc = extract(html, {
        url: target,
        mode: input.mode === 'raw' ? 'raw' : 'reader',
        maxBlocks: 400,
        before: (root, base) => { if (abp) abp.applyToDom(root, base, abpStats); },
      });

      return json({
        ok: true,
        ...doc,
        page: { status: 200, bytes: html.length, elapsed: Date.now() - t0, ua: input.ua || 'desktop', chain: [] },
        filter: {
          abp: abp ? { rules: abp.count, removed: abpStats.removed, hidden: abpStats.hidden } : null,
          scripts: { applied: [], errors: ['Browser Run 模式不执行服务端脚本，页面 JS 由真实浏览器执行'] },
        },
        cost: Date.now() - t0,
        backend: 'cloudflare',
      });
    } catch (e) {
      return json({ ok: false, error: (e && e.message) || String(e), url: target });
    }
  },
};