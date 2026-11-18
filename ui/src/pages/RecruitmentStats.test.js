import { createSSRApp, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecruitmentStats from './RecruitmentStats.vue'
import RecruitResults from '@/recruitment/RecruitResults.vue'
import { emptyOverview } from '@/recruitment/overview'
import { emptyStatistics } from '@/recruitment/statistics'

const state = vi.hoisted(() => ({ theme: null, settings: {} }))

vi.mock('@/stores/config', () => ({
  useConfigStore: () => ({ theme: state.theme, ...state.settings })
}))
vi.mock('pinia', () => ({ storeToRefs: (store) => store }))
vi.mock('naive-ui', async (importOriginal) => {
  const { darkTheme, lightTheme } = await importOriginal()
  const wrapper = {
    inheritAttrs: false,
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.()
  }
  return {
    NAlert: wrapper,
    NButton: wrapper,
    NIcon: wrapper,
    NSelect: wrapper,
    darkTheme,
    lightTheme
  }
})
vi.mock('vue-echarts', () => ({
  default: {
    name: 'VChart',
    props: ['option', 'autoresize'],
    setup: () => () => null
  }
}))
vi.mock('echarts/core', () => ({ use: () => {} }))
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }))
vi.mock('echarts/charts', () => ({ LineChart: {}, BarChart: {} }))
vi.mock('echarts/components', () => ({ TooltipComponent: {}, GridComponent: {} }))

beforeEach(() => {
  state.theme = ref('light')
  state.settings = {
    recruit_enable: true,
    recruit_gap: 0.5,
    recruitment_permit: 30,
    recruit_auto_5: 2,
    recruit_auto_only5: true,
    recruit_robot: true
  }
})

afterEach(() => {
  delete globalThis.window
  delete globalThis.document
})

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 20))
}

/* ── 夹具 ─────────────────────────────────────────────── */

function overviewData() {
  const data = emptyOverview()
  data.generated_at = 1793244633
  data.slots[0] = {
    ...data.slots[0],
    state: 'recruiting',
    observed_at: 1793244400,
    tags: [{ tag: '高级资深干员' }, { tag: '输出' }],
    selected_tags: ['高级资深干员', '输出'],
    duration_minutes: 540,
    expected_finish_at: 1793246400
  }
  data.slots[1] = { ...data.slots[1], state: 'completed', observed_at: 1793244400 }
  data.slots[2] = { ...data.slots[2], state: 'available', observed_at: 1793244400 }
  data.slots[3] = { ...data.slots[3], state: 'locked', observed_at: 1793244400 }
  data.recent_events = [
    {
      id: 3,
      slot: 1,
      kind: 'tags_observed',
      occurred_at: 1793244400,
      payload: { tags: [{ tag: '高级资深干员' }] }
    },
    {
      id: 2,
      slot: 2,
      kind: 'result_observed',
      occurred_at: 1793244300,
      link_status: 'paired',
      payload: { name: '炎熔', stars: 3 }
    },
    { id: 1, slot: 1, kind: 'refresh_confirmed', occurred_at: 1793244200, payload: {} }
  ]
  return data
}

function slotCounts(base = 4) {
  return [1, 2, 3, 4].map((slot) => ({ slot, count: base }))
}

function operatorRow(name, stars, count, extra = {}) {
  return {
    char_id: 'char_' + count,
    name,
    stars,
    count,
    rate: count / 100,
    slots: slotCounts(Math.max(1, Math.round(count / 3))),
    ...extra
  }
}

function tagRow(tag, extra = {}) {
  return {
    tag,
    count: 20,
    rate: 0.17,
    selected_count: 10,
    suspected_dropped_count: 0,
    drop_exposures: 8,
    suspected_drop_rate: null,
    source_counts: { first_seen: 4, after_collection: 10, after_refresh: 6, unknown: 0 },
    average_interval: 5,
    max_dry_groups: 12,
    groups_since_last: 2,
    last_seen_at: 1793244400,
    slots: [1, 2, 3, 4].map((slot) => ({
      slot,
      samples: 40,
      count: 5,
      rate: 0.125,
      last_seen_at: 1793244400
    })),
    ...extra
  }
}

function rareRow(tag, extra = {}) {
  return {
    tag,
    count: 3,
    rate: 0.03,
    groups_since_last: 2,
    average_interval: 8,
    max_dry_groups: 14,
    last_seen_at: 1793244400,
    records: [],
    ...extra
  }
}

function statisticsData(overrides = {}) {
  const stats = emptyStatistics()
  stats.generated_at = 1793244633
  stats.coverage.event_count = 850
  stats.coverage.tag_groups = 115
  stats.coverage.complete_tag_groups = 115
  stats.summary = {
    ...stats.summary,
    tag_groups: 115,
    complete_tag_groups: 115,
    starts: 62,
    results: 72,
    top: 25,
    senior: 20,
    four_plus_rate: 0.5391,
    five_plus_rate: 0.3217,
    stars: [
      { stars: 1, count: 2, rate: 0.0278 },
      { stars: 2, count: 0, rate: 0 },
      { stars: 3, count: 10, rate: 0.1389 },
      { stars: 4, count: 23, rate: 0.3194 },
      { stars: 5, count: 15, rate: 0.2083 },
      { stars: 6, count: 22, rate: 0.3055 }
    ]
  }
  stats.tags = [
    tagRow('高级资深干员', { rate: 0.03, count: 3 }),
    tagRow('近战位', { count: 90, rate: 0.78 }),
    tagRow('输出', { count: 60, rate: 0.52 }),
    tagRow('快速复活', { count: 2, rate: 0.017 })
  ]
  stats.pairs = [
    {
      tags: ['近战位', '输出'],
      count: 66,
      rate: 0.57,
      conditional_left_rate: 1,
      conditional_right_rate: 0.64
    }
  ]
  stats.rare = [rareRow('高级资深干员'), rareRow('资深干员'), rareRow('支援机械')]
  stats.operators = [
    operatorRow('能天使', 6, 12),
    operatorRow('白面鸮', 5, 12),
    operatorRow('砾', 4, 14)
  ]
  stats.outcomes = {
    ...stats.outcomes,
    results: 72,
    paired: 60,
    unpaired: 12,
    expected_known_results: 60,
    above_guarantee: 6,
    below_guarantee: 1,
    non_guarantee_samples: 24,
    no_guarantee_four: 3,
    no_guarantee_four_rate: 0.125,
    no_guarantee_five: 0,
    no_guarantee_five_rate: 0,
    suspected_drop_results: 1,
    drop_eligible_results: 44,
    suspected_drop_rate: 0.0227
  }
  stats.guarantees = {
    ...stats.guarantees,
    known_groups: 115,
    star_counts: { 1: 0, 2: 0, 3: 53, 4: 25, 5: 12, 6: 25 },
    four_plus_groups: 62,
    five_plus_groups: 37
  }
  stats.refresh = {
    ...stats.refresh,
    confirmed: 28,
    paired: 17,
    unpaired: 11,
    improved: 9,
    equal: 6,
    decreased: 2,
    four_plus_after: 5,
    four_plus_after_rate: 0.29,
    after_guarantee_samples: 17
  }
  stats.daily = {
    timezone: 'Asia/Shanghai',
    truncated: false,
    days: [
      {
        date: '2026-10-27',
        tag_groups: 4,
        starts: 2,
        results: 2,
        refreshes: 0,
        top: 1,
        senior: 0,
        four_plus_groups: 1
      },
      {
        date: '2026-10-28',
        tag_groups: 5,
        starts: 3,
        results: 2,
        refreshes: 1,
        top: 0,
        senior: 1,
        four_plus_groups: 2
      }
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
        occurred_at: 1793244400,
        slot: 3,
        char_id: 'char_2',
        name: '砾',
        stars: 4,
        green: { min: 30, max: 30 },
        yellow: { min: 0, max: 0 }
      }
    ]
  }
  stats.inventory = {
    account_known: true,
    items: [
      { name: '高级凭证', count: 188, observed_at: 1793244400 },
      { name: '资质凭证', count: 16520, observed_at: 1793244400 },
      { name: '招聘许可', count: 39, observed_at: 1793244400 }
    ]
  }
  stats.current_potential = {
    source: 'skland',
    available: true,
    observed_at: 1793244400,
    account_known: true,
    full_potential: 1,
    owned: 2,
    robots: [
      { char_id: 'robot1', name: 'Lancet-2', owned: true, potential: 6, remaining: 0 },
      { char_id: 'robot2', name: 'THRM-EX', owned: true, potential: 4, remaining: 2 }
    ]
  }
  stats.opportunities = { ...stats.opportunities, manual_retained_groups: 5 }
  stats.unavailable = [
    { key: 'certificate_exchange', label: '信物兑换', reason: '尚未采集实际兑换。' }
  ]
  return { ...stats, ...overrides }
}

const MANUAL_TAGS = ['高级资深干员', '资深干员', '近战位', '输出', '生存']

function combination(tags, stars, name) {
  return { tags, stars, candidates: [{ char_id: 'char_' + stars, name, stars }] }
}

function manualItem(overrides = {}) {
  return {
    id: 1,
    slot: 3,
    status: 'awaiting_choice',
    reason: 'manual_rare_tag',
    tag_group_id: 'group-one',
    tags: [...MANUAL_TAGS],
    observed_at: 1793244400,
    expected_star: null,
    selected_tags: null,
    duration_minutes: null,
    combinations: [
      combination(['高级资深干员', '输出'], 6, '银灰'),
      combination(['资深干员', '输出'], 5, '临光')
    ],
    recommended: combination(['高级资深干员', '输出'], 6, '银灰'),
    status_detail: null,
    created_at: 1793244400,
    updated_at: 1793244400,
    ...overrides
  }
}

function manualData(items = [manualItem()]) {
  return { generated_at: 1793244400, items }
}

function queuedItem(overrides = {}) {
  return manualItem({
    status: 'queued',
    selected_tags: ['高级资深干员', '输出'],
    expected_star: 6,
    duration_minutes: 540,
    ...overrides
  })
}

/* ── axios 双打 ────────────────────────────────────────── */

function createAxios(options = {}) {
  const handlers = {
    overview: options.overview || (() => overviewData()),
    statistics: options.statistics || (() => statisticsData()),
    account: options.account || (() => ({ binding: null, accounts: [] })),
    manual: options.manual || (() => manualData())
  }
  const axios = {
    get: vi.fn(async (url, config) => {
      const path = String(url)
      if (path.includes('/recruitment/overview')) return { data: handlers.overview(config) }
      if (path.includes('/recruitment/statistics')) return { data: handlers.statistics(config) }
      if (path.includes('/recruitment/account')) return { data: handlers.account(config) }
      if (path.includes('/recruitment/manual')) return { data: handlers.manual(config) }
      if (path.includes('/recruitment/events')) {
        return { data: { events: [], next_cursor: 0, has_more: false } }
      }
      throw new Error('未预期的 GET ' + path)
    }),
    post: options.post || vi.fn(async () => ({ data: { item: queuedItem(), scheduled: false } })),
    delete:
      options.delete || vi.fn(async () => ({ data: { item: manualItem({ status: 'cancelled' }) } }))
  }
  return axios
}

function statisticsParams(config) {
  return (config && config.params) || {}
}

/* ── 渲染 ──────────────────────────────────────────────── */

async function render(options = {}) {
  const axios = options.axios || createAxios(options)
  let page
  const app = createSSRApp({
    ...RecruitmentStats,
    async setup(props, context) {
      page = RecruitmentStats.setup(props, context)
      await page.load()
      if (options.act) await options.act(page, axios)
      return page
    }
  })
  app.provide('axios', axios)
  const html = await renderToString(app)
  return { html, page, axios }
}

async function renderWithWindow(search, options = {}) {
  globalThis.window = {
    location: { search, href: 'http://127.0.0.1:5179/record/recruitment' + search },
    history: { replaceState: vi.fn(), state: null }
  }
  try {
    return await render(options)
  } finally {
    delete globalThis.window
  }
}

/* ── 用例 ──────────────────────────────────────────────── */

describe('公招统计页面壳', () => {
  it('默认总览：公招摘要、公招位顺序、待选择计数与干员获取排行', async () => {
    const { html, page } = await render({ manual: () => manualData([manualItem()]) })
    expect(page.view.value).toBe('overview')
    expect(html).toContain('公开招募')
    expect(html).toContain('读取于')
    expect(html).not.toContain('hero__subtitle')
    const hero = html.slice(0, html.indexOf('class="page-toolbar"'))
    expect(hero).toContain('公招券库存')
    expect(hero).toMatch(/hero__permit-count[^>]*>39</)
    expect(hero).toContain('0.5 小时')
    expect(hero).toContain('30 张')
    expect(hero).toContain('手动选择，唯一组合自动')
    expect(hero).toContain('公招状态汇总')

    const board = html.slice(html.indexOf('class="board"'))
    const slotLabels = ['1 号公招位', '2 号公招位', '3 号公招位', '4 号公招位']
    const slotPositions = slotLabels.map((label) => board.indexOf(label))
    slotPositions.forEach((position, index) => {
      expect(position).toBeGreaterThan(-1)
      if (index) expect(slotPositions[index - 1]).toBeLessThan(position)
    })
    expect(html).toContain('招募中')
    expect(html).toContain('招募完成')
    expect(html).toContain('空闲')
    expect(html).toContain('未解锁')

    expect(html).toContain('1 组稀有标签待选择')
    expect(html.match(/1 组稀有标签待选择/g)).toHaveLength(1)
    expect(html).not.toContain('workspace-view-nav__meta')
    expect(html).toMatch(/<details id="recruit-manual-workspace"[^>]*>/)
    expect(html).not.toMatch(/<details id="recruit-manual-workspace"[^>]*\bopen\b/)
    expect(html.indexOf('class="board"')).toBeLessThan(
      html.indexOf('id="recruit-manual-workspace"')
    )

    expect(html).toContain('选择公招标签')
    expect(html).toMatch(/haul__number-value[^>]*>62</)
    expect(html).toMatch(/haul__number-value[^>]*>72</)
    expect(html).toMatch(/haul__number-value[^>]*>25</)
    expect(html).toContain('已确认开招')
    expect(html).toContain('已收取干员')
    expect(html).toContain('高资次数')
  })

  it('排队中的记录提供执行入口，不提示重新选择标签', async () => {
    const { html } = await render({
      manual: () => manualData([queuedItem({ id: 7 })]),
      statistics: () => statisticsData()
    })
    expect(html).toContain('1 组等待执行')
    expect(html).toContain('查看待执行招募')
    expect(html).not.toContain('待选择</span>')
    expect(html).not.toMatch(/workspace-view-nav__meta/)
    expect(html).not.toContain('稀有标签待选择')
  })

  it('四个视图均可切换渲染，非法视图保持总览', async () => {
    const results = await render({ act: (page) => page.selectView('results') })
    expect(results.page.view.value).toBe('results')
    expect(results.html).toContain('星级分布')
    expect(results.html).toContain('凭证与库存')
    expect(results.html).toContain('保底与结果')

    const insights = await render({ act: (page) => page.selectView('insights') })
    expect(insights.page.view.value).toBe('insights')
    expect(insights.html).toContain('标签统计')
    expect(insights.html).toContain('稀有标签')
    expect(insights.html).toContain('每日统计')

    const records = await render({ act: (page) => page.selectView('records') })
    expect(records.page.view.value).toBe('records')
    expect(records.html).toContain('招募记录')
    expect(records.html).toContain('手动处理')
    expect(records.html).toContain('统计说明')

    const invalid = await render({ act: (page) => page.selectView('bogus') })
    expect(invalid.page.view.value).toBe('overview')
    expect(invalid.html).toContain('最近获得的干员')
    expect(invalid.html).not.toContain('星级分布')
  })

  it('统计范围与公招位筛选携带参数，失败时保留上一份统计', async () => {
    let failStatistics = false
    const axios = createAxios({
      statistics: (config) => {
        if (failStatistics) throw new Error('网络不可用')
        const params = statisticsParams(config)
        return statisticsData({
          filters: {
            start: params.start ?? null,
            end: params.end ?? null,
            slot: params.slot ?? null
          }
        })
      }
    })
    const { page, axios: client } = await render({ axios })
    const statisticsCalls = () =>
      client.get.mock.calls.filter(([url]) => String(url).includes('/recruitment/statistics'))
    expect(statisticsCalls()).toHaveLength(1)
    expect(statisticsParams(statisticsCalls()[0][1])).toEqual({})

    page.selectRange('7')
    await settle()
    const rangeParams = statisticsParams(statisticsCalls().at(-1)[1])
    const now = Date.now() / 1000
    expect(rangeParams.slot).toBeUndefined()
    expect(Math.abs(rangeParams.end - now)).toBeLessThan(30)
    expect(Math.abs(rangeParams.end - rangeParams.start - 7 * 86400)).toBeLessThan(30)
    expect(page.statsScope.value).toContain('近 7 天')

    page.selectSlot(2)
    await settle()
    const slotParams = statisticsParams(statisticsCalls().at(-1)[1])
    expect(slotParams.slot).toBe(2)
    expect(page.statsScope.value).toContain('近 7 天 · 2 号公招位')

    failStatistics = true
    page.selectRange('30')
    await settle()
    expect(page.stats.value.summary.results).toBe(72)
    expect(page.statsState.value.error.value).toBe('公招统计读取失败，请重试')
    // 失败后仍显示上一份统计的已应用范围，不能把旧数据标成新范围。
    expect(page.statsScope.value).toContain('近 7 天 · 2 号公招位')
    expect(page.statsScope.value).not.toContain('近 30 天')
  })

  it('首次统计读取失败时总览给出错误与重试入口，不停留在骨架屏', async () => {
    const axios = createAxios({
      statistics: () => {
        throw new Error('网络不可用')
      }
    })
    const { html, page } = await render({ axios })
    await settle()
    expect(page.statsState.value.error.value).toBe('公招统计读取失败，请重试')
    expect(html).toContain('公招统计读取失败，请重试')
    expect(html).toContain('重新读取统计')
    expect(html).not.toContain('rc-skeleton haul__skeleton')
  })

  it('筛选招募结果后，总览和记录仍使用全部公招位的历史统计', async () => {
    const axios = createAxios({
      statistics: (config) => {
        const params = statisticsParams(config)
        const stats = statisticsData()
        stats.filters = {
          start: params.start ?? null,
          end: params.end ?? null,
          slot: params.slot ?? null
        }
        if (params.start || params.slot) {
          stats.summary.starts = 2
          stats.summary.results = 1
          stats.opportunities.manual_retained_groups = 1
        }
        return stats
      }
    })
    const { page, html } = await render({
      axios,
      act: async (page) => {
        page.selectView('results')
        page.selectRange('7')
        page.selectSlot(2)
        await settle()
        page.selectView('overview')
      }
    })
    expect(page.stats.value.summary.results).toBe(1)
    expect(page.allStats.value.summary.results).toBe(72)
    expect(html).toMatch(/haul__number-value[^>]*>72</)
    expect(html).toContain('全部历史 · 全部公招位')
    await page.refreshAll()
    expect(page.allStats.value.filters).toEqual({ start: null, end: null, slot: null })
    expect(page.stats.value.filters.slot).toBe(2)
  })

  it('提交进行中忽略重复手动操作，不把并发动作误报为失败', async () => {
    let release
    const post = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
    const cancel = vi.fn(async () => ({ data: { item: queuedItem() } }))
    const { page } = await render({
      manual: () => manualData([manualItem()]),
      post,
      del: cancel
    })
    const first = page.applyManual({ id: 1, tags: ['高级资深干员', '输出'] })
    await settle()
    expect(page.manualState.saving.value).toBe(true)
    await page.applyManual({ id: 1, tags: ['输出'] })
    await page.cancelManual(1)
    expect(cancel).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledTimes(1)
    release({ data: { item: queuedItem(), scheduled: false } })
    await first
    expect(page.manualFeedback.value?.tone).not.toBe('error')
  })

  it('提交手动选择：POST 参数正确并记下已保存反馈', async () => {
    const post = vi.fn(async () => ({ data: { item: queuedItem(), scheduled: false } }))
    const { html, page, axios } = await render({
      manual: () => manualData([manualItem()]),
      post,
      act: async (view) => {
        await view.applyManual({ id: 1, tags: ['高级资深干员', '输出'] })
      }
    })
    expect(axios.post).toHaveBeenCalledTimes(1)
    const [url, body] = axios.post.mock.calls[0]
    expect(String(url)).toContain('/recruitment/manual')
    expect(body).toEqual({ id: 1, tags: ['高级资深干员', '输出'] })
    expect(page.manualFeedback.value).toEqual({
      tone: 'info',
      text: '已保存选择，Mower 启动后执行'
    })
    expect(page.manualItems.value).toHaveLength(1)
    expect(page.manualItems.value[0].status).toBe('queued')
    expect(html).toContain('等待执行')
  })

  it('提交失败保留待选择条目并给出错误反馈', async () => {
    const post = vi.fn(async () => {
      throw new Error('网络不可用')
    })
    const { html, page } = await render({
      manual: () => manualData([manualItem()]),
      post,
      act: async (view) => {
        await view.applyManual({ id: 1, tags: ['高级资深干员', '输出'] })
      }
    })
    expect(page.manualFeedback.value).toEqual({
      tone: 'error',
      text: '提交手动选择失败，请重试'
    })
    expect(page.manualItems.value).toHaveLength(1)
    expect(page.manualItems.value[0].status).toBe('awaiting_choice')
    expect(html).toContain('提交手动选择失败，请重试')
    expect(html).toContain('选择公招标签')
  })

  it('忽略手动处理：DELETE 对应条目并移除面板', async () => {
    const remove = vi.fn(async () => ({
      data: { item: manualItem({ status: 'cancelled' }) }
    }))
    const { html, page, axios } = await render({
      manual: () => manualData([manualItem()]),
      delete: remove,
      act: async (view) => {
        await view.cancelManual(1)
      }
    })
    expect(axios.delete).toHaveBeenCalledTimes(1)
    expect(String(axios.delete.mock.calls[0][0])).toContain('/recruitment/manual/1')
    expect(page.manualItems.value).toHaveLength(0)
    expect(page.manualFeedback.value).toBeNull()
    expect(html).not.toContain('选择公招标签')
  })

  it('取消失败保留条目并给出错误反馈', async () => {
    const remove = vi.fn(async () => {
      throw new Error('网络不可用')
    })
    const { page } = await render({
      manual: () => manualData([manualItem()]),
      delete: remove,
      act: async (view) => {
        await view.cancelManual(1)
      }
    })
    expect(page.manualFeedback.value).toEqual({
      tone: 'error',
      text: '取消手动处理失败，请重试'
    })
    expect(page.manualItems.value).toHaveLength(1)
  })

  it('总览读取失败显示错误条，重试成功后恢复公招位', async () => {
    let overviewCalls = 0
    const axios = createAxios({
      overview: () => {
        overviewCalls += 1
        if (overviewCalls === 1) throw new Error('离线')
        return overviewData()
      }
    })
    const { html, page } = await render({ axios })
    expect(page.overviewState.error.value).toBe('公招记录读取失败，请重试')
    expect(html).toContain('role="alert"')
    expect(html).toContain('公招记录读取失败，请重试')
    expect(html).toContain('重试')

    await page.refreshAll()
    expect(page.overviewState.error.value).toBe('')
    expect(page.refreshing.value).toBe(false)
    expect(page.overview.value.generated_at).toBe(1793244633)
  })

  it('深链 view 参数决定首屏视图，非法值回落总览', async () => {
    const insights = await renderWithWindow('?view=insights')
    expect(insights.page.view.value).toBe('insights')
    expect(insights.html).toContain('标签统计')

    const records = await renderWithWindow('?view=records')
    expect(records.page.view.value).toBe('records')
    expect(records.html).toContain('招募记录')

    const invalid = await renderWithWindow('?view=bogus')
    expect(invalid.page.view.value).toBe('overview')
    expect(invalid.html).toContain('最近获得的干员')
  })

  it('招募结果请求查看公招位时保留授权参数和页面状态，不重新加载接口', async () => {
    const location = new URL(
      'http://127.0.0.1:5179/record/recruitment?token=local-test-token&instance_name=example&window_shell=1&view=results#pending'
    )
    const replaceState = vi.fn()
    globalThis.window = { location, history: { replaceState, state: { current: 'recruitment' } } }
    const scrollContainer = { scrollTo: vi.fn() }
    const layoutContainer = { scrollTo: vi.fn() }
    globalThis.document = {
      querySelector: (selector) =>
        selector === '.layout-content-container > .n-layout-scroll-container'
          ? scrollContainer
          : layoutContainer
    }
    const setup = RecruitResults.setup
    let emitFromResults
    const spy = vi.spyOn(RecruitResults, 'setup').mockImplementation((props, context) => {
      emitFromResults = context.emit
      return setup(props, context)
    })
    try {
      const { page, axios } = await render({ statistics: () => emptyStatistics() })
      const requestCount = axios.get.mock.calls.length
      emitFromResults('switch-view', 'overview')
      expect(page.view.value).toBe('overview')
      expect(axios.get).toHaveBeenCalledTimes(requestCount)
      const destination = replaceState.mock.calls.at(-1)[2]
      expect(destination.pathname).toBe('/record/recruitment')
      expect(destination.searchParams.get('token')).toBe('local-test-token')
      expect(destination.searchParams.get('instance_name')).toBe('example')
      expect(destination.searchParams.get('window_shell')).toBe('1')
      expect(destination.searchParams.get('view')).toBe('overview')
      expect(destination.hash).toBe('#pending')
      expect(location.searchParams.get('view')).toBe('results')
      expect(scrollContainer.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
      expect(layoutContainer.scrollTo).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })
})
