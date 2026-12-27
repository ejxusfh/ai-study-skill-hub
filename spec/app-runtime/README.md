# App 运行时快照

- 文件：`skills_runtime.js`
- 来源：AI 学习手账 v30.3.0（`30.3.0/70`）
- 用途：让 `scripts/check-conformance.mjs` 在没有 Android/浏览器的情况下，直接调用 App 的 `validateSkill` 与 `sha256Hex`，与平台规则跑同一批 fixtures。

**规则：App 改了 `skills_runtime.js`（校验、版本、哈希、权限），就把这个快照同步更新，并跑：**

```bash
node scripts/check-conformance.mjs
```

否则 CI 会失败——这是故意的，防止 App 和平台规则悄悄漂移。
