import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitSlotBoard, { slotTiming } from './RecruitSlotBoard.vue'

const render = (props = {}) =>
  renderToString(
    createSSRApp({
      render: () => h(RecruitSlotBoard, { slots: [], manualItems: [], poolRoster: {}, ...props })
    })
  )

const clean = (html) => html.replace(/ data-v-\w+/g, '')

function slotRow(overrides) {
  return {
    slot: 1,
    state: 'unknown',
    observed_at: null,
    tags: null,
    tag_group_id: null,
    tag_observed_at: null,
    selected_tags: null,
    duration_minutes: null,
    started_at: null,
    expected_finish_at: null,
    last_result: null,
    link_status: null,
    ...overrides
  }
}

function boardRows(now = Date.now() / 1000) {
  return [
    slotRow({
      slot: 1,
      state: 'recruiting',
      observed_at: now - 300,
      tags: [
        { tag: '先锋干员' },
        { tag: '控场' },
        { tag: '近战位' },
        { tag: '输出' },
        { tag: '生存' }
      ],
      selected_tags: ['先锋干员', '控场'],
      duration_minutes: 540,
      started_at: now - 1800,
      expected_finish_at: now + 3600,
      last_result: { char_id: 'char_196_sunbr', name: '古米', stars: 4, observed_at: now - 7200 }
    }),
    slotRow({
      slot: 2,
      state: 'completed',
      observed_at: now - 120,
      expected_finish_at: now - 120,
      last_result: { char_id: 'char_103_angel', name: '能天使', stars: 6, observed_at: now - 60 }
    }),
    slotRow({
      slot: 3,
      state: 'available',
      observed_at: now - 60,
      tags: [{ tag: '高级资深干员' }, { tag: '治疗' }, { tag: '重装干员' }]
    }),
    slotRow({ slot: 4, state: 'locked', observed_at: now - 60 })
  ]
}

describe('公招位倒计时', () => {
  const now = 1793102400

  it('按开招和预计完成时间计算倒计时及进度', () => {
    const timing = slotTiming(
      { state: 'recruiting', started_at: now - 1800, expected_finish_at: now + 3600 },
      now
    )
    expect(timing.text).toBe('剩余 01:00:00')
    expect(timing.progress).toBe(33)
    expect(timing.note).toContain('预计完成')
  })

  it('预计时间已到时提示等待确认，保留最近观察到的状态', async () => {
    expect(slotTiming({ state: 'recruiting', expected_finish_at: now }, now).progress).toBe(100)
    const html = clean(
      await render({
        slots: [slotRow({ state: 'recruiting', expected_finish_at: Date.now() / 1000 - 60 })]
      })
    )
    expect(html).toContain('1 号公招位，招募中')
    expect(html).toContain('已到预计时间，等待确认')
  })

  it('无有效时间时保留未知；缺少开招时间时只显示剩余时间', () => {
    expect(slotTiming({ state: 'recruiting', expected_finish_at: Number.NaN }, now).text).toBe(
      '完成时间未记录'
    )
    expect(slotTiming({ state: 'recruiting', expected_finish_at: now + 60 }, now)).toMatchObject({
      text: '剩余 00:01:00',
      progress: null
    })
  })

  it('区分完成、空闲、锁定和未观察', () => {
    expect(slotTiming({ state: 'completed', expected_finish_at: now - 60 }, now).text).toContain(
      '预计完成'
    )
    expect(slotTiming({ state: 'completed' }, now).text).toBe('等待收取')
    expect(slotTiming({ state: 'available' }, now).text).toBe('可以开始招募')
    expect(slotTiming({ state: 'locked' }, now).text).toBe('升级人力办公室后解锁')
    expect(slotTiming({ state: 'unknown' }, now).text).toBe('等待公招记录')
  })
})

describe('公招位', () => {
  it('四个公招位按顺序显示上次状态，详情可查看标签、保底候选和上次聘用', async () => {
    const html = clean(
      await render({
        slots: boardRows(),
        poolRoster: { char_423_blemsh: { owned: false, potential: null } }
      })
    )
    const labels = [...html.matchAll(/<h3 class="slot__name">([^<]+)<\/h3>/g)].map((m) => m[1])
    expect(labels).toEqual(['1 号公招位', '2 号公招位', '3 号公招位', '4 号公招位'])
    expect(html).toContain('招募中')
    expect(html).toContain('招募完成')
    expect(html).toContain('空闲')
    expect(html).toContain('未解锁')

    const firstDetails = html.match(/<details[^>]*>([\s\S]*?)<\/details>/)[1]
    expect(firstDetails).toContain('招募详情')
    expect(firstDetails).toContain('is-selected')
    expect(firstDetails).toContain('先锋干员')
    expect(firstDetails).toContain('可用 1 张加急许可完成')
    expect(firstDetails).toContain('将1 号公招位的标签带入公招计算')
    expect(firstDetails).toContain('5★ 保底')
    expect(firstDetails).toContain('德克萨斯')
    expect(firstDetails).toContain('古米')
    expect(firstDetails).toContain('/avatar/%E5%8F%A4%E7%B1%B3.webp')
    expect(html).toContain('高级资深干员')
    expect(html).toContain('6★ 必出')
    expect(html).toContain('（未持有）')
    expect(html).toContain('能天使')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('手动选择入口显示在详情外，区分待选择与等待执行', async () => {
    const html = clean(
      await render({
        slots: boardRows(),
        manualItems: [
          { id: 3, slot: 1, status: 'awaiting_choice' },
          { id: 4, slot: 2, status: 'queued' }
        ]
      })
    )
    const collapsed = html.replace(/<details[^>]*>[\s\S]*?<\/details>/g, '')
    expect(collapsed).toContain('1 号公招位，选择标签')
    expect(collapsed).toContain('2 号公招位，等待执行')
    expect(collapsed).not.toContain('德克萨斯')
  })

  it('没有任何记录时四个位置都保留未知状态', async () => {
    const html = clean(await render())
    expect(html.match(/等待公招记录/g)).toHaveLength(4)
    expect(html).not.toContain('<details')
    expect(html).not.toMatch(/00:00:00|undefined|NaN/)
  })
})
