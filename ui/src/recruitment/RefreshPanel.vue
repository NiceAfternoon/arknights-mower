<script setup>
/**
 * 刷新结果：确认次数、配对情况、刷后保底升降与四星以上产出。
 * 未配对只表示缺少前后记录，不按失败处理。
 */
import { computed } from 'vue'
import { countText, rateText } from './format'
import { number, percent } from './statistics'

const props = defineProps({
  refresh: { type: Object, default: () => ({}) }
})

const hasData = computed(() => (props.refresh?.confirmed ?? 0) > 0)
const paired = computed(() => props.refresh?.paired ?? 0)

const shares = computed(() => {
  if (!paired.value) return { improved: 0, equal: 0, decreased: 0 }
  return {
    improved: (props.refresh?.improved ?? 0) / paired.value,
    equal: (props.refresh?.equal ?? 0) / paired.value,
    decreased: (props.refresh?.decreased ?? 0) / paired.value
  }
})

const note = computed(() =>
  paired.value
    ? `保底提高的比例 ${rateText(props.refresh.improved_rate)}`
    : '记录刷新前后标签后比较保底'
)

const barLabel = computed(() => {
  if (!paired.value) return '还没有可配对的刷新'
  return `刷后保底：提高 ${number(props.refresh.improved)}，不变 ${number(
    props.refresh.equal
  )}，降低 ${number(props.refresh.decreased)}，共 ${number(paired.value)} 次可配对`
})

function shareText(share) {
  return percent(share)
}

function samplesText(after, total) {
  if (!total) return '暂无可判断样本'
  return `${countText(after)} / ${countText(total)} 次`
}

const perFourPlus = computed(() => {
  const value = props.refresh?.refreshes_per_four_plus
  if (value == null) return '—'
  return number(value, 2)
})
</script>

<template>
  <section class="rc-panel refresh-panel" aria-labelledby="refresh-panel-title">
    <header class="rc-section-head">
      <h3 id="refresh-panel-title" class="rc-section-title">刷新结果</h3>
      <span v-if="hasData" class="rc-mono refresh-panel__note">{{ note }}</span>
    </header>

    <template v-if="hasData">
      <p class="refresh-panel__summary rc-mono">
        刷新 {{ countText(refresh.confirmed) }} 次，其中
        {{ countText(refresh.paired) }} 次可比较前后保底
      </p>

      <div class="refresh-panel__figures">
        <div class="refresh-panel__figure refresh-panel__figure--up">
          <strong class="rc-num">{{ countText(refresh.improved) }}</strong>
          <span>提高</span>
        </div>
        <div class="refresh-panel__figure refresh-panel__figure--equal">
          <strong class="rc-num">{{ countText(refresh.equal) }}</strong>
          <span>不变</span>
        </div>
        <div class="refresh-panel__figure refresh-panel__figure--down">
          <strong class="rc-num">{{ countText(refresh.decreased) }}</strong>
          <span>降低</span>
        </div>
      </div>

      <div class="refresh-panel__bar" role="img" :aria-label="barLabel">
        <template v-if="paired">
          <span
            class="refresh-panel__seg refresh-panel__seg--up"
            :style="{ flexGrow: refresh.improved || 0 }"
            :title="`提高 ${countText(refresh.improved)} 次 · ${shareText(shares.improved)}`"
          >
            <span v-if="shares.improved >= 0.18" class="refresh-panel__seg-label">{{
              shareText(shares.improved)
            }}</span>
          </span>
          <span
            class="refresh-panel__seg refresh-panel__seg--equal"
            :style="{ flexGrow: refresh.equal || 0 }"
            :title="`不变 ${countText(refresh.equal)} 次 · ${shareText(shares.equal)}`"
          >
            <span v-if="shares.equal >= 0.18" class="refresh-panel__seg-label">{{
              shareText(shares.equal)
            }}</span>
          </span>
          <span
            class="refresh-panel__seg refresh-panel__seg--down"
            :style="{ flexGrow: refresh.decreased || 0 }"
            :title="`降低 ${countText(refresh.decreased)} 次 · ${shareText(shares.decreased)}`"
          >
            <span v-if="shares.decreased >= 0.18" class="refresh-panel__seg-label">{{
              shareText(shares.decreased)
            }}</span>
          </span>
        </template>
        <span v-else class="refresh-panel__seg refresh-panel__seg--empty" />
      </div>

      <p class="refresh-panel__hint rc-mono">保底变化按同时记录了刷新前后标签的次数计算</p>

      <div class="refresh-panel__rates">
        <div class="refresh-panel__rate">
          <span>刷新后保底四星以上</span>
          <strong class="rc-num">{{ rateText(refresh.four_plus_after_rate) }}</strong>
          <small class="rc-mono">{{
            samplesText(refresh.four_plus_after, refresh.after_guarantee_samples)
          }}</small>
        </div>
        <div class="refresh-panel__rate">
          <span>刷新后保底五星以上</span>
          <strong class="rc-num">{{ rateText(refresh.five_plus_after_rate) }}</strong>
          <small class="rc-mono">{{
            samplesText(refresh.five_plus_after, refresh.after_guarantee_samples)
          }}</small>
        </div>
        <div class="refresh-panel__rate">
          <span>每获得一组四星以上保底</span>
          <strong class="rc-num">{{ perFourPlus }}</strong>
          <small class="rc-mono">次刷新</small>
        </div>
      </div>
    </template>

    <div v-else class="rc-empty refresh-panel__empty">
      <p class="rc-empty__title">还没有刷新记录</p>
      <p class="rc-empty__copy">刷新后 Mower 会记下刷前与刷后的保底。</p>
    </div>
  </section>
</template>

<style scoped>
.refresh-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px 18px;
  min-width: 0;
}

.refresh-panel__note {
  color: var(--rc-faint);
  white-space: nowrap;
}

.refresh-panel__summary {
  margin: 0;
  color: var(--rc-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.refresh-panel__figures {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  align-items: end;
}

.refresh-panel__figure {
  --figure-tone: var(--rc-ink-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.refresh-panel__figure .rc-num {
  color: var(--figure-tone);
  font-size: 30px;
}

.refresh-panel__figure span {
  color: var(--rc-muted);
  font-size: 11px;
}

.refresh-panel__figure--up {
  --figure-tone: var(--rc-green-ink);
}

.refresh-panel__figure--equal {
  --figure-tone: var(--rc-ink-2);
}

.refresh-panel__figure--down {
  --figure-tone: var(--rc-red);
}

.refresh-panel__bar {
  display: flex;
  overflow: hidden;
  height: 14px;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.refresh-panel__seg {
  display: flex;
  flex-basis: 0;
  align-items: center;
  justify-content: center;
  height: 100%;
  overflow: hidden;
  transition: flex-grow 420ms var(--rc-ease);
}

.refresh-panel__seg-label {
  color: color-mix(in srgb, var(--rc-paper) 88%, transparent);
  font-family: var(--rc-mono);
  font-size: 9px;
  font-weight: 600;
  white-space: nowrap;
}

.refresh-panel__seg--up {
  background: var(--rc-green);
}

.refresh-panel__seg--equal {
  background: var(--rc-faint);
}

.refresh-panel__seg--down {
  background: var(--rc-red);
}

.refresh-panel__seg--empty {
  flex: 1;
  background: var(--rc-line-soft);
}

.refresh-panel__hint {
  margin: 0;
  color: var(--rc-faint);
}

.refresh-panel__rates {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-top: 12px;
  border-top: 1px dashed var(--rc-line-soft);
}

.refresh-panel__rate {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 10px;
  border-radius: var(--rc-r-sm);
  background: color-mix(in srgb, var(--rc-paper-2) 62%, transparent);
  min-width: 0;
}

.refresh-panel__rate span {
  color: var(--rc-muted);
  font-size: 11px;
  white-space: nowrap;
}

.refresh-panel__rate .rc-num {
  color: var(--rc-ink);
  font-size: 20px;
}

.refresh-panel__rate small {
  overflow: hidden;
  color: var(--rc-faint);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.refresh-panel__empty {
  padding: 20px;
}

@media (max-width: 720px) {
  .refresh-panel__figures {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .refresh-panel__rates {
    grid-template-columns: 1fr;
  }
}
</style>
