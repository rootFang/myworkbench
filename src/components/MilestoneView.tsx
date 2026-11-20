import { format } from 'date-fns'
import { useEffect, useState } from 'react'
import { addDaysISO, toISODate, todayISO } from '../lib/dates'
import {
  milestoneStatus,
  milestoneSummary,
  projectMilestones,
  type MilestoneStatus,
} from '../lib/milestones'
import { useStore } from '../store/workspace'
import type { Milestone } from '../types'

const TONE_BADGE: Record<MilestoneStatus['tone'], string> = {
  done: 'ok',
  late: 'danger',
  soon: 'warn',
  doing: 'info',
  idle: 'muted',
}

const TONE_ICON: Record<MilestoneStatus['tone'], string> = {
  done: '✓',
  late: '!',
  soon: '◷',
  doing: '·',
  idle: '·',
}

function shortDate(iso: string): string {
  return format(new Date(iso), 'M/d')
}

function dueLabel(dueDate: string): string {
  return `计划 ${dueDate.slice(5).replace('-', '/')}`
}

function badgeText(m: Milestone, status: MilestoneStatus): string {
  if (status.tone === 'done') {
    return m.completedAt ? `已完成 · ${shortDate(m.completedAt)}` : '已完成'
  }
  return status.label
}

function MilestoneComposer({ projectId }: { projectId: string }) {
  const addMilestone = useStore((s) => s.addMilestone)
  const closeComposer = useStore((s) => s.closeMilestoneComposer)
  const notify = useStore((s) => s.notify)
  const [title, setTitle] = useState('')
  const [deliverable, setDeliverable] = useState('')
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 14))
  const [error, setError] = useState<string | null>(null)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim()) {
      setError('请填写节点名称')
      return
    }
    if (!dueDate) {
      setError('请选择计划完成日期')
      return
    }
    const id = addMilestone(projectId, { title, deliverable, dueDate })
    if (!id) return
    notify('关键节点已创建', 'success')
    closeComposer()
  }

  return (
    <article className="node-card is-open">
      <form className="node-form" onSubmit={submit}>
        <div className="node-form-top">
          <div>
            <label className="field-label" htmlFor="ms-title">
              节点名称
            </label>
            <input
              id="ms-title"
              type="text"
              autoFocus
              value={title}
              placeholder="例如：接口联调完成"
              onChange={(event) => {
                setTitle(event.target.value)
                setError(null)
              }}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="ms-due">
              计划完成
            </label>
            <input
              id="ms-due"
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
          <label className="field-label" htmlFor="ms-deliverable">
            交付物 / 验收标准（选填）
          </label>
          <textarea
            id="ms-deliverable"
            rows={2}
            value={deliverable}
            placeholder="这个节点交付什么、怎么算完成"
            onChange={(event) => setDeliverable(event.target.value)}
          />
        </div>
        <div className="node-form-foot">
          {error ? (
            <span className="hint is-error">{error}</span>
          ) : (
            <span className="hint">进度从 0% 开始，按计划日自动判定是否延期</span>
          )}
          <button type="button" className="btn ghost" onClick={closeComposer}>
            取消
          </button>
          <button type="submit" className="btn primary" disabled={!title.trim() || !dueDate}>
            添加节点
          </button>
        </div>
      </form>
    </article>
  )
}

interface NodeRowProps {
  milestone: Milestone
  expanded: boolean
  onToggle: () => void
}

function NodeRow({ milestone, expanded, onToggle }: NodeRowProps) {
  const today = todayISO()
  const status = milestoneStatus(milestone, today)
  return (
    <div className="node-row" onClick={onToggle} role="button" tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onToggle()
        }
      }}
    >
      <span className={`node-state ${status.tone}`}>{TONE_ICON[status.tone]}</span>
      <div>
        <div className="node-title">
          <h3>{milestone.title}</h3>
        </div>
        <p className="node-sub">
          <b>交付物：</b>
          {milestone.deliverable.trim() || '未填写'}
        </p>
      </div>
      <div className="ms-progress">
        <div className="ms-bar">
          <i className={status.tone} style={{ width: `${milestone.progress}%` }} />
        </div>
        <span className="ms-pct">{milestone.progress}%</span>
      </div>
      <span className={`node-due${status.tone === 'late' ? ' is-late' : ''}`}>
        {dueLabel(milestone.dueDate)}
      </span>
      <span className={`badge ${TONE_BADGE[status.tone]}`}>{badgeText(milestone, status)}</span>
      <span className="node-caret">{expanded ? '▾' : '▸'}</span>
    </div>
  )
}

function MilestoneDetail({ milestone }: { milestone: Milestone }) {
  const updateMilestone = useStore((s) => s.updateMilestone)
  const logProgress = useStore((s) => s.logMilestoneProgress)
  const editUpdate = useStore((s) => s.updateMilestoneUpdate)
  const deleteUpdate = useStore((s) => s.deleteMilestoneUpdate)
  const deleteMilestone = useStore((s) => s.deleteMilestone)
  const askConfirm = useStore((s) => s.askConfirm)
  const notify = useStore((s) => s.notify)

  const [mode, setMode] = useState<'none' | 'edit' | 'progress'>('none')
  const [title, setTitle] = useState(milestone.title)
  const [deliverable, setDeliverable] = useState(milestone.deliverable)
  const [dueDate, setDueDate] = useState(milestone.dueDate)
  const [content, setContent] = useState('')
  const [progress, setProgress] = useState(milestone.progress)
  const [error, setError] = useState<string | null>(null)

  const [editingUpdateId, setEditingUpdateId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [editProgress, setEditProgress] = useState(0)
  const [editDate, setEditDate] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  useEffect(() => {
    setMode('none')
    setTitle(milestone.title)
    setDeliverable(milestone.deliverable)
    setDueDate(milestone.dueDate)
    setContent('')
    setProgress(milestone.progress)
    setError(null)
    setEditingUpdateId(null)
    setEditError(null)
    // 只在切换节点时重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestone.id])

  const openEdit = () => {
    setTitle(milestone.title)
    setDeliverable(milestone.deliverable)
    setDueDate(milestone.dueDate)
    setError(null)
    setMode('edit')
  }

  const openProgress = () => {
    setContent('')
    setProgress(milestone.progress)
    setError(null)
    setMode('progress')
  }

  const saveEdit = () => {
    if (!title.trim()) {
      setError('节点名称不能为空')
      return
    }
    if (!dueDate) {
      setError('请选择计划完成日期')
      return
    }
    updateMilestone(milestone.id, { title, deliverable, dueDate })
    notify('节点计划已更新', 'success')
    setMode('none')
  }

  const saveProgress = () => {
    if (!content.trim()) {
      setError('写一句本次交付内容')
      return
    }
    logProgress(milestone.id, content, progress)
    notify('进展已记录', 'success')
    setMode('none')
  }

  const startEditUpdate = (update: Milestone['updates'][number]) => {
    setEditingUpdateId(update.id)
    setEditContent(update.content)
    setEditProgress(update.progress)
    setEditDate(toISODate(new Date(update.at)))
    setEditError(null)
  }

  const cancelEditUpdate = () => {
    setEditingUpdateId(null)
    setEditError(null)
  }

  const saveUpdateEdit = () => {
    if (!editingUpdateId) return
    if (!editContent.trim()) {
      setEditError('进展内容不能为空')
      return
    }
    if (!editDate) {
      setEditError('请选择日期')
      return
    }
    const ok = editUpdate(milestone.id, editingUpdateId, {
      content: editContent,
      progress: editProgress,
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

  const removeUpdate = (update: Milestone['updates'][number]) => {
    askConfirm({
      title: '删除这条进展？',
      message: `「${update.content}」将从 ${shortDate(update.at)} 的进展记录中删除，当前进度会按剩下的记录重新计算。`,
      confirmText: '删除进展',
      danger: true,
      onConfirm: () => {
        if (!deleteUpdate(milestone.id, update.id)) return
        notify('进展记录已删除', 'success')
      },
    })
  }

  const remove = () => {
    askConfirm({
      title: '删除关键节点？',
      message: `「${milestone.title}」及其进度记录都会被删除，无法恢复。`,
      confirmText: '删除节点',
      danger: true,
      onConfirm: () => deleteMilestone(milestone.id),
    })
  }

  const updates = milestone.updates
  const lastUpdateId = updates.length ? updates[updates.length - 1].id : null

  return (
    <div className="node-detail">
      <div className="detail-bar">
        <span className="detail-label">进度记录 {updates.length} 次 · 可修改</span>
        <span className="spacer" />
        {mode === 'none' && (
          <>
            <button type="button" className="btn" onClick={openEdit}>
              编辑计划
            </button>
            <button type="button" className="btn primary" onClick={openProgress}>
              记录进展
            </button>
            <button type="button" className="btn danger-ghost" onClick={remove}>
              删除
            </button>
          </>
        )}
      </div>

      {mode === 'edit' && (
        <div className="node-form">
          <div className="node-form-top">
            <div>
              <label className="field-label" htmlFor={`edit-title-${milestone.id}`}>
                节点名称
              </label>
              <input
                id={`edit-title-${milestone.id}`}
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`edit-due-${milestone.id}`}>
                计划完成
              </label>
              <input
                id={`edit-due-${milestone.id}`}
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor={`edit-del-${milestone.id}`}>
              交付物 / 验收标准
            </label>
            <textarea
              id={`edit-del-${milestone.id}`}
              rows={2}
              value={deliverable}
              onChange={(event) => setDeliverable(event.target.value)}
            />
          </div>
          <div className="node-form-foot">
            {error ? <span className="hint is-error">{error}</span> : <span className="hint" />}
            <button type="button" className="btn ghost" onClick={() => setMode('none')}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={saveEdit}>
              保存
            </button>
          </div>
        </div>
      )}

      {mode === 'progress' && (
        <div className="record">
          <div className="record-title">
            <b>记录本次进展</b>
            <span className="record-date">
              今天 {format(new Date(), 'M/d')}
            </span>
          </div>
          <textarea
            autoFocus
            value={content}
            placeholder="这次交付了什么、推进到哪一步…"
            onChange={(event) => {
              setContent(event.target.value)
              setError(null)
            }}
          />
          <div className="record-slider">
            <span className="detail-label">进度</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(event) => setProgress(Number(event.target.value))}
            />
            <input
              className="record-num"
              type="number"
              min={0}
              max={100}
              value={progress}
              onChange={(event) => setProgress(Number(event.target.value))}
            />
            <span className="ms-pct">%</span>
          </div>
          <div className="record-foot">
            {error ? (
              <span className="record-hint is-error">{error}</span>
            ) : (
              <span className="record-hint">保存后进度更新为 {progress}%</span>
            )}
            <button type="button" className="btn ghost" onClick={() => setMode('none')}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={saveProgress}>
              保存
            </button>
          </div>
        </div>
      )}

      {mode === 'none' && (
        <div className="updates">
          {updates.length === 0 && (
            <p className="node-empty-note">还没有进展记录。点「记录进展」写第一条。</p>
          )}
          {updates.map((update) => {
            const editing = editingUpdateId === update.id
            return (
              <div key={update.id} className={`upd${update.id === lastUpdateId ? ' now' : ''}`}>
                <span className="upd-date">
                  {editing ? editDate.slice(5).replace('-', '/') : shortDate(update.at)}
                </span>
                <span className="upd-pct">{editing ? editProgress : update.progress}%</span>
                <div className="upd-body">
                  {editing ? (
                    <div className="upd-edit">
                      <textarea
                        autoFocus
                        value={editContent}
                        aria-label="修改进展内容"
                        onChange={(event) => {
                          setEditContent(event.target.value)
                          setEditError(null)
                        }}
                      />
                      <div className="upd-edit-progress">
                        <span className="detail-label">进度</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={editProgress}
                          aria-label="修改进展进度"
                          onChange={(event) => setEditProgress(Number(event.target.value))}
                        />
                        <input
                          className="record-num"
                          type="number"
                          min={0}
                          max={100}
                          value={editProgress}
                          onChange={(event) =>
                            setEditProgress(
                              Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                            )
                          }
                        />
                        <span className="ms-pct">%</span>
                      </div>
                      <div className="upd-edit-foot">
                        <input
                          className="upd-edit-date"
                          type="date"
                          value={editDate}
                          aria-label="修改进展日期"
                          onChange={(event) => {
                            setEditDate(event.target.value)
                            setEditError(null)
                          }}
                        />
                        <span className="upd-edit-hint">当前进度以最后一条记录为准</span>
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
                      <p>{update.content}</p>
                      <div className="upd-actions">
                        <button
                          type="button"
                          className="upd-edit-btn"
                          onClick={() => startEditUpdate(update)}
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          className="upd-delete-btn"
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
        </div>
      )}
    </div>
  )
}

export function MilestoneView({ projectId }: { projectId: string }) {
  const ws = useStore((s) => s.ws)
  const composerOpen = useStore((s) => s.milestoneComposerProjectId === projectId)
  const openComposer = useStore((s) => s.openMilestoneComposer)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    setExpandedId(null)
  }, [projectId])

  const milestones = projectMilestones(ws, projectId)
  const today = todayISO()
  const summary = milestoneSummary(milestones, today)
  const avg = milestones.length
    ? Math.round(milestones.reduce((sum, m) => sum + m.progress, 0) / milestones.length)
    : 0

  return (
    <div className="nodes-view">
      <div className="nodes-head">
        <div>
          <h2>关键节点</h2>
          <p>
            {milestones.length} 个节点 · 平均进度 {avg}%
            {summary.late > 0 ? ` · ${summary.late} 个已延期` : ''}
          </p>
        </div>
        <span className="nodes-sort">按计划完成日排序</span>
      </div>

      <div className="node-list">
        {composerOpen && <MilestoneComposer projectId={projectId} />}

        {milestones.map((milestone) => {
          const expanded = expandedId === milestone.id
          const status = milestoneStatus(milestone, today)
          return (
            <article
              key={milestone.id}
              className={`node-card${status.tone === 'late' ? ' is-overdue' : ''}${expanded ? ' is-open' : ''}`}
            >
              <NodeRow
                milestone={milestone}
                expanded={expanded}
                onToggle={() => setExpandedId(expanded ? null : milestone.id)}
              />
              {expanded && <MilestoneDetail milestone={milestone} />}
            </article>
          )
        })}

        {!composerOpen && milestones.length === 0 && (
          <div className="empty-panel nodes-empty">
            <p>还没有关键节点。</p>
            <button type="button" className="btn primary" onClick={() => openComposer(projectId)}>
              + 添加第一个节点
            </button>
          </div>
        )}

        <button type="button" className="node-add" onClick={() => openComposer(projectId)}>
          + 添加节点
        </button>
      </div>
    </div>
  )
}
