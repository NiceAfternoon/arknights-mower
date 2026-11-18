<script setup>
/**
 * 标签统计视图：稀有标签概览、标签分布与详情、每日统计、刷新结果。
 * 视图只读；本地保存当前选中的 tag，默认展示高资或出现最多的 tag。
 */
import { computed, nextTick, ref, watch } from 'vue'
import RareSpotlight from './RareSpotlight.vue'
import TagField from './TagField.vue'
import TagDetail from './TagDetail.vue'
import DailyPulse from './DailyPulse.vue'
import RefreshPanel from './RefreshPanel.vue'
import OfficeRefresh from './OfficeRefresh.vue'
import RecruitStatisticsDetails from './RecruitStatisticsDetails.vue'

const props = defineProps({
  stats: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  theme: { type: String, default: 'light' },
  scope: { type: String, default: '' }
})

const emit = defineEmits(['switch-view'])

/** 默认选中优先「高级资深干员」，否则出现次数最多的 tag。 */
function defaultTag(rows) {
  if (!Array.isArray(rows) || !rows.length) return null
  if (rows.some((row) => row && row.tag === '高级资深干员')) return '高级资深干员'
  const ranked = rows
    .filter((row) => row && row.tag)
    .toSorted(
      (left, right) =>
        (right.count ?? -1) - (left.count ?? -1) || left.tag.localeCompare(right.tag, 'zh-CN')
    )
  return ranked[0]?.tag || null
}

const selectedTag = ref(defaultTag(props.stats?.tags || []))
const tagBrowser = ref(null)
const tagDetails = ref(null)

watch(
  () => props.stats?.tags,
  (rows) => {
    if (!Array.isArray(rows) || !rows.some((row) => row?.tag === selectedTag.value)) {
      selectedTag.value = defaultTag(rows)
    }
  }
)

const tags = computed(() => props.stats?.tags || [])
const rare = computed(() => props.stats?.rare || [])
const pairs = computed(() => props.stats?.pairs || [])
const daily = computed(
  () => props.stats?.daily || { timezone: 'Asia/Shanghai', days: [], truncated: false }
)
const refresh = computed(() => props.stats?.refresh || {})
const office = computed(() => props.stats?.office || null)
const officeRecorded = computed(() =>
  Boolean(office.value?.latest || office.value?.coverage?.observations)
)
const samples = computed(() => props.stats?.coverage?.complete_tag_groups ?? 0)
const hasData = computed(
  () =>
    (props.stats?.coverage?.tag_groups ?? 0) > 0 ||
    tags.value.some((row) => (row?.count ?? 0) > 0) ||
    (daily.value.days?.length ?? 0) > 0
)
const showSkeleton = computed(() => props.loading && !hasData.value)
const showEmpty = computed(() => !props.loading && !props.error && !hasData.value)

function selectTag(tag) {
  if (!tag || tag === selectedTag.value) return
  selectedTag.value = tag
}

async function openTagDetails(tag) {
  selectTag(tag)
  if (typeof window === 'undefined' || !window.matchMedia('(max-width: 960px)').matches) return
  await nextTick()
  tagDetails.value?.scrollIntoView({ block: 'start' })
  tagDetails.value?.focus({ preventScroll: true })
}

function returnToTags() {
  tagBrowser.value?.scrollIntoView({ block: 'start' })
  tagBrowser.value
    ?.querySelector('.tag-field__chip[aria-pressed="true"]')
    ?.focus({ preventScroll: true })
}

function openRecords() {
  emit('switch-view', 'records')
}
</script>

<template>
  <div class="recruit-insights">
    <section
      class="rc-section"
      aria-labelledby="recruit-insights-heading"
      :aria-describedby="scope ? 'recruit-insights-scope' : null"
    >
      <h2 id="recruit-insights-heading" class="recruit-insights__sr">标签统计</h2>
      <span v-if="scope" id="recruit-insights-scope" class="recruit-insights__sr">{{ scope }}</span>

      <div v-if="error" class="rc-error-strip" role="alert">{{ error }}</div>

      <div v-if="showSkeleton" class="recruit-insights__skeleton" aria-hidden="true">
        <div class="rc-skeleton recruit-insights__skeleton-rare" />
        <div class="recruit-insights__grid">
          <div class="rc-skeleton recruit-insights__skeleton-panel" />
          <div class="rc-skeleton recruit-insights__skeleton-panel" />
        </div>
      </div>

      <div v-else-if="showEmpty" class="rc-empty">
        <p class="rc-empty__title">还没有标签记录</p>
        <p class="rc-empty__copy">运行 Mower 后，标签出现和刷新结果会记录在这里。</p>
      </div>

      <template v-else-if="hasData">
        <RareSpotlight :rare="rare" :samples="samples" @show-all="openRecords" />

        <div ref="tagBrowser" class="rc-panel recruit-insights__grid recruit-insights__browser">
          <TagField
            :tags="tags"
            :selected="selectedTag"
            :samples="samples"
            :show-samples="false"
            @select="openTagDetails"
          />
          <div ref="tagDetails" class="recruit-insights__details" tabindex="-1">
            <button type="button" class="rc-link recruit-insights__back" @click="returnToTags">
              返回标签列表
            </button>
            <TagDetail :tag="selectedTag" :tags="tags" :pairs="pairs" />
          </div>
        </div>

        <RecruitStatisticsDetails v-slot="{ expanded }" title="按日查看招募走势">
          <DailyPulse :daily="daily" :theme="theme" :show-chart="expanded" />
        </RecruitStatisticsDetails>
      </template>

      <div v-else class="rc-empty">
        <p class="rc-empty__title">统计暂不可用</p>
        <p class="rc-empty__copy">可在上方工具栏重新刷新统计。</p>
      </div>

      <RecruitStatisticsDetails
        v-if="hasData || officeRecorded"
        title="标签刷新与恢复"
        :open="officeRecorded && !hasData"
      >
        <div class="recruit-insights__grid">
          <RefreshPanel :refresh="refresh" />
          <OfficeRefresh :office="office" :filters="stats.filters" />
        </div>
      </RecruitStatisticsDetails>
    </section>
  </div>
</template>

<style scoped>
.recruit-insights {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.recruit-insights__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.recruit-insights__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 14px;
  align-items: stretch;
}

.recruit-insights__browser {
  gap: 0;
}

.recruit-insights__browser :deep(.tag-field),
.recruit-insights__browser :deep(.tag-detail) {
  border: 0;
  border-radius: 0;
  background: none;
}

.recruit-insights__details {
  border-left: 1px solid var(--rc-line-soft);
  min-width: 0;
}

.recruit-insights__back {
  display: none;
}

.recruit-insights__skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.recruit-insights__skeleton-rare {
  height: 160px;
  border-radius: var(--rc-r-lg);
}

.recruit-insights__skeleton-panel {
  height: 320px;
  border-radius: var(--rc-r-lg);
}

@media (max-width: 960px) {
  .recruit-insights__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .recruit-insights__details {
    border-top: 1px solid var(--rc-line-soft);
    border-left: 0;
  }

  .recruit-insights__back {
    display: inline-flex;
    margin: 14px 18px 0;
  }
}
</style>
