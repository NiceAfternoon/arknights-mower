<script>
/**
 * 纯函数：根据公招位观察状态与预计完成时间给出倒计时文案。
 * now 为秒级时间戳，便于测试固定时间，不依赖真实时钟。
 */
import { countdownText } from './format'
import { formatTime } from './overview'

export function slotTiming(row, now) {
  const seconds = Number.isFinite(now) ? now : 0
  const expected = Number.isFinite(row?.expected_finish_at) ? row.expected_finish_at : null
  const started = Number.isFinite(row?.started_at) ? row.started_at : null
  const observed = Number.isFinite(row?.observed_at) ? row.observed_at : null
  const observedNote = observed ? '上次观察 ' + formatTime(observed) : '等待公招记录'
  const expectedNote = expected ? '预计完成 ' + formatTime(expected) : ''
  const state = row?.state
  if (state === 'recruiting') {
    if (expected === null) {
      return { mode: 'note', text: '记录开招时间后显示倒计时', note: observedNote, ratio: null }
    }
    if (expected <= seconds) {
      return { mode: 'note', text: '应已完成 · 等 Mower 收取', note: expectedNote, ratio: null }
    }
    const remaining = expected - seconds
    let ratio = null
    if (started !== null && expected > started) {
      ratio = Math.min(1, Math.max(0, remaining / (expected - started)))
    }
    return {
      mode: 'countdown',
      text: countdownText(remaining) || '00:00:00',
      note: expectedNote,
      ratio
    }
  }
  if (state === 'completed') {
    return {
      mode: 'note',
      text: expected ? '完成于 ' + formatTime(expected) : '等待 Mower 领取',
      note: observedNote,
      ratio: null
    }
  }
  if (state === 'available') {
    return { mode: 'note', text: '可以开始招募', note: observedNote, ratio: null }
  }
  if (state === 'locked') {
    return { mode: 'note', text: '未解锁', note: observedNote, ratio: null }
  }
  return { mode: 'note', text: '运行公招后显示状态', note: '', ratio: null }
}

export const RING_CIRCUMFERENCE = 2 * Math.PI * 16

export function ringDash(ratio) {
  if (!Number.isFinite(ratio)) return ''
  const value = Math.min(1, Math.max(0, ratio))
  return value * RING_CIRCUMFERENCE + ' ' + RING_CIRCUMFERENCE
}
</script>

<script setup>
/**
 * 按公招位列出状态、倒计时、标签、最近获得的干员和待处理事项。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { avatarUrl, starColor, starsText } from './format'
import { slotStates } from './overview'
import { isRareTag, rareShortName, tagToneClass } from './tags'

const props = defineProps({
  slots: { type: Array, default: () => [] },
  manualItems: { type: Array, default: () => [] }
})

const PILL_TONES = {
  available: 'rc-pill rc-pill--info',
  recruiting: 'rc-pill rc-pill--live',
  completed: 'rc-pill rc-pill--gold',
  muted: 'rc-pill rc-pill--muted'
}

const now = ref(Math.floor(Date.now() / 1000))
const failedAvatars = ref(new Set())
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
    const state = slotStates[row?.state] || slotStates.unknown
    const pending = pendingFor(slot)
    const selectedTags = Array.isArray(row?.selected_tags)
      ? row.selected_tags.filter((tag) => typeof tag === 'string')
      : []
    const lastResult =
      row?.last_result && typeof row.last_result === 'object' && row.last_result.name
        ? row.last_result
        : null
    return {
      slot,
      locked: row?.state === 'locked',
      state,
      pillClass: PILL_TONES[state.tone] || PILL_TONES.muted,
      bookmark: pending ? (pending.status === 'queued' ? '等待执行' : '待处理') : '',
      tags: tagNames(row),
      selectedTags,
      lastResult,
      timing: slotTiming(row, now.value)
    }
  })
)

function isSelected(row, tag) {
  return row.selectedTags.includes(tag)
}

function chipLabel(tag) {
  return isRareTag(tag) ? rareShortName(tag) : tag
}

function chipTitle(tag) {
  return isRareTag(tag) ? tag + '（稀有标签）' : tag
}

function avatarKey(result) {
  return result?.char_id || result?.name || ''
}

function avatarFailed(result) {
  return failedAvatars.value.has(avatarKey(result))
}

function markAvatarFailed(result) {
  const key = avatarKey(result)
  if (!key || failedAvatars.value.has(key)) return
  failedAvatars.value = new Set([...failedAvatars.value, key])
}

function initialOf(result) {
  const name = typeof result?.name === 'string' ? result.name : ''
  return name ? name.slice(0, 1).toUpperCase() : '?'
}

function resultTitle(result) {
  const stars = Number.isInteger(result?.stars) ? result.stars + '★' : '星级未记录'
  return (result?.name || '未知干员') + ' · ' + stars
}

function slotLabel(slot) {
  return slot + ' 号公招位'
}
</script>

<template>
  <div class="board">
    <div class="slot board__labels" aria-hidden="true">
      <span>公招位</span>
      <span>进度</span>
      <span>标签</span>
      <span>最近获得的干员</span>
    </div>
    <article
      v-for="row in board"
      :key="row.slot"
      class="slot"
      :aria-label="slotLabel(row.slot) + '，' + row.state.label"
    >
      <header class="slot__head">
        <h3 class="slot__name">{{ slotLabel(row.slot) }}</h3>
        <span :class="row.pillClass">{{ row.state.label }}</span>
        <span v-if="row.bookmark" class="slot__bookmark">{{ row.bookmark }}</span>
      </header>

      <div class="slot__timer">
        <svg
          v-if="row.timing.ratio !== null"
          class="slot__ring"
          viewBox="0 0 44 44"
          aria-hidden="true"
        >
          <circle class="slot__ring-track" cx="22" cy="22" r="16" />
          <circle
            class="slot__ring-fill"
            cx="22"
            cy="22"
            r="16"
            :stroke-dasharray="ringDash(row.timing.ratio)"
            transform="rotate(-90 22 22)"
          />
        </svg>
        <div class="slot__timer-text">
          <span v-if="row.timing.mode === 'countdown'" class="rc-num slot__countdown">{{
            row.timing.text
          }}</span>
          <span v-else-if="!row.locked" class="slot__timing-note">{{ row.timing.text }}</span>
          <span v-if="row.timing.note" class="rc-mono slot__timer-meta">{{ row.timing.note }}</span>
        </div>
      </div>

      <div v-if="row.tags.length" class="slot__tags">
        <span
          v-for="tag in row.tags"
          :key="tag"
          class="rc-tag rc-tag--sm slot__tag"
          :class="[
            tagToneClass(tag),
            { 'is-selected': isSelected(row, tag), 'rc-tag--rare': isRareTag(tag) }
          ]"
          :title="isSelected(row, tag) ? chipTitle(tag) + '（已选）' : chipTitle(tag)"
        >
          {{ chipLabel(tag) }}
        </span>
      </div>
      <p v-else-if="!row.locked" class="slot__muted">运行公招后显示标签</p>

      <footer v-if="row.lastResult || !row.locked" class="slot__foot">
        <template v-if="row.lastResult">
          <span class="rc-kicker slot__foot-kicker">最近获得的干员</span>
          <div class="slot__result">
            <span
              class="rc-avatar slot__avatar"
              :style="{ '--rc-star-tone': starColor(row.lastResult.stars) }"
              :title="resultTitle(row.lastResult)"
            >
              <img
                v-if="!avatarFailed(row.lastResult)"
                :src="avatarUrl(row.lastResult.name)"
                alt=""
                loading="lazy"
                @error="markAvatarFailed(row.lastResult)"
              />
              <span v-else class="rc-avatar__fallback">{{ initialOf(row.lastResult) }}</span>
            </span>
            <span class="slot__result-name">{{ row.lastResult.name }}</span>
            <span class="slot__result-stars" :style="{ color: starColor(row.lastResult.stars) }">{{
              starsText(row.lastResult.stars)
            }}</span>
          </div>
        </template>
        <p v-else class="slot__muted">最近获得的干员未记录</p>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.slot {
  display: grid;
  grid-template-columns: minmax(110px, 0.85fr) minmax(130px, 1fr) minmax(200px, 1.6fr) minmax(
      140px,
      1fr
    );
  align-items: center;
  gap: 8px 16px;
  padding: 14px 0;
}

.slot + .slot {
  border-top: 1px solid var(--rc-line-soft);
}

.board__labels {
  padding: 10px 0 8px;
  color: var(--rc-muted);
  font-size: 12px;
}

.slot__bookmark {
  color: var(--rc-accent-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.slot__head {
  display: flex;
  align-items: center;
  gap: 4px 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.slot__name {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--rc-ink);
  white-space: nowrap;
}

.slot__head .rc-pill--live {
  --rc-pill-tone: var(--gp-accent-ink);
}

.slot__timer {
  display: flex;
  align-items: center;
  gap: 8px;
}

.slot__ring {
  flex: 0 0 auto;
  width: 31px;
  height: 31px;
}

.slot__ring-track {
  fill: none;
  stroke: var(--rc-line-soft);
  stroke-width: 4;
}

.slot__ring-fill {
  fill: none;
  stroke: var(--rc-green);
  stroke-width: 4;
  stroke-linecap: round;
  transition: stroke-dasharray 900ms linear;
}

.slot__timer-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.slot__countdown {
  color: var(--rc-ink);
  font-size: 18px;
  letter-spacing: 0.02em;
}

.slot__timing-note {
  color: var(--rc-ink-2);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.slot__timer-meta {
  color: var(--rc-muted);
  font-size: 12px;
}

.slot__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.slot__tag {
  cursor: default;
  max-width: 100%;
}

.slot__tag.is-selected {
  border-color: var(--rc-accent);
  background: var(--rc-accent);
  color: var(--rc-accent-contrast);
}

.slot__muted {
  margin: 0;
  color: var(--rc-faint);
  font-size: 12px;
}

.slot__foot {
  grid-column: 4;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-width: 0;
}

.slot__foot-kicker {
  display: none;
  color: var(--rc-faint);
  font-size: 12px;
  letter-spacing: normal;
}

.slot__result {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.slot__avatar {
  width: 27px;
  height: 27px;
  border: 1px solid var(--rc-line);
  font-size: 12px;
}

.slot__result-name {
  color: var(--rc-ink);
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slot__result-stars {
  font-size: 12px;
  letter-spacing: 0.08em;
}

@media (max-width: 1020px) {
  .board__labels {
    display: none;
  }

  .slot {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    align-items: start;
  }

  .slot__foot {
    grid-column: 2;
    align-items: flex-end;
  }

  .slot__foot-kicker {
    display: block;
  }
}

@media (max-width: 360px) {
  .slot__ring {
    display: none;
  }
}
</style>
