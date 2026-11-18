<script setup>
import { computed } from 'vue'
import { number, percent } from './format'

const props = defineProps({ usage: { type: Object, default: null } })
const total = computed(() => props.usage?.total || {})
const rows = computed(() => (Array.isArray(props.usage?.slots) ? props.usage.slots : []))
const hasData = computed(
  () => (total.value.observed_seconds ?? 0) > 0 || (total.value.unknown_seconds ?? 0) > 0
)

function hours(seconds, observed, unit = true) {
  return observed > 0 && Number.isFinite(seconds)
    ? `${number(seconds / 3600, 1)}${unit ? ' 小时' : ''}`
    : '—'
}
</script>

<template>
  <section class="slot-usage rc-panel" aria-labelledby="slot-usage-title">
    <header class="rc-section-head">
      <h3 id="slot-usage-title" class="rc-section-title">公招位使用情况</h3>
      <span class="rc-mono rc-muted">
        按记录估算<span v-if="total.observed_seconds > 0">
          · 累计统计 {{ hours(total.observed_seconds, total.observed_seconds) }}</span
        >
      </span>
    </header>
    <template v-if="hasData">
      <dl class="slot-usage__summary">
        <div>
          <dt>招募时间占比</dt>
          <dd class="rc-num">{{ percent(total.utilization_rate) }}</dd>
        </div>
        <div>
          <dt>招募时长</dt>
          <dd class="rc-num">{{ hours(total.recruiting_seconds, total.observed_seconds) }}</dd>
        </div>
        <div>
          <dt>完成后等待领取</dt>
          <dd class="rc-num">
            {{ hours(total.completed_waiting_seconds, total.observed_seconds) }}
          </dd>
        </div>
        <div>
          <dt>空闲时长</dt>
          <dd class="rc-num">{{ hours(total.available_seconds, total.observed_seconds) }}</dd>
        </div>
      </dl>
      <div class="slot-usage__table-wrap">
        <table class="slot-usage__table">
          <thead>
            <tr>
              <th scope="col">公招位</th>
              <th scope="col">招募时长</th>
              <th scope="col">等待领取</th>
              <th scope="col">空闲时长</th>
              <th scope="col">招募时间占比</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.slot">
              <th scope="row">{{ row.slot }} 号</th>
              <td>{{ hours(row.recruiting_seconds, row.observed_seconds, false) }}</td>
              <td>{{ hours(row.completed_waiting_seconds, row.observed_seconds, false) }}</td>
              <td>{{ hours(row.available_seconds, row.observed_seconds, false) }}</td>
              <td>{{ percent(row.utilization_rate) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="slot-usage__note rc-muted">
        表格中的时长单位为小时。 招募时间占比 = 招募时长 ÷（招募时长 + 等待领取时长 + 空闲时长）。
        每个公招位按首次到最近一次状态记录之间的时段统计，招募完成时间按开招时间和所选时长估算，提前领取时按领取时间结束计时。
        领取后到下一次开招计为空闲。
        <span v-if="total.unknown_seconds > 0">
          另有 {{ hours(total.unknown_seconds, total.unknown_seconds) }} 仅记录到公招位状态。
        </span>
      </p>
    </template>
    <p v-else class="slot-usage__note rc-muted">
      Mower 记录公招位状态后，这里会汇总招募、等待领取和空闲时长。
    </p>
  </section>
</template>

<style scoped>
.slot-usage {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.slot-usage__summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
}
.slot-usage__summary dt {
  color: var(--rc-muted);
  font-size: 12px;
}
.slot-usage__summary dd {
  margin: 6px 0 0;
  font-size: 22px;
}
.slot-usage__table-wrap {
  overflow-x: auto;
}
.slot-usage__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  text-align: right;
  white-space: nowrap;
}
.slot-usage__table th,
.slot-usage__table td {
  padding: 9px 10px;
  border-bottom: 1px solid var(--rc-line-soft);
}
.slot-usage__table th:first-child {
  text-align: left;
}
.slot-usage__note {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 720px) {
  .slot-usage__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .slot-usage__table {
    font-size: 11px;
  }
  .slot-usage__table th,
  .slot-usage__table td {
    padding: 8px 5px;
  }
  .slot-usage__table thead th {
    white-space: normal;
  }
}
</style>
