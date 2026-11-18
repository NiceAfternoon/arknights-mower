import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import OperatorWall, { avatarFallback, operatorRows } from './OperatorWall.vue'

function buildOperators() {
  return Array.from({ length: 30 }, (_, index) => ({
    char_id: 'char_' + index,
    name: '干员' + String(index).padStart(2, '0'),
    stars: (index % 6) + 1,
    count: index + 1,
    rate: (index + 1) / 100,
    slots: [1, 2, 3, 4].map((slot) => ({ slot, count: slot === 1 ? index + 1 : 0 }))
  }))
}

const OPERATORS = buildOperators()

const render = (props) => renderToString(createSSRApp({ render: () => h(OperatorWall, props) }))

function renderExpanded(props) {
  return renderToString(
    createSSRApp(
      {
        ...OperatorWall,
        setup(innerProps, context) {
          const page = OperatorWall.setup(innerProps, context)
          page.expanded.value = true
          return page
        }
      },
      props
    )
  )
}

describe('招到的干员列表', () => {
  it('按出货次数降序，支持星级筛选与 24 位首屏上限', () => {
    const result = operatorRows(OPERATORS)
    expect(result.rows[0].name).toBe('干员29')
    expect(result.rows.at(-1).name).toBe('干员00')
    expect(result.total).toBe(30)
    expect(result.hidden).toBe(6)

    const filtered = operatorRows(OPERATORS, 6)
    expect(filtered.rows.every((row) => row.stars === 6)).toBe(true)
    expect(filtered.total).toBe(5)
    expect(operatorRows(OPERATORS, 3).total).toBe(5)
    expect(operatorRows([], null).total).toBe(0)
  })

  it('首屏只渲染前 24 位，头像、首字兜底、次数和公招位点都在卡内', async () => {
    const html = await render({ operators: OPERATORS })
    expect(html).toContain('招到的干员')
    expect(html).toContain('干员29')
    expect(html).toContain('干员06')
    expect(html).not.toContain('干员05')
    expect(html.match(/rc-wall__card/g)).toHaveLength(24)
    expect(html).toContain('/avatar/' + encodeURIComponent('干员29') + '.webp')
    expect(html).toContain('rc-avatar__fallback')
    expect((html.match(/rc-wall__slot\b/g) || []).length).toBe(96)
    expect(html).toContain('1 号位')
    expect(html).toContain('查看全部 30 位')
    expect(html).toContain('按出货次数排序')
  })

  it('展开后显示全部并可收起', async () => {
    const html = await renderExpanded({ operators: OPERATORS })
    expect(html).toContain('干员05')
    expect(html).toContain('干员00')
    expect(html).toContain('收起')
    expect(html).not.toContain('查看全部')
  })

  it('按星级筛选时只留下该星级，空筛选给一句话说明', async () => {
    const filtered = await render({ operators: OPERATORS, starFilter: 6 })
    expect(filtered).toContain('干员29')
    expect(filtered).not.toContain('干员00')
    expect(filtered).toContain('5 位 · 按出货次数排序')
    const withoutThree = OPERATORS.filter((row) => row.stars !== 3)
    const empty = await render({ operators: withoutThree, starFilter: 3 })
    expect(empty).toContain('该星级还没有出货')
    expect(empty).toContain('在星级分布中再次点击该档位可取消筛选。')
  })

  it('筛选条上的清除按钮把状态交回页面', async () => {
    const emitted = vi.fn()
    let page
    await renderToString(
      createSSRApp(
        {
          ...OperatorWall,
          setup(innerProps, context) {
            page = OperatorWall.setup(innerProps, { ...context, emit: emitted })
            return page
          }
        },
        { operators: OPERATORS, starFilter: 6 }
      )
    )
    page.clearFilter()
    expect(emitted).toHaveBeenCalledWith('clear-filter')
  })

  it('没有记录时给空态，并保留姓名首字兜底', async () => {
    const html = await render({ operators: [] })
    expect(html).toContain('还没有出货记录')
    expect(html).toContain('运行 Mower 后，每次公招出货会自动记在这里。')
    expect(operatorRows(OPERATORS, 3).total).toBe(5)
    expect(avatarFallback('Lancet-2')).toBe('L')
    expect(avatarFallback('')).toBe('?')
  })
})
