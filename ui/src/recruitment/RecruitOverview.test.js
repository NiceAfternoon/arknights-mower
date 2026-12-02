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
  stats.summary = {
    ...stats.summary,
    starts: 62,
    results: 72,
    top: 25,
    senior: 20,
    tag_groups: 115
  }
  stats.rewards = {
    account_bound: true,
    certificates: {
      yellow: { min: 226, max: 304 },
      green: { min: 686, max: 752 }
    }
  }
  stats.operators = [
    { char_id: 'char_1', name: '砾', stars: 4, count: 14 },
    { char_id: 'char_2', name: '能天使', stars: 6, count: 12 },
    { char_id: 'char_3', name: '白面鸮', stars: 5, count: 12 },
    { char_id: 'char_4', name: 'Lancet-2', stars: 1, count: 12 },
    { char_id: 'char_5', name: '炎熔', stars: 3, count: 10 },
    { char_id: 'char_6', name: '古米', stars: 4, count: 9 },
    { char_id: 'char_7', name: '德克萨斯', stars: 5, count: 6 },
    { char_id: 'char_8', name: '塞雷娅', stars: 6, count: 4 },
    { char_id: 'char_9', name: '第九位', stars: 6, count: 1 }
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

describe('公招总览', () => {
  it('先展示累计聘用和次数最高的三名干员，再展示公招位和基建明细', async () => {
    const html = clean(
      await render({ overview: emptyOverview(), stats: sampleStats(), manual: sampleManual() })
    )
    expect(html).toContain('累计聘用</h2>')
    expect(html).toContain('>72</strong>')
    expect(html).toContain('已确认开招')
    expect(html).toContain('高级资深干员标签')
    expect(html).toContain('资深干员标签')
    expect(html.indexOf('id="recruit-haul-heading"')).toBeLessThan(
      html.indexOf('id="recruit-slots-heading"')
    )
    const ranking = html.split('<ol class="rank-list">')[1].split('</ol>')[0]
    expect(ranking.match(/<li>/g)).toHaveLength(3)
    expect(ranking.indexOf('砾')).toBeLessThan(ranking.indexOf('能天使'))
    expect(ranking.indexOf('能天使')).toBeLessThan(ranking.indexOf('白面鸮'))
    expect(ranking).toContain('14 次')
    expect(html).toContain('查看招募结果')
    expect(html).toContain('<summary><span>基建公招进驻')
    expect(html).toContain('<summary><span>支援机械潜能')
    expect(html).toContain('Lancet-2')
    expect(html).toContain('PhonoR-0')
    expect(html).toContain('CONFESS-47')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('有待选标签时直接显示选择区，处理入口位于基建明细之前', async () => {
    const active = clean(
      await render({
        overview: emptyOverview(),
        stats: sampleStats(),
        manual: sampleManual([sampleItem(), queuedItem()])
      })
    )
    expect(active).toContain('id="recruit-manual-workspace"')
    expect(active.indexOf('id="recruit-manual-workspace"')).toBeLessThan(
      active.indexOf('基建公招进驻')
    )
    expect(active).toContain('选择公招标签')
    expect(active).toContain('交给 Mower 执行')
    expect(active).toContain('等待执行')

    const idle = clean(await render({ stats: sampleStats(), manual: sampleManual() }))
    expect(idle).not.toContain('id="recruit-manual-workspace"')
  })

  it('统计为空或缺省时不伪造零，显示破折号与引导说明', async () => {
    const stats = emptyStatistics()
    stats.generated_at = 1793244633
    const html = clean(await render({ overview: emptyOverview(), stats, manual: sampleManual() }))
    expect(html).toContain('<strong class="rc-num">—</strong>')
    expect(html).toContain('暂无聘用记录')
    expect(html).not.toMatch(/undefined|NaN/)
  })
})

function renderInteractive(props) {
  const events = { switchView: [], choose: [], cancel: [], calculator: [] }
  const instances = {}
  const app = createSSRApp({
    render: () =>
      h(RecruitOverview, {
        ...props,
        onSwitchView: (view) => events.switchView.push(view),
        onChooseManual: (payload) => events.choose.push(payload),
        onCancelManual: (id) => events.cancel.push(id),
        onOpenCalculator: (tags) => events.calculator.push(tags)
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

describe('公招总览交互透传', () => {
  it('聘用排行的入口打开招募结果', async () => {
    const { instances, events } = await renderWithInstances({
      overview: emptyOverview(),
      stats: sampleStats(),
      manual: sampleManual()
    })
    instances.RecruitOverview.$.setupState.switchToResults()
    expect(events.switchView).toEqual(['results'])
  })

  it('手动决策台切换标签、提交与跳过透传 choose-manual / cancel-manual', async () => {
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
    manual.cancel(item)
    expect(events.cancel).toEqual([7])
  })
})
