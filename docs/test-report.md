# 测试报告 · P1 静态技能目录

- **测试日期**：2026-12-27（Asia/Shanghai）
- **环境**：Windows 10 专业版（10.0.19045）、Microsoft Edge 156.0.4314.42（`--headless=new`）、Node.js 24.21.0
- **范围**：`catalog.json`、4 个技能包、静态页面、本地服务器、无头浏览器流程
- **结论**：**全部通过**；公网部署与手机真机安装尚待完成

## 1. 自动校验

命令：

```bash
node tools/validate.js
```

结果：

```text
✓ lib_diag     错题诊断 · v1.0.0 · 只读 · skills/lib_diag.learnskill.json (sha256 cc95fb01bc0f59f9…)
✓ lib_today    今日行动 · v1.0.0 · 只读 · skills/lib_today.learnskill.json (sha256 b0cd1db7b82a9c79…)
✓ lib_english  英语句子检查 · v1.0.0 · 只读 · skills/lib_english.learnskill.json (sha256 07b310fdb1713a6f…)
✓ lib_error    报错解释 · v1.0.0 · 只读 · skills/lib_error.learnskill.json (sha256 d2e51c530a00f160…)
✓ 安全扫描：22 个文件，未发现 APK / 密钥 / 签名文件

通过：4 个技能（只读 4 · 可写 0），技能包合计 3566 字节，0 个警告。
```

覆盖项：

- `learn-skill-catalog/v1` schema、顶层字段、4 个条目、id 唯一；
- 每个 `package` 文件存在、相对路径、`.learnskill.json` 扩展名；
- `learnskill-package/v1` 格式；`learn-skill/v1` 必填字段、长度、id 规则、保留名；
- `sockets` 合法值、`write` 与 `write.weekTasks` 双向一致性；
- `inputs` 类型、数量、`select` 选项；
- 目录与技能包的 id/name/icon/version/author/description/sockets/readonly 一致性；
- 敏感文件扩展名（APK/签名/环境文件）、常见 Key/Token/私钥模式扫描。

## 2. 无头浏览器流程

命令：

```bash
node tests/ui.js
```

测试会自动启动 `tools/serve.js` 的临时端口与 Edge 无头模式，技能数量、名称、标签和详情断言都**从 `catalog.json` 与技能包动态读取**，后续新增技能时不需要改测试断言。按以下顺序执行：

| 步骤 | 验证内容 | 结果 |
|---|---|---|
| 1 | 手机 390×844：标题、4 个技能、作者/版本、权限、标签 13 个、下载路径/文件名、4 个技能包 GET 200 且格式正确、无横向滚动 | 通过 |
| 2 | 320 宽窄屏：无横向滚动，卡片宽 288px | 通过 |
| 3 | 搜索首个技能的唯一 id（当前 `lib_diag`）→ 1 个结果；搜索不存在词 → 空状态；点击「查看全部技能」→ 恢复 4 个 | 通过 |
| 4 | 标签「错题」→ 错题诊断；aria-pressed 状态；点「全部」恢复 | 通过 |
| 5 | 复制安装说明：文本包含技能名、文件名与安装步骤；Toast「已复制」 | 通过 |
| 6 | 详情弹窗：权限（读取错题记录/考试档案）、输入项、系统提示词与提示词、下载链接、body 滚动锁定、关闭后解除、无横向滚动 | 通过 |
| 7 | 桌面 1280×900：4 列、无横向滚动 | 通过 |
| 8 | 阻断 `catalog.json`：错误状态、aria-busy=false、重试按钮；解除阻断后点重试恢复 4 个 | 通过 |
| 9 | 深色模式（prefers-color-scheme: dark）：背景/卡片/文字颜色、390 宽无横向滚动 | 通过 |
| 10 | 控制台错误 / 未捕获异常检查 | 0 个 |

测试输出：

```text
全部通过：静态技能目录 + 4 个技能包 + 手机/桌面/失败/重试流程。
```

## 3. 截图

| 文件 | 说明 |
|---|---|
| [01-mobile-full.png](../tests/shots/01-mobile-full.png) | 手机 390×844 全页（2x） |
| [02-mobile-viewport.png](../tests/shots/02-mobile-viewport.png) | 手机首屏 |
| [03-mobile-detail.png](../tests/shots/03-mobile-detail.png) | 详情弹窗（权限/输入项/提示词） |
| [04-desktop-full.png](../tests/shots/04-desktop-full.png) | 桌面 1280×900 全页 |
| [05-desktop-viewport.png](../tests/shots/05-desktop-viewport.png) | 桌面首屏 |
| [06-mobile-error.png](../tests/shots/06-mobile-error.png) | 目录加载失败状态 |
| [07-mobile-dark-full.png](../tests/shots/07-mobile-dark-full.png) | 手机深色模式全页 |

## 4. 公网部署验证

- 部署方式：Netlify Drop 匿名部署（通过 `tools/deploy-netlify-drop.js` 的 Drop API 流程），上传 8 个静态文件：`index.html`、`assets/app.js`、`assets/style.css`、`catalog.json`、4 个技能包；
- 目录页：https://delightful-marzipan-86e849.netlify.app/
- `catalogUrl`：https://delightful-marzipan-86e849.netlify.app/catalog.json
- 2026-12-27 认领前验证：上述站点 `/`、`/catalog.json`、`/assets/app.js`、`/skills/lib_diag.learnskill.json` 均返回 **200**，且为 HTTPS 可访问；
- 用 `HUB_URL=https://delightful-marzipan-86e849.netlify.app node tests/ui.js` 在认领前（公开状态）对部署后的公网站点重新跑完整无头浏览器流程：**全部通过**（4 个技能、下载、搜索、标签、详情、重试、深色模式，无控制台异常）；
- **2026-12-27 16:25 认领后**：Netlify 新账号默认将项目设为 Private，站点曾变为 **401 / Login Redirect**；16:34 在项目设置把 Project visibility 改为 **Public** 后恢复公开访问，16:35 复测所有静态资源均 **200**；
- 改为 Public 后用 `HUB_URL=https://delightful-marzipan-86e849.netlify.app node tests/ui.js` 再跑完整 UI 流程：**全部通过**；认领后 URL 不会再因 60 分钟超时被删除。

## 5. 未覆盖 / 需要后续验证

- 在**真机 Android App v29.2** 中通过「从文件安装技能」安装 4 个技能（交接包说明手机端尚未逐项真机测试）；
- 手机在真实公网网络下对 Netlify 站点的访问、下载与安装（电脑端已设为 Public 并 HTTPS 复测通过）；
- 不同手机浏览器（Chrome / 华为浏览器 / 微信内置浏览器）的显示与下载行为；
- 真实点击下载后 Android 文件管理器中的文件名/保存位置；
- App 后续拉取 `catalogUrl` 的端到端流程（v29.2 还没有该设置项）；
- 真实 Key 下的 AI 技能运行（与本次静态目录无关）；
- GitHub Pages 未启用（当前正式线上地址是 Netlify；源码仓库已公开：<https://github.com/ejxusfh/ai-study-skill-hub>）。

## 6. 备注

- 本地 UI 测试（默认）不联网（只访问 `127.0.0.1`），不会调用 DeepSeek / ima；`HUB_URL=...` 远程测试与公网部署验证通过 HTTPS 访问 Netlify；
- 技能包来自交接包 `platform-starter/`，内容未改动；
- 测试截图包含剪贴板测试桩和 Toast 的完整过程；桌面最终截图等待 Toast/按钮反馈消失后拍摄；
- 部署时只上传了静态站点文件，没有上传 `tests/`、`docs/`、`REPORT_回传.md`，也没有上传任何密钥/APK。
