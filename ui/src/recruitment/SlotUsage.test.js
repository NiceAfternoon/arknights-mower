import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import SlotUsage from './SlotUsage.vue'

describe('公招位使用情况', () => {
  it('显示各状态时长和招募占比，零空闲与没有记录的公招位分别显示', async () => {
    const total = {
      recruiting_seconds: 9 * 3600,
      completed_waiting_seconds: 3 * 3600,
      available_seconds: 0,
      observed_seconds: 12 * 3600,
      utilization_rate: 0.75
    }
    const html = await renderToString(
      createSSRApp(SlotUsage, {
        usage: {
          total,
          slots: [
            { slot: 1, ...total },
            { slot: 2, observed_seconds: 0, utilization_rate: null }
          ]
        }
      })
    )
    expect(html).toContain('75.00%')
    expect(html).toContain('9 小时')
    expect(html).toContain('3 小时')
    expect(html).toContain('0 小时')
    expect(html).toContain('2 号')
    expect(html).toContain('—')
    expect(html).toContain('按记录估算')
  })

  it('没有状态区间时给出记录方式，不显示零利用率', async () => {
    const html = await renderToString(createSSRApp(SlotUsage))
    expect(html).toContain('Mower 记录公招位状态后')
    expect(html).not.toContain('0.00%')
  })
})
