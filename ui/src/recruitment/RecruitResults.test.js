import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import RecruitResults from './RecruitResults.vue'
import { emptyStatistics } from './statistics'

const ACCOUNT_KEY = 'a'.repeat(64)

function sampleStars() {
  return [
    { stars: 1, count: 2, rate: 0.0278 },
    { stars: 2, count: 0, rate: 0 },
    { stars: 3, count: 10, rate: 0.12 },
    { stars: 4, count: 23, rate: 0.28 },
    { stars: 5, count: 15, rate: 0.18 },
    { stars: 6, count: 22, rate: 0.27 }
  ]
}

function sampleSlots() {
  return [
    { slot: 1, count: 5 },
    { slot: 2, count: 4 },
    { slot: 3, count: 4 },
    { slot: 4, count: 0 }
  ]
}

function sampleStats() {
  const stats = emptyStatistics()
  stats.generated_at = 1793244633
  stats.summary.tag_groups = 115
  stats.summary.complete_tag_groups = 115
  stats.summary.results = 72
  stats.summary.four_plus_rate = 0.5391
  stats.summary.five_plus_rate = 0.3217
  stats.summary.stars = sampleStars()
  stats.operators = [
    { char_id: 'char_1', name: '砾', stars: 4, count: 14, rate: 0.1944, slots: sampleSlots() },
    { char_id: 'char_2', name: '能天使', stars: 6, count: 12, rate: 0.1667, slots: sampleSlots() },
    { char_id: 'char_3', name: '白面鸮', stars: 5, count: 12, rate: 0.1667, slots: sampleSlots() }
  ]
  stats.outcomes = {
    ...stats.outcomes,
    results: 72,
    paired: 60,
    unpaired: 12,
    expected_known_results: 60,
    above_guarantee: 6,
    below_guarantee: 1,
    four_plus_to_three: 1,
    non_guarantee_samples: 24,
    no_guarantee_four: 3,
    no_guarantee_four_rate: 0.125,
    no_guarantee_five: 0,
    no_guarantee_five_rate: 0,
    suspected_drop_results: 1,
    drop_eligible_results: 44,
    drop_unknown_results: 4,
    suspected_drop_rate: 0.0227
  }
  stats.guarantees = {
    ...stats.guarantees,
    known_groups: 115,
    unknown_groups: 0,
    star_counts: { 1: 0, 2: 0, 3: 53, 4: 25, 5: 12, 6: 25 },
    four_plus_groups: 62,
    five_plus_groups: 37
  }
  stats.slot_usage = {
    total: { observed_seconds: 86400, recruiting_seconds: 64800, utilization_rate: 0.75 },
    slots: [
      { slot: 1, recruiting_seconds: 18000, utilization_rate: 0.8 },
      { slot: 2, recruiting_seconds: 18000, utilization_rate: 0.8 },
      { slot: 3, recruiting_seconds: 16200, utilization_rate: 0.7 },
      { slot: 4, recruiting_seconds: 12600, utilization_rate: 0.7 }
    ]
  }
  stats.rewards = {
    account_bound: true,
    certificates: {
      green: { min: 686, max: 752 },
      yellow: { min: 226, max: 304 },
      token_value: { green: 16, yellow: 66, eligible_results: 18, unknown_results: 54 },
      exchange_green: null,
      exchange_yellow: null
    },
    details: [
      {
        event_id: 'event-1',
        occurred_at: 1793244633,
        slot: 3,
        char_id: 'char_1',
        name: '砾',
        stars: 4,
        green: { min: 30, max: 30 },
        yellow: { min: 0, max: 0 }
      },
      {
        event_id: 'event-2',
        occurred_at: 1793242800,
        slot: 2,
        char_id: 'char_2',
        name: '能天使',
        stars: 6,
        green: { min: 0, max: 0 },
        yellow: { min: 15, max: 15 }
      }
    ]
  }
  stats.inventory = {
    account_known: false,
    items: [
      { name: '高级凭证', count: 188, observed_at: 1793242833 },
      { name: '资质凭证', count: 16520, observed_at: null },
      { name: '招聘许可', count: null, observed_at: null }
    ]
  }
  stats.current_potential = {
    source: 'skland',
    available: true,
    observed_at: 1793242833,
    account_known: true,
    full_potential: 1,
    owned: 2,
    robots: [
      { char_id: 'robot1', name: 'Lancet-2', owned: true, potential: 6, remaining: 0 },
      { char_id: 'robot2', name: 'Castle-3', owned: true, potential: 4, remaining: 2 },
      { char_id: 'robot3', name: 'THRM-EX', owned: false, potential: null, remaining: null }
    ]
  }
  return stats
}

function sampleAccount() {
  return {
    binding: null,
    accounts: [
      {
        account_key: ACCOUNT_KEY,
        label: '示例账号 · 渠道 1',
        snapshot_count: 30,
        latest_observed_at: 1793242833,
        bound_at: 1790739033
      }
    ]
  }
}

const render = (props) => renderToString(createSSRApp({ render: () => h(RecruitResults, props) }))

function renderWithState(props, configure) {
  const emit = vi.fn()
  let page
  const app = createSSRApp(
    {
      ...RecruitResults,
      setup(innerProps, context) {
        page = RecruitResults.setup(innerProps, { ...context, emit })
        configure(page)
        return page
      }
    },
    props
  )
  return renderToString(app).then((html) => ({ html, page, emit }))
}

describe('招募结果与凭证账本视图', () => {
  it('先展示星级分布、最近聘用和可筛选的干员，再展示保底统计与凭证库存', async () => {
    const html = await render({ stats: sampleStats(), account: sampleAccount() })
    expect(html.indexOf('聘用干员')).toBeLessThan(html.indexOf('保底统计与公招位使用率'))
    expect(html).toContain('星级分布')
    expect(html).toContain('保底统计与公招位使用率')
    expect(html).toContain('聘用干员')
    expect(html).toContain('凭证与库存')

    expect(html).toContain('62 / 115 组')
    expect(html).toContain('75.00%')
    expect(html).toContain('砾')
    expect(html).toContain('能天使')
    expect(html).toContain('白面鸮')

    expect(html).toContain('226–304')
    expect(html).toContain('686–752')
    expect(html).toContain('18 次满潜重复')
    expect(html).toContain('PRTS 公开招募凭证获取标准')
    expect(html).toContain('/depot/')
    expect(html).toContain('Lancet-2')
    expect(html).toContain('满潜')
    expect(html).toContain('绑定账号')
    expect(html).toContain('示例账号 · 渠道 1')
    expect(html).toContain('最近聘用')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('首屏加载显示骨架屏，无记录时提供空态并可切回总览公招位', async () => {
    const skeleton = await render({
      stats: emptyStatistics(),
      account: sampleAccount(),
      loading: true
    })
    expect(skeleton).toContain('aria-busy="true"')
    expect(skeleton).toContain('rc-skeleton')
    expect(skeleton).not.toContain('星级分布')

    const empty = await render({ stats: emptyStatistics(), account: sampleAccount() })
    expect(empty).toContain('还没有聘用记录')
    expect(empty).toMatch(/<button[^>]*>\s*查看公招位\s*<\/button>/)

    const { page, emit } = await renderWithState({ stats: emptyStatistics() }, () => {})
    page.openOverview()
    expect(emit).toHaveBeenCalledWith('switch-view', 'overview')
  })

  it('首次读取失败显示完整错误态，已有数据时保留旧数据并标注保留上次读取时间', async () => {
    const first = await render({
      stats: emptyStatistics(),
      account: sampleAccount(),
      error: '公招统计读取失败，请重试'
    })
    expect(first).toContain('统计数据读取失败')
    expect(first).toContain('公招统计读取失败，请重试')

    const stale = await render({
      stats: sampleStats(),
      account: sampleAccount(),
      error: '公招统计读取失败，请重试'
    })
    expect(stale).toContain('role="alert"')
    expect(stale).toContain('保留上次读取')
    expect(stale).toContain('星级分布')
  })

  it('凭证、库存、潜能或保底缺记录时写未记录或缺少样本，不伪造零', async () => {
    const stats = sampleStats()
    stats.rewards = null
    stats.inventory = null
    stats.current_potential = null
    stats.guarantees = emptyStatistics().guarantees
    stats.outcomes = { ...emptyStatistics().outcomes, results: 72 }
    const html = await render({ stats, account: sampleAccount() })
    expect(html.match(/未记录/g).length).toBeGreaterThanOrEqual(7)
    expect(html).toContain('未记录保底组合')
    expect(html).toContain('缺少无保底样本')
    expect(html).toContain('缺少可判断样本')
    expect(html).toContain('还没有森空岛干员快照')
  })

  it('星级与搜索筛选作用于干员列表，账号绑定与解除透传给页面壳', async () => {
    const { html, page, emit } = await renderWithState(
      { stats: sampleStats(), account: sampleAccount() },
      (view) => {
        view.selectedStar.value = 5
      }
    )
    expect(html).toContain('白面鸮')
    expect(html.match(/class="op-tile"/g)).toHaveLength(1)
    expect(html).toContain('共 1 位干员')
    expect(html).toContain('清除筛选')

    page.bindAccount(ACCOUNT_KEY)
    expect(emit).toHaveBeenCalledWith('bind-account', ACCOUNT_KEY)
    page.clearAccount()
    expect(emit).toHaveBeenCalledWith('clear-account')
  })

  it('已绑定、绑定中与账号错误均有明确反馈', async () => {
    const bound = sampleAccount()
    bound.binding = { ...bound.accounts[0] }
    const boundHtml = await render({ stats: sampleStats(), account: bound })
    expect(boundHtml).toContain('已绑定账号')
    expect(boundHtml).toContain('解除绑定')
    expect(boundHtml).toContain('30 份潜能快照')

    const loadingHtml = await render({
      stats: sampleStats(),
      account: sampleAccount(),
      accountLoading: true
    })
    expect(loadingHtml).toContain('绑定中')

    const errorHtml = await render({
      stats: sampleStats(),
      account: sampleAccount(),
      accountError: '公招统计账号读取或保存失败，请重试'
    })
    expect(errorHtml).toContain('role="alert"')
    expect(errorHtml).toContain('公招统计账号读取或保存失败，请重试')
  })
})
