<script setup>
/**
 * 统计说明：汇总记录数量，展开后说明各项指标的计算方式。
 */
import { computed, ref } from 'vue'
import ChevronDownOutline from '@vicons/ionicons5/es/ChevronDownOutline'
import { number, shortTime } from './format'

const props = defineProps({
  stats: { type: Object, default: () => ({}) }
})

const expanded = ref(false)
const coverage = computed(() => props.stats?.coverage || {})
// 统计尚未读取时显示破折号，不把「没有数据」显示成 0。
const loaded = computed(() => typeof props.stats?.generated_at === 'number')
const metrics = computed(() => {
  const read = (value) => (loaded.value ? number(value) : '—')
  return [
    { label: '完整标签组', value: read(coverage.value.complete_tag_groups) },
    { label: '事件', value: read(coverage.value.event_count) },
    { label: '识别失败', value: read(coverage.value.recognition_failures) },
    { label: '未确认刷新', value: read(coverage.value.unverified_refreshes) }
  ]
})
const summaryLine = computed(() => {
  if (!loaded.value) return '读取统计后显示记录数量'
  const parts = [
    `完整标签组 ${number(coverage.value.complete_tag_groups)}`,
    `识别失败 ${number(coverage.value.recognition_failures)}`
  ]
  return parts.join(' · ')
})
const span = computed(() => {
  if (!loaded.value) return null
  const first = shortTime(coverage.value.first_observed_at)
  const last = shortTime(coverage.value.last_observed_at)
  if (!first && !last) return null
  return `${first || '未记录'} → ${last || '未记录'}`
})
const notes = [
  '比例按当前范围内的公招记录计算。',
  '每日统计按北京时间的自然日汇总，每组标签完整识别后计入。',
  '凭证收益根据招募结果和干员获取次数计算，满潜信物的兑换价值单独列出。',
  '公招位使用情况按已记录的状态、开招时间和所选时长估算，统计招募、等待领取和空闲时长。',
  '办公室恢复次数按刷新库存变化和期间使用次数计算，满额时长和少恢复次数根据办公室恢复记录估算。办公室的刷新次数由全部公招位共用。',
  '标签组合的保底星级按当时的招募数据计算。招募时长设为 9 小时，高级资深干员和资深干员标签会保留；其他标签可能被划掉。',
  '支援机械和元素标签对应一星干员，Mower 会选择 3 小时 50 分；设为 9 小时时，这两个标签会被划掉。',
  '记录按时间倒序排列，点击「加载更早记录」可继续查看。',
  '「—」表示该项需要更多记录；0 表示统计结果为零。'
]

function toggle() {
  expanded.value = !expanded.value
}

defineExpose({ expanded, toggle, coverage, metrics, summaryLine })
</script>

<template>
  <section class="rc-panel data-notes" aria-labelledby="recruit-data-notes-title">
    <header class="data-notes__head">
      <div class="data-notes__head-main">
        <h2 id="recruit-data-notes-title" class="data-notes__title">统计说明</h2>
        <p class="data-notes__summary rc-mono">{{ summaryLine }}</p>
      </div>
      <button
        type="button"
        class="rc-btn rc-btn--sm rc-btn--ghost data-notes__toggle"
        :aria-expanded="expanded"
        aria-controls="recruit-data-notes-body"
        @click="toggle"
      >
        {{ expanded ? '收起' : '展开说明' }}
        <ChevronDownOutline
          :class="['data-notes__chevron', { 'is-open': expanded }]"
          aria-hidden="true"
        />
      </button>
    </header>

    <div v-if="expanded" id="recruit-data-notes-body" class="data-notes__body">
      <dl class="data-notes__metrics">
        <div v-for="item in metrics" :key="item.label" class="data-notes__metric">
          <dt>{{ item.label }}</dt>
          <dd class="rc-num">{{ item.value }}</dd>
        </div>
      </dl>
      <p v-if="span" class="rc-mono rc-faint data-notes__span">记录跨度 {{ span }}</p>

      <section class="data-notes__block">
        <h3 class="data-notes__subtitle">计算方式</h3>
        <ul class="data-notes__list">
          <li v-for="note in notes" :key="note">{{ note }}</li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.data-notes {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 20px 20px;
}

.data-notes__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.data-notes__head-main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.data-notes__title {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--rc-ink);
}

.data-notes__summary {
  margin: 0;
  color: var(--rc-muted);
  letter-spacing: 0.02em;
}

.data-notes__toggle {
  flex: 0 0 auto;
  min-height: 32px;
  padding: 0 12px;
}

.data-notes__chevron {
  width: 13px;
  height: 13px;
  transition: transform 160ms var(--rc-ease);
}

.data-notes__chevron.is-open {
  transform: rotate(180deg);
}

.data-notes__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 2px;
  border-top: 1px solid var(--rc-line-soft);
}

.data-notes__metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.data-notes__metric {
  padding: 8px 10px;
  border: 1px solid var(--rc-line-soft);
  border-radius: var(--rc-r-sm);
  background: var(--rc-paper-2);
}

.data-notes__metric dt {
  color: var(--rc-muted);
  font-size: 11px;
}

.data-notes__metric dd {
  margin: 2px 0 0;
  font-size: 18px;
  color: var(--rc-ink);
}

.data-notes__span {
  margin: 0;
}

.data-notes__block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.data-notes__subtitle {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-ink-2);
}

.data-notes__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  line-height: 1.6;
}

.data-notes__list li {
  position: relative;
  padding-left: 12px;
}

.data-notes__list li::before {
  content: '·';
  position: absolute;
  left: 2px;
  color: var(--rc-accent);
  font-weight: 700;
}
</style>
