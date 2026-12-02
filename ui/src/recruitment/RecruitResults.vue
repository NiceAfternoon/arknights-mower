<script setup>
import { computed, ref } from 'vue'
import { emptyStatistics } from './statistics'
import {
  DASH,
  avatarUrl,
  countText,
  formatDuration,
  itemIconUrl,
  number,
  rateText,
  rangeText,
  shortTime
} from './format'

const props = defineProps({
  stats: { type: Object, default: null },
  account: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  accountLoading: { type: Boolean, default: false },
  accountError: { type: String, default: '' }
})

const emit = defineEmits(['bind-account', 'clear-account', 'refresh', 'switch-view'])

const CERT_RULES = [
  { tier: '1★ ~ 2★', first: '黄票 ×1', dup: '绿票 ×1', token: '绿票 ×1' },
  { tier: '3★ 干员', first: '黄票 ×1', dup: '绿票 ×5', token: '绿票 ×5' },
  { tier: '4★ 干员', first: '黄票 ×1', dup: '绿票 ×30', token: '黄票 ×1' },
  { tier: '5★ 干员', first: '黄票 ×1', dup: '黄票 ×5 / ×8', token: '黄票 ×5' },
  { tier: '6★ 干员', first: '黄票 ×1', dup: '黄票 ×10 / ×15', token: '黄票 ×10' }
]

const INVENTORY_DEFS = [
  { name: '高级凭证', label: '高级凭证 · 黄票' },
  { name: '资质凭证', label: '资质凭证 · 绿票' },
  { name: '招聘许可', label: '招聘许可' }
]

const selectedStar = ref(null)
const searchQuery = ref('')
const sortBy = ref('count') // 'count' | 'stars'
const chosenAccount = ref(null)
const brokenImages = ref(new Set())

const data = computed(() => props.stats || emptyStatistics())
const summary = computed(() => data.value.summary || {})
const guarantees = computed(() => data.value.guarantees || {})
const outcomes = computed(() => data.value.outcomes || {})
const usage = computed(() => data.value.slot_usage || null)
const rewards = computed(() => data.value.rewards || null)
const inventory = computed(() => data.value.inventory || null)
const potential = computed(() => data.value.current_potential || null)
const accountData = computed(() => props.account || { binding: null, accounts: [] })

const operators = computed(() => (Array.isArray(data.value.operators) ? data.value.operators : []))

const hasData = computed(() => {
  const starRows = Array.isArray(summary.value.stars) ? summary.value.stars : []
  return (
    (summary.value.results ?? 0) > 0 ||
    (summary.value.tag_groups ?? 0) > 0 ||
    (usage.value?.total?.observed_seconds ?? 0) > 0 ||
    operators.value.length > 0 ||
    starRows.some((row) => (row?.count ?? 0) > 0)
  )
})

const starRows = computed(() => {
  const raw = Array.isArray(summary.value.stars) ? summary.value.stars : []
  return [6, 5, 4, 3, 2, 1].map((star) => {
    const found = raw.find((r) => r?.stars === star) || { stars: star, count: 0, rate: null }
    const count = Number.isInteger(found.count) ? found.count : 0
    return {
      stars: star,
      count,
      rate: found.rate ?? null,
      barWidth: count > 0 ? Math.min(100, (found.rate ?? 0) * 100) : 0
    }
  })
})

const filteredOperators = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = operators.value.filter((op) => {
    if (selectedStar.value !== null && op.stars !== selectedStar.value) return false
    if (
      q &&
      !String(op.name || '')
        .toLowerCase()
        .includes(q)
    )
      return false
    return true
  })
  return [...list].sort((a, b) => {
    if (sortBy.value === 'stars') {
      return (b.stars || 0) - (a.stars || 0) || (b.count || 0) - (a.count || 0)
    }
    return (b.count || 0) - (a.count || 0) || (b.stars || 0) - (a.stars || 0)
  })
})

const recentResults = computed(() => {
  const details = rewards.value?.details
  if (!Array.isArray(details)) return []
  return details
    .filter((row) => row && typeof row.name === 'string' && row.name)
    .toSorted((left, right) => (right.occurred_at ?? 0) - (left.occurred_at ?? 0))
    .slice(0, 8)
    .map((row) => ({
      key: row.event_id || row.char_id || row.name,
      name: row.name,
      stars: Number.isInteger(row.stars) ? row.stars : null,
      slot: Number.isInteger(row.slot) ? row.slot : null,
      at: shortTime(row.occurred_at)
    }))
})

const usageSlots = computed(() => {
  const rows = Array.isArray(usage.value?.slots) ? usage.value.slots : []
  return [1, 2, 3, 4].map((slot) => {
    const found = rows.find((r) => r?.slot === slot) || {}
    const rate = typeof found.utilization_rate === 'number' ? found.utilization_rate : null
    return {
      slot,
      rate,
      percent: rate !== null ? Math.round(rate * 100) : 0,
      recruitingText: Number.isFinite(found.recruiting_seconds)
        ? formatDuration(Math.round(found.recruiting_seconds / 60))
        : DASH
    }
  })
})

// 凭证与账号
const binding = computed(() => accountData.value.binding || null)
const accounts = computed(() =>
  Array.isArray(accountData.value.accounts) ? accountData.value.accounts : []
)
const selectedAccountKey = computed(() => {
  if (!accounts.value.length) return null
  return accounts.value.some((a) => a.account_key === chosenAccount.value)
    ? chosenAccount.value
    : accounts.value[0].account_key
})

function certText(range) {
  const text = rangeText(range)
  return text === DASH ? '未记录' : text
}

const yellowCert = computed(() => certText(rewards.value?.certificates?.yellow))
const greenCert = computed(() => certText(rewards.value?.certificates?.green))
const tokenValue = computed(() => rewards.value?.certificates?.token_value || null)
const tokenAvailable = computed(
  () =>
    Number.isInteger(tokenValue.value?.eligible_results) && tokenValue.value.eligible_results > 0
)

const inventoryRows = computed(() =>
  INVENTORY_DEFS.map((def) => {
    const rows = Array.isArray(inventory.value?.items) ? inventory.value.items : []
    const found = rows.find((r) => r?.name === def.name)
    const count = Number.isInteger(found?.count) && found.count >= 0 ? found.count : null
    const at = typeof found?.observed_at === 'number' ? shortTime(found.observed_at) : null
    return {
      ...def,
      icon: itemIconUrl(def.name),
      count,
      note: count === null ? '扫描仓库后显示' : at ? `记录于 ${at}` : '记录时间未知'
    }
  })
)

const robots = computed(() =>
  (Array.isArray(potential.value?.robots) ? potential.value.robots : [])
    .filter((r) => r && typeof r.name === 'string' && r.name)
    .slice(0, 12)
)

function robotLabel(r) {
  if (r.owned === false) return '未持有'
  if (!Number.isInteger(r.potential) || r.potential < 1) return '未记录'
  return r.potential === 6 ? '满潜' : `${r.potential}潜`
}

function toggleStarFilter(star) {
  selectedStar.value = selectedStar.value === star ? null : star
}

function resetFilters() {
  selectedStar.value = null
  searchQuery.value = ''
}

function openOverview() {
  emit('switch-view', 'overview')
}

function bindAccount(accountKey) {
  if (!accountKey || props.accountLoading) return
  emit('bind-account', accountKey)
}

function bindSelectedAccount() {
  bindAccount(selectedAccountKey.value)
}

function clearAccount() {
  if (props.accountLoading) return
  emit('clear-account')
}

function imageBroken(key) {
  return brokenImages.value.has(key)
}

function markBroken(key) {
  if (!key || brokenImages.value.has(key)) return
  brokenImages.value = new Set([...brokenImages.value, key])
}

function initialOf(name) {
  return typeof name === 'string' && name ? name.slice(0, 1).toUpperCase() : '?'
}

defineExpose({
  selectedStar,
  searchQuery,
  sortBy,
  chosenAccount,
  selectedAccountKey,
  filteredOperators,
  toggleStarFilter,
  openOverview,
  bindAccount,
  bindSelectedAccount,
  clearAccount
})
</script>

<template>
  <section class="res" :aria-busy="loading">
    <div v-if="error && hasData && !loading" class="rc-error-strip" role="alert">
      <span>{{ error }}</span>
      <span v-if="shortTime(data.generated_at)" class="rc-mono res__stale">
        保留上次读取 {{ shortTime(data.generated_at) }}
      </span>
    </div>

    <div v-if="loading" class="res__skeleton" role="status" aria-label="正在读取公招统计">
      <div class="rc-skeleton" style="height: 220px" />
      <div class="rc-skeleton" style="height: 280px" />
    </div>

    <template
      v-else-if="!hasData && !potential?.available && !inventoryRows.some((r) => r.count !== null)"
    >
      <div v-if="error" class="rc-empty rc-panel">
        <p class="rc-empty__title">统计数据读取失败</p>
        <p class="rc-empty__copy">{{ error }}</p>
        <div class="rc-empty__actions">
          <button type="button" class="rc-btn rc-btn--sm" @click="emit('refresh')">重新读取</button>
        </div>
      </div>
      <div v-else class="rc-empty rc-panel">
        <p class="rc-empty__title">还没有聘用记录</p>
        <p class="rc-empty__copy">Mower 识别到聘用结果后，会在这里显示干员和星级分布。</p>
        <div class="rc-empty__actions">
          <button type="button" class="rc-btn rc-btn--sm" @click="openOverview">查看公招位</button>
        </div>
      </div>
    </template>

    <template v-else>
      <div v-if="hasData" class="rc-panel res__top-grid">
        <section class="res__card res__spectrum" aria-labelledby="res-spectrum-title">
          <header class="res__head">
            <div>
              <h2 id="res-spectrum-title" class="res__title">星级分布</h2>
              <p class="res__sub">选择星级可筛选下方的干员。</p>
            </div>
            <div class="res__total">
              <strong class="rc-num">{{ countText(summary.results) }}</strong>
              <span>次聘用</span>
            </div>
          </header>

          <ul class="spectrum" aria-label="各星级干员获取数量与占比">
            <li v-for="row in starRows" :key="row.stars">
              <button
                type="button"
                class="spectrum__row"
                :class="{ 'is-active': selectedStar === row.stars }"
                :aria-pressed="selectedStar === row.stars"
                @click="toggleStarFilter(row.stars)"
              >
                <span class="spectrum__star"> {{ row.stars }}★ </span>
                <span class="spectrum__track" aria-hidden="true">
                  <i :style="{ width: `${row.barWidth}%` }" />
                </span>
                <strong class="rc-num spectrum__count">{{ number(row.count) }}</strong>
                <span class="rc-mono spectrum__rate">{{ rateText(row.rate) }}</span>
              </button>
            </li>
          </ul>
        </section>

        <section class="res__card res__operators" aria-labelledby="res-wall-title">
          <header class="res__head">
            <div class="res__wall-title-row">
              <h2 id="res-wall-title" class="res__title">聘用干员</h2>
              <span class="rc-mono rc-muted">共 {{ filteredOperators.length }} 位干员</span>
              <button
                v-if="selectedStar !== null || searchQuery"
                type="button"
                class="rc-link"
                @click="resetFilters"
              >
                清除筛选
              </button>
            </div>

            <div class="res__wall-tools">
              <input
                v-model="searchQuery"
                type="search"
                class="rc-input res__search"
                placeholder="搜索干员代号…"
                aria-label="搜索已招募干员"
              />
              <div class="rc-segment" role="group" aria-label="干员排序">
                <button type="button" :aria-pressed="sortBy === 'count'" @click="sortBy = 'count'">
                  按次数
                </button>
                <button type="button" :aria-pressed="sortBy === 'stars'" @click="sortBy = 'stars'">
                  按星级
                </button>
              </div>
            </div>
          </header>

          <ul v-if="filteredOperators.length" class="op-wall" aria-label="已招募干员列表">
            <li
              v-for="(op, index) in filteredOperators"
              :key="op.char_id || op.name"
              class="op-tile"
            >
              <span class="rc-avatar op-tile__avatar">
                <img
                  v-if="!imageBroken('wall:' + op.name)"
                  :src="avatarUrl(op.name)"
                  :alt="op.name + ' 头像'"
                  :loading="index < 8 ? 'eager' : 'lazy'"
                  @error="markBroken('wall:' + op.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(op.name) }}</span>
              </span>
              <div class="op-tile__body">
                <strong class="op-tile__name" :title="op.name">{{ op.name }}</strong>
                <span class="op-tile__stars">{{ op.stars ? op.stars + '★' : DASH }}</span>
                <div class="op-tile__stats rc-mono">
                  <strong>×{{ number(op.count) }}</strong>
                  <span>{{ rateText(op.rate) }}</span>
                </div>
              </div>
            </li>
          </ul>
          <p v-else class="res__empty-note">当前筛选条件下没有匹配的干员记录。</p>
        </section>

        <section class="res__card res__recent" aria-labelledby="res-recent-title">
          <h2 id="res-recent-title" class="res__title">最近聘用</h2>
          <ul v-if="recentResults.length" class="recent-list">
            <li v-for="item in recentResults" :key="item.key" class="recent-chip">
              <span class="rc-avatar recent-chip__avatar">
                <img
                  v-if="!imageBroken('rec:' + item.name)"
                  :src="avatarUrl(item.name)"
                  alt=""
                  loading="eager"
                  @error="markBroken('rec:' + item.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(item.name) }}</span>
              </span>
              <strong>{{ item.name }}</strong>
              <em v-if="item.stars">{{ item.stars }}★</em>
              <small class="rc-mono"
                >{{ item.slot ? `${item.slot} 号位` : '' }} {{ item.at || '' }}</small
              >
            </li>
          </ul>
          <p v-else class="res__empty-note">当前范围内暂无聘用明细。</p>
        </section>
      </div>

      <section v-if="hasData" class="rc-panel res__card" aria-labelledby="res-funnel-title">
        <header class="res__head">
          <div>
            <h2 id="res-funnel-title" class="res__title">保底统计与公招位使用率</h2>
            <p class="res__sub">
              保底率按已计算保底星级的标签组统计。公招位使用率按观测时段内的招募时长估算。
            </p>
          </div>
        </header>

        <div class="funnel-kpis">
          <div class="funnel-kpi">
            <span>四星以上保底率</span>
            <strong class="rc-num">{{ rateText(summary.four_plus_rate ?? null) }}</strong>
            <small class="rc-mono">
              {{
                (guarantees.known_groups || 0) > 0
                  ? `${countText(guarantees.four_plus_groups)} / ${countText(guarantees.known_groups)} 组`
                  : '未记录保底组合'
              }}
            </small>
          </div>
          <div class="funnel-kpi">
            <span>五星以上保底率</span>
            <strong class="rc-num">{{ rateText(summary.five_plus_rate ?? null) }}</strong>
            <small class="rc-mono">
              {{
                (guarantees.known_groups || 0) > 0
                  ? `${countText(guarantees.five_plus_groups)} / ${countText(guarantees.known_groups)} 组`
                  : '未记录保底组合'
              }}
            </small>
          </div>
          <div class="funnel-kpi">
            <span>无保底时聘用 4★ / 5★</span>
            <strong class="rc-num">
              {{
                (outcomes.non_guarantee_samples || 0) > 0
                  ? `${countText(outcomes.no_guarantee_four)} / ${countText(outcomes.no_guarantee_five)}`
                  : '未记录'
              }}
            </strong>
            <small class="rc-mono">
              {{
                (outcomes.non_guarantee_samples || 0) > 0
                  ? `常规池样本 ${countText(outcomes.non_guarantee_samples)} 次`
                  : '缺少无保底样本'
              }}
            </small>
          </div>
          <div class="funnel-kpi">
            <span>疑似掉标签的结果占比</span>
            <strong class="rc-num">
              {{
                (outcomes.drop_eligible_results || 0) > 0
                  ? rateText(outcomes.suspected_drop_rate ?? null)
                  : '未记录'
              }}
            </strong>
            <small class="rc-mono">
              {{
                (outcomes.drop_eligible_results || 0) > 0
                  ? `${countText(outcomes.suspected_drop_results)} / ${countText(outcomes.drop_eligible_results)} 次`
                  : '缺少可判断样本'
              }}
            </small>
          </div>
        </div>

        <div class="usage-box">
          <div class="usage-box__head">
            <span>公招位使用率（估算）</span>
            <strong class="rc-num">{{ rateText(usage?.total?.utilization_rate ?? null) }}</strong>
          </div>
          <div class="usage-slots">
            <div v-for="slot in usageSlots" :key="slot.slot" class="usage-slot">
              <span class="rc-mono">{{ slot.slot }} 号位</span>
              <div class="usage-slot__bar">
                <i :style="{ width: `${slot.percent}%` }" />
              </div>
              <strong class="rc-mono">{{ rateText(slot.rate) }}</strong>
            </div>
          </div>
        </div>
      </section>
      <section class="rc-panel res__card" aria-labelledby="res-ledger-title">
        <header class="res__head">
          <div>
            <h2 id="res-ledger-title" class="res__title">凭证与库存</h2>
            <p class="res__sub">
              {{
                rewards?.account_bound
                  ? '按当前绑定森空岛账号的获取次数推算直接凭证与满潜信物折算值'
                  : '绑定森空岛账号后，可根据干员获取次数推算黄票与绿票收益'
              }}
            </p>
          </div>
          <span class="rc-pill" :class="binding ? 'rc-pill--live' : 'rc-pill--muted'">
            {{ binding ? '已绑定账号' : '未绑定账号' }}
          </span>
        </header>

        <div class="ledger-grid">
          <!-- 凭证收益与 PRTS 规则表 -->
          <div class="ledger-col">
            <h3 class="ledger-col__title">公招凭证收益估算</h3>
            <div class="cert-cards">
              <div class="cert-card">
                <img
                  v-if="!imageBroken('icon:高级凭证')"
                  :src="itemIconUrl('高级凭证')"
                  alt=""
                  @error="markBroken('icon:高级凭证')"
                />
                <div>
                  <span>高级凭证 · 黄票</span>
                  <strong class="rc-num" :class="{ 'is-unknown': yellowCert === '未记录' }">
                    {{ yellowCert }}
                  </strong>
                </div>
              </div>
              <div class="cert-card">
                <img
                  v-if="!imageBroken('icon:资质凭证')"
                  :src="itemIconUrl('资质凭证')"
                  alt=""
                  @error="markBroken('icon:资质凭证')"
                />
                <div>
                  <span>资质凭证 · 绿票</span>
                  <strong class="rc-num" :class="{ 'is-unknown': greenCert === '未记录' }">
                    {{ greenCert }}
                  </strong>
                </div>
              </div>
            </div>

            <div class="token-note">
              <span>满潜信物额外可兑：</span>
              <strong v-if="tokenAvailable">
                黄票 {{ number(tokenValue.yellow) }} · 绿票 {{ number(tokenValue.green) }}
                <small class="rc-mono"
                  >（{{ number(tokenValue.eligible_results) }} 次满潜重复）</small
                >
              </strong>
              <span v-else class="rc-muted"
                >再次聘用已满潜的干员后，这里会显示信物的可兑换数量。</span
              >
            </div>

            <table class="cert-table" aria-label="PRTS 公开招募凭证获取标准">
              <thead>
                <tr>
                  <th>星级</th>
                  <th>首次获取</th>
                  <th>重复获取(2-6/7+)</th>
                  <th>满潜信物兑换</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="rule in CERT_RULES" :key="rule.tier">
                  <td>
                    <strong>{{ rule.tier }}</strong>
                  </td>
                  <td>{{ rule.first }}</td>
                  <td>{{ rule.dup }}</td>
                  <td>{{ rule.token }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 仓库现有库存 -->
          <div class="ledger-col">
            <h3 class="ledger-col__title">仓库库存（不限统计时段）</h3>
            <ul class="inv-list">
              <li v-for="item in inventoryRows" :key="item.name" class="inv-row">
                <img
                  v-if="!imageBroken('inv:' + item.name)"
                  :src="item.icon"
                  alt=""
                  class="inv-row__icon"
                  @error="markBroken('inv:' + item.name)"
                />
                <div class="inv-row__body">
                  <strong>{{ item.label }}</strong>
                  <span class="rc-mono">{{ item.note }}</span>
                </div>
                <strong class="rc-num inv-row__val" :class="{ 'is-unknown': item.count === null }">
                  {{ item.count === null ? '未记录' : number(item.count) }}
                </strong>
              </li>
            </ul>

            <!-- 账号绑定控制栏 -->
            <div class="account-box">
              <template v-if="binding">
                <div class="account-box__info">
                  <strong>{{ binding.label || '当前绑定账号' }}</strong>
                  <span class="rc-mono rc-muted">
                    {{
                      Number.isInteger(binding.snapshot_count)
                        ? `${binding.snapshot_count} 份潜能快照`
                        : ''
                    }}
                  </span>
                </div>
                <button
                  type="button"
                  class="rc-btn rc-btn--sm rc-btn--danger"
                  :disabled="accountLoading"
                  @click="clearAccount"
                >
                  解除绑定
                </button>
              </template>
              <template v-else>
                <span class="account-box__hint">选择森空岛账号以统计凭证：</span>
                <template v-if="accounts.length">
                  <select
                    class="rc-select"
                    :value="selectedAccountKey"
                    :disabled="accountLoading"
                    aria-label="选择公招统计账号"
                    @change="chosenAccount = $event.target.value"
                  >
                    <option v-for="acc in accounts" :key="acc.account_key" :value="acc.account_key">
                      {{ acc.label || acc.account_key.slice(0, 8) }}
                    </option>
                  </select>
                  <button
                    type="button"
                    class="rc-btn rc-btn--sm rc-btn--primary"
                    :disabled="accountLoading || !selectedAccountKey"
                    @click="bindSelectedAccount"
                  >
                    {{ accountLoading ? '绑定中' : '绑定账号' }}
                  </button>
                </template>
                <span v-else class="rc-mono rc-muted">在养成规划同步森空岛数据后可绑定</span>
              </template>
              <p v-if="accountError" class="account-box__err" role="alert">{{ accountError }}</p>
            </div>
          </div>

          <!-- 支援机械潜能 -->
          <div class="ledger-col">
            <h3 class="ledger-col__title">支援机械潜能（森空岛快照）</h3>
            <div v-if="!potential?.available" class="rc-empty">
              <p class="rc-empty__title">还没有森空岛干员快照</p>
              <p class="rc-empty__copy">在养成规划刷新森空岛数据后，这里会显示全部支援机械潜能。</p>
            </div>
            <ul v-else class="pot-list">
              <li
                v-for="r in robots"
                :key="r.char_id || r.name"
                class="pot-row"
                :class="{ 'is-unowned': r.owned === false, 'is-full': r.potential === 6 }"
              >
                <span class="rc-avatar pot-row__avatar">
                  <img
                    v-if="!imageBroken('pot:' + r.name)"
                    :src="avatarUrl(r.name)"
                    :alt="r.name"
                    loading="lazy"
                    @error="markBroken('pot:' + r.name)"
                  />
                  <span v-else class="rc-avatar__fallback">{{ initialOf(r.name) }}</span>
                </span>
                <strong class="pot-row__name">{{ r.name }}</strong>
                <span class="pot-row__pips" aria-hidden="true">
                  <i
                    v-for="lv in 6"
                    :key="lv"
                    :class="{ 'is-on': Number.isInteger(r.potential) && lv <= r.potential }"
                  />
                </span>
                <span class="rc-mono pot-row__state">
                  <img
                    v-if="r.owned !== false && !imageBroken('rtok:' + r.name)"
                    :src="itemIconUrl(r.name + '的信物')"
                    alt=""
                    @error="markBroken('rtok:' + r.name)"
                  />
                  {{ robotLabel(r) }}
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.res {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.res__stale {
  margin-left: auto;
}

.res__skeleton {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.res__top-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  grid-template-areas:
    'spectrum recent'
    'operators operators';
}

.res__spectrum {
  grid-area: spectrum;
}

.res__recent {
  grid-area: recent;
}

.res__operators {
  grid-area: operators;
  border-top: 1px solid var(--rc-line);
}

.res__card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  min-width: 0;
}

.res__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  flex-wrap: wrap;
}

.res__title {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  color: var(--rc-ink);
}

.res__sub {
  margin: 3px 0 0;
  color: var(--rc-muted);
  font-size: 12.5px;
}

.res__total {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--rc-muted);
  font-size: 13px;
}

.res__total strong {
  font-size: 28px;
  color: var(--rc-ink);
}

.spectrum {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.spectrum__row {
  width: 100%;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 48px 54px;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border: 1px solid transparent;
  border-radius: var(--rc-r-sm);
  background: transparent;
  color: var(--rc-ink);
  font: inherit;
  cursor: pointer;
  transition: border-color 140ms var(--rc-ease);
}

.spectrum__row:hover {
  border-color: var(--rc-accent);
}

.spectrum__row.is-active {
  border-color: var(--rc-accent);
  background: var(--rc-accent-soft);
}

.spectrum__star {
  font-family: var(--rc-display);
  font-size: 14px;
  font-weight: 600;
  text-align: left;
}

.spectrum__track {
  height: 5px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  overflow: hidden;
}

.spectrum__track i {
  display: block;
  height: 100%;
  background: var(--rc-muted);
  border-radius: inherit;
}

.spectrum__row.is-active .spectrum__track i {
  background: var(--rc-accent);
}

.spectrum__count {
  font-size: 15px;
  text-align: right;
}

.spectrum__rate {
  color: var(--rc-muted);
  text-align: right;
}

.funnel-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.funnel-kpi {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.funnel-kpi span {
  font-size: 12px;
  color: var(--rc-muted);
}

.funnel-kpi strong {
  font-size: 21px;
  color: var(--rc-ink);
}

.funnel-kpi small {
  color: var(--rc-muted);
  font-size: 11px;
}

.usage-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--rc-r);
  background: var(--rc-surface-2);
}

.usage-box__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--rc-muted);
}

.usage-box__head strong {
  font-size: 18px;
  color: var(--rc-ink);
}

.usage-slots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
}

.usage-slot {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 44px;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--rc-muted);
}

.usage-slot__bar {
  height: 5px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  overflow: hidden;
}

.usage-slot__bar i {
  display: block;
  height: 100%;
  background: var(--rc-muted);
}

.usage-slot strong {
  text-align: right;
  color: var(--rc-ink-2);
}

.res__wall-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.res__wall-tools {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: min(100%, 314px);
}

.res__search {
  width: 100%;
  min-width: 0;
}

.op-wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: 0 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.op-tile {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 0;
  border-bottom: 1px solid var(--rc-line-soft);
  min-width: 0;
}

.op-tile__avatar {
  width: 40px;
  height: 40px;
  border-width: 0;
  border-radius: 8px;
  font-size: 13px;
}

.op-tile__body {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 4px 6px;
  min-width: 0;
  flex: 1;
}

.op-tile__name {
  font-size: 13px;
  font-weight: 700;
  color: var(--rc-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.op-tile__stars {
  font-size: 12px;
  color: var(--rc-muted);
  line-height: 1;
}

.op-tile__stats {
  grid-column: 1 / -1;
  display: flex;
  justify-content: space-between;
  color: var(--rc-muted);
  font-size: 11.5px;
}

.op-tile__stats strong {
  color: var(--rc-ink-2);
}

.res__empty-note {
  margin: 0;
  color: var(--rc-muted);
  font-size: 13px;
}

.recent-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
  align-content: start;
  gap: 0 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-chip {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--rc-line-soft);
  font-size: 13px;
}

.recent-chip small {
  grid-column: 2 / -1;
}

.res .rc-avatar__fallback {
  font-size: 12px;
}

.recent-chip__avatar {
  width: 32px;
  height: 32px;
  grid-row: span 2;
  border-radius: 5px;
  font-size: 10px;
}

.recent-chip em {
  font-style: normal;
  color: var(--rc-muted);
  font-weight: 700;
  font-size: 11px;
}

.recent-chip small {
  color: var(--rc-muted);
  font-size: 11px;
}

/* 凭证账本三栏 */
.ledger-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.95fr) minmax(0, 1fr);
  gap: 18px;
}

.ledger-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.ledger-col + .ledger-col {
  padding-left: 18px;
  border-left: 1px solid var(--rc-line-soft);
}

.ledger-col__title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--rc-muted);
}

.cert-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.cert-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.cert-card img {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.cert-card span {
  display: block;
  font-size: 11.5px;
  color: var(--rc-muted);
}

.cert-card strong {
  font-size: 22px;
  color: var(--rc-ink);
}

.cert-card strong.is-unknown,
.inv-row__val.is-unknown {
  font-size: 15px;
  color: var(--rc-muted);
}

.token-note {
  font-size: 12.5px;
  color: var(--rc-ink-2);
}

.cert-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}

.cert-table th,
.cert-table td {
  padding: 5px 6px;
  border-bottom: 1px solid var(--rc-line-soft);
  text-align: left;
}

.cert-table th {
  color: var(--rc-muted);
  font-weight: 600;
}

/* 仓库与账号 */
.inv-list,
.pot-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.inv-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.inv-row__icon {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.inv-row__body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.inv-row__body strong {
  font-size: 12.5px;
  color: var(--rc-ink);
}

.inv-row__body span {
  font-size: 11px;
  color: var(--rc-muted);
}

.inv-row__val {
  margin-left: auto;
  font-size: 20px;
}

.account-box {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--rc-line-soft);
}

.account-box__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
}

.account-box__hint {
  font-size: 12px;
  color: var(--rc-muted);
}

.account-box__err {
  width: 100%;
  margin: 0;
  color: var(--rc-red-ink);
  font-size: 12px;
}

/* 小车列表 */
.pot-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-bottom: 1px solid var(--rc-line-soft);
}

.pot-row.is-unowned {
  opacity: 0.58;
}

.pot-row__avatar {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  font-size: 11px;
}

.pot-row__name {
  font-size: 12.5px;
  color: var(--rc-ink);
}

.pot-row__pips {
  display: inline-flex;
  gap: 2px;
  margin-left: auto;
}

.pot-row__pips i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--rc-line);
}

.pot-row__pips i.is-on {
  background: var(--rc-muted);
}

.pot-row__state {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-width: 48px;
  justify-content: flex-end;
  font-size: 11.5px;
  color: var(--rc-muted);
}

.pot-row.is-full .pot-row__state {
  color: var(--rc-ink);
  font-weight: 700;
}

.pot-row__state img {
  width: 13px;
  height: 13px;
  object-fit: contain;
}

@media (max-width: 1120px) {
  .ledger-grid {
    grid-template-columns: 1fr;
  }

  .ledger-col + .ledger-col {
    padding-left: 0;
    border-left: 0;
    padding-top: 14px;
    border-top: 1px solid var(--rc-line-soft);
  }
}

@media (max-width: 850px) {
  .res__top-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'spectrum' 'operators' 'recent';
  }

  .res__recent {
    border-top: 1px solid var(--rc-line);
  }
}

@media (max-width: 680px) {
  .res__card {
    padding: 14px;
  }

  .funnel-kpis,
  .usage-slots,
  .cert-cards {
    grid-template-columns: 1fr;
  }
}
</style>
