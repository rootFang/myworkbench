import { describe, expect, it } from 'vitest'
import { buildXlsx, buildXlsxGrid, crc32, __internals, XLSX_STYLE } from '../xlsx'

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe('xlsx 生成', () => {
  it('生成合法的 ZIP 头和两个工作表', () => {
    const bytes = buildXlsx([
      {
        name: '遗留问题',
        rows: [
          ['问题描述', '责任人'],
          ['导出 CSV 乱码', '刘庆国'],
        ],
        widths: [30, 12],
      },
      { name: '统计', rows: [['指标', '数值'], ['问题总数', 3]] },
    ])
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    expect(bytes[2]).toBe(0x03)
    expect(bytes[3]).toBe(0x04)
    const text = decode(bytes)
    expect(text).toContain('xl/worksheets/sheet1.xml')
    expect(text).toContain('xl/worksheets/sheet2.xml')
    expect(text).toContain('导出 CSV 乱码')
    expect(text).toContain('问题总数')
  })

  it('转义 XML 特殊字符并保留中文', () => {
    const bytes = buildXlsx([
      { name: '表', rows: [['描述'], ['A&B <x> "y"']] },
    ])
    const text = decode(bytes)
    expect(text).toContain('A&amp;B &lt;x&gt; &quot;y&quot;')
    expect(text).toContain('描述')
  })

  it('列名支持超过 Z', () => {
    expect(__internals.columnName(0)).toBe('A')
    expect(__internals.columnName(25)).toBe('Z')
    expect(__internals.columnName(26)).toBe('AA')
    expect(__internals.columnName(51)).toBe('AZ')
  })

  it('工作表名过滤非法字符并截断', () => {
    expect(__internals.sanitizeSheetName('a/b:c*?', 0)).toBe('a b c')
    expect(__internals.sanitizeSheetName('x'.repeat(40), 0)).toHaveLength(31)
  })

  it('crc32 校验值正确', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('grid 模式支持样式和横向合并单元格', () => {
    const bytes = buildXlsxGrid([
      {
        name: '周报',
        grid: [
          [{ value: '标题', style: XLSX_STYLE.title, span: 3 }, { value: '尾部', style: XLSX_STYLE.bodyBorder }],
          [
            { value: 'A', style: XLSX_STYLE.section, span: 2 },
            { value: 'B', style: XLSX_STYLE.red },
            { value: 'C', style: XLSX_STYLE.bodyBorder },
          ],
        ],
        widths: [20, 20, 20, 20],
        rowHeights: [30, 24],
      },
    ])
    const text = decode(bytes)
    expect(text).toContain('<mergeCells count="2">')
    expect(text).toContain('<mergeCell ref="A1:C1"/>')
    expect(text).toContain('<mergeCell ref="A2:B2"/>')
    expect(text).toContain('<row r="1" ht="30" customHeight="1">')
    expect(text).toContain('标题')
  })
})
