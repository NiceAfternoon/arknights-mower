<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { number, shortTime } from './format'
import { officeCurrent } from './office'

const props = defineProps({
  office: { type: Object, default: null },
  filters: { type: Object, default: () => ({}) }
})
const now = ref(Date.now() / 1000)
let timer = null
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now() / 1000
  }, 1000)
})
onBeforeUnmount(() => clearInterval(timer))

const current = computed(() => officeCurrent(props.office?.latest, now.value))
const recorded = computed(() => current.value.available !== null)
const period = computed(() => {
  const { start, end } = props.filters || {}
  return start == null && end == null ? '全部历史记录' : '当前统计时间段'
})
const observedAt = computed(() => shortTime(current.value.observedAt))
const progressAt = computed(() => shortTime(current.value.progressObservedAt))
const nextAt = computed(() => shortTime(current.value.nextAt))
const fullHours = computed(() => {
  const seconds = props.office?.estimated_full_seconds
  return Number.isFinite(seconds) ? number(seconds / 3600, 1) : '—'
})
</script>

<template>
  <section class="rc-panel office-refresh" aria-labelledby="office-refresh-title">
    <header class="rc-section-head">
      <h3 id="office-refresh-title" class="rc-section-title">公招刷新次数</h3>
      <span class="rc-mono rc-muted">基建办公室 · 全部公招位共用</span>
    </header>

    <template v-if="recorded">
      <div class="office-refresh__current">
        <div>
          <span class="office-refresh__label">可用刷新次数</span>
          <p class="office-refresh__balance">
            <strong class="rc-num">{{ current.available }}</strong>
            <span>/ {{ current.capacity }}</span>
          </p>
          <span v-if="observedAt" class="rc-mono rc-faint">记录于 {{ observedAt }}</span>
        </div>
        <div>
          <span class="office-refresh__label">{{
            current.full ? '刷新次数已满' : '下一次恢复（预计）'
          }}</span>
          <p class="office-refresh__next rc-num">{{ current.nextText }}</p>
          <span v-if="!current.full && nextAt" class="rc-mono rc-faint">{{ nextAt }}</span>
        </div>
      </div>

      <div v-if="current.progress !== null" class="office-refresh__progress">
        <div class="office-refresh__progress-label">
          <span>办公室恢复进度</span>
          <strong class="rc-num">{{ number(current.progress) }}%</strong>
        </div>
        <div
          class="office-refresh__track"
          role="progressbar"
          aria-label="办公室恢复进度"
          :aria-valuenow="current.progress"
          :aria-valuemin="0"
          :aria-valuemax="100"
        >
          <i :style="{ width: `${current.progress}%` }" />
        </div>
        <span v-if="progressAt" class="rc-mono rc-faint">办公室记录于 {{ progressAt }}</span>
      </div>
    </template>
    <p v-else class="office-refresh__empty rc-muted">
      Mower 进入公招和办公室后，这里会显示可用刷新次数、恢复进度和下一次恢复时间。
    </p>

    <div class="office-refresh__history">
      <p class="office-refresh__period rc-mono">{{ period }} · 全部公招位</p>
      <dl class="office-refresh__metrics">
        <div>
          <dt>期间恢复次数</dt>
          <dd class="rc-num">{{ number(office?.recovered_count) }}<small>次</small></dd>
        </div>
        <div>
          <dt>次数已满的时长</dt>
          <dd class="rc-num">{{ fullHours }}<small>小时</small></dd>
        </div>
        <div>
          <dt>预计少恢复次数</dt>
          <dd class="rc-num">
            {{ number(office?.estimated_missed_refreshes, 1) }}<small>次</small>
          </dd>
        </div>
      </dl>
      <p class="office-refresh__note rc-muted">
        恢复次数按两次读取之间的次数变化和刷新记录计算。次数已满后暂停恢复，满额时长和少恢复次数根据办公室记录估算。
      </p>
    </div>
  </section>
</template>

<style scoped>
.office-refresh {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 18px;
  min-width: 0;
}
.office-refresh__current {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 16px;
}
.office-refresh__label,
.office-refresh__metrics dt {
  color: var(--rc-muted);
  font-size: 12px;
  line-height: 1.6;
}
.office-refresh__balance,
.office-refresh__next {
  margin: 6px 0;
  min-height: 35px;
}
.office-refresh__balance strong {
  font-size: 32px;
}
.office-refresh__balance span {
  padding-left: 6px;
  color: var(--rc-muted);
  font-size: 18px;
}
.office-refresh__next {
  font-size: 24px;
  overflow-wrap: anywhere;
}
.office-refresh__progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.office-refresh__progress-label {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}
.office-refresh__track {
  height: 7px;
  border-radius: 4px;
  background: var(--rc-line-soft);
  overflow: hidden;
}
.office-refresh__track i {
  display: block;
  height: 100%;
  background: var(--rc-accent);
}
.office-refresh__history {
  margin-top: auto;
  border-top: 1px solid var(--rc-line-soft);
  padding-top: 12px;
}
.office-refresh__period {
  margin: 0 0 10px;
  color: var(--rc-muted);
}
.office-refresh__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}
.office-refresh__metrics dd {
  margin: 5px 0;
  font-size: 22px;
}
.office-refresh__metrics small {
  margin-left: 4px;
  font-size: 11px;
  color: var(--rc-muted);
}
.office-refresh__note,
.office-refresh__empty {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 480px) {
  .office-refresh__next {
    font-size: 21px;
  }
  .office-refresh__metrics {
    gap: 8px;
  }
}
</style>
