<script setup>
import { computed } from 'vue'
import { RARE_TAGS, isRareTag } from './tags'
import { countText, rateText, shortTime, starsText, valueOrDash } from './format'
import { number } from './statistics'

const props = defineProps({
  rare: { type: Array, default: () => [] },
  samples: { type: Number, default: 0 }
})

const emit = defineEmits(['show-all'])

const cards = computed(() =>
  RARE_TAGS.map((tag) => {
    const row = props.rare.find((item) => item && item.tag === tag) || null
    return {
      tag,
      row,
      rate: row && row.rate != null ? rateText(row.rate) : null,
      records: (row?.records || []).slice(0, 2)
    }
  })
)

function groupsText(value) {
  return valueOrDash(value, (input) => `${number(input)} 组`)
}

function intervalText(value) {
  return valueOrDash(value, (input) => `${number(input, 1)} 组`)
}

/** 组合最多展示三个标签，其余折叠为 +N；稀有标签 优先出现。 */
function comboText(record) {
  const tags = (record?.tags || []).filter(Boolean)
  if (!tags.length) return '标签未记录'
  const ordered = [...tags].sort(
    (left, right) => Number(isRareTag(right)) - Number(isRareTag(left))
  )
  const shown = ordered.slice(0, 3)
  const rest = ordered.length - shown.length
  return rest > 0 ? `${shown.join(' · ')} +${rest}` : shown.join(' · ')
}

function resultText(record) {
  const result = record?.result
  if (!result || !result.name) return null
  return `出货 ${result.name} ${starsText(result.stars)}`
}

function showAll() {
  emit('show-all')
}
</script>

<template>
  <section class="rc-panel rare-spotlight" aria-labelledby="rare-spotlight-title">
    <header class="rc-section-head">
      <h3 id="rare-spotlight-title" class="rc-section-title">稀有标签</h3>
      <span class="rc-mono rare-spotlight__note"
        >样本 {{ samples > 0 ? number(samples) : '未记录' }} 组</span
      >
    </header>

    <div class="rare-spotlight__grid rare-spotlight__metrics">
      <div v-for="card in cards" :key="card.tag" class="rare-card__metric">
        <h4>{{ card.tag }}</h4>
        <p>
          <strong class="rc-num">{{ card.row ? countText(card.row.count) : '—' }}</strong> 次
          <span>{{ card.rate ? `出现率 ${card.rate}` : '数据不足' }}</span>
        </p>
      </div>
    </div>

    <details class="rare-spotlight__details">
      <summary>出现间隔与最近记录</summary>
      <div class="rare-spotlight__grid">
        <div v-for="card in cards" :key="card.tag" class="rare-card">
          <h4>{{ card.tag }}</h4>
          <dl class="rare-card__stats">
            <div>
              <dt>距上次出现</dt>
              <dd>{{ card.row ? groupsText(card.row.groups_since_last) : '—' }}</dd>
            </div>
            <div>
              <dt>平均间隔</dt>
              <dd>{{ card.row ? intervalText(card.row.average_interval) : '—' }}</dd>
            </div>
            <div>
              <dt>最长连续未出现</dt>
              <dd>{{ card.row ? groupsText(card.row.max_dry_groups) : '—' }}</dd>
            </div>
            <div>
              <dt>最近一次</dt>
              <dd>{{ card.row ? shortTime(card.row.last_seen_at) || '未记录' : '—' }}</dd>
            </div>
          </dl>

          <ol v-if="card.records.length" class="rare-card__records">
            <li v-for="(record, index) in card.records" :key="record.tag_group_id || index">
              <span class="rare-card__time">{{
                shortTime(record.occurred_at) || '时间未记录'
              }}</span>
              <span class="rare-card__slot">{{ record.slot }} 号位</span>
              <span class="rare-card__tags" :title="(record.tags || []).join('、')">{{
                comboText(record)
              }}</span>
              <span v-if="resultText(record)" class="rare-card__result">{{
                resultText(record)
              }}</span>
            </li>
          </ol>
          <p v-else class="rare-card__empty">
            {{ card.row ? '样本里还没有出现记录' : '当前范围内没有这个标签的记录' }}
          </p>
        </div>
      </div>
      <button
        v-if="cards.some((card) => card.records.length)"
        type="button"
        class="rc-link rare-card__all"
        @click="showAll"
      >
        查看全部记录
      </button>
    </details>
  </section>
</template>

<style scoped>
.rare-spotlight {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 22px 12px;
}

.rare-spotlight__note {
  color: var(--rc-faint);
}

.rare-spotlight__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.rare-card__metric {
  min-width: 0;
}

.rare-card__metric + .rare-card__metric {
  padding-left: 16px;
  border-left: 1px solid var(--rc-line-soft);
}

.rare-card__metric h4,
.rare-card h4 {
  margin: 0;
  color: var(--rc-ink-2);
  font-size: 14px;
  font-weight: 650;
}

.rare-card__metric p {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 4px;
  margin: 4px 0 0;
  color: var(--rc-muted);
  font-size: 13px;
}

.rare-card__metric strong {
  color: var(--rc-ink);
  font-size: 30px;
}

.rare-card__metric p span {
  margin-left: 8px;
}

.rare-spotlight__details {
  border-top: 1px solid var(--rc-line-soft);
}

.rare-spotlight__details summary {
  padding: 9px 0 1px;
  color: var(--rc-ink-2);
  font-weight: 600;
  cursor: pointer;
}

.rare-spotlight__details summary:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.rare-spotlight__details .rare-spotlight__grid {
  padding: 12px 0;
}

.rare-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.rare-card__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.rare-card__stats dt {
  color: var(--rc-muted);
  font-size: 12px;
}

.rare-card__stats dd {
  margin: 2px 0 0;
  color: var(--rc-ink-2);
  font-size: 13px;
  font-weight: 600;
}

.rare-card__records {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rare-card__records li {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  color: var(--rc-ink-2);
  font-size: 12px;
  line-height: 1.4;
}

.rare-card__time {
  flex: 0 0 auto;
  color: var(--rc-faint);
  font-family: var(--rc-mono);
  font-size: 12px;
  white-space: nowrap;
}

.rare-card__slot {
  flex: 0 0 auto;
  color: var(--rc-muted);
  white-space: nowrap;
}

.rare-card__tags {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--rc-ink-2);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.rare-card__result {
  flex: 0 0 auto;
  color: var(--rc-green-ink);
  font-weight: 600;
  white-space: nowrap;
}

.rare-card__all {
  font-size: 13px;
}

.rare-card__empty {
  margin: 0;
  color: var(--rc-faint);
  font-size: 12px;
}

@media (max-width: 900px) {
  .rare-spotlight__details .rare-spotlight__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 720px) {
  .rare-spotlight {
    padding: 14px 16px 10px;
  }

  .rare-spotlight__metrics {
    gap: 8px;
  }

  .rare-card__metric + .rare-card__metric {
    padding-left: 8px;
  }

  .rare-card__metric h4 {
    font-size: 12px;
  }

  .rare-card__metric strong {
    font-size: 24px;
  }

  .rare-card__metric p span {
    flex-basis: 100%;
    margin-left: 0;
    font-size: 12px;
  }

  .rare-card__records li {
    flex-wrap: wrap;
  }

  .rare-card__tags {
    flex-basis: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
