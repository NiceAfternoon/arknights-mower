<script setup>
/**
 * 记录视图：扫描优先的招募记录时间线、手动处理摘要、账号与统计说明。
 * 默认只展示「重要」事件并把详细记录收起，连续重复观察自动折叠；
 * 首屏最多 20 条，加载更早记录先展开本地已读记录、再向更早翻页。
 */
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import PricetagOutline from '@vicons/ionicons5/es/PricetagOutline'
import GiftOutline from '@vicons/ionicons5/es/GiftOutline'
import RefreshOutline from '@vicons/ionicons5/es/RefreshOutline'
import PlayCircleOutline from '@vicons/ionicons5/es/PlayCircleOutline'
import HandLeftOutline from '@vicons/ionicons5/es/HandLeftOutline'
import EllipsisHorizontalOutline from '@vicons/ionicons5/es/EllipsisHorizontalOutline'
import ChevronDownOutline from '@vicons/ionicons5/es/ChevronDownOutline'
import AccountCard from './AccountCard.vue'
import DataSourceNotes from './DataSourceNotes.vue'
import {
  collapseRepeatedEvents,
  createRecruitmentEvents,
  isImportantEvent,
  isManualDecision,
  isRawObservation,
  mergeEvents
} from './events'
import { describeRecord } from './overview'
import {
  durationText,
  eventCategory,
  groupByDay,
  number,
  preferredCombination,
  shortTime,
  starsText
} from './format'
import { MANUAL_STATUS_LABELS } from './manual'

const FIRST_PAGE = 20
const STEP = 30

const props = defineProps({
  overview: {
    type: Object,
    default: () => ({ generated_at: null, slots: [], recent_events: [] })
  },
  stats: { type: Object, default: () => ({}) },
  account: { type: Object, default: () => ({ binding: null, accounts: [] }) },
  accountLoading: { type: Boolean, default: false },
  accountError: { type: String, default: '' },
  manualItems: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['bind-account', 'clear-account', 'open-pending', 'switch-view'])

const axios = inject('axios', null)
const events = axios ? createRecruitmentEvents(axios) : null
const filter = ref('important')
const visibleLimit = ref(FIRST_PAGE)

const FILTERS = [
  { value: 'important', label: '重要' },
  { value: 'results', label: '出货' },
  { value: 'tags', label: '标签' },
  { value: 'starts', label: '开招' },
  { value: 'manual', label: '手动' },
  { value: 'refresh', label: '刷新' },
  { value: 'all', label: '全部' },
  { value: 'raw', label: '详细记录' }
]

const CATEGORY_ICONS = {
  tags: PricetagOutline,
  results: GiftOutline,
  refresh: RefreshOutline,
  starts: PlayCircleOutline,
  manual: HandLeftOutline,
  other: EllipsisHorizontalOutline
}

const recentEvents = computed(() =>
  Array.isArray(props.overview?.recent_events) ? props.overview.recent_events : []
)
const olderEvents = computed(() => (events ? events.data.value : []))
const allEvents = computed(() => mergeEvents(recentEvents.value, olderEvents.value))
const historyBoundary = computed(() => (allEvents.value.length ? allEvents.value.at(-1).id : null))

function matchesFilter(row) {
  if (filter.value === 'all') return true
  if (filter.value === 'important') return isImportantEvent(row)
  if (filter.value === 'raw') return isRawObservation(row)
  return eventCategory(row.kind) === filter.value
}

// 详细记录里的 calculated 决策用普通图标，避免和「手动处理」混淆。
function visualCategory(row) {
  if (row.kind === 'decision' && !isManualDecision(row.payload?.reason)) return 'other'
  return eventCategory(row.kind)
}

// 事件 id 与观察时间不一定同序（恢复记录会补写更早的时间点），
// 时间线按 occurred_at 倒序展示，保证日期分组连续、不来回跳。
const timelineRows = computed(() =>
  allEvents.value.filter(matchesFilter).toSorted((left, right) => {
    const leftTime = Number.isFinite(left.occurred_at) ? left.occurred_at : 0
    const rightTime = Number.isFinite(right.occurred_at) ? right.occurred_at : 0
    return rightTime - leftTime || right.id - left.id
  })
)
const displayItems = computed(() =>
  collapseRepeatedEvents(timelineRows.value).map(({ row, repeat }) => {
    const description = describeRecord(row)
    return {
      row,
      repeat,
      occurred_at: row.occurred_at,
      category: visualCategory(row),
      title: description.title,
      detail: description.detail,
      time: shortTime(row.occurred_at)
    }
  })
)
const hiddenCount = computed(() => Math.max(0, displayItems.value.length - visibleLimit.value))
const groups = computed(() => groupByDay(displayItems.value.slice(0, visibleLimit.value)))
const eventsLoading = computed(() => (events ? events.loading.value : false))
const eventsError = computed(() => (events ? events.error.value : ''))
const timelineLoading = computed(() => props.loading && allEvents.value.length === 0)
const canLoadMore = computed(() => {
  if (hiddenCount.value > 0) return true
  if (!events || historyBoundary.value === null || events.olderExhausted.value) return false
  return events.loaded.value || recentEvents.value.length >= 50
})
const totalText = computed(() => {
  const shown = Math.min(visibleLimit.value, displayItems.value.length)
  if (hiddenCount.value > 0) return `已显示 ${shown} / ${displayItems.value.length} 条`
  if (canLoadMore.value) return `已显示 ${shown} 条 · 有更早记录`
  return `已显示 ${shown} 条`
})

const manualActive = computed(() =>
  (props.manualItems || []).filter(
    (item) => item.status === 'awaiting_choice' || item.status === 'queued'
  )
)
const retainedText = computed(() => {
  const value = props.stats?.opportunities?.manual_retained_groups
  return Number.isFinite(value) ? number(value) : '—'
})
const accountStatus = computed(() => {
  if (props.accountLoading) return '读取中'
  if (props.accountError) return '读取失败'
  return props.account?.binding ? '已绑定' : '未绑定'
})

function selectFilter(value) {
  if (value === filter.value) return
  filter.value = value
  visibleLimit.value = FIRST_PAGE
}

function openPending() {
  emit('open-pending')
}

function statusLabel(status) {
  return MANUAL_STATUS_LABELS[status] || '待处理'
}

function statusClass(status) {
  return status === 'queued' ? 'rc-pill--info' : 'rc-pill--gold'
}

/** 手动处理摘要：待选择显示推荐组合，等待执行显示已选组合。 */
function manualSummary(item) {
  if (item.status === 'queued') {
    const tags = (item.selected_tags || []).join('、')
    const detail = [starsText(item.expected_star), durationText(item.duration_minutes)]
      .filter((part) => part && part !== '时长未记录')
      .join(' · ')
    return { title: tags ? `已选 ${tags}` : '等待执行', detail }
  }
  const combo = preferredCombination(item)
  if (!combo) return { title: '等待选择组合', detail: '—' }
  const minutes = combo.stars === 1 ? 230 : 540
  return {
    title: `推荐 ${combo.tags.join('、')}`,
    detail: [starsText(combo.stars), durationText(minutes)].join(' · ')
  }
}

function manualTime(item) {
  return shortTime(item.updated_at || item.observed_at) || '时间未记录'
}

function slotText(slot) {
  return Number.isInteger(slot) ? String(slot).padStart(2, '0') : '—'
}

function dayLabel(date) {
  return date ? date.replaceAll('/', '.') : '时间未记录'
}

async function loadMore() {
  if (hiddenCount.value > 0) {
    visibleLimit.value += STEP
    return true
  }
  if (!events || historyBoundary.value === null) return false
  const loaded = await events.loadOlder(historyBoundary.value)
  if (loaded) visibleLimit.value += STEP
  return loaded
}

// 切换筛选后从首屏条数重新开始，避免一次展开过多。
watch(filter, () => {
  visibleLimit.value = FIRST_PAGE
})

onUnmounted(() => {
  if (events) events.dispose()
})

defineExpose({
  FILTERS,
  filter,
  displayItems,
  groups,
  allEvents,
  canLoadMore,
  hiddenCount,
  visibleLimit,
  events,
  eventsLoading,
  eventsError,
  manualActive,
  retainedText,
  selectFilter,
  loadMore,
  slotText
})
</script>

<template>
  <div class="records">
    <section class="rc-section rc-panel records__main" aria-labelledby="recruit-records-events">
      <header class="records__head">
        <h2 id="recruit-records-events" class="rc-section-title">招募记录</h2>
        <p class="records__note rc-mono">按时间倒序排列，可继续加载更早记录</p>
      </header>

      <div class="rc-segment records__filters" role="group" aria-label="事件筛选">
        <button
          v-for="item in FILTERS"
          :key="item.value"
          type="button"
          :aria-pressed="filter === item.value"
          @click="selectFilter(item.value)"
        >
          {{ item.label }}
        </button>
      </div>

      <div class="records__timeline">
        <p v-if="eventsError" class="rc-error-strip" role="alert">
          {{ eventsError }}
          <button type="button" class="rc-link" @click="loadMore">重试</button>
        </p>

        <div v-if="timelineLoading" class="records__skeleton" aria-hidden="true">
          <span v-for="row in 6" :key="row" class="rc-skeleton records__skeleton-row" />
        </div>

        <div v-else-if="!groups.length" class="rc-empty">
          <p class="rc-empty__title">
            {{ allEvents.length === 0 ? '还没有公招记录' : '这个筛选下没有记录' }}
          </p>
          <p class="rc-empty__copy">
            {{
              allEvents.length === 0
                ? '运行 Mower 后，公招位状态与每次出货会自动记在这里。'
                : '换个筛选，或等下一次公招观察。'
            }}
          </p>
          <div v-if="allEvents.length > 0 && filter !== 'all'" class="rc-empty__actions">
            <button type="button" class="rc-btn rc-btn--sm" @click="selectFilter('all')">
              查看全部
            </button>
          </div>
        </div>

        <template v-else>
          <section v-for="group in groups" :key="group.date || 'unknown'" class="records__day">
            <h3 class="records__day-date">
              <span class="records__day-tab rc-mono">{{ dayLabel(group.date) }}</span>
              <span class="records__day-line" aria-hidden="true" />
            </h3>
            <ol class="records__day-list">
              <li v-for="entry in group.rows" :key="entry.row.id" class="records__event">
                <span
                  class="records__event-icon"
                  :class="`is-${entry.category}`"
                  aria-hidden="true"
                >
                  <component :is="CATEGORY_ICONS[entry.category] || EllipsisHorizontalOutline" />
                </span>
                <span class="records__event-slot rc-mono">{{ slotText(entry.row.slot) }}</span>
                <div class="records__event-body">
                  <p class="records__event-title">
                    {{ entry.title }}
                    <span v-if="entry.repeat > 1" class="records__repeat rc-mono"
                      >×{{ entry.repeat }}</span
                    >
                    <span
                      v-if="entry.row.link_status === 'recovered_unverified'"
                      class="rc-pill rc-pill--muted rc-pill--plain records__event-flag"
                      >待确认</span
                    >
                  </p>
                  <p class="records__event-detail rc-muted">{{ entry.detail }}</p>
                </div>
                <time class="records__event-time rc-mono">{{ entry.time || '时间未记录' }}</time>
              </li>
            </ol>
          </section>

          <footer class="records__more">
            <button
              v-if="canLoadMore"
              type="button"
              class="rc-btn rc-btn--sm"
              :disabled="eventsLoading"
              @click="loadMore"
            >
              {{ eventsLoading ? '读取中' : '加载更早记录' }}
            </button>
            <span class="rc-mono rc-faint">{{ totalText }}</span>
          </footer>
        </template>
      </div>
    </section>

    <aside class="records__aside">
      <details class="rc-panel records__disclosure">
        <summary class="records__summary">
          <span class="records__summary-title">手动处理</span>
          <span class="records__summary-status">{{
            manualActive.length ? `${manualActive.length} 组待处理` : '无待处理'
          }}</span>
          <ChevronDownOutline aria-hidden="true" />
        </summary>
        <div class="records__disclosure-body">
          <header class="records__manual-head">
            <span class="rc-mono rc-faint">累计保留 {{ retainedText }} 组</span>
          </header>

          <div v-if="manualActive.length" class="records__manual">
            <button
              v-for="item in manualActive"
              :key="item.id"
              type="button"
              class="records__manual-row"
              @click="openPending"
            >
              <span class="rc-pill records__manual-status" :class="statusClass(item.status)">
                {{ statusLabel(item.status) }}
              </span>
              <span class="records__manual-slot rc-mono">{{ slotText(item.slot) }}</span>
              <span class="records__manual-main">
                <span class="records__manual-title">{{ manualSummary(item).title }}</span>
                <span class="records__manual-meta rc-mono">
                  {{ manualSummary(item).detail }} · {{ manualTime(item) }}
                </span>
              </span>
              <span class="records__manual-go rc-mono">去处理 ›</span>
            </button>
          </div>

          <div v-else class="records__manual-empty">
            <p class="rc-muted">当前没有待选择的公招标签</p>
            <button type="button" class="rc-link" @click="emit('switch-view', 'overview')">
              打开总览
            </button>
          </div>
        </div>
      </details>

      <details class="rc-panel records__disclosure">
        <summary class="records__summary">
          <span class="records__summary-title">公招账号</span>
          <span class="records__summary-status">{{ accountStatus }}</span>
          <ChevronDownOutline aria-hidden="true" />
        </summary>
        <AccountCard
          class="records__account"
          :account="account"
          :loading="accountLoading"
          :error="accountError"
          @bind-account="emit('bind-account', $event)"
          @clear-account="emit('clear-account')"
        />
      </details>
      <DataSourceNotes :stats="stats" />
    </aside>
  </div>
</template>

<style scoped>
.records {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 0.4fr);
  gap: 18px;
  align-items: start;
  min-width: 0;
}

.records__main {
  padding: 22px 24px 16px;
}

.records__aside {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.records__summary {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 18px;
  border-radius: inherit;
  list-style: none;
  cursor: pointer;
}

.records__summary::-webkit-details-marker {
  display: none;
}

.records__summary:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.records__summary-title {
  color: var(--rc-ink);
  font-weight: 700;
}

.records__summary-status {
  margin-left: auto;
  color: var(--rc-muted);
  font-size: 12px;
}

.records__summary svg {
  width: 14px;
  height: 14px;
  color: var(--rc-muted);
}

.records__disclosure[open] .records__summary svg {
  transform: rotate(180deg);
}

.records__disclosure-body,
.records__disclosure .records__account {
  padding: 12px 16px 16px;
  border: 0;
  border-top: 1px solid var(--rc-line-soft);
  border-radius: 0;
  background: transparent;
}

.records__manual-head {
  margin-bottom: 10px;
}

.records__manual-empty p {
  margin: 0 0 6px;
}

.records__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.records__note {
  margin: 0;
  color: var(--rc-faint);
}

.records__filters {
  width: fit-content;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}

.records__filters::-webkit-scrollbar {
  display: none;
}

/* 窄屏下筛选条横向滚动，按钮文字不折行。 */
.records__filters button {
  flex: 0 0 auto;
  white-space: nowrap;
}

.records__timeline {
  display: flex;
  flex-direction: column;
  min-height: 120px;
}

.records__timeline .rc-error-strip {
  margin: 10px 0;
}

.records__timeline .rc-empty {
  margin: 12px 0;
}

.records__skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
}

.records__skeleton-row {
  height: 38px;
}

.records__day {
  padding-top: 4px;
}

/* 日期保持在顶部，便于查看滚动位置。 */
.records__day-date {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  padding: 10px 0 8px;
  background: var(--rc-paper);
}

.records__day-tab {
  padding: 3px 9px;
  border: 1px solid var(--rc-line);
  border-radius: 6px;
  background: var(--rc-paper-2);
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.records__day-line {
  flex: 1;
  height: 1px;
  background: var(--rc-line-soft);
}

.records__day-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.records__event {
  display: grid;
  grid-template-columns: 34px 26px minmax(0, 1fr) 64px;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--rc-line-soft);
}

.records__day-list > .records__event:last-child {
  border-bottom: 0;
}

.records__event-icon {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--rc-line);
  border-radius: 10px;
  background: var(--rc-paper-2);
  color: var(--rc-muted);
}

.records__event-icon svg {
  width: 16px;
  height: 16px;
}

.records__event-icon.is-results {
  border-color: color-mix(in srgb, var(--rc-accent) 42%, var(--rc-line));
  background: var(--rc-accent-block);
  color: var(--rc-accent-ink);
}

.records__event-icon.is-tags {
  border-color: color-mix(in srgb, var(--rc-blue) 36%, var(--rc-line));
  background: var(--rc-blue-block);
  color: var(--rc-blue);
}

.records__event-icon.is-manual {
  border-color: color-mix(in srgb, var(--rc-red) 36%, var(--rc-line));
  background: var(--rc-red-block);
  color: var(--rc-red);
}

.records__event-icon.is-starts {
  border-color: color-mix(in srgb, var(--rc-green) 36%, var(--rc-line));
  background: var(--rc-green-block);
  color: var(--rc-green-ink);
}

.records__event-slot {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 24px;
  border: 1px solid var(--rc-line);
  border-radius: 6px;
  background: var(--rc-paper);
  color: var(--rc-muted);
  font-size: 11px;
  font-weight: 700;
}

.records__event-body {
  min-width: 0;
}

.records__event-title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--rc-ink);
}

.records__repeat {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  color: var(--rc-muted);
  font-size: 10px;
  letter-spacing: 0;
}

.records__event-flag {
  font-size: 10px;
  padding: 1px 7px;
}

.records__event-detail {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.records__event-time {
  align-self: start;
  padding-top: 3px;
  color: var(--rc-faint);
  text-align: right;
  white-space: nowrap;
}

.records__more {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 0 2px;
  border-top: 1px solid var(--rc-line-soft);
}

.records__manual {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 手动处理摘要：两行紧凑行，点击跳总览处理。 */
.records__manual-row {
  display: grid;
  grid-template-columns: auto 26px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border: 1px solid var(--rc-line);
  border-radius: var(--rc-r-sm);
  background: var(--rc-paper);
  color: var(--rc-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms var(--rc-ease),
    background 140ms var(--rc-ease);
}

.records__manual-row:hover {
  border-color: var(--rc-accent);
  background: color-mix(in srgb, var(--rc-accent-block) 28%, var(--rc-paper));
}

.records__manual-row:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.records__manual-status {
  font-size: 10px;
  padding: 2px 8px;
}

.records__manual-slot {
  color: var(--rc-faint);
}

.records__manual-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.records__manual-title {
  overflow: hidden;
  color: var(--rc-ink);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.records__manual-meta {
  overflow: hidden;
  color: var(--rc-faint);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.records__manual-go {
  color: var(--rc-accent-ink);
  font-size: 11px;
}

.records__event-icon.is-refresh {
  color: var(--rc-blue);
  background: var(--rc-blue-block);
}

.records__event-icon.is-other {
  color: var(--rc-muted);
  background: var(--rc-line-soft);
}

@media (max-width: 1080px) {
  .records {
    grid-template-columns: minmax(0, 1fr);
  }

  .records__aside {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  }
}

@media (max-width: 720px) {
  .records__main {
    padding: 16px 14px;
  }

  .records__event {
    grid-template-columns: 28px 24px minmax(0, 1fr);
  }

  .records__event-time {
    grid-column: 3;
    padding-top: 0;
    text-align: left;
  }

  .records__manual-row {
    grid-template-columns: auto 24px minmax(0, 1fr);
  }

  .records__manual-go {
    display: none;
  }
}
</style>
