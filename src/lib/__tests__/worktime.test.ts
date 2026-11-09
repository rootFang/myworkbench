import { describe, expect, it } from 'vitest'
import { emptyTimesheet, entryMinutes, dayKind, monthStats, weekdayOf } from '../worktime'

const rules = emptyTimesheet().rules

const minutes = (start: string, end: string, weekday: number) =>
  entryMinutes({ start, end }, rules, weekday)

describe('worktime', () => {
  it('标准工作日 08:00–17:30 恰好 8 小时', () => {
    expect(minutes('08:00', '17:30', 1)).toBe(480)
  })

  it('早于 8:00 到岗从 8:00 起算', () => {
    expect(minutes('07:30', '17:30', 1)).toBe(480)
    expect(minutes('07:30', '09:00', 1)).toBe(60)
  })

  it('周一扣晚饭，18:30 下班只剩 7.5 小时', () => {
    // 09:00-12:30 = 3.5h；14:00-17:30 = 3.5h；17:30-18:00 扣除；18:00-18:30 = 0.5h
    expect(minutes('09:00', '18:30', 1)).toBe(450)
  })

  it('周五、周六、周日不扣 17:30–18:00', () => {
    expect(minutes('09:00', '18:30', 5)).toBe(480)
    expect(minutes('09:00', '18:30', 6)).toBe(480)
    expect(minutes('09:00', '18:30', 7)).toBe(480)
  })

  it('午休之外的部分照常计算', () => {
    expect(minutes('09:00', '12:00', 1)).toBe(180)
    expect(minutes('14:00', '17:30', 1)).toBe(210)
  })

  it('完全落在午休内则为 0', () => {
    expect(minutes('12:30', '14:00', 1)).toBe(0)
    expect(minutes('13:00', '13:30', 1)).toBe(0)
  })

  it('缺打卡或下班早于上班为 0', () => {
    expect(entryMinutes({ start: '09:00', end: null }, rules, 1)).toBe(0)
    expect(entryMinutes({ start: null, end: '18:00' }, rules, 1)).toBe(0)
    expect(minutes('18:00', '09:00', 1)).toBe(0)
  })

  it('跨过多个扣除段也能正确切分', () => {
    // 08:00-19:00：4.5 + 3.5 + 1.0 = 9h
    expect(minutes('08:00', '19:00', 1)).toBe(540)
  })

  it('weekdayOf 周一为 1、周日为 7', () => {
    expect(weekdayOf('2026-11-02')).toBe(1)
    expect(weekdayOf('2026-11-06')).toBe(5)
    expect(weekdayOf('2026-11-08')).toBe(7)
  })

  it('默认周末为休息日，可手动覆盖', () => {
    const sheet = emptyTimesheet()
    expect(dayKind(sheet, '2026-11-07')).toBe('rest')
    expect(dayKind(sheet, '2026-11-06')).toBe('workday')

    const patched = {
      ...sheet,
      overrides: { '2026-11-08': 'workday' as const, '2026-11-04': 'rest' as const },
    }
    expect(dayKind(patched, '2026-11-08')).toBe('workday')
    expect(dayKind(patched, '2026-11-04')).toBe('rest')
  })

  it('月度汇总区分工时与加班，并按截至今天算缺口', () => {
    const sheet = {
      ...emptyTimesheet(),
      entries: [
        { id: 'w1', date: '2026-11-02', start: '08:00', end: '17:30', note: '' }, // 周一 8h 工时
        { id: 'w2', date: '2026-11-08', start: '09:00', end: '18:00', note: '' }, // 周日补班 7.5h 工时
        { id: 'w3', date: '2026-11-04', start: '09:00', end: '18:00', note: '' }, // 周三法定节假日 7h 加班
      ],
      overrides: { '2026-11-08': 'workday' as const, '2026-11-04': 'rest' as const },
    }

    const stats = monthStats(sheet, 2026, 10, '2026-11-30')
    expect(stats.workMinutes).toBe(480 + 450)
    // 周三仍按星期扣 17:30–18:00，所以是 7h；周末才豁免
    expect(stats.overtimeMinutes).toBe(420)
    expect(stats.overtimeDays).toBe(1)
    expect(stats.workDays).toBe(2)
    // 11 月共 21 个工作日：周一至周五 21 天 - 11/4 + 11/8
    expect(stats.monthWorkdays).toBe(21)
    expect(stats.elapsedWorkdays).toBe(21)
    expect(stats.targetMinutes).toBe(21 * 480)
    expect(stats.gapMinutes).toBe(21 * 480 - 930)
  })

  it('当月未结束时只按已过的工作日算目标', () => {
    const sheet = emptyTimesheet()
    const stats = monthStats(sheet, 2026, 10, '2026-11-05')
    // 11/2–11/5 共 4 个工作日
    expect(stats.elapsedWorkdays).toBe(4)
    expect(stats.targetMinutes).toBe(4 * 480)
    expect(stats.gapMinutes).toBe(4 * 480)
    expect(stats.monthWorkdays).toBe(21)
  })
})
