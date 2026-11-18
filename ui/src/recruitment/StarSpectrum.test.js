import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import StarSpectrum, { spectrumRows } from './StarSpectrum.vue'

const STARS = [
  { stars: 1, count: 12, rate: 0.05 },
  { stars: 2, count: 0, rate: 0 },
  { stars: 3, count: 10, rate: 0.15 },
  { stars: 4, count: 23, rate: 0.1 },
  { stars: 5, count: 15, rate: 0.2 },
  { stars: 6, count: 12, rate: 0.5 }
]

const render = (props) => renderToString(createSSRApp({ render: () => h(StarSpectrum, props) }))

async function invoke(selected) {
  const emitted = vi.fn()
  let page
  const app = createSSRApp(
    {
      ...StarSpectrum,
      setup(innerProps, context) {
        page = StarSpectrum.setup(innerProps, { ...context, emit: emitted })
        return page
      }
    },
    { stars: STARS, selected }
  )
  await renderToString(app)
  return { page, emitted }
}

describe('星级分布', () => {
  it('固定六档并让条宽等于已记录比例，缺档不补零', () => {
    const rows = spectrumRows(STARS)
    expect(rows.map((row) => row.stars)).toEqual([6, 5, 4, 3, 2, 1])
    expect(rows.find((row) => row.stars === 6)).toMatchObject({
      count: 12,
      rate: 0.5,
      width: 0.5,
      interactive: true
    })
    expect(rows.find((row) => row.stars === 2)).toMatchObject({
      count: 0,
      width: 0,
      interactive: false
    })
    const missing = spectrumRows([{ stars: 6, count: 3, rate: 0.5 }])
    expect(missing.find((row) => row.stars === 5)).toMatchObject({ count: null, rate: null })
    expect(missing.filter((row) => row.count === null)).toHaveLength(5)
  })

  it('呈现次数与占比，并把选中档位标记为筛选状态', async () => {
    const html = await render({ stars: STARS, selected: 4 })
    expect(html).toContain('星级分布')
    expect(html).toContain('50.00%')
    expect(html).toContain('20.00%')
    expect(html).toMatch(/width:\s*50\.00%/)
    expect(html).toContain('aria-pressed="true"')
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html).toContain('4★ 筛选中')
    expect(html).toContain('记录 72 次')
    expect(html).toMatch(/class="[^"]*is-zero[^"]*"/)
  })

  it('缺档的星级写入未记录而不是 0', async () => {
    const html = await render({ stars: [{ stars: 6, count: 12, rate: 0.5 }] })
    expect(html.match(/未记录/g).length).toBeGreaterThanOrEqual(5)
    expect(html).not.toMatch(/>0<\/span>/)
  })

  it('点击已记录档位发出筛选，选中同一档发出取消，全零档不响应', async () => {
    const { page, emitted } = await invoke(5)
    const rows = page.rows.value
    page.selectRow(rows.find((row) => row.stars === 6))
    expect(emitted).toHaveBeenCalledWith('select-star', 6)
    page.selectRow(rows.find((row) => row.stars === 5))
    expect(emitted).toHaveBeenLastCalledWith('select-star', null)
    page.selectRow(rows.find((row) => row.stars === 2))
    expect(emitted).toHaveBeenCalledTimes(2)
    page.clearSelection()
    expect(emitted).toHaveBeenCalledTimes(3)
    expect(emitted).toHaveBeenLastCalledWith('select-star', null)
  })

  it('没有样本时给一句话空态', async () => {
    const html = await render({ stars: [] })
    expect(html).toContain('还没有星级样本')
    expect(html).not.toContain('aria-pressed')
  })
})
