<script setup>
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import PricetagOutline from '@vicons/ionicons5/es/PricetagOutline'
import GiftOutline from '@vicons/ionicons5/es/GiftOutline'
import RefreshOutline from '@vicons/ionicons5/es/RefreshOutline'
import PlayCircleOutline from '@vicons/ionicons5/es/PlayCircleOutline'
import HandLeftOutline from '@vicons/ionicons5/es/HandLeftOutline'
import EllipsisHorizontalOutline from '@vicons/ionicons5/es/EllipsisHorizontalOutline'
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
  avatarUrl,
  durationText,
  eventCategory,
  groupByDay,
  number,
  preferredCombination,
  shortTime,
  starColor,
  starsText
} from './format'
import { MANUAL_STATUS_LABELS } from './manual'

const FIRST_PAGE = 20
const STEP = 30
const eventClock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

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
const chosenAccount = ref(null)
const brokenAvatars = ref(new Set())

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

function visualCategory(row) {
  if (row.kind === 'decision' && !isManualDecision(row.payload?.reason)) return 'other'
  return eventCategory(row.kind)
}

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
    const isResult = row.kind === 'result_observed' || row.kind === 'result_reobserved'
    const opName = isResult && typeof row.payload?.name === 'string' ? row.payload.name : ''
    const opStars = isResult && Number.isInteger(row.payload?.stars) ? row.payload.stars : null
    const observed = new Date(typeof row.occurred_at === 'number' ? row.occurred_at * 1000 : NaN)
    return {
      row,
      repeat,
      occurred_at: row.occurred_at,
      category: visualCategory(row),
      opName,
      opStars,
      title: description.title,
      detail: description.detail,
      time: observed.getTime() >= 0 ? eventClock.format(observed) : null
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

const binding = computed(() => props.account?.binding || null)
const accounts = computed(() =>
  Array.isArray(props.account?.accounts) ? props.account.accounts : []
)
const selectedAccountKey = computed(() => {
  if (!accounts.value.length) return null
  return accounts.value.some((a) => a.account_key === chosenAccount.value)
    ? chosenAccount.value
    : accounts.value[0].account_key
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
  return Number.isInteger(slot) ? `${slot} 号位` : '—'
}

function dayLabel(date) {
  return date ? date.replaceAll('/', '.') : '时间未记录'
}

function bindSelected() {
  if (!selectedAccountKey.value || props.accountLoading) return
  emit('bind-account', selectedAccountKey.value)
}

function markAvatarBroken(name) {
  brokenAvatars.value = new Set([...brokenAvatars.value, name])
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
    <section class="rc-panel records__main" aria-labelledby="recruit-records-events">
      <header class="records__head">
        <h2 id="recruit-records-events" class="records__title">招募观测时间线</h2>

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
      </header>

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
            </h3>
            <ol class="records__day-list">
              <li v-for="entry in group.rows" :key="entry.row.id" class="records__event">
                <span
                  v-if="entry.opName"
                  class="rc-avatar records__op-avatar"
                  :style="{ borderColor: starColor(entry.opStars) }"
                >
                  <img
                    v-if="!brokenAvatars.has(entry.opName)"
                    :src="avatarUrl(entry.opName)"
                    :alt="entry.opName"
                    loading="lazy"
                    @error="markAvatarBroken(entry.opName)"
                  />
                  <span v-else class="rc-avatar__fallback">{{ entry.opName.slice(0, 1) }}</span>
                </span>
                <span v-else class="records__event-icon" aria-hidden="true">
                  <component :is="CATEGORY_ICONS[entry.category] || EllipsisHorizontalOutline" />
                </span>

                <span class="records__event-slot rc-mono">{{ slotText(entry.row.slot) }}</span>

                <div class="records__event-body">
                  <p class="records__event-title">
                    {{ entry.title }}
                    <span v-if="entry.repeat > 1" class="records__repeat rc-mono">
                      ×{{ entry.repeat }}
                    </span>
                    <span
                      v-if="entry.row.link_status === 'recovered_unverified'"
                      class="rc-pill rc-pill--muted rc-pill--plain records__event-flag"
                    >
                      待确认
                    </span>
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
            <span class="rc-mono rc-muted">{{ totalText }}</span>
          </footer>
        </template>
      </div>
    </section>

    <aside class="records__aside">
      <section class="rc-panel records__side-card" aria-labelledby="records-manual-title">
        <header class="records__side-head">
          <h3 id="records-manual-title">稀有词条手动队列</h3>
          <span class="rc-mono rc-muted">累计保留 {{ retainedText }} 组</span>
        </header>

        <div v-if="manualActive.length" class="records__manual">
          <button
            v-for="item in manualActive"
            :key="item.id"
            type="button"
            class="records__manual-row"
            @click="openPending"
          >
            <span class="rc-pill" :class="statusClass(item.status)">
              {{ statusLabel(item.status) }}
            </span>
            <span class="rc-mono rc-muted">{{ slotText(item.slot) }}</span>
            <span class="records__manual-main">
              <strong>{{ manualSummary(item).title }}</strong>
              <small class="rc-mono">
                {{ manualSummary(item).detail }} · {{ manualTime(item) }}
              </small>
            </span>
            <span class="rc-mono records__go">去处理 ›</span>
          </button>
        </div>
        <div v-else class="records__side-empty">
          <p>当前没有待选择的公招词条。</p>
          <button type="button" class="rc-link" @click="emit('switch-view', 'overview')">
            返回总览 →
          </button>
        </div>
      </section>

      <section class="rc-panel records__side-card" aria-labelledby="records-acc-title">
        <header class="records__side-head">
          <h3 id="records-acc-title">公招统计账号声明</h3>
          <span class="rc-pill" :class="binding ? 'rc-pill--live' : 'rc-pill--muted'">
            {{ accountLoading ? '读取中' : binding ? '已绑定' : '未绑定' }}
          </span>
        </header>

        <template v-if="binding">
          <p class="records__acc-label">{{ binding.label }}</p>
          <button
            type="button"
            class="rc-btn rc-btn--sm rc-btn--danger"
            :disabled="accountLoading"
            @click="emit('clear-account')"
          >
            解除账号绑定
          </button>
        </template>
        <template v-else>
          <p class="records__side-copy">
            声明当前游戏使用的森空岛账号后，后续观测事件与凭证估算会按该账号隔离归档。
          </p>
          <div v-if="accounts.length" class="records__acc-form">
            <select
              class="rc-select"
              :value="selectedAccountKey"
              :disabled="accountLoading"
              aria-label="选择公招统计账号"
              @change="chosenAccount = $event.target.value"
            >
              <option v-for="acc in accounts" :key="acc.account_key" :value="acc.account_key">
                {{ acc.label }}
              </option>
            </select>
            <button
              type="button"
              class="rc-btn rc-btn--sm rc-btn--primary"
              :disabled="accountLoading || !selectedAccountKey"
              @click="bindSelected"
            >
              绑定账号
            </button>
          </div>
          <p v-else class="rc-mono rc-muted" style="margin: 0">同步森空岛数据后可选择账号</p>
        </template>
        <p v-if="accountError" class="records__err" role="alert">{{ accountError }}</p>
      </section>

      <details class="rc-panel records__notes-panel">
        <summary>统计口径说明</summary>
        <ul class="records__notes">
          <li>公招记录来自 Mower 看到的游戏画面。离线期间的手动招募和加急操作可能缺失。</li>
          <li>Mower 首次读全一组的 5 个不同标签时，将这组标签计为一个样本。</li>
          <li>预计完成时间到达后，Mower 在下次检查公招位时更新状态。</li>
        </ul>
      </details>
    </aside>
  </div>
</template>

<style scoped>
.records {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(290px, 0.38fr);
  gap: 16px;
  align-items: start;
  min-width: 0;
}

.records__main {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  min-width: 0;
}

.records__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  flex-wrap: wrap;
}

.records__title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: var(--rc-ink);
}

.records__filters {
  max-width: 100%;
  flex-wrap: wrap;
}

.records__timeline {
  display: flex;
  flex-direction: column;
  min-height: 120px;
}

.records__skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.records__skeleton-row {
  height: 40px;
}

.records__day-date {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 8px 0;
  background: var(--rc-surface);
}

.records__day-tab {
  color: var(--rc-ink-2);
  font-weight: 700;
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
  grid-template-columns: 34px 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--rc-line-soft);
}

.records__day-list > .records__event:last-child {
  border-bottom: 0;
}

.records__op-avatar {
  width: 34px;
  height: 34px;
  border-width: 2px;
  border-radius: 8px;
  font-size: 12px;
}

.records__event-icon {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  color: var(--rc-muted);
}

.records__event-icon svg {
  width: 16px;
  height: 16px;
}

.records__event-slot {
  color: var(--rc-muted);
  white-space: nowrap;
}

.records__event-body {
  min-width: 0;
}

.records__event-title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--rc-ink);
}

.records__repeat {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--rc-surface-2);
  color: var(--rc-muted);
  font-size: 10.5px;
}

.records__event-detail {
  margin: 2px 0 0;
  font-size: 12px;
  overflow-wrap: anywhere;
}

.records__event-time {
  text-align: right;
  color: var(--rc-muted);
  white-space: nowrap;
}

.records__more {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--rc-line-soft);
}

/* 侧栏 */
.records__aside {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.records__side-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 15px 16px;
}

.records__side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.records__side-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: var(--rc-ink);
}

.records__manual {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.records__manual-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--rc-line);
  border-radius: var(--rc-r-sm);
  background: var(--rc-surface-2);
  color: var(--rc-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.records__manual-row:hover {
  border-color: var(--rc-accent);
}

.records__manual-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  grid-column: 1 / -1;
  grid-row: 2;
}

.records__manual-main strong {
  font-size: 12.5px;
  overflow-wrap: anywhere;
}

.records__manual-main small {
  color: var(--rc-muted);
  font-size: 10.5px;
}

.records__go {
  grid-column: 3;
  grid-row: 1;
  color: var(--rc-accent-ink);
  font-weight: 700;
}

.records__side-empty p,
.records__side-copy,
.records__acc-label {
  margin: 0;
  font-size: 12.5px;
  color: var(--rc-muted);
  line-height: 1.5;
}

.records__acc-label {
  color: var(--rc-ink);
  font-weight: 700;
}

.records__acc-form {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.records__side-card > .rc-btn {
  align-self: flex-start;
}

.records__err {
  margin: 0;
  color: var(--rc-red-ink);
  font-size: 12px;
}

.records__notes {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 10px 0 0;
  padding-left: 16px;
  color: var(--rc-muted);
  font-size: 12px;
  line-height: 1.55;
}

.records__notes-panel {
  padding: 14px 16px;
}

.records__notes-panel summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--rc-ink-2);
}

@media (max-width: 1060px) {
  .records {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .records__main {
    padding: 14px;
  }
}
</style>
