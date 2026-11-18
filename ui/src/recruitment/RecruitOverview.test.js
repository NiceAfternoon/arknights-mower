import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitOverview from './RecruitOverview.vue'
import { emptyOverview } from './overview'
import { emptyStatistics } from './statistics'

const clean = (html) => html.replace(/ data-v-\w+/g, '')

const render = (props = {}) =>
  renderToString(createSSRApp({ render: () => h(RecruitOverview, props) }))

function sampleStats() {
  const stats = emptyStatistics()
  stats.generated_at = 1793244633
  stats.coverage = { ...stats.coverage, event_count: 900, complete_tag_groups: 240 }
  stats.summary = { ...stats.summary, starts: 62, results: 72, top: 25, tag_groups: 115 }
  stats.operators = [
    { char_id: 'char_1', name: '砾', stars: 4, count: 14 },
    { char_id: 'char_2', name: '能天使', stars: 6, count: 12 },
    { char_id: 'char_3', name: '白面鸮', stars: 5, count: 12 },
    { char_id: 'char_4', name: 'Lancet-2', stars: 1, count: 12 },
    { char_id: 'char_5', name: '炎熔', stars: 3, count: 10 },
    { char_id: 'char_6', name: '古米', stars: 4, count: 9 },
    { char_id: 'char_7', name: '第七位', stars: 6, count: 1 }
  ]
  return stats
}

function sampleItem(overrides = {}) {
  const candidates = [
    { char_id: 'op_1', name: '能天使', stars: 6 },
    { char_id: 'op_2', name: '银灰', stars: 6 }
  ]
  return {
    id: 7,
    slot: 2,
    status: 'awaiting_choice',
    reason: 'manual_rare_tag',
    tag_group_id: 'group-one',
    tags: ['输出', '生存', '近战位', '远程位', '治疗'],
    observed_at: 1793102000,
    expected_star: null,
    selected_tags: null,
    duration_minutes: null,
    combinations: [
      { tags: ['输出'], stars: 6, candidates },
      { tags: ['输出', '生存'], stars: 5, candidates: [candidates[0]] },
      { tags: ['生存'], stars: 4, candidates: [candidates[1]] }
    ],
    recommended: { tags: ['输出'], stars: 6, candidates },
    status_detail: null,
    created_at: 1793102000,
    updated_at: 1793102000,
    ...overrides
  }
}

function queuedItem(overrides = {}) {
  return sampleItem({
    id: 8,
    slot: 3,
    status: 'queued',
    selected_tags: ['输出'],
    expected_star: 6,
    duration_minutes: 540,
    ...overrides
  })
}

function sampleManual(items = []) {
  return { generated_at: 1793102400, items }
}

describe('公招总览展示', () => {
  it('渲染干员获取排行与三个大数字，最多六位干员', async () => {
    const html = clean(
      await render({ overview: emptyOverview(), stats: sampleStats(), manual: sampleManual() })
    )
    expect(html).not.toContain('TOP OPERATORS')
    expect(html).toContain('干员获取排行')
    expect(html).toContain('按记录出货次数排序的干员')
    expect(html).toContain('查看招募结果')
    expect(html).toMatch(/haul__number-value[^>]*>62</)
    expect(html).toMatch(/haul__number-value[^>]*>72</)
    expect(html).toMatch(/haul__number-value[^>]*>25</)
    expect(html).toContain('已确认开招')
    expect(html).toContain('已收取干员')
    expect(html).toContain('高资次数')
    expect(html).toContain('砾')
    expect(html).toContain('能天使')
    expect(html).toContain('古米')
    expect(html).not.toContain('第七位')
    expect(html).toContain('×14')
    expect(html).toContain('★★★★')
    expect(html).toContain('/avatar/')
    expect(html).toContain('全部历史 · 全部公招位 · 比例按当前范围内的公招记录计算')
    expect(html).not.toMatch(/undefined|NaN/)
    expect(html).not.toContain('RECRUIT')
  })

  it('有手动待处理时渲染工作台，等待执行记录渲染紧凑条', async () => {
    const html = clean(
      await render({
        overview: emptyOverview(),
        stats: sampleStats(),
        manual: sampleManual([sampleItem(), queuedItem()])
      })
    )
    expect(html).toContain('选择公招标签')
    expect(html).toContain('交给 Mower 执行')
    expect(html).toContain('等待执行')
    expect(html).toContain('跳过本次')
    expect((html.match(/选择公招标签/g) || []).length).toBe(1)
  })

  it('没有手动待处理时不渲染工作台', async () => {
    const empty = clean(await render({ stats: sampleStats(), manual: sampleManual() }))
    expect(empty).not.toContain('稀有标签')
    const missing = clean(await render({ stats: sampleStats(), manual: {} }))
    expect(missing).not.toContain('稀有标签')
    expect(missing).not.toMatch(/undefined|NaN/)
  })

  it('无观察时保留公招位未知占位，不出现 NaN 或整屏破折号', async () => {
    const html = clean(await render({ overview: emptyOverview(), manual: sampleManual() }))
    expect(html.match(/运行公招后显示状态/g) || []).toHaveLength(4)
    expect(html.match(/运行公招后显示标签/g) || []).toHaveLength(4)
    expect(html.match(/最近获得的干员未记录/g) || []).toHaveLength(4)
    expect(html).toContain('1 号公招位')
    expect(html).toContain('4 号公招位')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('统计为空时不伪造零，数字显示破折号与空态', async () => {
    const stats = emptyStatistics()
    stats.generated_at = 1793244633
    const html = clean(await render({ overview: emptyOverview(), stats, manual: sampleManual() }))
    expect(html.match(/haul__number-value[^>]*>—</g) || []).toHaveLength(3)
    expect(html).not.toMatch(/haul__number-value[^>]*>0</)
    expect(html).toContain('还没有出货记录')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('缺少 stats 或 overview 时不抛错并保留空态', async () => {
    const html = clean(await render({}))
    expect(html).toContain('1 号公招位')
    expect(html.match(/运行公招后显示状态/g) || []).toHaveLength(4)
    expect(html.match(/haul__number-value[^>]*>—</g) || []).toHaveLength(3)
    expect(html).not.toMatch(/undefined|NaN/)
  })
})

/* ── 交互：SSR 渲染时捕获组件实例，直接调用模板绑定的处理函数 ── */

function renderInteractive(props) {
  const events = { switchView: [], choose: [], cancel: [] }
  const instances = {}
  const app = createSSRApp({
    render: () =>
      h(RecruitOverview, {
        ...props,
        onSwitchView: (view) => events.switchView.push(view),
        onChooseManual: (payload) => events.choose.push(payload),
        onCancelManual: (id) => events.cancel.push(id)
      })
  })
  app.mixin({
    beforeCreate() {
      const name = this.$options.__name || this.$options.name
      if (name) instances[name] = this
    }
  })
  return { app, events, instances, html: renderToString(app) }
}

async function renderWithInstances(props) {
  const harness = renderInteractive(props)
  const html = clean(await harness.html)
  return { ...harness, html }
}

describe('公招总览交互', () => {
  it('点击干员头像与查看招募结果都切到招募结果视图', async () => {
    const { html, instances, events } = await renderWithInstances({
      overview: emptyOverview(),
      stats: sampleStats(),
      manual: sampleManual()
    })
    expect(html).toContain('查看招募结果')
    expect(html).toContain('查看招募结果 →')
    expect(html).toContain('haul__link')
    expect(html).toContain('砾，14 次，查看招募结果')
    // 头像与「查看招募结果」绑定同一个处理函数，调用即验证两条入口的 switch-view 行为。
    instances.RecruitOverview.$.setupState.switchToResults()
    instances.RecruitOverview.$.setupState.switchToResults()
    expect(events.switchView).toEqual(['results', 'results'])
  })

  it('工作台提交与忽略透传为 choose-manual / cancel-manual', async () => {
    const item = sampleItem()
    const { instances, events } = await renderWithInstances({
      overview: emptyOverview(),
      stats: sampleStats(),
      manual: sampleManual([item])
    })
    const manual = instances.RecruitManualPanel.$.setupState
    manual.submit(item)
    expect(events.choose).toEqual([{ id: 7, tags: ['输出'] }])
    manual.cancel(item)
    expect(events.cancel).toEqual([7])
  })

  it('切换标签后提交，透传当前选中的 标签组合', async () => {
    const item = sampleItem()
    const { instances, events } = await renderWithInstances({
      overview: emptyOverview(),
      stats: sampleStats(),
      manual: sampleManual([item])
    })
    const manual = instances.RecruitManualPanel.$.setupState
    manual.toggleTag(item, '生存')
    manual.submit(item)
    expect(events.choose).toEqual([{ id: 7, tags: ['输出', '生存'] }])
  })

  it('等待执行紧凑条的跳过本次透传 cancel-manual', async () => {
    const item = queuedItem()
    const { instances, events } = await renderWithInstances({
      overview: emptyOverview(),
      stats: sampleStats(),
      manual: sampleManual([item])
    })
    instances.RecruitManualPanel.$.setupState.cancel(item)
    expect(events.cancel).toEqual([8])
  })
})
