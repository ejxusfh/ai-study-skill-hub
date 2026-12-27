# AI 学习手账 · 技能目录

一个**纯静态的技能目录页**：列出官方技能，支持搜索、标签筛选、下载技能包、查看权限与提示词、复制安装说明。

配合 **AI 学习手账 v29.2+** 的「我的技能 → 从文件安装技能」使用。没有账号、没有后端、没有数据库、没有第三方脚本；技能只声明权限，不执行任意代码。

> 对应交接文档 `NEXT_STEPS_电脑端.md` 的 **P1 静态技能目录**。  
> 当前状态：本地已完成并通过自动测试；Netlify 站点已认领并设为 **Public**，可公开访问；手机端真实安装仍需验证（见 [docs/test-report.md](docs/test-report.md)）。  
> 站点地址：**https://delightful-marzipan-86e849.netlify.app/**（`catalogUrl` 同域名 `/catalog.json`）。  
> 源码仓库：**https://github.com/ejxusfh/ai-study-skill-hub**（公开）。

## 目录里有什么

- 4 个官方技能包：

  | id | 名称 | 权限 |
  |---|---|---|
  | `lib_diag` | 🩺 错题诊断 | 只读：错题记录、考试档案 |
  | `lib_today` | ✅ 今日行动 | 只读：错题、知识点、计划、考试 |
  | `lib_english` | ✍️ 英语句子检查 | 不读取本机数据 |
  | `lib_error` | 🐞 报错解释 | 不读取本机数据 |

- `catalog.json`：`learn-skill-catalog/v1` 目录；
- 静态页面：`index.html` + `assets/app.js` + `assets/style.css`；
- 格式与部署文档：`docs/`；
- 校验与测试：`tools/validate.js`、`tools/serve.js`、`tools/deploy-netlify-drop.js`、`tests/ui.js`、`tests/shots/`。

## 本地预览

页面通过 `fetch('catalog.json')` 读取目录，**不能直接双击 `index.html`**（浏览器会拦截 `file://` 读取本地 JSON）。

```bash
# 需要 Node.js 18+
node tools/serve.js          # 打开 http://127.0.0.1:8765/
# 或换端口
node tools/serve.js 8766
```

没有 Node 时也可以用任意静态服务器，例如：

```bash
python -m http.server 8765
```

## 部署

推荐 **GitHub Pages**（也支持 Cloudflare Pages / Netlify）：

1. 在 GitHub 新建仓库，把本目录的文件推到 `main` 分支；
2. `Settings → Pages → Source: Deploy from a branch → main / (root)`；
3. 部署完成后访问 `https://<你的用户名>.github.io/<仓库名>/`；
4. 目录地址为 `https://<你的用户名>.github.io/<仓库名>/catalog.json`，把这两个地址发回手机端。

如果暂时没有账号，也可以立即匿名部署到 Netlify（会得到一个 HTTPS 地址，**60 分钟内登录认领**后长期保留）：

```bash
node tools/deploy-netlify-drop.js --site-only
```

页面与 `catalog.json` 用**相对路径**，放在根目录或任意子路径都能工作。完整步骤、验证清单和 Cloudflare/Netlify 方式见 [docs/deploy.md](docs/deploy.md)。

## 手机端安装流程

1. 在手机浏览器打开技能目录页；
2. 选择技能 →「下载技能包」得到 `技能名.learnskill.json`；
3. 用微信「文件传输助手」发到手机，在文件管理里找到它；
4. 打开 AI 学习手账 → AI 助手 → 🧩 技能库 → 我的技能 →「从文件安装技能」→ 选择文件；
5. 同一个 id 再次导入即更新；当前 App 最多装 6 个自定义技能。

## 仓库结构

```text
ai-study-skill-hub/
├─ index.html                 静态目录页
├─ assets/
│  ├─ app.js                  读取 catalog.json、搜索/筛选、详情弹窗、复制安装说明
│  └─ style.css
├─ catalog.json               learn-skill-catalog/v1
├─ skills/                    4 个 .learnskill.json 技能包
├─ docs/
│  ├─ skill-format.md         learn-skill/v1 与技能包格式
│  ├─ catalog-format.md       learn-skill-catalog/v1 格式
│  ├─ deploy.md               部署步骤
│  └─ test-report.md          校验与自动化测试记录
├─ tools/
│  ├─ validate.js             校验目录、技能包、仓库安全扫描
│  ├─ serve.js                本地预览服务器
│  └─ deploy-netlify-drop.js  匿名部署到 Netlify Drop（60 分钟内认领）
├─ tests/
│  ├─ ui.js                   无头 Edge 全流程测试
│  └─ shots/                  测试截图
├─ REPORT_回传.md              回传手机端的信息清单
├─ LICENSE                    MIT
├─ SECURITY.md
├─ .gitignore
└─ .nojekyll
```

## 校验与测试

```bash
node tools/validate.js   # 目录/技能包字段、权限一致性、敏感文件扫描
node tests/ui.js         # 启动本地服务器 + 无头 Edge，跑手机/桌面/失败/重试流程
HUB_URL=https://你的站点 node tests/ui.js   # 对已部署站点跑同一套测试
```

`tests/ui.js` 会验证：全部技能卡与下载链接、手机 390/320 宽度无横向滚动、搜索、空状态、标签筛选、复制安装说明、详情弹窗（权限/输入项/提示词/下载）、桌面 4 列布局、加载失败与重试、深色模式、无控制台异常。测试数据从 `catalog.json` 动态读取，新增技能后不用改断言。截图在 `tests/shots/`。

## 安全边界

- 技能是**声明式 JSON**：只能声明读取哪些本机数据，最多通过 `write.weekTasks` 写本周任务，且 App 内写前必须确认；
- 页面不执行技能里的任何内容，只把 JSON 当文本展示和下载；
- 不登录、不收集数据、不加载第三方脚本，带 `Content-Security-Policy`；
- **绝不提交** APK、个人 API Key、ima 凭证、签名文件、`localStorage` 导出、手机号/学号等个人数据；
- 不要安装来源不明的 `.learnskill.json`；目录文件也应只从可信仓库/域名获取。

## 相关文档

- [技能格式](docs/skill-format.md)
- [目录格式](docs/catalog-format.md)
- [部署](docs/deploy.md)
- [测试报告](docs/test-report.md)
- 手机端回传清单：[REPORT_回传.md](REPORT_回传.md)

## License

[MIT](LICENSE)。技能包内容与 App 的完整源码不在此仓库中；App 个人 APK 不随仓库分发。
