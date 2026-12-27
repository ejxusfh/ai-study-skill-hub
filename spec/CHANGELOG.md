# 规范变更记录

## v1.1（2026-12-27，向后兼容）

- 技能新增可选字段 `minAppVersion`（最低 App 版本）；
- 目录新增 `sha256`（技能包文件字节 SHA-256）；
- 目录 `minAppVersion` 可选；
- 新增 `spec/`、fixtures、双端一致性检查、`build-catalog`。

## v1.0（2026-12-27）

- `learn-skill/v1` 技能、`learnskill-package/v1` 技能包、`learn-skill-catalog/v1` 目录；
- 权限 `sockets` 白名单、`write.weekTasks`、最多 6 个输入项、6 个已安装技能；
- App v29.x 起支持。
