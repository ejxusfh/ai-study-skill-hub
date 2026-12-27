# 参与贡献

欢迎写技能、修网站、补文档；也欢迎试用后反馈。

## 先看

- 作者指南：`docs/AUTHOR_GUIDE.md`
- 契约：`spec/README.md`
- 平台说明：`README.md`
- 常见问题/安全：`SECURITY.md`

## 提交一个技能

1. 打开网站 `/creator/`，选模板、改字段；
2. 下载 `.learnskill.json` → 放进 `site/skills/`；
3. 复制 meta 标签 → 保存为 `site/meta/技能id.json`（可选）；
4. 在电脑运行：
   ```bash
   node scripts/build-catalog.mjs --write
   node scripts/validate.mjs --root site
   node scripts/check-conformance.mjs
   ```
5. 提交 PR；CI 会再跑一遍。

**不要手改 `site/catalog.json`**；改了技能包必须重新 `build-catalog --write`。

## PR 要求

- 只改与本次贡献相关的文件；
- 通过 CI；
- 新技能：id 不与官方/已有重复，不冒用 `lib_` 前缀；权限最小化；提示词不编造、不诱导作弊、不要求隐私；
- 不包含 APK、Key、签名文件、个人数据、广告/外链；
- 写清：改了什么、为什么、怎么测。

## 反馈/Issue

- 试用反馈：用 Issue 模板「试用反馈」；
- Bug：用「Bug 反馈」；
- 安全：走私聊，不要公开 Issue。

## 许可

提交代码/技能即表示同意以仓库的 MIT 许可证发布（技能文本如需其他许可，请在 PR 里注明）。
