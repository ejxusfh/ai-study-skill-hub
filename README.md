# AI 学习手账 · 技能平台（v2.0 收尾版）

免费学习平台的**平台侧**：技能目录、创作器、规范、校验、CI、投稿与仓库治理。  
手机 App：**v30.3.0**（BYOK 自带 Key、在线目录、粘贴/安装码/链接、sha256、minAppVersion）。

> 当前线上：https://delightful-marzipan-86e849.netlify.app/  
> 这一版把可提前做的电脑端工作都做完了：**8 个技能、创作器、规范、CI、Issue/PR 模板、MIT、部署配置、线上检查脚本**。  
> **电脑端最后只剩：部署 `site/` + 推 GitHub + 跑一次 `check-live`**，见 `电脑端最后任务.md`。

## 里面有什么

```text
.
├─ site/                      ← 部署目录（Netlify 发布 site/）
│  ├─ _headers                ← CORS
│  ├─ index.html / assets/    ← 技能目录（写技能入口、复制安装链接、3 步安装）
│  ├─ creator/                ← 技能创作器
│  ├─ shared/skill-rules.mjs  ← 平台校验规则
│  ├─ skills/                 ← 8 个技能包（7 官方 + 1 示例）
│  ├─ meta/                   ← 标签/排序 + updatedAt
│  └─ catalog.json            ← 由 build-catalog 生成（含 sha256），不要手改
├─ spec/                      ← 契约、JSON Schema、16 个 fixtures、App v30.3 运行时快照
├─ scripts/
│  ├─ build-catalog.mjs       ← skills + meta → catalog（含 sha256）
│  ├─ validate.mjs            ← 目录/包/哈希/权限/版本校验
│  ├─ check-conformance.mjs   ← 平台规则 vs App 运行时 + SHA-256
│  └─ check-live.mjs          ← 部署后检查线上 CORS/哈希/创作器
├─ docs/
│  ├─ AUTHOR_GUIDE.md         ← 作者指南
│  ├─ GITHUB_SETUP.md         ← 仓库/Actions/分支保护/Netlify 接入
│  ├─ FREE_PLATFORM_PLAN.md   ← 免费平台路线
│  └─ ...
├─ .github/                   ← CI、PR 模板、技能投稿/Bug 模板
├─ netlify.toml               ← 若接 Git 到 Netlify：publish=site + CORS
├─ LICENSE (MIT) / SECURITY.md / CONTRIBUTING.md
└─ 电脑端最后任务.md
```

## 8 个技能

| id | 名称 | 类型 | 说明 |
|---|---|---|---|
| `lib_diag` | 错题诊断 | 只读 | 找最该先解决的问题 + 3 条动作 |
| `lib_today` | 今日行动 | 只读 | 排今天最值得做的 3 件事 |
| `lib_english` | 英语句子检查 | 只读 | 语法/表达修改 |
| `lib_error` | 报错解释 | 只读 | Java/Python 报错人话解释 |
| `lib_explain` | 知识点讲解 | 只读 | 人话讲解 + 例子 + 自测题 |
| `lib_exam` | 考试复盘 | 只读 | 丢分原因 + 3 条改进动作 |
| `lib_variant` | 变式题练习 | 只读 | 同类型变式题 + 答案/步骤 |
| `example_week_plan` | 示例：我的周计划 | **可写本周任务** | 写入前确认；`minAppVersion` 30.0.0 |

## 三条命令（电脑）

```bash
node scripts/build-catalog.mjs --write   # 改了 skills/ 或 meta/ 后必须跑
node scripts/validate.mjs --root site
node scripts/check-conformance.mjs
```

部署后：

```bash
node scripts/check-live.mjs              # 线上 CORS / 8 个技能哈希 / 创作器
```

CI 自动跑前三项（`.github/workflows/validate.yml`）；Node 18+，无需 `npm install`。

## 写技能 / 投稿

1. 打开 `https://你的域名/creator/`；
2. 选模板、填字段；下载 `.learnskill.json` 放到 `site/skills/`；
3. 「复制 meta 标签」保存为 `site/meta/技能id.json`（可选）；
4. `build-catalog --write` → `validate` → `conformance`；
5. 部署 / 提 PR。

**不要手改 `catalog.json`**；改了技能包必须重新构建，否则 sha256 校验会失败。

作者指南：`docs/AUTHOR_GUIDE.md`；投稿模板：`.github/ISSUE_TEMPLATE/skill-submission.yml`。

## 安装链路

- 在线目录：App v30.3 → AI 助手 → 技能库 → 在线目录 → `https://.../catalog.json`；
- 安装链接 / 复制码 / 文件；在线安装会校验 `sha256`；
- 同 id 再导入 = 更新；最多 6 个；写「本周任务」前确认；不执行代码。

## 免费平台原则

- 免费使用；BYOK（用户自己的 Key）；AI 费用不由平台统包；
- 学习数据只存本机；平台不登录、不收集；
- 不卖广告/数据、不做付费墙；
- 后台、账号、评分、云同步、代码插件等有真实需求再做（见 `docs/FREE_PLATFORM_PLAN.md`）。

## 安全

- 网站/仓库不放：APK、API Key、签名私钥、个人数据；
- 技能只声明权限 + 提示词，不执行代码；
- 投稿审核：不编造、不诱导作弊、不要求上传隐私、不冒充官方；
- 详见 `SECURITY.md`、`CONTRIBUTING.md`。

## 现在做什么

见 **`电脑端最后任务.md`**。做完后电脑端就可以停了，只做试用与反馈。
