<script setup>
/**
 * 凭证与库存账本：凭证收益、仓库现有、小车潜能和账号绑定。
 * 所有缺失值显示「未记录」，只有真实记录到的 0 才显示 0。
 */
import { computed, ref } from 'vue'
import { avatarUrl, itemIconUrl, number, rangeText, shortTime, DASH } from './format'

const INVENTORY_ITEMS = [
  { name: '高级凭证', label: '高级凭证 · 黄票' },
  { name: '资质凭证', label: '资质凭证 · 绿票' },
  { name: '招聘许可', label: '招聘许可' }
]

const props = defineProps({
  rewards: { type: Object, default: null },
  inventory: { type: Object, default: null },
  potential: { type: Object, default: null },
  account: { type: Object, default: null },
  accountLoading: { type: Boolean, default: false },
  accountError: { type: String, default: '' }
})
const emit = defineEmits(['bind-account', 'clear-account'])

const binding = computed(() => props.account?.binding || null)
const accounts = computed(() =>
  Array.isArray(props.account?.accounts) ? props.account.accounts : []
)
const bound = computed(() => Boolean(binding.value))
const chosenAccount = ref(null)
const selectedKey = computed(() => {
  const rows = accounts.value
  if (!rows.length) return null
  return rows.some((row) => row.account_key === chosenAccount.value)
    ? chosenAccount.value
    : rows[0].account_key
})
const accountMeta = computed(() => {
  const row = binding.value
  if (!row) return ''
  const snapshots = Number.isInteger(row.snapshot_count)
    ? `${row.snapshot_count} 份快照`
    : '快照数未记录'
  const latest =
    typeof row.latest_observed_at === 'number' ? shortTime(row.latest_observed_at) : null
  return `${snapshots} · 最近 ${latest || '未记录'}`
})

/** 范围值：null 显示未记录，等值只显示一个数，不等时显示区间。 */
function certificateText(range) {
  const text = rangeText(range)
  return text === DASH ? '未记录' : text
}

const certificates = computed(() => props.rewards?.certificates || null)
const yellowRange = computed(() => certificateText(certificates.value?.yellow))
const greenRange = computed(() => certificateText(certificates.value?.green))
const rewardsBound = computed(() => props.rewards?.account_bound === true)
const tokens = computed(() => certificates.value?.token_value || null)
const tokenAvailable = computed(
  () => Number.isInteger(tokens.value?.eligible_results) && tokens.value.eligible_results > 0
)
const exchange = computed(() => {
  const green = certificates.value?.exchange_green
  const yellow = certificates.value?.exchange_yellow
  return Number.isFinite(green) || Number.isFinite(yellow) ? { green, yellow } : null
})
const certificateNote = computed(() =>
  rewardsBound.value ? '根据招募记录和干员获取次数计算' : '绑定账号后统计凭证'
)

const inventoryRows = computed(() =>
  INVENTORY_ITEMS.map((item) => {
    const source = Array.isArray(props.inventory?.items) ? props.inventory.items : []
    const row = source.find((entry) => entry?.name === item.name)
    const count = Number.isInteger(row?.count) && row.count >= 0 ? row.count : null
    return {
      ...item,
      count,
      icon: itemIconUrl(item.name),
      observedText: observedText(count, row?.observed_at)
    }
  })
)

function observedText(count, observedAt) {
  if (count === null) return '扫描仓库后显示库存'
  const at =
    typeof observedAt === 'number' && Number.isFinite(observedAt) ? shortTime(observedAt) : null
  return at ? `记录于 ${at}` : '记录时间未知'
}

const potential = computed(() => props.potential || null)
const potentialAvailable = computed(() => potential.value?.available === true)
const robots = computed(() =>
  (Array.isArray(potential.value?.robots) ? potential.value.robots : [])
    .filter((row) => row && typeof row.name === 'string' && row.name)
    .slice(0, 12)
)
const potentialSummary = computed(() => {
  const rows = robots.value
  return {
    total: rows.length,
    owned: rows.filter((row) => row.owned === true).length,
    full: rows.filter((row) => row.potential === 6).length
  }
})
const potentialObserved = computed(() => {
  const at = potential.value?.observed_at
  return typeof at === 'number' && Number.isFinite(at) ? shortTime(at) : null
})

function pips(row) {
  if (!Number.isInteger(row.potential) || row.potential < 1 || row.potential > 6) return []
  return [1, 2, 3, 4, 5, 6].map((level) => ({ level, on: row.potential >= level }))
}

function robotState(row) {
  if (row.owned === false) return '未持有'
  if (!Number.isInteger(row.potential) || row.potential < 1) return '未记录'
  return row.potential + '潜'
}

function fallback(name) {
  const first = Array.from(String(name || '').trim())[0]
  return first || '?'
}

function hideBroken(event) {
  const image = event?.target
  if (image) image.style.display = 'none'
}

function chooseAccount(event) {
  chosenAccount.value = event?.target?.value || null
}

function bindSelected() {
  const key = selectedKey.value
  if (!key || props.accountLoading) return
  emit('bind-account', key)
}
</script>

<template>
  <section
    class="rc-ledger rc-panel rc-rise"
    :style="{ '--rc-i': 4 }"
    aria-labelledby="rc-ledger-title"
  >
    <header class="rc-ledger__head">
      <div>
        <h3 id="rc-ledger-title" class="rc-ledger__title">凭证与库存</h3>
      </div>
      <span class="rc-mono rc-ledger__scope">{{ bound ? '按当前绑定账号' : '未绑定账号' }}</span>
    </header>

    <div class="rc-ledger__grid">
      <section class="rc-ledger__block" aria-labelledby="rc-ledger-certs">
        <h4 id="rc-ledger-certs" class="rc-ledger__block-title">凭证收益</h4>
        <div class="rc-ledger__certs">
          <div class="rc-ledger__cert">
            <span class="rc-ledger__label">高级凭证 · 黄票</span>
            <strong
              class="rc-ledger__value rc-num"
              :class="{ 'is-unknown': yellowRange === '未记录' }"
            >
              {{ yellowRange }}
            </strong>
          </div>
          <div class="rc-ledger__cert">
            <span class="rc-ledger__label">资质凭证 · 绿票</span>
            <strong
              class="rc-ledger__value rc-num"
              :class="{ 'is-unknown': greenRange === '未记录' }"
            >
              {{ greenRange }}
            </strong>
          </div>
        </div>
        <p class="rc-mono rc-ledger__note">{{ certificateNote }}</p>
        <div class="rc-ledger__token">
          <span class="rc-kicker">满潜信物可兑换凭证</span>
          <p v-if="tokenAvailable" class="rc-ledger__token-line">
            黄票 <strong>{{ number(tokens.yellow) }}</strong> · 绿票
            <strong>{{ number(tokens.green) }}</strong>
          </p>
          <p v-else class="rc-ledger__token-line rc-muted">
            招募前已满潜的干员再次获得时，信物会计入这里。
          </p>
          <span v-if="tokenAvailable" class="rc-mono rc-faint">
            按招募前已满潜的 {{ number(tokens.eligible_results) }} 次招募结果计算
          </span>
          <span v-if="exchange" class="rc-mono rc-faint">
            实际兑换 黄票 {{ exchange.yellow === null ? '未记录' : number(exchange.yellow) }} · 绿票
            {{ exchange.green === null ? '未记录' : number(exchange.green) }}
          </span>
        </div>
      </section>

      <section class="rc-ledger__block" aria-labelledby="rc-ledger-inventory">
        <h4 id="rc-ledger-inventory" class="rc-ledger__block-title">仓库现有</h4>
        <ul class="rc-ledger__inventory">
          <li v-for="row in inventoryRows" :key="row.name" class="rc-ledger__item">
            <span class="rc-ledger__icon">
              <img :src="row.icon" :alt="row.label + ' 图标'" loading="lazy" @error="hideBroken" />
            </span>
            <span class="rc-ledger__item-body">
              <span class="rc-ledger__item-name">{{ row.label }}</span>
              <span class="rc-mono rc-ledger__item-time">{{ row.observedText }}</span>
            </span>
            <strong
              class="rc-ledger__item-count rc-num"
              :class="{ 'is-unknown': row.count === null }"
            >
              {{ row.count === null ? '未记录' : number(row.count) }}
            </strong>
          </li>
        </ul>
        <p class="rc-mono rc-ledger__note">仓库最近记录，不随统计范围变化</p>
      </section>

      <section class="rc-ledger__block" aria-labelledby="rc-ledger-potential">
        <h4 id="rc-ledger-potential" class="rc-ledger__block-title">小车潜能</h4>
        <div v-if="!potentialAvailable" class="rc-ledger__empty">
          <p class="rc-ledger__empty-title">还没有森空岛快照</p>
          <p class="rc-mono rc-faint">在养成规划刷新森空岛数据后显示。</p>
        </div>
        <template v-else>
          <p class="rc-mono rc-ledger__potential-summary">
            已持有 {{ potentialSummary.owned }}/{{ potentialSummary.total }} · 满潜
            {{ potentialSummary.full }}
            <span v-if="potential.account_known === false"> · 来自最近同步的森空岛账号</span>
          </p>
          <ul class="rc-ledger__robots">
            <li
              v-for="robot in robots"
              :key="robot.char_id || robot.name"
              class="rc-ledger__robot"
              :class="{
                'is-unowned': robot.owned === false,
                'is-full': robot.potential === 6
              }"
            >
              <span class="rc-avatar rc-ledger__robot-avatar">
                <span class="rc-avatar__fallback rc-ledger__robot-fallback">{{
                  fallback(robot.name)
                }}</span>
                <img
                  :src="avatarUrl(robot.name)"
                  :alt="robot.name + ' 头像'"
                  loading="lazy"
                  @error="hideBroken"
                />
              </span>
              <span class="rc-ledger__robot-name" :title="robot.name">{{ robot.name }}</span>
              <span
                v-if="pips(robot).length"
                class="rc-ledger__pips"
                :class="{ 'is-full': robot.potential === 6 }"
                :aria-label="robot.name + ' 潜能 ' + robot.potential + '/6'"
              >
                <i v-for="pip in pips(robot)" :key="pip.level" :class="{ 'is-on': pip.on }"></i>
              </span>
              <span
                class="rc-mono rc-ledger__robot-state"
                :class="{ 'is-full': robot.potential === 6 }"
              >
                {{ robotState(robot) }}
              </span>
            </li>
          </ul>
          <p class="rc-mono rc-faint">
            森空岛当前快照<span v-if="potentialObserved"> · 同步于 {{ potentialObserved }}</span
            >，不随统计范围变化
          </p>
        </template>
      </section>
    </div>

    <div class="rc-ledger__account">
      <template v-if="bound">
        <span class="rc-pill rc-pill--live">已绑定</span>
        <span class="rc-ledger__account-label">{{ binding.label || '当前账号' }}</span>
        <span class="rc-mono rc-ledger__account-meta">{{ accountMeta }}</span>
        <button
          type="button"
          class="rc-btn rc-btn--sm rc-btn--danger"
          :disabled="accountLoading"
          @click="emit('clear-account')"
        >
          解除绑定
        </button>
      </template>
      <template v-else>
        <span class="rc-pill rc-pill--muted">未绑定</span>
        <span class="rc-ledger__account-hint">绑定后按账号统计凭证与潜能</span>
        <template v-if="accounts.length">
          <select
            class="rc-select"
            :value="selectedKey"
            :disabled="accountLoading"
            aria-label="选择公招统计账号"
            @change="chooseAccount"
          >
            <option v-for="row in accounts" :key="row.account_key" :value="row.account_key">
              {{ row.label || row.account_key.slice(0, 8) }}
            </option>
          </select>
          <button
            type="button"
            class="rc-btn rc-btn--sm rc-btn--primary"
            :disabled="accountLoading || !selectedKey"
            @click="bindSelected"
          >
            {{ accountLoading ? '绑定中' : '绑定账号' }}
          </button>
        </template>
        <span v-else class="rc-mono rc-faint">在养成规划同步森空岛账号</span>
      </template>
      <span v-if="accountError" class="rc-ledger__account-error" role="alert">{{
        accountError
      }}</span>
    </div>
  </section>
</template>

<style scoped>
.rc-ledger {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 22px 16px;
}

.rc-ledger__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.rc-ledger__title {
  margin: 6px 0 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.rc-ledger__scope {
  color: var(--rc-faint);
}

.rc-ledger__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr) minmax(0, 1.3fr);
  gap: 22px;
}

.rc-ledger__block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.rc-ledger__block + .rc-ledger__block {
  padding-left: 22px;
  border-left: 1px solid var(--rc-line-soft);
}

.rc-ledger__block-title {
  margin: 0;
  color: var(--rc-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.rc-ledger__certs {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rc-ledger__cert {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.rc-ledger__label {
  color: var(--rc-faint);
  font-size: 11px;
}

.rc-ledger__value {
  font-size: 30px;
  font-weight: 700;
  line-height: 1.05;
}

.rc-ledger__value.is-unknown,
.rc-ledger__item-count.is-unknown {
  color: var(--rc-faint);
  font-size: 17px;
  font-weight: 600;
}

.rc-ledger__note {
  margin: 0;
  color: var(--rc-faint);
}

.rc-ledger__token {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 2px;
  padding-top: 10px;
  border-top: 1px solid var(--rc-line-soft);
}

.rc-ledger__token-line {
  margin: 0;
  color: var(--rc-ink-2);
  font-size: 13px;
}

.rc-ledger__token-line strong {
  font-family: var(--rc-display);
  font-size: 17px;
}

.rc-ledger__token-line em {
  margin-left: 6px;
  padding: 1px 6px;
  border: 1px solid color-mix(in srgb, var(--rc-accent) 45%, var(--rc-line));
  border-radius: 4px;
  color: var(--rc-accent-ink);
  font-size: 11px;
  font-style: normal;
  white-space: nowrap;
}

.rc-ledger__inventory {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rc-ledger__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 7px 0;
}

.rc-ledger__item + .rc-ledger__item {
  border-top: 1px solid var(--rc-line-soft);
}

.rc-ledger__icon {
  display: inline-grid;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--rc-line-soft);
  border-radius: 7px;
  background: var(--rc-paper-2);
}

.rc-ledger__icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.rc-ledger__item-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rc-ledger__item-name {
  overflow: hidden;
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-ledger__item-time {
  color: var(--rc-faint);
  font-size: 10px;
}

.rc-ledger__item-count {
  margin-left: auto;
  font-size: 21px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.rc-ledger__potential-summary {
  margin: 0;
  color: var(--rc-muted);
}

.rc-ledger__robots {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 8px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rc-ledger__robot {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  grid-template-areas:
    'avatar name'
    'avatar pips'
    'avatar state';
  align-items: center;
  gap: 1px 8px;
  min-width: 0;
}

.rc-ledger__robot-avatar {
  grid-area: avatar;
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 7px;
}

.rc-ledger__robot-avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.rc-ledger__robot-fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 12px;
}

.rc-ledger__robot-name {
  grid-area: name;
  overflow: hidden;
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-ledger__pips {
  grid-area: pips;
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.rc-ledger__pips i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--rc-line);
}

.rc-ledger__pips i.is-on {
  background: var(--rc-accent);
}

.rc-ledger__pips.is-full i.is-on {
  background: var(--rc-green);
}

.rc-ledger__robot-state {
  grid-area: state;
  color: var(--rc-faint);
  font-size: 10px;
}

.rc-ledger__robot-state.is-full {
  color: var(--rc-green-ink);
  font-weight: 600;
}

.rc-ledger__robot.is-unowned {
  opacity: 0.55;
}

.rc-ledger__robot.is-unowned .rc-ledger__robot-avatar img {
  filter: grayscale(1);
}

.rc-ledger__empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.rc-ledger__empty-title {
  margin: 0;
  color: var(--rc-muted);
  font-size: 13px;
  font-weight: 600;
}

.rc-ledger__account {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 13px;
  border-top: 1px solid var(--rc-line-soft);
}

.rc-ledger__account-label {
  font-size: 13px;
  font-weight: 600;
}

.rc-ledger__account-hint {
  color: var(--rc-muted);
  font-size: 12px;
}

.rc-ledger__account-meta {
  color: var(--rc-faint);
}

.rc-ledger__account .rc-btn {
  margin-left: auto;
}

.rc-ledger__account-error {
  width: 100%;
  color: var(--rc-red);
  font-size: 12px;
}

@media (max-width: 1080px) {
  .rc-ledger__grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .rc-ledger__block--potential {
    grid-column: 1 / -1;
  }
}

@media (max-width: 720px) {
  .rc-ledger {
    padding: 16px 16px 14px;
  }
  .rc-ledger__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }
  .rc-ledger__block + .rc-ledger__block {
    padding-left: 0;
    border-left: 0;
    border-top: 1px solid var(--rc-line-soft);
    padding-top: 16px;
  }
  .rc-ledger__account .rc-btn {
    margin-left: 0;
  }
}
</style>
