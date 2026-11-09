import { nanoid } from 'nanoid'

/** 生成带前缀的短 ID，方便在数据文件里肉眼区分实体。 */
export function uid(prefix: string): string {
  return `${prefix}_${nanoid(10)}`
}
