# 安全说明

## 报告安全问题

发现安全问题（例如目录被篡改、技能包包含诱导性/恶意提示词、仓库误提交凭证）时，请通过**私有渠道**联系项目维护者，不要在公开 Issue 中粘贴：

- API Key、Client ID、签名文件或任何凭证；
- `localStorage` 导出、备份中的个人学习数据；
- 手机号、学号、学校/班级等个人信息。

修复前请不要公开利用细节。

## 本项目的安全边界

- 本仓库只包含静态网站、脚本、规范与**声明式技能包**（`learnskill-package/v1` / `learn-skill/v1`）。
- 技能包是 JSON：只能声明只读数据权限，或 `write.weekTasks` 受控写入；**不能在 App 中执行任意 JS**，也不能访问文件系统或任意网络（只能使用 App 自带 AI）。
- 目录页面只把技能内容当文本展示和下载，不执行技能里的提示词。
- 目录提供 `sha256`，App 在线安装时会校验；任何改动技能包后必须重新运行 `build-catalog.mjs --write`。
- 平台页面不登录、不收集数据、不加载第三方脚本；静态站用 `_headers` 提供 CORS，并用 CSP 限制页面来源。
- 写「本周任务」必须由用户在 App 内确认；不要通过社交工程绕过确认。
- 目录只托管展示与下载，**不承载任何用户数据**。

## 仓库里绝不能出现的内容

- 个人 APK / AAB；
- DeepSeek API Key、ima Client ID / API Key、Bearer Token；
- Android 签名文件：`*.p12`、`*.pfx`、`*.jks`、`*.keystore`、`signer.key`；
- `.env`、个人配置、`localStorage`/备份导出、手机号/学号等个人数据；
- Netlify 认领链接、Personal Access Token、Drop token 或其他部署令牌；
- 来源不明或未经审核的 `.learnskill.json`。

## 发布前检查

```bash
node scripts/check-conformance.mjs
node scripts/build-catalog.mjs --check
node scripts/validate.mjs --root site
```

CI（`.github/workflows/validate.yml`）会自动跑这三条；GitHub secret scanning 与本地 secret 扫描仍建议作为发布前的额外检查。

## 如果误提交了凭证

1. 立即在对应平台**吊销并重新生成** Key（仅删除 commit 不够）；
2. 用 `git filter-repo` 等方式清理历史，或重建仓库；
3. 检查 GitHub/托管平台的访问日志；
4. 通知可能受影响的用户。

## 托管方注意事项

- 使用 HTTPS；
- 只从本仓库/可信域名获取 `catalog.json`；
- 不要开启任何匿名上传、账号、评论或代码执行功能，除非另行完成审核与隔离设计；
- 未来支持社区投稿时，先补齐提示词审核、举报/下架、版本与责任追踪。
