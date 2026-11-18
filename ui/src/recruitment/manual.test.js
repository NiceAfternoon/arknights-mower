import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRecruitmentManual, emptyManual, normalizeManual } from './manual'

afterEach(() => vi.useRealTimers())

function item(overrides = {}) {
  return {
    id: 7,
    slot: 2,
    status: 'awaiting_choice',
    reason: 'manual_rare_tag',
    tag_group_id: 'a'.repeat(64),
    tags: ['高级资深干员', '资深干员', '近战位', '输出', '生存'],
    observed_at: 1793100000,
    expected_star: 6,
    selected_tags: null,
    duration_minutes: null,
    combinations: [
      {
        tags: ['高级资深干员', '输出'],
        stars: 6,
        candidates: [{ char_id: 'char_103_angel', name: '能天使', stars: 6 }]
      }
    ],
    recommended: {
      tags: ['高级资深干员', '输出'],
      stars: 6,
      candidates: [{ char_id: 'char_103_angel', name: '能天使', stars: 6 }]
    },
    status_detail: null,
    created_at: 1793100000,
    updated_at: 1793100000,
    ...overrides
  }
}

describe('公招手动选择', () => {
  it('只在有 items 数组时接受响应，并裁剪非法组合与字段', () => {
    const data = normalizeManual({
      generated_at: 1793100000,
      items: [
        item(),
        item({
          id: 8,
          recommended: null,
          combinations: [{ tags: 'bad' }, { tags: ['输出'], stars: 9 }]
        }),
        { id: 'bad' }
      ]
    })
    expect(data.items).toHaveLength(2)
    expect(data.items[0].combinations).toHaveLength(1)
    expect(data.items[1].combinations).toEqual([])
    expect(data.items[1].recommended).toBeNull()
    expect(() => normalizeManual(null)).toThrow()
    expect(emptyManual()).toEqual({ generated_at: null, items: [] })
  })

  it('读取与提交使用手动处理接口，成功后合并同一条记录', async () => {
    const chosen = item({
      status: 'queued',
      selected_tags: ['高级资深干员', '输出'],
      duration_minutes: 540
    })
    const client = {
      get: vi.fn().mockResolvedValue({ data: { generated_at: 1793100000, items: [item()] } }),
      post: vi.fn().mockResolvedValue({ data: { item: chosen, scheduled: true } }),
      delete: vi.fn().mockResolvedValue({ data: { item: item({ status: 'cancelled' }) } })
    }
    const page = createRecruitmentManual(client)
    await page.load()
    expect(page.data.value.items).toHaveLength(1)
    const result = await page.choose(7, ['高级资深干员', '输出'])
    expect(result.scheduled).toBe(true)
    expect(page.data.value.items[0].status).toBe('queued')
    expect(client.post).toHaveBeenCalledWith(
      expect.stringContaining('/recruitment/manual'),
      {
        id: 7,
        tags: ['高级资深干员', '输出']
      },
      { timeout: 15000 }
    )
    await page.cancel(7)
    expect(page.data.value.items).toHaveLength(0)
  })

  it('提交失败保留原记录并给出可重试提示', async () => {
    const client = {
      get: vi.fn().mockResolvedValue({ data: { generated_at: 1793100000, items: [item()] } }),
      post: vi.fn().mockRejectedValue(new Error('offline')),
      delete: vi.fn()
    }
    const page = createRecruitmentManual(client)
    await page.load()
    const result = await page.choose(7, ['输出'])
    expect(result).toBeNull()
    expect(page.data.value.items).toHaveLength(1)
    expect(page.error.value).toContain('提交手动选择失败')
    expect(page.saving.value).toBe(false)
  })

  it('旧请求不覆盖新数据，卸载后不再请求', async () => {
    let complete
    const client = {
      get: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              complete = resolve
            })
        )
        .mockResolvedValueOnce({ data: { generated_at: 2, items: [] } }),
      post: vi.fn(),
      delete: vi.fn()
    }
    const page = createRecruitmentManual(client)
    const stale = page.load()
    const current = page.load()
    complete({ data: { generated_at: 1, items: [item()] } })
    await stale
    await current
    expect(page.data.value.items).toHaveLength(0)
    page.dispose()
    await page.load()
    expect(client.get).toHaveBeenCalledTimes(2)
  })
})
