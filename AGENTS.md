# Workbench 项目约定

## 构建与交付

- **默认只更新本地 exe，不打包。** 改完代码后重新编译刷新
  `src-tauri/target/release/workbench.exe` 即可，不要主动生成 zip、NSIS 安装包、
  便携包或往飞书发送。
- 只有用户明确说「打包」「发我」「发飞书」「出一个新版本包」时，才执行打包
  （`dist-portable/Workbench-Portable-<版本>.zip`）和交付。
- 编译命令：
  `cargo build --release --features tauri/custom-protocol`（在 `src-tauri` 目录下）。
  普通 `cargo build --release` 会加载 devUrl，运行时报 localhost 拒绝连接。

## Git 与 GitHub

- **不要主动 push GitHub。** 只有用户明确说「推送 GitHub / 上传 GitHub / push」时，才执行
  `git push`、创建 GitHub Release 或上传仓库。
- 本地提交（`git commit`）可以正常做；本条只限制推送和上传。
