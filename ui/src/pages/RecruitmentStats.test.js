import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RecruitmentStats from './RecruitmentStats.vue'
import RecruitResults from '@/recruitment/RecruitResults.vue'
import { emptyOverview } from '@/recruitment/overview'
import { emptyStatistics } from '@/recruitment/statistics'

const state = vi.hoisted(() => ({ settings: {} }))

vi.mock('@/stores/config', () => ({
  useConfigStore: () => state.settings
}))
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

beforeEach(() => {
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
  data.base = {
    generated_at: 1793244633,
    source: 'live',
    observed_at: 1793244400,
    progression_available: true,
    office_level: 3,
    dorm_levels: [5, 5, 5, 5],
    office_plan: { primaries: ['艾雅法拉'], replacements: ['梓兰'] },
    rooms: [
      {
        room: 'contact',
        room_type: 'office',
        label: '人力办公室',
        level: 3,
        operators: [{ name: '梓兰', mood: 20.8, phase: 1, level: 55 }]
      },
      {
        room: 'central',
        room_type: 'control',
        label: '控制中枢',
        level: 5,
        operators: [{ name: '八幡海铃', mood: 21.4, phase: 2, level: 60 }]
      },
      {
        room: 'dormitory_1',
        room_type: 'dormitory',
        label: '1 号宿舍',
        level: 5,
        operators: [{ name: '艾雅法拉', mood: 14.5, phase: 2, level: 90 }]
      }
    ],
    expedited_permit: {
      name: '加急许可',
      item_id: '7002',
      count: 28,
      observed_at: 1793244400,
      source: 'warehouse'
    },
    pool_roster: {
      char_163_hpsts: { owned: false, potential: null },
      char_285_medic2: { owned: true, potential: 6 }
    }
  }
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
    tagRow('输出', { count: 60, rate: 0.52 })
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
  stats.rewards = {
    account_bound: true,
    certificates: {
      green: { min: 686, max: 752 },
      yellow: { min: 226, max: 304 },
      token_value: { green: 16, yellow: 66, eligible_results: 18, unknown_results: 54 }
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
  stats.office = {
    latest: {
      available: 2,
      capacity: 3,
      progress_percent: 58,
      source: 'office',
      observed_at: 1793244400
    },
    recovered_count: 14
  }
  stats.daily = {
    timezone: 'Asia/Shanghai',
    truncated: false,
    days: [
      { date: '2026-10-27', tag_groups: 4, starts: 2, results: 2, top: 1, senior: 0 },
      { date: '2026-10-28', tag_groups: 5, starts: 3, results: 2, top: 0, senior: 1 }
    ]
  }
  stats.opportunities = { ...stats.opportunities, manual_retained_groups: 5 }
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

function createAxios(options = {}) {
  const handlers = {
    overview: options.overview || (() => overviewData()),
    statistics: options.statistics || (() => statisticsData()),
    account: options.account || (() => ({ binding: null, accounts: [] })),
    manual: options.manual || (() => manualData())
  }
  return {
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
}

function statisticsParams(config) {
  return (config && config.params) || {}
}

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

describe('公招统计页面', () => {
  it('总览优先显示累计聘用和四个公招位，可查看物资、基建进驻并处理待选标签', async () => {
    const { html, page } = await render({ manual: () => manualData([manualItem()]) })
    expect(page.view.value).toBe('overview')
    expect(html).toContain('公招统计')
    expect(html).toMatch(/aria-expanded="false" aria-controls="recruit-resources"/)
    expect(html).toContain('读取于')
    expect(html).toContain('招聘许可')
    expect(html).toContain('39')
    expect(html).toContain('加急许可')
    expect(html).toContain('28')
    expect(html).toContain('高级凭证')
    expect(html).toContain('188')
    expect(html).toContain('资质凭证')
    expect(html).toContain('16,520')
    expect(html).toContain('2/3')
    expect(html).toContain('1 组标签待选择')

    // 4 个公招位顺序正确
    const slotLabels = ['1 号公招位', '2 号公招位', '3 号公招位', '4 号公招位']
    const slotPositions = slotLabels.map((label) => html.indexOf(label))
    slotPositions.forEach((position, index) => {
      expect(position).toBeGreaterThan(-1)
      if (index) expect(slotPositions[index - 1]).toBeLessThan(position)
    })

    // 展开基建明细可查看办公室和宿舍轮换干员
    expect(html).toContain('基建公招进驻')
    expect(html).toContain('梓兰')
    expect(html).toContain('155%')
    expect(html).toContain('心情 20.8 / 24')
    expect(html).toContain('八幡海铃')
    expect(html).toContain('艾雅法拉')

    expect(html).toContain('id="recruit-manual-slot-3"')
    expect(html).toContain('选择公招标签')
    expect(html).toContain('交给 Mower 执行')
  })

  it('排队中的手动记录显示等待执行提示，不提示重新选择词条', async () => {
    const { html } = await render({
      manual: () => manualData([queuedItem({ id: 7 })]),
      statistics: () => statisticsData()
    })
    expect(html).toContain('1 组方案等待执行')
    expect(html).not.toContain('标签待选择')
  })

  it('五个视图均可切换渲染并支持跨视图送入词条推演，非法视图回落总览', async () => {
    const results = await render({ act: (page) => page.selectView('results') })
    expect(results.page.view.value).toBe('results')
    expect(results.html).toContain('星级分布')
    expect(results.html).toContain('凭证与库存')

    const insights = await render({ act: (page) => page.selectView('insights') })
    expect(insights.page.view.value).toBe('insights')
    expect(insights.html).toContain('标签出现频率')
    expect(insights.html).toContain('每日开招与聘用')

    const calc = await render({
      act: (page) => page.openCalculator(['生存', '重装干员'])
    })
    expect(calc.page.view.value).toBe('calculator')
    expect(calc.page.calculatorTags.value).toEqual(['生存', '重装干员'])
    expect(calc.html).toContain('PRTS 公招词条计算器')
    expect(calc.html).toContain('火神')
    expect(calc.html).toContain('未持有')

    const records = await render({ act: (page) => page.selectView('records') })
    expect(records.page.view.value).toBe('records')
    expect(records.html).toContain('招募观测时间线')
    expect(records.html).toContain('稀有词条手动队列')
    expect(records.html).toContain('统计口径说明')

    const invalid = await render({ act: (page) => page.selectView('bogus') })
    expect(invalid.page.view.value).toBe('overview')
  })

  it('统计范围与公招位筛选携带参数，读取失败保留上一份统计且总览使用全量历史统计', async () => {
    let failStatistics = false
    const axios = createAxios({
      statistics: (config) => {
        if (failStatistics) throw new Error('网络不可用')
        const params = statisticsParams(config)
        const stats = statisticsData({
          filters: {
            start: params.start ?? null,
            end: params.end ?? null,
            slot: params.slot ?? null
          }
        })
        if (params.start || params.slot) {
          stats.summary.results = 5
        }
        return stats
      }
    })
    const { page, axios: client } = await render({ axios })
    const statisticsCalls = () =>
      client.get.mock.calls.filter(([url]) => String(url).includes('/recruitment/statistics'))
    expect(statisticsCalls()).toHaveLength(1)
    expect(statisticsParams(statisticsCalls()[0][1])).toEqual({})

    page.selectView('results')
    page.selectRange('7')
    await settle()
    page.selectSlot(2)
    await settle()
    expect(page.stats.value.summary.results).toBe(5)
    expect(page.allStats.value.summary.results).toBe(72)

    failStatistics = true
    page.selectRange('30')
    await settle()
    expect(page.stats.value.summary.results).toBe(5)
    expect(page.statsState.value.error.value).toBe('公招统计读取失败，请重试')
  })

  it('首次统计与总览读取失败均给出错误横幅与重试入口，手动选择提交/取消与并发防重完整工作', async () => {
    let overviewCalls = 0
    const failAxios = createAxios({
      overview: () => {
        overviewCalls += 1
        if (overviewCalls === 1) throw new Error('离线')
        return overviewData()
      },
      statistics: () => {
        throw new Error('网络不可用')
      }
    })
    const failed = await render({ axios: failAxios })
    await settle()
    expect(failed.html).toContain('公招记录读取失败，请重试')
    expect(failed.html).toContain('公招统计读取失败，请重试')
    expect(failed.html).toContain('重新读取统计')

    // 并发防重与手动提交成功
    let release
    const post = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
    const del = vi.fn(async () => ({ data: { item: queuedItem() } }))
    const concurrent = await render({
      manual: () => manualData([manualItem()]),
      post,
      delete: del
    })
    const first = concurrent.page.applyManual({ id: 1, tags: ['高级资深干员', '输出'] })
    await settle()
    expect(concurrent.page.manualState.saving.value).toBe(true)
    await concurrent.page.applyManual({ id: 1, tags: ['输出'] })
    await concurrent.page.cancelManual(1)
    expect(del).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledTimes(1)
    release({ data: { item: queuedItem(), scheduled: false } })
    await first
    expect(concurrent.page.manualFeedback.value).toEqual({
      tone: 'info',
      text: '已保存选择，Mower 启动后执行'
    })

    // 删除忽略
    const remove = vi.fn(async () => ({
      data: { item: manualItem({ status: 'cancelled' }) }
    }))
    const cancelled = await render({
      manual: () => manualData([manualItem()]),
      delete: remove,
      act: async (view) => {
        await view.cancelManual(1)
      }
    })
    expect(String(cancelled.axios.delete.mock.calls[0][0])).toContain('/recruitment/manual/1')
    expect(cancelled.page.manualItems.value).toHaveLength(0)
  })

  it('深链 view 参数支持五大视图，子视图切换保留 token 与窗口参数且不重复请求接口', async () => {
    const calcView = await renderWithWindow('?view=calculator')
    expect(calcView.page.view.value).toBe('calculator')
    expect(calcView.html).toContain('PRTS 公招词条计算器')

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
      expect(scrollContainer.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
      expect(layoutContainer.scrollTo).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })
})
