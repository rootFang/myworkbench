import { describe, expect, it } from 'vitest'
import { ORDER_STEP, nextOrder, renumber, sortByOrder, topOrder } from '../order'

describe('order', () => {
  it('空列表从 1024 起步', () => {
    expect(nextOrder([])).toBe(ORDER_STEP)
    expect(topOrder([])).toBe(ORDER_STEP)
  })

  it('追加与置顶保持 1024 间隔', () => {
    const items = [{ order: 1024 }, { order: 3072 }]
    expect(nextOrder(items)).toBe(4096)
    expect(topOrder(items)).toBe(0)
  })

  it('按 order 排序不修改原数组', () => {
    const items = [{ order: 3 }, { order: 1 }, { order: 2 }]
    expect(sortByOrder(items).map((i) => i.order)).toEqual([1, 2, 3])
    expect(items.map((i) => i.order)).toEqual([3, 1, 2])
  })

  it('renumber 按数组顺序重新编号', () => {
    const items = [{ id: 'a', order: 99 }, { id: 'b', order: 5 }]
    expect(renumber(items)).toEqual([
      { id: 'a', order: 1024 },
      { id: 'b', order: 2048 },
    ])
  })
})
