import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RecruitHero from './RecruitHero.vue'
import { emptyOverview } from './overview'

const render = async (props = {}) =>
  (await renderToString(createSSRApp({ render: () => h(RecruitHero, props) }))).replace(
    / data-v-\w+/g,
    ''
  )

function overviewOf(states) {
  const data = emptyOverview()
  data.generated_at = 1793102400
  data.slots = data.slots.map((slot, index) => ({
    ...slot,
    state: states[index] || 'unknown',
    observed_at: 1793102000
  }))
  return data
}

function inventoryOf(count, observedAt = 1793102000) {
  return {
    account_known: false,
    items: [
      { item_id: '7001', name: '招聘许可', count, observed_at: observedAt, source: 'warehouse' }
    ]
  }
}

afterEach(() => {
  vi.useRealTimers()
  delete globalThis.window
})

describe('公招 Hero', () => {
  it('显示标题与刷新记录按钮，移除装饰副标题', async () => {
    const html = await render({ readAt: 1793102400 })
    expect(html).not.toContain('RECRUIT')
    expect(html).toContain('id="recruit-hero-title"')
    expect(html).toContain('公开招募')
    expect(html).not.toContain('hero__subtitle')
    expect(html).toContain('刷新记录')
    expect(html).not.toMatch(/undefined|NaN/)
  })

  it('总览摘要显示全部公招位共用的刷新次数，零次仍可辨认', async () => {
    const html = await render({ office: { latest: { available: 0, capacity: 3 } } })
    expect(html).toContain('可用刷新')
    expect(html).toContain('<strong>0 / 3</strong>')
    expect(html).toContain('全部公招位共用')
  })

  it('调整设置链接保留授权与当前查询参数，支持浏览器新标签打开', async () => {
    globalThis.window = {
      location: new URL(
        'http://localhost/record/recruitment?token=local-test-token&instance_name=example&view=results'
      )
    }
    const html = await render()
    expect(html).toContain(
      'href="/task-settings?token=local-test-token&amp;instance_name=example&amp;view=results#task-recruit"'
    )
  })

  it('分别标注记录读取时间和游戏观察时间，未读取时保留未知', async () => {
    const html = await render({
      readAt: 1793102400,
      overview: overviewOf(['available'])
    })
    expect(html).toMatch(/记录读取于 \d{2}\/\d{2} \d{2}:\d{2}/)
    expect(html).toMatch(/最近观察 \d{2}\/\d{2} \d{2}:\d{2}/)
    const fresh = await render()
    expect(fresh).toContain('正在读取公招记录')
    expect(fresh).toContain('运行公招后显示各公招位状态')
    expect(fresh).not.toContain('记录读取于')
  })

  it('按状态汇总数量，不把缺失公招位计为空闲', async () => {
    const html = await render({
      overview: overviewOf(['recruiting', 'recruiting', 'available'])
    })
    expect(html).toContain('公招状态汇总')
    expect(html).toContain('招募中</span><strong>2</strong>')
    expect(html).toContain('空闲</span><strong>1</strong>')
    expect(html).toContain('招募完成</span><strong>0</strong>')
    expect(html).toContain('未观察</span><strong>1</strong>')
    expect(html).not.toContain('hero__slot-number')
  })

  it('显示最早的已知预计完成，时间已过时仍保留招募中状态', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1800000000000)
    const overview = overviewOf(['recruiting', 'recruiting', 'recruiting', 'locked'])
    overview.slots[0].expected_finish_at = 1800007200
    overview.slots[1].expected_finish_at = 1800003600
    let html = await render({ overview })
    expect(html).toContain('2 号预计完成于')
    expect(html).not.toContain('另有记录开招时间后显示倒计时')
    expect(html).not.toContain('下次预计完成 1 号')
    vi.setSystemTime(1800003601000)
    html = await render({ overview })
    expect(html).toContain('2 号预计已完成，等待 Mower 收取')
    expect(html).toContain('招募中</span><strong>3</strong>')
    expect(html).toContain('招募完成</span><strong>0</strong>')
  })

  it('仅待选择项提供处理入口，等待执行单列，空队列说明范围', async () => {
    const html = await render({ pendingCount: 1, queuedCount: 2 })
    expect(html).toContain('1 组稀有标签待选择')
    expect(html).toContain('hero__pending')
    expect(html).toContain('2 组等待执行')
    const queuedOnly = await render({ queuedCount: 1 })
    expect(queuedOnly).not.toContain('hero__pending')
    expect(queuedOnly).toContain('1 组等待执行')
    expect(queuedOnly).toContain('查看待执行招募')
    const empty = await render()
    expect(empty).toContain('无待选择标签')
    expect(empty).not.toContain('等待执行')
  })

  it('展示仓库公招券及来源，区分零库存、未知数量和未知时间', async () => {
    const known = await render({ inventory: inventoryOf(123) })
    expect(known).toContain('hero__permit-count">123</strong>')
    expect(known).toContain('公招券库存')
    expect(known).toContain('仓库记录')
    expect(known).toContain('当前档案的仓库记录')
    expect(known).toMatch(/记录于 \d{2}\/\d{2} \d{2}:\d{2}/)
    const zero = await render({ inventory: inventoryOf(0, null), readAt: 1793102400 })
    expect(zero).toContain('hero__permit-count">0</strong>')
    expect(zero).toContain('记录时间未知')
    const unknown = await render({ inventory: inventoryOf(null) })
    expect(unknown).toContain('hero__permit-count">—</strong>')
    expect(unknown).toContain('扫描仓库后显示库存')
    expect(unknown).not.toContain('hero__permit-count">0</strong>')
  })

  it('未读取或读取失败的队列不显示为空队列', async () => {
    const unknown = await render({ pendingKnown: false })
    expect(unknown).toContain('正在读取待选择标签')
    expect(unknown).not.toContain('无待选择标签')
    const failed = await render({ pendingError: '读取失败' })
    expect(failed).toContain('待选择记录更新失败')
    expect(failed).not.toContain('无待选择标签')
  })

  it('库存读取失败时保留已知数量，并给出读取状态', async () => {
    const saved = await render({ inventory: inventoryOf(37), inventoryError: '读取失败' })
    expect(saved).toContain('hero__permit-count">37</strong>')
    expect(saved).toContain('读取失败 · 保留上次记录')
    const failed = await render({ inventoryError: '读取失败' })
    expect(failed).toContain('库存读取失败')
    expect(failed).not.toContain('hero__permit-count">0</strong>')
    const loading = await render({ inventoryLoading: true })
    expect(loading).toContain('库存读取中')
  })

  it('展示现有设置与编辑入口，保留小数间隔和五星唯一组合规则', async () => {
    const settings = {
      recruit_enable: true,
      recruit_gap: 0.25,
      recruitment_permit: 30,
      recruit_auto_5: 2,
      recruit_auto_only5: true,
      recruit_robot: true
    }
    const html = await render({ settings })
    expect(html).toContain('已启用')
    expect(html).toContain('0.25 小时')
    expect(html).toContain('30 张')
    expect(html).toContain('手动选择，唯一组合自动')
    expect(html).toContain('支援机械标签')
    expect(html).toContain('保留')
    expect(html).toContain('href="/task-settings#task-recruit"')
    const manual = await render({
      settings: {
        ...settings,
        recruit_enable: false,
        recruit_auto_only5: false,
        recruit_robot: false
      }
    })
    expect(manual).toContain('未启用')
    expect(manual).toContain('<dd>手动选择</dd>')
    expect(manual).toContain('<dd>不保留</dd>')
    const auto = await render({ settings: { ...settings, recruit_auto_5: 1 } })
    expect(auto).toContain('<dd>自动选择</dd>')
    expect(auto).not.toContain('唯一组合自动')
    const loading = await render({ settings, settingsLoading: true })
    expect(loading).not.toContain('30 张')
    expect(loading).not.toContain('已启用')
  })

  it('未观察时显示空状态，子视图保持紧凑模式', async () => {
    const empty = await render({ overview: emptyOverview() })
    expect(empty).toContain('公招位还没有记录')
    expect(empty).not.toContain('公招状态汇总')
    expect(empty).not.toMatch(/undefined|NaN/)
    const compact = await render({ compact: true })
    expect(compact).toContain('is-compact')
    expect(compact).toContain('公开招募')
  })

  it('刷新中禁用按钮并提示读取中', async () => {
    const html = await render({ refreshing: true })
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('读取中')
    expect(html).toContain('disabled')
  })
})
