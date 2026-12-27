# 目录格式：learn-skill-catalog/v1

`catalog.json` 是技能目录的索引，只负责「展示 + 下载/安装指引」，不承载用户数据。

## 示例

```json
{
  "schema": "learn-skill-catalog/v1",
  "updatedAt": "2026-12-27",
  "skills": [
    {
      "id": "lib_diag",
      "name": "错题诊断",
      "icon": "🩺",
      "version": "1.0.0",
      "author": "官方",
      "description": "从错题和考试里找出最该先解决的 2-3 个问题，再给 3 条今天能做的动作。",
      "readonly": true,
      "sockets": ["records", "exams"],
      "package": "skills/lib_diag.learnskill.json",
      "tags": ["错题", "诊断", "复盘"]
    }
  ]
}
```

## 顶层字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `schema` | 是 | 固定为 `learn-skill-catalog/v1` |
| `updatedAt` | 是 | 目录更新日期，建议 `YYYY-MM-DD` |
| `skills` | 是 | 技能条目数组，不能为空 |

## 技能条目

| 字段 | 必填 | 约束 | 说明 |
|---|---|---|---|
| `id` | 是 | 与技能包 `id` 一致，目录内唯一 | 2–40 位 `A-Z a-z 0-9 _ -` |
| `name` | 是 | 与技能包一致 | 卡片标题 |
| `icon` | 是（建议） | 与技能包一致 | emoji |
| `version` | 是 | 与技能包一致 | 展示用版本号 |
| `author` | 是 | 与技能包一致 | 展示用 |
| `description` | 是 | 与技能包一致 | 卡片简介 |
| `readonly` | 是 | `true` / `false` | 与技能包是否声明 `write` 一致 |
| `sockets` | 是 | 与技能包一致 | 用于卡片展示数据权限 |
| `package` | 是 | 仓库内相对路径，指向 `.learnskill.json` | 建议 `skills/<id>.learnskill.json` |
| `tags` | 是 | 非空字符串数组 | 用于搜索与标签筛选 |

## 约定

- **`package` 用相对路径**，不要写 `https://...`、`javascript:` 或 `..`；这样目录可以挪到任意子路径/域名；
- **目录与技能包字段必须一致**：`id`、`name`、`icon`、`version`、`author`、`description`、`sockets`、`readonly` 都要对得上；
- `readonly` 与技能包写入能力相反：技能包有 `write` + `write.weekTasks` → 目录 `readonly: false`，否则 `true`；
- 目录里不要放真实用户数据、手机号、学号、备份内容；
- 更新技能内容时建议同步提升 `version`，并更新 `updatedAt`；
- 页面读取目录时会带 `?v=<时间戳>` 并设置 `cache: no-store`，部署后刷新即可看到新目录；技能包详情同样不走旧缓存。

## 当前页面如何使用这些字段

- 搜索：`id`、`name`、`author`、`description`、`tags`；
- 标签筛选：`tags`；
- 卡片：`icon`、`name`、`author`、`version`、`description`、`readonly`、`sockets`、`tags`、`package`；
- 详情弹窗：按 `package` 再读取技能包，展示输入项、权限和提示词；
- 下载：直接链接到 `package`。

## App 侧接入（后续）

v29.2 目前还没有「技能目录地址」设置；后续手机端会：

1. 配置固定的 `catalogUrl`（例如 `https://example.github.io/ai-study-skill-hub/catalog.json`）；
2. 拉取目录、缓存、离线回退；
3. 浏览、搜索、一键下载/安装/更新；
4. 安装前展示作者、版本、权限；
5. 仍然不执行代码，只读/`write.weekTasks` 仍受运行时限制。

因此电脑端需要先稳定：**固定 `catalogUrl`、目录 schema、至少 4–8 个技能包、安装说明**。

## 校验

```bash
node tools/validate.js
```

会验证目录 schema、字段、唯一 id、相对路径、文件存在、技能包格式、目录/技能包一致性、`readonly` 一致性，并扫描敏感文件与凭证模式。
