# 示例

- 官方 7 个技能包 + 1 个示例在 `site/skills/`，可直接当模板；
- 写自定义技能：打开 `site/creator/`，选模板 → 改字段 → 下载；
- 写入周计划示例：创作器里选「写入周计划」（自动带 `minAppVersion: 30.0.0`）；
- 纯输入示例：英语句子检查 / 报错解释；
- 契约样例：`spec/fixtures/valid/*.json`、`spec/fixtures/invalid/*.json`；
- 命令：
  ```bash
  node scripts/build-catalog.mjs --write
  node scripts/validate.mjs --root site
  node scripts/check-conformance.mjs
  ```
