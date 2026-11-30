# Cloudflare 无头浏览器后端

用 Cloudflare Browser Run（原 Browser Rendering）跑真实 Chromium，把渲染后的 HTML 交给同一套正文抽取引擎，
小程序端拿到的 JSON 和自托管后端完全一致，只多一个 `backend: "cloudflare"` 字段。

```
小程序 ──► Worker /browse ──► Browser Run /content（真 Chromium）──► 渲染后 HTML
                                    │
                               reader.js（同仓库）──► blocks/links/images ──► 小程序渲染
```

## 能解决什么

- SPA / 前端渲染站点：等 JS 跑完再取 HTML（`waitUntil: networkidle2`）
- 懒加载：真实浏览器会执行滚动触发的请求（首屏范围）
- 「展开全文」类按钮：可以在 Worker 里改成 Puppeteer 绑定后 `page.click()`（见下）
- 证书、HTTP/2、部分 JS 校验：浏览器自己处理
- 截图：`/shot` 直接返回整页 PNG，小程序当图片看，版式 100% 还原

解决不了的：登录态（除非传 cookie）、滑块/点选验证码、需要人机的风控页、付费墙。

## 部署

```bash
npm i -g wrangler          # 或 npx wrangler
cd cloudflare
wrangler login             # 手机浏览器可完成 OAuth
wrangler secret put CF_API_TOKEN   # Cloudflare API Token，权限 Browser Run - Edit
wrangler secret put SHARED_KEY     # 自定义一串密钥，小程序设置里填同一个
# account id 写在 wrangler.toml 的 [vars] 里
wrangler deploy
```

然后在 Cloudflare 控制台给 Worker 绑一个自定义域名（推荐，见下），
到小程序「设置 → Cloudflare Worker」填 `https://你的域名` 和 SHARED_KEY。

API Token 创建路径：My Profile → API Tokens → Create Token → 自定义，
权限选 `Account` / `Browser Run` / `Edit`，账号资源选你的账号即可。

## 成本与限制（2026-11 官方数据）

| | Workers Free | Workers Paid |
| --- | --- | --- |
| 浏览器时长 | 10 分钟/天 | 10 小时/月，超出 $0.09/小时 |
| 并发浏览器 | 3 | 10（月均），超出 $2/个 |
| 单次超时 | 60 秒 | 60 秒，`keep_alive` 可到 20 分钟 |
| Quick Actions 频率 | 1 次/10 秒 | 30 次/秒 |

一页按 6–9 秒算：Free 每天约 70–100 页；Paid 的 10 小时约 4000–6000 页/月，$5 起步。
Worker 本身的请求数另算，个人用量在免费额度内。

## 部署位置：先看这个

实测（江苏电信，本机直连）：

```
www.cloudflare.com        DNS 2.2s  连接 1.5s  首字节 4.1s
api.cloudflare.com        首字节 4.0s（可达）
discord.com（CF 代理）     首字节 3.9s
rentry.co（CF 代理）       首字节 4.1s
reddit.com（CF 代理）      首字节 8.3s
*.workers.dev             DNS 解析失败（被污染）
```

结论：

1. **不要用 `*.workers.dev`**，国内多数网络解析不了。必须绑自定义域名。
2. Cloudflare 边缘从国内访问是「能通但慢」，每次请求多 3–8 秒，加上浏览器渲染 5–10 秒，
   首屏 8–18 秒。缓存命中后才能快（见下）。
3. `wx.request` 的合法域名必须已备案且 HTTPS。把备案域名 CNAME 到 Cloudflare 属于境外接入，
   有被要求整改的风险；更稳的做法见「方案 B」。

## 方案 A：小程序直连 Worker

小程序 → CF Worker → 目标站。链路最短，但受上面 3 条限制。

## 方案 B：境内入口 + CF 渲染（推荐）

小程序 → 境内已备案服务器（或云函数）→ Cloudflare Browser Run → 目标站。

境内那台机器只做转发和缓存，域名备案在境内厂商，完全合规；
出口走服务器的 BGP 国际链路，比手机直连稳定；Cloudflare 的 key 也不下发到客户端。

改动很小：把 `server/engine.js` 的 `fetchPage` 换成调用 Browser Run 的 `/content`，
其余（抽取、ABP、小程序协议）完全不动。

## 缓存（省浏览器时长）

同 URL 的块 JSON 存 KV，TTL 10–30 分钟：

```toml
[[kv_namespaces]]
binding = "CACHE"
id = "xxxx"
```

在 `worker.mjs` 的 `/browse` 开头查 `env.CACHE.get(url+mode)`，命中直接返回；
渲染成功后 `put` 一份。新闻/博客这类页面命中率很高，能把 10 小时放大 3–5 倍。

## 想要「点开全文」「滚动加载」

Quick Actions 只能等，不能点。需要换成 Workers 的 Puppeteer 绑定：

```toml
compatibility_flags = ["nodejs_compat"]
[browser]
binding = "BROWSER"
```

```js
import puppeteer from '@cloudflare/puppeteer';
const browser = await puppeteer.launch(env.BROWSER);
const page = await browser.newPage();
await page.setUserAgent(UA.desktop);
await page.goto(url, { waitUntil: 'networkidle2' });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(800);
const html = await page.content();
await browser.close();
```

这样也能把油猴脚本真正注入浏览器执行（`page.evaluate(script)`），比服务端沙箱完整得多。
代价：Worker 代码要打包 `@cloudflare/puppeteer`，且并发受 10 个浏览器限制。

## 接口

`POST /browse`，header `x-key: <SHARED_KEY>`，body 与自托管一致：

```json
{ "url": "https://example.com", "mode": "reader", "ua": "desktop", "abpText": "||doubleclick.net^" }
```

`GET /shot?url=...&key=...` 返回整页 PNG（可直接给 `<image>` 用）。

## 本地测试

```bash
node tools/build-cf.js          # 同步 reader/html/abp 到 cloudflare/src/vendor
node --test test/cf-worker.test.js
```

测试用 stub 的 `fetch` 冒充 Browser Run，验证参数透传、抽取结果、鉴权、错误透出。