<script setup>
/**
 * 保底与结果：出货 → 有保底记录 → 高于/低于保底的分层漏斗，
 * 加上无保底出四五星、疑似掉标签 与保底星级分布。分母都写在指标旁。
 */
import { computed } from 'vue'
import { number, percent, starColor } from './format'

const props = defineProps({
  outcomes: { type: Object, default: null },
  guarantees: { type: Object, default: null }
})

function integer(value) {
  return Number.isInteger(value) && value >= 0 ? value : null
}

function ratio(part, whole) {
  if (part === null || whole === null || whole <= 0) return 0
  return Math.min(1, Math.max(0, part / whole))
}

function countText(value) {
  return value === null ? '未记录' : number(value)
}

const results = computed(() => integer(props.outcomes?.results))
const expected = computed(() => integer(props.outcomes?.expected_known_results))
const paired = computed(() => integer(props.outcomes?.paired))
const above = computed(() => integer(props.outcomes?.above_guarantee))
const below = computed(() => integer(props.outcomes?.below_guarantee))
const fourToThree = computed(() => integer(props.outcomes?.four_plus_to_three))
const nonGuarantee = computed(() => integer(props.outcomes?.non_guarantee_samples))
const noGuaranteeFour = computed(() => integer(props.outcomes?.no_guarantee_four))
const noGuaranteeFive = computed(() => integer(props.outcomes?.no_guarantee_five))
const fourRate = computed(() => props.outcomes?.no_guarantee_four_rate ?? null)
const fiveRate = computed(() => props.outcomes?.no_guarantee_five_rate ?? null)
const suspectedDrop = computed(() => integer(props.outcomes?.suspected_drop_results))
const dropEligible = computed(() => integer(props.outcomes?.drop_eligible_results))
const dropUnknown = computed(() => integer(props.outcomes?.drop_unknown_results))
const dropRate = computed(() => props.outcomes?.suspected_drop_rate ?? null)

const hasResults = computed(() => (results.value ?? 0) > 0)
const pairRatio = computed(() => ratio(expected.value, results.value))
const aboveRatio = computed(() => ratio(above.value, expected.value))
const belowRatio = computed(() => ratio(below.value, expected.value))
const fourRatio = computed(() => ratio(noGuaranteeFour.value, nonGuarantee.value))
const fiveRatio = computed(() => ratio(noGuaranteeFive.value, nonGuarantee.value))
const dropRatio = computed(() => ratio(suspectedDrop.value, dropEligible.value))

const knownGroups = computed(() => integer(props.guarantees?.known_groups))
const unknownGroups = computed(() => integer(props.guarantees?.unknown_groups))
const fourPlus = computed(() => integer(props.guarantees?.four_plus_groups))
const fivePlus = computed(() => integer(props.guarantees?.five_plus_groups))
const starCounts = computed(() => {
  const source = props.guarantees?.star_counts
  if (!source || typeof source !== 'object') return []
  return [1, 2, 3, 4, 5, 6].map((stars) => {
    const count = integer(source[String(stars)])
    return { stars, count, tone: starColor(stars) }
  })
})
const hasDistribution = computed(
  () => starCounts.value.length > 0 && starCounts.value.some((row) => (row.count ?? 0) > 0)
)
const starMax = computed(() => Math.max(1, ...starCounts.value.map((row) => row.count ?? 0)))
const distributionLabel = computed(() =>
  starCounts.value.length
    ? '保底星级分布：' +
      starCounts.value.map((row) => row.stars + ' 星 ' + countText(row.count)).join('，')
    : '保底星级分布未记录'
)

function starHeight(row) {
  if (!hasDistribution.value) return '0%'
  return Math.round(((row.count ?? 0) / starMax.value) * 100) + '%'
}

function guaranteeNote() {
  if ((knownGroups.value ?? 0) < 1 || (fourPlus.value === null && fivePlus.value === null)) {
    return '未记录'
  }
  const four = fourPlus.value === null ? '未记录' : number(fourPlus.value)
  const five = fivePlus.value === null ? '未记录' : number(fivePlus.value)
  return four + ' 组四星以上 · ' + five + ' 组五星以上'
}
</script>

<template>
  <section
    class="rc-funnel rc-panel rc-rise"
    :style="{ '--rc-i': 3 }"
    aria-labelledby="rc-funnel-title"
  >
    <header class="rc-funnel__head">
      <div>
        <h3 id="rc-funnel-title" class="rc-funnel__title">保底与结果</h3>
      </div>
      <span class="rc-mono rc-funnel__scope">{{
        hasResults ? number(results) + ' 次出货' : '暂无出货样本'
      }}</span>
    </header>

    <template v-if="hasResults">
      <div class="rc-funnel__stages">
        <div class="rc-funnel__stage">
          <span class="rc-funnel__stage-label">已收取干员</span>
          <strong class="rc-funnel__stage-value rc-num">{{ number(results) }}</strong>
          <span class="rc-funnel__track" aria-hidden="true">
            <span class="rc-funnel__fill" style="width: 100%"></span>
          </span>
        </div>
        <div class="rc-funnel__stage">
          <span class="rc-funnel__stage-label">有保底记录</span>
          <strong
            class="rc-funnel__stage-value rc-num"
            :class="{ 'is-unknown': expected === null }"
          >
            {{ countText(expected) }}
          </strong>
          <span class="rc-funnel__track" aria-hidden="true">
            <span class="rc-funnel__fill" :style="{ width: percent(pairRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__stage-note">
            {{ expected === null ? '缺少保底组合记录' : '配对 ' + number(paired) + ' 次' }}
          </span>
        </div>
      </div>

      <div class="rc-funnel__split">
        <div class="rc-funnel__metric">
          <span class="rc-funnel__metric-label">高于所选保底</span>
          <strong class="rc-funnel__metric-value rc-num">{{
            expected ? number(above) : '未记录'
          }}</strong>
          <span class="rc-funnel__bar" aria-hidden="true">
            <span :style="{ width: percent(aboveRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__metric-note">
            {{ expected ? number(expected) + ' 次有保底记录' : '没有可配对的保底记录' }}
          </span>
        </div>
        <div class="rc-funnel__metric">
          <span class="rc-funnel__metric-label">低于所选保底</span>
          <strong class="rc-funnel__metric-value rc-num">{{
            expected ? number(below) : '未记录'
          }}</strong>
          <span class="rc-funnel__bar rc-funnel__bar--red" aria-hidden="true">
            <span :style="{ width: percent(belowRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__metric-note">
            {{
              expected ? '四星以上掉三星 ' + number(fourToThree) + ' 次' : '没有可配对的保底记录'
            }}
          </span>
        </div>
      </div>

      <div class="rc-funnel__extra">
        <div class="rc-funnel__metric">
          <span class="rc-funnel__metric-label">无保底出四星</span>
          <strong class="rc-funnel__metric-value rc-num">
            {{ nonGuarantee ? number(noGuaranteeFour) : '未记录' }}
          </strong>
          <span class="rc-funnel__bar" aria-hidden="true">
            <span :style="{ width: percent(fourRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__metric-note">
            {{
              nonGuarantee
                ? percent(fourRate) + ' · ' + number(nonGuarantee) + ' 次无四星以上保底'
                : '缺少无保底样本'
            }}
          </span>
        </div>
        <div class="rc-funnel__metric">
          <span class="rc-funnel__metric-label">无保底出五星</span>
          <strong class="rc-funnel__metric-value rc-num">
            {{ nonGuarantee ? number(noGuaranteeFive) : '未记录' }}
          </strong>
          <span class="rc-funnel__bar rc-funnel__bar--gold" aria-hidden="true">
            <span :style="{ width: percent(fiveRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__metric-note">
            {{
              nonGuarantee
                ? percent(fiveRate) + ' · ' + number(nonGuarantee) + ' 次无四星以上保底'
                : '缺少无保底样本'
            }}
          </span>
        </div>
        <div class="rc-funnel__metric">
          <span class="rc-funnel__metric-label">疑似掉标签</span>
          <strong class="rc-funnel__metric-value rc-num">
            {{ dropEligible ? number(suspectedDrop) : '未记录' }}
          </strong>
          <span class="rc-funnel__bar rc-funnel__bar--red" aria-hidden="true">
            <span :style="{ width: percent(dropRatio) }"></span>
          </span>
          <span class="rc-mono rc-funnel__metric-note">
            {{
              dropEligible
                ? percent(dropRate) +
                  ' · 可判断 ' +
                  number(dropEligible) +
                  ' 次' +
                  (dropUnknown ? ' · ' + number(dropUnknown) + ' 次仅保留结果记录' : '')
                : '没有可判断样本'
            }}
          </span>
        </div>
      </div>
    </template>

    <div v-else class="rc-empty rc-funnel__empty">
      <p class="rc-empty__title">还没有出货样本</p>
      <p class="rc-empty__copy">运行 Mower 后，出货与保底记录的对照会显示在这里。</p>
    </div>

    <div class="rc-funnel__distribution">
      <div class="rc-funnel__distribution-head">
        <h4 class="rc-funnel__distribution-title">保底分布</h4>
        <span class="rc-mono rc-funnel__distribution-note">{{ guaranteeNote() }}</span>
      </div>
      <div
        v-if="hasDistribution"
        class="rc-funnel__stars"
        role="img"
        :aria-label="distributionLabel"
      >
        <div
          v-for="row in starCounts"
          :key="row.stars"
          class="rc-funnel__star"
          :class="{ 'is-zero': (row.count ?? 0) === 0 }"
          :style="{ '--rc-star-tone': row.tone }"
        >
          <strong class="rc-funnel__star-count rc-num">{{
            row.count === null ? '—' : number(row.count)
          }}</strong>
          <span class="rc-funnel__star-bar"><i :style="{ height: starHeight(row) }"></i></span>
          <span class="rc-funnel__star-label">{{ row.stars }}★</span>
        </div>
      </div>
      <p v-else class="rc-mono rc-faint">还没有保底组合记录</p>
      <span v-if="unknownGroups" class="rc-mono rc-faint">
        另有 {{ number(unknownGroups) }} 组缺组合记录，缺记录不当作无保底
      </span>
    </div>

    <p class="rc-mono rc-funnel__caveat">
      保底为当时组合的最低星级；标签被划掉时结果可能更低。9:00 的高级资深干员与资深干员不会被划掉。
    </p>
  </section>
</template>

<style scoped>
.rc-funnel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 22px 18px;
}

.rc-funnel__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.rc-funnel__title {
  margin: 6px 0 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.rc-funnel__scope {
  color: var(--rc-faint);
}

.rc-funnel__stages {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rc-funnel__stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
  align-items: baseline;
}

.rc-funnel__stage-label {
  color: var(--rc-muted);
  font-size: 12px;
}

.rc-funnel__stage-value {
  justify-self: end;
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
}

.rc-funnel__stage-value.is-unknown {
  color: var(--rc-faint);
  font-size: 19px;
  font-weight: 600;
}

.rc-funnel__track {
  grid-column: 1 / -1;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.rc-funnel__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-ink-2);
  opacity: 0.82;
  transition: width 420ms var(--rc-ease);
}

.rc-funnel__stage-note {
  grid-column: 1 / -1;
  color: var(--rc-faint);
}

.rc-funnel__split,
.rc-funnel__extra {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.rc-funnel__extra {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 2px;
  padding-top: 14px;
  border-top: 1px solid var(--rc-line-soft);
}

.rc-funnel__metric {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 11px 12px 10px;
  border: 1px solid var(--rc-line-soft);
  border-radius: 11px;
  background: color-mix(in srgb, var(--rc-paper-2) 45%, var(--rc-paper));
}

.rc-funnel__metric-label {
  color: var(--rc-muted);
  font-size: 12px;
  white-space: nowrap;
}

.rc-funnel__metric-value {
  font-size: 25px;
  font-weight: 700;
  line-height: 1;
  overflow-wrap: anywhere;
}

.rc-funnel__bar {
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--rc-line-soft);
}

.rc-funnel__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-ink-2);
  opacity: 0.75;
  transition: width 420ms var(--rc-ease);
}

.rc-funnel__bar--gold > span {
  background: var(--rc-accent);
}

.rc-funnel__bar--red > span {
  background: var(--rc-red);
}

.rc-funnel__metric-note {
  color: var(--rc-faint);
  line-height: 1.5;
}

.rc-funnel__empty {
  margin: 0;
}

.rc-funnel__distribution {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 2px;
  padding-top: 14px;
  border-top: 1px solid var(--rc-line-soft);
}

.rc-funnel__distribution-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.rc-funnel__distribution-title {
  margin: 0;
  color: var(--rc-muted);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.rc-funnel__distribution-note {
  color: var(--rc-faint);
}

.rc-funnel__caveat {
  margin: 0;
  color: var(--rc-faint);
  font-size: 12px;
  line-height: 1.6;
}

.rc-funnel__stars {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  align-items: end;
  gap: 8px;
  height: 96px;
}

.rc-funnel__star {
  --rc-star-tone: var(--rc-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
}

.rc-funnel__star.is-zero {
  opacity: 0.55;
}

.rc-funnel__star-count {
  font-family: var(--rc-display);
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
}

.rc-funnel__star-bar {
  display: flex;
  align-items: flex-end;
  width: 100%;
  flex: 1;
  min-height: 18px;
  overflow: hidden;
  border-radius: 5px 5px 2px 2px;
  background: var(--rc-line-soft);
}

.rc-funnel__star-bar i {
  display: block;
  width: 100%;
  border-radius: inherit;
  background: var(--rc-star-tone);
  opacity: 0.9;
  transition: height 420ms var(--rc-ease);
}

.rc-funnel__star-label {
  color: var(--rc-faint);
  font-family: var(--rc-mono);
  font-size: 10px;
}

@media (max-width: 720px) {
  .rc-funnel {
    padding: 16px 16px 14px;
  }
  .rc-funnel__extra {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rc-funnel__stage-value {
    font-size: 28px;
  }
}
</style>
