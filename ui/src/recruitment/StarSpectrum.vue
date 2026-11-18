<script>
/**
 * 星级分布的行构建：固定六档顺序，缺档保留为「未记录」而不是虚构的 0。
 * 单独导出纯函数，便于只验证数据转换。
 */
export const SPECTRUM_ORDER = [6, 5, 4, 3, 2, 1]

export function spectrumRows(stars) {
  const byStar = new Map()
  for (const row of Array.isArray(stars) ? stars : []) {
    if (row && Number.isInteger(row.stars) && row.stars >= 1 && row.stars <= 6) {
      byStar.set(row.stars, row)
    }
  }
  return SPECTRUM_ORDER.map((value) => {
    const row = byStar.get(value)
    const count = Number.isInteger(row?.count) && row.count >= 0 ? row.count : null
    const rate = typeof row?.rate === 'number' && Number.isFinite(row.rate) ? row.rate : null
    return {
      stars: value,
      count,
      rate,
      width: rate === null ? 0 : Math.min(1, Math.max(0, rate)),
      interactive: count !== null && count > 0
    }
  })
}
</script>

<script setup>
/**
 * 星级分布：六档出货分布的横向条，条宽对应已记录样本比例。
 * 点击某一档把干员列表筛选到该星级，再点同一档取消筛选。
 */
import { computed } from 'vue'
import { number, percent } from './format'

const props = defineProps({
  stars: { type: Array, default: () => [] },
  selected: { type: Number, default: null },
  showTotal: { type: Boolean, default: true }
})
const emit = defineEmits(['select-star'])

const rows = computed(() => spectrumRows(props.stars))
const recorded = computed(() => rows.value.some((row) => row.count !== null))
const total = computed(() => rows.value.reduce((sum, row) => sum + (row.count ?? 0), 0))

function selectRow(row) {
  if (!row.interactive) return
  emit('select-star', props.selected === row.stars ? null : row.stars)
}

function clearSelection() {
  emit('select-star', null)
}
</script>

<template>
  <section
    class="rc-spectrum rc-panel rc-rise"
    :style="{ '--rc-i': 1 }"
    aria-labelledby="rc-spectrum-title"
  >
    <header class="rc-spectrum__head">
      <div>
        <h3 id="rc-spectrum-title" class="rc-spectrum__title">星级分布</h3>
      </div>
      <div class="rc-spectrum__head-right">
        <span v-if="selected" class="rc-pill rc-pill--gold rc-pill--plain">
          {{ selected }}★ 筛选中
        </span>
        <button v-if="selected" type="button" class="rc-link" @click="clearSelection">
          显示全部
        </button>
        <span v-else class="rc-mono rc-spectrum__hint">点击星级筛选干员</span>
      </div>
    </header>

    <div v-if="!recorded" class="rc-empty rc-spectrum__empty">
      <p class="rc-empty__title">还没有星级样本</p>
      <p class="rc-empty__copy">Mower 收取招募结果后，这里会汇总各星级的数量和比例。</p>
    </div>

    <div v-else class="rc-spectrum__list" role="group" aria-label="按星级筛选干员">
      <button
        v-for="row in rows"
        :key="row.stars"
        type="button"
        class="rc-spectrum__row"
        :class="{
          'is-selected': selected === row.stars,
          'is-empty': row.count === null,
          'is-zero': row.count === 0
        }"
        :aria-pressed="selected === row.stars"
        :disabled="!row.interactive"
        :aria-label="`${row.stars} 星，${row.count === null ? '未记录' : `${number(row.count)} 次`}，${
          row.rate === null ? '占比未记录' : percent(row.rate)
        }`"
        :title="
          row.interactive ? (selected === row.stars ? '再次点击取消筛选' : '筛选该星级') : undefined
        "
        @click="selectRow(row)"
      >
        <span class="rc-spectrum__star" aria-hidden="true">{{ row.stars }}<em>★</em></span>
        <span class="rc-spectrum__track" aria-hidden="true">
          <span class="rc-spectrum__fill" :style="{ width: percent(row.width) }"></span>
        </span>
        <span class="rc-spectrum__count">{{
          row.count === null ? '未记录' : number(row.count)
        }}</span>
        <span class="rc-spectrum__rate" :class="{ 'is-filtering': selected === row.stars }">
          {{ row.rate === null ? '' : percent(row.rate) }}
        </span>
      </button>
    </div>

    <p v-if="recorded" class="rc-mono rc-spectrum__foot">
      <template v-if="showTotal">记录 {{ total }} 次 · </template>比例按当前范围内的公招记录计算
    </p>
  </section>
</template>

<style scoped>
.rc-spectrum {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 22px 18px;
}

.rc-spectrum__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.rc-spectrum__title {
  margin: 6px 0 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.rc-spectrum__head-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.rc-spectrum__hint {
  color: var(--rc-faint);
}

.rc-spectrum__list {
  display: flex;
  flex-direction: column;
}

.rc-spectrum__row {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) 66px 72px;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 5px 12px 5px 10px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--rc-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background 140ms var(--rc-ease),
    border-color 140ms var(--rc-ease);
}

.rc-spectrum__row:hover:not(:disabled) {
  background: var(--rc-paper-3);
}

.rc-spectrum__row:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.rc-spectrum__row.is-selected {
  border-color: var(--rc-accent);
  background: var(--rc-accent-block);
}

.rc-spectrum__row.is-zero,
.rc-spectrum__row.is-empty {
  color: var(--rc-muted);
}

.rc-spectrum__row:disabled {
  cursor: default;
}

.rc-spectrum__row.is-selected:disabled {
  opacity: 0.8;
}

.rc-spectrum__star {
  font-family: var(--rc-display);
  font-size: 20px;
  font-weight: 700;
  color: var(--rc-ink-2);
  font-variant-numeric: tabular-nums;
}

.rc-spectrum__star em {
  margin-left: 1px;
  font-style: normal;
  font-size: 11px;
}

.rc-spectrum__track {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.rc-spectrum__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: color-mix(in srgb, var(--rc-ink-2) 42%, transparent);
  transition: width 420ms var(--rc-ease);
}

.rc-spectrum__row.is-selected .rc-spectrum__fill {
  background: var(--rc-accent);
}

.rc-spectrum__count {
  font-family: var(--rc-display);
  font-size: 20px;
  font-weight: 700;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.rc-spectrum__rate {
  color: var(--rc-muted);
  font-family: var(--rc-mono);
  font-size: 12px;
  text-align: right;
}

.rc-spectrum__rate.is-filtering {
  color: var(--rc-accent-ink);
  font-weight: 700;
}

.rc-spectrum__foot {
  margin: 0;
  color: var(--rc-faint);
}

.rc-spectrum__empty {
  margin-top: 2px;
}

@media (max-width: 720px) {
  .rc-spectrum {
    padding: 16px 16px 14px;
  }
  .rc-spectrum__row {
    grid-template-columns: 32px minmax(0, 1fr) 52px 55px;
    gap: 9px;
    min-height: 48px;
  }
  .rc-spectrum__count {
    font-size: 18px;
  }
}
</style>
