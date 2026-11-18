<script>
/**
 * 纯函数：组合匹配。精确组合优先；否则取所选 tag 子集中保底最高、
 * 同级 tag 最少的组合。返回 { combo, fallback } 或 null；
 * 仅用于显示与预置，服务端仍会复核。
 */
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

/**
 * 纯函数：在最多 limit 个 tag 内切换选中状态，供组件与单元测试共用。
 */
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
/**
 * 稀有标签手动选择：五个标签可多选（最多 3 个），
 * 实时显示组合保底、候选干员与时长，提交后由 Mower 执行。
 * 待选择记录渲染完整工作台，等待执行的记录收成紧凑状态条。
 */
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { MANUAL_STATUS_LABELS } from './manual'
import {
  avatarUrl,
  combinationCandidates,
  comboKey,
  durationText,
  preferredCombination,
  starColor
} from './format'
import { isRareTag, tagToneClass } from './tags'

const props = defineProps({
  items: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
  choosingId: { type: Number, default: null },
  error: { type: String, default: '' },
  feedback: { type: Object, default: null }
})
const emit = defineEmits(['choose', 'cancel'])

const selections = reactive({})
const skipConfirm = reactive({})
const skipTimers = new Map()
const failedAvatars = ref(new Set())
const statusRefs = {}

const feedbackText = computed(() =>
  typeof props.feedback?.text === 'string' ? props.feedback.text : ''
)
const feedbackTone = computed(() => (props.feedback?.tone === 'error' ? 'is-error' : 'is-info'))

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

/**
 * 保底语义：只有 9:00 的高资/资深被游戏承诺不划掉，才是「必得」；
 * 其余组合只是标签都生效时的下限，标签全部保留时，结果至少为此星级。
 * 支援机械/元素只对应 1 星，长时长必被划掉，按 3:50 处理。
 */
function comboGuarantee(combo) {
  const tags = Array.isArray(combo?.tags) ? combo.tags : []
  const nineHours = comboDuration(combo) >= 540
  if (nineHours && tags.includes('高级资深干员')) {
    return {
      label: '9 小时必得',
      note: '招募时长设为 9 小时，高级资深干员标签会保留',
      extra: '',
      sure: true
    }
  }
  if (nineHours && tags.includes('资深干员')) {
    return {
      label: '9 小时必得',
      note: '招募时长设为 9 小时，资深干员标签会保留',
      extra: '',
      sure: true
    }
  }
  const oneStar = combo?.stars === 1 || tags.includes('支援机械') || tags.includes('元素')
  return {
    label: '组合保底',
    note: '标签全部保留时，结果至少为此星级',
    extra: oneStar ? '选择 3 小时 50 分招募一星干员' : '',
    sure: false
  }
}

function previewGuarantee(item) {
  return comboGuarantee(previewCombo(item))
}

function fallbackNote(item) {
  const combo = previewCombo(item)
  if (!combo || !previewIsFallback(item)) return ''
  return '按所选标签中的 ' + (combo.tags || []).join('、') + ' 组合计算保底'
}

function comboOptions(item) {
  const list = Array.isArray(item?.combinations) ? item.combinations : []
  if (!list.length) return []
  const compare = (left, right) =>
    (right.stars || 0) - (left.stars || 0) || (left.tags?.length || 0) - (right.tags?.length || 0)
  const top = [...list].sort(compare).slice(0, 5)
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

function previewCandidates(item) {
  const all = combinationCandidates(previewCombo(item), 99)
  return { shown: all.slice(0, 8), extra: Math.max(0, all.length - 8) }
}

function candidateCount(item) {
  const candidates = previewCandidates(item)
  return candidates.shown.length + candidates.extra
}

function canSubmit(item) {
  if (!item || item.status !== 'awaiting_choice' || isSubmitting(item)) return false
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
  const tags = [...selectedOf(item)]
  emit('choose', { id: item.id, tags })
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

function statusLabel(item) {
  return MANUAL_STATUS_LABELS[item?.status] || '待选择'
}

function chainTags(item) {
  if (Array.isArray(item?.selected_tags) && item.selected_tags.length) return item.selected_tags
  return selectedOf(item)
}

function compactState(item) {
  return item?.status_detail === 'no_permit' ? '等待 Mower 执行 · 许可不足' : '等待 Mower 执行'
}

function initialOf(candidate) {
  const name = typeof candidate?.name === 'string' ? candidate.name : ''
  return name ? name.slice(0, 1).toUpperCase() : '?'
}

function avatarKey(candidate) {
  return candidate?.char_id || candidate?.name || ''
}

function avatarFailed(candidate) {
  return failedAvatars.value.has(avatarKey(candidate))
}

function markAvatarFailed(candidate) {
  const key = avatarKey(candidate)
  if (!key || failedAvatars.value.has(key)) return
  failedAvatars.value = new Set([...failedAvatars.value, key])
}

function candidateTitle(candidate) {
  const stars = Number.isInteger(candidate?.stars) ? candidate.stars + '★' : '星级未记录'
  return (candidate?.name || '未知干员') + ' · ' + stars
}

function slotLabel(item) {
  return item?.slot + ' 号公招位'
}

function tagsLabel(item) {
  return slotLabel(item) + '，选择标签，最多 3 个'
}
</script>

<template>
  <div v-if="items.length" id="recruit-manual-pending" class="manual">
    <template v-for="(item, index) in awaitItems" :key="item.id">
      <section v-if="isAwaiting(item)" class="manual__panel rc-panel">
        <header class="manual__head">
          <h2 class="manual__title">选择公招标签</h2>
          <span class="manual__slot">{{ slotLabel(item) }} · {{ statusLabel(item) }}</span>
        </header>

        <div class="manual__grid">
          <div class="manual__choose">
            <div class="manual__tags" role="group" :aria-label="tagsLabel(item)">
              <button
                v-for="tag in item.tags"
                :key="tag"
                type="button"
                class="rc-tag manual__tag"
                :class="[
                  tagToneClass(tag),
                  {
                    'is-selected': isSelected(item, tag),
                    'rc-tag--rare': isRareTag(tag)
                  }
                ]"
                :aria-pressed="isSelected(item, tag)"
                :disabled="isTagDisabled(item, tag)"
                @click="toggleTag(item, tag)"
              >
                <span v-if="isRareTag(tag)" class="manual__tag-glyph" aria-hidden="true">✦</span>
                {{ tag }}
              </button>
            </div>
            <div class="manual__choose-tools">
              <span>已选标签 {{ selectedCount(item) }}/3</span>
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

            <details v-if="comboOptions(item).length" class="manual__combinations">
              <summary>可选组合</summary>
              <ol class="manual__combos" :aria-label="slotLabel(item) + ' 组合候选'">
                <li v-for="combo in comboOptions(item)" :key="comboKey(combo.tags)">
                  <button
                    type="button"
                    class="manual__combo"
                    :class="{ 'is-selected': isCurrentCombo(item, combo) }"
                    :aria-pressed="isCurrentCombo(item, combo)"
                    :disabled="isSubmitting(item)"
                    @click="selectCombo(item, combo)"
                  >
                    <span class="manual__combo-label"
                      >{{ combo.tags.join('、')
                      }}<small v-if="isRecommendedCombo(item, combo)">推荐</small></span
                    >
                    <span class="manual__combo-facts">
                      <strong>{{ combo.stars }}★</strong>
                      {{ comboGuarantee(combo).label }} · {{ comboCount(combo) }} 位
                    </span>
                  </button>
                </li>
              </ol>
            </details>
          </div>

          <aside class="manual__preview">
            <template v-if="previewCombo(item)">
              <div class="manual__result">
                <h3 class="manual__guarantee-label">
                  {{ previewIsRecommended(item) ? '推荐组合' : '当前选择' }}
                </h3>
                <p class="manual__guarantee">
                  <span class="rc-num">{{ previewCombo(item).stars }}★</span>
                  {{ previewGuarantee(item).label }} · 候选 {{ candidateCount(item) }} 位
                </p>
                <p class="manual__guarantee-note">{{ previewGuarantee(item).note }}</p>
                <p v-if="previewGuarantee(item).extra" class="manual__guarantee-note">
                  {{ previewGuarantee(item).extra }}
                </p>
                <p v-if="fallbackNote(item)" class="manual__guarantee-note is-fallback">
                  {{ fallbackNote(item) }}
                </p>
              </div>

              <ul
                class="manual__candidates"
                :aria-label="'候选干员 ' + candidateCount(item) + ' 位'"
              >
                <li
                  v-for="candidate in previewCandidates(item).shown"
                  :key="avatarKey(candidate)"
                  class="manual__candidate"
                  :title="candidateTitle(candidate)"
                >
                  <span
                    class="rc-avatar manual__avatar"
                    :style="{ '--rc-star-tone': starColor(candidate.stars) }"
                  >
                    <img
                      v-if="!avatarFailed(candidate)"
                      :src="avatarUrl(candidate.name)"
                      :alt="candidate.name"
                      loading="lazy"
                      @error="markAvatarFailed(candidate)"
                    />
                    <span v-else class="rc-avatar__fallback">{{ initialOf(candidate) }}</span>
                  </span>
                </li>
                <li
                  v-if="previewCandidates(item).extra > 0"
                  class="manual__candidate manual__candidate--more rc-mono"
                >
                  +{{ previewCandidates(item).extra }}
                </li>
              </ul>

              <p
                v-if="!previewGuarantee(item).sure && !previewGuarantee(item).extra"
                class="manual__guarantee-note"
              >
                招募时长 {{ durationText(comboDuration(previewCombo(item))) }}
              </p>
            </template>
            <template v-else>
              <p class="manual__preview-empty">请选择可计算保底星级的标签组合。</p>
            </template>
          </aside>
        </div>

        <footer class="manual__actions">
          <button
            type="button"
            class="rc-btn rc-btn--primary rc-btn--lg manual__submit"
            :disabled="!canSubmit(item)"
            :aria-busy="isSubmitting(item)"
            @click="submit(item)"
          >
            {{ isSubmitting(item) ? '提交中' : '交给 Mower 执行' }}
          </button>
          <button
            type="button"
            class="rc-btn rc-btn--ghost manual__skip"
            :class="{ 'is-confirm': skipConfirm[item.id] }"
            :disabled="isSubmitting(item)"
            :aria-label="skipLabel(item)"
            @click="skipConfirm[item.id] ? cancel(item) : requestSkip(item)"
          >
            {{ skipLabel(item) }}
          </button>
          <span v-if="index === 0" class="rc-mono manual__feedback" :class="feedbackTone">
            {{ feedbackText || error }}
          </span>
        </footer>
      </section>

      <section v-else class="manual__panel rc-panel">
        <header class="manual__head">
          <div class="manual__heading">
            <h2 class="manual__title">等待 Mower 开始招募</h2>
            <p class="manual__subtitle">正在前往 {{ slotLabel(item) }}</p>
          </div>
          <div class="manual__meta">
            <span class="rc-pill rc-pill--gold">{{ statusLabel(item) }}</span>
            <span class="rc-mono manual__slot">{{ slotLabel(item) }}</span>
          </div>
        </header>
        <div
          :ref="(element) => setStatusRef(item.id, element)"
          class="manual__waiting"
          tabindex="-1"
          role="status"
          aria-label="等待 Mower 开始招募，等待开招"
        >
          <div class="rc-stamp rc-stamp--gold manual__delivered">
            <span class="rc-stamp__value">✓</span>
            <span class="rc-stamp__label">已提交</span>
          </div>
          <ol class="manual__chain">
            <li class="manual__chain-item">
              <span class="manual__chain-label">已选标签</span>
              <span class="manual__chain-tags">
                <span
                  v-for="tag in chainTags(item)"
                  :key="tag"
                  class="rc-tag rc-tag--sm"
                  :class="tagToneClass(tag)"
                  >{{ tag }}</span
                >
              </span>
            </li>
            <li class="manual__chain-item">Mower 已收到</li>
            <li class="manual__chain-item">等待开招</li>
          </ol>
          <p v-if="index === 0 && feedbackText" class="rc-mono manual__wait-note">
            {{ feedbackText }}
          </p>
        </div>
      </section>
    </template>

    <div v-for="item in compactItems" :key="item.id" class="manual__compact">
      <span class="rc-pill rc-pill--live manual__queued-status">等待执行</span>
      <span class="rc-mono manual__compact-slot">{{ slotLabel(item) }}</span>
      <span class="manual__compact-tags">
        <span class="manual__compact-label">已选</span>
        <span
          v-for="tag in chainTags(item)"
          :key="tag"
          class="rc-tag rc-tag--sm manual__compact-tag"
          :class="tagToneClass(tag)"
          >{{ tag }}</span
        >
        <span class="rc-mono manual__compact-count">已选 {{ chainTags(item).length }} 个</span>
      </span>
      <span class="manual__compact-state">{{ compactState(item) }}</span>
      <span class="manual__compact-actions">
        <button
          type="button"
          class="rc-btn rc-btn--primary rc-btn--sm manual__execute"
          :disabled="isSubmitting(item)"
          @click="executeNow(item)"
        >
          立即执行
        </button>
        <button
          type="button"
          class="rc-btn rc-btn--ghost rc-btn--sm manual__compact-skip"
          :class="{ 'is-confirm': skipConfirm[item.id] }"
          :disabled="isSubmitting(item)"
          :aria-label="skipLabel(item)"
          @click="skipConfirm[item.id] ? cancel(item) : requestSkip(item)"
        >
          {{ skipLabel(item) }}
        </button>
      </span>
    </div>

    <p
      v-if="showTrailingFeedback"
      class="rc-mono manual__feedback-line"
      :class="feedbackTone"
      role="status"
    >
      {{ feedbackText || error }}
    </p>
  </div>
</template>

<style scoped>
.manual {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.manual__panel {
  padding: 26px 28px 24px;
}

html[data-mower-theme='dark'] .manual__panel {
  border-color: rgba(242, 239, 230, 0.22);
}

.manual__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 16px;
  flex-wrap: wrap;
}

.manual__title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--rc-ink);
}

.manual__subtitle {
  margin: 3px 0 0;
  color: var(--rc-muted);
  font-size: 13px;
}

.manual__meta {
  display: flex;
  align-items: center;
  gap: 10px;
}

.manual__slot {
  color: var(--rc-muted);
  font-size: 13px;
}

.manual__grid {
  display: grid;
  align-items: start;
  grid-template-columns: minmax(0, 1.3fr) minmax(270px, 1fr);
  gap: 24px;
  margin-top: 18px;
}

.manual__choose {
  min-width: 0;
}

.manual__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

/* 标签按钮用不同底色区分普通、稀有和选中状态。 */
.manual__tags .manual__tag {
  min-height: 44px;
  padding: 10px 15px 10px 13px;
  border-color: var(--rc-line-soft);
  border-radius: 9px;
  background: color-mix(in srgb, var(--rc-paper) 86%, var(--rc-paper-2));
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.manual__tags .manual__tag:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--rc-ink-2) 40%, var(--rc-line));
  background: var(--rc-paper);
}

.manual__tags .manual__tag.is-selected {
  border-color: var(--rc-accent);
  background: var(--rc-accent);
  color: var(--rc-accent-contrast);
}

.manual__tags .manual__tag.rc-tag--rare:not(.is-selected) {
  border-color: color-mix(in srgb, var(--rc-accent) 46%, var(--rc-line));
  background: color-mix(in srgb, var(--rc-accent-block) 52%, var(--rc-paper));
  color: var(--rc-accent-ink);
}

.manual__tags .manual__tag.rc-tag--rare.is-selected {
  border-color: var(--rc-accent);
  background: var(--rc-accent);
  color: var(--rc-accent-contrast);
}

.manual__tags .manual__tag:disabled:not(.is-selected) {
  opacity: 0.34;
  filter: saturate(0.55);
  cursor: not-allowed;
}

.manual__tag-glyph {
  color: var(--rc-accent);
  font-size: 12px;
}

.manual__tag.is-selected .manual__tag-glyph {
  color: currentColor;
}

.manual__choose-tools {
  display: flex;
  align-items: baseline;
  gap: 8px 14px;
  flex-wrap: wrap;
  margin-top: 9px;
  color: var(--rc-muted);
  font-size: 13px;
}

.manual__combinations {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--rc-line-soft);
  color: var(--rc-ink-2);
  font-size: 13px;
}

.manual__combinations summary {
  width: fit-content;
  padding: 3px 0;
  font-weight: 600;
  cursor: pointer;
}

.manual__combos {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.manual__combos > li + li {
  border-top: 1px solid var(--rc-line-soft);
}

.manual__combo {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 14px;
  width: 100%;
  min-height: 42px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--rc-r-xs);
  background: transparent;
  color: var(--rc-ink-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.manual__combo:hover {
  background: var(--rc-paper-2);
}

.manual__combo:focus-visible,
.manual__combinations summary:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.manual__combo.is-selected {
  background: var(--rc-accent-block);
  color: var(--rc-accent-ink);
}

.manual__combo:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.manual__combo-label small {
  margin-inline-start: 6px;
  color: var(--rc-faint);
  white-space: nowrap;
}

.manual__combo-facts {
  color: var(--rc-faint);
}

.manual__combo-facts strong {
  color: var(--rc-ink);
}

.manual__preview {
  display: grid;
  gap: 12px;
  padding: 16px;
  border-radius: var(--rc-r-sm);
  background: var(--rc-paper-2);
}

.manual__result {
  display: grid;
  gap: 4px;
}

.manual__guarantee-label {
  margin: 0;
  color: var(--rc-ink-2);
  font-size: 13px;
  font-weight: 600;
}

.manual__guarantee {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 0;
  color: var(--rc-ink-2);
  font-size: 13px;
}

.manual__guarantee .rc-num {
  color: var(--rc-ink);
  font-size: 26px;
}

.manual__guarantee-note,
.manual__preview-empty {
  margin: 0;
  color: var(--rc-faint);
  font-size: 12px;
  line-height: 1.55;
}

.manual__guarantee-note.is-fallback {
  color: var(--rc-accent-ink);
}

.manual__candidates {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.manual__avatar {
  width: 35px;
  height: 35px;
  border: 1px solid var(--rc-line);
  font-size: 13px;
}

.manual__candidate--more {
  align-self: center;
  padding: 4px;
  color: var(--rc-faint);
}

.manual__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--rc-line-soft);
}

.manual__skip {
  color: var(--rc-muted);
}

.manual__skip.is-confirm {
  border-color: color-mix(in srgb, var(--rc-red) 45%, var(--rc-line));
  color: var(--rc-red);
}

.manual__feedback {
  margin-left: auto;
  color: var(--rc-faint);
  font-size: 11px;
  line-height: 1.5;
  text-align: right;
  max-width: 46%;
}

.manual__feedback.is-error,
.manual__feedback-line.is-error {
  color: var(--rc-red);
}

.manual__feedback:empty {
  display: none;
}

.manual__waiting {
  display: flex;
  align-items: center;
  gap: 22px;
  flex-wrap: wrap;
  margin-top: 18px;
  padding: 20px 22px;
  border: 1px solid var(--rc-line);
  border-radius: var(--rc-r);
  background: var(--rc-paper-2);
  outline: none;
}

.manual__waiting:focus-visible {
  outline: 2px solid var(--rc-accent);
  outline-offset: 2px;
}

.manual__delivered {
  min-width: 74px;
  padding: 10px 14px;
}

.manual__delivered .rc-stamp__value {
  font-size: 24px;
}

.manual__chain {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 0;
  padding: 0;
  list-style: none;
}

.manual__chain-item {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 600;
}

.manual__chain-item + .manual__chain-item::before {
  content: '→';
  margin-right: 4px;
  color: var(--rc-faint);
  font-weight: 400;
}

.manual__chain-label {
  color: var(--rc-muted);
  font-weight: 400;
}

.manual__chain-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.manual__wait-note {
  flex-basis: 100%;
  margin: 0;
  color: var(--rc-accent-ink);
}

/* 等待执行：一条紧凑状态条，不再占用大面板。 */
.manual__compact {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  min-height: 56px;
  padding: 10px 16px;
  border: 1px solid color-mix(in srgb, var(--rc-green) 26%, var(--rc-line));
  border-radius: var(--rc-r);
  background: color-mix(in srgb, var(--rc-paper) 88%, var(--rc-paper-2));
}

html[data-mower-theme='dark'] .manual__compact {
  border-color: color-mix(in srgb, var(--rc-green) 30%, rgba(242, 239, 230, 0.18));
}

.manual__queued-status {
  --rc-pill-tone: var(--gp-accent-ink);
}

.manual__compact-slot {
  color: var(--rc-muted);
  white-space: nowrap;
}

.manual__compact-tags {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}

.manual__compact-label {
  color: var(--rc-faint);
  font-size: 11px;
}

.manual__compact-count {
  display: none;
  color: var(--rc-muted);
}

.manual__compact-state {
  color: var(--rc-ink-2);
  font-size: 12px;
  font-weight: 600;
}

.manual__compact-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.manual__compact-skip {
  color: var(--rc-muted);
}

.manual__compact-skip.is-confirm {
  border-color: color-mix(in srgb, var(--rc-red) 45%, var(--rc-line));
  color: var(--rc-red);
}

.manual__feedback-line {
  margin: 0;
  padding: 0 4px;
  color: var(--rc-faint);
}

@media (max-width: 900px) {
  .manual__panel {
    padding: 20px 18px;
  }

  .manual__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }

  .manual__feedback {
    max-width: 100%;
    margin-left: 0;
    text-align: left;
  }
}

@media (max-width: 720px) {
  .manual__title {
    font-size: 21px;
  }

  .manual__tags .manual__tag {
    padding: 10px 13px 10px 12px;
    font-size: 14px;
  }

  .manual__submit {
    flex: 1 0 auto;
  }

  .manual__compact {
    gap: 8px;
    padding: 10px 12px;
  }

  .manual__compact-label,
  .manual__compact-state,
  .manual__compact-tag {
    display: none;
  }

  .manual__compact-count {
    display: inline;
  }

  .manual__compact-actions {
    flex: 1 1 100%;
    margin-left: 0;
    justify-content: flex-end;
  }

  .manual__waiting {
    align-items: flex-start;
    gap: 16px;
  }
}
</style>
