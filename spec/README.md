# 契约（Spec）：AI 学习手账技能 v1

这个目录是**唯一规范**。App（`skills_runtime.js`）和平台（`site/shared/skill-rules.mjs`）都要通过同一批 fixtures。

## 文件

| 文件 | 作用 |
|---|---|
| `skill.schema.json` | `learn-skill/v1` 技能 |
| `package.schema.json` | `learnskill-package/v1` 技能包 |
| `catalog.schema.json` | `learn-skill-catalog/v1` 目录 |
| `fixtures/` | 合法/非法样例；双端一致性测试用 |
| `app-runtime/skills_runtime.js` | App v30.0 运行时快照；App 改了要同步更新 |
| `CHANGELOG.md` | 规范变化 |

## 版本与兼容

- 当前技能协议：`learn-skill/v1`；目录：`learn-skill-catalog/v1`。
- 只做**向后兼容的加法**：新增可选字段；旧 App 会忽略未知字段，新 App 能识别。
- 任何破坏性改动 → 升到 `learn-skill/v2`，并保留旧版解析。
- App 版本用 `x.y.z` 比较；`minAppVersion` 是技能可选字段，缺省/空字符串表示不限制。
- 当前 App 版本：v30.0.0。

## minAppVersion

- 技能包可选字段，例如 `"minAppVersion": "30.0.0"`；
- App 安装前比较版本；低于要求会明确报错，不静默安装；
- 目录条目的 `minAppVersion` 由构建脚本从技能包复制；
- 格式：`^\d+\.\d+(\.\d+)?$`。

## sha256（防篡改）

- 目录条目必须有 `sha256`；
- 定义：**线上 `.learnskill.json` 文件字节的 SHA-256**，小写十六进制；
- 构建脚本从磁盘读文件字节计算；App 用 `fetch` 拿到文本后按 UTF-8 重新编码计算并比对；
- 因此：**技能包文件必须是 UTF-8、不要 BOM、不要二次格式化**；文件改动后必须重新构建目录；
- App 只在「在线目录安装」时校验（链接/复制码/文件没有预期哈希）；
- 校验失败会拒绝安装。以后可升级为签名（Ed25519）。

## 单一事实源

```text
site/skills/<id>.learnskill.json   ← 技能包（唯一事实源）
site/meta/<id>.json                ← tags / order（可选）
site/meta/catalog.json             ← updatedAt
site/catalog.json                  ← 由 build-catalog 生成，不要手改
```

## 校验命令

```bash
node scripts/build-catalog.mjs --write   # 生成 catalog（含 sha256）
node scripts/validate.mjs --root site    # 校验目录 + 包 + sha256
node scripts/check-conformance.mjs       # 双端一致性 + sha256 验证
```

CI 使用 `--check` 确保仓库里的 catalog 与构建一致。

## Fixtures

`fixtures/valid/*.json` 和 `fixtures/invalid/*.json`，每个文件：

```json
{ "name": "说明", "expect": "valid", "skill": { ... } }
```

`check-conformance.mjs` 会同时跑平台规则与 App 运行时，要求：
- `expect=valid` 两边都通过，且规范化后的技能对象完全一致；
- `expect=invalid` 两边都拒绝；
- 另外验证 App 的 SHA-256 与 Node crypto 一致。

## 变更记录

见 `CHANGELOG.md`。
