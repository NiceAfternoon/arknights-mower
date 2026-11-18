import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import TagField from './TagField.vue'

const TAGS = [
  { tag: '高级资深干员', count: 2, selected_count: 1, rate: 0.04, last_seen_at: 1793000000 },
  { tag: '支援机械', count: 0, selected_count: 0, rate: 0, last_seen_at: null },
  { tag: '近战位', count: 40, selected_count: 5, rate: 0.8, last_seen_at: 1793102400 },
  { tag: '远程位', count: 10, selected_count: 0, rate: 0.2, last_seen_at: 1793000000 },
  { tag: '输出', count: 30, selected_count: 9, rate: 0.6, last_seen_at: 1793102300 },
  { tag: '治疗', count: 2, selected_count: 7, rate: 0.5, last_seen_at: null },
  { tag: '减速', count: 25, selected_count: 8, rate: 0.1, last_seen_at: 1793300000 },
  { tag: '生存', count: 0, selected_count: 0, rate: 0, last_seen_at: null }
]

function mount(testProps, act) {
  let page
  const emitted = []
  const Root = {
    ...TagField,
    props: TagField.props,
    setup(props, context) {
      page = TagField.setup(props, {
        attrs: context.attrs,
        slots: context.slots,
        expose: () => {},
        emit: (...args) => emitted.push(args)
      })
      act?.(page)
      return page
    }
  }
  return {
    app: createSSRApp(Root, testProps),
    page: () => page,
    emitted
  }
}

async function render(testProps, act) {
  const mounted = mount(testProps, act)
  return { html: await renderToString(mounted.app), ...mounted }
}

describe('标签分布', () => {
  it('按分类分组展示有样本的 tag，稀有组始终显示零样本', async () => {
    const { html } = await render({ tags: TAGS, selected: null, samples: 50 })
    expect(html).toContain('标签分布')
    expect(html).toContain('样本 50 组')
    expect(html.indexOf('资质')).toBeLessThan(html.indexOf('职业'))
    expect(html.indexOf('职业')).toBeLessThan(html.indexOf('位置'))
    expect(html.indexOf('位置')).toBeLessThan(html.indexOf('能力'))
    for (const row of ['高级资深干员', '支援机械', '近战位', '远程位', '输出', '治疗', '减速']) {
      expect(html).toContain(row)
    }
    expect(html).toMatch(/<span[^>]*>40<\/span>/)
    expect(html).toContain('80.00%')
    expect(html).toContain('0.00%')
    expect(html).toMatch(/width:100%/)
    expect(html).toMatch(/width:75%/)
    expect(html.match(/aria-pressed="false"/g)?.length).toBeGreaterThan(5)
    expect(html).toMatch(/is-zero/)
  })

  it('组内有样本的 tag 按出现率排序，排序开关可切换', async () => {
    const { html: rateHtml } = await render({ tags: TAGS, selected: null, samples: 50 })
    expect(rateHtml.indexOf('输出')).toBeLessThan(rateHtml.indexOf('治疗'))
    expect(rateHtml.indexOf('治疗')).toBeLessThan(rateHtml.indexOf('减速'))

    const { html: countHtml } = await render(
      { tags: TAGS, selected: null, samples: 50 },
      (page) => {
        page.sort.value = 'count'
      }
    )
    expect(countHtml).toMatch(/aria-pressed="true"[^>]*>\s*次数/)
    expect(countHtml.indexOf('输出')).toBeLessThan(countHtml.indexOf('减速'))
    expect(countHtml.indexOf('减速')).toBeLessThan(countHtml.indexOf('治疗'))

    const { html: selectedHtml } = await render(
      { tags: TAGS, selected: null, samples: 50 },
      (page) => {
        page.sort.value = 'selected'
      }
    )
    expect(selectedHtml).toMatch(/aria-pressed="true"[^>]*>\s*选中/)
    expect(selectedHtml.indexOf('输出')).toBeLessThan(selectedHtml.indexOf('减速'))
    expect(selectedHtml.indexOf('减速')).toBeLessThan(selectedHtml.indexOf('治疗'))

    const { html: recentHtml } = await render(
      { tags: TAGS, selected: null, samples: 50 },
      (page) => {
        page.sort.value = 'recent'
      }
    )
    expect(recentHtml).toMatch(/aria-pressed="true"[^>]*>\s*最近/)
    expect(recentHtml.indexOf('减速')).toBeLessThan(recentHtml.indexOf('输出'))
    expect(recentHtml.indexOf('输出')).toBeLessThan(recentHtml.indexOf('治疗'))
  })

  it('零样本 tag 默认收起，展开后弱化展示', async () => {
    const { html } = await render({ tags: TAGS, selected: null, samples: 50 })
    expect(html).toContain('零样本')
    expect(html).not.toContain('>生存<')

    const { html: expanded } = await render({ tags: TAGS, selected: null, samples: 50 }, (page) =>
      page.toggleZero('ability')
    )
    expect(expanded).toContain('>生存<')
    expect(expanded).toMatch(/is-zero/)
    expect(expanded).toMatch(/aria-expanded="true"/)
  })

  it('选中的 tag 只有一枚并保持 aria-pressed', async () => {
    const { html } = await render({ tags: TAGS, selected: '近战位', samples: 50 })
    expect(html.match(/is-selected/g)?.length).toBe(1)
    expect(html).toContain('aria-pressed="true"')
  })

  it('点击票签向上抛出 tag 名', async () => {
    const { page, emitted } = await render({ tags: TAGS, selected: null, samples: 50 })
    page().select('输出')
    expect(emitted).toEqual([['select', '输出']])
  })

  it('缺少统计行的 tag 用破折号表达未知，不虚构 0', async () => {
    const { html } = await render({
      tags: [TAGS.find((row) => row.tag === '近战位')],
      selected: null,
      samples: 10
    })
    expect(html).toContain('高级资深干员')
    expect(html).toContain('—')
    expect(html).not.toContain('>输出<')
    expect(html).not.toContain('还没有标签记录')
  })

  it('完全没有记录时只给一句空态', async () => {
    const { html } = await render({ tags: [], selected: null, samples: 0 })
    expect(html).toContain('还没有标签记录')
    expect(html).toContain('样本未记录')
    expect(html).not.toContain('is-selected')
  })
})
