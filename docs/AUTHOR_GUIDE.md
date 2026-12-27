# 作者指南：写一个 AI 学习手账技能（v1.1）

## 1. 技能是什么

一个**声明式 JSON**：声明读哪些本机数据、要不要用户填输入、写一段提示词、可选申请写「本周任务」。  
**不是代码**：不执行 JS、不读文件、不发网络请求。

## 2. 最省事：用创作器

打开 `https://你的域名/creator/`：

1. 选模板（错题诊断 / 今日行动 / 英语检查 / 报错解释 / 写入周计划 / 空白）；
2. 改字段；看状态，出现「通过」才能下载/复制；
3. 下载 `.learnskill.json`；复制安装码/安装链接/meta 标签。

## 3. 字段说明

| 字段 | 说明 | 限制 |
|---|---|---|
| `id` | 唯一英文 id；同 id 再导入会更新 | 2–40 位字母/数字/_/-；不能用 `sprint` / `onepage`；`lib_` 建议留给官方 |
| `name` | 显示名称 | ≤40 |
| `icon` | 一个 emoji | ≤6 |
| `version` | 版本号 | ≤20，如 1.0.0 |
| `author` | 作者展示名（不是身份认证） | ≤30 |
| `description` | 一句话简介 | ≤200 |
| `sockets` | `records` / `exams` / `knowledge` / `plans` / `write.weekTasks` | 只能用这 5 个 |
| `write` | 仅 `{"target":"weekTasks"}`；必须同时有 `write.weekTasks` | — |
| `inputs` | 用户输入项；0–6 个 | 见下 |
| `systemPrompt` | 系统提示 | ≤4000 |
| `prompt` | 用户提示，可用 `{{data}}`、`{{inputs}}` | 必填，≤8000 |
| `minAppVersion` | 最低 App 版本（可选） | 如 30.0.0；留空不限制 |

### inputs

- `label`：给用户看的标签（≤20）；
- `type`：`text` / `textarea` / `select`；
- `required`：是否必填；
- `placeholder`、`default`；
- `options`（仅 select）：`"subjects"` 用 App 科目，或字符串数组（≤20 项）。

### minAppVersion 怎么用

- 用了新 App 才有的能力，或想避免旧版解析差异时填；
- 例：写入类填 `30.0.0`；App v30 以下会被明确拒绝；
- 不填 = 不限制；不要随便填得比实际需要高。

## 4. 提示词怎么写

1. 明确角色和边界：「只根据数据，不编造」；
2. 指定输出结构：数量、每条长度、顺序；
3. 用真实数据：`{{data}}`、`{{inputs}}`；
4. 给可执行动作，不要空话；
5. 不要求上传隐私、不诱导作弊、不冒充官方。

示例（错题诊断）：

```text
【我的错题与考试】{{data}}
【我想重点看】{{inputs}}
请用 2-3 条指出我最该先解决的问题，再给 3 条今天能做的具体动作；每条一句话。
```

示例（写入周计划，需 `write.weekTasks`）：

```text
【错题与考试数据】{{data}}
【输入】{{inputs}}
请排一份可执行的本周任务，每天 2 条以内。
```

> 写入类：App 会要求 AI 输出 `{"items":[{"day","focus","task"}]}` JSON，并先预览、用户确认后才写入。

## 5. 发布到目录（不再手改 catalog）

1. 下载 `技能名.learnskill.json` → 放进 `site/skills/`；
2. 「复制 meta 标签」→ 保存为 `site/meta/技能id.json`（可选；没有 meta 则标签为空、排序靠后）；
3. 在电脑上运行：

```bash
node scripts/build-catalog.mjs --write
node scripts/validate.mjs --root site
node scripts/check-conformance.mjs
```

4. 通过后提交/部署。

meta 示例（`site/meta/my_diag.json`）：

```json
{ "tags": ["错题", "诊断"], "order": 20 }
```

> `catalog.json` 由构建脚本生成，含 `sha256`、`readonly`、`sockets`、`minAppVersion`、`package`；**不要手动改**。  
> 改了技能包文件后必须重新运行 `build-catalog --write`，否则 sha256 校验会失败。

## 6. 投稿/审核清单

- [ ] `build-catalog --write`、`validate --root site`、`check-conformance` 都通过；
- [ ] id 不冒用官方（`lib_` 留给官方；`sprint`/`onepage` 保留）；
- [ ] 权限只申请必要的；
- [ ] 提示词不编造、不诱导作弊、不要求上传隐私；
- [ ] 写任务必须确认，且只写本周任务；
- [ ] 版本号/更新说明清楚；
- [ ] 不含代码、外部链接、广告。

## 7. 安装测试（App v30.0）

- AI 助手 → 🧩 技能库 → 我的技能：
  - 粘贴安装码 `LSK1:...` → 安装；
  - 粘贴安装链接 → 安装（在线目录安装会校验 sha256）；
  - 下载文件 → 从文件… → 安装；
- 同 id 再导入 = 更新；最多 6 个；
- 若技能要求更高的 `minAppVersion`，会提示更新 App。

## 8. 常见错误

| 错误 | 处理 |
|---|---|
| `id 是内置技能保留名` | 换 id（不要用 sprint/onepage） |
| `声明写入但 sockets 里没有 write.weekTasks` | 同时勾选写入和 `write.weekTasks` |
| `sha256 与技能包文件不一致` | 改了包后忘了 `build-catalog --write` |
| `catalog 与构建结果不一致` | 不要手改 catalog；运行 `build-catalog --write` |
| `minAppVersion 格式不对` | 用 `30.0.0` 这种格式 |
| 在线安装提示“校验失败” | 技能包被改过或目录哈希过期；重新构建目录并重新部署 |
| 链接安装失败 | 网站要加 `_headers` 允许 CORS；或改用安装码/文件 |
