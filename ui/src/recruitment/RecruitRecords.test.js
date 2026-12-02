import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import RecruitRecords from './RecruitRecords.vue'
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
  value.opportunities.manual_retained_groups = 25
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

describe('公招观测记录时间线视图', () => {
  it('默认仅展示重要事件，出货事件带真实干员头像，首屏展示前 20 条并可继续加载', async () => {
    const { html } = await renderRecords()
    expect(html).toContain('招募观测时间线')
    expect(html).toContain('获得干员 · 炎熔')
    expect(html).toContain('/avatar/%E7%82%8E%E7%86%94.webp')
    expect(html).toContain('识别标签')
    expect(html).toContain('标签已刷新')
    expect(html).toContain('已开招')
    expect(html).toContain('高资已保留')
    expect(html).toContain('待确认')
    expect(html).not.toContain('公招位空闲')
    expect(html).toContain('已显示 20 / 50 条')
    expect(html).toContain('加载更早记录')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('筛选覆盖详细记录连续折叠、出货过滤以及空筛选回退', async () => {
    const raw = await renderRecords({
      before: (instance) => instance.selectFilter('raw'),
      properties: sampleProperties({
        overview: {
          ...emptyOverview(),
          generated_at: 1793244453,
          recent_events: [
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
        }
      })
    })
    expect(raw.html).toContain('×3')
    expect(raw.html.match(/公招位空闲/g)).toHaveLength(1)
    expect(raw.html).not.toContain('获得干员 · 炎熔')

    const resultsOnly = await renderRecords({
      before: (instance) => instance.selectFilter('results')
    })
    expect(resultsOnly.html).toContain('获得干员 · 炎熔')
    expect(resultsOnly.html).not.toContain('识别标签')
    expect(resultsOnly.html).toContain('推荐 高级资深干员、输出')

    const emptyFilter = await renderRecords({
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
    expect(emptyFilter.html).toContain('这个筛选下没有记录')
    expect(emptyFilter.html).toContain('查看全部')
  })

  it('按北京时间倒序分组，id 与发生时间不一致时同一天不重复分组', async () => {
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
      })
    ]
    const { html } = await renderRecords({
      properties: sampleProperties({
        overview: { ...emptyOverview(), generated_at: 1793244453, recent_events: dayRows }
      })
    })
    expect(html.indexOf('获得干员 · 阿米娅')).toBeLessThan(html.indexOf('获得干员 · 玫兰莎'))
    expect(html.indexOf('获得干员 · 玫兰莎')).toBeLessThan(html.indexOf('获得干员 · 克洛丝'))
    expect(html.indexOf('获得干员 · 克洛丝')).toBeLessThan(html.indexOf('获得干员 · 炎熔'))
    const days = [...html.matchAll(/records__day-tab rc-mono[^>]*>([^<]+)</g)].map((m) => m[1])
    expect(new Set(days).size).toBe(days.length)
  })

  it('加载更早记录先展开本地缓存再请求翻页，请求失败时保留已有记录并提供重试', async () => {
    const client = { get: vi.fn().mockResolvedValue({ data: olderPage() }) }
    let loaded
    const { html } = await renderRecords({
      client,
      before: async (instance) => {
        await instance.loadMore()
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
    expect(loaded.allEvents.value).toHaveLength(53 + 48)
    expect(html).toContain('已显示 80 / 98 条')

    const failedClient = { get: vi.fn().mockRejectedValue(new Error('offline')) }
    const failed = await renderRecords({
      client: failedClient,
      before: async (instance) => {
        await instance.loadMore()
        await instance.loadMore()
      }
    })
    expect(failed.html).toContain('公招记录读取失败，请重试')
    expect(failed.html).toContain('重试')
    expect(failed.html).toContain('获得干员 · 炎熔')
  })

  it('直接显示手动待办和森空岛账号声明，统计口径可按需展开', async () => {
    const openPending = vi.fn()
    const { html } = await renderRecords({
      properties: sampleProperties({ onOpenPending: openPending })
    })
    const notes = html.match(/<details\b[^>]*>[\s\S]*?<\/details>/)?.[0]
    expect(notes).toContain('统计口径说明')
    expect(notes).not.toContain('公招统计账号声明')
    expect(notes).not.toContain('稀有词条手动队列')
    expect(html).toContain('稀有词条手动队列')
    expect(html).toContain('累计保留 25 组')
    expect(html).toContain('推荐 高级资深干员、输出')
    expect(html).toContain('已选 高级资深干员、输出')
    expect(html.match(/去处理 ›/g)).toHaveLength(2)
    expect(html).toContain('公招统计账号声明')
    expect(html).toContain('未绑定')
    expect(html).toContain('绑定账号')

    const bound = await renderRecords({
      properties: sampleProperties({
        manualItems: [],
        account: {
          binding: { account_key: 'a', label: 'UID 123…4567 · 渠道 1' },
          accounts: []
        }
      })
    })
    expect(bound.html).toContain('当前没有待选择的公招词条。')
    expect(bound.html).toContain('返回总览 →')
    expect(bound.html).toContain('已绑定')
    expect(bound.html).toContain('UID 123…4567 · 渠道 1')
    expect(bound.html).toContain('解除账号绑定')
  })

  it('首次加载展示骨架屏，无记录时展示清晰空态', async () => {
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
    expect(empty.html).not.toMatch(/undefined|NaN/)
  })
})
