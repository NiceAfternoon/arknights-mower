<script setup>
import { computed, inject, nextTick, onMounted, onUnmounted, ref } from 'vue'
import WorkspaceViewNav from '@/components/WorkspaceViewNav.vue'
import { useConfigStore } from '@/stores/config'
import { createRecruitmentOverview } from '@/recruitment/overview'
import { createRecruitmentStatistics, statisticsParameters } from '@/recruitment/statistics'
import { createRecruitmentAccount } from '@/recruitment/account'
import { createRecruitmentManual } from '@/recruitment/manual'
import RecruitCommandBar from '@/recruitment/RecruitCommandBar.vue'
import RecruitOverview from '@/recruitment/RecruitOverview.vue'
import RecruitResults from '@/recruitment/RecruitResults.vue'
import RecruitInsights from '@/recruitment/RecruitInsights.vue'
import RecruitCalculator from '@/recruitment/RecruitCalculator.vue'
import RecruitRecords from '@/recruitment/RecruitRecords.vue'
import '@/recruitment/recruit.css'

const VIEWS = [
  { key: 'overview', label: '总览' },
  { key: 'results', label: '招募结果' },
  { key: 'insights', label: '标签统计' },
  { key: 'calculator', label: '公招计算' },
  { key: 'records', label: '记录' }
]
const DATA_VIEWS = new Set(['results', 'insights'])
const RANGES = [
  { value: 'all', label: '全部' },
  { value: '7', label: '7 天' },
  { value: '30', label: '30 天' },
  { value: '90', label: '90 天' }
]

const axios = inject('axios')
const config = useConfigStore()

const overviewState = createRecruitmentOverview(axios)
const allStatsState = createRecruitmentStatistics(axios)
const filteredStatsState = createRecruitmentStatistics(axios)
const accountState = createRecruitmentAccount(axios)
const manualState = createRecruitmentManual(axios)

function initialView() {
  if (typeof window === 'undefined') return 'overview'
  const requested = new URLSearchParams(window.location.search).get('view')
  return VIEWS.some((item) => item.key === requested) ? requested : 'overview'
}

const view = ref(initialView())
const range = ref('all')
const slot = ref('all')
const calculatorTags = ref([])
const refreshing = ref(false)
const manualFeedback = ref(null)
let pollTimer = null
let disposed = false

const overview = overviewState.data
const statsState = computed(() =>
  range.value === 'all' && slot.value === 'all' ? allStatsState : filteredStatsState
)
const stats = computed(() => statsState.value.data.value)
const allStats = allStatsState.data
const account = accountState.data
const manual = manualState.data
const manualItems = computed(() => manual.value.items)
const awaitingCount = computed(
  () => manualItems.value.filter((item) => item.status === 'awaiting_choice').length
)
const queuedCount = computed(
  () => manualItems.value.filter((item) => item.status === 'queued').length
)
const pendingCount = computed(() => manualItems.value.length)
const pendingBySlot = computed(() =>
  Object.fromEntries(manualItems.value.map((item) => [item.slot, item]))
)
const dataViews = computed(() => DATA_VIEWS.has(view.value))
const statsLoading = computed(
  () => statsState.value.loading.value && !statsState.value.loaded.value
)
const statsError = computed(() => statsState.value.error.value)
const statsScope = computed(() => {
  const filters = stats.value.filters || {}
  if (!statsState.value.loaded.value) return '正在读取统计'
  const slotLabel = filters.slot ? `${filters.slot} 号公招位` : '全部公招位'
  if (filters.start == null && filters.end == null) return `全部历史 · ${slotLabel}`
  const days =
    typeof filters.start === 'number' && typeof filters.end === 'number'
      ? Math.round((filters.end - filters.start) / 86400)
      : null
  const rangeLabel = [7, 30, 90].includes(days) ? `近 ${days} 天` : '选定区间'
  return `${rangeLabel} · ${slotLabel}`
})

function stopPolling() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

function scrollToTop() {
  if (typeof document === 'undefined') return
  const container = document.querySelector('.layout-content-container > .n-layout-scroll-container')
  if (container && typeof container.scrollTo === 'function') {
    container.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

function selectView(key, { scroll = true } = {}) {
  if (!VIEWS.some((item) => item.key === key) || view.value === key) return
  view.value = key
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href)
    url.searchParams.set('view', key)
    window.history.replaceState(window.history.state, '', url)
  }
  if (scroll) scrollToTop()
}

function openCalculator(tags = []) {
  if (Array.isArray(tags) && tags.length) {
    calculatorTags.value = [...tags]
  }
  selectView('calculator')
}

function openPending(slotNumber) {
  if (view.value !== 'overview') selectView('overview', { scroll: false })
  nextTick(() => {
    if (typeof document === 'undefined') return
    const item =
      Number.isInteger(slotNumber) && document.getElementById('recruit-manual-slot-' + slotNumber)
    const target = item || document.getElementById('recruit-manual-pending')
    if (!target) return
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    const focusable = target.querySelector('button:not(:disabled)')
    if (focusable && typeof focusable.focus === 'function') {
      focusable.focus({ preventScroll: true })
    }
  })
}

async function loadStatistics() {
  let params = {}
  try {
    params = statisticsParameters(range.value, slot.value)
  } catch {
    range.value = 'all'
    slot.value = 'all'
  }
  await statsState.value.load(params)
}

async function load() {
  if (disposed) return
  await Promise.all([
    overviewState.load(),
    manualState.load(),
    accountState.load(),
    loadStatistics(),
    ...(statsState.value === filteredStatsState ? [allStatsState.load()] : [])
  ])
}

async function refreshAll() {
  if (disposed || refreshing.value) return
  refreshing.value = true
  try {
    await load()
  } finally {
    refreshing.value = false
  }
}

function selectRange(value) {
  if (!RANGES.some((item) => item.value === value) || range.value === value) return
  range.value = value
  loadStatistics()
}

function selectSlot(value) {
  if (slot.value === value) return
  slot.value = value
  loadStatistics()
}

function pollManual(slotNumber, attempt = 0) {
  stopPolling()
  if (disposed || attempt >= 20) return
  pollTimer = setTimeout(
    async () => {
      pollTimer = null
      if (disposed) return
      await Promise.all([manualState.load(), overviewState.load()])
      if (disposed) return
      const stillPending = manualState.data.value.items.some((item) => item.slot === slotNumber)
      const running = overviewState.data.value.slots.some(
        (item) => item.slot === slotNumber && item.state === 'recruiting'
      )
      if (running) {
        manualFeedback.value = {
          tone: 'success',
          text: `Mower 已在 ${slotNumber} 号公招位开始招募`
        }
        refreshAll()
        return
      }
      if (!stillPending) {
        manualFeedback.value = null
        return
      }
      pollManual(slotNumber, attempt + 1)
    },
    attempt === 0 ? 1500 : 3000
  )
}

async function applyManual({ id, tags }) {
  if (manualState.saving.value) return
  const target = manualState.data.value.items.find((item) => item.id === id)
  const result = await manualState.choose(id, tags)
  if (!result) {
    manualFeedback.value = { tone: 'error', text: manualState.error.value || '提交失败，请重试' }
    return
  }
  manualFeedback.value = {
    tone: 'info',
    text: result.scheduled
      ? `已加入公招任务，Mower 将处理 ${target?.slot ?? ''} 号公招位`
      : '已保存选择，Mower 启动后执行'
  }
  await overviewState.load()
  if (result.scheduled && target) pollManual(target.slot)
}

async function cancelManual(id) {
  if (manualState.saving.value) return
  const result = await manualState.cancel(id)
  if (result) {
    manualFeedback.value = null
    await overviewState.load()
  } else {
    manualFeedback.value = { tone: 'error', text: manualState.error.value || '取消失败，请重试' }
  }
}

async function bindAccount(accountKey) {
  if (await accountState.bind(accountKey)) {
    await load()
  }
}

async function clearAccount() {
  if (await accountState.clear()) {
    await load()
  }
}

onMounted(() => {
  load()
})

onUnmounted(() => {
  disposed = true
  stopPolling()
  overviewState.dispose()
  allStatsState.dispose()
  filteredStatsState.dispose()
  accountState.dispose()
  manualState.dispose()
})

defineExpose({
  view,
  range,
  slot,
  calculatorTags,
  overviewState,
  statsState,
  allStatsState,
  allStats,
  accountState,
  manualState,
  overview,
  stats,
  account,
  manual,
  manualItems,
  awaitingCount,
  queuedCount,
  pendingCount,
  pendingBySlot,
  refreshing,
  manualFeedback,
  load,
  refreshAll,
  selectView,
  selectRange,
  selectSlot,
  openCalculator,
  applyManual,
  cancelManual,
  bindAccount,
  clearAccount
})
</script>

<template>
  <div class="rc-page">
    <div class="rc-inner">
      <RecruitCommandBar
        :overview="overview"
        :inventory="allStats.inventory"
        :office="allStats.office"
        :settings="config"
        :read-at="overview.generated_at"
        :refreshing="refreshing"
        :pending-count="awaitingCount"
        :pending-known="manualState.loaded.value"
        :queued-count="queuedCount"
        @refresh="refreshAll"
        @open-pending="openPending"
      />

      <div class="page-toolbar">
        <WorkspaceViewNav
          :model-value="view"
          :views="VIEWS"
          label="公招视图"
          @update:model-value="selectView"
        />

        <div v-if="dataViews" class="page-toolbar__filters">
          <div class="rc-segment" role="group" aria-label="统计时间范围">
            <button
              v-for="item in RANGES"
              :key="item.value"
              type="button"
              :aria-pressed="range === item.value"
              @click="selectRange(item.value)"
            >
              {{ item.label }}
            </button>
          </div>

          <label class="page-toolbar__slot">
            <span>公招位</span>
            <select
              class="rc-select"
              :value="slot"
              aria-label="统计公招位"
              @change="
                selectSlot($event.target.value === 'all' ? 'all' : Number($event.target.value))
              "
            >
              <option value="all">全部</option>
              <option v-for="position in [1, 2, 3, 4]" :key="position" :value="position">
                {{ position }} 号
              </option>
            </select>
          </label>

          <span class="page-toolbar__scope" role="status">{{ statsScope }}</span>
        </div>
      </div>

      <div v-if="overviewState.error.value" class="rc-error-strip" role="alert">
        {{ overviewState.error.value }}
        <button type="button" class="rc-link page-toolbar__retry" @click="refreshAll">重试</button>
      </div>
      <div v-if="manualState.error.value" class="rc-error-strip" role="alert">
        {{ manualState.error.value }}
        <button type="button" class="rc-link page-toolbar__retry" @click="manualState.load">
          重试
        </button>
      </div>
      <div
        v-if="view === 'overview' && allStatsState.error.value"
        class="rc-error-strip"
        role="alert"
      >
        {{ allStatsState.error.value }}
        <button type="button" class="rc-link page-toolbar__retry" @click="refreshAll">
          重新读取统计
        </button>
      </div>

      <RecruitOverview
        v-if="view === 'overview'"
        :overview="overview"
        :stats="allStats"
        :manual="manual"
        :saving="manualState.saving.value"
        :choosing-id="manualState.choosingId.value"
        :manual-error="manualState.error.value"
        :feedback="manualFeedback"
        :stats-loading="allStatsState.loading.value"
        :stats-error="allStatsState.error.value"
        @choose-manual="applyManual"
        @cancel-manual="cancelManual"
        @switch-view="selectView"
        @open-pending="openPending"
        @open-calculator="openCalculator"
      />
      <RecruitResults
        v-else-if="view === 'results'"
        :stats="stats"
        :account="account"
        :loading="statsLoading"
        :error="statsError"
        :account-loading="accountState.loading.value"
        :account-error="accountState.error.value"
        @bind-account="bindAccount"
        @clear-account="clearAccount"
        @refresh="loadStatistics"
        @switch-view="selectView"
      />
      <RecruitInsights
        v-else-if="view === 'insights'"
        :stats="stats"
        :loading="statsLoading"
        :error="statsError"
        :scope="statsScope"
        @switch-view="selectView"
      />
      <RecruitCalculator
        v-else-if="view === 'calculator'"
        :initial-tags="calculatorTags"
        :slots="overview.slots"
        :pool-roster="overview.base?.pool_roster || {}"
      />
      <RecruitRecords
        v-else
        :overview="overview"
        :stats="allStats"
        :account="account"
        :account-loading="accountState.loading.value"
        :account-error="accountState.error.value"
        :manual-items="manualItems"
        :loading="overviewState.loading.value && !overviewState.loaded.value"
        @bind-account="bindAccount"
        @clear-account="clearAccount"
        @switch-view="selectView"
        @open-pending="openPending"
      />
    </div>
  </div>
</template>

<style scoped>
.page-toolbar {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.page-toolbar > :first-child {
  min-width: 0;
  padding: 0;
}

.page-toolbar :deep(.workspace-view-nav__tabs) {
  width: 100%;
  padding: 0;
  gap: 20px;
  border-bottom: 1px solid var(--rc-line);
  border-radius: 0;
  background: transparent;
}
.page-toolbar :deep(.workspace-view-nav__tab) {
  height: 39px;
  padding: 0 2px;
  border-radius: 0;
  border-bottom: 2px solid transparent;
  color: var(--rc-muted);
  background: transparent;
}
.page-toolbar :deep(.workspace-view-nav__tab:hover) {
  color: var(--rc-ink);
}
.page-toolbar :deep(.workspace-view-nav__tab.is-active) {
  color: var(--rc-accent-ink);
  border-bottom-color: var(--rc-accent);
}
.page-toolbar :deep(.workspace-view-nav__tab:focus-visible) {
  outline-offset: -3px;
}
.page-toolbar__filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.page-toolbar__slot {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.page-toolbar__slot > span,
.page-toolbar__scope {
  color: var(--rc-muted);
}

.page-toolbar__scope {
  margin-left: auto;
  font-size: 12px;
}

.page-toolbar__retry {
  margin-left: auto;
}

@media (max-width: 900px) {
  .page-toolbar__filters {
    width: 100%;
  }

  .page-toolbar__scope {
    width: 100%;
  }
}

@media (max-width: 720px) {
  .page-toolbar :deep(.workspace-view-nav__tabs) {
    gap: 2px;
  }
  .page-toolbar :deep(.workspace-view-nav__tab) {
    flex: 1 0 auto;
    padding-inline: 4px;
  }
}
</style>
