# GitHub 仓库接入手册（电脑最后一次操作）

> 目标：让这个文件夹成为一个可协作、可自动校验、可自动部署的仓库。  
> 做完后，电脑端就可以停了；之后你只负责试用/接受反馈。

## 1. 建仓库并推送

```bash
cd AI学习手账_电脑端最终收尾包
git init
git add .
git commit -m "init: AI 学习手账技能平台 v2.0（8 个官方技能 + 创作器 + CI）"
git branch -M main
git remote add origin https://github.com/<你的账号>/<仓库名>.git
git push -u origin main
```

**不要提交**：APK、`*.apk.*`、`.reapk/`、API Key、签名文件、个人数据、`.env`。  
`.gitignore` 已忽略常见项；`SECURITY.md` 写了安全边界。

## 2. 打开 Actions

- 仓库 → Actions → 允许 workflows；
- 推送后应自动跑 `validate-skills`：
  1. 双端一致性（`check-conformance`）；
  2. `build-catalog --check`；
  3. `validate --root site`。
- 如果失败，把日志发我/贴到 Issue。

## 3. 保护 main

- Settings → Branches → Add rule：`main` 要求 PR + 至少 1 个 review + 状态检查通过；
- 不允许直接 push（作者也走 PR）。

## 4. 接 Netlify（可选，两种都行）

**A. 继续拖拽（最简单，当前方式）**
- 把 `site/` 文件夹拖到现有站点的 Deploys；网址不变。

**B. 让 Netlify 自动从 GitHub 部署**
- Netlify → Site configuration → Build & deploy → Link repository；
- Build command 留空；Publish directory 填 `site`；
- 仓库里的 `netlify.toml` 已设置 publish=`site` 和 CORS；`site/_headers` 也在；
- 之后每次 push/main 合并会自动部署；
- 首次连接后，检查 `https://你的域名/catalog.json` 有 `Access-Control-Allow-Origin: *`。

> 当前站点是拖拽部署；改成 Git 连接前确认不会影响现有 URL。

## 5. 第一次真实投稿

- 作者用 `/creator/` 生成技能包 + meta；
- 按 `CONTRIBUTING.md` 提 PR；
- 审核：权限最小化、提示词不编造/不诱导作弊/不要求隐私、id 不冒用官方；
- 合并前 CI 必须全绿；合并后部署；
- 作者署名用 `author`；暂不做账号认证（以后再说）。

## 6. 最后一个检查

```bash
node scripts/check-live.mjs
```

它会检查线上：CORS、8 个技能、sha256、创作器。  
全部通过后，电脑端任务结束。

## 7. 现在不要做

- 账号/登录/后台/评分/支付/云同步；
- 代码插件/沙箱；
- 公开匿名上传；
- 把个人 Key、APK、签名私钥放仓库。
