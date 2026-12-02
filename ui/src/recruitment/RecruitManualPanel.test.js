import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import RecruitManualPanel, {
  bestCombinationForTags,
  toggleTagSelection
} from './RecruitManualPanel.vue'

const render = (props = {}) =>
  renderToString(
    createSSRApp({
      render: () =>
        h(RecruitManualPanel, {
          items: [],
          poolRoster: {},
          saving: false,
          choosingId: null,
          error: '',
          feedback: null,
          ...props
        })
    })
  )

const clean = (html) => html.replace(/ data-v-\w+/g, '')

function candidate(index, stars = 6) {
  return { char_id: 'char_' + index, name: '候选' + index, stars }
}

function sampleItem(overrides = {}) {
  const candidates = [candidate(1), candidate(2), candidate(3)]
  return {
    id: 7,
    slot: 2,
    status: 'awaiting_choice',
    reason: 'manual_rare_tag',
    tag_group_id: 'group-one',
    tags: ['高级资深干员', '资深干员', '输出', '生存', '快速复活'],
    observed_at: 1793102000,
    expected_star: null,
    selected_tags: null,
    duration_minutes: null,
    combinations: [
      {
        tags: ['高级资深干员', '输出'],
        stars: 6,
        candidates
      },
      {
        tags: ['资深干员', '快速复活'],
        stars: 5,
        candidates: [candidate(4, 5)]
      },
      {
        tags: ['输出', '生存'],
        stars: 4,
        candidates: [candidate(5, 4)]
      }
    ],
    recommended: { tags: ['高级资深干员', '输出'], stars: 6, candidates },
    status_detail: null,
    created_at: 1793102000,
    updated_at: 1793102000,
    ...overrides
  }
}

function seniorItem(overrides = {}) {
  const candidates = [candidate(30, 5), candidate(31, 5)]
  return sampleItem({
    tags: ['资深干员', '输出', '生存', '近战位', '远程位'],
    combinations: [{ tags: ['资深干员', '输出'], stars: 5, candidates }],
    recommended: { tags: ['资深干员', '输出'], stars: 5, candidates },
    ...overrides
  })
}

function ordinaryItem(overrides = {}) {
  const candidates = [candidate(20, 4), candidate(21, 4)]
  return sampleItem({
    tags: ['输出', '生存', '近战位', '远程位', '治疗'],
    combinations: [
      { tags: ['输出', '生存'], stars: 4, candidates },
      { tags: ['输出'], stars: 4, candidates: [candidates[0]] },
      { tags: ['生存'], stars: 3, candidates: [candidate(22, 3)] }
    ],
    recommended: { tags: ['输出', '生存'], stars: 4, candidates },
    ...overrides
  })
}

function oneStarItem(overrides = {}) {
  const candidates = [{ char_id: 'char_robot', name: 'Lancet-2', stars: 1 }]
  return sampleItem({
    tags: ['支援机械', '近战位', '远程位', '生存', '输出'],
    combinations: [{ tags: ['支援机械'], stars: 1, candidates }],
    recommended: { tags: ['支援机械'], stars: 1, candidates },
    ...overrides
  })
}

const countTags = (html) => (html.match(/(?:^|[\s"])manual__tag(?=[\s"])/g) || []).length
const countCombos = (html) => (html.match(/(?:^|[\s"])manual__combo(?=[\s"])/g) || []).length

describe('bestCombinationForTags', () => {
  const combinations = [
    { tags: ['输出'], stars: 4 },
    { tags: ['输出', '生存'], stars: 4 },
    { tags: ['高级资深干员', '输出'], stars: 6 },
    { tags: ['生存', '近战位'], stars: 3 }
  ]

  it('精确组合优先', () => {
    expect(bestCombinationForTags(combinations, ['输出', '生存'])).toEqual({
      combo: combinations[1],
      fallback: false
    })
  })

  it('无精确组合时取子集中保底最高的组合', () => {
    expect(bestCombinationForTags(combinations, ['高级资深干员', '输出', '生存'])).toEqual({
      combo: combinations[2],
      fallback: true
    })
  })

  it('保底星级相同时取标签更少的组合', () => {
    expect(bestCombinationForTags(combinations, ['输出', '生存', '近战位'])).toEqual({
      combo: combinations[0],
      fallback: true
    })
  })

  it('没有可用子集或输入缺失时返回 null', () => {
    expect(bestCombinationForTags(combinations, ['治疗'])).toBeNull()
    expect(bestCombinationForTags(undefined, ['输出'])).toBeNull()
    expect(bestCombinationForTags(combinations, [])).toBeNull()
  })
})

describe('toggleTagSelection', () => {
  it('最多保留 3 个标签，重复点击取消', () => {
    let tags = []
    tags = toggleTagSelection(tags, '高级资深干员')
    tags = toggleTagSelection(tags, '输出')
    tags = toggleTagSelection(tags, '生存')
    expect(tags).toEqual(['高级资深干员', '输出', '生存'])
    expect(toggleTagSelection(tags, '快速复活')).toEqual(tags)
    expect(toggleTagSelection(tags, '输出')).toEqual(['高级资深干员', '生存'])
  })

  it('忽略空值与非法输入', () => {
    expect(toggleTagSelection(null, '输出')).toEqual(['输出'])
    expect(toggleTagSelection(null, '')).toEqual([])
    expect(toggleTagSelection(['a', null, 3], '')).toEqual(['a'])
    expect(toggleTagSelection(['a', 'b', 'c'], 'd', 2)).toEqual(['a', 'b', 'c'])
  })
})

describe('手动选择工作台', () => {
  it('五个标签和提交操作可直接使用，可展开查看备选组合和森空岛持有状态', async () => {
    const html = clean(
      await render({
        items: [sampleItem()],
        poolRoster: {
          char_1: { owned: false, potential: null },
          char_2: { owned: true, potential: 6 }
        }
      })
    )
    expect(html).toContain('id="recruit-manual-slot-2"')
    expect(html).toContain('选择公招标签')
    expect(html).toContain('2 号公招位 · 待选择')
    expect(html).toContain('aria-label="2 号公招位，选择标签，最多 3 个"')
    expect(countTags(html)).toBe(5)
    expect(countCombos(html)).toBe(3)
    const collapsed = html.replace(/<details[^>]*>[\s\S]*?<\/details>/g, '')
    expect(countTags(collapsed)).toBe(5)
    expect(collapsed).toContain('交给 Mower 执行')
    expect(countCombos(collapsed)).toBe(0)
    expect(collapsed).not.toContain('候选1')
    expect(html).toContain('查看可选组合')
    expect(html).toContain('推荐')
    expect(html).toContain('6★')
    expect(html).toContain('6★ 必得')
    expect(html).toContain('招募时长 9 小时')
    expect(html).toContain('保底星级候选干员（3 位）')
    expect(html).toContain('高级资深干员标签会保留')
    expect(html).toContain('未持有')
    expect(html).toContain('满潜')
    expect(html).toContain('交给 Mower 执行')
    expect(html).toContain('跳过本次')
    expect(html).toContain('已选标签 2/3')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('资深组合在 9 小时显示必得与免划说明，普通组合只写组合保底', async () => {
    const seniorHtml = clean(await render({ items: [seniorItem()] }))
    expect(seniorHtml).toContain('5★ 必得')
    expect(seniorHtml).toContain('招募时长 9 小时')
    expect(seniorHtml).toContain('资深干员标签会保留')
    expect(seniorHtml).not.toContain('组合保底')

    const ordinaryHtml = clean(await render({ items: [ordinaryItem()] }))
    expect(ordinaryHtml).toContain('4★ 组合保底')
    expect(ordinaryHtml).toContain('保底星级候选干员（2 位）')
    expect(ordinaryHtml).toContain('标签全部保留时，结果至少为此星级')
    expect(ordinaryHtml).toContain('招募时长 9 小时')
    expect(ordinaryHtml).not.toContain('必得')
  })

  it('一星支援机械组合提示 3 小时 50 分招募时长', async () => {
    const html = clean(await render({ items: [oneStarItem()] }))
    expect(html).toContain('组合保底')
    expect(html).toContain('招募时长 3 小时 50 分')
    expect(html).not.toContain('必得')
  })

  it('所选标签无精确组合时按子集组合计算保底并说明，候选超过 12 位显示剩余数量', async () => {
    const candidates = Array.from({ length: 14 }, (_, index) => candidate(index + 10))
    const item = sampleItem({
      tags: ['高级资深干员', '输出', '生存', '近战位', '远程位'],
      combinations: [{ tags: ['高级资深干员'], stars: 6, candidates }],
      recommended: {
        tags: ['高级资深干员', '输出'],
        stars: 6,
        candidates
      }
    })
    const html = clean(await render({ items: [item] }))
    expect(html).toContain('保底星级按「高级资深干员」计算')
    expect(html).toContain('另有 2 位')
    expect(html).toContain('保底星级候选干员（14 位）')
  })

  it('已入队的记录提供执行入口，提交进行中只显示进度', async () => {
    const queued = sampleItem({
      status: 'queued',
      selected_tags: ['高级资深干员', '输出'],
      expected_star: 6,
      status_detail: 'no_permit'
    })
    const queuedHtml = clean(await render({ items: [queued] }))
    expect(queuedHtml).toContain('等待执行')
    expect(queuedHtml).toContain('招聘许可不足，等待执行')
    expect(queuedHtml).toContain('立即执行')
    expect(queuedHtml).toContain('manual__compact')
    expect(queuedHtml).not.toContain('交给 Mower 执行')

    const deliveringHtml = clean(
      await render({ items: [sampleItem()], saving: true, choosingId: 7 })
    )
    expect(deliveringHtml).toContain('正在保存更改')
    expect(deliveringHtml).toContain('aria-busy="true"')
    expect(deliveringHtml).not.toContain('已提交')
    expect(deliveringHtml).toContain('manual__waiting')
  })

  it('没有待处理记录时不渲染任何内容，有反馈或错误时正确呈现', async () => {
    const empty = clean(await render())
    expect(empty.trim()).not.toContain('manual')

    const withFeedback = clean(
      await render({
        items: [sampleItem()],
        feedback: { tone: 'info', text: '已保存选择，Mower 启动后执行' }
      })
    )
    expect(withFeedback).toContain('已保存选择，Mower 启动后执行')

    const withError = clean(
      await render({ items: [sampleItem()], error: '提交手动选择失败，请重试' })
    )
    expect(withError).toContain('提交手动选择失败，请重试')

    const finished = clean(
      await render({
        items: [],
        feedback: { tone: 'success', text: 'Mower 已在 2 号公招位开始招募' }
      })
    )
    expect(finished).toContain('role="status"')
    expect(finished).toContain('Mower 已在 2 号公招位开始招募')
    expect(finished).not.toContain('交给 Mower 执行')
  })
})
