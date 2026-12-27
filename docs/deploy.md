# 部署

这是一个纯静态站点：**没有构建步骤、没有后端、没有环境变量**。把整个目录原样放到任意 HTTPS 静态托管即可。

## 本地预览

```bash
node tools/serve.js          # http://127.0.0.1:8765/
node tools/serve.js 8766     # 换端口
```

也可以使用其他静态服务器（如 `python -m http.server 8765`，然后打开 `http://127.0.0.1:8765/`）。

> 不要直接双击 `index.html`：`file://` 下浏览器会拦截 `fetch('catalog.json')`，页面会显示加载失败提示。这是浏览器的安全策略，不是目录坏了。

## 推荐：GitHub Pages

### 1. 建仓库并推送

```bash
git init -b main
git add .
git commit -m "P1: static skill catalog"
git remote add origin https://github.com/<你的用户名>/ai-study-skill-hub.git
git push -u origin main
```

如果是第一次在本机使用 Git，需要先设置提交身份：

```bash
git config --global user.name "<你的名字>"
git config --global user.email "<你的邮箱>"
```

> 推送到 GitHub 前确认 `.gitignore` 生效，仓库里没有 APK、Key、签名文件；`node tools/validate.js` 应通过。

### 2. 开启 Pages

1. 打开仓库 → **Settings → Pages**；
2. **Build and deployment → Source** 选择 **Deploy from a branch**；
3. **Branch** 选 `main`，目录选 `/(root)`，点 **Save**；
4. 等待 1–2 分钟，页面顶部会出现部署地址。

仓库根目录已经包含 `.nojekyll`，不会走 Jekyll 构建，静态文件按原样发布。

### 3. 地址

- 目录页：`https://<你的用户名>.github.io/ai-study-skill-hub/`
- 目录 JSON：`https://<你的用户名>.github.io/ai-study-skill-hub/catalog.json`

如果仓库名是 `<你的用户名>.github.io`，地址会变成根路径：

- 目录页：`https://<你的用户名>.github.io/`
- 目录 JSON：`https://<你的用户名>.github.io/catalog.json`

> 未来公开技能目录时，仓库应为 **Public**（GitHub Pages 对私有仓库的支持取决于账户套餐）。仓库里只有公开目录与技能包，不放个人数据。

### 4. 验证

```bash
curl -I https://<你的用户名>.github.io/ai-study-skill-hub/
curl https://<你的用户名>.github.io/ai-study-skill-hub/catalog.json
```

浏览器验证：

- 页面出现 4 个技能卡片；
- 搜索「英语」只剩英语句子检查；
- 点击标签「编程」只剩报错解释；
- 「下载技能包」能拿到 `技能名.learnskill.json`；
- 手机宽度无横向滚动；
- 把下载到的文件按 README 步骤在手机 App 里安装。

## Cloudflare Pages

方式 A：Git 集成

1. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**；
2. 选择仓库；
3. Build command 留空，Build output directory 填 `/`；
4. 部署后得到 `https://<项目名>.pages.dev/`。

方式 B：命令行（需要先登录）

```bash
npx wrangler pages deploy . --project-name=ai-study-skill-hub
```

方式 C：Direct Upload（控制台上传整个目录）。部署后在 Pages 项目里绑定自定义域名（可选）。

## Netlify

### 方式 A：匿名部署（最快，不需要账号）

```bash
node tools/deploy-netlify-drop.js --site-only
```

脚本会通过 Netlify Drop API 创建临时站点，只上传页面、`catalog.json`、`assets/` 和 `skills/`，并输出：

- Site URL（例如 `https://xxx.netlify.app/`）；
- `catalogUrl`（同一域名的 `/catalog.json`）；
- 认领地址。

**未认领的匿名站点会在 60 分钟后自动删除**。打开认领地址、登录或注册 Netlify 即可保留；认领地址里带有认领令牌，只发给站点所有者，不要写进仓库或群聊。

> **Netlify 新账号默认把项目设为 Private（2026-07-28 起）**：认领后访客会看到 Netlify 登录页 / HTTP 401。请在项目里打开 **Project configuration → General → Visitor access → Project visibility**，选择 **Public**（或在项目概览点 **Make public**），否则手机无法直接访问。已登录 Netlify 时也可以用：

```bash
NETLIFY_AUTH_TOKEN=xxx node tools/deploy-netlify-drop.js --site-only
```

自动认领。部署完成后先用 `curl -I` 或浏览器确认 HTTPS 可访问。

### 方式 B：Netlify Drop 网页

打开 Netlify Drop，把本目录拖进去（最快），或只拖页面 + `catalog.json` + `assets/` + `skills/` 的目录；随后认领站点。

### 方式 C：连接 Git 仓库

Build command 留空，Publish directory 填 `.`；部署后得到 `https://<站点名>.netlify.app/`。

### 方式 D：Netlify CLI

安装 Netlify CLI 并登录后：

```bash
netlify deploy --prod --dir .
```

## 子路径 / 自定义域名

页面内所有资源、`catalog.json` 的 `package` 都是相对路径，因此：

- 部署在 `https://example.com/ai-study-skill-hub/` 下可用；
- 绑定自定义域名后也可用，不需要改代码；
- 只需要保证 `index.html`、`assets/`、`catalog.json`、`skills/` 在同一个根目录下。

## 缓存

- `catalog.json` 读取时带 `?v=<时间戳>` 且 `cache: 'no-store'`，部署新目录后刷新页面即可看到；
- 技能包详情读取同样不走旧缓存；
- 下载链接是普通相对 URL，浏览器/托管 CDN 可能短暂缓存；更新技能后建议同时提升 `version` 并刷新页面；
- 如果更新了 `index.html` / JS / CSS，普通浏览器刷新或等待托管 CDN 刷新即可。

## 上线后检查清单

- [ ] 页面、`catalog.json`、4 个技能包都能通过 HTTPS 访问；
- [ ] 手机上打开页面，宽度可读、无横向滚动；
- [ ] 4 个技能都能下载为 `.learnskill.json`；
- [ ] 手机 App v29.2 能从下载目录安装 4 个技能；
- [ ] 同 id 再次导入显示「更新」；
- [ ] 仓库里没有 APK、Key、签名文件、个人数据（跑 `node tools/validate.js`）；
- [ ] 记录下最终的两个地址：目录页地址、`catalogUrl`，发回手机端。

## 不要做的事

- 不要为 P1 引入账号、登录、上传后台、评论、支付、数据库；
- 不要把 APK 或个人 Key 放进仓库；
- 不要在网页里加载第三方统计/广告/字体脚本（当前页面也不加载）；
- 不要把 `skills/` 交给不信任的人修改后直接发布；发布前跑校验。
