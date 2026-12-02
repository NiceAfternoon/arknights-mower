<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { DASH, avatarUrl, countText, formatDuration, number, rateText, shortTime } from './format'
import { officeCurrent } from './office'
import { TAG_CATEGORIES, isRareTag, tagCategory } from './tags'

const props = defineProps({
  stats: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  scope: { type: String, default: '' }
})

const emit = defineEmits(['switch-view'])

function defaultTag(rows) {
  if (!Array.isArray(rows) || !rows.length) return null
  if (rows.some((row) => row?.tag === '高级资深干员')) return '高级资深干员'
  const sorted = rows
    .filter((row) => row?.tag)
    .toSorted((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.tag.localeCompare(b.tag, 'zh-CN'))
  return sorted[0]?.tag || null
}

const tagList = ref(null)
const detailHeading = ref(null)
const selectedTag = ref(defaultTag(props.stats?.tags || []))
const brokenImages = ref(new Set())

watch(
  () => props.stats?.tags,
  (rows) => {
    if (!Array.isArray(rows) || !rows.some((row) => row?.tag === selectedTag.value)) {
      selectedTag.value = defaultTag(rows)
    }
  }
)

const tags = computed(() => (Array.isArray(props.stats?.tags) ? props.stats.tags : []))
const rareRows = computed(() => (Array.isArray(props.stats?.rare) ? props.stats.rare : []))
const pairs = computed(() => (Array.isArray(props.stats?.pairs) ? props.stats.pairs : []))
const refresh = computed(() => props.stats?.refresh || {})
const office = computed(() => props.stats?.office || null)
const dailyDays = computed(() =>
  Array.isArray(props.stats?.daily?.days) ? props.stats.daily.days : []
)
const samples = computed(() => props.stats?.coverage?.complete_tag_groups ?? 0)
const officeRecorded = computed(() =>
  Boolean(office.value?.latest || office.value?.coverage?.observations)
)

const hasData = computed(
  () =>
    (props.stats?.coverage?.tag_groups ?? 0) > 0 ||
    tags.value.some((row) => (row?.count ?? 0) > 0) ||
    dailyDays.value.length > 0
)

const categorizedTags = computed(() => {
  return TAG_CATEGORIES.map((cat) => ({
    ...cat,
    rows: tags.value
      .filter((r) => r?.tag && tagCategory(r.tag) === cat.key)
      .toSorted((a, b) => (b.count || 0) - (a.count || 0) || a.tag.localeCompare(b.tag, 'zh-CN'))
      .map((r) => ({
        ...r,
        barWidth: r.count > 0 ? Math.min(100, (r.rate ?? 0) * 100) : 0
      }))
  })).filter((g) => g.rows.length > 0)
})

const currentTagDetail = computed(
  () => tags.value.find((row) => row?.tag === selectedTag.value) || null
)

const relatedPairs = computed(() => {
  const t = selectedTag.value
  if (!t) return []
  return pairs.value
    .filter((p) => Array.isArray(p?.tags) && p.tags.includes(t))
    .slice(0, 8)
    .map((p) => {
      const isLeft = p.tags[0] === t
      const partner = isLeft ? p.tags[1] : p.tags[0]
      const condRate = isLeft ? p.conditional_left_rate : p.conditional_right_rate
      return {
        partner,
        count: p.count,
        rate: p.rate,
        condRate
      }
    })
})

const dailyBars = computed(() => {
  const rows = dailyDays.value.slice(-45)
  if (!rows.length) return []
  const maxVal = Math.max(1, ...rows.map((d) => Math.max(d.starts || 0, d.results || 0)))
  return rows.map((d) => ({
    date: d.date,
    shortDate: typeof d.date === 'string' ? d.date.slice(5) : '',
    starts: d.starts || 0,
    results: d.results || 0,
    rare: (d.top || 0) + (d.senior || 0) + (d.robot || 0),
    startsHeight: ((d.starts || 0) / maxVal) * 100,
    resultsHeight: ((d.results || 0) / maxVal) * 100
  }))
})

const officeNowStatus = computed(() => officeCurrent(office.value?.latest))

function intervalText(val) {
  return typeof val === 'number' && Number.isFinite(val) ? `${val.toFixed(1)} 组` : DASH
}

function sinceLastText(val) {
  return Number.isInteger(val) && val >= 0 ? `${val} 组` : DASH
}

function markBroken(key) {
  if (!key || brokenImages.value.has(key)) return
  brokenImages.value = new Set([...brokenImages.value, key])
}

function initialOf(name) {
  return typeof name === 'string' && name ? name.slice(0, 1).toUpperCase() : '?'
}

function selectTag(tag, showDetails = false) {
  if (typeof tag === 'string' && tag && tags.value.some((row) => row?.tag === tag)) {
    selectedTag.value = tag
    if (showDetails && window.matchMedia('(max-width: 900px)').matches) {
      nextTick(() => detailHeading.value?.focus())
    }
  }
}

function returnToTags() {
  tagList.value?.querySelector('button[aria-pressed="true"]')?.focus()
}

function openRecords() {
  emit('switch-view', 'records')
}

defineExpose({
  selectedTag,
  currentTagDetail,
  relatedPairs,
  dailyBars,
  selectTag,
  openRecords
})
</script>

<template>
  <section class="ins" :aria-describedby="scope ? 'ins-scope' : null">
    <span v-if="scope" id="ins-scope" class="ins__sr">{{ scope }}</span>

    <div v-if="error" class="rc-error-strip" role="alert">{{ error }}</div>

    <div v-if="loading && !hasData" class="ins__skeleton" aria-hidden="true">
      <div class="rc-skeleton" style="height: 180px" />
      <div class="rc-skeleton" style="height: 320px" />
    </div>

    <div v-else-if="!loading && !error && !hasData && !officeRecorded" class="rc-empty rc-panel">
      <p class="rc-empty__title">还没有标签统计记录</p>
      <p class="rc-empty__copy">Mower 记录一组完整的公招标签后，就能统计各标签的出现次数。</p>
    </div>

    <div v-else-if="!loading && error && !hasData && !officeRecorded" class="rc-empty rc-panel">
      <p class="rc-empty__title">统计暂不可用</p>
      <p class="rc-empty__copy">可通过上方的刷新按钮重新读取标签统计。</p>
    </div>

    <template v-else>
      <div v-if="hasData" class="ins__browser rc-panel">
        <div ref="tagList" class="tag-matrix">
          <header class="ins__head">
            <h2 class="ins__title">标签出现频率</h2>
            <span class="rc-mono rc-muted">{{ number(samples) }} 组完整标签</span>
          </header>

          <div v-for="cat in categorizedTags" :key="cat.key" class="tag-cat">
            <h3 class="tag-cat__title">{{ cat.label }}</h3>
            <div class="tag-cat__list">
              <button
                v-for="row in cat.rows"
                :key="row.tag"
                type="button"
                class="tag-cell"
                :class="{ 'is-active': selectedTag === row.tag }"
                :aria-pressed="selectedTag === row.tag"
                @click="selectTag(row.tag, true)"
              >
                <div class="tag-cell__top">
                  <span class="tag-cell__name" :class="{ 'is-rare': isRareTag(row.tag) }">
                    {{ row.tag }}
                  </span>
                  <strong class="rc-num">{{ number(row.count) }}</strong>
                </div>
                <div class="tag-cell__bar" aria-hidden="true">
                  <i :style="{ width: `${row.barWidth}%` }" />
                </div>
                <span class="rc-mono tag-cell__rate">{{ rateText(row.rate) }}</span>
              </button>
            </div>
          </div>
        </div>

        <aside v-if="currentTagDetail" class="tag-inspector">
          <header class="ins__head">
            <div class="tag-inspector__head-left">
              <h3 ref="detailHeading" class="inspector-tag" tabindex="-1">
                {{ currentTagDetail.tag }}
              </h3>
              <button type="button" class="rc-link return-tags" @click="returnToTags">
                返回标签列表
              </button>
            </div>
            <button type="button" class="rc-link" @click="openRecords">查看观测记录</button>
          </header>

          <div class="inspector-kpis">
            <div class="inspector-kpi">
              <span>出现次数 / 占比</span>
              <strong class="rc-num">
                {{ countText(currentTagDetail.count) }} · {{ rateText(currentTagDetail.rate) }}
              </strong>
            </div>
            <div class="inspector-kpi">
              <span>选中后开招</span>
              <strong class="rc-num">{{ countText(currentTagDetail.selected_count) }}</strong>
            </div>
            <div class="inspector-kpi">
              <span>疑似掉标签比例</span>
              <strong class="rc-num">
                {{ rateText(currentTagDetail.suspected_drop_rate ?? null) }}
              </strong>
              <small class="rc-mono">
                {{ countText(currentTagDetail.suspected_dropped_count) }} /
                {{ countText(currentTagDetail.drop_exposures) }} 次可核验结果
              </small>
            </div>
            <div class="inspector-kpi">
              <span>首次观测 / 聘用后 / 刷新后</span>
              <strong class="rc-mono">
                {{ currentTagDetail.source_counts?.first_seen ?? 0 }} /
                {{ currentTagDetail.source_counts?.after_collection ?? 0 }} /
                {{ currentTagDetail.source_counts?.after_refresh ?? 0 }}
              </strong>
            </div>
          </div>

          <div v-if="Array.isArray(currentTagDetail.slots)" class="inspector-block">
            <h4 class="inspector-block__title">各公招位出现情况</h4>
            <div class="slot-rates">
              <div v-for="s in currentTagDetail.slots" :key="s.slot" class="slot-rate">
                <span class="rc-mono">{{ s.slot }} 号位</span>
                <strong class="rc-num">{{ countText(s.count) }}</strong>
                <span class="rc-mono rc-muted">{{ rateText(s.rate) }}</span>
              </div>
            </div>
          </div>

          <div class="inspector-block">
            <h4 class="inspector-block__title">同组出现的标签</h4>
            <ul v-if="relatedPairs.length" class="pair-list">
              <li v-for="pair in relatedPairs" :key="pair.partner" class="pair-row">
                <button type="button" class="rc-link" @click="selectTag(pair.partner)">
                  {{ pair.partner }}
                </button>
                <span class="rc-mono rc-muted">同组 {{ number(pair.count) }} 次</span>
                <strong
                  class="rc-mono pair-row__cond"
                  title="包含所选标签的样本中，同时出现该标签的比例"
                >
                  同出率 {{ rateText(pair.condRate) }}
                </strong>
              </li>
            </ul>
            <p v-else class="rc-muted" style="margin: 0; font-size: 12.5px">暂无同组标签样本</p>
          </div>
        </aside>
      </div>

      <section
        v-if="hasData && rareRows.length"
        class="rc-panel ins__card"
        aria-labelledby="ins-rare-title"
      >
        <h2 id="ins-rare-title" class="ins__title">稀有标签</h2>
        <div class="rare-grid">
          <article v-for="row in rareRows" :key="row.tag" class="rare-card">
            <header class="rare-card__head">
              <div class="rare-card__title-wrap">
                <strong class="rare-card__name">{{ row.tag }}</strong>
                <span class="rc-mono rare-card__rate">{{ rateText(row.rate) }}</span>
              </div>
              <strong class="rc-num rare-card__count">{{ countText(row.count) }}</strong>
            </header>

            <div class="rare-card__pity">
              <div>
                <span>距上次出现</span>
                <strong class="rc-mono">{{ sinceLastText(row.groups_since_last) }}</strong>
              </div>
              <div>
                <span>平均间隔</span>
                <strong class="rc-mono">{{ intervalText(row.average_interval) }}</strong>
              </div>
              <div>
                <span>最长未出现</span>
                <strong class="rc-mono">{{ sinceLastText(row.max_dry_groups) }}</strong>
              </div>
            </div>

            <div v-if="Array.isArray(row.records) && row.records.length" class="rare-card__recent">
              <div
                v-for="(rec, idx) in row.records.slice(0, 2)"
                :key="rec.tag_group_id || idx"
                class="rare-rec"
              >
                <span class="rc-mono">{{ rec.slot ? `${rec.slot}号位` : '' }}</span>
                <span class="rc-mono rc-muted">{{ shortTime(rec.observed_at) || '' }}</span>
                <span v-if="rec.result?.name" class="rare-rec__op">
                  <span class="rc-avatar rare-rec__avatar">
                    <img
                      v-if="!brokenImages.has('rare:' + rec.result.name)"
                      :src="avatarUrl(rec.result.name)"
                      alt=""
                      loading="lazy"
                      @error="markBroken('rare:' + rec.result.name)"
                    />
                    <span v-else class="rc-avatar__fallback">{{ initialOf(rec.result.name) }}</span>
                  </span>
                  <strong>{{ rec.result.name }}</strong>
                </span>
                <span
                  v-else-if="Array.isArray(rec.selected_tags) && rec.selected_tags.length"
                  class="rc-muted"
                >
                  选 {{ rec.selected_tags.join('＋') }}
                </span>
              </div>
            </div>
            <p v-else class="rare-card__empty">当前范围内没有这个标签的记录</p>
          </article>
        </div>
      </section>

      <div class="ins__bottom-grid">
        <section
          v-if="dailyBars.length"
          class="rc-panel ins__card"
          aria-labelledby="ins-daily-title"
        >
          <header class="ins__head">
            <div>
              <h2 id="ins-daily-title" class="ins__title">每日开招与聘用</h2>
              <p class="ins__sub">按北京时间统计，最多显示最近 45 天。</p>
            </div>
          </header>

          <div class="daily-key">
            <span><i class="daily-key__starts" />确认开招</span>
            <span><i class="daily-key__results" />识别聘用</span>
            <span><i class="daily-key__rare" />出现稀有标签</span>
          </div>
          <div class="daily-chart" role="img" aria-label="每日确认开招和识别聘用的次数">
            <div
              v-for="day in dailyBars"
              :key="day.date"
              class="daily-bar"
              :title="`${day.date}：开招 ${day.starts} 次，聘用 ${day.results} 人${day.rare ? `，稀有标签 ${day.rare} 次` : ''}`"
            >
              <div class="daily-bar__cols">
                <span class="daily-bar__starts" :style="{ height: `${day.startsHeight}%` }" />
                <span class="daily-bar__results" :style="{ height: `${day.resultsHeight}%` }" />
              </div>
              <i v-if="day.rare > 0" class="daily-bar__rare" />
              <small class="rc-mono daily-bar__date">{{ day.shortDate }}</small>
            </div>
          </div>
        </section>

        <section
          v-if="hasData || officeRecorded"
          class="rc-panel ins__card"
          aria-labelledby="ins-refresh-title"
        >
          <header class="ins__head">
            <div>
              <h2 id="ins-refresh-title" class="ins__title">标签刷新与恢复</h2>
              <p class="ins__sub">
                保底提升率只统计可比较刷新前后标签的记录。刷新次数由全部公招位共用。
              </p>
            </div>
          </header>

          <div class="inspector-kpis">
            <div class="inspector-kpi">
              <span>已确认刷新 / 保底提升率</span>
              <strong class="rc-num">
                {{ countText(refresh.confirmed) }} 次 ·
                {{ rateText(refresh.improved_rate ?? null) }}
              </strong>
              <small class="rc-mono">
                提升 {{ countText(refresh.improved) }} · 持平 {{ countText(refresh.equal) }} · 下降
                {{ countText(refresh.decreased) }}
              </small>
            </div>
            <div class="inspector-kpi">
              <span>刷新后四星以上保底率 / 高资次数</span>
              <strong class="rc-num">
                {{ rateText(refresh.four_plus_after_rate ?? null) }} /
                {{ countText(refresh.top_after) }} 次
              </strong>
            </div>
            <div class="inspector-kpi">
              <span>当前可用刷新次数</span>
              <strong class="rc-num">
                {{
                  officeNowStatus.available !== null
                    ? `${officeNowStatus.available} / ${officeNowStatus.capacity}`
                    : DASH
                }}
              </strong>
              <small class="rc-mono">下次恢复：{{ officeNowStatus.nextText }}</small>
            </div>
            <div class="inspector-kpi">
              <span>累计恢复 / 满额停留估算</span>
              <strong class="rc-num"> {{ countText(office?.recovered_count ?? null) }} 次 </strong>
              <small class="rc-mono">
                满额约
                {{
                  Number.isFinite(office?.estimated_full_seconds)
                    ? formatDuration(Math.round(office.estimated_full_seconds / 60))
                    : DASH
                }}
              </small>
            </div>
          </div>
        </section>
      </div>
    </template>
  </section>
</template>

<style scoped>
.ins {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.ins__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.ins__skeleton {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rare-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.rare-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 8px 0;
  border-top: 1px solid var(--rc-line);
}

.rare-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.rare-card__title-wrap {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.rare-card__name {
  font-size: 16px;
  font-weight: 650;
  color: var(--rc-ink);
}

.rare-card__rate {
  color: var(--rc-muted);
  font-weight: 700;
}

.rare-card__count {
  font-size: 19px;
  color: var(--rc-ink);
}

.rare-card__pity {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.rare-card__pity span {
  display: block;
  font-size: 12px;
  color: var(--rc-muted);
}

.rare-card__pity strong {
  font-size: 13px;
  color: var(--rc-ink-2);
}

.rare-card__recent {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.rare-rec {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
}

.rare-rec__op {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
}

.rare-rec__avatar {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  font-size: 10px;
}

.rare-card__empty {
  margin: 0;
  color: var(--rc-muted);
  font-size: 12px;
}

.ins__browser {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.85fr);
  overflow: hidden;
}

.tag-matrix {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
}

.tag-inspector {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-left: 1px solid var(--rc-line-soft);
}

.ins__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  flex-wrap: wrap;
}

.ins__title {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  color: var(--rc-ink);
}

.ins__sub {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--rc-muted);
}

.tag-cat {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.tag-cat__title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-muted);
}

.tag-cat__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr));
  gap: 2px 12px;
}

.tag-cell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 4px 8px;
  padding: 5px 7px;
  border: 1px solid transparent;
  border-radius: var(--rc-r-sm);
  background: transparent;
  color: var(--rc-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tag-cell:hover {
  border-color: var(--rc-accent);
}

.tag-cell.is-active {
  border-color: var(--rc-accent);
  background: var(--rc-accent-soft);
}

.tag-cell__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.tag-cell__name {
  font-size: 12.5px;
  font-weight: 600;
}

.tag-cell__name.is-rare {
  color: var(--rc-amber-ink);
}

.tag-cell__bar {
  grid-column: 1 / -1;
  grid-row: 2;
  height: 3px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  overflow: hidden;
}

.tag-cell__bar i {
  display: block;
  height: 100%;
  background: var(--rc-muted);
}

.tag-cell.is-active .tag-cell__bar i {
  background: var(--rc-accent);
}

.tag-cell__rate {
  min-width: 6ch;
  font-size: 12px;
  text-align: right;
  color: var(--rc-muted);
}

.return-tags {
  display: none;
}

.inspector-tag {
  margin: 0;
  font-size: 16px;
  color: var(--rc-ink);
}

.tag-inspector__head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.inspector-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.inspector-kpi {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 0;
  border-bottom: 1px solid var(--rc-line-soft);
}

.inspector-kpi span {
  font-size: 12px;
  color: var(--rc-muted);
}

.inspector-kpi strong {
  font-size: 15px;
  color: var(--rc-ink);
}

.inspector-kpi small {
  font-size: 10.5px;
  color: var(--rc-muted);
}

.inspector-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.inspector-block__title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-muted);
}

.slot-rates {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.slot-rate {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 0;
  border-block: 1px solid var(--rc-line-soft);
  text-align: center;
}

.pair-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pair-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--rc-line-soft);
}

.pair-row__cond {
  margin-left: auto;
  color: var(--rc-ink-2);
}

/* 底部每日走势与刷新 */
.ins__bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 16px;
}

.ins__card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  min-width: 0;
}

.daily-key,
.daily-key span {
  display: flex;
  align-items: center;
  gap: 5px;
}

.daily-key {
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--rc-muted);
}

.daily-key i {
  width: 8px;
  height: 8px;
}

.daily-key__starts {
  background: var(--rc-muted);
}

.daily-key__results {
  background: var(--rc-ink);
}

.daily-key__rare {
  border-radius: 50%;
  background: var(--rc-amber-ink);
}

.daily-chart {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  height: 156px;
  padding: 16px 8px 4px;
  border-radius: var(--rc-r);
  background: var(--rc-surface-2);
  overflow-x: auto;
}

.daily-bar {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  flex: 1 0 18px;
  height: 100%;
  justify-content: flex-end;
}

.daily-bar__rare {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--rc-amber-ink);
  position: absolute;
  top: -10px;
}

.daily-bar__cols {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  width: 100%;
  justify-content: center;
  flex: 1;
  min-height: 0;
}

.daily-bar__starts {
  width: 6px;
  border-radius: 2px 2px 0 0;
  background: var(--rc-muted);
}

.daily-bar__results {
  width: 6px;
  border-radius: 2px 2px 0 0;
  background: var(--rc-ink);
}

.daily-bar__date {
  font-size: 9.5px;
  color: var(--rc-muted);
  writing-mode: horizontal-tb;
}

@media (max-width: 900px) {
  .return-tags {
    display: inline-flex;
  }

  .ins__browser,
  .ins__bottom-grid {
    grid-template-columns: 1fr;
  }

  .tag-inspector {
    border-left: 0;
    border-top: 1px solid var(--rc-line-soft);
  }
}

@media (max-width: 640px) {
  .rare-grid {
    grid-template-columns: 1fr;
  }

  .tag-matrix,
  .tag-inspector,
  .ins__card {
    padding: 14px;
  }

  .inspector-kpis {
    grid-template-columns: 1fr;
  }
}
</style>
