import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import RecruitRecords from './RecruitRecords.vue'
import AccountCard from './AccountCard.vue'
import DataSourceNotes from './DataSourceNotes.vue'
import { emptyOverview } from './overview'
import { emptyStatistics } from './statistics'

const NAMES = ['炎熔', '阿米娅', '克洛丝', '玫兰莎']

function event(id, overrides = {}) {
  return {
    id,
    kind: 'result_observed',
    slot: 1,
    occurred_at: 1793100000 + id * 60,
    link_status: 'unpaired',
    payload: {},
    ...overrides
  }
}

// 50 条重要事件 + 3 条详细记录噪音；默认筛选应隐藏噪音。
function recentEvents() {
  const kinds = [
    'tags_observed',
    'result_observed',
    'refresh_confirmed',
    'start_confirmed',
    'decision'
  ]
  const rows = []
  for (let index = 0; index < 50; index += 1) {
    const id = 1050 - index
    const kind = kinds[index % kinds.length]
    const payload =
      kind === 'tags_observed'
        ? { tags: [{ tag: '高级资深干员' }, { tag: '输出' }] }
        : kind === 'result_observed'
          ? { name: NAMES[index % NAMES.length], stars: 3 }
          : kind === 'decision'
            ? { reason: 'manual_rare_tag', expected_star: 6 }
            : {}
    rows.push(
      event(id, {
        kind,
        payload,
        slot: ((id - 1) % 4) + 1,
        occurred_at: 1793244453 - index * 3 * 3600,
        link_status: index === 0 ? 'recovered_unverified' : 'unpaired'
      })
    )
  }
  const noise = ['available', 'recruiting', 'completed'].map((state, index) =>
    event(1060 - index, {
      kind: 'slot_observed',
      slot: 4,
      payload: { state },
      occurred_at: 1793244453 + (3 - index) * 60
    })
  )
  return [...noise, ...rows]
}

function manualItem(overrides = {}) {
  return {
    id: 1,
    slot: 3,
    status: 'awaiting_choice',
    reason: 'manual_rare_tag',
    tag_group_id: 'group-one',
    tags: ['高级资深干员', '资深干员', '近战位', '输出', '生存'],
    observed_at: 1793100000,
    expected_star: null,
    selected_tags: null,
    duration_minutes: null,
    combinations: [{ tags: ['高级资深干员', '输出'], stars: 6, candidates: [] }],
    recommended: { tags: ['高级资深干员', '输出'], stars: 6, candidates: [] },
    status_detail: null,
    created_at: 1793100000,
    updated_at: 1793100000,
    ...overrides
  }
}

function sampleStats() {
  const value = emptyStatistics()
  value.generated_at = 1793244453
  value.coverage.event_count = 850
  value.coverage.complete_tag_groups = 115
  value.coverage.recognition_failures = 2
  value.coverage.unverified_refreshes = 4
  value.coverage.first_observed_at = 1790825493
  value.coverage.last_observed_at = 1793244453
  value.opportunities.manual_retained_groups = 25
  value.unavailable = [
    { key: 'certificate_exchange', label: '信物兑换所得凭证', reason: '尚未采集实际信物兑换。' },
    { key: 'office_production', label: '办公室刷新产出', reason: '尚未采集刷新库存。' }
  ]
  return value
}

function sampleProperties(overrides = {}) {
  return {
    overview: { ...emptyOverview(), generated_at: 1793244453, recent_events: recentEvents() },
    stats: sampleStats(),
    account: { binding: null, accounts: [{ account_key: 'a'.repeat(64), label: '示例账号' }] },
    accountLoading: false,
    accountError: '',
    manualItems: [
      manualItem(),
      manualItem({
        id: 2,
        slot: 2,
        status: 'queued',
        selected_tags: ['高级资深干员', '输出'],
        expected_star: 6,
        duration_minutes: 540
      })
    ],
    loading: false,
    ...overrides
  }
}

function olderPage() {
  return {
    events: Array.from({ length: 48 }, (_, index) =>
      event(1000 - index, {
        kind: 'tags_observed',
        slot: (index % 4) + 1,
        payload: { tags: [{ tag: '高级资深干员' }] }
      })
    ),
    next_cursor: 952,
    has_more: true
  }
}

async function renderRecords({ properties = sampleProperties(), before, client } = {}) {
  const axiosClient = client || { get: vi.fn().mockResolvedValue({ data: olderPage() }) }
  let instance
  const app = createSSRApp(
    {
      ...RecruitRecords,
      async setup(props, context) {
        instance = RecruitRecords.setup(props, context)
        if (before) await before(instance)
        return instance
      }
    },
    properties
  )
  app.provide('axios', axiosClient)
  const html = await renderToString(app)
  return { html, instance, client: axiosClient }
}

async function renderComponent(component, props = {}, before) {
  let instance
  const app = createSSRApp({
    ...component,
    setup(componentProps, context) {
      instance = component.setup({ ...componentProps, ...props }, context)
      if (before) before(instance)
      return instance
    }
  })
  const html = await renderToString(app)
  return { html, instance }
}

describe('公招记录视图', () => {
  it('默认只展示重要事件：出货、稀有标签、开招、刷新确认与手动决策', async () => {
    const { html } = await renderRecords()
    expect(html).toContain('招募记录')
    expect(html).toContain('按时间倒序排列，可继续加载更早记录')
    expect(html).toContain('获得干员 · 炎熔')
    expect(html).toContain('识别标签')
    expect(html).toContain('标签已刷新')
    expect(html).toContain('已开招')
    expect(html).toContain('高资已保留')
    expect(html).toContain('待确认')
    // 详细记录默认收起。
    expect(html).not.toContain('公招位空闲')
    expect(html).not.toContain('公招位招募中')
    // 首屏最多 20 条，其余留在「加载更早记录」之后。
    expect(html).toContain('已显示 20 / 50 条')
    expect(html).toContain('加载更早记录')
    expect(html).toContain('>02</span>')
  })

  it('筛选 chip 覆盖重要、详细记录与全部', async () => {
    const raw = await renderRecords({
      before: (instance) => instance.selectFilter('raw')
    })
    // 同一公招位连续 3 次观察折叠为一条并计数。
    expect(raw.html).toContain('公招位空闲')
    expect(raw.html).toContain('×3')
    expect(raw.html).not.toContain('获得干员 · 炎熔')
    expect(raw.html).toContain('详细记录')

    const all = await renderRecords({
      before: (instance) => instance.selectFilter('all')
    })
    expect(all.html).toContain('公招位空闲')
    expect(all.html).toContain('识别标签')
  })

  it('筛选出货后时间线只留出货事件，手动处理与账号区不受影响', async () => {
    const { html } = await renderRecords({
      before: (instance) => instance.selectFilter('results')
    })
    expect(html).toContain('获得干员 · 炎熔')
    expect(html).not.toContain('识别标签')
    expect(html).toContain('推荐 高级资深干员、输出')
    expect(html).toContain('账号')
  })

  it('没有对应分类时给出可回到全部的筛选空态', async () => {
    const { html } = await renderRecords({
      before: (instance) => instance.selectFilter('starts'),
      properties: sampleProperties({
        overview: {
          ...emptyOverview(),
          generated_at: 1793244453,
          recent_events: [
            event(1, { kind: 'result_observed', payload: { name: '炎熔', stars: 3 } })
          ]
        }
      })
    })
    expect(html).toContain('这个筛选下没有记录')
    expect(html).toContain('查看全部')
  })

  it('时间线按事件时间倒序展示，id 与时间不同序时日期分组不重复', async () => {
    const dayRows = [
      event(5, {
        kind: 'result_observed',
        payload: { name: '阿米娅', stars: 4 },
        occurred_at: 1793244453
      }),
      event(4, {
        kind: 'result_observed',
        payload: { name: '克洛丝', stars: 3 },
        occurred_at: 1793158053
      }),
      event(3, {
        kind: 'result_observed',
        payload: { name: '玫兰莎', stars: 3 },
        occurred_at: 1793240000
      }),
      event(2, {
        kind: 'result_observed',
        payload: { name: '炎熔', stars: 3 },
        occurred_at: 1793071653
      }),
      event(1, { kind: 'refresh_confirmed', occurred_at: 1793155000 })
    ]
    const { html } = await renderRecords({
      properties: sampleProperties({
        overview: { ...emptyOverview(), generated_at: 1793244453, recent_events: dayRows }
      })
    })
    const position = (title) => html.indexOf(title)
    expect(position('获得干员 · 阿米娅')).toBeGreaterThan(-1)
    expect(position('获得干员 · 阿米娅')).toBeLessThan(position('获得干员 · 玫兰莎'))
    expect(position('获得干员 · 玫兰莎')).toBeLessThan(position('获得干员 · 克洛丝'))
    expect(position('获得干员 · 克洛丝')).toBeLessThan(position('标签已刷新'))
    expect(position('标签已刷新')).toBeLessThan(position('获得干员 · 炎熔'))
    // 日期分组按时间连续排列，同一天不会出现两次。
    const days = [...html.matchAll(/records__day-tab rc-mono[^>]*>([^<]+)</g)].map(
      (match) => match[1]
    )
    expect(new Set(days).size).toBe(days.length)
    expect(days.length).toBeGreaterThan(2)
  })

  it('连续重复的 slot_observed 折叠为一条并标出次数', async () => {
    const repeated = [
      event(5, {
        kind: 'slot_observed',
        slot: 2,
        payload: { state: 'available' },
        occurred_at: 1793100600
      }),
      event(4, {
        kind: 'slot_observed',
        slot: 2,
        payload: { state: 'available' },
        occurred_at: 1793100540
      }),
      event(3, {
        kind: 'slot_observed',
        slot: 2,
        payload: { state: 'available' },
        occurred_at: 1793100480
      }),
      event(2, {
        kind: 'result_observed',
        slot: 2,
        payload: { name: '炎熔', stars: 3 },
        occurred_at: 1793100420
      })
    ]
    const { html } = await renderRecords({
      before: (instance) => instance.selectFilter('raw'),
      properties: sampleProperties({
        overview: { ...emptyOverview(), generated_at: 1793244453, recent_events: repeated }
      })
    })
    expect(html).toContain('×3')
    expect(html.match(/公招位空闲/g)).toHaveLength(1)
  })

  it('加载更早记录先展开已读记录，再向更早的一页翻页', async () => {
    const client = { get: vi.fn().mockResolvedValue({ data: olderPage() }) }
    let loaded
    const { html } = await renderRecords({
      client,
      before: async (instance) => {
        await instance.loadMore()
        // 第一次只在本地展开 20 → 50 条，不应产生请求。
        expect(client.get).not.toHaveBeenCalled()
        await instance.loadMore()
        loaded = instance
      }
    })
    expect(client.get).toHaveBeenCalledTimes(1)
    expect(client.get).toHaveBeenCalledWith(expect.stringContaining('/recruitment/events'), {
      params: { before_id: 1001, limit: 50 },
      timeout: 15000
    })
    // 53 条总览（含 3 条详细记录）+ 48 条更早记录。
    expect(loaded.allEvents.value).toHaveLength(53 + 48)
    expect(html).toContain('识别标签')
    expect(html).toContain('已显示 80 / 98 条')
  })

  it('加载更早记录失败保留已显示记录并给出重试入口', async () => {
    const client = { get: vi.fn().mockRejectedValue(new Error('offline')) }
    const { html } = await renderRecords({
      client,
      before: async (instance) => {
        await instance.loadMore()
        await instance.loadMore()
      }
    })
    expect(html).toContain('公招记录读取失败，请重试')
    expect(html).toContain('重试')
    expect(html).toContain('获得干员 · 炎熔')
  })

  it('待处理摘要可展开查看，去处理入口直接打开总览的选择面板', async () => {
    const openPending = vi.fn()
    const { html } = await renderRecords({
      properties: sampleProperties({ onOpenPending: openPending }),
      before: (instance) => instance.openPending()
    })
    expect(html).toMatch(/<details class="rc-panel records__disclosure"[^>]*><summary/)
    expect(html).toContain('手动处理')
    expect(html).toContain('2 组待处理')
    expect(html).toContain('累计保留 25 组')
    expect(html).toContain('待选择')
    expect(html).toContain('等待执行')
    expect(html).toContain('推荐 高级资深干员、输出')
    expect(html).toContain('已选 高级资深干员、输出')
    expect(html).toContain('9 小时')
    expect(html.match(/去处理 ›/g)).toHaveLength(2)
    expect(openPending).toHaveBeenCalledOnce()
  })

  it('没有待处理记录时给出一句话空态和总览入口', async () => {
    const { html } = await renderRecords({
      properties: sampleProperties({ manualItems: [] })
    })
    expect(html).toContain('当前没有待选择的公招标签')
    expect(html).toContain('打开总览')
    expect(html).toContain('累计保留 25 组')
  })

  it('首次加载显示骨架屏，空数据不出现 undefined 或 NaN', async () => {
    const skeleton = await renderRecords({
      properties: sampleProperties({
        loading: true,
        overview: { ...emptyOverview(), generated_at: null, recent_events: [] }
      })
    })
    expect(skeleton.html).toContain('rc-skeleton')

    const empty = await renderRecords({
      properties: sampleProperties({
        overview: emptyOverview(),
        stats: emptyStatistics(),
        manualItems: []
      })
    })
    expect(empty.html).toContain('还没有公招记录')
    expect(empty.html).toContain('运行 Mower 后')
    expect(empty.html).not.toMatch(/undefined|NaN/)
    expect(empty.html).not.toContain('class="records__more"')
  })

  it('绑定账号显示快照与取消入口，未绑定显示森空岛刷新指引', async () => {
    const bound = await renderComponent(AccountCard, {
      account: {
        binding: {
          account_key: 'a',
          label: 'UID 123…4567 · 渠道 1',
          snapshot_count: 30,
          latest_observed_at: 1793242833,
          bound_at: 1790739033
        },
        accounts: []
      }
    })
    expect(bound.html).toContain('已绑定')
    expect(bound.html).toContain('UID 123…4567 · 渠道 1')
    expect(bound.html).toContain('30 份快照')
    expect(bound.html).toContain('取消绑定')

    const unbound = await renderComponent(AccountCard, {
      account: { binding: null, accounts: [{ account_key: 'b', label: '示例账号' }] }
    })
    expect(unbound.html).toContain('未绑定')
    expect(unbound.html).toContain('先在养成规划刷新森空岛数据')
    expect(unbound.html).toContain('绑定账号')
    expect(unbound.instance.selectedKey.value).toBe('b')
  })

  it('统计说明默认收起为按钮入口与动态摘要，展开后给出覆盖、缺口与口径', async () => {
    const collapsed = await renderComponent(DataSourceNotes, { stats: sampleStats() })
    expect(collapsed.html).toContain('统计说明')
    expect(collapsed.html).toContain('完整标签组 115 · 识别失败 2')
    expect(collapsed.html).toContain('展开说明')
    expect(collapsed.html).not.toContain('信物兑换所得凭证')

    const expanded = await renderComponent(DataSourceNotes, { stats: sampleStats() }, (instance) =>
      instance.toggle()
    )
    expect(expanded.html).toContain('收起')
    expect(expanded.html).toContain('完整标签组')
    expect(expanded.html).toContain('满潜信物的兑换价值单独列出')
    expect(expanded.html).not.toContain('待补采集')
    expect(expanded.html).toContain('比例按当前范围内的公招记录计算。')
    expect(expanded.html).toContain('每日统计按北京时间的自然日汇总，每组标签完整识别后计入。')
    expect(expanded.html).toContain(
      '标签组合的保底星级按当时的招募数据计算。招募时长设为 9 小时，高级资深干员和资深干员标签会保留；其他标签可能被划掉。'
    )
    expect(expanded.html).toContain(
      '支援机械和元素标签对应一星干员，Mower 会选择 3 小时 50 分；设为 9 小时时，这两个标签会被划掉。'
    )
    // 两条新口径只出现在展开区，默认收起的首屏不再增加小字。
    expect(collapsed.html).not.toContain('组合保底按当时计算')
    expect(collapsed.html).not.toContain('支援机械、元素')
  })
})
