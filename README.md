# AI 学习手账 · 技能平台（电脑端发布工具包 v1.1）

[![validate-skills](https://github.com/ejxusfh/ai-study-skill-hub/actions/workflows/validate.yml/badge.svg)](https://github.com/ejxusfh/ai-study-skill-hub/actions/workflows/validate.yml)

> 线上目录：<https://delightful-marzipan-86e849.netlify.app/>  
> 线上创作器：<https://delightful-marzipan-86e849.netlify.app/creator/>  
> 源码仓库：<https://github.com/ejxusfh/ai-study-skill-hub>

目标：让**别人写技能、别人安装**。这一版把地基补上：

1. **契约**：`spec/` JSON Schema + fixtures + 双端一致性检查；
2. **哈希与版本**：`sha256` 防篡改、`minAppVersion` 兼容提示；
3. **目录构建**：`build-catalog` 从 `skills/ + meta/` 生成 `catalog.json`，**不再手改目录**；
4. **技能创作器**：填表生成技能包/安装码/安装链接/meta；
5. **CI**：一致性 + 目录一致性 + 校验，一条命令跑完。

同时包含改好的整站（CORS、复制安装链接、安装说明、写技能入口）。

> 手机 App：v30.0+ 是「自带 Key（BYOK）的免费可分发版」，支持在线目录、`minAppVersion`、`sha256` 校验；当前手机端为 v30.1。  
> 本工具包不需要重新打包 APK。

## 目录

```text
AI学习手账_电脑端发布工具包/
├─ spec/                      ← 契约（唯一规范）
│  ├─ skill.schema.json / package.schema.json / catalog.schema.json
│  ├─ fixtures/valid|invalid/ ← 双端一致性样例
│  ├─ app-runtime/            ← App v30.0 运行时快照
│  └─ CHANGELOG.md / README.md
├─ site/                      ← 整站（可直接部署到 Netlify）
│  ├─ _headers                ← CORS
│  ├─ skills/                 ← 技能包（唯一事实源）
│  ├─ meta/                   ← 标签/排序 + updatedAt（可选）
│  ├─ catalog.json            ← 由 build-catalog 生成，不要手改
│  ├─ creator/                ← 技能创作器
│  ├─ shared/skill-rules.mjs  ← 平台校验规则
│  └─ index.html / assets/
├─ scripts/
│  ├─ build-catalog.mjs       ← skills + meta → catalog（含 sha256）
│  ├─ validate.mjs            ← 校验目录/包/哈希/权限
│  └─ check-conformance.mjs   ← 平台规则 vs App 运行时 + SHA-256
├─ .github/
│  ├─ workflows/validate.yml
│  └─ pull_request_template.md
├─ LICENSE                   ← MIT
├─ SECURITY.md
├─ CONTRIBUTING.md
├─ docs/AUTHOR_GUIDE.md
└─ examples/
```

## 一、部署网站

1. 解压本包；
2. 把 **`site/` 文件夹** 部署到 Netlify（`netlify deploy --prod --dir=site`，或在 Netlify 站点里手动部署）；
3. 打开 `/catalog.json` 确认响应头有 `Access-Control-Allow-Origin: *`；
4. 打开 `/creator/` 看创作器是否正常。

当前线上站点由 Netlify 手动部署，地址不变：<https://delightful-marzipan-86e849.netlify.app/>。  
仓库根目录的 `site/` 是唯一站点源；不要直接把仓库根目录部署到线上（否则 `/creator/` 和 `catalog.json` 路径会变）。完整部署与验证步骤见 [docs/DEPLOY.md](docs/DEPLOY.md)。

本地预览：

```bash
cd site
python3 -m http.server 8000
# http://localhost:8000/  http://localhost:8000/creator/
```

## 二、写技能 / 发布（不再手改 catalog）

1. 打开 `https://你的域名/creator/`，选模板、填字段；
2. 校验通过后：
   - 「下载 .learnskill.json」→ 放到 `site/skills/`；
   - 需要标签/排序 → 「复制 meta 标签」→ 保存为 `site/meta/技能id.json`；
   - 可以把「复制安装码」发给别人直接装；
3. 在电脑上运行：

```bash
node scripts/build-catalog.mjs --write   # 生成 catalog.json（含 sha256）
node scripts/validate.mjs --root site
node scripts/check-conformance.mjs
```

4. 提交/部署。**不要再手动编辑 `catalog.json`**。

## 三、三条命令分别管什么

| 命令 | 作用 |
|---|---|
| `node scripts/build-catalog.mjs --write` | 扫描 `site/skills/`，合并 `meta/`，生成 `site/catalog.json`（含 sha256） |
| `node scripts/build-catalog.mjs --check` | 检查仓库里的 catalog 是否与构建一致（CI 用） |
| `node scripts/validate.mjs --root site` | 校验目录、技能包、sha256、权限、版本、id 一致性 |
| `node scripts/check-conformance.mjs` | 平台规则 vs App v30.0 运行时跑同一批 fixtures；校验 SHA-256 |

CI 配置见 `.github/workflows/validate.yml`；站点不在 `site/` 时把 `--root site` 改成 `--root .`。

## 四、契约要点

- 技能协议 `learn-skill/v1`；当前规范增量见 `spec/CHANGELOG.md`；
- `minAppVersion`：技能可选字段；App 安装前比较，版本低会拒绝并提示；
- `sha256`：线上 `.learnskill.json` **文件字节**的 SHA-256；目录必须有；App 在线安装时校验，不一致拒绝安装；
- 文件需 UTF-8、无 BOM；改了技能包必须重新 `build-catalog`；
- 规则变化时，先改规范/fixtures，再同步 `site/shared/skill-rules.mjs` 与 App 运行时快照，跑 `check-conformance`。

## 五、安装链路

- 复制码 `LSK1:...` → App「我的技能」粘贴 → 安装（离线可用）；
- 安装链接 `https://域名/skills/xxx.learnskill.json` → App 粘贴 → 安装（网站需 CORS）；
- 文件 → App「从文件…」；
- 同 id 再导入 = 更新；最多 6 个技能；写本周任务前确认；不执行代码。

## 六、安全边界

- 网站/仓库不放 APK、API Key、签名密钥、个人数据；
- 不执行技能里的任何代码；
- 投稿审核：不诱导作弊、不伪造官方、不要求上传隐私；
- 开源前加 `LICENSE`、`SECURITY.md`、`.gitignore`、secret 扫描；
- 代码插件必须沙箱+签名+审核一起上，先不开。

作者指南见 **`docs/AUTHOR_GUIDE.md`**；规范见 **`spec/README.md`**。
