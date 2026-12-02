<script setup>
import { computed, ref } from 'vue'
import { RECRUIT_POOL } from './calculator'
import { DASH, avatarUrl, countText } from './format'
import RecruitBaseStaffing from './RecruitBaseStaffing.vue'
import RecruitManualPanel from './RecruitManualPanel.vue'
import RecruitSlotBoard from './RecruitSlotBoard.vue'

const props = defineProps({
  overview: { type: Object, default: () => ({ slots: [] }) },
  stats: { type: Object, default: () => ({}) },
  manual: { type: Object, default: () => ({ items: [] }) },
  saving: { type: Boolean, default: false },
  choosingId: { type: Number, default: null },
  manualError: { type: String, default: '' },
  feedback: { type: Object, default: null },
  statsLoading: { type: Boolean, default: false },
  statsError: { type: String, default: '' }
})

const emit = defineEmits([
  'choose-manual',
  'cancel-manual',
  'switch-view',
  'open-pending',
  'open-calculator'
])

const brokenImages = ref(new Set())

const manualItems = computed(() => (Array.isArray(props.manual?.items) ? props.manual.items : []))
const poolRoster = computed(() => props.overview?.base?.pool_roster || {})

const statsReady = computed(() => typeof props.stats?.generated_at === 'number')
const summary = computed(() => props.stats?.summary || {})

const hasRecords = computed(() => {
  if (!statsReady.value) return false
  const coverage = props.stats?.coverage || {}
  return (
    (coverage.event_count || 0) > 0 ||
    (summary.value.tag_groups || 0) > 0 ||
    (Array.isArray(props.stats?.operators) && props.stats.operators.length > 0)
  )
})

function metricText(value) {
  return hasRecords.value ? countText(value) : DASH
}

const topOperators = computed(() => {
  const rows = Array.isArray(props.stats?.operators) ? props.stats.operators : []
  return [...rows]
    .sort(
      (a, b) =>
        (b.count || 0) - (a.count || 0) ||
        (b.stars || 0) - (a.stars || 0) ||
        String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN')
    )
    .slice(0, 3)
    .map((row) => ({
      key: row.char_id || row.name,
      name: typeof row.name === 'string' ? row.name : '未知干员',
      count: typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : null
    }))
})

const robotRoster = computed(() => {
  const current = props.stats?.current_potential
  if (current?.available && Array.isArray(current.robots) && current.robots.length) {
    return current.robots.slice(0, 8).map((r) => ({
      charId: r.char_id || r.name,
      name: r.name,
      owned: r.owned,
      potential: Number.isInteger(r.potential) ? r.potential : null
    }))
  }
  const robotsFromPool = RECRUIT_POOL.filter((op) => op.tags.includes('支援机械'))
  return robotsFromPool.map((op) => {
    const rosterEntry = poolRoster.value?.[op.charId]
    return {
      charId: op.charId,
      name: op.name,
      owned: typeof rosterEntry?.owned === 'boolean' ? rosterEntry.owned : null,
      potential: Number.isInteger(rosterEntry?.potential) ? rosterEntry.potential : null
    }
  })
})

const robotSummaryText = computed(() => {
  const known = robotRoster.value.filter((r) => typeof r.owned === 'boolean')
  if (!known.length) return '同步森空岛后显示潜能进度'
  const owned = known.filter((r) => r.owned).length
  const full = known.filter((r) => r.potential === 6).length
  return `已持有 ${owned}/${robotRoster.value.length} · 满潜 ${full}`
})

function robotStateLabel(robot) {
  if (robot.owned === false) return '未持有'
  if (robot.potential === 6) return '满潜'
  if (Number.isInteger(robot.potential)) return `${robot.potential}潜`
  return '待同步'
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

function switchToResults() {
  emit('switch-view', 'results')
}
</script>

<template>
  <div class="ov">
    <section class="summary rc-panel" aria-labelledby="recruit-haul-heading">
      <div class="summary__totals">
        <h2 id="recruit-haul-heading">累计聘用</h2>
        <p class="summary__total">
          <strong class="rc-num">{{ metricText(summary.results) }}</strong>
          <span v-if="hasRecords">次</span>
        </p>
        <dl class="summary__metrics">
          <div>
            <dt>已确认开招</dt>
            <dd>{{ metricText(summary.starts) }}<small v-if="hasRecords">次</small></dd>
          </div>
          <div>
            <dt>高级资深干员标签</dt>
            <dd>{{ metricText(summary.top) }}<small v-if="hasRecords">组</small></dd>
          </div>
          <div>
            <dt>资深干员标签</dt>
            <dd>{{ metricText(summary.senior) }}<small v-if="hasRecords">组</small></dd>
          </div>
        </dl>
      </div>

      <div class="summary__ranking">
        <div class="ov__head">
          <h2>聘用次数排行</h2>
          <button type="button" class="rc-link" @click="switchToResults">查看招募结果 →</button>
        </div>
        <ol v-if="topOperators.length" class="rank-list">
          <li v-for="op in topOperators" :key="op.key">
            <span class="rc-avatar rank-list__avatar">
              <img
                v-if="!imageBroken('haul:' + op.name)"
                :src="avatarUrl(op.name)"
                alt=""
                @error="markBroken('haul:' + op.name)"
              />
              <span v-else>{{ initialOf(op.name) }}</span>
            </span>
            <span class="rank-list__name">{{ op.name }}</span>
            <span class="rank-list__track" aria-hidden="true">
              <i
                :style="{
                  width:
                    (topOperators[0].count > 0 ? (100 * op.count) / topOperators[0].count : 0) + '%'
                }"
              />
            </span>
            <span class="rank-list__count">{{ countText(op.count) }} 次</span>
          </li>
        </ol>
        <p v-else class="summary__empty">
          {{
            !statsReady && statsLoading
              ? '正在读取招募记录…'
              : !statsReady && statsError
                ? '暂时无法读取招募记录'
                : '暂无聘用记录。Mower 识别到聘用结果后，会在这里显示干员和次数。'
          }}
        </p>
      </div>
    </section>

    <section class="ov__slots" aria-labelledby="recruit-slots-heading">
      <header class="ov__head">
        <h2 id="recruit-slots-heading">公招位状态</h2>
        <button type="button" class="rc-link" @click="emit('open-calculator', [])">
          公招计算器 →
        </button>
      </header>
      <RecruitSlotBoard
        :slots="overview?.slots || []"
        :manual-items="manualItems"
        :pool-roster="poolRoster"
        @open-pending="emit('open-pending', $event)"
        @simulate-tags="emit('open-calculator', $event.tags)"
      />
    </section>

    <div v-if="manualItems.length || feedback" id="recruit-manual-workspace">
      <RecruitManualPanel
        :items="manualItems"
        :pool-roster="poolRoster"
        :saving="saving"
        :choosing-id="choosingId"
        :error="manualError"
        :feedback="feedback"
        @choose="emit('choose-manual', $event)"
        @cancel="emit('cancel-manual', $event)"
      />
    </div>

    <div class="ov__details rc-panel">
      <RecruitBaseStaffing :base="overview?.base" :office="stats?.office" />
      <details class="rc-disclosure">
        <summary>
          <span>支援机械潜能</span>
          <small>{{ robotSummaryText }}</small>
        </summary>
        <ul class="robot-list">
          <li v-for="robot in robotRoster" :key="robot.charId">
            <span class="rc-avatar">
              <img
                v-if="!imageBroken('robot:' + robot.name)"
                :src="avatarUrl(robot.name)"
                alt=""
                loading="lazy"
                @error="markBroken('robot:' + robot.name)"
              />
              <span v-else>{{ initialOf(robot.name) }}</span>
            </span>
            {{ robot.name }}
            <span class="robot-list__state">{{ robotStateLabel(robot) }}</span>
          </li>
        </ul>
      </details>
    </div>
  </div>
</template>

<style scoped>
.ov {
  container: recruit-overview / inline-size;
  display: grid;
  gap: clamp(20px, 2vw, 24px);
  min-width: 0;
}
.ov__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.ov h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
}
.summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  padding: 24px 28px;
  gap: 24px 36px;
}
.summary__totals {
  display: flex;
  flex-direction: column;
  align-items: start;
}
.summary__total {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 8px 0 18px;
  color: var(--rc-muted);
}
.summary__total strong {
  font-size: clamp(44px, 4vw, 60px);
  font-weight: 600;
  color: var(--rc-ink);
}
.summary__metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
  margin: auto 0 0;
}
.summary__metrics dt {
  font-size: 12px;
  color: var(--rc-muted);
}
.summary__metrics dd {
  margin: 2px 0 0;
  font-size: 19px;
  font-weight: 600;
}
.summary__metrics small {
  margin-left: 4px;
  color: var(--rc-muted);
  font-size: 12px;
  font-weight: 400;
}
.summary__ranking {
  padding-left: 32px;
  border-left: 1px solid var(--rc-line);
}
.summary__ranking h2 {
  font-size: 15px;
}
.rank-list,
.robot-list {
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
}
.rank-list {
  display: grid;
  grid-template-columns: 30px fit-content(32%) minmax(12px, 1fr) max-content;
  gap: 9px 10px;
}
.rank-list li {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  gap: 10px;
}
.rank-list__avatar {
  width: 30px;
  height: 30px;
}
.rank-list__name {
  overflow-wrap: anywhere;
  font-weight: 550;
}
.rank-list__count {
  text-align: right;
  min-width: 4ch;
}
.rank-list__track {
  height: 5px;
  min-width: 12px;
  border-radius: 4px;
  background: var(--rc-surface-2);
}
.rank-list__track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: color-mix(in srgb, var(--rc-accent) 66%, var(--rc-surface));
}
.summary__empty {
  margin: 20px 0 0;
  color: var(--rc-muted);
}
.ov__slots {
  min-width: 0;
}
.ov__slots > header {
  margin: 0 0 12px;
}
.robot-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(205px, 1fr));
  gap: 12px 24px;
  margin: 0;
  padding: 6px 20px 20px;
}
.robot-list li {
  display: flex;
  align-items: center;
  gap: 10px;
}
.robot-list .rc-avatar {
  width: 32px;
  height: 32px;
}
.robot-list__state {
  margin-left: auto;
  color: var(--rc-muted);
}
@container recruit-overview (max-width: 820px) {
  .summary {
    gap: 16px;
    padding: 18px;
  }
  .summary__ranking {
    padding-left: 16px;
  }
  .summary__metrics {
    column-gap: 16px;
  }
}
@container recruit-overview (max-width: 640px) {
  .summary {
    grid-template-columns: minmax(0, 1fr);
  }
  .summary__totals {
    align-items: stretch;
  }
  .summary__total {
    margin: 4px 0 10px;
  }
  .summary__metrics {
    justify-content: space-between;
  }
  .summary__ranking {
    padding: 14px 0 0;
    border-left: 0;
    border-top: 1px solid var(--rc-line);
  }
  .rank-list {
    gap: 6px;
  }
}
</style>
