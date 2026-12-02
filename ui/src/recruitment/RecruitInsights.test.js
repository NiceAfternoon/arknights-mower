import { createSSRApp, effectScope, nextTick, reactive, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitInsights from './RecruitInsights.vue'
import { emptyStatistics } from './statistics'

function tagRow(tag, extra = {}) {
  return {
    tag,
    count: 10,
    selected_count: 3,
    suspected_dropped_count: 0,
    drop_exposures: 0,
    source_counts: { first_seen: 2, after_collection: 5, after_refresh: 3 },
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
    selected_count: 2,
    suspected_dropped_count: 0,
    drop_exposures: 2,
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
        observed_at: 1793102400,
        tag_group_id: 'group-a',
        tags: ['高级资深干员', '资深干员', '近战位', '输出', '生存'],
        calculation_known: true,
        selected_tags: ['高级资深干员', '资深干员'],
        result: {
          char_id: 'char_1028_texas2',
          name: '银灰',
          stars: 6,
          observed_at: 1793102500
        }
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
    tagRow('近战位', { count: 90, rate: 0.9 }),
    tagRow('输出', { count: 60, rate: 0.6 }),
    tagRow('远程位', { count: 10, rate: 0.1 }),
    tagRow('生存', { count: 0, rate: 0, last_seen_at: null, average_interval: null }),
    tagRow('快速复活', {
      count: 2,
      rate: 0.02,
      suspected_dropped_count: 1,
      drop_exposures: 4,
      suspected_drop_rate: 0.25
    })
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
    top_after: 2,
    after_guarantee_samples: 28,
    four_plus_after_rate: 0.714285,
    improved_rate: 0.714285
  }
  stats.daily = {
    timezone: 'Asia/Shanghai',
    days: [
      { date: '2026-10-27', tag_groups: 4, starts: 3, results: 2, top: 0, senior: 1 },
      { date: '2026-10-28', tag_groups: 5, starts: 2, results: 3, top: 2, senior: 0 }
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

const baseProps = { loading: false, error: '', scope: '全部历史 · 全部公招位' }

describe('公招词条与刷新统计视图', () => {
  it('先显示标签的出现次数与详情，再显示稀有标签、每日开招和刷新统计', async () => {
    const { html } = await render({ ...baseProps, stats: makeStats() })
    expect(html.indexOf('标签出现频率')).toBeLessThan(html.indexOf('id="ins-rare-title"'))
    expect(html).toContain('高级资深干员')
    expect(html).toContain('资深干员')
    expect(html).toContain('支援机械')
    expect(html).toContain('距上次出现')
    expect(html).toContain('平均间隔')
    expect(html).toContain('最长未出现')
    expect(html).toContain('银灰')

    expect(html).toContain('标签出现频率')
    expect(html).toContain('100 组完整标签')
    expect(html).toContain('选中后开招')
    expect(html).toContain('各公招位出现情况')
    expect(html).toContain('同组出现的标签')
    expect(html).toContain('每日开招与聘用')
    expect(html).toContain('标签刷新与恢复')
    expect(html).toContain('71.43%')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('按开招与聘用次数缩放每日柱形，零次保持零高度', async () => {
    const stats = makeStats()
    stats.daily.days.push({ date: '2026-10-29', starts: 0, results: 0, tag_groups: 100 })
    const { page } = await render({ ...baseProps, stats })
    expect(page().dailyBars.value.map((day) => [day.startsHeight, day.resultsHeight])).toEqual([
      [100, (2 / 3) * 100],
      [(2 / 3) * 100, 100],
      [0, 0]
    ])
  })

  it('默认选中高级资深干员；无高资时选中出现最多的词条，点击切换且重复点击不置空', async () => {
    const withTop = await render({ ...baseProps, stats: makeStats() })
    expect(withTop.page().selectedTag.value).toBe('高级资深干员')

    const withoutTop = await render({ ...baseProps, stats: makeStats({ withTop: false }) })
    expect(withoutTop.page().selectedTag.value).toBe('近战位')
    expect(withoutTop.html).toContain('同组 66 次')

    const switched = await render({ ...baseProps, stats: makeStats() }, (page) => {
      page.selectTag('输出')
      page.selectTag('输出')
    })
    expect(switched.page().selectedTag.value).toBe('输出')
    expect(switched.html).toContain('同出率 64.00%')
  })

  it('统计范围切换时自动更新选中词条，查看观测记录按钮触发 switch-view', async () => {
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

    const { page, emitted } = await render({ ...baseProps, stats: makeStats() })
    page().openRecords()
    expect(emitted).toEqual([['switch-view', 'records']])
  })

  it('覆盖加载骨架屏、无记录空态、首次失败说明、旧数据保留以及仅办公室恢复统计场景', async () => {
    const skeleton = await render({ ...baseProps, stats: emptyStatistics(), loading: true })
    expect(skeleton.html).toContain('rc-skeleton')
    expect(skeleton.html).not.toContain('还没有标签统计记录')

    const empty = await render({ ...baseProps, stats: emptyStatistics(), scope: '' })
    expect(empty.html).toContain('还没有标签统计记录')
    expect(empty.html).not.toContain('0.00%')

    const firstError = await render({
      ...baseProps,
      stats: emptyStatistics(),
      error: '公招统计读取失败，请重试'
    })
    expect(firstError.html).toContain('公招统计读取失败，请重试')
    expect(firstError.html).toContain('统计暂不可用')

    const stale = await render({
      ...baseProps,
      stats: makeStats(),
      error: '公招统计读取失败，请重试'
    })
    expect(stale.html).toContain('role="alert"')
    expect(stale.html).toContain('标签出现频率')

    const officeOnly = emptyStatistics()
    officeOnly.office = {
      latest: {
        available: 1,
        capacity: 3,
        observed_at: 1793102400,
        remaining_seconds: 19063,
        progress_percent: 44,
        source: 'office'
      },
      recovered_count: 2,
      estimated_full_seconds: 3600
    }
    const officeHtml = await render({ ...baseProps, stats: officeOnly })
    expect(officeHtml.html).toContain('1 / 3')
    expect(officeHtml.html).toContain('刷新次数由全部公招位共用')
  })
})
