import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OfficeRefresh from './OfficeRefresh.vue'
import { officeCurrent } from './office'

const observedAt = 1800000000
const latest = {
  available: 0,
  capacity: 3,
  remaining_seconds: 19063,
  next_refresh_at: observedAt + 19063,
  progress_percent: 44,
  observed_at: observedAt,
  source: 'office'
}
const office = {
  latest,
  recovered_count: 12,
  estimated_full_seconds: 3.5 * 3600,
  estimated_missed_refreshes: 0.37
}

afterEach(() => vi.useRealTimers())

describe('公招刷新次数', () => {
  it('显示零次可用刷新、44%进度和5小时17分43秒恢复倒计时', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(observedAt * 1000)
    const html = await renderToString(createSSRApp(OfficeRefresh, { office }))
    expect(html).toContain('可用刷新次数')
    expect(html).toMatch(/rc-num[^>]*>0</)
    expect(html).toContain('/ 3')
    expect(html).toContain('05:17:43')
    expect(html).toContain('44%')
    expect(html).toContain('aria-valuenow="44"')
    expect(html).toContain('3.5')
    expect(html).toContain('期间恢复次数')
    expect(html).toContain('全部公招位共用')
  })

  it('到预计恢复时间只更新提示，记录余额保持零', () => {
    const current = officeCurrent(latest, latest.next_refresh_at)
    expect(current.nextText).toBe('预计已恢复')
    expect(current.available).toBe(0)
    expect(current.progress).toBe(44)
  })

  it('刷新次数已满时显示恢复暂停后的继续条件', async () => {
    const html = await renderToString(
      createSSRApp(OfficeRefresh, {
        office: {
          ...office,
          latest: {
            ...latest,
            available: 3,
            remaining_seconds: null,
            next_refresh_at: null,
            progress_percent: null
          }
        }
      })
    )
    expect(html).toContain('刷新次数已满')
    expect(html).toContain('使用后继续恢复')
    expect(html).not.toContain('下一次恢复（预计）')
    expect(html).not.toContain('progressbar')
  })

  it('公招读取余额后保留办公室进度及其原始记录时间', () => {
    const current = officeCurrent(
      {
        ...latest,
        source: 'recruit',
        observed_at: observedAt + 60,
        remaining_seconds: 19003,
        progress_percent: null,
        office_observation: {
          observed_at: observedAt,
          progress_percent: 44,
          remaining_seconds: 19063
        }
      },
      observedAt + 60
    )
    expect(current.nextText).toBe('05:16:43')
    expect(current.progressObservedAt).toBe(observedAt)
    expect(current.observedAt).toBe(observedAt + 60)
  })

  it('当前范围内的真实零与缺少历史区间分别显示', async () => {
    const empty = await renderToString(createSSRApp(OfficeRefresh))
    expect(empty).toContain('Mower 进入公招和办公室后')
    expect(empty).toContain('—')
    const zero = await renderToString(
      createSSRApp(OfficeRefresh, {
        office: {
          latest,
          recovered_count: 0,
          estimated_full_seconds: 0,
          estimated_missed_refreshes: 0
        },
        filters: { start: observedAt - 86400, end: observedAt, slot: 2 }
      })
    )
    expect(zero).toContain('当前统计时间段 · 全部公招位')
    expect(zero).toMatch(/rc-num[^>]*>0<small/)
    expect(zero).not.toContain('2 号公招位')
  })
})
