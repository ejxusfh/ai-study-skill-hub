# 部署与发布

## 当前线上

- 目录：<https://delightful-marzipan-86e849.netlify.app/>
- 创作器：<https://delightful-marzipan-86e849.netlify.app/creator/>
- `catalog.json`：<https://delightful-marzipan-86e849.netlify.app/catalog.json>

线上文件全部来自仓库根目录的 `site/`。`site/` 外的 `scripts/`、`spec/`、`docs/` 不参与部署。

## 修改站点后本地检查

```bash
node scripts/build-catalog.mjs --write
node scripts/validate.mjs --root site
node scripts/check-conformance.mjs
node scripts/build-catalog.mjs --check
```

预览（可选）：

```bash
python -m http.server 8000 --directory site
# http://localhost:8000/  http://localhost:8000/creator/
```

## 发布到 Netlify

需要先登录 Netlify，并把仓库目录关联到这个站点（只需一次）：

```bash
netlify login
netlify link
netlify deploy --prod --dir=site
```

如果使用环境变量（适合脚本/CI，不要把 token 写进仓库）：

```bash
NETLIFY_AUTH_TOKEN=... NETLIFY_SITE_ID=... netlify deploy --prod --dir=site
```

当前站点也可以直接在 Netlify 控制台的项目里部署 `site/` 目录。无论哪种方式，发布后保持原来的域名不变。

## 发布后验证

```bash
curl -I https://delightful-marzipan-86e849.netlify.app/catalog.json
```

应该确认：

- `catalog.json` 里每个技能都有 `sha256`；
- 响应头包含 `Access-Control-Allow-Origin: *`（来自 `site/_headers`）；
- `/creator/` 能打开「写技能」页面；
- 新技能能下载，并在手机 App v30.1 的在线目录/安装链接里通过 `sha256` 校验后安装。

## 安全

- 不要把 Personal Access Token、`NETLIFY_AUTH_TOKEN`、Netlify Drop 认领链接写进仓库、Issue 或聊天截图；
- 令牌只放在本机环境变量或 Netlify 后台，用完即撤销；
- 站点只托管静态文件和声明式 JSON，不执行技能里的任何代码；
- 不提交 APK、签名文件、个人 API Key 或 `localStorage` 数据。
