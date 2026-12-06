# Workbench 技术方案

> 版本 0.6.1 · 2026-12-06 · 面向 Windows 的本地待办 + 项目跟踪 + 工时工作台
> 本文描述当前已实现系统的架构、数据与关键机制，并列出已知技术债与演进方向。

---

## 1. 背景与目标

### 1.1 产品定位

一个**单用户、本地优先**的桌面工作台，解决两件事：

1. **任务管理**：看板 / 列表 / 日历三视图，拖拽改状态与顺序；支持每天/每周/每月重复
2. **工时统计**：每日打卡，自动计算月度工时、缺口与加班
3. **周报**：按项目汇总每周完成情况，导出四章 Markdown 表格和单 Sheet Excel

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
│  ├─ report.ts             周报聚合
│  ├─ weeklyData.ts         周报四章数据模型（任务/节点/问题/下一步）
│  ├─ weeklyMarkdown.ts     四章 Markdown 表格
│  ├─ weeklyXlsx.ts         单 Sheet Excel 报表
│  ├─ appInfo.ts            版本、发布日期、作者、更新说明
│  ├─ milestones.ts         节点状态、进度快照、周报切片
│  ├─ issues.ts             问题达成状况、筛选、分组统计
│  ├─ overview.ts           项目概览 KPI、重点任务、风险、动态、工作量
│  ├─ search.ts             全局搜索索引与分组结果
│  ├─ xlsx.ts               极简 xlsx 生成（ZIP + OOXML）
│  ├─ worktime.ts           工时计算（纯函数）
│  ├─ seed.ts               空库与示例数据
│  └─ constants.ts          颜色、文案常量
├─ components/
│  ├─ BoardView.tsx         看板 + 列
│  ├─ ListView.tsx          列表 / 智能列表
│  ├─ CalendarView.tsx      月历
│  ├─ ProjectOverview.tsx   项目概览仪表盘
│  ├─ CommandPalette.tsx    全局搜索 / 命令面板
│  ├─ TaskDrawer.tsx        任务详情（草稿 + 保存）
│  ├─ TimesheetView.tsx     工时月视图 + 打卡弹窗
│  ├─ MilestoneView.tsx     关键节点列表、进展记录
│  ├─ IssuesView.tsx        遗留问题台账、筛选、闭环饼图
│  ├─ ReportView.tsx        周报 + Markdown / Excel 导出
│  ├─ TimePicker.tsx        24 小时时间选择器
│  ├─ fields.tsx            优先级 / 日期 / 标签
│  ├─ Sidebar/Topbar/...    外壳组件
│  └─ dnd/useTaskDnd.ts     拖拽编排
└─ styles/                  设计变量、组件样式、features.css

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
  version: number                     // 当前为 3
  projects: Project[]
  columns: Column[]                   // 每列 isDone 标记完成列
  tasks: Task[]
  tags: Tag[]
  milestones: Milestone[]             // 项目关键节点
  issues: Issue[]                     // 遗留问题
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
  startDate: string | null            // 计划开始日 YYYY-MM-DD
  startTime: string | null            // 计划开始时间 HH:mm
  startedAt: string | null            // 实际自动进入进行中的时间（ISO），用于收件箱提醒
  dueDate: string | null              // YYYY-MM-DD（本地日期）
  dueTime: string | null              // HH:mm，可空
  createdAt: string
  updatedAt: string
  completedAt: string | null
  archivedAt: string | null           // 已完成任务的归档时间；归档后从完成列隐藏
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

interface Milestone {
  id: string
  projectId: string
  title: string
  deliverable: string                 // 交付物 / 验收标准
  dueDate: string                     // 计划完成日 YYYY-MM-DD
  progress: number                    // 0–100，手动维护
  order: number
  completedAt: string | null
  createdAt: string
  updatedAt: string
  updates: MilestoneUpdate[]          // 每次记录进展的快照
}

interface MilestoneUpdate {
  id: string
  at: string                          // ISO 时间
  progress: number                    // 更新后的进度
  content: string                     // 本次交付内容
}

interface Issue {
  id: string
  projectId: string
  description: string
  reporter: string                    // 提出人，自由文本
  owner: string                       // 责任人，自由文本
  priority: 'high' | 'mid' | 'low'
  status: 'open' | 'doing' | 'closed' // 未开始 / 处理中 / 已闭环
  dueDate: string                     // 计划完成日
  createdAt: string                   // 提出时间
  updatedAt: string
  closedAt: string | null
  resolution: string                  // 闭环处理结果
  updates: IssueUpdate[]              // 每天的进展
}

interface IssueUpdate {
  id: string
  at: string
  note: string
  status: Issue['status']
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
| 节点状态不落库 | 进度、计划日、完成时间已经足够推导「延期/临期/完成」，避免状态与事实不一致 |
| 问题达成状况不落库 | 未闭环看今天、已闭环看闭环日，跨天自动刷新；用户不能手改，避免口径漂移 |
| 问题进展存快照 | 每周的进展、闭环率和逾期都能按历史时点回看，不依赖当前值 |
| 周报实时聚合 | 不落库，按 `completedAt` / `updates` / `closedAt` 现算，避免报表与事实数据不一致 |
| 日期用本地字符串 | 避免 UTC 偏移导致「今天」错位 |
| `version` 字段 | 为后续 schema 迁移留入口；当前靠 `normalize()` 补默认值 |

### 5.3 兼容策略

读取时统一走 `normalize()`：

- 缺 `timesheet` → 补空结构
- 缺 `dueTime` → 补 `null`
- 缺 `repeat` / `seriesId` → 补 `null`，并校验 `freq` / `interval` / `weekdays`
- 缺 `role` → 启动时由 `ensureColumns()` 按原列顺序认领 `todo` / `doing` / `done`，并补出「逾期任务」列
- 缺 `settings` 字段 → 补默认值
- 缺 `milestones` / `issues` → 补空数组；节点和问题里的 `updates` 缺字段逐条补默认值
- 节点 / 问题引用了已不存在的项目 → 读取时丢弃
- 非法 theme / smartView / project.view → 回落默认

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
- 默认窗口 1440×900，启动时按当前屏幕缩放到最多 1440×900 / 至少 960×640；`version < 3` 的旧文件不沿用尺寸，让新默认尺寸生效一次，之后再恢复用户自己的尺寸
- 看板列改为 `flex: 1 1 0` 自适应（206–380px），四列在默认宽度下刚好铺满，不出现横向裁切
- 启动时按当前显示器夹紧尺寸；坐标若已出屏则保持居中，避免换显示器后窗口不可见
- 最小尺寸 960×640，低于此值不恢复

### 6.8 周期任务

**模型**：规则存在任务上（`repeat`），同一系列用 `seriesId` 追溯。不预生成未来卡片，避免看板堆积。

**三条链路**：

1. **完成**：只写 `completedAt`，保留 `repeat` 和 `seriesId`，不复制下一条
2. **日历展开**：`projectedOccurrences()` 从每个系列最近一条任务的开始日（没有开始日才用截止日）往后推算到当前月网格末尾；开始日到截止日之间的周期日也会保留，已落成真实任务的日期跳过；这些日期只渲染，不落库
3. **到期生成**：`materializeRecurring()` 在启动、跨天、窗口重新聚焦、完成/改规则后运行，把「今天及以前」的最近一次补成真实任务；只补最近一次，不把过去错过的每周全部铺出来

**每周计算**：以周一为一周起点，`weekdays` 可多选；间隔 N 周时，只在「相对基准周的第 N 周」里取下一个匹配的星期。月末用 `addMonths` 自然夹紧（1/31 → 2/28）。

**取舍**：

- 完成记录独立保留，周报可以按次统计
- 未来在日历里可见，但不占看板、不写数据
- 修改规则会同步到同系列任务；`seriesId` 为空的老任务在首次设置规则时补上

### 6.9 周报

- 时间范围：周一 00:00 至周日 24:00（本地时区），按 `completedAt` 落日期
- **参考日** `reference = min(today, week.end)`：看历史周时用周日，避免拿现在的进度去套过去；看本周/未来周用今天
- 聚合：按 `projectId` 分组，项目顺序沿用侧栏 `order`；组内任务按完成时间升序，节点按计划日升序
- 节点入选条件：参考日前已创建，且满足任一：本周有进度更新 / 计划完成日在本周 / 截至参考日已延期 / 本周完成
- 节点进度：取参考日及之前最后一条 `MilestoneUpdate`；本周变化 = 参考日进度 − 上周日进度
- 问题统计：只算参考日前创建的问题；`closed` 只算参考日前已闭环的；`createdInWeek` / `closedInWeek` 落在周区间；`overdueOpen` 为未闭环且计划日 < 参考日
- 指标：完成任务、涉及项目、延期节点、本周闭环问题；延期节点另外汇总成跨项目「需关注」
- 导出 Markdown：`lib/weeklyMarkdown.ts` 用 `weeklyData.ts` 生成四章表格；单元格里的 `|` 转义为 `\|`，换行转 `<br>`；状态用 emoji 表达颜色
- 导出 Excel：`lib/weeklyXlsx.ts` 生成单 Sheet 报表，章节用合并单元格横条，表头/状态/进度有独立样式；`xlsx.ts` 的 `buildXlsxGrid` 支持逐单元格样式、横向合并和行高
- 默认导出位置：`settings.exportDir`（自定义目录）优先，否则 `<数据目录>/exports/`；`另存为…` 可在保存框里选 `.xlsx` 或 `.md`
- 默认文件名用该周最后一天（周日）：`workbench-weekly-2026-11-15.xlsx` / `.md`，由 `weeklyFileName(range, ext)` 统一生成
- 飞书 Markdown 导入对 `:---:` 居中分隔符支持不完整，汇总表会被拆成「表头 + 普通段落」；导出统一降级为普通 `---`，右对齐保留
- 末尾不再输出 `---` 分隔线，避免飞书把它当成普通加粗文字
- `打开导出位置` 调 Rust `open_path_dir`：先 ShellExecuteW；受限环境返回 5 时由前端打开内置「文件位置」面板列出目录，避免启动 explorer/powershell 导致 CMD 闪窗或 0xc0000142；导出失败时自动回退到数据目录的 `exports/` 并在 toast 里显示实际路径和打开按钮
- 旧 CSV 导出已移除，不再生成多块 CSV

### 6.10 系统列、开始时间与截止日期自动流转

- `ensureColumns()`：每个项目保证有 `todo` / `doing` / `overdue` / `done` 四个系统角色；老数据按原列顺序认领角色，缺少的列插到「已完成」前，最后统一重排 `order`
- `syncDueColumns(ws, today)`：纯函数，只处理未完成任务
  - `dueDate < today` → 「逾期任务」
  - `dueDate === today` 且当前在「待办」、且没有开始时间 → 「进行中」
  - 日期改到未来或清空，且当前在「逾期任务」→ 回到「待办」
  - 移动时追加到目标列末尾（`max(order) + 1024`）
- `syncStartedColumns(ws, now)`：纯函数，待办列中 `startDate + startTime <= now` 的未完成任务 → 「进行中」，写入 `startedAt`
  - 已记录 `startedAt` 的任务不再重复触发；改开始时间会清空 `startedAt`，允许重新提醒
  - 有开始时间的任务不会被截止日期的「到期当天进进行中」提前推进
- 触发点：启动、跨天、窗口重新聚焦、每 20 秒轮询、新建/修改任务、取消完成。手动拖拽**不**触发自动流转，允许用户临时覆盖
- 自动新增逾期时 `syncRecurrence()` 弹 toast；收件箱用 `overdueTasks()` 渲染逾期提示条，用 `startedTodayTasks()` 渲染「今天已开始」提醒条
- 系统列可改名、不可删除（UI 隐藏「删除列」），避免自动流转失去落点；自定义列不参与流转

### 6.11 关键节点

- 存储：`Milestone` 挂在项目下，`updates[]` 存每次进展快照；`progress` 是当前值，`completedAt` 在进度到 100% 时写入
- 状态推导（`lib/milestones.ts`）：
  - `progress >= 100` → `done`，完成日 > 计划日时标记 `lateCompleted`
  - 今天 > 计划日 → `late`，天数 = 差值
  - 距计划日 ≤ 7 天 → `soon`
  - 进度 0 → `idle`，否则 `doing`
- 写动作：`addMilestone` / `updateMilestone` / `logMilestoneProgress` / `updateMilestoneUpdate` / `deleteMilestoneUpdate` / `deleteMilestone`
  - `logMilestoneProgress` 追加 `{at, progress, content}`，同时更新当前进度和完成时间
  - `updateMilestoneUpdate` 修改已有快照的内容、进度和日期；按 `at` 重排后，当前进度取最后一条，100% 时补 `completedAt`，降回 100% 以下则清空
  - `deleteMilestoneUpdate` 删除一条快照，按剩余最后一条重算当前进度；删空后进度回到 0、完成时间清空
  - 进度降到 100% 以下会清空 `completedAt`，即「重新打开」
- 周报回看：`progressAsOf(m, date)` 取 date 及之前最后一条快照；`milestoneStatusAt(m, date)` 用同一时点推导状态
- 编辑计划与进度记录都走行内表单，点保存才写 store，不弹模态框

### 6.12 遗留问题

- 存储：`Issue` 挂在项目下，`module` 是自由文本功能域；`updates[]` 存每天的进展和当时状态；`closedAt` / `resolution` 只在闭环时写入
- 达成状况（`lib/issues.ts`）：
  - 已闭环：`closedAt` 的本地日期 > `dueDate` → 逾期，否则正常
  - 未闭环：今天 > `dueDate` → 逾期，否则正常
- 统计：`issueStats()` 计算总数、已闭环、未闭环、逾期未闭环、闭环率（closed / total）、平均闭环天数（闭环日 − 提出日）
- 分组：`groupIssues(list, dimension)` 支持责任人 / 提出人 / 模块 / 优先级 / 闭环 / 达成六个维度；责任人、提出人、模块只列出现过的值，空模块归入「未指定」，其余固定列出全部选项
- 筛选：责任人、提出人、模块、优先级、闭环、达成、关键词搜索，全部条件 AND 组合；筛选后表格、饼图、统计同步重算
- 进展修改：`updateIssueUpdate` 改内容、状态和日期后按 `at` 重排；`status` 取最后一条，`closedAt` 取最后一次闭环快照，`resolution` 取最后一条闭环说明
- 进展删除：`deleteIssueUpdate` 删除一条快照后按剩余记录重算状态、闭环时间和处理结果；删空后状态回到「未开始」、闭环信息清空
- 排序：逾期未闭环 → 未闭环 → 已闭环，再按计划日、优先级
- 饼图：纯 SVG，三段弧 = 已闭环 / 处理中 / 未开始，中心显示闭环率；不引入图表库
- 侧栏红点：`projectRiskCount()` = 延期节点数 + 逾期未闭环问题数

### 6.13 Excel 导出

- `lib/xlsx.ts` 手写 OOXML + 不压缩 ZIP（store），不引入 SheetJS 等第三方依赖，避免离线装包问题
  - ZIP：本地文件头 + 中央目录 + EOCD，CRC32 自算；UTF-8 文件名标志
  - 工作表：inline string、表头样式（蓝底白字）、列宽、冻结首行、自动筛选
  - 样式只保留本应用需要的三种 cellXfs
- 导出内容：Sheet 1「遗留问题」为当前筛选行（含模块列）；Sheet 2「统计」为总览 + 六个维度分组
- Rust 新增 `export_binary_file(path, Vec<u8>)`，与 `export_text_file` 相同的「原位置不可写 → 自动改存 exports」回退
- 文件名：`workbench-issues-<项目名>-<YYYY-MM-DD>.xlsx`

### 6.14 周报 Markdown / Excel 导出

- `lib/weeklyData.ts` 把周报聚合为四章数据：任务、关键节点、遗留问题（汇总/本周闭环/未闭环）、下一步计划；Markdown 和 Excel 共用这一份模型
- `weeklyMarkdown.ts`：四章全部用 Markdown 表格；竖线转义、换行用 `<br>`、状态用 emoji 代替颜色
- `weeklyXlsx.ts`：单 Sheet，8 列，四章上下排列；章节标题和表头通过 `GridCell.span` 合并单元格，`buildXlsxGrid` 负责生成 mergeCells 和逐单元格样式
- 历史周统一用 `report.reference`，问题状态/最新进展走 `issueStatusAsOf` / `issueNoteAsOf` / `issueClosedAsOf`
- 问题标题带模块前缀（`【模块】问题描述`），在保持 8 列布局的同时把模块带进周报
- 导出入口：`导出 Markdown`、`导出 Excel`、`另存为…`、`打开导出位置`；移除 CSV
- 默认目录：`settings.exportDir ?? <数据目录>/exports`；自定义目录不可写时由 Rust 导出命令回退到 `exports`，toast 提供「打开导出位置」
- 设置页新增「导出位置」和「关于」：作者、版本 0.6.1、发布日期、更新内容

### 6.15 日视图与工作时段

- `lib/schedule.ts` 统一任务时间区间：有开始时间按开始时间，旧任务按截止时间折算；同一天截止早于开始时视为跨到第二天
- `buildDayBlocks(tasks, date)` 把任务裁到当天 08:00–18:00：跨天任务在中间的每一天占满工作时段，开始/结束当天只显示实际重叠部分
- 重叠任务按贪心列分配并排显示；`startMin` / `endMin` 是距 08:00 的分钟数，前端按百分比定位
- `CalendarView` 增加「月 / 日」切换；月视图保留 42 格，日视图按小时轴渲染；点日期数字可进入当天日视图
- `calendarPlacements()` 让**不重复**的跨天任务同时落到开始日和结束日，分别标 `start` / `end`；同一天只落一次
- 周期任务落到开始日和截止日各一次（`marker: null`），不显示开始/结束标签；中间的周期日由 `projectedOccurrences()` 补齐
- 格子时间显示：开始日取开始时间；结束日、非跨天任务和周期任务都取截止时间
- 格子内排序用 `calendarSortTime()`，与显示的时间一致：开始日取开始时间，其余取截止时间；日视图块按 `startMin` 排序
- 「今天」视图用 `isTaskActiveOn()`：截止日 ≤ 今天，或已经开始且截止日不早于今天，跨天任务每天都会出现
- `startedTodayTasks()` 按 `startedAt` 的本地日期筛出今天已开始且未完成的任务，供收件箱提醒条使用

### 6.16 项目概览

- `lib/overview.ts` 是纯函数：输入 workspace + projectId + today，输出 KPI、本周重点、节点、风险、动态、工作量
- 本周范围固定为周一到周日；KPI 区分「本周完成」和全部任务完成率
- 重点任务排序：逾期 → 今天到期 → 本周到期 → 其他 → 未排期，再按截止时间和优先级
- 风险由现有数据实时推导：逾期任务、延期节点、逾期未闭环问题、未排期任务；不新增数据字段
- 动态从任务的 `createdAt` / `completedAt`、节点进展、问题进展聚合，取最近 30 天前 3 条
- 概览页签是 `ViewMode = 'overview'`，和其他项目视图一样持久化到项目上

### 6.17 全局搜索 / 命令面板

- `lib/search.ts` 建内存索引：任务标题/备注/成果/标签、节点名称/交付物/进展、问题描述/模块/责任人/进展
- 结果按任务、节点、问题分组，单类最多 5 条；空关键词不返回记录，面板显示命令
- `CommandPalette` 负责键盘交互：`Ctrl/Cmd+K` 开关、上下选择、Enter 执行、Tab 切分类、Esc 关闭
- 命令是前端注册表：新建任务、智能视图、项目视图、周报、工时、主题、设置
- 搜索面板的 UI 状态放在 store 的 `searchOpen`，不写入磁盘

### 6.18 原生标题栏主题

- 暗色主题下通过 Tauri `getCurrentWindow().setTheme('dark')` 同步 Windows 原生标题栏
- 需要 `core:window:allow-set-theme` 权限；主题为「跟随系统」时传 `null`，由系统决定
- CSS 的 `.topbar` 在暗色下使用纯 `#1c1c1e`，和原生标题栏、主背景保持一致

### 6.19 已完成任务归档

- `Task.archivedAt` 记录归档时间；只有已完成任务允许归档，取消完成时自动清空
- `archiveTask` / `unarchiveTask` 是独立 store 动作；归档不删除任务，也不影响周报历史
- `groupTasks()` / `tasksOfColumn()` 过滤 `archivedAt`，所以项目看板/列表的完成列不再显示
- `smartTasks('done')` 排除归档；新增 `smartTasks('archived')` 和侧栏「已归档」用于恢复
- 任务卡、列表行和任务详情都提供归档/恢复入口；归档后任务从当前完成列消失

---

## 7. 前端状态与组件

### 7.1 单 store

`store/workspace.ts` 同时承载数据与动作：

- 数据：`ws`
- UI：`activeProjectId`、`activeSmart`、`activeModule`、`drawerTaskId`、`composerColumnId`、`milestoneComposerProjectId`、`issueComposerProjectId`、`settingsOpen`、`searchOpen`、`confirm`、`toast`
- 动作：项目/列/任务/节点/问题 CRUD、拖拽移动、周期规则、标签、工时打卡、周报导出、Excel 导出、导入导出、清空

所有写动作走 `commit(next)`：先 `set`，再 `scheduleSave`，保证 UI 与磁盘一致。

### 7.2 任务详情：草稿 + 保存

- 抽屉用本地 `useState` 初始化草稿，编辑不写 store
- `dirty` 由草稿与库中任务逐字段比较得出
- 保存：先用 `updateTask` 写入字段，再按需 `moveTask` 处理列变化；随后关闭
- 先写字段再移动列，保证状态与日期落在同一次保存里
- 关闭（× / 取消 / Esc / 遮罩）在 dirty 时弹确认
- 完成状态与「状态」列联动，避免两套事实源
- 标题输入框是 flex 列中的第一个子项，CSS 必须 `flex: 0 0 auto` + `min-height`，否则内容超高时会被压成 0 高、看不见（已修复）

### 7.2.1 新建任务：复用任务详情抽屉

- 顶栏 `+` 和列头 `+` 不再在列内展开表单，统一打开右侧 `TaskDrawer`；新建时用 `newTaskDraft` 提供临时 Task
- 新建模式复用详情的全部字段：名称、状态列、优先级、开始/截止日期时间、重复、标签、备注、成果
- 新建时隐藏「标记为完成」和「删除任务」；标题行显示「新建任务」，主按钮变为「创建任务」
- 默认开始为当前日期和当前时刻；默认截止为今天 17:30（已过则明天 17:30）
- 保存前校验：开始/截止必填，且 `isDueBeforeStart()` 为真时提示「截止时间不能早于开始时间」
- 日历格子的 `+` 也打开同一抽屉，通过 `openComposer(columnId, dueDate)` 预填选中日期
- 草稿不写入 `tasks`；保存时 `createTaskFromDraft` 才落库并同步自动流转，取消/关闭直接丢弃草稿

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
| 安装包 | `.../bundle/nsis/Workbench_0.6.1_x64-setup.exe` | 当前用户安装，无需管理员 |
| 便携包 | `dist-portable/Workbench-Portable-0.6.1.zip` | exe + `portable.txt` + 说明 |

图标由 `scripts/make_icons.py` 生成（超椭圆 + 渐变 + 对勾），覆盖 16–512 多尺寸与 ico。

---

## 9. 测试与质量

| 层级 | 手段 | 覆盖 |
|---|---|---|
| 纯逻辑 | vitest（17 个文件 / 143 项） | 排序、日期、智能视图、工时、周期规则、周期预告、概览、搜索、归档、周报、周报 Markdown、系统列、节点、问题、xlsx、store 动作 |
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
- `report`：周区间、按项目分组、节点/问题聚合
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

*Workbench 0.6.1 · 技术方案 · 2026-12-06*
