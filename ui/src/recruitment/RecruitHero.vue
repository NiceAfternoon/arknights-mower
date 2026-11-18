<script setup>
/** 公招摘要：招募进展、仓库公招券记录与现有公招设置。 */
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { routerKey } from 'vue-router'
import RefreshOutline from '@vicons/ionicons5/es/RefreshOutline'
import { formatTime, itemIconUrl, number } from './format'
import { slotStates } from './overview'
import { officeCurrent } from './office'

const props = defineProps({
  overview: { type: Object, default: () => ({ slots: [], generated_at: null }) },
  inventory: { type: Object, default: () => ({ items: [], account_known: false }) },
  office: { type: Object, default: null },
  inventoryLoading: { type: Boolean, default: false },
  inventoryError: { type: String, default: '' },
  settings: { type: Object, default: () => ({}) },
  settingsLoading: { type: Boolean, default: false },
  readAt: { type: Number, default: null },
  refreshing: { type: Boolean, default: false },
  pendingCount: { type: Number, default: 0 },
  pendingKnown: { type: Boolean, default: true },
  pendingError: { type: String, default: '' },
  queuedCount: { type: Number, default: 0 },
  compact: { type: Boolean, default: false },
  showRefresh: { type: Boolean, default: true }
})
const emit = defineEmits(['refresh', 'open-pending'])
const router = inject(routerKey, null)

function settingsLocation() {
  const search = typeof window === 'undefined' ? '' : window.location.search
  return `/task-settings${search}#task-recruit`
}

function openSettings(event) {
  if (
    !router ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  event.preventDefault()
  router.push(settingsLocation())
}

const now = ref(Date.now() / 1000)
let ticker = null
onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now() / 1000
  }, 1000)
})
onBeforeUnmount(() => clearInterval(ticker))

const validTime = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const slots = computed(() => {
  const rows = Array.isArray(props.overview?.slots) ? props.overview.slots : []
  return [1, 2, 3, 4].map((slot) => {
    const row = rows.find((item) => item?.slot === slot)
    return { ...row, slot, state: Object.hasOwn(slotStates, row?.state) ? row.state : 'unknown' }
  })
})
const observed = computed(() => slots.value.some((row) => row.state !== 'unknown'))
const stateCounts = computed(() =>
  ['recruiting', 'completed', 'available', 'locked', 'unknown']
    .map((key) => ({
      key,
      ...slotStates[key],
      count: slots.value.filter((row) => row.state === key).length
    }))
    .filter((row) => row.count > 0 || ['recruiting', 'completed', 'available'].includes(row.key))
)
const observationText = computed(() => {
  const times = slots.value.map((row) => row.observed_at).filter(validTime)
  return times.length ? '最近观察 ' + formatTime(Math.max(...times)) : '运行公招后显示各公招位状态'
})
const nextFinish = computed(() => {
  const running = slots.value.filter((row) => row.state === 'recruiting')
  const timed = running
    .filter((row) => validTime(row.expected_finish_at))
    .sort((left, right) => left.expected_finish_at - right.expected_finish_at)
  const next = timed[0]
  if (!next) return running.length ? '招募中，完成时间随公招记录更新' : ''
  return next.expected_finish_at <= now.value
    ? next.slot + ' 号预计已完成，等待 Mower 收取'
    : next.slot + ' 号预计完成于 ' + formatTime(next.expected_finish_at)
})
const readClock = computed(() =>
  validTime(props.readAt) ? '记录读取于 ' + formatTime(props.readAt) : '正在读取公招记录'
)

const permit = computed(() => {
  const rows = Array.isArray(props.inventory?.items) ? props.inventory.items : []
  return rows.find((row) => row?.item_id === '7001' || row?.name === '招聘许可') || null
})
const permitCount = computed(() => {
  const count = permit.value?.count
  return Number.isInteger(count) && count >= 0 ? count : null
})
const permitText = computed(() => (permitCount.value === null ? '—' : number(permitCount.value)))
const officeStatus = computed(() => officeCurrent(props.office?.latest, now.value))
const permitNote = computed(() => {
  if (props.inventoryError)
    return permitCount.value === null ? '库存读取失败' : '读取失败 · 保留上次记录'
  if (props.inventoryLoading && permitCount.value === null) return '库存读取中'
  if (permitCount.value === null) return '扫描仓库后显示库存'
  const at = permit.value?.observed_at
  return validTime(at) ? '记录于 ' + formatTime(at) : '记录时间未知'
})

const enabledText = computed(() => {
  if (props.settingsLoading) return '正在读取公招设置'
  const enabled = props.settings?.recruit_enable
  return enabled === true
    ? '自动公招已启用'
    : enabled === false
      ? '自动公招未启用'
      : '公招设置未读取'
})
const settingsRows = computed(() => {
  const settings = props.settings || {}
  const knownNumber = (value, unit) =>
    !props.settingsLoading && typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? String(value) + unit
      : '—'
  let fiveStar = '—'
  if (!props.settingsLoading) {
    if (settings.recruit_auto_5 === 1) fiveStar = '自动选择'
    if (settings.recruit_auto_5 === 2) {
      fiveStar = settings.recruit_auto_only5 ? '手动选择，唯一组合自动' : '手动选择'
    }
  }
  return [
    { label: '启动间隔', value: knownNumber(settings.recruit_gap, ' 小时') },
    { label: '三星招募阈值', value: knownNumber(settings.recruitment_permit, ' 张') },
    { label: '五星招募策略', value: fiveStar },
    {
      label: '支援机械标签',
      value:
        !props.settingsLoading && typeof settings.recruit_robot === 'boolean'
          ? settings.recruit_robot
            ? '保留'
            : '不保留'
          : '—'
    }
  ]
})
</script>

<template>
  <section class="hero" :class="{ 'is-compact': compact }" aria-labelledby="recruit-hero-title">
    <div class="hero__workspace">
      <div class="hero__lead">
        <h1 id="recruit-hero-title" class="hero__title">
          公开招募<span class="hero__title-mark" aria-hidden="true">/</span>
        </h1>
        <p v-if="!compact" class="hero__lead-status" :class="{ 'is-error': pendingError }">
          <template v-if="pendingError">待选择记录更新失败</template>
          <template v-else-if="!pendingKnown">正在读取待选择标签</template>
          <template v-else-if="pendingCount > 0">{{ pendingCount }} 组稀有标签待选择</template>
          <template v-else-if="queuedCount > 0">{{ queuedCount }} 组等待执行</template>
          <template v-else>无待选择标签</template>
          <span v-if="pendingCount > 0 && queuedCount > 0" class="hero__queued">
            · {{ queuedCount }} 组等待执行
          </span>
        </p>
        <div class="hero__actions">
          <button
            v-if="pendingCount > 0"
            type="button"
            class="rc-btn hero__pending"
            @click="emit('open-pending')"
          >
            {{ compact ? `${pendingCount} 组标签待选择` : '选择标签' }}
          </button>
          <button
            v-else-if="queuedCount > 0"
            type="button"
            class="rc-btn rc-btn--ghost hero__queued-action"
            @click="emit('open-pending')"
          >
            查看待执行招募
          </button>
          <div v-if="!compact" class="hero__tools">
            <span class="hero__enabled" :class="{ 'is-on': settings?.recruit_enable === true }">
              {{ enabledText }}
            </span>
            <a class="hero__settings-link" :href="settingsLocation()" @click="openSettings">
              公招设置
            </a>
          </div>
        </div>
      </div>

      <section v-if="!compact" class="hero__current" aria-labelledby="recruit-current-title">
        <header class="hero__current-head">
          <h2 id="recruit-current-title">当前公招</h2>
          <span class="hero__observation">{{ observationText }}</span>
        </header>
        <p v-if="nextFinish" class="hero__next">{{ nextFinish }}</p>
        <p v-else-if="!observed" class="hero__empty">公招位还没有记录</p>
        <ul v-if="observed" class="hero__states" aria-label="公招状态汇总">
          <li v-for="state in stateCounts" :key="state.key">
            <span>{{ state.label }}</span
            ><strong>{{ state.count }}</strong>
          </li>
        </ul>
        <div class="hero__stock">
          <p class="hero__stock-item">
            <img :src="itemIconUrl('招聘许可')" alt="" class="hero__permit-icon" />
            <span>公招券库存</span>
            <strong class="hero__permit-count">{{ permitText }}</strong>
            <span v-if="permitCount !== null">张</span>
          </p>
          <p v-if="officeStatus.available !== null" class="hero__stock-item">
            可用刷新 <strong>{{ officeStatus.available }} / {{ officeStatus.capacity }}</strong>
            <span class="hero__stock-note">全部公招位共用</span>
          </p>
        </div>
        <p
          v-if="inventoryError || permitCount === null"
          class="hero__inventory-note"
          :class="{ 'is-error': inventoryError }"
        >
          {{ permitNote }}
        </p>
        <details class="hero__details">
          <summary>库存来源与设置</summary>
          <p v-if="!inventoryError && permitCount !== null" class="hero__inventory-note">
            {{ permitNote }}
          </p>
          <p class="hero__inventory-note">
            {{ inventory?.account_known === true ? '当前账号的仓库记录' : '当前档案的仓库记录' }}
          </p>
          <dl class="hero__settings-list">
            <div v-for="row in settingsRows" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>
        </details>
      </section>
    </div>

    <footer v-if="showRefresh" class="hero__footer">
      <div class="hero__tools">
        <span class="hero__clock" title="读取 Mower 最近保存的公招记录">{{ readClock }}</span>
        <button
          type="button"
          class="rc-btn rc-btn--ghost hero__refresh"
          :aria-busy="refreshing"
          :disabled="refreshing"
          @click="emit('refresh')"
        >
          <n-icon
            :component="RefreshOutline"
            :size="14"
            class="hero__refresh-icon"
            :class="{ 'is-busy': refreshing }"
            aria-hidden="true"
          />
          {{ refreshing ? '读取中' : '刷新记录' }}
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.hero {
  --rc-void-ink: var(--gp-paper-on-ink);
  --rc-void-muted: var(--gp-muted-on-ink);
  --rc-void-line: var(--gp-hair-on-ink);
  --rc-void-accent: var(--gp-accent-on-ink);
  padding: 28px 32px 20px;
  border-radius: var(--rc-r-lg);
  background: var(--gp-ink-panel);
  color: var(--rc-void-ink);
}

.hero__workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(290px, 0.85fr);
  align-items: center;
  gap: 28px;
}

.hero__title {
  margin: 0;
  font-family: var(--gp-display);
  font-size: clamp(2rem, 4vw, 3.5rem);
  line-height: 1.08;
  font-weight: 700;
  letter-spacing: -0.04em;
}

.hero__title-mark {
  margin-left: 0.09em;
  color: var(--rc-void-accent);
}

.hero__lead-status {
  margin: 12px 0 18px;
  font-size: 15px;
  color: var(--rc-void-muted);
}

.hero__lead-status.is-error,
.hero__inventory-note.is-error {
  color: #f2a998;
}

.hero__actions,
.hero__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.hero__pending,
.hero__queued-action {
  min-height: 36px;
}

.hero__pending {
  border-color: var(--rc-void-ink);
  background: var(--rc-void-ink);
  color: var(--gp-ink-panel);
  font-size: 13px;
}

.hero__pending:hover {
  border-color: var(--rc-void-accent);
  background: var(--rc-void-accent);
}

.hero__queued-action,
.hero__refresh {
  border-color: var(--rc-void-line);
  background: transparent;
  color: var(--rc-void-ink);
}

.hero__queued-action:hover,
.hero__refresh:hover {
  border-color: var(--rc-void-muted);
  background: var(--rc-void-line);
}

.hero__settings-link,
.hero__queued,
.hero__enabled.is-on {
  color: var(--rc-void-accent);
}

.hero__enabled,
.hero__settings-link,
.hero__clock,
.hero__observation,
.hero__inventory-note,
.hero__details {
  font-size: 12px;
}

.hero__enabled,
.hero__clock,
.hero__observation,
.hero__inventory-note,
.hero__details {
  color: var(--rc-void-muted);
}

.hero__settings-link {
  text-underline-offset: 3px;
}

.hero__settings-link:focus-visible,
.hero__details summary:focus-visible {
  outline: 2px solid var(--rc-void-accent);
  outline-offset: 3px;
}

.hero__current {
  min-width: 0;
  padding: 17px 19px 14px;
  border: 1px solid var(--rc-void-line);
  border-radius: var(--rc-r);
  background: var(--gp-ink-panel-2);
}

.hero__current-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 16px;
  flex-wrap: wrap;
}

.hero__current-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
}

.hero__next,
.hero__empty {
  margin: 10px 0 0;
  font-size: 15px;
}

.hero__next {
  color: var(--rc-void-accent);
  font-variant-numeric: tabular-nums;
}

.hero__states {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 15px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  color: var(--rc-void-muted);
  font-size: 12px;
}

.hero__states strong,
.hero__stock strong {
  margin-left: 5px;
  color: var(--rc-void-ink);
  font-weight: 650;
}

.hero__stock {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 18px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--rc-void-line);
}

.hero__stock-item {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  font-size: 13px;
}

.hero__stock-item strong {
  margin-left: 0;
}

.hero__permit-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
}

.hero__stock-note {
  margin-left: 3px;
  color: var(--rc-void-muted);
  font-size: 11px;
}

.hero__details {
  margin-top: 9px;
}

.hero__details summary {
  width: fit-content;
  cursor: pointer;
}

.hero__inventory-note {
  margin: 6px 0 0;
}

.hero__settings-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
  margin: 10px 0 0;
}

.hero__settings-list dd {
  margin: 0;
  color: var(--rc-void-ink);
  overflow-wrap: anywhere;
}

.hero__footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.hero__refresh {
  min-height: 30px;
  padding: 5px 10px;
  font-size: 12px;
}

.hero__refresh:disabled {
  opacity: 0.65;
}

.hero__refresh-icon.is-busy {
  animation: hero-spin 900ms linear infinite;
}

@keyframes hero-spin {
  to {
    transform: rotate(360deg);
  }
}

.hero.is-compact {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
  flex-wrap: wrap;
  padding: 15px 24px;
}

.hero.is-compact .hero__workspace {
  display: block;
}

.hero.is-compact .hero__lead {
  display: flex;
  align-items: center;
  gap: 8px 16px;
  flex-wrap: wrap;
}

.hero.is-compact .hero__title {
  font-size: 24px;
}

.hero.is-compact .hero__footer {
  margin: 0;
}

@media (max-width: 720px) {
  .hero {
    padding: 18px;
  }

  .hero__workspace {
    grid-template-columns: 1fr;
    gap: 15px;
  }

  .hero__lead-status {
    margin: 6px 0 10px;
  }

  .hero__current {
    padding: 12px 14px;
  }

  .hero__footer .hero__tools {
    width: 100%;
    justify-content: space-between;
  }

  .hero.is-compact {
    padding: 12px 16px;
  }

  .hero.is-compact .hero__title {
    font-size: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero__refresh-icon.is-busy {
    animation: none;
  }
}
</style>
