# Workbench · 本地待办工作台

一个 Windows 桌面版个人待办与项目跟踪工作台：看板拖拽、列表、日历、关键节点、遗留问题，数据只存本机，不联网。

> 完整使用说明见 **[docs/manual.md](docs/manual.md)**（便携版手册，含安装、任务、工时、数据备份与常见问题）。

![看板（亮色）](docs/screenshots/board-light.png)

## 功能

- **看板**：列内排序、跨列拖动、列拖拽排序、拖到空列自动追加
- **列表**：按列分组，行拖拽跨组改状态
- **日历**：月视图 + 日视图；日视图用 08:00–18:00 时间轴，跨天任务只占工作时段
- **任务**：标题、备注、成果、优先级（无/低/中/高）、标签、开始时间、截止时间；新建统一复用任务详情窗口，可直接填优先级、备注、重复等
- **到点开始**：任务到开始时间自动从「待办」进入「进行中」，同时弹 toast 并在收件箱留下已开始提醒
- **重复任务**：每天 / 每周（可多选星期）/ 每月，日历从开始日起展开后续安排，到期自动生成当周任务
- **关键节点**：每个项目维护节点、交付物和百分比进度，自动判定延期/临期/完成；每次进展留时间线，历史进展可修改、可删除
- **遗留问题**：问题台账（描述、模块、提出人、责任人、优先级、进展、闭环、计划完成、达成状况），进展可修改、可删除，支持按责任人/提出人/模块/优先级/闭环/达成筛选与统计，闭环饼图自动算
- **周报**：按项目汇总每周的任务成果、节点进展和问题闭环；一键导出四章 Markdown（表格）或单 Sheet Excel，支持默认导出位置 / 另存为 / 打开导出位置
- **Excel 导出**：遗留问题按当前筛选导出真正的 `.xlsx`，含问题明细（带模块）+ 六维统计两个工作表
- **智能视图**：收件箱（无日期 + 已开始提醒）、今天（含逾期、今天开始、跨天进行中）、最近 7 天、已完成
- **工时**：每日打卡、月度工时/缺口/加班汇总，周末与法定节假日单独计加班
- **数据管理**：JSON 单文件、200ms 自动保存、原子写、损坏自动回退备份、导入导出
- **其他**：亮/暗/跟随系统、侧栏折叠、窗口尺寸记忆

## 技术栈

Tauri 2（Rust）+ React 19 + TypeScript + Vite + dnd-kit + zustand + date-fns。

## 开发

```bash
npm install
npm run tauri dev      # 启动桌面应用（首次会编译 Rust，约 3–10 分钟）
npm run build          # 仅构建前端
npm test               # 单元测试（排序、日期、重复规则、周报、节点、问题、xlsx、智能视图、拖拽落位）
```

## 打包

```bash
npm run tauri build
```

产物在 `src-tauri/target/release/`：`workbench.exe` 与 NSIS 安装包。

## 数据位置

```
%APPDATA%\com.workbench.todo\data.json      # 主数据
%APPDATA%\com.workbench.todo\data.bak.json  # 上一次保存的备份
%APPDATA%\com.workbench.todo\window.json    # 窗口尺寸/位置
```

设置页可以直接复制路径、打开目录、导出/导入备份。手动改 JSON 前建议先复制一份。

如果 `%APPDATA%` 不可写，应用会依次回退到 `%LOCALAPPDATA%`、程序目录下的 `workbench-data`、系统临时目录，设置页显示的始终是实际生效的路径。

## 便携版（拷到别的电脑直接用）

把 `dist-portable\Workbench-Portable-<版本>.zip` 解压到任意目录（U 盘也行），双击 `Workbench.exe` 即可：

- 数据保存在程序目录的 `workbench-data\`，换电脑连文件夹一起拷走
- WebView2 缓存也放在 `webview-data\`，不往宿主系统写东西
- `portable.txt` 是便携标记；删掉后会退回「数据存 `%APPDATA%`」的常规模式

也可以只拷 `Workbench.exe`，用环境变量指定数据目录：

```powershell
$env:WORKBENCH_DATA_DIR = "E:\workbench-data"
.\Workbench.exe
```

**系统要求**：Windows 10 1809+ / Windows 11（64 位）。需要 Microsoft Edge WebView2 运行时（Win11 内置，Win10 一般随 Edge 安装；缺失时启动会弹窗给出下载地址）。不需要 .NET、VC++ 运行库或管理员权限。

## 快捷键

| 按键 | 行为 |
|---|---|
| Enter | 快速添加任务 / 确认重命名 |
| Esc | 逐层关闭面板；有未保存修改时先确认 |
| Ctrl / ⌘ + S | 保存任务详情 |
| 点击卡片 | 打开任务详情 |
| 点击左侧圆圈 | 切换完成状态 |

## 目录

```
src/                  React 前端
  components/         看板、列表、日历、节点、问题、抽屉、设置
  store/workspace.ts  单一状态源与所有写操作
  lib/                日期、排序、选择器、持久化、节点/问题统计、xlsx、示例数据
src-tauri/            Rust 侧：数据读写、窗口状态、关窗落盘
docs/                 需求规格、使用说明、技术方案与截图
scripts/make_icons.py 图标生成
```

## v1 不做

云同步、协作、提醒通知、子任务、全文搜索、富文本。这些留给后续版本。关键节点和遗留问题的提出人/责任人暂按自由文本记录，不做人员库。
