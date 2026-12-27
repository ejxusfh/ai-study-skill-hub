# 回传：电脑端 P1 静态技能目录（v29.2 交接）

> 对应交接包 `NEXT_STEPS_电脑端.md` 的第 1–3 步。Netlify 站点已认领，并已把项目可见性改为 **Public**，可公开访问；源码仓库已推送到 GitHub。

## 已完成

- 交接包已解压到电脑工作区（`AI学习手账_电脑端交接/`）；源文件未改动
- 已按交接包建好一个可部署的静态技能目录项目：**`ai-study-skill-hub/`**（即本目录）
- 已复制且未改动 4 个官方技能包和 `catalog.json`：
  - `skills/lib_diag.learnskill.json`（错题诊断，只读）
  - `skills/lib_today.learnskill.json`（今日行动，只读）
  - `skills/lib_english.learnskill.json`（英语句子检查，只读）
  - `skills/lib_error.learnskill.json`（报错解释，只读）
- 静态目录页：`index.html` + `assets/app.js` + `assets/style.css`
  - 手机友好，390 / 320 宽无横向滚动；
  - 搜索（名称、标签、作者、简介）+ 标签筛选；
  - 卡片显示图标、名称、作者、版本、简介、标签、权限、数据读取范围；
  - 「下载技能包」下载 `.learnskill.json`；
  - 「复制安装说明」一键复制安装步骤；
  - 详情弹窗显示输入项、权限、系统提示词与提示词（只读展示，不执行）；
  - 加载中骨架、空状态、加载失败与重试；
  - 不登录、不收集数据、不加载第三方脚本，带 CSP。
- 文档：`README.md`、`docs/skill-format.md`、`docs/catalog-format.md`、`docs/deploy.md`、`docs/test-report.md`；
- 安全：MIT `LICENSE`、`SECURITY.md`、`.gitignore`、`.nojekyll`；
- 校验脚本与本地预览脚本：`tools/validate.js`、`tools/serve.js`；
- 匿名部署脚本：`tools/deploy-netlify-drop.js`（Netlify Drop API，无需登录）；
- 自动测试：`tests/ui.js`，截图在 `tests/shots/`；
- 公开源码仓库：**https://github.com/ejxusfh/ai-study-skill-hub**（MIT，main 分支）。

### 已公网部署、已认领并设为 Public

- 目录页：**https://delightful-marzipan-86e849.netlify.app/**
- `catalogUrl`：**https://delightful-marzipan-86e849.netlify.app/catalog.json**
- 已上传 8 个静态文件：`index.html`、`assets/app.js`、`assets/style.css`、`catalog.json`、4 个技能包。
- 2026-12-27 16:25 认领后，Netlify 新账号默认把项目设为 Private，曾返回 401；16:34 已在项目设置改为 **Public**；
- 16:35 复测：`/`、`/catalog.json`、`/assets/app.js`、`/skills/lib_diag.learnskill.json` 均返回 **200**，并用 `HUB_URL=https://delightful-marzipan-86e849.netlify.app node tests/ui.js` 跑完整 UI 流程通过。该 URL 已长期保留。
- 项目设置：<https://app.netlify.com/projects/delightful-marzipan-86e849/configuration/general>

## 测试结果

见 `docs/test-report.md`。摘要：

- `node tools/validate.js`：通过，4 个技能、只读 4、可写 0，安全扫描 22 个文件未发现 APK / 密钥 / 签名文件；
- `node tests/ui.js`：通过，覆盖手机 390/320、桌面 1280、搜索、空状态、标签筛选、复制安装说明、详情弹窗、加载失败与重试、深色模式、控制台异常；
- 公网部署验证：`https://delightful-marzipan-86e849.netlify.app/`、`/catalog.json`、`/assets/app.js`、`/skills/lib_diag.learnskill.json` 均返回 200，HTTPS 可访问；并用 `HUB_URL=...` 在公网地址跑完整 UI 测试通过；
- 截图：
  - `tests/shots/01-mobile-full.png`
  - `tests/shots/02-mobile-viewport.png`
  - `tests/shots/03-mobile-detail.png`
  - `tests/shots/04-desktop-full.png`
  - `tests/shots/05-desktop-viewport.png`
  - `tests/shots/06-mobile-error.png`
  - `tests/shots/07-mobile-dark-full.png`

## 本地预览

本地预览服务本次已在 `http://127.0.0.1:8765/` 启动；以后需要时在项目目录运行：

```bash
node tools/serve.js 8765
```

如果电脑的 `node` 不在 PATH，可以使用 DeepSeek Harness 自带的 Node（路径见电脑端会话记录）。

## 回传给手机端的信息

1. **仓库地址**：**https://github.com/ejxusfh/ai-study-skill-hub**（公开，main 分支；MIT）。
2. **`catalogUrl`**：**https://delightful-marzipan-86e849.netlify.app/catalog.json**（已认领并设为 Public，可直接公开访问）。目录页为同一域名的 `/`。
3. **目录页截图**：见上（`tests/shots/`）。
4. **4 个技能包的安装/更新测试**：待手机真机验证；本仓库只验证了下载链接与包格式。
5. **希望手机端下一步先做**：建议先做「拉取目录 + 缓存/离线回退 + 浏览」，再做「搜索」，最后做「一键安装/更新」。目录是基础，搜索是纯前端筛选，一键安装要等目录稳定后再接。
6. **许可证**：已按建议选 **MIT**（如想改为 Apache-2.0，可以替换 `LICENSE`）。

## 还需要在电脑上做

1. **真机验证**：在手机浏览器打开上面的目录页，下载 4 个技能包，在 App v29.2「我的技能 → 从文件安装技能」逐一安装；同 id 再导入确认显示更新；
2. **确认公开范围与许可证**：仓库已公开、许可证现在是 MIT；如需改私有或换许可证，可在 GitHub 调整；
3. 之后再来回传：手机宽度截图、安装/更新测试结果。

## 安全提醒

- 本仓库没有 APK、个人 API Key、ima 凭证、签名文件、`localStorage` 导出；
- 交接包里的 `source/`、手机端未脱敏源码、签名工具、真机 APK 都没有放进本仓库；
- APK 仍只作为个人安装包，不要上传到公开仓库或发给别人；
- Netlify 认领令牌只在认领前有效；认领完成后不要把它写进仓库或群聊；
- 部署后只提供静态文件，不要开启账号、上传、评论或代码执行功能。
