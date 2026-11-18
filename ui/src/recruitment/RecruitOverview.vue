<script setup>
/**
 * 总览视图：公招位看板、稀有标签 手动选择工作台与干员获取排行。
 * Hero 由页面壳统一渲染，这里只组合内容区。
 */
import { computed, ref } from 'vue'
import { useCountUp } from '@/composables/useCountUp'
import { avatarUrl, starColor, starsText } from './format'
import RecruitManualPanel from './RecruitManualPanel.vue'
import RecruitSlotBoard from './RecruitSlotBoard.vue'

const props = defineProps({
  overview: { type: Object, default: () => ({ slots: [] }) },
  stats: { type: Object, default: () => ({}) },
  manual: { type: Object, default: () => ({ items: [] }) },
  saving: { type: Boolean, default: false },
  choosingId: { type: Number, default: null },
  manualError: { type: String, default: '' },
  feedback: { type: Object, default: null },
  readAt: { type: Number, default: null },
  refreshing: { type: Boolean, default: false },
  statsLoading: { type: Boolean, default: false },
  statsError: { type: String, default: '' }
})
const emit = defineEmits(['choose-manual', 'cancel-manual', 'refresh', 'switch-view'])

const manualItems = computed(() => (Array.isArray(props.manual?.items) ? props.manual.items : []))

const statsReady = computed(() => typeof props.stats?.generated_at === 'number')

const summary = computed(() => props.stats?.summary || {})

/* 完全没有记录时不显示假零，用破折号说明—。 */
const hasRecords = computed(() => {
  if (!statsReady.value) return false
  const coverage = props.stats?.coverage || {}
  const eventCount = typeof coverage.event_count === 'number' ? coverage.event_count : 0
  const tagGroups = typeof summary.value.tag_groups === 'number' ? summary.value.tag_groups : 0
  const operators = Array.isArray(props.stats?.operators) ? props.stats.operators.length : 0
  return eventCount > 0 || tagGroups > 0 || operators > 0
})

const startsSource = computed(() => numberOrZero(summary.value.starts, statsReady.value))
const resultsSource = computed(() => numberOrZero(summary.value.results, statsReady.value))
const topSource = computed(() => numberOrZero(summary.value.top, statsReady.value))

const startsDisplay = useCountUp(startsSource)
const resultsDisplay = useCountUp(resultsSource)
const topDisplay = useCountUp(topSource)

function numberOrZero(value, ready) {
  return ready && typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function countText(display) {
  if (!hasRecords.value) return '—'
  const value = Number(display)
  return Number.isFinite(value) ? Math.round(value).toLocaleString('zh-CN') : '—'
}

const operatorRows = computed(() => {
  const rows = Array.isArray(props.stats?.operators) ? props.stats.operators : []
  return [...rows]
    .sort((left, right) => (right.count || 0) - (left.count || 0))
    .slice(0, 6)
    .map((row) => ({
      key: row.char_id || row.name,
      name: typeof row.name === 'string' ? row.name : '未知干员',
      stars: Number.isInteger(row.stars) ? row.stars : null,
      count: typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : null
    }))
})

const scopeLine = computed(() => {
  const filters = props.stats?.filters || {}
  const rangeLabel = filters.start == null && filters.end == null ? '全部历史' : '统计区间'
  const slotLabel = filters.slot ? filters.slot + ' 号公招位' : '全部公招位'
  const prefix = props.refreshing ? '刷新中 · ' : ''
  return prefix + rangeLabel + ' · ' + slotLabel + ' · 比例按当前范围内的公招记录计算'
})

const failedAvatars = ref(new Set())

function avatarKey(row) {
  return row?.key || row?.name || ''
}

function avatarFailed(row) {
  return failedAvatars.value.has(avatarKey(row))
}

function markAvatarFailed(row) {
  const key = avatarKey(row)
  if (!key || failedAvatars.value.has(key)) return
  failedAvatars.value = new Set([...failedAvatars.value, key])
}

function switchToResults() {
  emit('switch-view', 'results')
}

function operatorLabel(row) {
  const count = row.count === null ? '次数未记录' : row.count + ' 次'
  return row.name + '，' + count + '，查看招募结果'
}

function initialOf(row) {
  return row.name ? row.name.slice(0, 1).toUpperCase() : '?'
}
</script>

<template>
  <div class="overview">
    <section class="overview__slots rc-panel" aria-labelledby="recruit-slots-title">
      <h2 id="recruit-slots-title" class="overview__title">公招位</h2>
      <RecruitSlotBoard :slots="overview?.slots || []" :manual-items="manualItems" />
    </section>

    <details v-if="manualItems.length" id="recruit-manual-workspace" class="overview__manual">
      <summary>手动处理</summary>
      <RecruitManualPanel
        :items="manualItems"
        :saving="saving"
        :choosing-id="choosingId"
        :error="manualError"
        :feedback="feedback"
        @choose="emit('choose-manual', $event)"
        @cancel="emit('cancel-manual', $event)"
      />
    </details>

    <section class="haul rc-panel rc-rise" aria-labelledby="recruit-haul-title">
      <header class="haul__head">
        <div>
          <h2 id="recruit-haul-title" class="haul__title">干员获取排行</h2>
        </div>
        <button type="button" class="rc-link haul__link" @click="switchToResults">
          查看招募结果 →
        </button>
      </header>

      <div class="haul__body">
        <ul
          v-if="operatorRows.length"
          class="haul__operators"
          aria-label="按记录出货次数排序的干员"
        >
          <li v-for="row in operatorRows" :key="row.key" class="haul__operator-item">
            <button
              type="button"
              class="haul__operator"
              :aria-label="operatorLabel(row)"
              @click="switchToResults"
            >
              <span
                class="rc-avatar haul__avatar"
                :style="{ '--rc-star-tone': starColor(row.stars) }"
              >
                <img
                  v-if="!avatarFailed(row)"
                  :src="avatarUrl(row.name)"
                  alt=""
                  loading="lazy"
                  @error="markAvatarFailed(row)"
                />
                <span v-else class="rc-avatar__fallback" aria-hidden="true">{{
                  initialOf(row)
                }}</span>
              </span>
              <span class="haul__operator-name">{{ row.name }}</span>
              <span class="haul__operator-stars">{{ starsText(row.stars) }}</span>
              <span class="rc-mono haul__operator-count">×{{ row.count ?? '—' }}</span>
            </button>
          </li>
        </ul>
        <div v-else-if="!statsReady && statsLoading" class="haul__operators" aria-hidden="true">
          <span v-for="index in 6" :key="index" class="rc-skeleton haul__skeleton"></span>
        </div>
        <p v-else-if="!statsReady && statsError" class="haul__empty">统计暂不可用</p>
        <p v-else class="haul__empty">还没有出货记录</p>

        <div class="haul__numbers">
          <div class="haul__number">
            <span class="rc-num haul__number-value" :class="{ 'is-empty': !hasRecords }">{{
              countText(startsDisplay)
            }}</span>
            <span class="haul__number-label">已确认开招</span>
          </div>
          <div class="haul__number">
            <span class="rc-num haul__number-value" :class="{ 'is-empty': !hasRecords }">{{
              countText(resultsDisplay)
            }}</span>
            <span class="haul__number-label">已收取干员</span>
          </div>
          <div class="haul__number">
            <span class="rc-num haul__number-value" :class="{ 'is-empty': !hasRecords }">{{
              countText(topDisplay)
            }}</span>
            <span class="haul__number-label">高资次数</span>
          </div>
        </div>
      </div>

      <p class="rc-mono haul__scope">{{ scopeLine }}</p>
    </section>
  </div>
</template>

<style scoped>
.overview {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.overview__slots {
  padding: 20px 24px 10px;
}

.overview__title {
  margin: 0;
  font-size: 20px;
  line-height: 1.3;
  font-weight: 700;
}

.overview__manual {
  scroll-margin-top: 16px;
}

.overview__manual > summary {
  width: fit-content;
  padding: 5px 4px;
  color: var(--rc-accent-ink);
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
}

.overview__manual[open] > summary {
  margin-bottom: 10px;
}

.overview__manual > summary:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 3px;
}

.haul {
  padding: 22px 24px 18px;
}

html[data-mower-theme='dark'] .haul {
  border-color: rgba(242, 239, 230, 0.22);
}

.haul__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.haul__title {
  margin: 6px 0 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--rc-ink);
}

.haul__link {
  font-size: 12px;
}

.haul__body {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 24px;
  margin-top: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.haul__operators {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}

.haul__operator-item {
  min-width: 0;
}

.haul__operator {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 68px;
  padding: 6px 4px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  font: inherit;
  color: var(--rc-ink-2);
  cursor: pointer;
  transition: background 140ms var(--rc-ease);
}

.haul__operator:hover {
  background: var(--rc-paper-2);
}

.haul__operator:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.haul__avatar {
  position: relative;
  width: 46px;
  height: 46px;
  border: 1px solid var(--rc-line);
  font-size: 15px;
}

.haul__avatar .rc-avatar__fallback {
  font-size: 15px;
}

.haul__operator-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 600;
}

.haul__operator-stars {
  color: var(--rc-muted);
  font-size: 12px;
  letter-spacing: 0.02em;
  line-height: 1;
}

.haul__operator-count {
  color: var(--rc-faint);
  font-size: 12px;
}

.haul__skeleton {
  display: block;
  width: 46px;
  height: 46px;
  border-radius: 10px;
  margin: 6px 11px;
}

.haul__empty {
  margin: 0;
  align-self: center;
  color: var(--rc-muted);
  font-size: 13px;
}

.haul__numbers {
  display: flex;
  gap: 22px;
  flex: 0 0 auto;
}

.haul__number {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  min-width: 74px;
}

.haul__number-value.is-empty {
  color: var(--rc-faint);
  font-weight: 500;
  opacity: 0.7;
}

.haul__number-value {
  color: var(--rc-ink);
  font-size: clamp(23px, 2.4vw, 30px);
  line-height: 0.95;
}

.haul__number-label {
  color: var(--rc-muted);
  font-size: 12px;
  white-space: nowrap;
}

.haul__scope {
  margin: 12px 0 0;
  color: var(--rc-faint);
}

@media (max-width: 900px) {
  .overview__slots {
    padding: 16px 16px 6px;
  }

  .haul {
    padding: 18px 16px 14px;
  }

  .haul__body {
    flex-direction: column;
    gap: 16px;
  }

  .haul__operators {
    gap: 0;
  }

  .haul__operator {
    width: 60px;
  }

  .haul__avatar {
    width: 42px;
    height: 42px;
  }

  .haul__numbers {
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding-top: 14px;
    border-top: 1px solid var(--rc-line-soft);
  }

  .haul__number {
    min-width: 0;
    align-items: flex-start;
  }
}
</style>
