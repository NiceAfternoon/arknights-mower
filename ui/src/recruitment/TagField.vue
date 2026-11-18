<script setup>
/**
 * 标签分布：按 tags.js 的分类分组展示全部 tag，含 0 次记录。
 * 组内有样本的 tag 按当前排序展示，零样本 tag 默认收起；稀有标签与新手始终展示。
 */
import { computed, ref } from 'vue'
import { KNOWN_TAGS, TAG_CATEGORIES, isRareTag, tagCategory, tagToneClass } from './tags'
import { countText, rateText } from './format'
import { number } from './statistics'

const props = defineProps({
  tags: { type: Array, default: () => [] },
  selected: { type: String, default: null },
  samples: { type: Number, default: 0 },
  showSamples: { type: Boolean, default: true }
})

const emit = defineEmits(['select'])

const SORTS = [
  { value: 'rate', label: '出现率' },
  { value: 'count', label: '次数' },
  { value: 'selected', label: '选中' },
  { value: 'recent', label: '最近' }
]

const sort = ref('rate')
const openZero = ref(new Set())

const rowByTag = computed(
  () => new Map(props.tags.filter((row) => row && row.tag).map((row) => [row.tag, row]))
)

const maxRate = computed(() =>
  props.tags.reduce((max, row) => Math.max(max, Number.isFinite(row?.rate) ? row.rate : 0), 0)
)

const hasRows = computed(() => props.tags.some((row) => row && row.tag))

const allTags = computed(() => {
  const known = new Set(KNOWN_TAGS)
  const extra = props.tags
    .map((row) => row?.tag)
    .filter((tag) => typeof tag === 'string' && tag && !known.has(tag))
  return [...KNOWN_TAGS, ...extra].map((tag) => ({ tag, row: rowByTag.value.get(tag) || null }))
})

function isZeroItem(item) {
  if (!item.row) return true
  const count = item.row.count
  if (Number.isFinite(count)) return count <= 0
  const rate = item.row.rate
  return Number.isFinite(rate) ? rate <= 0 : true
}

function pinned(item) {
  return isRareTag(item.tag) || item.tag === '新手'
}

function sortValue(item) {
  const row = item.row
  if (!row) return -Infinity
  if (sort.value === 'count') return Number.isFinite(row.count) ? row.count : -Infinity
  if (sort.value === 'selected') {
    return Number.isFinite(row.selected_count) ? row.selected_count : -Infinity
  }
  if (sort.value === 'recent') {
    return Number.isFinite(row.last_seen_at) ? row.last_seen_at : -Infinity
  }
  return Number.isFinite(row.rate) ? row.rate : -Infinity
}

const groups = computed(() =>
  TAG_CATEGORIES.map((category) => {
    const all = allTags.value
      .filter((item) => tagCategory(item.tag) === category.key)
      .sort(
        (left, right) =>
          sortValue(right) - sortValue(left) || left.tag.localeCompare(right.tag, 'zh-CN')
      )
    const visible = all.filter((item) => pinned(item) || !isZeroItem(item))
    const zero = all.filter((item) => !pinned(item) && isZeroItem(item))
    return { ...category, visible, zero }
  }).filter((group) => group.visible.length || group.zero.length)
)

function groupRows(group) {
  return openZero.value.has(group.key) ? [...group.visible, ...group.zero] : group.visible
}

function toggleZero(key) {
  const next = new Set(openZero.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  openZero.value = next
}

function isZeroOpen(key) {
  return openZero.value.has(key)
}

function barWidth(item) {
  const rate = item.row?.rate
  if (!Number.isFinite(rate) || rate <= 0 || !(maxRate.value > 0)) return '0%'
  return `${Math.round((rate / maxRate.value) * 100)}%`
}

function select(tag) {
  emit('select', tag)
}
</script>

<template>
  <section class="rc-panel tag-field" aria-labelledby="tag-field-title">
    <header class="tag-field__head">
      <div>
        <h3 id="tag-field-title" class="tag-field__title">标签分布</h3>
      </div>
      <div class="tag-field__tools">
        <span v-if="showSamples" class="rc-mono tag-field__samples">{{
          samples > 0 ? `样本 ${number(samples)} 组` : '样本未记录'
        }}</span>
        <div class="rc-segment" role="group" aria-label="标签排序">
          <button
            v-for="item in SORTS"
            :key="item.value"
            type="button"
            :aria-pressed="sort === item.value"
            @click="sort = item.value"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
    </header>

    <p v-if="!hasRows" class="tag-field__empty">还没有标签记录</p>

    <div v-else class="tag-field__groups">
      <section v-for="group in groups" :key="group.key" class="tag-field__group">
        <div class="tag-field__group-head">
          <span class="rc-kicker">{{ group.label }}</span>
          <span class="rc-mono">{{ group.visible.length + group.zero.length }} 枚</span>
        </div>

        <div v-if="groupRows(group).length" class="tag-field__chips">
          <button
            v-for="item in groupRows(group)"
            :key="item.tag"
            type="button"
            class="tag-field__chip"
            :class="[
              tagToneClass(item.tag),
              { 'is-selected': item.tag === selected, 'is-zero': isZeroItem(item) }
            ]"
            :aria-pressed="item.tag === selected"
            :aria-label="`${item.tag}，${item.row ? countText(item.row.count) : '没有统计'} 次`"
            @click="select(item.tag)"
          >
            <span class="tag-field__name">{{ item.tag }}</span>
            <span class="tag-field__count">{{ item.row ? countText(item.row.count) : '—' }}</span>
            <span class="tag-field__rate">{{
              item.row ? rateText(item.row.rate) : '样本未记录'
            }}</span>
            <span class="tag-field__bar" aria-hidden="true"
              ><i :style="{ width: barWidth(item) }"
            /></span>
          </button>
        </div>

        <button
          v-if="group.zero.length"
          type="button"
          class="tag-field__zero"
          :aria-expanded="isZeroOpen(group.key)"
          @click="toggleZero(group.key)"
        >
          <span aria-hidden="true">{{ isZeroOpen(group.key) ? '▾' : '▸' }}</span>
          零样本 {{ group.zero.length }}
        </button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.tag-field {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 18px 20px 16px;
}

.tag-field__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.tag-field__title {
  margin: 4px 0 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--rc-ink);
}

.tag-field__tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.tag-field__samples {
  color: var(--rc-faint);
}

.tag-field__groups {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tag-field__group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tag-field__group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--rc-faint);
}

.tag-field__chips {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 7px;
}

.tag-field__chip {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    'name count'
    'rate rate'
    'bar bar';
  gap: 2px 6px;
  padding: 5px 10px 6px;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--rc-ink-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms var(--rc-ease),
    background 140ms var(--rc-ease);
}

.tag-field__chip:hover {
  background: var(--rc-paper-2);
}

.tag-field__chip:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.tag-field__chip.is-zero {
  color: var(--rc-muted);
}

.tag-field__chip.is-selected {
  border-color: color-mix(in srgb, var(--rc-accent) 42%, var(--rc-line));
  background: var(--rc-accent-block);
  color: var(--rc-accent-ink);
}

.tag-field__chip.is-selected .tag-field__count,
.tag-field__chip.is-selected .tag-field__rate {
  color: var(--rc-accent-ink);
}

.tag-field__name {
  grid-area: name;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.tag-field__count {
  grid-area: count;
  font-family: var(--rc-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--rc-ink-2);
}

.tag-field__rate {
  grid-area: rate;
  font-family: var(--rc-mono);
  font-size: 11px;
  color: var(--rc-faint);
}

.tag-field__bar {
  grid-area: bar;
  display: block;
  height: 2px;
  margin-top: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.tag-field__bar > i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: color-mix(in srgb, var(--rc-ink-2) 42%, transparent);
}

.tag-field__chip.is-selected .tag-field__bar > i {
  background: var(--rc-accent);
}

.tag-field__zero {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--rc-faint);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.tag-field__zero:hover {
  color: var(--rc-ink-2);
}

.tag-field__zero:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 1px;
}

.tag-field__empty {
  margin: 0;
  padding: 16px 0 8px;
  color: var(--rc-muted);
  font-size: 12px;
}

@media (max-width: 720px) {
  .tag-field {
    padding: 16px 14px;
  }
  .tag-field__chips {
    grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
    gap: 6px;
  }
}
</style>
