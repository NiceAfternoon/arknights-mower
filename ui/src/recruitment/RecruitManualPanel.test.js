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

const countTags = (html) => (html.match(/class="[^"]* manual__tag"/g) || []).length
const countCombos = (html) => (html.match(/class="[^"]*manual__combo"/g) || []).length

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

  it('保底星级相同时取 tag 更少的组合', () => {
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
  it('最多保留 3 个 tag，重复点击取消', () => {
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
  it('默认展示五个标签与当前保底，其他组合放在可展开的列表中', async () => {
    const html = clean(await render({ items: [sampleItem()] }))
    expect(html).not.toContain('RARE TAG · MANUAL')
    expect(html).toContain('选择公招标签')
    expect(html).toContain('待选择')
    expect(html).toContain('2 号公招位')
    expect(html).toContain('aria-label="2 号公招位，选择标签，最多 3 个"')
    expect(countTags(html)).toBe(5)
    expect((html.match(/aria-pressed="true"/g) || []).length).toBeGreaterThanOrEqual(3)
    expect(html).toContain('rc-tag--rare')
    expect(html).toContain('6★')
    expect(html).toContain('9 小时必得')
    expect(html).toContain('招募时长设为 9 小时，高级资深干员标签会保留')
    expect(html).toContain('9 小时必得 · 候选 3 位')
    expect(html).toContain('<details class="manual__combinations"><summary>可选组合</summary>')
    expect(html).toContain('推荐')
    expect(html).toContain('候选1')
    expect(html).toContain('9 小时')
    expect(html).toContain('交给 Mower 执行')
    expect(html).toContain('跳过本次')
    expect(html).toContain('已选标签 2/3')
    expect((html.match(/已选标签 2\/3/g) || []).length).toBe(1)
    expect(countCombos(html)).toBe(3)
    expect(html).not.toMatch(/undefined|NaN/)
    expect(html).not.toContain('第一步')
  })

  it('低星级结果仍显示组合保底及其成立条件', async () => {
    const item = sampleItem({
      tags: ['输出', '生存', '近战位', '远程位', '治疗'],
      combinations: [{ tags: ['输出', '生存'], stars: 3, candidates: [candidate(9, 3)] }],
      recommended: { tags: ['输出', '生存'], stars: 3, candidates: [candidate(9, 3)] }
    })
    const html = clean(await render({ items: [item] }))
    expect(html).toContain('3★')
    expect(html).toContain('组合保底')
    expect(html).toContain('标签全部保留时，结果至少为此星级')
    expect(html).not.toContain('必得')
  })

  it('资深组合在 9:00 显示必得与免划说明，值按组合星级', async () => {
    const html = clean(await render({ items: [seniorItem()] }))
    expect(html).toContain('9 小时必得')
    expect(html).toContain('招募时长设为 9 小时，资深干员标签会保留')
    expect(html).toContain('5★')
    expect(html).toContain('9 小时必得 · 候选 2 位')
    expect(html).not.toContain('组合保底')
  })

  it('普通组合只写组合保底，任何位置都不出现必得', async () => {
    const html = clean(await render({ items: [ordinaryItem()] }))
    expect(html).toContain('组合保底')
    expect(html).toContain('标签全部保留时，结果至少为此星级')
    expect(html).toContain('组合保底 · 候选 2 位')
    expect(html).toContain('招募时长 9 小时')
    expect(html).not.toContain('必得')
    expect(html).not.toMatch(/必得\s*[3456]★/)
  })

  it('1 星组合额外提示 3:50 与长时长会划掉标签', async () => {
    const html = clean(await render({ items: [oneStarItem()] }))
    expect(html).toContain('组合保底')
    expect(html).toContain('标签全部保留时，结果至少为此星级')
    expect(html).toContain('选择 3 小时 50 分招募一星干员')
    expect(html).toContain('3 小时 50 分')
    expect(html).not.toContain('必得')
  })

  it('组合快捷行同样区分 9 小时必得与组合保底', async () => {
    const html = clean(await render({ items: [sampleItem()] }))
    expect((html.match(/9 小时必得/g) || []).length).toBeGreaterThanOrEqual(3)
    expect(html).toContain('组合保底')
    expect(html).toContain('招募时长设为 9 小时，高级资深干员标签会保留')
  })

  it('所选标签无精确组合时按子集组合计算保底并说明', async () => {
    const item = sampleItem({
      tags: ['高级资深干员', '输出', '生存', '近战位', '远程位'],
      combinations: [{ tags: ['高级资深干员'], stars: 6, candidates: [candidate(40, 6)] }],
      recommended: {
        tags: ['高级资深干员', '输出'],
        stars: 6,
        candidates: [candidate(40, 6)]
      }
    })
    const html = clean(await render({ items: [item] }))
    expect(html).toContain('按所选标签中的 高级资深干员 组合计算保底')
    expect(html).toContain('manual__guarantee-note is-fallback')
    expect(html).toContain('已选标签 2/3')
  })

  it('候选超过 8 位时显示剩余数量', async () => {
    const candidates = Array.from({ length: 10 }, (_, index) => candidate(index + 10))
    const item = sampleItem({
      combinations: [{ tags: ['高级资深干员', '输出'], stars: 6, candidates }],
      recommended: { tags: ['高级资深干员', '输出'], stars: 6, candidates }
    })
    const html = clean(await render({ items: [item] }))
    expect(html).toContain('+2')
    expect(html).toContain('候选 10 位')
    expect(html).toContain('aria-label="候选干员 10 位"')
  })

  it('等待执行时收成紧凑状态条，不再渲染大面板', async () => {
    const item = sampleItem({
      status: 'queued',
      selected_tags: ['高级资深干员', '输出'],
      expected_star: 6,
      status_detail: 'no_permit'
    })
    const html = clean(await render({ items: [item] }))
    expect(html).toContain('等待执行')
    expect(html).toContain('2 号公招位')
    expect(html).toContain('已选')
    expect(html).toContain('高级资深干员')
    expect(html).toContain('输出')
    expect(html).toContain('等待 Mower 执行 · 许可不足')
    expect(html).toContain('立即执行')
    expect(html).toContain('跳过本次')
    expect(html).toContain('manual__compact')
    expect(html).not.toContain('选择公招标签')
    expect(html).not.toContain('交给 Mower 执行')
  })

  it('多个待处理记录各渲染一张工作台', async () => {
    const html = clean(
      await render({ items: [sampleItem({ id: 7 }), sampleItem({ id: 8, slot: 3 })] })
    )
    expect((html.match(/选择公招标签/g) || []).length).toBe(2)
    expect(html).toContain('2 号公招位')
    expect(html).toContain('3 号公招位')
  })

  it('没有待处理记录时不渲染任何内容', async () => {
    const html = clean(await render())
    expect(html.trim()).not.toContain('稀有标签')
    expect(html.trim()).not.toContain('manual')
  })

  it('展示提交反馈与错误文案', async () => {
    const offline = clean(
      await render({
        items: [sampleItem()],
        feedback: { tone: 'info', text: '已保存选择，Mower 启动后执行' },
        loading: false
      })
    )
    expect(offline).toContain('已保存选择，Mower 启动后执行')
    const failed = clean(await render({ items: [sampleItem()], error: '提交手动选择失败，请重试' }))
    expect(failed).toContain('提交手动选择失败，请重试')
  })

  it('提交瞬间显示等待 Mower 开始招募 的成功区，随后由父级数据收回紧凑条', async () => {
    const html = clean(await render({ items: [sampleItem()], saving: true, choosingId: 7 }))
    expect(html).toContain('等待 Mower 开始招募')
    expect(html).toContain('已提交')
    expect(html).toContain('已选标签')
    expect(html).toContain('Mower 已收到')
    expect(html).toContain('等待开招')
    expect(html).not.toContain('交给 Mower 执行')
    expect(html).not.toContain('忽略')
    expect(html).toContain('manual__waiting')
  })
})
