<script>
export function bestCombinationForTags(combinations, tags) {
  const list = Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string' && tag) : []
  const rows = Array.isArray(combinations) ? combinations : []
  const key = (values) => [...(values || [])].sort((a, b) => a.localeCompare(b, 'zh-CN')).join('|')
  const target = key(list)
  const exact = rows.find((combo) => key(combo?.tags) === target)
  if (exact) return { combo: exact, fallback: false }
  const usable = rows.filter(
    (combo) => (combo?.tags || []).length && combo.tags.every((tag) => list.includes(tag))
  )
  usable.sort(
    (left, right) =>
      (right.stars ?? 0) - (left.stars ?? 0) || (left.tags || []).length - (right.tags || []).length
  )
  return usable.length ? { combo: usable[0], fallback: true } : null
}

export function toggleTagSelection(current, tag, limit = 3) {
  const list = Array.isArray(current)
    ? current.filter((item) => typeof item === 'string' && item)
    : []
  if (typeof tag !== 'string' || !tag) return list.slice(0, limit)
  if (list.includes(tag)) return list.filter((item) => item !== tag)
  if (list.length >= limit) return list
  return [...list, tag]
}
</script>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, watch } from 'vue'
import { combinationCandidates, comboKey, durationText, preferredCombination } from './format'

const props = defineProps({
  items: { type: Array, default: () => [] },
  poolRoster: { type: Object, default: () => ({}) },
  saving: { type: Boolean, default: false },
  choosingId: { type: Number, default: null },
  error: { type: String, default: '' },
  feedback: { type: Object, default: null }
})
const emit = defineEmits(['choose', 'cancel'])

const selections = reactive({})
const skipConfirm = reactive({})
const skipTimers = new Map()
const statusRefs = {}

const feedbackText = computed(() =>
  typeof props.feedback?.text === 'string' ? props.feedback.text : ''
)
const feedbackTone = computed(() =>
  (feedbackText.value ? props.feedback.tone === 'error' : Boolean(props.error)) ? 'is-error' : ''
)

const awaitItems = computed(() =>
  (props.items || []).filter((item) => isAwaiting(item) || isDelivering(item))
)
const compactItems = computed(() =>
  (props.items || []).filter((item) => !isAwaiting(item) && !isDelivering(item))
)
const showTrailingFeedback = computed(
  () => awaitItems.value.length === 0 && Boolean(feedbackText.value || props.error)
)

function preferredTags(item) {
  const combo = preferredCombination(item)
  if (Array.isArray(combo?.tags) && combo.tags.length) return combo.tags.slice(0, 3)
  if (Array.isArray(item?.selected_tags) && item.selected_tags.length) {
    return item.selected_tags.slice(0, 3)
  }
  return []
}

watch(
  () => props.items,
  (items) => {
    for (const item of items || []) {
      if (!item || !Number.isInteger(item.id)) continue
      if (!selections[item.id]) selections[item.id] = preferredTags(item)
    }
  },
  { immediate: true }
)

watch(
  () => [props.saving, props.choosingId],
  ([saving, choosingId]) => {
    if (saving && Number.isInteger(choosingId)) nextTick(() => focusStatus(choosingId))
  }
)

onBeforeUnmount(() => {
  for (const timer of skipTimers.values()) clearTimeout(timer)
  skipTimers.clear()
})

function selectedOf(item) {
  return selections[item?.id] || []
}

function selectedCount(item) {
  return selectedOf(item).length
}

function isSelected(item, tag) {
  return selectedOf(item).includes(tag)
}

function isSubmitting(item) {
  return props.saving && props.choosingId === item?.id
}

function isTagDisabled(item, tag) {
  return isSubmitting(item) || (!isSelected(item, tag) && selectedCount(item) >= 3)
}

function toggleTag(item, tag) {
  if (!item || isSubmitting(item)) return
  selections[item.id] = toggleTagSelection(selectedOf(item), tag)
}

function matchOf(item) {
  if (!item || !selectedCount(item)) return null
  return bestCombinationForTags(item.combinations, selectedOf(item))
}

function comboOf(item) {
  return matchOf(item)?.combo || null
}

function previewMatch(item) {
  const match = matchOf(item)
  if (match) return match
  if (selectedCount(item)) return null
  const recommended = preferredCombination(item)
  return recommended ? { combo: recommended, fallback: false } : null
}

function previewCombo(item) {
  return previewMatch(item)?.combo || null
}

function previewIsFallback(item) {
  return Boolean(previewMatch(item)?.fallback)
}

function previewIsRecommended(item) {
  return !matchOf(item) && Boolean(previewMatch(item))
}

function comboDuration(combo) {
  return combo?.stars === 1 ? 230 : 540
}

function comboGuarantee(combo) {
  const tags = Array.isArray(combo?.tags) ? combo.tags : []
  const nineHours = comboDuration(combo) >= 540
  if (nineHours && tags.includes('高级资深干员')) {
    return {
      label: '必得',
      note: '高级资深干员标签会保留'
    }
  }
  if (nineHours && tags.includes('资深干员')) {
    return {
      label: '必得',
      note: '资深干员标签会保留'
    }
  }
  return {
    label: '组合保底',
    note: '标签全部保留时，结果至少为此星级'
  }
}

function previewGuarantee(item) {
  return comboGuarantee(previewCombo(item))
}

function fallbackNote(item) {
  const combo = previewCombo(item)
  if (!combo || !previewIsFallback(item)) return ''
  return '保底星级按「' + (combo.tags || []).join('、') + '」计算'
}

function comboOptions(item) {
  const list = Array.isArray(item?.combinations) ? item.combinations : []
  if (!list.length) return []
  const compare = (left, right) =>
    (right.stars || 0) - (left.stars || 0) ||
    combinationCandidates(left, 99).length - combinationCandidates(right, 99).length ||
    (left.tags?.length || 0) - (right.tags?.length || 0)
  const top = [...list].sort(compare).slice(0, 6)
  const recommended = preferredCombination(item)
  if (recommended) {
    const key = comboKey(recommended.tags)
    if (!top.some((combo) => comboKey(combo.tags) === key)) {
      top.splice(Math.max(0, top.length - 1), 1, recommended)
      top.sort(compare)
    }
  }
  return top
}

function isRecommendedCombo(item, combo) {
  const recommended = preferredCombination(item)
  return Boolean(recommended) && comboKey(recommended.tags) === comboKey(combo?.tags)
}

function isCurrentCombo(item, combo) {
  return comboKey(combo?.tags) === comboKey(selectedOf(item))
}

function selectCombo(item, combo) {
  if (!item || isSubmitting(item) || !Array.isArray(combo?.tags)) return
  selections[item.id] = combo.tags.slice(0, 3)
}

function useRecommended(item) {
  const combo = preferredCombination(item)
  if (combo?.tags) selections[item.id] = combo.tags.slice(0, 3)
}

function comboCount(combo) {
  return combinationCandidates(combo, 99).length
}

function candidateRosterBadge(candidate) {
  const entry = props.poolRoster?.[candidate?.char_id]
  if (entry?.owned === false) return '未持有'
  if (entry?.potential === 6) return '满潜'
  if (Number.isInteger(entry?.potential)) return `${entry.potential}潜`
  return ''
}

function previewCandidates(item) {
  const all = combinationCandidates(previewCombo(item), 99)
  return { shown: all.slice(0, 12), extra: Math.max(0, all.length - 12) }
}

function candidateCount(item) {
  const candidates = previewCandidates(item)
  return candidates.shown.length + candidates.extra
}

function canSubmit(item) {
  if (!item || item.status !== 'awaiting_choice' || props.saving) return false
  const count = selectedCount(item)
  return count >= 1 && count <= 3 && Boolean(comboOf(item))
}

function isAwaiting(item) {
  return item?.status === 'awaiting_choice' && !isSubmitting(item)
}

function isDelivering(item) {
  return item?.status === 'awaiting_choice' && isSubmitting(item)
}

function submit(item) {
  if (!canSubmit(item)) return
  emit('choose', { id: item.id, tags: [...selectedOf(item)] })
}

function executeNow(item) {
  if (!item || isSubmitting(item)) return
  const tags =
    Array.isArray(item.selected_tags) && item.selected_tags.length
      ? item.selected_tags.slice(0, 3)
      : selectedOf(item).slice(0, 3)
  if (!tags.length) return
  emit('choose', { id: item.id, tags: [...tags] })
}

function cancel(item) {
  if (!item || isSubmitting(item)) return
  resetSkip(item.id)
  emit('cancel', item.id)
}

function requestSkip(item) {
  if (!item || isSubmitting(item)) return
  if (skipConfirm[item.id]) {
    cancel(item)
    return
  }
  skipConfirm[item.id] = true
  clearSkipTimer(item.id)
  skipTimers.set(
    item.id,
    setTimeout(() => {
      skipConfirm[item.id] = false
      delete skipConfirm[item.id]
      skipTimers.delete(item.id)
    }, 4000)
  )
}

function clearSkipTimer(id) {
  const timer = skipTimers.get(id)
  if (timer) clearTimeout(timer)
  skipTimers.delete(id)
}

function resetSkip(id) {
  clearSkipTimer(id)
  skipConfirm[id] = false
  delete skipConfirm[id]
}

function skipLabel(item) {
  return skipConfirm[item?.id] ? '再点一次跳过' : '跳过本次'
}

function setStatusRef(id, element) {
  if (element) statusRefs[id] = element
  else delete statusRefs[id]
}

function focusStatus(id) {
  const element = statusRefs[id]
  if (element && typeof element.focus === 'function') element.focus()
}

function chainTags(item) {
  if (Array.isArray(item?.selected_tags) && item.selected_tags.length) return item.selected_tags
  return selectedOf(item)
}

function compactState(item) {
  return item?.status_detail === 'no_permit' ? '招聘许可不足，等待执行' : '等待执行'
}

function slotLabel(item) {
  return `${item?.slot} 号公招位`
}

function tagsLabel(item) {
  return `${slotLabel(item)}，选择标签，最多 3 个`
}

defineExpose({
  selections,
  skipConfirm,
  selectedOf,
  toggleTag,
  selectCombo,
  useRecommended,
  submit,
  executeNow,
  cancel,
  requestSkip
})
</script>

<template>
  <div v-if="items.length || showTrailingFeedback" id="recruit-manual-pending" class="manual">
    <section
      v-for="(item, index) in awaitItems"
      :id="`recruit-manual-slot-${item.slot}`"
      :key="item.id"
      class="manual__desk rc-panel"
    >
      <template v-if="isAwaiting(item)">
        <header class="manual__head">
          <h2 class="manual__title">选择公招标签</h2>
          <span class="manual__meta">{{ slotLabel(item) }} · 待选择</span>
        </header>

        <div class="manual__grid">
          <div class="manual__selection">
            <div class="manual__tags" role="group" :aria-label="tagsLabel(item)">
              <button
                v-for="tag in item.tags"
                :key="tag"
                type="button"
                class="manual__tag"
                :aria-pressed="isSelected(item, tag)"
                :disabled="isTagDisabled(item, tag)"
                @click="toggleTag(item, tag)"
              >
                {{ tag }}
              </button>
            </div>
            <div class="manual__tools">
              已选标签 {{ selectedCount(item) }}/3
              <button
                v-if="
                  preferredCombination(item) && !isCurrentCombo(item, preferredCombination(item))
                "
                type="button"
                class="rc-link"
                @click="useRecommended(item)"
              >
                用推荐组合
              </button>
            </div>

            <details v-if="comboOptions(item).length" class="manual__detail">
              <summary>查看可选组合</summary>
              <ul class="manual__combos" :aria-label="slotLabel(item) + ' 可选组合'">
                <li v-for="combo in comboOptions(item)" :key="comboKey(combo.tags)">
                  <button
                    type="button"
                    class="manual__combo"
                    :aria-pressed="isCurrentCombo(item, combo)"
                    @click="selectCombo(item, combo)"
                  >
                    <span
                      >{{ combo.tags.join(' + ')
                      }}<small v-if="isRecommendedCombo(item, combo)">推荐</small></span
                    >
                    <span class="manual__meta"
                      >{{ combo.stars }}★ · {{ comboCount(combo) }} 位</span
                    >
                  </button>
                </li>
              </ul>
            </details>
          </div>

          <div class="manual__preview">
            <template v-if="previewCombo(item)">
              <p class="manual__guarantee">
                <span v-if="previewIsRecommended(item)">推荐组合</span>
                <strong>{{ previewCombo(item).stars }}★ {{ previewGuarantee(item).label }}</strong>
                <span>招募时长 {{ durationText(comboDuration(previewCombo(item))) }}</span>
              </p>
              <p>{{ previewGuarantee(item).note }}</p>
              <p v-if="fallbackNote(item)">{{ fallbackNote(item) }}</p>
              <details v-if="candidateCount(item)" class="manual__detail">
                <summary>保底星级候选干员（{{ candidateCount(item) }} 位）</summary>
                <ul
                  class="manual__candidates"
                  :aria-label="'候选干员 ' + candidateCount(item) + ' 位'"
                >
                  <li
                    v-for="candidate in previewCandidates(item).shown"
                    :key="candidate.char_id || candidate.name"
                  >
                    {{ candidate.name
                    }}<small v-if="candidateRosterBadge(candidate)">{{
                      candidateRosterBadge(candidate)
                    }}</small>
                  </li>
                  <li v-if="previewCandidates(item).extra">
                    另有 {{ previewCandidates(item).extra }} 位
                  </li>
                </ul>
              </details>
            </template>
            <p v-else>请选择可计算保底星级的标签组合。</p>
          </div>
        </div>
        <footer class="manual__actions">
          <button
            type="button"
            class="rc-btn rc-btn--primary"
            :disabled="!canSubmit(item)"
            @click="submit(item)"
          >
            交给 Mower 执行
          </button>
          <button
            type="button"
            class="rc-btn rc-btn--ghost"
            :class="{ 'rc-btn--danger': skipConfirm[item.id] }"
            :disabled="saving"
            @click="requestSkip(item)"
          >
            {{ skipLabel(item) }}
          </button>
          <span
            v-if="index === 0 && (feedbackText || error)"
            class="manual__feedback"
            :class="feedbackTone"
            role="status"
          >
            {{ feedbackText || error }}
          </span>
        </footer>
      </template>
      <div
        v-else
        :ref="(element) => setStatusRef(item.id, element)"
        class="manual__waiting"
        tabindex="-1"
        role="status"
        aria-busy="true"
      >
        <strong>正在保存更改</strong>
        <span>{{ slotLabel(item) }} · {{ chainTags(item).join(' + ') }}</span>
      </div>
    </section>

    <div
      v-for="item in compactItems"
      :id="`recruit-manual-slot-${item.slot}`"
      :key="item.id"
      class="manual__compact rc-panel"
    >
      <strong>{{ slotLabel(item) }}</strong>
      <span>{{ chainTags(item).join(' + ') }}</span>
      <span class="manual__meta">{{ compactState(item) }}</span>
      <div class="manual__compact-actions">
        <button
          type="button"
          class="rc-btn rc-btn--sm"
          :disabled="saving"
          @click="executeNow(item)"
        >
          立即执行
        </button>
        <button
          type="button"
          class="rc-btn rc-btn--sm rc-btn--ghost"
          :class="{ 'rc-btn--danger': skipConfirm[item.id] }"
          :disabled="saving"
          @click="requestSkip(item)"
        >
          {{ skipLabel(item) }}
        </button>
      </div>
    </div>
    <p v-if="showTrailingFeedback" class="manual__feedback" :class="feedbackTone" role="status">
      {{ feedbackText || error }}
    </p>
  </div>
</template>

<style scoped>
.manual,
.manual__selection,
.manual__preview {
  display: grid;
  gap: 10px;
}

.manual__desk,
.manual__compact {
  min-width: 0;
  padding: 18px 20px;
  scroll-margin: 16px;
}

.manual__title,
.manual__preview p,
.manual__feedback {
  margin: 0;
}

.manual__title {
  font-size: 18px;
  font-weight: 650;
}

.manual__head,
.manual__tools,
.manual__tags,
.manual__actions,
.manual__guarantee,
.manual__compact,
.manual__compact-actions,
.manual__waiting {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.manual__head {
  justify-content: space-between;
}

.manual__tools,
.manual__meta,
.manual__preview,
.manual__detail,
.manual__waiting span {
  color: var(--rc-muted);
  font-size: 13px;
}

.manual__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px 24px;
  margin-top: 14px;
}

.manual__tag {
  min-height: 34px;
  padding: 4px 10px;
  border: 1px solid var(--rc-line);
  border-radius: var(--rc-r-sm);
  background: var(--rc-surface);
  color: var(--rc-ink-2);
  font: inherit;
  cursor: pointer;
}

.manual__tag[aria-pressed='true'],
.manual__combo[aria-pressed='true'] {
  border-color: var(--rc-accent);
  color: var(--rc-accent-ink);
  background: var(--rc-accent-soft);
}

.manual__tag:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.manual__tag:focus-visible,
.manual__detail summary:focus-visible,
.manual__combo:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.manual__detail summary {
  width: fit-content;
  min-height: 24px;
  cursor: pointer;
}

.manual__combos,
.manual__candidates {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}

.manual__combos {
  display: grid;
  gap: 3px;
}

.manual__combo {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 8px;
  width: 100%;
  padding: 5px 8px;
  border: 1px solid transparent;
  border-radius: var(--rc-r-sm);
  background: transparent;
  color: var(--rc-ink-2);
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.manual__combo:hover,
.manual__tag:hover:not(:disabled) {
  border-color: var(--rc-accent);
}

.manual__combo .manual__meta {
  flex-shrink: 0;
}

.manual small {
  margin-left: 4px;
  color: var(--rc-muted);
  font-size: 12px;
}

.manual__preview {
  align-content: start;
  gap: 4px;
  padding-left: 18px;
  border-left: 1px solid var(--rc-line);
}

.manual__guarantee strong {
  color: var(--rc-ink);
  font-size: 16px;
  font-weight: 650;
}

.manual__candidates {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--rc-ink-2);
}

.manual__actions {
  margin-top: 16px;
}

.manual__compact-actions {
  margin-left: auto;
}

.manual__feedback {
  color: var(--rc-ink-2);
}

.manual__feedback.is-error {
  color: var(--rc-red-ink);
}

@media (max-width: 900px) {
  .manual__grid {
    grid-template-columns: 1fr;
  }
  .manual__preview {
    padding-left: 0;
    border: 0;
  }
}

@media (max-width: 700px) {
  .manual__desk,
  .manual__compact {
    padding: 14px;
  }

  .manual__compact-actions {
    margin-left: 0;
  }
}
</style>
