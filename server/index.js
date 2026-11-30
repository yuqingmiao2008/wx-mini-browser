'use strict';
// 本地/自托管 HTTP 服务：POST /api/browse 与小程序云函数同一套引擎
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { browse } = require('./engine');

const PORT = parseInt(process.env.PORT || '8088', 10);
const HOST = process.env.HOST || '127.0.0.1';

function json(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    });
    return res.end();
  }

  if (u.pathname === '/api/health') return json(res, 200, { ok: true, ts: Date.now() });

  if (u.pathname === '/api/browse') {
    try {
      let opts = {};
      if (req.method === 'POST') {
        const raw = await readBody(req, 256 * 1024);
        opts = raw ? JSON.parse(raw) : {};
      } else {
        opts = {
          url: u.searchParams.get('url') || '',
          mode: u.searchParams.get('mode') || '',
          ua: u.searchParams.get('ua') || 'desktop',
          engine: u.searchParams.get('engine') || 'baidu',
        };
      }
      if (opts.url && opts.url.length > 2048) throw new Error('网址过长');
      const data = await browse(opts);
      return json(res, 200, data);
    } catch (e) {
      return json(res, 200, { ok: false, error: e.message || String(e), url: '' });
    }
  }

  if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }

  let file = u.pathname === '/' ? '/index.html' : u.pathname;
  if (file.indexOf('..') !== -1) { res.writeHead(400); return res.end('bad path'); }
  const full = path.join(__dirname, 'public', file);
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    const ext = path.extname(full);
    const type = ext === '.html' ? 'text/html; charset=utf-8'
      : ext === '.js' ? 'application/javascript; charset=utf-8'
        : ext === '.css' ? 'text/css; charset=utf-8'
          : ext === '.png' ? 'image/png' : 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    res.end(buf);
  });
});

server.listen(PORT, HOST, () => {
  console.log('[mp-browser] http://' + HOST + ':' + PORT);
});