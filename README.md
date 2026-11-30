# 小浏览器 · 微信小程序

在微信里直接看网页：服务端抓取 + 结构化渲染，不依赖 `web-view`、不需要企业主体、不需要备案域名。
首页就是搜索框，正文可读、链接可点、图片可放大，自带书签、历史、深色模式、UA 切换、Adblock 规则和油猴脚本。

![截图](docs/screenshot.png)

```
搜索/网址 ──► 云函数或自托管服务 ──► 抓取 HTML ──► ABP 过滤 ──► GM 脚本 ──► 正文抽取 ──► 结构化块
                                                                                    │
微信小程序 ◄──────────────────── JSON（blocks/links/images） ◄───────────────────────┘
```

小程序端只做三件事：输入、渲染块、存本地书签/历史。所有网络与解析都在服务端完成，
因此绕开了「小程序不能直接请求任意外部域名」和「个人主体不能用 web-view」这两道墙。

## 能力对照

| 需求 | 状态 | 说明 |
| --- | --- | --- |
| 打开即搜索框 | ✅ | 首页输入框自动聚焦，网址/搜索词自动识别 |
| 任意网站 | ✅ | 服务端抓取，桌面/手机 UA 可切换 |
| 阅读模式 / 原文模式 | ✅ | 正文抽取；抽取失败自动回退原文 |
| 书签 / 历史 | ✅ | 本地存储，可搜索删除，上限 200 条 |
| 页面内链接跳转 | ✅ | 正文里的 `<a>` 变成可点片段，底部「链接」页列出全部链接 |
| 图片 | ✅ | 懒加载 + 点击全屏预览 |
| 深色模式 | ✅ | 手动切换，全站跟随 |
| Adblock 规则导入 | ✅ | 服务端执行，支持 `||domain^`、`@@` 例外、`##selector` 隐藏、`$type` 选项 |
| 油猴脚本 | ✅（GM 子集） | 服务端沙箱执行：`querySelector(All)`、`remove()`、`textContent`、`setAttribute`、`classList`、`GM_addStyle`、`document.title` |
| 多标签 | ✅ | 标签条 + 新标签，标题超长省略 |
| X5/Chromium 内核 | ❌ | 小程序无法嵌入任何自有内核；微信客户端内核不对外开放 |
| 原网页像素级还原 | ❌ | 无 JS 执行、无 CSS 布局，渲染的是「内容」不是「页面」 |
| web-view 直连 | ⚙️ 可选 | 非个人主体 + 已备案业务域名时可开启，用微信内核加载原网页 |

### 为什么没有内置内核

微信小程序的 `web-view` 是唯一能加载网页的组件，它用的是微信客户端自己的内核，开发者拿不到句柄：
不能指定内核版本、不能注入 JS、不能改请求头、不能读 DOM。个人主体甚至不能配置业务域名，
`web-view` 直接不可用。所以「带 X5 内核的浏览器」在小程序里不存在实现路径——这不是配置问题。

本项目的做法是换一条路：把「浏览器」拆成「渲染器 + 壳」。渲染器在服务端（可换内核、可注入脚本、可过滤广告），
壳是小程序原生页面。代价是没有 CSS 版式和 JS 交互，收益是个人主体也能用、任何域名都能开、还能做广告过滤和脚本注入。

## 跑起来

### 方式 A：云开发（推荐，零服务器）

1. 用微信开发者工具打开本目录，把 `project.config.json` 的 `appid` 换成你的小程序 AppID。
2. 开通云开发：开发者工具顶部「云开发」→ 新建环境（免费额度够用）。
3. 部署云函数：右键 `cloudfunctions/browse` → **上传并部署：云端安装依赖**。
   也可以命令行：
   ```bash
   npm i miniprogram-ci
   node -e "require('miniprogram-ci').cloud.uploadFunction({
     project: new (require('miniprogram-ci').Project)({appid:'wx...', type:'miniProgram', projectPath: process.cwd()+'/', privateKeyPath:'./private.key'}),
     env: '你的环境ID', name: 'browse', path: './cloudfunctions/browse', remoteNpmInstall: true
   })"
   ```
4. 编译预览。首页输入任意网址即可。

云函数不需要配置任何「服务器域名」，这是云开发的天然优势。

### 方式 B：自托管（Termux / VPS / 任意 Node）

```bash
node server/index.js          # 默认 127.0.0.1:8088
# 手机浏览器直接访问 http://127.0.0.1:8088 就是完整 H5 版
```

小程序里：设置 → 自托管接口 填 `https://你的域名`（不要带 /api）。
注意 `wx.request` 需要在小程序后台配置「服务器域名」，域名需 ICP 备案 + HTTPS；
只想自己用的话，开发阶段可在开发者工具勾选「不校验合法域名」。

### 方式 C：只当 H5 用

`server/public/index.html` 是一套等价的前端（同一套 API），可以直接扔到任意静态托管 + 反代后面。

### 方式 D：Cloudflare Worker + Browser Run（真 Chromium，能吃 JS 站点）

小程序设置里填 Worker 地址和密钥即可，后端代码在 `cloudflare/`：

```bash
cd cloudflare
wrangler secret put CF_API_TOKEN   # 权限 Browser Run - Edit
wrangler secret put SHARED_KEY
wrangler deploy
```

它能渲染 SPA、等懒加载、跑真脚本，代价是每页 5–10 秒和浏览器时长计费（Free 10 分钟/天，Paid $5 含 10 小时/月）。
国内实测 `*.workers.dev` DNS 被污染、CF 边缘首字节 3–8 秒，**必须绑自定义域名**，并优先考虑「境内入口 + CF 渲染」的混合架构。
细节、成本、缓存和 Puppeteer 进阶见 [cloudflare/README.md](cloudflare/README.md)。

### 可选：web-view 直连

设置里打开「web-view 直连」后，浏览页菜单会出现「内核直连」。前提：

- 小程序为非个人主体（企业/政府/媒体等）；
- 目标域名已完成 ICP 备案，在「开发管理 → 开发设置 → 业务域名」配置并通过根目录校验文件验证；
- 页面用 HTTPS，域名不带端口。

直连模式下用的是微信内核，能完整渲染原网页，但也就失去了广告过滤和脚本注入（那两项在服务端）。

## 规则与脚本

广告过滤支持 EasyList 子集：

```
||doubleclick.net^
||example.com/ads/*$script,image
@@||example.com/ads/allow^
example.com##.ad-banner
##.popup-mask
```

油猴脚本在服务端 `node:vm` 沙箱里执行，单条 64KB、超时 2.5s，提供 GM 子集：

```js
document.querySelectorAll('.paywall, .subscribe-mask').forEach(function (el) { el.remove(); });
document.title = document.title.replace(' - 广告站', '');
GM_addStyle('.footer-banner { display: none }');
```

不支持 `GM_xmlhttpRequest`、`unsafeWindow`、跨域请求和定时器回调（沙箱内 `setTimeout` 是空实现）。

## 目录

```
miniprogram/            小程序（原生，无框架）
  pages/home            搜索首页
  pages/browse          阅读器 + 菜单 + 链接面板
  pages/list            书签 / 历史
  pages/settings        UA、搜索引擎、ABP、脚本、后端
  pages/webview         可选直连页
  utils/                store（存储）、api（云函数/HTTP）、consts
cloudfunctions/browse/  云函数（vendor/ 由 server/ 同步）
server/                 抓取 + 解析 + 过滤引擎，同时提供 H5 与 HTTP API
  lib/html.js           容错 HTML 解析器 + CSS 选择器子集
  lib/reader.js         正文抽取 / 原文模式 → 结构化块
  lib/abp.js            Adblock Plus 规则子集
  lib/userscript.js     GM 子集沙箱
  lib/fetch.js          UA、重定向、GBK/UTF-8、SSRF 防护
tools/                  sync（同步到云函数）、check-static、serve
test/                   引擎单测、页面逻辑模拟、真实站点探针
```

## 测试

```bash
node --test test/engine.test.js   # 解析/抽取/ABP/脚本/SSRF 单测
node tools/check-static.js        # 无 AppID 时的静态校验（WXML 闭合、事件函数、JSON）
node test/mp-sim.js               # mock wx 跑页面逻辑，真实抓取一篇长文（需先启动 server）
node test/dump.js <url>           # 打印某页抽取出的块
```

## 已知限制

- 重 JS 的站点（SPA、需要登录、需要滚动加载）抓不到内容，会回退到原文模式或报错。
- 反爬站点可能返回 403 / 验证码页，可换 UA 或用 Googlebot UA 试试。
- 单页上限 3MB / 12 秒，超出截断。
- 正文抽取是启发式的，个别站点版式会乱，可以在 `server/lib/reader.js` 的 `SITE_RULES` 里加站点规则。
- 云函数单次 20s 超时，引擎内部限 9s。

## License

MIT