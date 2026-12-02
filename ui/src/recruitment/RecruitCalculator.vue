<script setup>
import { computed, ref, watch } from 'vue'
import {
  POOL_TAG_GROUPS,
  PRTS_LOCK_PRESETS,
  PRTS_MECHANICS,
  calculateRecruitCombinations
} from './calculator'
import { starColor, starsText } from './format'

const MAX_SELECTED = 6

const props = defineProps({
  initialTags: { type: Array, default: () => [] },
  slots: { type: Array, default: () => [] },
  poolRoster: { type: Object, default: () => ({}) }
})

const selectedTags = ref([])
const filterMode = ref('all') // 'all' | 'lock' | 'unowned'
const brokenImages = ref(new Set())

function applyTags(tags) {
  const clean = [
    ...new Set(
      (Array.isArray(tags) ? tags : [])
        .map((t) => (typeof t === 'string' ? t : t?.tag))
        .filter((t) => typeof t === 'string' && t)
    )
  ].slice(0, MAX_SELECTED)
  selectedTags.value = clean
}

watch(
  () => props.initialTags,
  (next) => {
    if (Array.isArray(next) && next.length > 0) {
      applyTags(next)
    } else if (selectedTags.value.length === 0) {
      applyTags(PRTS_LOCK_PRESETS[1].tags)
    }
  },
  { immediate: true }
)

const slotImports = computed(() =>
  (props.slots || [])
    .map((row) => {
      const tags = Array.isArray(row?.tags)
        ? row.tags
            .map((t) => (typeof t === 'string' ? t : t?.tag))
            .filter((t) => typeof t === 'string' && t)
        : []
      return { slot: row?.slot, state: row?.state, tags }
    })
    .filter((item) => Number.isInteger(item.slot) && item.tags.length > 0)
)

const rosterKnown = computed(() => Object.keys(props.poolRoster || {}).length > 0)

const allCombinations = computed(() =>
  calculateRecruitCombinations(selectedTags.value, props.poolRoster)
)

const filteredCombinations = computed(() => {
  if (filterMode.value === 'lock') {
    return allCombinations.value.filter(
      (row) => row.guaranteedStars >= 4 || row.guaranteedStars === 1
    )
  }
  if (filterMode.value === 'unowned') {
    return allCombinations.value.filter((row) => row.unownedCount > 0)
  }
  return allCombinations.value
})

function toggleTag(tag) {
  if (selectedTags.value.includes(tag)) {
    selectedTags.value = selectedTags.value.filter((item) => item !== tag)
    return
  }
  if (selectedTags.value.length >= MAX_SELECTED) return
  selectedTags.value = [...selectedTags.value, tag]
}

function clearTags() {
  selectedTags.value = []
}

function isTagDisabled(tag) {
  return !selectedTags.value.includes(tag) && selectedTags.value.length >= MAX_SELECTED
}

function imageBroken(key) {
  return brokenImages.value.has(key)
}

function markBroken(key) {
  if (!key || brokenImages.value.has(key)) return
  brokenImages.value = new Set([...brokenImages.value, key])
}

function initialOf(name) {
  return typeof name === 'string' && name ? name.slice(0, 1).toUpperCase() : '?'
}

defineExpose({
  selectedTags,
  filterMode,
  allCombinations,
  filteredCombinations,
  toggleTag,
  applyTags,
  clearTags
})
</script>

<template>
  <div class="calc">
    <section class="calc__selector rc-panel" aria-labelledby="recruit-calc-heading">
      <header class="calc__head">
        <h2 id="recruit-calc-heading" class="calc__title">PRTS 公招词条计算器</h2>

        <div class="calc__head-actions">
          <span class="rc-mono calc__counter"
            >已选 {{ selectedTags.length }} / {{ MAX_SELECTED }}</span
          >
          <button
            type="button"
            class="rc-btn rc-btn--sm"
            :disabled="selectedTags.length === 0"
            @click="clearTags"
          >
            清空词条
          </button>
        </div>
      </header>

      <div v-if="slotImports.length" class="calc__quick-row">
        <span class="calc__quick-label">载入公招位标签</span>
        <button
          v-for="item in slotImports"
          :key="item.slot"
          type="button"
          class="rc-btn rc-btn--sm"
          :title="item.tags.join('、')"
          @click="applyTags(item.tags)"
        >
          {{ item.slot }} 号位
        </button>
      </div>

      <details class="calc__presets">
        <summary>预设组合</summary>
        <div class="calc__quick-row">
          <button
            v-for="preset in PRTS_LOCK_PRESETS"
            :key="preset.id"
            type="button"
            class="rc-btn rc-btn--sm"
            :title="preset.summary"
            @click="applyTags(preset.tags)"
          >
            {{ preset.label }}
          </button>
        </div>
      </details>

      <div class="calc__categories">
        <div v-for="group in POOL_TAG_GROUPS" :key="group.key" class="calc__cat">
          <span class="calc__cat-label">{{ group.label }}</span>
          <div class="calc__cat-tags" role="group" :aria-label="group.label + '词条'">
            <button
              v-for="tag in group.tags"
              :key="tag"
              type="button"
              class="rc-tag calc__tag"
              :class="{ 'is-selected': selectedTags.includes(tag) }"
              :aria-pressed="selectedTags.includes(tag)"
              :disabled="isTagDisabled(tag)"
              @click="toggleTag(tag)"
            >
              {{ tag }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- 推演结果列表 -->
    <section class="calc__results rc-panel" aria-labelledby="recruit-calc-results-title">
      <header class="calc__results-head">
        <div class="calc__results-title-wrap">
          <h3 id="recruit-calc-results-title" class="calc__results-title">组合推演结果</h3>
          <span class="rc-mono rc-muted">
            共 {{ filteredCombinations.length }} 种有效方案
            <template v-if="rosterKnown"> · 已关联森空岛持有与潜能</template>
          </span>
        </div>

        <div class="rc-segment" role="group" aria-label="组合筛选">
          <button type="button" :aria-pressed="filterMode === 'all'" @click="filterMode = 'all'">
            全部方案
          </button>
          <button type="button" :aria-pressed="filterMode === 'lock'" @click="filterMode = 'lock'">
            仅 4★+ 与小车
          </button>
          <button
            v-if="rosterKnown"
            type="button"
            :aria-pressed="filterMode === 'unowned'"
            @click="filterMode = 'unowned'"
          >
            含未持有干员
          </button>
        </div>
      </header>

      <div v-if="!selectedTags.length" class="rc-empty">
        <p class="rc-empty__title">请在上方点选 1 至 6 个公招词条</p>
      </div>

      <div v-else-if="!filteredCombinations.length" class="rc-empty">
        <p class="rc-empty__title">当前筛选条件下无匹配方案</p>
        <div class="rc-empty__actions">
          <button type="button" class="rc-btn rc-btn--sm" @click="filterMode = 'all'">
            查看全部方案
          </button>
        </div>
      </div>

      <ol v-else class="combo-list">
        <li
          v-for="combo in filteredCombinations"
          :key="combo.key"
          class="combo-row"
          :style="{ '--combo-tone': starColor(combo.guaranteedStars) }"
        >
          <div class="combo-row__meta">
            <div class="combo-row__badges">
              <span class="combo-row__guarantee">{{ combo.guaranteeLabel }}</span>
              <span
                class="rc-mono combo-row__duration"
                :class="{ 'is-robot': combo.mode === '3h50' }"
              >
                时长 {{ combo.durationLabel }}
              </span>
            </div>

            <div class="combo-row__tags">
              <span v-for="tag in combo.tags" :key="tag" class="rc-tag rc-tag--sm">
                {{ tag }}
              </span>
            </div>

            <p class="combo-row__advice">{{ combo.advice }}</p>
          </div>

          <div class="combo-row__pool">
            <article
              v-for="cand in combo.candidates"
              :key="cand.charId"
              class="pool-op"
              :class="{ 'is-upside': cand.upside }"
            >
              <span
                class="rc-avatar pool-op__avatar"
                :style="{ borderColor: starColor(cand.stars) }"
              >
                <img
                  v-if="!imageBroken('pool:' + cand.name)"
                  :src="cand.avatar"
                  :alt="cand.name"
                  loading="lazy"
                  @error="markBroken('pool:' + cand.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(cand.name) }}</span>
              </span>
              <div class="pool-op__info">
                <strong class="pool-op__name">{{ cand.name }}</strong>
                <div class="pool-op__sub">
                  <span :style="{ color: starColor(cand.stars) }">{{ starsText(cand.stars) }}</span>
                  <em v-if="cand.unowned" class="pool-op__flag is-new">未持有</em>
                  <em v-else-if="cand.fullPotential" class="pool-op__flag is-max">满潜</em>
                  <em v-else-if="cand.potential" class="pool-op__flag">{{ cand.potential }}潜</em>
                </div>
              </div>
            </article>
          </div>
        </li>
      </ol>
    </section>

    <details class="calc__wiki rc-panel">
      <summary>公开招募机制速查</summary>
      <div class="wiki-grid">
        <article v-for="rule in PRTS_MECHANICS" :key="rule.title" class="wiki-card">
          <strong>{{ rule.title }}</strong>
          <p>{{ rule.body }}</p>
        </article>
      </div>
      <a
        class="rc-link"
        href="https://prts.wiki/w/%E5%85%AC%E6%8B%9B%E8%AE%A1%E7%AE%97"
        target="_blank"
        rel="noopener noreferrer"
        >PRTS 公招计算 ↗</a
      >
    </details>
  </div>
</template>

<style scoped>
.calc {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.calc__selector,
.calc__results {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
}

.calc__head,
.calc__results-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  flex-wrap: wrap;
}

.calc__title {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
  color: var(--rc-ink);
}

.calc__head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.calc__counter {
  color: var(--rc-accent-ink);
  font-weight: 700;
}

.calc__quick-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.calc__quick-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-muted);
}

.calc__presets {
  align-self: start;
}

.calc__presets summary,
.calc__wiki summary {
  color: var(--rc-ink-2);
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
}

.calc__presets[open] summary {
  margin-bottom: 8px;
}

.calc__tag {
  border-left-width: 1px;
}

/* 四分类标签矩阵 */
.calc__categories {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.calc__cat {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
}

.calc__cat-label {
  padding-top: 6px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--rc-muted);
}

.calc__cat-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 结果列表 */
.calc__results-title-wrap {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.calc__results-title {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  color: var(--rc-ink);
}

.combo-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.combo-row {
  --combo-tone: var(--rc-muted);
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid var(--rc-line);
  align-items: start;
}

.combo-row__meta {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.combo-row__badges {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.combo-row__guarantee {
  padding: 2px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--combo-tone) 15%, var(--rc-surface));
  color: color-mix(in srgb, var(--combo-tone) 90%, var(--rc-ink));
  font-size: 12px;
  font-weight: 800;
}

.combo-row__duration {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--rc-surface);
  color: var(--rc-ink-2);
  font-weight: 700;
}

.combo-row__duration.is-robot {
  background: color-mix(in srgb, var(--rc-star-1) 16%, var(--rc-surface));
  color: var(--rc-star-1);
}

.combo-row__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.combo-row__advice {
  margin: 0;
  font-size: 12px;
  color: var(--rc-muted);
  line-height: 1.45;
}

.combo-row__pool {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pool-op {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px 4px 0;
}

.pool-op.is-upside {
  opacity: 0.86;
}

.pool-op__avatar {
  width: 32px;
  height: 32px;
  border-width: 1.5px;
  border-radius: 6px;
  font-size: 12px;
}

.pool-op__info {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.pool-op__name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--rc-ink);
}

.pool-op__sub {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
}

.pool-op__flag {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--rc-surface-2);
  color: var(--rc-muted);
  font-style: normal;
  font-weight: 700;
}

.pool-op__flag.is-new {
  background: var(--rc-star-6);
  color: #ffffff;
}

.pool-op__flag.is-max {
  background: var(--rc-green-soft);
  color: var(--rc-green-ink);
}

.calc__wiki {
  padding: 14px 20px;
}

.wiki-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  margin: 14px 0;
}

.wiki-card strong {
  color: var(--rc-ink);
  font-size: 13px;
}

.wiki-card p {
  margin: 4px 0 0;
  color: var(--rc-muted);
  font-size: 13px;
  line-height: 1.55;
}

@media (max-width: 900px) {
  .combo-row,
  .wiki-grid {
    grid-template-columns: 1fr;
  }

  .calc__cat {
    grid-template-columns: 1fr;
    gap: 5px;
  }
}
</style>
