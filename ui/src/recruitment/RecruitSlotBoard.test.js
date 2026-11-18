import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitSlotBoard, { ringDash, slotTiming } from './RecruitSlotBoard.vue'

const render = (props = {}) =>
  renderToString(
    createSSRApp({ render: () => h(RecruitSlotBoard, { slots: [], manualItems: [], ...props }) })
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
        { tag: '费用回复' },
        { tag: '近战位' },
        { tag: '输出' },
        { tag: '生存' }
      ],
      selected_tags: ['先锋干员', '费用回复'],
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
    slotRow({ slot: 3, state: 'available', observed_at: now - 60 }),
    slotRow({ slot: 4, state: 'locked', observed_at: now - 60 })
  ]
}

describe('slotTiming', () => {
  it('招募中按剩余秒数给出倒计时与环比例', () => {
    const now = 1793102400
    const timing = slotTiming(
      { state: 'recruiting', started_at: now - 1800, expected_finish_at: now + 3600 },
      now
    )
    expect(timing.mode).toBe('countdown')
    expect(timing.text).toBe('01:00:00')
    expect(timing.ratio).toBeCloseTo(3600 / 5400)
    expect(timing.note).toContain('预计完成')
  })

  it('已经超过预计时间时提示等待 Mower 收取', () => {
    const now = 1793102400
    const timing = slotTiming({ state: 'recruiting', expected_finish_at: now - 60 }, now)
    expect(timing.mode).toBe('note')
    expect(timing.text).toBe('应已完成 · 等 Mower 收取')
    expect(timing.ratio).toBeNull()
  })

  it('缺少完成时间或数据非法时给出未知说明，不产生 NaN', () => {
    const now = 1793102400
    expect(slotTiming({ state: 'recruiting' }, now).text).toBe('记录开招时间后显示倒计时')
    const broken = slotTiming(
      { state: 'recruiting', expected_finish_at: Number.NaN, started_at: Number.NaN },
      Number.NaN
    )
    expect(broken.text).toBe('记录开招时间后显示倒计时')
    expect(broken.mode).toBe('note')
  })

  it('按状态区分完成、空闲、锁定与未观察', () => {
    const now = 1793102400
    expect(slotTiming({ state: 'completed', expected_finish_at: now - 60 }, now).text).toContain(
      '完成于'
    )
    expect(slotTiming({ state: 'completed' }, now).text).toBe('等待 Mower 领取')
    expect(slotTiming({ state: 'available' }, now).text).toBe('可以开始招募')
    expect(slotTiming({ state: 'locked' }, now).text).toBe('未解锁')
    expect(slotTiming({ state: 'unknown' }, now).text).toBe('运行公招后显示状态')
  })

  it('环比例限制在 0 到 1 之间', () => {
    expect(ringDash(Number.NaN)).toBe('')
    expect(ringDash(-1)).toBe('0 ' + 2 * Math.PI * 16)
    expect(ringDash(2)).toBe(2 * Math.PI * 16 + ' ' + 2 * Math.PI * 16)
  })
})

describe('公招位看板', () => {
  it('2×2 四张卡按 1 至 4 号排列，显示状态、tag、已选与最近获得的干员', async () => {
    const html = clean(await render({ slots: boardRows() }))
    expect(html.indexOf('1 号公招位')).toBeLessThan(html.indexOf('2 号公招位'))
    expect(html.indexOf('2 号公招位')).toBeLessThan(html.indexOf('3 号公招位'))
    expect(html.indexOf('3 号公招位')).toBeLessThan(html.indexOf('4 号公招位'))
    expect(html.match(/class="slot__name"/g) || []).toHaveLength(4)
    expect(html).not.toContain('SLOT 0')
    expect(html).not.toContain('slot__numeral')
    expect(html).toContain('招募中')
    expect(html).toContain('招募完成')
    expect(html).toContain('空闲')
    expect(html).toContain('未解锁')
    expect(html).toContain('先锋干员')
    expect(html).toContain('费用回复')
    expect(html).toContain('is-selected')
    expect(html).toContain('古米')
    expect(html).toContain('★★★★')
    expect(html).toContain('/avatar/%E5%8F%A4%E7%B1%B3.webp')
    expect(html).toContain('能天使')
    expect(html).toContain('★★★★★★')
    expect(html).toMatch(/\d{2}:\d{2}:\d{2}/)
    expect(html).toContain('预计完成')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('稀有标签 用短名票签并保留完整标题', async () => {
    const rows = boardRows()
    rows[2] = slotRow({
      slot: 3,
      state: 'available',
      tags: [{ tag: '高级资深干员' }, { tag: '治疗' }]
    })
    const html = clean(await render({ slots: rows }))
    expect(html).toContain('高资')
    expect(html).toContain('高级资深干员（稀有标签）')
    expect(html).toContain('rc-tag--rare')
  })

  it('招募中但缺少完成时间时显示记录开招时间后显示倒计时', async () => {
    const rows = boardRows()
    rows[0] = slotRow({ slot: 1, state: 'recruiting', observed_at: 1793102000 })
    const html = clean(await render({ slots: rows }))
    expect(html).toContain('记录开招时间后显示倒计时')
  })

  it('超过预计完成时间时提示应已完成', async () => {
    const now = Date.now() / 1000
    const rows = boardRows(now)
    rows[0] = slotRow({
      slot: 1,
      state: 'recruiting',
      observed_at: now - 300,
      started_at: now - 7200,
      expected_finish_at: now - 60
    })
    const html = clean(await render({ slots: rows }))
    expect(html).toContain('应已完成 · 等 Mower 收取')
  })

  it('有待处理记录时显示角标并区分等待执行', async () => {
    const html = clean(
      await render({
        slots: boardRows(),
        manualItems: [
          { id: 3, slot: 1, status: 'awaiting_choice' },
          { id: 4, slot: 2, status: 'queued' }
        ]
      })
    )
    expect(html).toContain('待处理')
    expect(html).toContain('等待执行')
    expect(html.match(/slot__bookmark/g) || []).toHaveLength(2)
  })

  it('完全未知时显示占位说明，不出现假零或破折号墙', async () => {
    const html = clean(await render())
    expect(html.match(/运行公招后显示状态/g) || []).toHaveLength(4)
    expect(html.match(/运行公招后显示标签/g) || []).toHaveLength(4)
    expect(html.match(/最近获得的干员未记录/g) || []).toHaveLength(4)
    expect(html).not.toMatch(/undefined|NaN/)
  })
})
