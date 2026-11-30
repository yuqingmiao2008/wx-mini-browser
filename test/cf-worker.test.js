'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const HTML = fs.readFileSync(path.join(__dirname, 'fixtures', 'article.html'), 'utf8');
const realFetch = global.fetch;
let calls = [];

global.fetch = async (url, opts) => {
  calls.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
  if (String(url).includes('/browser-rendering/content')) {
    return new Response(JSON.stringify({ success: true, result: HTML }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }
  return new Response(JSON.stringify({ success: false, errors: [{ message: 'unexpected' }] }), { status: 500 });
};

const workerPromise = import('../cloudflare/src/worker.mjs');
const env = { CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'tok', SHARED_KEY: 'k1' };

function req(body, headers) {
  return new Request('https://worker.example/browse', {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, headers || {}),
    body: JSON.stringify(body),
  });
}

test('Worker：渲染 + 抽取，返回与自托管同构的块', async () => {
  const worker = (await workerPromise).default;
  const res = await worker.fetch(req({ url: 'https://example.org/post/1' }, { 'x-key': 'k1' }), env);
  const d = await res.json();
  assert.strictEqual(d.ok, true);
  assert.strictEqual(d.backend, 'cloudflare');
  assert.ok(d.blocks.length > 3);
  assert.ok(d.blocks.some((b) => b.t === 'h'));
  assert.ok(d.links.some((l) => l.href === 'https://example.org/rel/link'));
  assert.strictEqual(calls[0].body.gotoOptions.waitUntil, 'networkidle2');
  assert.match(calls[0].body.userAgent, /Chrome/);
});

test('Worker：UA 与等元素参数透传', async () => {
  const worker = (await workerPromise).default;
  calls = [];
  const res = await worker.fetch(req({ url: 'https://example.org/post/1', ua: 'iphone', waitSelector: '#app' }, { 'x-key': 'k1' }), env);
  assert.strictEqual((await res.json()).ok, true);
  assert.match(calls[0].body.userAgent, /iPhone/);
  assert.strictEqual(calls[0].body.waitForSelector.selector, '#app');
});

test('Worker：ABP 在渲染后的 DOM 上生效', async () => {
  const worker = (await workerPromise).default;
  const res = await worker.fetch(req({
    url: 'https://example.org/post/1', abpText: '||doubleclick.net^\nexample.org##.ad-banner',
  }, { 'x-key': 'k1' }), env);
  const d = await res.json();
  assert.ok(d.filter.abp.hidden >= 1);
  assert.ok(!d.blocks.some((b) => (b.segs || []).some((s) => s.x.includes('广告位'))));
});

test('Worker：鉴权与网址校验', async () => {
  const worker = (await workerPromise).default;
  const noKey = await worker.fetch(req({ url: 'https://example.org/post/1' }, {}), env);
  assert.strictEqual(noKey.status, 401);
  const bad = await worker.fetch(req({ url: 'http://127.0.0.1/' }, { 'x-key': 'k1' }), env);
  assert.strictEqual(bad.status, 400);
  const notUrl = await worker.fetch(req({ url: '今天新闻' }, { 'x-key': 'k1' }), env);
  assert.strictEqual(notUrl.status, 400);
});

test('Worker：Browser Run 报错透出', async () => {
  const worker = (await workerPromise).default;
  global.fetch = async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'Navigation timeout' }] }), { status: 500 });
  const res = await worker.fetch(req({ url: 'https://example.org/post/1' }, { 'x-key': 'k1' }), env);
  const d = await res.json();
  assert.strictEqual(d.ok, false);
  assert.match(d.error, /Navigation timeout/);
  global.fetch = realFetch;
});