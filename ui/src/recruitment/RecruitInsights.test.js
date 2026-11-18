import { createSSRApp, effectScope, nextTick, reactive, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import RecruitInsights from './RecruitInsights.vue'
import { emptyStatistics } from './statistics'

vi.mock('vue-echarts', () => ({ default: { render: () => null } }))

function tagRow(tag, extra = {}) {
  return {
    tag,
    count: 10,
    selected_count: 0,
    suspected_dropped_count: 0,
    drop_exposures: 0,
    source_counts: {},
    last_seen_at: 1793102400,
    rate: 0.3,
    groups_since_last: 0,
    average_interval: 2.5,
    max_dry_groups: 4,
    suspected_drop_rate: null,
    slots: [1, 2, 3, 4].map((slot) => ({
      slot,
      samples: 25,
      count: 5,
      rate: 0.2,
      last_seen_at: 1793102400
    })),
    ...extra
  }
}

function rareRow(tag, extra = {}) {
  return {
    tag,
    count: 3,
    selected_count: 0,
    suspected_dropped_count: 0,
    drop_exposures: 0,
    source_counts: {},
    last_seen_at: 1793102400,
    rate: 0.03,
    groups_since_last: 2,
    average_interval: 8.5,
    max_dry_groups: 12,
    suspected_drop_rate: null,
    records: [
      {
        slot: 2,
        occurred_at: 1793102400,
        tag_group_id: 'group-a',
        tags: ['高级资深干员', '资深干员', '近战位', '输出', '生存'],
        calculation_known: true,
        selected_tags: ['高级资深干员', '资深干员'],
        result: {
          char_id: 'char_1028_texas2',
          name: '缄默德克萨斯',
          stars: 6,
          observed_at: 1793102500
        }
      },
      {
        slot: 4,
        occurred_at: 1793000000,
        tag_group_id: 'group-b',
        tags: ['高级资深干员', '支援机械', '远程位', '输出', '支援'],
        calculation_known: true,
        selected_tags: null,
        result: null
      },
      {
        slot: 1,
        occurred_at: 1792900000,
        tag_group_id: 'group-c',
        tags: ['高级资深干员', '资深干员', '近战位', '输出', '生存'],
        calculation_known: true,
        selected_tags: null,
        result: null
      }
    ],
    ...extra
  }
}

function makeStats({ withTop = true } = {}) {
  const stats = emptyStatistics()
  stats.generated_at = 1793102400
  stats.coverage.tag_groups = 115
  stats.coverage.complete_tag_groups = 100
  stats.summary.tag_groups = 115
  stats.summary.complete_tag_groups = 100
  stats.summary.results = 60
  stats.tags = [
    tagRow('近战位', { count: 90, rate: 0.9, last_seen_at: 1793102400 }),
    tagRow('输出', { count: 60, rate: 0.6, last_seen_at: 1793102300 }),
    tagRow('远程位', { count: 10, rate: 0.1, last_seen_at: 1793000000 }),
    tagRow('生存', { count: 0, rate: 0, last_seen_at: null, average_interval: null }),
    tagRow('快速复活', { count: 2, rate: 0.02, drop_exposures: 4, suspected_drop_rate: 0.25 })
  ]
  if (withTop) {
    stats.tags.push(tagRow('高级资深干员', { count: 3, rate: 0.03 }))
    stats.rare = [
      rareRow('高级资深干员'),
      rareRow('资深干员', { count: 1, rate: 0.01, average_interval: null, records: [] }),
      rareRow('支援机械', {
        count: 0,
        rate: 0,
        last_seen_at: null,
        groups_since_last: null,
        average_interval: null,
        max_dry_groups: 100,
        records: []
      })
    ]
  } else {
    stats.rare = []
  }
  stats.pairs = [
    {
      tags: ['近战位', '输出'],
      count: 66,
      rate: 0.57,
      conditional_left_rate: 1,
      conditional_right_rate: 0.64
    },
    {
      tags: ['近战位', '生存'],
      count: 12,
      rate: 0.1,
      conditional_left_rate: 0.12,
      conditional_right_rate: 0.5
    },
    {
      tags: ['输出', '生存'],
      count: 5,
      rate: 0.04,
      conditional_left_rate: 0.08,
      conditional_right_rate: 0.08
    },
    {
      tags: ['近战位', '快速复活'],
      count: 2,
      rate: 0.01,
      conditional_left_rate: 0.02,
      conditional_right_rate: null
    }
  ]
  stats.refresh = {
    ...stats.refresh,
    confirmed: 28,
    paired: 28,
    unpaired: 2,
    improved: 20,
    equal: 8,
    decreased: 0,
    four_plus_after: 20,
    five_plus_after: 12,
    after_guarantee_samples: 28,
    refreshes_per_four_plus: 1.4,
    four_plus_after_rate: 0.714285,
    five_plus_after_rate: 0.428571,
    improved_rate: 0.714285
  }
  stats.daily = {
    timezone: 'Asia/Shanghai',
    days: [
      {
        date: '2026-10-27',
        tag_groups: 4,
        starts: 3,
        results: 2,
        refreshes: 1,
        top: 0,
        senior: 1,
        four_plus_groups: 2
      },
      {
        date: '2026-10-28',
        tag_groups: 5,
        starts: 2,
        results: 3,
        refreshes: 0,
        top: 2,
        senior: 0,
        four_plus_groups: 1
      },
      {
        date: '2026-10-29',
        tag_groups: 3,
        starts: 1,
        results: 0,
        refreshes: 2,
        top: 0,
        senior: 0,
        four_plus_groups: 0
      }
    ],
    truncated: false
  }
  return stats
}

function mount(testProps, act) {
  let page
  const emitted = []
  const Root = {
    ...RecruitInsights,
    props: RecruitInsights.props,
    setup(props, context) {
      page = RecruitInsights.setup(props, {
        attrs: context.attrs,
        slots: context.slots,
        expose: () => {},
        emit: (...args) => emitted.push(args)
      })
      act?.(page)
      return page
    }
  }
  return { app: createSSRApp(Root, testProps), page: () => page, emitted }
}

async function render(testProps, act) {
  const mounted = mount(testProps, act)
  return { html: await renderToString(mounted.app), ...mounted }
}

const baseProps = { loading: false, error: '', theme: 'light', scope: '全部历史 · 全部公招位' }

describe('公招标签统计视图', () => {
  it('组合稀有标签、标签分布与详情、每日统计和刷新结果', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats() })
    expect(html).toContain('标签统计')
    expect(html).toContain('稀有标签')
    expect(html).toContain('高级资深干员')
    expect(html).toContain('资深干员')
    expect(html).toContain('支援机械')
    expect(html.match(/样本 100 组/g)).toHaveLength(1)
    expect(html).toMatch(/<summary[^>]*>出现间隔与最近记录<\/summary>/)
    expect(html).toContain('距上次出现')
    expect(html).toContain('平均间隔')
    expect(html).toContain('最长连续未出现')
    expect(html).toContain('出货 缄默德克萨斯')
    expect(html).toContain('+2')
    expect(html).toContain('查看全部')
    expect(html).toContain('标签分布')
    expect(html).toContain('出现率')
    expect(html).toContain('次数')
    expect(html).toContain('选中')
    expect(html).toContain('最近')
    expect(html).toContain('零样本')
    expect(html).toContain('标签详情')
    expect(html).toContain('各公招位出现率')
    expect(html).toContain('每日统计')
    expect(html).toContain('aria-label="每日公招走势')
    expect(html).toContain('刷新结果')
    expect(html).toContain('保底变化按同时记录了刷新前后标签的次数计算')
    expect(html).toContain('次可比较前后保底')
    expect(html).toContain('71.43%')
  })

  it('默认展示高资详情，不再出现空引导面板', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats() })
    expect(html).not.toContain('点选左侧一个标签')
    expect(html).toContain('>高级资深干员<')
    expect(html).toMatch(/is-selected/)
    expect(html).toContain('平均间隔')
    expect(html).toContain('疑似掉标签')
  })

  it('没有高资时默认展示出现次数最多的 tag', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats({ withTop: false }) })
    expect(html).toContain('>近战位<')
    expect(html.match(/is-selected/g)?.length).toBe(1)
    expect(html).toContain('经常一起出现的标签')
    expect(html).toContain('66 次')
  })

  it('点击其他标签后切换详情，并保留唯一选中项', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats() }, (page) =>
      page.selectTag('输出')
    )
    expect(html).toMatch(/is-selected/)
    expect(html).toContain('66 次')
    expect(html).toContain('100.00%')
    expect(html).toContain('64.00%')
    expect(html).toContain('2 号')
  })

  it('再次点击同一个标签 不会退回空面板', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats() }, (page) => {
      page.selectTag('输出')
      page.selectTag('输出')
    })
    expect(html).not.toContain('点选左侧一个标签')
    expect(html).toContain('经常一起出现的标签')
  })

  it('统计范围变化后，详情切换到当前范围内的标签', async () => {
    const props = reactive({ ...baseProps, stats: makeStats() })
    const scope = effectScope()
    const app = createSSRApp({})
    app.provide(ssrContextKey, { modules: new Set() })
    try {
      const page = scope.run(() =>
        app.runWithContext(() => RecruitInsights.setup(props, { expose() {}, emit() {} }))
      )
      expect(page.selectedTag.value).toBe('高级资深干员')
      props.stats = makeStats({ withTop: false })
      await nextTick()
      expect(page.selectedTag.value).toBe('近战位')
      page.selectTag('输出')
      props.stats = makeStats({ withTop: false })
      await nextTick()
      expect(page.selectedTag.value).toBe('输出')
    } finally {
      scope.stop()
    }
  })

  it('「查看全部」请求切到记录视图', async () => {
    const { page, emitted } = await render({ ...baseProps, stats: makeStats() })
    page().openRecords()
    expect(emitted).toEqual([['switch-view', 'records']])
  })

  it('加载时显示骨架屏而不是空态', async () => {
    const { html } = await render({ ...baseProps, stats: emptyStatistics(), loading: true })
    expect(html).toContain('rc-skeleton')
    expect(html).not.toContain('还没有标签记录')
  })

  it('没有任何记录时只给一句空态，不展示假零', async () => {
    const { html } = await render({ ...baseProps, stats: emptyStatistics(), scope: '' })
    expect(html).toContain('还没有标签记录')
    expect(html).not.toContain('0.00%')
    expect(html).not.toContain('稀有标签')
    expect(html).not.toContain('id="refresh-panel-title"')
  })

  it('读取失败时显示错误条，旧数据仍然可见', async () => {
    const { html } = await render({
      ...baseProps,
      stats: makeStats(),
      error: '公招统计读取失败，请重试'
    })
    expect(html).toContain('role="alert"')
    expect(html).toContain('公招统计读取失败，请重试')
    expect(html).toContain('稀有标签')
  })

  it('首次读取失败且没有数据时明确说明统计暂不可用', async () => {
    const { html } = await render({
      ...baseProps,
      stats: emptyStatistics(),
      error: '公招统计读取失败，请重试'
    })
    expect(html).toContain('公招统计读取失败，请重试')
    expect(html).toContain('统计暂不可用')
    expect(html).not.toContain('还没有标签记录')
  })

  it('仅有办公室记录时也显示恢复统计，公招位筛选不缩小其范围', async () => {
    const stats = emptyStatistics()
    stats.filters = { start: 1793000000, end: 1793102400, slot: 3 }
    stats.office = {
      latest: {
        available: 0,
        capacity: 3,
        observed_at: 1793102400,
        remaining_seconds: 19063,
        progress_percent: 44,
        source: 'office'
      },
      recovered_count: 2,
      estimated_full_seconds: 3600,
      estimated_missed_refreshes: 0.1
    }
    const { html } = await render({ ...baseProps, stats, scope: '近 7 天 · 3 号公招位' })
    expect(html).toContain('公招刷新次数')
    expect(html).toContain('44%')
    expect(html).toContain('当前统计时间段 · 全部公招位')
    expect(html).toContain('全部公招位共用')
  })
})
