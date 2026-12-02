<script setup>
import { computed, inject, ref } from 'vue'
import { NIcon } from 'naive-ui'
import { routerKey } from 'vue-router'
import RefreshOutline from '@vicons/ionicons5/es/RefreshOutline'
import SettingsOutline from '@vicons/ionicons5/es/SettingsOutline'
import { formatTime, number } from './format'
import { officeCurrent } from './office'

const props = defineProps({
  overview: { type: Object, default: () => ({ slots: [], generated_at: null }) },
  inventory: { type: Object, default: () => ({ items: [], account_known: false }) },
  office: { type: Object, default: null },
  settings: { type: Object, default: () => ({}) },
  readAt: { type: Number, default: null },
  refreshing: { type: Boolean, default: false },
  pendingCount: { type: Number, default: 0 },
  pendingKnown: { type: Boolean, default: true },
  queuedCount: { type: Number, default: 0 }
})

const emit = defineEmits(['refresh', 'open-pending'])
const router = inject(routerKey, null)

const showResources = ref(false)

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
  ) {
    return
  }
  event.preventDefault()
  router.push(settingsLocation())
}

const validTime = (val) => typeof val === 'number' && Number.isFinite(val) && val >= 0

const officeStatus = computed(() => officeCurrent(props.office?.latest))

function findInventoryCount(name, itemId) {
  const rows = Array.isArray(props.inventory?.items) ? props.inventory.items : []
  const row = rows.find((item) => item?.name === name || item?.item_id === itemId)
  return Number.isInteger(row?.count) && row.count >= 0 ? row.count : null
}

const resourceItems = computed(() => {
  const permit = findInventoryCount('招聘许可', '7001')
  const expeditedRaw = props.overview?.base?.expedited_permit?.count
  const expedited = Number.isInteger(expeditedRaw) && expeditedRaw >= 0 ? expeditedRaw : null
  const yellow = findInventoryCount('高级凭证', '4004')
  const green = findInventoryCount('资质凭证', '4005')

  return [
    { label: '招聘许可', value: permit },
    { label: '加急许可', value: expedited },
    { label: '高级凭证', value: yellow },
    { label: '资质凭证', value: green }
  ]
})

const policySummary = computed(() => {
  const s = props.settings || {}
  const gap =
    typeof s.recruit_gap === 'number' && Number.isFinite(s.recruit_gap) ? `${s.recruit_gap}h` : '—'
  const threshold =
    typeof s.recruitment_permit === 'number' && Number.isFinite(s.recruitment_permit)
      ? `≥${s.recruitment_permit} 张招三星`
      : '三星阈值未设'
  let five = '五星未设'
  if (s.recruit_auto_5 === 1) five = '五星自动开招'
  else if (s.recruit_auto_5 === 2) {
    five = s.recruit_auto_only5 ? '五星手动（唯一自动）' : '五星留待手动'
  }
  const robot = s.recruit_auto_robot
    ? '未满潜小车自动 3:50'
    : s.recruit_robot === false
      ? '小车不保留'
      : '小车标签保留'
  return [
    { label: '巡检间隔', value: gap },
    { label: '三星门槛', value: threshold },
    { label: '五星策略', value: five },
    { label: '支援机械', value: robot }
  ]
})
</script>

<template>
  <header class="cmd">
    <div class="cmd__bar">
      <div>
        <h1 class="cmd__title">公招统计</h1>
        <span v-if="validTime(readAt)" class="cmd__clock">读取于 {{ formatTime(readAt) }}</span>
      </div>
      <div class="cmd__actions">
        <button
          v-if="pendingKnown && pendingCount > 0"
          type="button"
          class="rc-btn cmd__pending"
          @click="emit('open-pending')"
        >
          {{ pendingCount }} 组标签待选择
        </button>
        <button
          v-else-if="pendingKnown && queuedCount > 0"
          type="button"
          class="rc-btn"
          @click="emit('open-pending')"
        >
          {{ queuedCount }} 组方案等待执行
        </button>
        <button
          type="button"
          class="rc-btn"
          :aria-expanded="showResources"
          aria-controls="recruit-resources"
          @click="showResources = !showResources"
        >
          <n-icon :component="SettingsOutline" :size="15" />
          物资与设置
        </button>
        <button
          type="button"
          class="rc-btn"
          :disabled="refreshing"
          :aria-busy="refreshing"
          @click="emit('refresh')"
        >
          <n-icon :component="RefreshOutline" :size="15" />
          {{ refreshing ? '读取中' : '刷新记录' }}
        </button>
      </div>
    </div>

    <div v-show="showResources" id="recruit-resources" class="cmd__details rc-panel">
      <section>
        <h2>物资库存</h2>
        <dl>
          <div v-for="item in resourceItems" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value === null ? '—' : number(item.value) }}</dd>
          </div>
          <div>
            <dt>公招刷新次数</dt>
            <dd>{{ officeStatus.available ?? '—' }}/{{ officeStatus.capacity }}</dd>
          </div>
        </dl>
      </section>
      <section>
        <div class="cmd__section-head">
          <h2>自动公招</h2>
          <span class="cmd__clock">{{
            settings.recruit_enable === true
              ? '已启用'
              : settings.recruit_enable === false
                ? '未启用'
                : '状态未知'
          }}</span>
          <a class="rc-link" :href="settingsLocation()" @click="openSettings">公招设置</a>
        </div>
        <dl>
          <div v-for="row in policySummary" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </header>
</template>

<style scoped>
.cmd__bar,
.cmd__actions,
.cmd__section-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.cmd__bar {
  justify-content: space-between;
  gap: 12px 16px;
}
.cmd__title {
  margin: 0;
  font-size: 28px;
  font-weight: 650;
  line-height: 1.35;
}
.cmd__clock {
  color: var(--rc-muted);
  font-size: 12px;
}
.cmd__pending {
  background: var(--rc-amber-soft);
  border-color: transparent;
  color: var(--rc-amber-ink);
}
.cmd__details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px 32px;
  margin-top: 16px;
  padding: 18px 22px;
}
.cmd__details h2 {
  margin: 0;
  font-size: 15px;
}
.cmd__section-head a {
  margin-left: auto;
}
.cmd__details dl {
  display: grid;
  gap: 5px;
  margin: 8px 0 0;
}
.cmd__details dl div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.cmd__details dt {
  color: var(--rc-muted);
}
.cmd__details dd {
  margin: 0;
}
@media (max-width: 650px) {
  .cmd__title {
    font-size: 24px;
  }
  .cmd__details {
    grid-template-columns: minmax(0, 1fr);
  }
  .cmd__actions {
    gap: 6px;
  }
  .cmd__actions .rc-btn {
    padding-inline: 9px;
  }
}
</style>
