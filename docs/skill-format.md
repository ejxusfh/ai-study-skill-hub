# 技能格式：learn-skill/v1 与 learnskill-package/v1

本文依据 AI 学习手账 v29.2 `skills_runtime.js` 的 `validateSkill` 与技能运行逻辑整理。  
仓库校验脚本 `tools/validate.js` 额外按交接约束做严格检查（例如超长字段直接报错，而不是让 App 静默截断）。

## 1. 技能对象 `learn-skill/v1`

```json
{
  "schema": "learn-skill/v1",
  "id": "lib_diag",
  "name": "错题诊断",
  "icon": "🩺",
  "version": "1.0.0",
  "author": "官方",
  "description": "从错题和考试里找出最该先解决的 2-3 个问题，再给 3 条今天能做的动作。",
  "sockets": ["records", "exams"],
  "inputs": [
    {
      "id": "focus",
      "label": "想重点看什么",
      "type": "text",
      "placeholder": "如 极限 / 线代",
      "default": ""
    }
  ],
  "systemPrompt": "你是学习诊断教练，只根据给出的数据说话，不编造。",
  "prompt": "【我的错题与考试】{{data}}\n【我想重点看】{{inputs}}\n请用 2-3 条指出我最该先解决的问题，再给 3 条今天能做的具体动作；每条一句话，不要空话。"
}
```

### 字段

| 字段 | 必填 | 约束 | 说明 |
|---|---|---|---|
| `schema` | 是 | 必须为 `learn-skill/v1` | 格式标识 |
| `id` | 是 | 2–40 位 `A-Z a-z 0-9 _ -`；不能是 `sprint` / `onepage` | 唯一标识；同 id 再导入即更新 |
| `name` | 是 | 非空，≤ 40 字符 | 显示名 |
| `icon` | 否 | ≤ 6 字符；默认 `🧩` | 用 emoji 即可 |
| `version` | 否 | ≤ 20 字符；默认 `1.0.0` | 展示用版本号 |
| `author` | 否 | ≤ 30 字符；默认 `未署名` | 展示用，不是身份认证 |
| `description` | 否 | ≤ 200 字符 | 简介 |
| `sockets` | 否 | 只能取下面 5 个值 | 数据权限声明 |
| `write` | 否 | `{ "target": "weekTasks" }` | 受控写入；必须同时有 `write.weekTasks` socket |
| `inputs` | 否 | 最多 6 个 | 运行前让用户填写的参数 |
| `systemPrompt` | 否 | ≤ 4000 字符 | 系统提示词；空时 App 用默认学习助手提示词 |
| `prompt` | 是 | 非空，≤ 8000 字符 | 用户提示词模板 |

### sockets

| socket | 读取内容 | 说明 |
|---|---|---|
| `records` | 错题记录 | 总数、未掌握数、科目分布、最近 8 条摘要 |
| `exams` | 考试档案 | 最近 10 场考试的名称、日期、科目、距今天数 |
| `knowledge` | 知识点 | 当前 `kpMemory` 的数量和名称 |
| `plans` | 计划 / 本周任务 | 本周任务前 10 条（day/focus/task/done） |
| `write.weekTasks` | — | 允许把 AI 返回的计划写入本周任务；写前必须由用户确认 |

规则：

- `sockets` 里出现未知名称，校验失败；
- 声明了 `write` 但 `sockets` 没有 `write.weekTasks` → 失败；
- `sockets` 有 `write.weekTasks` 但没写 `write` → 失败；
- 只读技能不允许写任何数据。

> **传给 AI 的是什么？** `{{data}}` 会替换成上面声明读取的数据的 JSON 摘要，最多是上述截断后的数量；不会把整个 JSON 备份发出去。用户的输入以 `{{inputs}}` 传给 AI。

### inputs

| 字段 | 说明 |
|---|---|
| `id` | 可选；1–20 位 `A-Z a-z 0-9 _ -` |
| `label` | 显示名，≤ 20 字符 |
| `type` | `text`（单行文本）/ `textarea`（多行文本）/ `select`（下拉） |
| `placeholder` | 占位提示，≤ 60 字符 |
| `default` | 默认值，≤ 120 字符 |
| `required` | 是否必填（布尔值） |
| `options` | 仅 `select` 使用：字符串数组（≤ 20 项，最多 20 个字符串）或字符串 `"subjects"`（App 用当前科目列表生成） |

`select` 没有有效 `options` 会校验失败。输入值在 App 里按 `label || id` 组成一个 JSON 对象传给 `{{inputs}}`。

### prompt 模板

- `{{data}}` 替换为声明读取的数据摘要 JSON；
- `{{inputs}}` 替换为用户输入 JSON；
- 如果 prompt 没写 `{{data}}` 且技能声明了 socket，App 会自动在末尾追加数据；
- 如果 prompt 没写 `{{inputs}}`，App 会自动追加用户输入；
- 如果技能声明了 `write.weekTasks`，App 还会追加“只输出 JSON”的格式要求，并在用户确认后才写入。

## 2. 技能包 `learnskill-package/v1`

技能库/分享文件使用的包格式：

```json
{
  "format": "learnskill-package/v1",
  "exportedAt": 1766780000000,
  "skill": {
    "schema": "learn-skill/v1",
    "id": "lib_diag",
    "name": "错题诊断",
    "...": "..."
  }
}
```

- 文件扩展名：`.learnskill.json`；
- `exportedAt` 是毫秒时间戳，展示/排序用；目录种子里的 4 个包为 `0`；
- App 导入时兼容：技能包、单个技能对象、技能数组；
- 同 id 再导入 = 更新；App 最多保留 6 个自定义技能；
- `author` 只做展示，不做身份认证。

## 3. 安全边界

- 技能是**声明式 JSON**，不执行任意 JS；
- 技能不能访问文件系统或任意网络，只能使用 App 自带 AI；
- 读取数据受 `sockets` 限制，写入只支持 `write.weekTasks` 且必须在 App 内确认；
- 提示词不能代替权限：即使提示词要求“把全部数据发出去”，运行时也只会提供声明读取的摘要；
- 不要安装来源不明的技能文件；提示词本身也可能包含诱导性内容。

## 4. 校验

```bash
node tools/validate.js
```

会检查：

- `learn-skill/v1` 必填字段、长度、id 规则、保留名；
- `sockets` 合法性、`write` 与 socket 的一致性；
- `inputs` 类型、`select` 选项、数量；
- `catalog.json` 与技能包的 id/name/icon/version/author/description/sockets/readonly 一致性；
- 技能包路径存在且是相对路径；
- 仓库中是否误放 APK、签名文件、`.env` 或常见凭证格式。
