export const ORDER_STEP = 1024

export function sortByOrder<T extends { order: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.order - b.order)
}

export function nextOrder(items: { order: number }[]): number {
  if (items.length === 0) return ORDER_STEP
  return Math.max(...items.map((i) => i.order)) + ORDER_STEP
}

export function topOrder(items: { order: number }[]): number {
  if (items.length === 0) return ORDER_STEP
  return Math.min(...items.map((i) => i.order)) - ORDER_STEP
}

/** 按数组顺序重排为 1024 的整数倍。 */
export function renumber<T extends { order: number }>(items: T[]): T[] {
  return items.map((item, index) => ({ ...item, order: ORDER_STEP * (index + 1) }))
}
