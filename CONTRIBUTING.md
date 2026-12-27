# 参与贡献

这个仓库是 **AI 学习手账** 的技能平台：技能目录、技能创作器、`spec/` 契约与校验脚本。

## 投稿一个技能

1. 打开线上创作器：<https://delightful-marzipan-86e849.netlify.app/creator/>（本地用 `python -m http.server` 起 `site/` 也可以）；
2. 选一个模板，改 id / 名称 / 简介 / 提示词与权限；
3. 确认页面上显示校验通过；
4. 点「下载 .learnskill.json」，放到 `site/skills/<id>.learnskill.json`；
5. 需要标签 / 排序时，点「复制 meta 标签」，保存为 `site/meta/<id>.json`（可选）；
6. 在仓库根目录运行：

```bash
node scripts/build-catalog.mjs --write
node scripts/validate.mjs --root site
node scripts/check-conformance.mjs
node scripts/build-catalog.mjs --check
```

7. 把改好的 `site/skills/`、`site/meta/`、`site/catalog.json` 一起提交，开 PR。

> **不要手改 `site/catalog.json`**；它由 `build-catalog` 生成，包含 `sha256`、`readonly`、`sockets`、`minAppVersion`、`package`。

## 技能审核重点

- 权限最小化：只申请真正需要的 sockets；写本周任务必须有用户确认；
- 提示词只根据数据说话，不编造、不诱导作弊、不冒充官方；
- 不要求用户上传隐私或提供 API Key；
- id 不要以 `lib_` 开头（留给官方）；不要用 `sprint`、`onepage` 保留名；
- 技能包必须是 UTF-8、无 BOM；改完文件后重新生成目录；
- 用新的 App 能力时，正确设置 `minAppVersion`。

## 修改规范或平台规则

规则变化时，先改 `spec/` 与 `spec/fixtures/`，再同步 `site/shared/skill-rules.mjs` 与 `spec/app-runtime/skills_runtime.js` 快照，然后运行：

```bash
node scripts/check-conformance.mjs
```

不要只改一边，否则 CI 会失败。

## 不要提交

- APK、`.p12`、`.jks`、`signer.key`、`.env`；
- DeepSeek / ima 凭证、Netlify PAT、Drop token；
- `localStorage` 数据、个人备份、手机号/学号等；
- 未审核的第三方 `.learnskill.json`。

## 开发约定

- 这是纯静态站，没有构建工具、没有 `npm install` 依赖；
- Node.js 18+（CI 使用 Node 20）；
- 提交信息建议：`skill: 新增 xxx`、`site: 更新目录页`、`spec: 调整校验规则`；
- 所有页面改动保持手机宽度可读、无横向滚动。

维护方式与安全问题见 [SECURITY.md](SECURITY.md)。
