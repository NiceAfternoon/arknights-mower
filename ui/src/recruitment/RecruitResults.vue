<script setup>
/**
 * 招募结果视图：顶部出货概览 + 星级分布 + 干员列表 + 保底结果 + 凭证账本。
 * 星级筛选是本地状态，只影响干员列表；账号写操作通过事件交给页面壳执行。
 */
import { computed, ref } from 'vue'
import { emptyStatistics } from './statistics'
import { avatarUrl, countText, number, rateText, shortTime, starColor } from './format'
import StarSpectrum from './StarSpectrum.vue'
import OperatorWall from './OperatorWall.vue'
import CertificateLedger from './CertificateLedger.vue'
import OutcomeFunnel from './OutcomeFunnel.vue'
import SlotUsage from './SlotUsage.vue'
import RecruitStatisticsDetails from './RecruitStatisticsDetails.vue'

const props = defineProps({
  stats: { type: Object, default: null },
  account: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  accountLoading: { type: Boolean, default: false },
  accountError: { type: String, default: '' }
})
const emit = defineEmits(['bind-account', 'clear-account', 'refresh', 'switch-view'])

const RECENT_LIMIT = 5

const selectedStar = ref(null)
const data = computed(() => props.stats || emptyStatistics())
const summary = computed(() => data.value.summary || {})
const stars = computed(() => (Array.isArray(summary.value.stars) ? summary.value.stars : []))
const operators = computed(() => (Array.isArray(data.value.operators) ? data.value.operators : []))
const outcomes = computed(() => data.value.outcomes || null)
const guarantees = computed(() => data.value.guarantees || null)
const rewards = computed(() => data.value.rewards || null)
const inventory = computed(() => data.value.inventory || null)
const currentPotential = computed(() => data.value.current_potential || null)
const accountData = computed(() => props.account || { binding: null, accounts: [] })
const lastReadText = computed(() => shortTime(data.value.generated_at))
const hasData = computed(() => {
  const starsRows = Array.isArray(summary.value.stars) ? summary.value.stars : []
  return (
    (summary.value.results ?? 0) > 0 ||
    (summary.value.tag_groups ?? 0) > 0 ||
    (data.value.slot_usage?.total?.observed_seconds ?? 0) > 0 ||
    operators.value.length > 0 ||
    starsRows.some((row) => (row?.count ?? 0) > 0)
  )
})

/** 最近获得的干员优先用账本明细；缺时间或槽位时退回公招位出货对比。 */
const recentResults = computed(() => {
  const details = data.value.rewards?.details
  if (!Array.isArray(details)) return []
  return details
    .filter((row) => row && typeof row.name === 'string' && row.name)
    .toSorted((left, right) => (right.occurred_at ?? 0) - (left.occurred_at ?? 0))
    .slice(0, RECENT_LIMIT)
    .map((row) => ({
      key: row.event_id || row.char_id || row.name,
      name: row.name,
      stars: Number.isInteger(row.stars) ? row.stars : null,
      slot: Number.isInteger(row.slot) ? row.slot : null,
      at: shortTime(row.occurred_at)
    }))
})

const slotTotals = computed(() => {
  if (recentResults.value.length) return []
  const totals = [1, 2, 3, 4].map((slot) => ({ slot, count: 0, known: false }))
  for (const operator of operators.value) {
    for (const row of Array.isArray(operator?.slots) ? operator.slots : []) {
      const target = totals.find((item) => item.slot === row?.slot)
      if (!target || !Number.isInteger(row?.count)) continue
      target.count += row.count
      target.known = true
    }
  }
  if (!totals.every((row) => row.known)) return []
  const max = Math.max(1, ...totals.map((row) => row.count))
  return totals.map((row) => ({
    ...row,
    width: Math.round((row.count / max) * 100) + '%'
  }))
})

function hideBroken(event) {
  const image = event?.target
  if (image) image.style.display = 'none'
}

function selectStar(value) {
  selectedStar.value = typeof value === 'number' ? value : null
}

function bindAccount(accountKey) {
  emit('bind-account', accountKey)
}

function clearAccount() {
  emit('clear-account')
}

function openOverview() {
  emit('switch-view', 'overview')
}
</script>

<template>
  <section class="rc-results" :aria-busy="loading">
    <div v-if="error && hasData && !loading" class="rc-error-strip" role="alert">
      <span>{{ error }}</span>
      <span v-if="lastReadText" class="rc-mono rc-results__stale"
        >显示上次读取 {{ lastReadText }}</span
      >
    </div>

    <div v-if="loading" class="rc-results__skeleton" role="status" aria-label="正在读取公招统计">
      <div class="rc-skeleton rc-results__skeleton-head"></div>
      <div class="rc-results__grid">
        <div class="rc-skeleton rc-results__skeleton-main"></div>
        <div class="rc-skeleton rc-results__skeleton-main"></div>
      </div>
    </div>

    <template v-else-if="!hasData">
      <header class="rc-results__head">
        <div>
          <h2 class="rc-results__title">招募结果</h2>
          <p class="rc-results__subtitle">比例按当前范围内的公招记录计算。</p>
        </div>
      </header>
      <div v-if="error" class="rc-empty rc-rise rc-results__empty">
        <p class="rc-empty__title">统计数据读取失败</p>
        <p class="rc-empty__copy">{{ error }}</p>
        <div class="rc-empty__actions">
          <button type="button" class="rc-btn rc-btn--sm" @click="emit('refresh')">重新读取</button>
        </div>
      </div>
      <div v-else class="rc-empty rc-rise rc-results__empty">
        <p class="rc-empty__title">还没有公招记录</p>
        <p class="rc-empty__copy">运行 Mower 后，公招位状态与每次出货会自动记在这里。</p>
        <div class="rc-empty__actions">
          <button type="button" class="rc-btn rc-btn--sm" @click="openOverview">查看公招位</button>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="rc-panel rc-results__workspace">
        <header class="rc-results__head">
          <h2 class="rc-results__title">招募结果</h2>
          <p class="rc-results__total">
            <strong class="rc-num">{{ countText(summary.results) }}</strong> 已收取干员
          </p>
        </header>
        <div class="rc-results__grid">
          <StarSpectrum
            :stars="stars"
            :selected="selectedStar"
            :show-total="false"
            @select-star="selectStar"
          />
          <OperatorWall
            :operators="operators"
            :star-filter="selectedStar"
            @clear-filter="selectStar(null)"
          />
        </div>
      </div>

      <RecruitStatisticsDetails title="最近记录与公招位使用情况">
        <section
          v-if="recentResults.length || slotTotals.length"
          class="rc-recent rc-panel rc-rise"
          :style="{ '--rc-i': 2 }"
          aria-labelledby="rc-recent-title"
        >
          <header class="rc-recent__head">
            <div>
              <h3 id="rc-recent-title" class="rc-recent__title">
                {{ recentResults.length ? '最近获得的干员' : '公招位出货对比' }}
              </h3>
            </div>
            <span class="rc-mono rc-recent__scope">
              {{ recentResults.length ? '按记录时间倒序' : '按记录到的出货次数' }}
            </span>
          </header>
          <ul v-if="recentResults.length" class="rc-recent__list">
            <li v-for="row in recentResults" :key="row.key" class="rc-recent__row">
              <span class="rc-recent__avatar rc-avatar">
                <span class="rc-avatar__fallback rc-recent__fallback">{{
                  row.name.charAt(0)
                }}</span>
                <img
                  :src="avatarUrl(row.name)"
                  :alt="row.name + ' 头像'"
                  loading="lazy"
                  @error="hideBroken"
                />
              </span>
              <span class="rc-recent__name" :title="row.name">{{ row.name }}</span>
              <span
                v-if="row.stars"
                class="rc-recent__star"
                :style="{ color: starColor(row.stars) }"
                >{{ row.stars }}★</span
              >
              <span v-if="row.slot" class="rc-recent__slot rc-mono">{{ row.slot }} 号位</span>
              <span class="rc-recent__time rc-mono">{{ row.at || '时间未记录' }}</span>
            </li>
          </ul>
          <div v-else class="rc-recent__slots">
            <div v-for="row in slotTotals" :key="row.slot" class="rc-recent__slot-row">
              <span class="rc-recent__slot-label rc-mono">{{ row.slot }} 号位</span>
              <span class="rc-recent__slot-track" aria-hidden="true">
                <i :style="{ width: row.width }"></i>
              </span>
              <strong class="rc-recent__slot-count rc-num">{{ number(row.count) }}</strong>
            </div>
          </div>
        </section>
        <SlotUsage :usage="data.slot_usage" />
      </RecruitStatisticsDetails>

      <RecruitStatisticsDetails title="保底分析">
        <p class="rc-results__subtitle">
          星级分布按收取的干员统计；保底比例按已计算保底星级的标签组统计。
        </p>
        <dl class="rc-results__metrics">
          <div class="rc-results__metric" aria-label="四星以上保底占已计算保底星级的标签组的比例">
            <dt>四星以上保底</dt>
            <dd>
              <strong class="rc-num">{{ rateText(summary.four_plus_rate ?? null) }}</strong>
              <span
                >{{ countText(guarantees?.four_plus_groups) }} /
                {{ countText(guarantees?.known_groups) }} 组</span
              >
            </dd>
          </div>
          <div class="rc-results__metric" aria-label="五星以上保底占已计算保底星级的标签组的比例">
            <dt>五星以上保底</dt>
            <dd>
              <strong class="rc-num">{{ rateText(summary.five_plus_rate ?? null) }}</strong>
              <span
                >{{ countText(guarantees?.five_plus_groups) }} /
                {{ countText(guarantees?.known_groups) }} 组</span
              >
            </dd>
          </div>
        </dl>
        <OutcomeFunnel :outcomes="outcomes" :guarantees="guarantees" />
      </RecruitStatisticsDetails>

      <RecruitStatisticsDetails title="凭证、库存与小车潜能" :open="Boolean(accountError)">
        <CertificateLedger
          :rewards="rewards"
          :inventory="inventory"
          :potential="currentPotential"
          :account="accountData"
          :account-loading="accountLoading"
          :account-error="accountError"
          @bind-account="bindAccount"
          @clear-account="clearAccount"
        />
      </RecruitStatisticsDetails>
    </template>
  </section>
</template>

<style scoped>
.rc-results {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.rc-results__stale {
  margin-left: auto;
  color: inherit;
  opacity: 0.75;
}

.rc-results__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  flex-wrap: wrap;
}

.rc-results__title {
  margin: 0;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.35;
}

.rc-results__total {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin: 0;
  color: var(--rc-muted);
  font-size: 13px;
}

.rc-results__total strong {
  color: var(--rc-ink);
  font-size: 28px;
}

.rc-results__subtitle {
  margin: 0;
  color: var(--rc-muted);
  font-size: 12.5px;
}

.rc-results__metrics {
  display: flex;
  margin: 0;
  gap: 12px 24px;
  flex-wrap: wrap;
}

.rc-results__metric {
  padding: 0 0 4px;
  color: var(--rc-muted);
  font-size: 13px;
}

.rc-results__metric dd {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 2px 0 0;
}

.rc-results__metric strong {
  color: var(--rc-ink);
  font-size: 18px;
}

.rc-results__workspace {
  padding: 20px 22px;
}

.rc-results__workspace .rc-results__head {
  padding-bottom: 12px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.rc-results__grid {
  display: grid;
  grid-template-columns: minmax(280px, 0.82fr) minmax(0, 1.18fr);
  align-items: start;
}

.rc-results__workspace .rc-results__grid > :deep(.rc-panel) {
  border: 0;
  border-radius: 0;
  background: none;
  animation: none;
}

.rc-results__workspace :deep(.rc-spectrum) {
  padding: 16px 18px 0 0;
}

.rc-results__workspace .rc-results__grid > :deep(.rc-wall) {
  padding: 16px 0 0 18px;
  border-left: 1px solid var(--rc-line-soft);
}

.rc-recent {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 20px 14px;
}

.rc-recent__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.rc-recent__title {
  margin: 5px 0 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.rc-recent__scope {
  color: var(--rc-faint);
}

.rc-recent__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rc-recent__row {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 6px 0;
}

.rc-recent__row + .rc-recent__row {
  border-top: 1px solid var(--rc-line-soft);
}

.rc-recent__avatar {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 7px;
}

.rc-recent__avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.rc-recent__fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 12px;
}

.rc-recent__name {
  overflow: hidden;
  color: var(--rc-ink-2);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-recent__star {
  flex: 0 0 auto;
  font-family: var(--rc-display);
  font-size: 12px;
  font-weight: 700;
}

.rc-recent__slot {
  flex: 0 0 auto;
  padding: 1px 5px;
  border: 1px solid var(--rc-line-soft);
  border-radius: 4px;
  color: var(--rc-muted);
  font-size: 10px;
}

.rc-recent__time {
  margin-left: auto;
  color: var(--rc-faint);
  white-space: nowrap;
}

.rc-recent__slots {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rc-recent__slot-row {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 38px;
  align-items: center;
  gap: 10px;
}

.rc-recent__slot-label {
  color: var(--rc-muted);
  font-size: 10px;
}

.rc-recent__slot-track {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.rc-recent__slot-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-ink-2);
  opacity: 0.75;
}

.rc-recent__slot-count {
  font-size: 15px;
  font-weight: 700;
  text-align: right;
}

.rc-results__skeleton {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.rc-results__skeleton-head {
  height: 60px;
}

.rc-results__skeleton .rc-results__grid {
  gap: 14px;
}

.rc-results__skeleton-main {
  height: 300px;
}

.rc-results__empty {
  margin-top: 4px;
}

@media (max-width: 1040px) {
  .rc-results__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .rc-results__workspace :deep(.rc-spectrum) {
    padding: 16px 0;
  }

  .rc-results__workspace .rc-results__grid > :deep(.rc-wall) {
    padding: 16px 0 0;
    border-top: 1px solid var(--rc-line-soft);
    border-left: 0;
  }
}

@media (max-width: 720px) {
  .rc-results__workspace {
    padding: 14px 16px;
  }
}
</style>
