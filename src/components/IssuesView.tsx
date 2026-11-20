import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { addDaysISO, toISODate, todayISO } from '../lib/dates'
import {
  EMPTY_ISSUE_FILTERS,
  ISSUE_ACHIEVEMENT_LABEL,
  ISSUE_DIMENSION_LABEL,
  ISSUE_MODULE_NONE,
  ISSUE_MODULE_NONE_LABEL,
  ISSUE_PRIORITY_LABEL,
  ISSUE_STATUS_LABEL,
  distinctModules,
  distinctPeople,
  filterIssues,
  groupIssues,
  hasActiveIssueFilters,
  issueAchievement,
  issueProgressDay,
  issueProgressText,
  issueStats,
  sortIssues,
  type IssueAchievement,
  type IssueDimension,
  type IssueFilters,
} from '../lib/issues'
import { exportBytesTo, getExportDir, isTauri } from '../lib/persistence'
import { revealLocation } from '../lib/folders'
import { buildXlsx, type CellValue } from '../lib/xlsx'
import { useStore } from '../store/workspace'
import type { Issue, IssuePriority, IssueStatus } from '../types'

const STATUS_CLASS: Record<IssueStatus, string> = {
  open: 'open',
  doing: 'fixing',
  closed: 'closed',
}

const PRIORITY_CLASS: Record<IssuePriority, string> = {
  high: 'high',
  mid: 'mid',
  low: 'low',
}

function md(iso: string): string {
  return iso.slice(5).replace('-', '/')
}

interface FilterOption {
  value: string
  label: string
}

function FilterMenu({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string | null
  options: FilterOption[]
  onChange: (value: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const active = options.find((option) => option.value === value)
  return (
    <div className="filter-wrap">
      <button
        type="button"
        className={`iv-pill${value ? ' on' : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        {value ? `${label}：${active?.label ?? value}` : label}
        <span className="chev">▾</span>
        {value && (
          <span
            className="x"
            role="button"
            aria-label="清除该筛选"
            onClick={(event) => {
              event.stopPropagation()
              onChange(null)
            }}
          >
            ×
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="menu-backdrop" onClick={() => setOpen(false)} />
          <div className="menu filter-menu">
            <button
              type="button"
              className={!value ? 'is-on' : ''}
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
            >
              全部
            </button>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={value === option.value ? 'is-on' : ''}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Donut({ closed, doing, open }: { closed: number; doing: number; open: number }) {
  const total = closed + doing + open
  const rate = total ? Math.round((closed / total) * 100) : 0
  const size = 96
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const segments = [
    { value: closed, color: '#34c759' },
    { value: doing, color: '#ff9500' },
    { value: open, color: '#c7c7cc' },
  ]
  let start = 0
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 140"
      role="img"
      aria-label={`已闭环 ${closed} 个，处理中 ${doing} 个，未开始 ${open} 个`}
    >
      <g transform="rotate(-90 70 70)">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--fill)" strokeWidth="15" />
        {segments.map((segment, index) => {
          const length = total ? (segment.value / total) * circumference : 0
          const dash = Math.max(0, length - 2)
          const offset = -start
          start += length
          if (length <= 0) return null
          return (
            <circle
              key={index}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth="15"
              strokeDasharray={`${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}`}
              strokeDashoffset={offset.toFixed(2)}
            />
          )
        })}
      </g>
      <text x="70" y="66" textAnchor="middle" className="iv-donut-num">
        {rate}%
      </text>
      <text x="70" y="85" textAnchor="middle" className="iv-donut-label">
        闭环率
      </text>
    </svg>
  )
}

function IssueComposer({ projectId }: { projectId: string }) {
  const addIssue = useStore((s) => s.addIssue)
  const closeComposer = useStore((s) => s.closeIssueComposer)
  const notify = useStore((s) => s.notify)
  const [description, setDescription] = useState('')
  const [module, setModule] = useState('')
  const [reporter, setReporter] = useState('')
  const [owner, setOwner] = useState('')
  const [priority, setPriority] = useState<IssuePriority>('mid')
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 7))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!description.trim()) {
      setError('请填写问题描述')
      return
    }
    if (!dueDate) {
      setError('请选择计划完成日期')
      return
    }
    const id = addIssue(projectId, {
      description,
      module,
      reporter,
      owner,
      priority,
      dueDate,
      note,
    })
    if (!id) return
    notify('遗留问题已记录', 'success')
    closeComposer()
  }

  return (
    <form className="iv-form" onSubmit={submit}>
      <div>
        <label className="field-label" htmlFor="issue-desc">
          问题描述
        </label>
        <textarea
          id="issue-desc"
          autoFocus
          value={description}
          placeholder="一句话说清问题现象和影响"
          onChange={(event) => {
            setDescription(event.target.value)
            setError(null)
          }}
        />
      </div>

      <div className="iv-form-grid">
        <div>
          <label className="field-label" htmlFor="issue-module">
            模块
          </label>
          <input
            id="issue-module"
            type="text"
            value={module}
            placeholder="例如：登录 / 支付"
            onChange={(event) => setModule(event.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor="issue-reporter">
            提出人
          </label>
          <input
            id="issue-reporter"
            type="text"
            value={reporter}
            placeholder="谁提出的"
            onChange={(event) => setReporter(event.target.value)}
          />
        </div>
        <div>
          <label className="field-label" htmlFor="issue-owner">
            责任人
          </label>
          <input
            id="issue-owner"
            type="text"
            value={owner}
            placeholder="谁负责"
            onChange={(event) => setOwner(event.target.value)}
          />
        </div>
        <div>
          <span className="field-label">优先级</span>
          <div className="segmented">
            {(['high', 'mid', 'low'] as IssuePriority[]).map((item) => (
              <button
                key={item}
                type="button"
                className={priority === item ? 'on' : ''}
                onClick={() => setPriority(item)}
              >
                {ISSUE_PRIORITY_LABEL[item]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="field-label" htmlFor="issue-due">
            计划完成
          </label>
          <input
            id="issue-due"
            type="date"
            value={dueDate}
            onChange={(event) => {
              setDueDate(event.target.value)
              setError(null)
            }}
          />
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="issue-note">
          初始进展（选填）
        </label>
        <input
          id="issue-note"
          type="text"
          value={note}
          placeholder="例如：已复现，等待排期"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      <div className="iv-form-foot">
        {error ? (
          <span className="hint is-error">{error}</span>
        ) : (
          <span className="hint">新增后状态为「未开始」，每天可在列表里更新进展</span>
        )}
        <button type="button" className="btn ghost" onClick={closeComposer}>
          取消
        </button>
        <button type="submit" className="btn primary" disabled={!description.trim() || !dueDate}>
          添加问题
        </button>
      </div>
    </form>
  )
}

function IssueDetail({ issue }: { issue: Issue }) {
  const updateIssue = useStore((s) => s.updateIssue)
  const logProgress = useStore((s) => s.logIssueProgress)
  const editUpdate = useStore((s) => s.updateIssueUpdate)
  const deleteUpdate = useStore((s) => s.deleteIssueUpdate)
  const deleteIssue = useStore((s) => s.deleteIssue)
  const askConfirm = useStore((s) => s.askConfirm)
  const notify = useStore((s) => s.notify)

  const [editing, setEditing] = useState(false)
  const [description, setDescription] = useState(issue.description)
  const [module, setModule] = useState(issue.module)
  const [reporter, setReporter] = useState(issue.reporter)
  const [owner, setOwner] = useState(issue.owner)
  const [priority, setPriority] = useState<IssuePriority>(issue.priority)
  const [dueDate, setDueDate] = useState(issue.dueDate)

  const [note, setNote] = useState('')
  const [status, setStatus] = useState<IssueStatus>(issue.status)
  const [planDate, setPlanDate] = useState(issue.dueDate)
  const [closedDate, setClosedDate] = useState(
    issue.closedAt ? toISODate(new Date(issue.closedAt)) : todayISO(),
  )
  const [error, setError] = useState<string | null>(null)

  const [editingUpdateId, setEditingUpdateId] = useState<string | null>(null)
  const [editNote, setEditNote] = useState('')
  const [editStatus, setEditStatus] = useState<IssueStatus>('doing')
  const [editDate, setEditDate] = useState(todayISO())
  const [editError, setEditError] = useState<string | null>(null)

  useEffect(() => {
    setEditing(false)
    setDescription(issue.description)
    setModule(issue.module)
    setReporter(issue.reporter)
    setOwner(issue.owner)
    setPriority(issue.priority)
    setDueDate(issue.dueDate)
    setNote('')
    setStatus(issue.status)
    setPlanDate(issue.dueDate)
    setClosedDate(issue.closedAt ? toISODate(new Date(issue.closedAt)) : todayISO())
    setError(null)
    setEditingUpdateId(null)
    setEditError(null)
    // 只在切换问题时重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id])

  const achievement = issueAchievement(issue)
  const late = achievement === 'late'

  const startEdit = () => {
    setDescription(issue.description)
    setModule(issue.module)
    setReporter(issue.reporter)
    setOwner(issue.owner)
    setPriority(issue.priority)
    setDueDate(issue.dueDate)
    setError(null)
    setEditing(true)
  }

  const saveFields = () => {
    if (!description.trim()) {
      setError('问题描述不能为空')
      return
    }
    if (!dueDate) {
      setError('请选择计划完成日期')
      return
    }
    updateIssue(issue.id, { description, module, reporter, owner, priority, dueDate })
    notify('问题信息已更新', 'success')
    setEditing(false)
    setError(null)
  }

  const saveProgress = () => {
    if (!note.trim()) {
      setError(status === 'closed' ? '写一句处理结果' : '写一句今天的进展')
      return
    }
    if (!planDate) {
      setError('请选择计划完成日期')
      return
    }
    if (status === 'closed' && !closedDate) {
      setError('请选择闭环日期')
      return
    }
    const ok = logProgress(issue.id, {
      note,
      status,
      dueDate: planDate,
      closedDate: status === 'closed' ? closedDate : undefined,
    })
    if (!ok) return
    setNote('')
    setError(null)
    notify(status === 'closed' ? '问题已闭环' : '进展已更新', 'success')
  }

  const startEditUpdate = (update: Issue['updates'][number]) => {
    setEditingUpdateId(update.id)
    setEditNote(update.note)
    setEditStatus(update.status)
    setEditDate(toISODate(new Date(update.at)))
    setEditError(null)
  }

  const cancelEditUpdate = () => {
    setEditingUpdateId(null)
    setEditError(null)
  }

  const saveUpdateEdit = () => {
    if (!editingUpdateId) return
    if (!editNote.trim()) {
      setEditError('进展内容不能为空')
      return
    }
    if (!editDate) {
      setEditError('请选择日期')
      return
    }
    const ok = editUpdate(issue.id, editingUpdateId, {
      note: editNote,
      status: editStatus,
      date: editDate,
    })
    if (!ok) {
      setEditError('保存失败，请重试')
      return
    }
    notify('进展记录已修改', 'success')
    setEditingUpdateId(null)
    setEditError(null)
  }

  const removeUpdate = (update: Issue['updates'][number]) => {
    askConfirm({
      title: '删除这条进展？',
      message: `「${update.note}」将从 ${md(toISODate(new Date(update.at)))} 的进展记录中删除，问题状态和闭环时间会按剩下的记录重新计算。`,
      confirmText: '删除进展',
      danger: true,
      onConfirm: () => {
        if (!deleteUpdate(issue.id, update.id)) return
        notify('进展记录已删除', 'success')
      },
    })
  }

  const remove = () => {
    askConfirm({
      title: '删除遗留问题？',
      message: `「${issue.description}」及其进展记录都会被删除，无法恢复。`,
      confirmText: '删除问题',
      danger: true,
      onConfirm: () => deleteIssue(issue.id),
    })
  }

  return (
    <div className="iv-detail" onClick={(event) => event.stopPropagation()}>
      <div>
        {editing ? (
          <div className="iv-form iv-edit-form">
            <div>
              <label className="field-label" htmlFor={`desc-${issue.id}`}>
                问题描述
              </label>
              <textarea
                id={`desc-${issue.id}`}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="iv-form-grid">
              <div>
                <label className="field-label" htmlFor={`module-${issue.id}`}>
                  模块
                </label>
                <input
                  id={`module-${issue.id}`}
                  type="text"
                  value={module}
                  placeholder="例如：登录 / 支付"
                  onChange={(event) => setModule(event.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor={`rep-${issue.id}`}>
                  提出人
                </label>
                <input
                  id={`rep-${issue.id}`}
                  type="text"
                  value={reporter}
                  onChange={(event) => setReporter(event.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor={`own-${issue.id}`}>
                  责任人
                </label>
                <input
                  id={`own-${issue.id}`}
                  type="text"
                  value={owner}
                  onChange={(event) => setOwner(event.target.value)}
                />
              </div>
              <div>
                <span className="field-label">优先级</span>
                <div className="segmented">
                  {(['high', 'mid', 'low'] as IssuePriority[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={priority === item ? 'on' : ''}
                      onClick={() => setPriority(item)}
                    >
                      {ISSUE_PRIORITY_LABEL[item]}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor={`due-${issue.id}`}>
                  计划完成
                </label>
                <input
                  id={`due-${issue.id}`}
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                />
              </div>
            </div>
            <div className="iv-form-foot">
              {error ? <span className="hint is-error">{error}</span> : <span className="hint" />}
              <button type="button" className="btn ghost" onClick={() => setEditing(false)}>
                取消
              </button>
              <button type="button" className="btn primary" onClick={saveFields}>
                保存
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="iv-desc-full">
              <b>问题描述：</b>
              {issue.description}
            </p>
            <div className="iv-meta">
              <span>
                模块 <b>{issue.module || '未指定'}</b>
              </span>
              <span>
                提出人 <b>{issue.reporter || '—'}</b>
              </span>
              <span>
                责任人 <b>{issue.owner || '—'}</b>
              </span>
              <span>
                优先级 <b>{ISSUE_PRIORITY_LABEL[issue.priority]}</b>
              </span>
              <span>
                计划完成 <b>{md(issue.dueDate)}</b>
              </span>
              <span className={late ? 'late' : ''}>
                {late ? (issue.status === 'closed' ? '逾期完成' : '已逾期') : '正常'}
              </span>
              <button type="button" className="iv-edit" onClick={startEdit}>
                编辑字段
              </button>
            </div>
            {issue.updates.length === 0 && (
              <p className="node-empty-note">还没有进展记录，下面写第一条。</p>
            )}
            {issue.updates.map((update, index) => {
              const editingUpdate = editingUpdateId === update.id
              return (
                <div
                  key={update.id}
                  className={`iv-upd${index === issue.updates.length - 1 ? ' now' : ''}`}
                >
                  <span className="date">
                    {editingUpdate ? md(editDate) : md(toISODate(new Date(update.at)))}
                  </span>
                  <div className="iv-upd-body">
                    {editingUpdate ? (
                      <div className="iv-upd-edit">
                        <textarea
                          autoFocus
                          value={editNote}
                          aria-label="修改进展内容"
                          onChange={(event) => {
                            setEditNote(event.target.value)
                            setEditError(null)
                          }}
                        />
                        <div className="iv-upd-edit-row">
                          <div className="segmented">
                            {(['open', 'doing', 'closed'] as IssueStatus[]).map((item) => (
                              <button
                                key={item}
                                type="button"
                                className={editStatus === item ? 'on' : ''}
                                onClick={() => setEditStatus(item)}
                              >
                                {ISSUE_STATUS_LABEL[item]}
                              </button>
                            ))}
                          </div>
                          <input
                            type="date"
                            value={editDate}
                            aria-label="修改进展日期"
                            onChange={(event) => {
                              setEditDate(event.target.value)
                              setEditError(null)
                            }}
                          />
                        </div>
                        <div className="iv-upd-edit-foot">
                          <span className="upd-edit-hint">保存后按最后一条记录刷新状态</span>
                          <button type="button" className="btn ghost" onClick={cancelEditUpdate}>
                            取消
                          </button>
                          <button type="button" className="btn primary" onClick={saveUpdateEdit}>
                            保存
                          </button>
                        </div>
                        {editError && <span className="upd-edit-error">{editError}</span>}
                      </div>
                    ) : (
                      <>
                        <p>{update.note}</p>
                        <div className="iv-upd-actions">
                          <button
                            type="button"
                            className="iv-upd-edit-btn"
                            onClick={() => startEditUpdate(update)}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            className="iv-upd-delete-btn"
                            onClick={() => removeUpdate(update)}
                          >
                            删除
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </>
        )}
      </div>

      <div className="iv-update-box">
        <div className="head">
          <b>更新进展</b>
          <span className="when">今天 {md(todayISO())}</span>
        </div>
        <textarea
          value={note}
          placeholder={status === 'closed' ? '写清处理结果…' : '今天推进了什么…'}
          onChange={(event) => {
            setNote(event.target.value)
            setError(null)
          }}
        />
        <div className="field">
          <span className="field-label">闭环情况</span>
          <div className="segmented">
            {(['open', 'doing', 'closed'] as IssueStatus[]).map((item) => (
              <button
                key={item}
                type="button"
                className={status === item ? 'on' : ''}
                onClick={() => {
                  setStatus(item)
                  if (item === 'closed' && !closedDate) setClosedDate(todayISO())
                }}
              >
                {ISSUE_STATUS_LABEL[item]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">计划完成</span>
          <input type="date" value={planDate} onChange={(event) => setPlanDate(event.target.value)} />
        </div>
        {status === 'closed' && (
          <div className="field">
            <span className="field-label">闭环日期</span>
            <input
              type="date"
              value={closedDate}
              onChange={(event) => setClosedDate(event.target.value)}
            />
          </div>
        )}
        <div className="foot">
          {error ? (
            <span className="hint is-error">{error}</span>
          ) : (
            <span className="hint">保存后自动刷新统计</span>
          )}
          <button type="button" className="btn ghost" onClick={remove}>
            删除
          </button>
          <button type="button" className="btn primary" onClick={saveProgress}>
            {status === 'closed' ? '保存并闭环' : '保存进展'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function IssuesView({ projectId }: { projectId: string }) {
  const ws = useStore((s) => s.ws)
  const notify = useStore((s) => s.notify)
  const composerOpen = useStore((s) => s.issueComposerProjectId === projectId)
  const openComposer = useStore((s) => s.openIssueComposer)
  const [filters, setFilters] = useState<IssueFilters>({ ...EMPTY_ISSUE_FILTERS })
  const [dimension, setDimension] = useState<IssueDimension>('owner')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    setFilters({ ...EMPTY_ISSUE_FILTERS })
    setExpandedId(null)
  }, [projectId])

  const today = todayISO()
  const all = ws.issues.filter((issue) => issue.projectId === projectId)
  const sorted = sortIssues(all, today)
  const filtered = filterIssues(sorted, filters, today)
  const stats = issueStats(filtered, today)
  const groups = groupIssues(filtered, dimension, today)
  const active = hasActiveIssueFilters(filters)

  const closedCount = filtered.filter((issue) => issue.status === 'closed').length
  const doingCount = filtered.filter((issue) => issue.status === 'doing').length
  const openCount = filtered.length - closedCount - doingCount

  const ownerOptions = distinctPeople(all, 'owner').map((name) => ({ value: name, label: name }))
  const reporterOptions = distinctPeople(all, 'reporter').map((name) => ({ value: name, label: name }))
  const moduleOptions = distinctModules(all).map((name) => ({ value: name, label: name }))
  if (all.some((issue) => !issue.module.trim())) {
    moduleOptions.push({ value: ISSUE_MODULE_NONE, label: ISSUE_MODULE_NONE_LABEL })
  }

  const patchFilters = (patch: Partial<IssueFilters>) =>
    setFilters((current) => ({ ...current, ...patch }))

  const applyGroupFilter = (key: string) => {
    if (dimension === 'owner') patchFilters({ owner: filters.owner === key ? null : key })
    else if (dimension === 'reporter')
      patchFilters({ reporter: filters.reporter === key ? null : key })
    else if (dimension === 'module')
      patchFilters({ module: filters.module === key ? null : key })
    else if (dimension === 'priority')
      patchFilters({ priority: filters.priority === key ? null : (key as IssuePriority) })
    else if (dimension === 'status')
      patchFilters({ status: filters.status === key ? null : (key as IssueStatus) })
    else
      patchFilters({
        achievement: filters.achievement === key ? null : (key as IssueAchievement),
      })
  }

  const project = ws.projects.find((item) => item.id === projectId)

  const handleExport = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导出文件', 'info')
      return
    }
    if (filtered.length === 0) {
      notify('当前筛选下没有可导出的问题', 'info')
      return
    }
    try {
      const rows: CellValue[][] = [
        [
          '问题描述',
          '模块',
          '提出人',
          '责任人',
          '优先级',
          '进展说明',
          '闭环情况',
          '计划完成时间',
          '达成状况',
          '闭环时间',
          '最近更新',
        ],
        ...filtered.map((issue) => [
          issue.description,
          issue.module,
          issue.reporter,
          issue.owner,
          ISSUE_PRIORITY_LABEL[issue.priority],
          issueProgressText(issue),
          ISSUE_STATUS_LABEL[issue.status],
          issue.dueDate,
          ISSUE_ACHIEVEMENT_LABEL[issueAchievement(issue, today)],
          issue.closedAt ? toISODate(new Date(issue.closedAt)) : '',
          issueProgressDay(issue),
        ]),
      ]

      const statsRows: CellValue[][] = [
        ['统计口径', '数值'],
        ['问题总数', stats.total],
        ['已闭环', stats.closed],
        ['未闭环', stats.open],
        ['逾期未闭环', stats.overdueOpen],
        ['闭环率', `${Math.round(stats.rate * 100)}%`],
        ['平均闭环天数', stats.avgDays],
      ]

      const dimensions: IssueDimension[] = [
        'owner',
        'reporter',
        'module',
        'priority',
        'status',
        'achievement',
      ]
      for (const dim of dimensions) {
        statsRows.push([])
        statsRows.push([`按${ISSUE_DIMENSION_LABEL[dim]}`, '总数', '已闭环', '未闭环', '未闭环占比'])
        for (const row of groupIssues(filtered, dim, today)) {
          statsRows.push([
            row.label,
            row.total,
            row.closed,
            row.open,
            `${Math.round(row.openRatio * 100)}%`,
          ])
        }
      }

      const workbook = buildXlsx([
        {
          name: '遗留问题',
          rows,
          widths: [42, 14, 12, 12, 8, 42, 10, 14, 10, 12, 12],
        },
        { name: '统计', rows: statsRows, widths: [18, 10, 10, 10, 12] },
      ])

      const dir = ws.settings.exportDir?.trim() || (await getExportDir())
      const safeName = (project?.name ?? '项目').replace(/[\\/:*?"<>|]/g, '_')
      const fileName = `workbench-issues-${safeName}-${today}.xlsx`
      const path = `${dir}${dir.endsWith('\\') || dir.endsWith('/') ? '' : '\\'}${fileName}`
      const result = await exportBytesTo(path, workbook)
      notify(
        result.fallback
          ? `原位置没有写入权限，Excel 已改存到 ${result.path}`
          : `已导出 ${filtered.length} 条问题到 ${result.path}`,
        'success',
        { label: '打开导出位置', onClick: () => void revealLocation(result.path) },
      )
    } catch (error) {
      notify(`导出失败：${String(error)}`, 'error')
    }
  }

  return (
    <div className="iv-view">
      <div className="iv-head">
        <div>
          <h2>遗留问题</h2>
          <p>
            共 {stats.total} 个 · 已闭环 {stats.closed} 个 · 未闭环 {stats.open} 个 · 逾期未闭环{' '}
            {stats.overdueOpen} 个
          </p>
        </div>
        <div className="iv-head-actions">
          <span className="muted">达成状况按计划完成时间自动判定</span>
          <button
            type="button"
            className="btn ghost"
            onClick={() => void handleExport()}
            disabled={filtered.length === 0}
          >
            导出 Excel
          </button>
        </div>
      </div>

      <section className="iv-dash">
        <div className="iv-donut-wrap">
          <div className="iv-donut">
            <Donut closed={closedCount} doing={doingCount} open={openCount} />
          </div>
          <div className="iv-legend">
            <span>
              <i style={{ background: '#34c759' }} />
              已闭环<b>{closedCount}</b>
            </span>
            <span>
              <i style={{ background: '#ff9500' }} />
              处理中<b>{doingCount}</b>
            </span>
            <span>
              <i style={{ background: '#c7c7cc' }} />
              未开始<b>{openCount}</b>
            </span>
          </div>
        </div>

        <div className="iv-nums">
          <div className="iv-num">
            <strong>{stats.total}</strong>
            <span>问题总数</span>
          </div>
          <div className="iv-num">
            <strong className="ok">{stats.closed}</strong>
            <span>已闭环</span>
          </div>
          <div className="iv-num">
            <strong>{stats.open}</strong>
            <span>未闭环</span>
          </div>
          <div className="iv-num">
            <strong className="danger">{stats.overdueOpen}</strong>
            <span>逾期未闭环</span>
          </div>
          <div className="iv-num">
            <strong>{stats.avgDays} 天</strong>
            <span>平均闭环</span>
          </div>
        </div>

        <div className="iv-stats">
          <div className="iv-dim-head">
            <span>统计</span>
            <div className="iv-dim-tabs">
              {(Object.keys(ISSUE_DIMENSION_LABEL) as IssueDimension[]).map((dim) => (
                <button
                  key={dim}
                  type="button"
                  className={dimension === dim ? 'on' : ''}
                  onClick={() => setDimension(dim)}
                >
                  {ISSUE_DIMENSION_LABEL[dim]}
                </button>
              ))}
            </div>
          </div>
          {groups.map((row) => (
            <button
              key={row.key}
              type="button"
              className="iv-dim-row"
              onClick={() => applyGroupFilter(row.key)}
              title={`筛选：${row.label}`}
            >
              <span>{row.label}</span>
              <span className="track">
                <i style={{ width: `${Math.round(row.openRatio * 100)}%` }} />
              </span>
              <b>
                {row.open}/{row.total}
              </b>
            </button>
          ))}
          {groups.length === 0 && <div className="iv-dim-empty">暂无数据</div>}
          <div className="iv-dim-note">点击统计行可筛选 · 数字为 未闭环/总数</div>
        </div>
      </section>

      <div className="iv-filters">
        <input
          className="iv-search"
          type="search"
          value={filters.search}
          placeholder="搜索问题、进展、人名"
          onChange={(event) => patchFilters({ search: event.target.value })}
        />
        <FilterMenu
          label="责任人"
          value={filters.owner}
          options={ownerOptions}
          onChange={(value) => patchFilters({ owner: value })}
        />
        <FilterMenu
          label="提出人"
          value={filters.reporter}
          options={reporterOptions}
          onChange={(value) => patchFilters({ reporter: value })}
        />
        <FilterMenu
          label="模块"
          value={filters.module}
          options={moduleOptions}
          onChange={(value) => patchFilters({ module: value })}
        />
        <FilterMenu
          label="优先级"
          value={filters.priority}
          options={(['high', 'mid', 'low'] as IssuePriority[]).map((item) => ({
            value: item,
            label: ISSUE_PRIORITY_LABEL[item],
          }))}
          onChange={(value) => patchFilters({ priority: value as IssuePriority | null })}
        />
        <FilterMenu
          label="闭环情况"
          value={filters.status}
          options={(['open', 'doing', 'closed'] as IssueStatus[]).map((item) => ({
            value: item,
            label: ISSUE_STATUS_LABEL[item],
          }))}
          onChange={(value) => patchFilters({ status: value as IssueStatus | null })}
        />
        <FilterMenu
          label="达成状况"
          value={filters.achievement}
          options={(['normal', 'late'] as IssueAchievement[]).map((item) => ({
            value: item,
            label: ISSUE_ACHIEVEMENT_LABEL[item],
          }))}
          onChange={(value) => patchFilters({ achievement: value as IssueAchievement | null })}
        />
        {active && (
          <button
            type="button"
            className="iv-clear"
            onClick={() => setFilters({ ...EMPTY_ISSUE_FILTERS })}
          >
            清除筛选
          </button>
        )}
        <span className="iv-count">
          {active ? `筛选后 ${filtered.length} 条` : `共 ${filtered.length} 条`}
        </span>
      </div>

      {composerOpen && <IssueComposer projectId={projectId} />}

      <div className="iv-table">
        <div className="iv-thead">
          <span>问题描述</span>
          <span>模块</span>
          <span>提出人</span>
          <span>责任人</span>
          <span>优先级</span>
          <span>进展说明</span>
          <span>闭环情况</span>
          <span>计划完成</span>
          <span>达成状况</span>
        </div>

        {filtered.map((issue) => {
          const expanded = expandedId === issue.id
          const achievement = issueAchievement(issue, today)
          const late = achievement === 'late'
          const status = issue.status
          const note = issueProgressText(issue)
          return (
            <Fragment key={issue.id}>
              <div
                className={`iv-tr${expanded ? ' is-expanded' : ''}`}
                onClick={() => setExpandedId(expanded ? null : issue.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setExpandedId(expanded ? null : issue.id)
                  }
                }}
              >
                <div className="iv-desc" title={issue.description}>
                  {issue.description}
                </div>
                <div className="iv-module" title={issue.module || '未指定'}>
                  {issue.module || '—'}
                </div>
                <div className="iv-person">{issue.reporter || '—'}</div>
                <div className="iv-person">{issue.owner || '—'}</div>
                <div>
                  <span className={`iv-pri ${PRIORITY_CLASS[issue.priority]}`}>
                    {ISSUE_PRIORITY_LABEL[issue.priority]}
                  </span>
                </div>
                <div className="iv-progress">
                  <span className="text" title={note}>
                    {note || '—'}
                  </span>
                  <span className="when">{md(issueProgressDay(issue))}</span>
                </div>
                <div>
                  <span className={`iv-status ${STATUS_CLASS[status]}`}>
                    {ISSUE_STATUS_LABEL[status]}
                  </span>
                </div>
                <div className={`iv-due${late ? ' late' : ''}`}>{md(issue.dueDate)}</div>
                <div>
                  <span className={`iv-ach ${achievement === 'late' ? 'late' : 'ok'}`}>
                    {ISSUE_ACHIEVEMENT_LABEL[achievement]}
                  </span>
                </div>
              </div>
              {expanded && (
                <div className="iv-detail-row">
                  <IssueDetail issue={issue} />
                </div>
              )}
            </Fragment>
          )
        })}

        {filtered.length === 0 && (
          <div className="iv-empty">
            <p>{all.length === 0 ? '这个项目还没有遗留问题。' : '当前筛选下没有问题。'}</p>
            {all.length === 0 ? (
              <button type="button" className="btn primary" onClick={() => openComposer(projectId)}>
                + 记录第一个问题
              </button>
            ) : (
              <button
                type="button"
                className="btn ghost"
                onClick={() => setFilters({ ...EMPTY_ISSUE_FILTERS })}
              >
                清除筛选
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
