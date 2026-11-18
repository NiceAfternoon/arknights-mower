<script setup>
/**
 * 每日统计：近 90 天 标签组、开招与出货走势，稀有标签 用亮点标记。
 * 与 RecyclingStats 一样在本地注册 ECharts 模块，仅数据存在时渲染图表。
 */
import { computed } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart, BarChart } from 'echarts/charts'
import { TooltipComponent, GridComponent } from 'echarts/components'
import VChart from 'vue-echarts'
import { mowerDarkCssVariables, mowerLightCssVariables } from '@/theme/mower'
import { number } from './statistics'

use([CanvasRenderer, LineChart, BarChart, TooltipComponent, GridComponent])

const props = defineProps({
  daily: {
    type: Object,
    default: () => ({ timezone: 'Asia/Shanghai', days: [], truncated: false })
  },
  theme: { type: String, default: 'light' },
  showChart: { type: Boolean, default: true }
})

const palette = computed(() => {
  const theme = props.theme === 'dark' ? mowerDarkCssVariables : mowerLightCssVariables
  return {
    ink: theme['--mower-text'],
    muted: theme['--mower-text-muted'],
    line: theme['--mower-border'],
    grid: theme['--mower-divider'],
    paper: theme['--mower-surface'],
    accent: theme['--mower-primary'],
    accentArea: theme['--mower-primary-block'],
    starts: theme['--mower-info'],
    results: theme['--mower-text-muted'],
    rare: theme['--mower-warning'],
    red: theme['--mower-error']
  }
})

const days = computed(() => {
  const rows = Array.isArray(props.daily?.days) ? props.daily.days : []
  return rows.filter((day) => day && typeof day.date === 'string').slice(-90)
})

function pick(day, key) {
  const value = Number(day?.[key])
  return Number.isFinite(value) ? value : 0
}

const totals = computed(() => ({
  tagGroups: days.value.reduce((sum, day) => sum + pick(day, 'tag_groups'), 0),
  starts: days.value.reduce((sum, day) => sum + pick(day, 'starts'), 0),
  results: days.value.reduce((sum, day) => sum + pick(day, 'results'), 0),
  topDays: days.value.filter((day) => pick(day, 'top') > 0).length,
  seniorDays: days.value.filter((day) => pick(day, 'senior') > 0).length
}))

const legend = computed(() => [
  { name: '标签组', color: palette.value.accent },
  { name: '开招', color: palette.value.starts },
  { name: '出货', color: palette.value.results }
])

const ariaLabel = computed(() => {
  if (!days.value.length) return '每日公招走势，暂无记录'
  const { tagGroups, starts, results, topDays, seniorDays } = totals.value
  return `每日公招走势，共 ${days.value.length} 天：标签组 ${tagGroups}，开招 ${starts}，出货 ${results}，高资 ${topDays} 天，资深 ${seniorDays} 天`
})

const note = computed(() => {
  const timezone = props.daily?.timezone || 'Asia/Shanghai'
  const truncated = props.daily?.truncated ? ' · 较早记录未显示' : ''
  return `${days.value.length} 天 · ${timezone}${truncated}`
})

const labels = computed(() => days.value.map((day) => day.date.slice(5)))

function tooltipFormatter(params) {
  const index = params?.[0]?.dataIndex
  const day = days.value[index]
  if (!day) return ''
  const rows = [
    ['标签组', pick(day, 'tag_groups'), palette.value.accent],
    ['开招', pick(day, 'starts'), palette.value.starts],
    ['出货', pick(day, 'results'), palette.value.results]
  ]
  if (pick(day, 'top') > 0) rows.push(['高资', pick(day, 'top'), palette.value.rare])
  if (pick(day, 'senior') > 0) rows.push(['资深', pick(day, 'senior'), palette.value.red])
  const lines = rows
    .map(
      ([label, value, color]) =>
        `<div style="display:flex;justify-content:space-between;gap:18px"><span>${label}</span><strong style="color:${color}">${number(value)}</strong></div>`
    )
    .join('')
  return `<div style="min-width:118px;font-size:12px;color:${palette.value.ink}"><div style="margin-bottom:4px;opacity:.6">${day.date}</div>${lines}</div>`
}

const chart = computed(() => {
  const colors = palette.value
  const categoryAxis = {
    type: 'category',
    boundaryGap: false,
    data: labels.value,
    axisLine: { lineStyle: { color: colors.line } },
    axisTick: { show: false },
    axisLabel: {
      color: colors.muted,
      fontSize: 10,
      interval: Math.max(0, Math.ceil(days.value.length / 6) - 1)
    }
  }
  const valueAxis = {
    type: 'value',
    minInterval: 1,
    splitLine: { lineStyle: { color: colors.grid } },
    axisLabel: { color: colors.muted, fontSize: 10 }
  }
  return {
    backgroundColor: 'transparent',
    animationDuration: 420,
    grid: { left: 26, right: 14, top: 14, bottom: 24 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colors.paper,
      borderColor: colors.line,
      borderWidth: 1,
      padding: 8,
      textStyle: { color: colors.ink, fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: colors.line } },
      formatter: tooltipFormatter
    },
    xAxis: categoryAxis,
    yAxis: valueAxis,
    series: [
      {
        name: '标签组',
        type: 'line',
        smooth: 0.25,
        symbol: 'none',
        data: days.value.map((day) => pick(day, 'tag_groups')),
        lineStyle: { width: 2, color: colors.accent },
        areaStyle: { color: colors.accentArea },
        z: 2
      },
      {
        name: '开招',
        type: 'line',
        smooth: 0.25,
        symbol: 'none',
        data: days.value.map((day) => pick(day, 'starts')),
        lineStyle: { width: 2, color: colors.starts },
        z: 3
      },
      {
        name: '出货',
        type: 'line',
        smooth: 0.25,
        symbol: 'none',
        data: days.value.map((day) => pick(day, 'results')),
        lineStyle: { width: 2, color: colors.results },
        z: 3
      },
      {
        name: '高资',
        type: 'line',
        symbol: 'circle',
        symbolSize: 7,
        showSymbol: true,
        lineStyle: { width: 0, opacity: 0 },
        itemStyle: {
          color: colors.rare,
          borderColor: colors.paper,
          borderWidth: 1
        },
        data: days.value.map((day) => (pick(day, 'top') > 0 ? pick(day, 'top') : null)),
        z: 5
      },
      {
        name: '资深',
        type: 'line',
        symbol: 'circle',
        symbolSize: 9,
        showSymbol: true,
        lineStyle: { width: 0, opacity: 0 },
        itemStyle: {
          color: 'transparent',
          borderColor: colors.red,
          borderWidth: 2
        },
        data: days.value.map((day) => (pick(day, 'senior') > 0 ? pick(day, 'senior') : null)),
        z: 4
      }
    ]
  }
})
</script>

<template>
  <section class="rc-panel daily-pulse" aria-labelledby="daily-pulse-title">
    <header class="rc-section-head">
      <h3 id="daily-pulse-title" class="rc-section-title">每日统计</h3>
      <div class="daily-pulse__legend">
        <span v-for="item in legend" :key="item.name" class="daily-pulse__legend-item">
          <i class="daily-pulse__swatch" :style="{ background: item.color }" />
          {{ item.name }}
        </span>
        <span class="daily-pulse__legend-item daily-pulse__legend-item--rare">
          <i class="daily-pulse__marker is-gold" />高资日
        </span>
        <span class="daily-pulse__legend-item daily-pulse__legend-item--rare">
          <i class="daily-pulse__marker is-red" />资深日
        </span>
      </div>
    </header>

    <div v-if="days.length" class="daily-pulse__chart" role="img" :aria-label="ariaLabel">
      <VChart v-if="showChart" class="daily-pulse__canvas" :option="chart" autoresize />
    </div>
    <div v-else class="rc-empty daily-pulse__empty">
      <p class="rc-empty__title">还没有每日记录</p>
      <p class="rc-empty__copy">运行 Mower 后，这里按天汇总 标签组、开招与出货。</p>
    </div>

    <p v-if="days.length" class="daily-pulse__note rc-mono">{{ note }}</p>
  </section>
</template>

<style scoped>
.daily-pulse {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px 14px;
  min-width: 0;
}

.daily-pulse__legend {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  color: var(--rc-muted);
  font-size: 11px;
}

.daily-pulse__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.daily-pulse__marker {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.daily-pulse__marker.is-gold {
  background: var(--rc-rare);
}

.daily-pulse__marker.is-red {
  border: 2px solid var(--rc-red);
  background: transparent;
}

.daily-pulse__swatch {
  width: 16px;
  height: 3px;
  border-radius: 999px;
}

.daily-pulse__chart {
  position: relative;
  width: 100%;
  height: 236px;
}

.daily-pulse__canvas {
  width: 100%;
  height: 100%;
}

.daily-pulse__empty {
  padding: 20px;
}

.daily-pulse__note {
  margin: 0;
  color: var(--rc-faint);
}

@media (max-width: 720px) {
  .daily-pulse__chart {
    height: 200px;
  }
}
</style>
