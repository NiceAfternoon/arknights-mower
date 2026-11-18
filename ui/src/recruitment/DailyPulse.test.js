import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DailyPulse from './DailyPulse.vue'
import { mowerDarkCssVariables, mowerLightCssVariables } from '@/theme/mower'

const chartState = vi.hoisted(() => ({ props: [], mounts: 0 }))
vi.mock('vue-echarts', () => ({
  default: {
    name: 'VChart',
    props: ['option', 'autoresize'],
    setup(props) {
      chartState.mounts += 1
      chartState.props.push(props)
      return () => null
    }
  }
}))

beforeEach(() => {
  chartState.props = []
  chartState.mounts = 0
})

function day(date, extra = {}) {
  return {
    date,
    tag_groups: 4,
    starts: 2,
    results: 2,
    refreshes: 0,
    top: 0,
    senior: 0,
    four_plus_groups: 1,
    ...extra
  }
}

const DAYS = [
  day('2026-10-27', { tag_groups: 4, starts: 3, results: 2, senior: 1 }),
  day('2026-10-28', { tag_groups: 5, starts: 2, results: 3, top: 2 }),
  day('2026-10-29', { tag_groups: 3, starts: 1, results: 0 })
]

async function render(daily, theme = 'light') {
  const app = createSSRApp(DailyPulse, { daily, theme })
  return renderToString(app)
}

function lastOption() {
  return chartState.props.at(-1)?.option
}

describe('每日统计图', () => {
  it('渲染三条主线，稀有标签 用散点标记并给出图例说明', async () => {
    const html = await render({ timezone: 'Asia/Shanghai', days: DAYS, truncated: false })
    expect(chartState.mounts).toBe(1)
    expect(html).toContain('每日统计')
    expect(html).toContain('标签组')
    expect(html).toContain('开招')
    expect(html).toContain('出货')
    expect(html).toContain('高资日')
    expect(html).toContain('资深日')
    expect(html).toContain('3 天 · Asia/Shanghai')
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="每日公招走势，共 3 天')
    expect(html).toContain('高资 1 天')
    expect(html).toContain('资深 1 天')

    const option = lastOption()
    expect(option.series.map((series) => series.name)).toEqual([
      '标签组',
      '开招',
      '出货',
      '高资',
      '资深'
    ])
    expect(option.series[0].type).toBe('line')
    expect(option.series[0].areaStyle.color).toBe(mowerLightCssVariables['--mower-primary-block'])
    expect(option.series[0].data).toEqual([4, 5, 3])
    expect(option.series[1].data).toEqual([3, 2, 1])
    expect(option.series[2].data).toEqual([2, 3, 0])
    expect(option.xAxis.data).toEqual(['10-27', '10-28', '10-29'])
  })

  it('稀缺 tag 以散点标记当天次数，便于 tooltip 说明', async () => {
    await render({ timezone: 'Asia/Shanghai', days: DAYS, truncated: false })
    const option = lastOption()
    expect(option.series[3].data).toEqual([null, 2, null])
    expect(option.series[4].data).toEqual([1, null, null])
    expect(option.series[3].symbol).toBe('circle')
    expect(option.series[3].lineStyle.width).toBe(0)
  })

  it('深色主题使用提亮后的图表颜色', async () => {
    const html = await render({ timezone: 'Asia/Shanghai', days: DAYS, truncated: false }, 'dark')
    expect(html).toContain('每日统计')
    const option = lastOption()
    expect(option.series[0].lineStyle.color).toBe(mowerDarkCssVariables['--mower-primary'])
    expect(option.series[1].lineStyle.color).toBe(mowerDarkCssVariables['--mower-info'])
    expect(option.series[2].lineStyle.color).toBe(mowerDarkCssVariables['--mower-text-muted'])
    expect(new Set(option.series.slice(0, 3).map((series) => series.lineStyle.color)).size).toBe(3)
    expect(option.series[3].itemStyle.color).toBe(mowerDarkCssVariables['--mower-warning'])
    expect(option.series[4].itemStyle.borderColor).toBe(mowerDarkCssVariables['--mower-error'])
    expect(option.xAxis.axisLabel.color).toBe(mowerDarkCssVariables['--mower-text-muted'])
    expect(option.tooltip.backgroundColor).toBe(mowerDarkCssVariables['--mower-surface'])
  })

  it('没有每日数据时不挂载图表，只显示一行空态', async () => {
    const html = await render({ timezone: 'Asia/Shanghai', days: [], truncated: false })
    expect(chartState.mounts).toBe(0)
    expect(html).toContain('还没有每日记录')
    expect(html).not.toContain('role="img"')
  })

  it('最多绘制最近 90 天并标注较早记录未显示', async () => {
    const many = Array.from({ length: 100 }, (_, index) => {
      const date = new Date(Date.UTC(2026, 6, 1 + index))
      return day(date.toISOString().slice(0, 10))
    })
    const html = await render({ timezone: 'Asia/Shanghai', days: many, truncated: true })
    expect(html).not.toContain('truncated')
    expect(html).toContain('较早记录未显示')
    expect(lastOption().xAxis.data).toHaveLength(90)
    expect(lastOption().xAxis.data[0]).toBe('07-11')
    expect(lastOption().xAxis.axisLabel.interval).toBe(14)
  })
})
