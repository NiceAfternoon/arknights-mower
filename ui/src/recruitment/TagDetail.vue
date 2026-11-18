<script setup>
/**
 * 选中 tag 的详情：各公招位出现率热力矩阵、间隔与疑似掉率、同出 Top 8。
 * 没有样本的格子写「未记录」，不显示 0%。
 */
import { computed } from 'vue'
import { rateText, shortTime } from './format'
import { number, percent } from './statistics'
import { tagToneClass } from './tags'

const props = defineProps({
  tag: { type: String, default: null },
  tags: { type: Array, default: () => [] },
  pairs: { type: Array, default: () => [] }
})

const row = computed(() =>
  props.tag ? props.tags.find((item) => item && item.tag === props.tag) || null : null
)

const slotCells = computed(() =>
  [1, 2, 3, 4].map((slot) => {
    const cell = row.value?.slots?.find((item) => item && item.slot === slot) || null
    const rate = cell && cell.rate != null ? cell.rate : null
    return {
      slot,
      cell,
      rate,
      samples: cell?.samples ?? 0,
      width: rate == null ? null : `${Math.round(rate * 100)}%`
    }
  })
)

const pairRows = computed(() => {
  if (!props.tag) return []
  return props.pairs
    .filter(
      (pair) =>
        Array.isArray(pair?.tags) &&
        pair.tags.includes(props.tag) &&
        Number.isFinite(pair.conditional_left_rate) &&
        Number.isFinite(pair.conditional_right_rate)
    )
    .map((pair) => {
      const selectedIsLeft = pair.tags[0] === props.tag
      return {
        partner: selectedIsLeft ? pair.tags[1] : pair.tags[0],
        count: pair.count,
        forward: selectedIsLeft ? pair.conditional_left_rate : pair.conditional_right_rate,
        backward: selectedIsLeft ? pair.conditional_right_rate : pair.conditional_left_rate
      }
    })
    .sort(
      (left, right) =>
        (right.count ?? 0) - (left.count ?? 0) || left.partner.localeCompare(right.partner, 'zh-CN')
    )
    .slice(0, 8)
})

const dropText = computed(() => {
  if (!row.value) return '未记录'
  const exposures = row.value.drop_exposures ?? 0
  if (!exposures) return '暂无可判断样本'
  const rate = row.value.suspected_drop_rate
  return rate == null
    ? `${number(exposures)} 次可判断`
    : `${rateText(rate)} · ${number(exposures)} 次可判断`
})

const averageText = computed(() => {
  const value = row.value?.average_interval
  return value == null ? '样本不足' : `${number(value, 1)} 组`
})

const maxDryText = computed(() => {
  const value = row.value?.max_dry_groups
  return value == null ? '样本不足' : `${number(value)} 组`
})

const lastSeenText = computed(() =>
  row.value ? shortTime(row.value.last_seen_at) || '未记录' : '未记录'
)

const hasSlotSamples = computed(() =>
  slotCells.value.some((cell) => cell.rate != null || cell.samples > 0)
)

function cellTitle(cell) {
  if (cell.rate == null) return `${cell.slot} 号公招位暂无样本`
  return `${cell.slot} 号公招位出现率 ${rateText(cell.rate)}，${number(cell.samples)} 组样本`
}

function barTitle(pair) {
  return `出现「${props.tag}」时，同时出现「${pair.partner}」的比例为 ${percent(pair.forward)}；出现「${pair.partner}」时，同时出现「${props.tag}」的比例为 ${percent(pair.backward)}`
}
</script>

<template>
  <section class="rc-panel tag-detail" aria-labelledby="tag-detail-title">
    <header class="rc-section-head">
      <h3 id="tag-detail-title" class="rc-section-title">标签详情</h3>
      <span v-if="tag" class="rc-tag rc-tag--sm tag-detail__selected" :class="tagToneClass(tag)">{{
        tag
      }}</span>
    </header>

    <div v-if="!tag" class="tag-detail__hint">
      <span class="tag-detail__mark" aria-hidden="true">⌖</span>
      <p>点选左侧一个标签，查看各公招位出现率、间隔与同出。</p>
    </div>

    <template v-else>
      <div v-if="!row || !hasSlotSamples" class="rc-empty tag-detail__empty" role="note">
        <p class="rc-empty__title">当前范围内没有这个标签的记录</p>
        <p class="rc-empty__copy">等 Mower 记录到完整的五个标签 后，这里会给出公招位分布。</p>
      </div>

      <template v-else>
        <div class="tag-detail__matrix" role="group" aria-label="各公招位出现率">
          <div
            v-for="cell in slotCells"
            :key="cell.slot"
            class="tag-detail__cell"
            :class="{ 'is-empty': cell.rate == null }"
            role="img"
            :aria-label="cellTitle(cell)"
            :title="cellTitle(cell)"
          >
            <span class="tag-detail__cell-label rc-mono">{{ cell.slot }} 号</span>
            <strong class="tag-detail__cell-rate">{{
              cell.rate == null ? '未记录' : rateText(cell.rate)
            }}</strong>
            <span class="tag-detail__cell-samples rc-mono">
              {{
                cell.samples > 0
                  ? `${number(cell.cell?.count ?? 0)} / ${number(cell.samples)} 组`
                  : '暂无样本'
              }}
            </span>
            <span v-if="cell.width" class="tag-detail__cell-track" aria-hidden="true">
              <i :style="{ width: cell.width }" />
            </span>
          </div>
        </div>

        <dl class="tag-detail__stats">
          <div>
            <dt>平均间隔</dt>
            <dd>{{ averageText }}</dd>
          </div>
          <div>
            <dt>最长连续未出现</dt>
            <dd>{{ maxDryText }}</dd>
          </div>
          <div>
            <dt>最后出现</dt>
            <dd>{{ lastSeenText }}</dd>
          </div>
          <div>
            <dt>疑似掉标签</dt>
            <dd>{{ dropText }}</dd>
          </div>
        </dl>

        <div class="tag-detail__pairs">
          <div class="tag-detail__pairs-head">
            <span class="rc-kicker">经常一起出现的标签</span>
            <span class="tag-detail__legend rc-mono">以当前标签 / 以另一标签为样本</span>
          </div>
          <ul v-if="pairRows.length" class="tag-detail__pair-list">
            <li v-for="pair in pairRows" :key="pair.partner" class="tag-detail__pair">
              <span class="tag-detail__partner">{{ pair.partner }}</span>
              <span class="tag-detail__pair-count rc-mono">{{ number(pair.count) }} 次</span>
              <span class="tag-detail__bars" :title="barTitle(pair)">
                <span class="tag-detail__bar">
                  <span
                    class="tag-detail__bar-fill tag-detail__bar-fill--forward"
                    :style="{ width: `${Math.round(pair.forward * 100)}%` }"
                  />
                </span>
              </span>
              <span class="tag-detail__pair-rates rc-mono" :title="barTitle(pair)"
                >{{ percent(pair.forward) }} / {{ percent(pair.backward) }}</span
              >
            </li>
          </ul>
          <p v-else class="tag-detail__pairs-empty">还没有同出记录</p>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.tag-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 18px;
  min-width: 0;
}

.tag-detail__selected {
  flex: 0 0 auto;
}

.tag-detail__hint {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 120px;
  padding: 18px 14px;
  text-align: center;
  border: 1px dashed var(--rc-line);
  border-radius: var(--rc-r-sm);
  color: var(--rc-muted);
  font-size: 12px;
}

.tag-detail__hint p {
  margin: 0;
}

.tag-detail__mark {
  color: var(--rc-accent);
  font-family: var(--rc-mono);
  font-size: 15px;
}

.tag-detail__empty {
  padding: 18px;
}

.tag-detail__matrix {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.tag-detail__cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 9px 8px;
  background: var(--rc-paper-2);
  border-radius: var(--rc-r-sm);
  min-width: 0;
}

.tag-detail__cell.is-empty {
  background: transparent;
}

.tag-detail__cell-label {
  color: var(--rc-muted);
}

.tag-detail__cell-rate {
  color: var(--rc-ink);
  font-family: var(--rc-display);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;
}

.tag-detail__cell.is-empty .tag-detail__cell-rate {
  color: var(--rc-muted);
  font-family: var(--rc-font);
  font-size: 12px;
  font-weight: 600;
}

.tag-detail__cell-samples {
  overflow: hidden;
  color: var(--rc-muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-detail__cell-track {
  height: 3px;
  margin-top: 3px;
  border-radius: 99px;
  background: var(--rc-line-soft);
}

.tag-detail__cell-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-accent);
}

.tag-detail__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  margin: 0;
  padding: 12px 0;
  border-bottom: 1px solid var(--rc-line-soft);
}

.tag-detail__stats div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.tag-detail__stats dt {
  color: var(--rc-muted);
  font-size: 11px;
  white-space: nowrap;
}

.tag-detail__stats dd {
  margin: 0;
  overflow: hidden;
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-detail__pairs {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.tag-detail__pairs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.tag-detail__legend {
  color: var(--rc-faint);
}

.tag-detail__pair-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-detail__pair {
  display: grid;
  grid-template-columns: minmax(52px, auto) auto minmax(60px, 1fr) auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
}

.tag-detail__partner {
  overflow: hidden;
  color: var(--rc-ink-2);
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-detail__pair-count {
  color: var(--rc-faint);
  white-space: nowrap;
}

.tag-detail__bars {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 3px;
  min-width: 0;
}

.tag-detail__bar {
  flex: 1;
  overflow: hidden;
  height: 4px;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.tag-detail__bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 420ms var(--rc-ease);
}

.tag-detail__bar-fill--forward {
  background: var(--rc-accent);
}

.tag-detail__pair-rates {
  color: var(--rc-muted);
  white-space: nowrap;
}

.tag-detail__pairs-empty {
  margin: 0;
  color: var(--rc-faint);
  font-size: 12px;
}

@media (max-width: 720px) {
  .tag-detail__matrix {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tag-detail__stats {
    grid-template-columns: 1fr;
  }
}
</style>
