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

describe('招募结果视图', () => {
  it('组合星级分布、干员列表、保底结果与凭证账本', async () => {
    const html = await render({ stats: sampleStats(), account: sampleAccount() })
    expect(html).toContain('招募结果')
    expect(html).toContain('星级分布按收取的干员统计；保底比例按已计算保底星级的标签组统计。')
    expect(html).toContain('四星以上保底')
    expect(html).toContain('62 / 115 组')
    expect(html).toContain('星级分布')
    expect(html).toContain('招到的干员')
    expect(html).toContain('保底与结果')
    expect(html).toContain('凭证与库存')

    expect(html).toContain('砾')
    expect(html).toContain('能天使')
    expect(html).toContain('白面鸮')

    expect(html).toContain('226–304')
    expect(html).toContain('686–752')
    expect(html).toContain('按招募前已满潜的 18 次招募结果计算')
    expect(html).toContain('/depot/')
    expect(html).toContain('Lancet-2')
    expect(html).toContain('满潜')

    expect(html).toContain('高于所选保底')
    expect(html).toContain('疑似掉标签')
    expect(html).toContain('可判断 44 次')
    expect(html).toContain('四星以上掉三星 1 次')
    expect(html).toContain('保底分布')
    expect(html).toContain('保底为当时组合的最低星级')
    expect(html).toContain('9:00 的高级资深干员与资深干员不会被划掉')

    expect(html).toContain('绑定账号')
    expect(html).toContain('示例账号 · 渠道 1')

    expect(html).toContain('最近获得的干员')
    expect(html).toContain('按记录时间倒序')
    expect(html).toContain('3 号位')
  })

  it('首屏加载显示骨架而不是假数字', async () => {
    const html = await render({
      stats: emptyStatistics(),
      account: sampleAccount(),
      loading: true
    })
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('rc-skeleton')
    expect(html).not.toContain('星级分布')
    expect(html).not.toContain('还没有公招记录')
  })

  it('完全没有记录时给空态与一个去处，不显示假零', async () => {
    const html = await render({ stats: emptyStatistics(), account: sampleAccount() })
    expect(html).toContain('还没有公招记录')
    expect(html).toContain('运行 Mower 后，公招位状态与每次出货会自动记在这里。')
    expect(html).toMatch(/<button[^>]*>\s*查看公招位\s*<\/button>/)
    expect(html).not.toContain('href="?view=overview"')
    expect(html).not.toContain('已收取干员')
  })

  it('空态的查看公招位入口向页面请求切换视图', async () => {
    const { page, emit } = await renderWithState({ stats: emptyStatistics() }, () => {})
    page.openOverview()
    expect(emit).toHaveBeenCalledWith('switch-view', 'overview')
  })

  it('首次读取失败显示完整错误态，已有数据时保留数据并标注上次读取', async () => {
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
    expect(stale).toContain('显示上次读取')
    expect(stale).toContain('星级分布')
  })

  it('凭证、库存、潜能或保底缺记录时写未记录，不补零', async () => {
    const stats = sampleStats()
    stats.rewards = null
    stats.inventory = null
    stats.current_potential = null
    stats.guarantees = emptyStatistics().guarantees
    stats.outcomes = { ...emptyStatistics().outcomes, results: 72 }
    const html = await render({ stats, account: sampleAccount() })
    expect(html.match(/未记录/g).length).toBeGreaterThan(8)
    expect(html).toContain('绑定账号后统计凭证')
    expect(html).toContain('还没有森空岛快照')
    expect(html).toContain('还没有保底组合记录')
    expect(html).toContain('缺少无保底样本')
    expect(html).toMatch(/高于所选保底<\/span><strong class="[^"]*"[^>]*>未记录/)
    expect(html).toContain('扫描仓库后显示库存')
    expect(html).toContain('公招位出货对比')
  })

  it('星级筛选只影响干员列表，账号写操作交给页面壳', async () => {
    const { html, page, emit } = await renderWithState(
      { stats: sampleStats(), account: sampleAccount() },
      (view) => {
        view.selectedStar.value = 5
      }
    )
    expect(html).toContain('白面鸮')
    expect(html.match(/rc-wall__card/g)).toHaveLength(1)
    expect(html).toContain('1 位 · 按出货次数排序')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('5★ 筛选中')
    expect(html).toContain('清除')

    page.bindAccount(ACCOUNT_KEY)
    expect(emit).toHaveBeenCalledWith('bind-account', ACCOUNT_KEY)
    page.clearAccount()
    expect(emit).toHaveBeenCalledWith('clear-account')
  })

  it('绑定状态、绑定中与账号错误各有可见反馈', async () => {
    const bound = sampleAccount()
    bound.binding = { ...bound.accounts[0] }
    const boundHtml = await render({ stats: sampleStats(), account: bound })
    expect(boundHtml).toContain('已绑定')
    expect(boundHtml).toContain('解除绑定')
    expect(boundHtml).toContain('30 份快照')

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
