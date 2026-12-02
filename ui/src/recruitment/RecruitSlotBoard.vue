<script>
import { countdownText } from './format'
import { formatTime } from './overview'

export function slotTiming(row, now) {
  const expected = Number.isFinite(row?.expected_finish_at) ? row.expected_finish_at : null
  const started = Number.isFinite(row?.started_at) ? row.started_at : null
  const observed = Number.isFinite(row?.observed_at)
    ? '上次观察 ' + formatTime(row.observed_at)
    : ''
  const estimated = expected === null ? '' : '预计完成 ' + formatTime(expected)
  if (row?.state === 'recruiting' && expected !== null && Number.isFinite(now)) {
    if (expected <= now) {
      return { text: '已到预计时间，等待确认', note: estimated, progress: 100 }
    }
    const progress =
      started !== null && expected > started
        ? Math.round(100 * Math.max(0, (now - started) / (expected - started)))
        : null
    return { text: '剩余 ' + countdownText(expected - now), note: estimated, progress }
  }
  const descriptions = {
    recruiting: '完成时间未记录',
    completed: estimated || '等待收取',
    available: '可以开始招募',
    locked: '升级人力办公室后解锁'
  }
  return { text: descriptions[row?.state] || '等待公招记录', note: observed, progress: null }
}
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { analyzeSlotPool } from './calculator'
import { avatarUrl, durationText as formatSlotDuration } from './format'
import { slotStates } from './overview'
import { isRareTag } from './tags'

const props = defineProps({
  slots: { type: Array, default: () => [] },
  manualItems: { type: Array, default: () => [] },
  poolRoster: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['open-pending', 'simulate-tags'])

const now = ref(Math.floor(Date.now() / 1000))
const brokenImages = ref(new Set())
let ticker = null

onMounted(() => {
  ticker = setInterval(() => {
    now.value = Math.floor(Date.now() / 1000)
  }, 1000)
})

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
  ticker = null
})

function pendingFor(slot) {
  return (
    (props.manualItems || []).find(
      (item) =>
        item?.slot === slot && (item.status === 'awaiting_choice' || item.status === 'queued')
    ) || null
  )
}

function tagNames(row) {
  if (!Array.isArray(row?.tags)) return []
  return row.tags
    .map((tag) => (typeof tag === 'string' ? tag : tag?.tag))
    .filter((tag) => typeof tag === 'string' && tag)
    .slice(0, 5)
}

const board = computed(() =>
  [1, 2, 3, 4].map((slot) => {
    const row =
      (props.slots || []).find((item) => item?.slot === slot && item && typeof item === 'object') ||
      null
    const rawState = Object.hasOwn(slotStates, row?.state) ? row.state : 'unknown'
    const state = slotStates[rawState] || slotStates.unknown
    const pending = pendingFor(slot)
    const selectedTags = Array.isArray(row?.selected_tags)
      ? row.selected_tags.filter((tag) => typeof tag === 'string')
      : []
    const lastResult =
      row?.last_result && typeof row.last_result === 'object' && row.last_result.name
        ? row.last_result
        : null
    const durationText =
      Number.isInteger(row?.duration_minutes) && row.duration_minutes > 0
        ? formatSlotDuration(row.duration_minutes)
        : ''
    const tags = tagNames(row)
    const poolAnalysis = rawState === 'locked' ? null : analyzeSlotPool(row, props.poolRoster)

    return {
      slot,
      rawState,
      state,
      bookmark: pending ? (pending.status === 'queued' ? '等待执行' : '选择标签') : '',
      durationText,
      tags,
      selectedTags,
      lastResult,
      source: row,
      poolAnalysis
    }
  })
)

const timings = computed(() => board.value.map((row) => slotTiming(row.source, now.value)))

function imageBroken(key) {
  return brokenImages.value.has(key)
}

function markBroken(key) {
  if (!key || brokenImages.value.has(key)) return
  brokenImages.value = new Set([...brokenImages.value, key])
}

function slotLabel(slot) {
  return `${slot} 号公招位`
}
</script>

<template>
  <div class="board">
    <article
      v-for="(row, index) in board"
      :key="row.slot"
      class="slot"
      :aria-label="`${slotLabel(row.slot)}，${row.state.label}`"
    >
      <h3 class="slot__name">{{ slotLabel(row.slot) }}</h3>
      <p class="slot__state" :class="`is-${row.rawState}`">{{ row.state.label }}</p>
      <span class="slot__timing">{{ timings[index].text }}</span>
      <span v-if="timings[index].note" class="slot__meta">{{ timings[index].note }}</span>
      <div v-if="timings[index].progress !== null" class="slot__progress" aria-hidden="true">
        <span :style="{ width: timings[index].progress + '%' }" />
      </div>

      <button
        v-if="row.bookmark"
        type="button"
        class="rc-link slot__pending"
        :aria-label="`${slotLabel(row.slot)}，${row.bookmark}`"
        @click="emit('open-pending', row.slot)"
      >
        {{ row.bookmark }}
      </button>

      <details
        v-if="row.tags.length || row.lastResult || row.poolAnalysis || row.durationText"
        class="slot__details"
      >
        <summary :aria-label="`${slotLabel(row.slot)}的招募详情`">招募详情</summary>
        <div class="slot__detail-body">
          <p v-if="row.durationText">
            招募时长 {{ row.durationText
            }}<template v-if="row.rawState === 'recruiting'">，可用 1 张加急许可完成</template>
          </p>
          <div v-if="row.tags.length" class="slot__tags" aria-label="观察到的公招标签">
            <span
              v-for="tag in row.tags"
              :key="tag"
              class="slot__tag"
              :class="{ 'is-selected': row.selectedTags.includes(tag) }"
              :title="isRareTag(tag) ? tag + '（稀有标签）' : tag"
            >
              <template v-if="row.selectedTags.includes(tag)">✓ </template>{{ tag }}
            </span>
          </div>
          <div v-if="row.poolAnalysis" class="slot__pool">
            <strong>{{ row.poolAnalysis.badge }}</strong>
            <p>{{ row.poolAnalysis.note }}</p>
            <ul v-if="row.poolAnalysis.candidates.length" aria-label="保底星级的候选干员">
              <li v-for="candidate in row.poolAnalysis.candidates" :key="candidate.charId">
                {{ candidate.name }}<span v-if="candidate.unowned">（未持有）</span
                ><span v-else-if="candidate.fullPotential">（满潜）</span>
              </li>
              <li v-if="row.poolAnalysis.extraCount">另有 {{ row.poolAnalysis.extraCount }} 位</li>
            </ul>
          </div>
          <button
            v-if="row.tags.length"
            type="button"
            class="rc-link"
            :aria-label="`将${slotLabel(row.slot)}的标签带入公招计算`"
            @click="emit('simulate-tags', { slot: row.slot, tags: row.tags })"
          >
            计算标签组合
          </button>
          <p v-if="row.lastResult" class="slot__last">
            上次聘用
            <img
              v-if="!imageBroken(row.lastResult.name)"
              :src="avatarUrl(row.lastResult.name)"
              alt=""
              loading="lazy"
              @error="markBroken(row.lastResult.name)"
            />
            <strong>{{ row.lastResult.name }}</strong>
            <span v-if="row.lastResult.stars">{{ row.lastResult.stars }}★</span>
          </p>
        </div>
      </details>
    </article>
  </div>
</template>

<style scoped>
.board {
  container-type: inline-size;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.slot {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--rc-line);
  border-radius: var(--rc-r);
}

.slot__name,
.slot__meta,
.slot__details {
  color: var(--rc-muted);
  font-size: 13px;
}

.slot__name,
.slot__state,
.slot__detail-body p {
  margin: 0;
}

.slot__name {
  font-weight: 500;
}

.slot__state {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 6px 0;
  color: var(--rc-ink);
  font-size: 18px;
  font-weight: 650;
}

.slot__state::before {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--rc-faint);
  content: '';
}

.slot__state.is-recruiting::before {
  background: var(--rc-green);
}

.slot__state.is-completed::before {
  background: var(--rc-amber);
}

.slot__timing {
  color: var(--rc-ink-2);
  font-variant-numeric: tabular-nums;
}

.slot__meta {
  margin-top: 2px;
  font-size: 12px;
}

.slot__progress {
  width: 100%;
  height: 3px;
  margin-top: 8px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--rc-surface-2);
}

.slot__progress span {
  display: block;
  height: 100%;
  background: var(--rc-green);
}

.slot__pending,
.slot__details {
  margin-top: 8px;
}

.slot__details {
  width: 100%;
}

.slot__details summary {
  width: fit-content;
  padding: 3px 0;
  cursor: pointer;
}

.slot__details summary:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.slot__detail-body {
  display: grid;
  justify-items: start;
  gap: 9px;
  padding-top: 8px;
  font-size: 13px;
}

.slot__tags,
.slot__pool ul,
.slot__last {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.slot__tag {
  padding: 1px 5px;
  border-radius: 3px;
  color: var(--rc-ink-2);
  background: var(--rc-surface-2);
}

.slot__tag.is-selected {
  color: var(--rc-accent-ink);
  background: var(--rc-accent-soft);
}

.slot__pool strong,
.slot__last strong {
  color: var(--rc-ink);
}

.slot__pool ul {
  gap: 3px 8px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.slot__last img {
  width: 24px;
  height: 24px;
  border-radius: 4px;
}

@container (max-width: 760px) {
  .slot {
    grid-column: span 2;
  }
}

@container (max-width: 480px) {
  .slot {
    padding: 12px;
  }
}

@container (max-width: 300px) {
  .slot {
    grid-column: 1 / -1;
  }
}
</style>
