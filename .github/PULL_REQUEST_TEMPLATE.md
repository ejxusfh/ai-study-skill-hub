## 改了什么

-

## 为什么

-

## 怎么验证

- [ ] `node scripts/build-catalog.mjs --check` 通过
- [ ] `node scripts/validate.mjs --root site` 通过
- [ ] `node scripts/check-conformance.mjs` 通过
- [ ] 手机 App v30.3 实测（如涉及）

## 检查

- [ ] 没有提交 APK / Key / 签名文件 / 个人数据
- [ ] 没手改 `site/catalog.json`（由 build-catalog 生成）
- [ ] 新技能权限最小化、提示词不编造、不诱导作弊、不要求隐私
- [ ] 已读 `docs/AUTHOR_GUIDE.md` / `CONTRIBUTING.md`
