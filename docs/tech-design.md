# Workbench 技术方案

> 版本 0.2.0 · 2026-11-09 · 面向 Windows 的本地待办 + 工时工作台
> 本文描述当前已实现系统的架构、数据与关键机制，并列出已知技术债与演进方向。

---

## 1. 背景与目标

### 1.1 产品定位

一个**单用户、本地优先**的桌面工作台，解决两件事：

1. **任务管理**：看板 / 列表 / 日历三视图，拖拽改状态与顺序；支持每天/每周/每月重复
2. **工时统计**：每日打卡，自动计算月度工时、缺口与加班
3. **周报**：按项目汇总每周完成情况，导出 CSV

### 1.2 设计约束

| 约束 | 说明 |
|---|---|
| 本地优先 | 不依赖服务端，断网全功能可用 |
| 单用户 | 无账号、无协作、无权限体系 |
| Windows 桌面 | 安装包 / 免安装便携版两种分发形态 |
| 数据可迁移 | 纯文本 JSON，可备份、可手工修复 |
| 轻量 | 安装包 < 10 MB，冷启动 < 2 s |

### 1.3 非目标（v1）

云同步、多人协作、移动端、提醒推送、子任务、全文搜索、富文本。

---

## 2. 总体架构

```
┌──────────────────────────────────────────────────────────────┐
│  Workbench.exe（Rust 进程）                                   │
│                                                              │
│  ┌────────────────────────┐      ┌─────────────────────────┐ │
│  │  Rust 后端              │      │  WebView2（React SPA）  │ │
│  │  ├─ storage.rs          │ IPC  │  ├─ zustand store       │ │
│  │  │  · 数据目录解析       │◄────►│  ├─ 视图层（看板/列表/  │ │
│  │  │  · 原子写 / 备份      │invoke│  │   日历 / 工时）       │ │
│  │  │  · 导入导出           │      │  ├─ dnd-kit 拖拽        │ │
│  │  ├─ window_state.rs     │      │  ├─ 纯函数层（排序/日期/ │ │
│  │  │  · 窗口尺寸与位置      │      │  │   工时计算）          │ │
│  │  └─ lib.rs              │      │  └─ 持久化适配层          │ │
│  │     · 窗口创建           │      └─────────────────────────┘ │
│  │     · WebView2 目录      │                                  │
│  │     · 关窗落盘           │                                  │
│  └────────────────────────┘                                  │
│              │                                               │
│              ▼                                               │
│   workbench-data/data.json  (+ data.bak.json, window.json)   │
└──────────────────────────────────────────────────────────────┘
```

**关键点**

- 没有独立服务端进程，也没有数据库；Rust 只做「文件读写 + 窗口」两件事
- 前端是纯静态资源，由 Tauri 打进 exe，运行时通过 `invoke` 调用少量命令
- 所有业务逻辑（排序、日期、工时）都在 TypeScript 侧，Rust 侧保持简单

---

## 3. 技术选型

| 层 | 选型 | 版本 | 选择理由 |
|---|---|---|---|
| 桌面壳 | Tauri 2 | 2.12.5 | 安装包小、复用系统 WebView2、Rust 侧可控文件行为 |
| 前端框架 | React | 19 | 生态成熟、组件化 |
| 语言 | TypeScript | 5.x（strict） | 数据模型复杂，需要编译期约束 |
| 构建 | Vite | 7 | 启动快、产物简单 |
| 拖拽 | dnd-kit | core 6 / sortable 10 | 支持多容器排序与键盘操作，不依赖 HTML5 DnD |
| 状态 | zustand | 5 | 单 store、无样板代码、可在 store 内直接写业务动作 |
| 日期 | date-fns | 4 | 按需引入、本地时区处理明确 |
| ID | nanoid | 5 | 短 ID，便于人眼识别 |
| 对话框 | tauri-plugin-dialog | 2.8.4 | 导入导出需要系统文件选择器 |
| 样式 | 原生 CSS + CSS 变量 | — | 避免 UI 框架的体积与风格冲突 |

**为什么不用 Electron**：包体积与内存占用高，且本应用不需要 Node 运行时能力。
**为什么不用 SQLite**：v1 数据量在数千条以内，单 JSON 文件更易备份、迁移与手工修复；写放大问题在 §12 记录。

---

## 4. 代码结构

```
src/                        前端
├─ types.ts                 全局数据模型
├─ App.tsx                  应用外壳、路由与全局事件
├─ store/workspace.ts       唯一状态源 + 全部业务动作
├─ lib/
│  ├─ persistence.ts        保存调度、Tauri/localStorage 双通道
│  ├─ selectors.ts          分组、智能视图、计数
│  ├─ order.ts              列内排序算法
│  ├─ dates.ts              本地日期、截止文案
│  ├─ repeat.ts             周期规则、下一次日期
│  ├─ recurrence.ts         到期补生成、日历周期预告
│  ├─ report.ts             周报聚合与 CSV
│  ├─ worktime.ts           工时计算（纯函数）
│  ├─ seed.ts               空库与示例数据
│  └─ constants.ts          颜色、文案常量
├─ components/
│  ├─ BoardView.tsx         看板 + 列
│  ├─ ListView.tsx          列表 / 智能列表
│  ├─ CalendarView.tsx      月历
│  ├─ TaskDrawer.tsx        任务详情（草稿 + 保存）
│  ├─ TimesheetView.tsx     工时月视图 + 打卡弹窗
│  ├─ ReportView.tsx        周报 + CSV 导出
│  ├─ TimePicker.tsx        24 小时时间选择器
│  ├─ fields.tsx            优先级 / 日期 / 标签
│  ├─ Sidebar/Topbar/...    外壳组件
│  └─ dnd/useTaskDnd.ts     拖拽编排
└─ styles/                  设计变量与组件样式

src-tauri/src/              Rust
├─ lib.rs                   窗口创建、插件、关窗流程
├─ storage.rs               数据目录、读写、导入导出
├─ window_state.rs          窗口尺寸位置
└─ main.rs                  入口
```

---

## 5. 数据模型

### 5.1 结构

```ts
interface Workspace {
  version: number                     // 当前为 2
  projects: Project[]
  columns: Column[]                   // 每列 isDone 标记完成列
  tasks: Task[]
  tags: Tag[]
  settings: Settings                  // 主题、上次项目/视图、侧栏折叠
  timesheet: Timesheet                // 打卡、日期类型覆盖、规则
}

interface Column {
  id: string
  projectId: string
  name: string
  order: number
  isDone: boolean
  role?: 'todo' | 'doing' | 'overdue' | 'done' | 'custom'
  // 系统角色决定自动流转；老数据没有该字段，启动时补齐
}

interface Task {
  id: string
  projectId: string
  columnId: string
  title: string
  notes: string
  outcome: string                    // 成果：交付/达成结果，周报展示
  order: number                       // 列内顺序，步长 1024
  priority: 0 | 1 | 2 | 3             // 无/低/中/高
  tagIds: string[]
  dueDate: string | null              // YYYY-MM-DD（本地日期）
  dueTime: string | null              // HH:mm，可空
  createdAt: string
  updatedAt: string
  completedAt: string | null
  repeat: RepeatRule | null           // 周期规则；同一系列共享
  seriesId: string | null             // 同一周期系列共享 ID
}

interface RepeatRule {
  freq: 'daily' | 'weekly' | 'monthly'
  interval: number                    // 每 N 天/周/月
  weekdays: number[]                  // 1=周一 … 7=周日，仅 weekly 使用
}

interface Timesheet {
  entries: WorkEntry[]                // 一天最多一条
  overrides: Record<string, 'workday' | 'rest'>  // 法定节假日 / 调休
  rules: WorkRules                    // 起算时间、午休、晚饭、豁免星期、日工时
}
```

### 5.2 设计取舍

| 决策 | 理由 |
|---|---|
| 单文件聚合 | 备份/迁移只需拷一个文件；导入导出一致性好 |
| `dueDate` 与 `dueTime` 分离 | 兼容「只设日期」的旧数据，时间可为空 |
| `order` 用整数步长 | 计算简单、可读；插入时重排目标列（见 §6.4） |
| 完成状态落在 `columnId` + `completedAt` | 列表达流程状态，时间戳用于「已完成」视图排序 |
| 周期规则只存在任务上 | 不单独建「重复系列」表，完成时把规则复制给下一条，模型最小 |
| 列带 `role` 而不是靠列名 | 改名后自动流转仍然有效；自定义列保持 `custom`，不被程序搬动 |
| 周报实时聚合 | 不落库，按 `completedAt` 现算，避免报表与任务数据不一致 |
| 日期用本地字符串 | 避免 UTC 偏移导致「今天」错位 |
| `version` 字段 | 为后续 schema 迁移留入口；当前靠 `normalize()` 补默认值 |

### 5.3 兼容策略

读取时统一走 `normalize()`：

- 缺 `timesheet` → 补空结构
- 缺 `dueTime` → 补 `null`
- 缺 `repeat` / `seriesId` → 补 `null`，并校验 `freq` / `interval` / `weekdays`
- 缺 `role` → 启动时由 `ensureColumns()` 按原列顺序认领 `todo` / `doing` / `done`，并补出「逾期任务」列
- 缺 `settings` 字段 → 补默认值
- 非法 theme / smartView → 回落默认

---

## 6. 关键机制

### 6.1 启动与数据加载

```
窗口创建 → 前端 hydrate → invoke load_workspace
        → 有效 JSON？ ── 是 → 解析 / normalize → 渲染
                     └─ 否 → 尝试 data.bak.json
                              ├─ 成功 → 恢复并提示
                              └─ 失败 → 尝试 data.json.tmp
                                        └─ 仍失败 → 新建示例数据
```

- 数据目录解析顺序：`WORKBENCH_DATA_DIR` → 便携目录 → `%APPDATA%` → `%LOCALAPPDATA%` → exe 同目录 → 临时目录
- 每一级都用「真实写入探针」判断可写，避免 `create_dir_all` 成功但实际不可写
- 损坏文件会重命名为 `data.corrupt-<时间戳>.json` 保留现场
- 载入后依次执行：`ensureColumns()`（补齐系统列）→ `materializeRecurring()`（补周期任务）→ `syncDueColumns()`（按截止日期归位），三步都是幂等的纯函数，没有变化时返回原引用，不触发写盘

### 6.2 自动保存与原子写

```
store action → commit(ws) → scheduleSave(ws)   // 200ms 防抖
                          → invoke save_workspace(json)
                          → 校验 JSON
                          → 写 data.json.tmp
                          → 旧文件复制为 data.bak.json
                          → 替换 data.json
```

- 失败时前端回滚「待写入」指针并弹 toast，数据仍保留在内存
- 备份是「上一版」语义：每次保存前复制当前文件
- 写入路径先 tmp 再替换，降低半写风险

### 6.3 关窗落盘

Rust 拦截 `CloseRequested`：

1. 保存窗口尺寸位置
2. `prevent_close()`，向前端发 `wb://flush`
3. 前端 `flush()` 等写盘完成，再 `destroy()`
4. Rust 另起线程 600ms 后兜底 `destroy()`，避免前端异常导致关不掉

### 6.4 拖拽与排序

- `DndContext` + 嵌套 `SortableContext`：外层列、内层任务
- 传感器：`PointerSensor`（6px 激活距离，区分点击与拖拽）、`KeyboardSensor`
- 碰撞检测：`closestCorners`
- 落点解析：`over` 是任务 → 取其列与索引；是列/空区 → 追加到末尾
- 松手后 `moveTask(taskId, columnId, index)`：
  - 目标列移除该任务后按索引插入
  - **整列重排**为 `1024 × n`，避免浮点精度与间隙问题
  - 拖入完成列补 `completedAt`，拖出清空
- 拖拽期间只渲染插入指示线，不做实时预览，降低重排抖动

> 与早期规格的差异：规格写的是「中值插入 + 间隙不足时重排」，实现改为「每次整列重排」。列内任务数在千级以内时开销可忽略，且消除了浮点误差。

### 6.5 工时计算

核心是纯函数 `entryMinutes(entry, rules, weekday)`：

1. 缺打卡 / 下班早于上班 → 0
2. 起点 = max(上班时间, 08:00)
3. 减去午休 12:30–14:00 与打卡区间的交集
4. 减去晚饭 17:30–18:00 的交集，**周五/周六/周日跳过**
5. 剩余区间求和

月度汇总 `monthStats()`：

| 指标 | 计算 |
|---|---|
| 工作日 | 周一至周五，叠加 `overrides`（休息日 ↘ / 补班 ↗） |
| 应出勤 | 截至今天已过的工作日数 |
| 目标工时 | 应出勤 × 8h |
| 实际工时 | 所有「工作日」记录求和 |
| 缺口 | 目标 − 实际（可为负） |
| 加班 | 所有「休息日」记录求和，不参与缺口 |

注意：扣除按**星期**判断，因此落在工作日的法定节假日仍扣 17:30–18:00，落在周末则不扣。

### 6.6 便携模式与路径回退

| 模式 | 判定 | 数据位置 |
|---|---|---|
| 便携 | exe 同目录存在 `portable.txt` 且目录可写 | `<exe目录>/workbench-data/` |
| 常规 | 无标记 | `%APPDATA%/com.workbench.todo/` |
| 回退 | 上述不可写 | `%LOCALAPPDATA%` → exe 目录 → 临时目录 |

WebView2 缓存单独处理：优先 `<便携目录>/webview-data`，其次 `%LOCALAPPDATA%`、exe 目录、临时目录，避免污染宿主系统。

### 6.7 窗口状态与跨机适配

- `window.json` 记录宽高、坐标、是否最大化，并带 `version` 字段
- 默认窗口 1200×820；`version < 2` 的旧文件不沿用尺寸，让新默认宽度生效一次，之后再恢复用户自己的尺寸
- 看板列改为 `flex: 1 1 0` 自适应（206–380px），四列在默认宽度下刚好铺满，不出现横向裁切
- 启动时按当前显示器夹紧尺寸；坐标若已出屏则保持居中，避免换显示器后窗口不可见
- 最小尺寸 960×640，低于此值不恢复

### 6.8 周期任务

**模型**：规则存在任务上（`repeat`），同一系列用 `seriesId` 追溯。不预生成未来卡片，避免看板堆积。

**三条链路**：

1. **完成**：只写 `completedAt`，保留 `repeat` 和 `seriesId`，不复制下一条
2. **日历展开**：`projectedOccurrences()` 从每个系列最近一条任务往后推算到当前月网格末尾，返回「未来预告」；这些日期只渲染，不落库
3. **到期生成**：`materializeRecurring()` 在启动、跨天、窗口重新聚焦、完成/改规则后运行，把「今天及以前」的最近一次补成真实任务；只补最近一次，不把过去错过的每周全部铺出来

**每周计算**：以周一为一周起点，`weekdays` 可多选；间隔 N 周时，只在「相对基准周的第 N 周」里取下一个匹配的星期。月末用 `addMonths` 自然夹紧（1/31 → 2/28）。

**取舍**：

- 完成记录独立保留，周报可以按次统计
- 未来在日历里可见，但不占看板、不写数据
- 修改规则会同步到同系列任务；`seriesId` 为空的老任务在首次设置规则时补上

### 6.9 周报

- 时间范围：周一 00:00 至周日 24:00（本地时区），按 `completedAt` 落日期
- 聚合：按 `projectId` 分组，项目顺序沿用侧栏 `order`；组内按完成时间升序
- 指标：总数、涉及项目数、日均（总数 / 7）
- 导出：`lib/report.ts` 生成带 BOM 的 UTF-8 CSV（CRLF），Rust 侧 `export_text_file` 直接写文本，不做 JSON 校验
- 默认「导出 CSV」写入 `<数据目录>/exports/`，不经过系统对话框，避开文件夹权限；「另存为…」失败时自动回退到该目录
- CSV 列：项目、任务、成果、状态列、优先级、标签、完成时间、截止日期
- CSV 两段式：明细表 + 项目完成数汇总，便于 Excel 直接透视

### 6.10 系统列与截止日期自动流转

- `ensureColumns()`：每个项目保证有 `todo` / `doing` / `overdue` / `done` 四个系统角色；老数据按原列顺序认领角色，缺少的列插到「已完成」前，最后统一重排 `order`
- `syncDueColumns(ws, today)`：纯函数，只处理未完成任务
  - `dueDate < today` → 「逾期任务」
  - `dueDate === today` 且当前在「待办」→ 「进行中」
  - 日期改到未来或清空，且当前在「逾期任务」→ 回到「待办」
  - 移动时追加到目标列末尾（`max(order) + 1024`）
- 触发点：启动、跨天、窗口重新聚焦、新建/修改任务、取消完成。手动拖拽**不**触发自动流转，允许用户临时覆盖
- 自动新增逾期时 `syncRecurrence()` 弹 toast；收件箱用 `overdueTasks()` 渲染顶部提示条，点任务名直接打开详情
- 系统列可改名、不可删除（UI 隐藏「删除列」），避免自动流转失去落点；自定义列不参与流转

---

## 7. 前端状态与组件

### 7.1 单 store

`store/workspace.ts` 同时承载数据与动作：

- 数据：`ws`
- UI：`activeProjectId`、`activeSmart`、`activeModule`、`drawerTaskId`、`newTaskColumnId`、`settingsOpen`、`confirm`、`toast`
- 动作：项目/列/任务 CRUD、拖拽移动、周期规则、标签、工时打卡、周报导出、导入导出、清空

所有写动作走 `commit(next)`：先 `set`，再 `scheduleSave`，保证 UI 与磁盘一致。

### 7.2 任务详情：草稿 + 保存

- 抽屉用本地 `useState` 初始化草稿，编辑不写 store
- `dirty` 由草稿与库中任务逐字段比较得出
- 保存：先用 `updateTask` 写入字段，再按需 `moveTask` 处理列变化；随后关闭
- 先写字段再移动列，保证状态与日期落在同一次保存里
- 关闭（× / 取消 / Esc / 遮罩）在 dirty 时弹确认
- 完成状态与「状态」列联动，避免两套事实源
- 标题输入框是 flex 列中的第一个子项，CSS 必须 `flex: 0 0 auto` + `min-height`，否则内容超高时会被压成 0 高、看不见（已修复）

### 7.2.1 新建任务：列内表单

- 顶栏 `+` 和列头 `+` 只在列内展开 `TaskComposer`，不弹模态框，也不预写「新任务」占位
- 字段：名称、截止日期、时间；名称与截止时间都必填，默认截止时间为今天 17:30（已过则明天 17:30）
- 提交后直接 `addTask`，不自动打开抽屉；列表 / 日历视图点顶栏 `+` 会先切回看板
- 好处：取消不产生脏数据；创建即带 deadline，自动流转有确定输入

### 7.3 时间选择器

自绘 24 小时双列选择器，替代原生 `<input type="time">`：

- 原生控件跟随系统 locale，中文环境显示「上午 10:00」，无法强制 24 小时
- 自绘组件：左列小时、右列分钟，打开时定位默认值（上班 08:00 / 下班 17:30）
- 点分钟即确认；双击输入框也可确认；支持清除

---

## 8. 构建与发布

### 8.1 环境

| 组件 | 版本 |
|---|---|
| Node.js | 24 |
| 包管理 | npm（pnpm 12.4.1 在本机出现 tokio 栈溢出，未采用） |
| Rust | 1.99 |
| MSVC | VS 2022 Build Tools（VCTools） |
| WebView2 | 157.x |
| Python | 3.13 + Pillow（生成图标） |

### 8.2 命令

```bash
npm install
npm run build          # tsc --noEmit && vite build
npm test               # vitest run
npm run tauri dev      # 开发
npx tauri build --no-bundle          # 只出 exe
npx tauri build                      # exe + NSIS 安装包
```

### 8.3 产物

| 产物 | 路径 | 说明 |
|---|---|---|
| 免安装 exe | `src-tauri/target/release/workbench.exe` | 约 7 MB |
| 安装包 | `.../bundle/nsis/Workbench_0.2.0_x64-setup.exe` | 当前用户安装，无需管理员 |
| 便携包 | `dist-portable/Workbench-Portable-0.2.0.zip` | exe + `portable.txt` + 说明 |

图标由 `scripts/make_icons.py` 生成（超椭圆 + 渐变 + 对勾），覆盖 16–512 多尺寸与 ico。

---

## 9. 测试与质量

| 层级 | 手段 | 覆盖 |
|---|---|---|
| 纯逻辑 | vitest（8 个文件 / 77 项） | 排序、日期、智能视图、工时、周期规则、周报、系统列、store 动作 |
| 类型 | `tsc --noEmit`（strict） | 全量 |
| 构建 | `vite build` + `cargo check` | 每次发版 |
| 界面 | Win32 自动化冒烟（截图） | 视图切换、拖拽、存盘、暗色、关窗 |
| 数据 | 手工验证原子写/损坏恢复/导入导出 | 发版前 |

单测重点：

- `order`：追加、置顶、重排
- `dates`：时区、跨月、逾期、时间点、月网格
- `selectors`：智能视图过滤与排序
- `worktime`：8 点截断、午休/晚饭扣除、周末豁免、缺口
- `repeat`：星期、双周、跨月、补做跳过
- `report`：周区间、按项目分组、CSV 转义与汇总
- `columns`：老数据补角色、幂等、当天/逾期/延期归位、无角色时不移动
- `store`：拖拽落位、完成归位、周期任务生成、删列迁移、草稿保存、当天到期自动进「进行中」

---

## 10. 性能与容量

| 项 | 目标 | 现状 |
|---|---|---|
| 任务规模 | 2000 条 / 20 项目 | 未做压力测试 |
| 拖拽帧率 | ≥ 50 fps | 未量化 |
| 视图切换 | < 300 ms | 依赖 React 重渲染，未优化 |
| 冷启动 | < 2 s | 实测约 1 s 级 |
| 写盘 | 200 ms 防抖 | 全量 JSON 重写 |

**潜在瓶颈**

1. 每次保存重写整个 JSON；2000 条约 1–2 MB，SSD 上可接受，机械盘需关注
2. `groupTasks`、`smartTasks` 每次渲染重建数组，列表大时可加 memo
3. 看板卡片未虚拟化，极端数据量下需要虚拟列表

---

## 11. 安全与隐私

- 无网络请求、无遥测、无账号；数据仅本机
- 数据为明文 JSON，依赖操作系统账户隔离，不做应用层加密
- CSP 当前为 `null`（见技术债）
- 导入 JSON 会做结构校验并在覆盖前自动备份
- 二进制未签名，首次运行可能触发 SmartScreen
- 权限能力最小化：`core:default`、窗口销毁、dialog

---

## 12. 已知限制与技术债

| # | 问题 | 影响 | 建议 |
|---|---|---|---|
| 1 | CSP 为 null | 若未来加载外部内容有 XSS 风险 | 改为 `default-src 'self'` 并收紧 |
| 2 | 无单实例锁 | 两个实例同时打开会互相覆盖 | 加 `tauri-plugin-single-instance` |
| 3 | 全量 JSON 重写 | 数据量大时写放大 | 分片或引入 SQLite |
| 4 | 无正式 schema 迁移 | 字段变更依赖 `normalize` 兜底 | 建 `migrations` 表按 version 升级 |
| 5 | 工时规则无 UI | 改规则需手改 JSON | 设置页加规则编辑 |
| 6 | 标签无删除入口 | 废弃标签无法清理 | 增加标签管理页 |
| 7 | 拖拽/界面无自动化测试 | 回归依赖手工冒烟 | 引入 Playwright + tauri-driver |
| 8 | 未签名 | 安装/运行有安全提示 | 代码签名证书 |
| 9 | 无自动更新 | 升级需手动替换 | Tauri updater |
| 10 | 数据无加密 | 本机其他账户可见 | 视需求加密 |
| 11 | 无搜索/子任务；周期规则无结束条件 | 功能边界 | 见演进路线 |

---

## 13. 演进路线

**v1.1（体验补齐）**

- 全局搜索与筛选（标签、优先级、日期）
- 标签管理页
- 工时规则设置 UI
- 单实例锁 + CSP 收紧
- 撤销（Ctrl+Z）

**v1.2（可靠性）**

- schema 迁移框架
- 增量/分片存储
- 自动更新
- 崩溃恢复演练与数据校验

**v2（能力扩展）**

- 子任务、提醒、周期规则结束条件（次数 / 截止日期）
- 周报自定义时间段、导出 Excel 原生格式
- 多视图自定义（按标签/优先级分组）
- 可选同步（端到端加密）

---

*Workbench 0.2.0 · 技术方案 · 2026-11-09*
