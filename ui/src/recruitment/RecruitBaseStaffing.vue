<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { routerKey } from 'vue-router'
import { evaluateRecruitmentBase } from './baseStaffing'
import { number } from './format'
import { officeCurrent } from './office'

const props = defineProps({
  base: { type: Object, default: null },
  office: { type: Object, default: null }
})

const router = inject(routerKey, null)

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

const officeStatus = computed(() => officeCurrent(props.office?.latest, now.value))
const state = computed(() => evaluateRecruitmentBase(props.base, officeStatus.value))

const chargePips = computed(() => {
  const cap = officeStatus.value.capacity || 3
  const avail = officeStatus.value.available
  return Array.from({ length: cap }, (_, index) => {
    const filled = typeof avail === 'number' && index < avail
    const charging =
      typeof avail === 'number' &&
      index === avail &&
      !officeStatus.value.full &&
      state.value.officeOccupied
    return { index: index + 1, filled, charging }
  })
})

const efficiencyParts = computed(() => {
  if (!state.value.officeOccupied) return []
  const skillSum = state.value.officeOperators.reduce((sum, op) => sum + op.skillBonus, 0)
  const staffingSum = state.value.officeOperators.reduce((sum, op) => sum + op.staffingBonus, 0)
  const parts = [{ label: '基础', val: '100%' }]
  if (staffingSum > 0) parts.push({ label: '在岗', val: `+${staffingSum}%` })
  if (skillSum > 0) parts.push({ label: '办公技能', val: `+${skillSum}%` })
  if (state.value.controlSpeedBonus > 0) {
    parts.push({ label: '中枢加成', val: `+${state.value.controlSpeedBonus}%` })
  }
  return parts
})

function planLocation() {
  const search = typeof window === 'undefined' ? '' : window.location.search
  return `/plan${search}`
}

function openPlan(event) {
  if (
    !router ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }
  event.preventDefault()
  router.push(planLocation())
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
</script>

<template>
  <details class="rc-disclosure">
    <summary>
      <span>基建公招进驻</span>
      <small :title="state.sourceMeta.note">
        {{ state.sourceMeta.label }}
        <template v-if="state.officeOccupied">
          · {{ state.officeOperators.map((op) => op.name).join('、') }} · 联络效率
          {{ state.totalEfficiencyPercent }}%
        </template>
        <template v-else-if="state.source !== 'none'"> · 办公室空置</template>
      </small>
    </summary>
    <div class="hub">
      <header class="hub__head">
        <span class="rc-mono hub__lv">Lv.{{ state.officeLevel }} 办公室</span>

        <a class="rc-link hub__plan-link" :href="planLocation()" @click="openPlan">
          排班编辑器 →
        </a>
      </header>

      <!-- 顶部双核仪表：人脉联络速度 & 公招刷新充能 -->
      <div class="hub__gauges">
        <div class="hub__gauge">
          <div class="hub__gauge-top">
            <span class="hub__gauge-label">人脉联络总效率</span>
            <span v-if="state.savedText" class="hub__saved-chip"> 省 {{ state.savedText }} </span>
          </div>

          <div class="hub__gauge-main">
            <strong class="rc-num hub__gauge-val" :class="{ 'is-idle': !state.officeOccupied }">
              {{ state.officeOccupied ? `${state.totalEfficiencyPercent}%` : '未进驻' }}
            </strong>
            <span v-if="state.officeOccupied" class="hub__delta">
              +{{ state.totalBonusPercent }}%
            </span>
          </div>

          <p class="hub__gauge-sub">
            <template v-if="state.officeOccupied">
              单次恢复周期 <strong>{{ state.cycleText }}</strong>（标准 12小时00分）
            </template>
            <template v-else>办公室空置暂停自然恢复 · 进驻干员立即激活</template>
          </p>

          <ul v-if="efficiencyParts.length" class="hub__formula" aria-label="联络效率构成">
            <li v-for="part in efficiencyParts" :key="part.label">
              <span>{{ part.label }}</span>
              <strong>{{ part.val }}</strong>
            </li>
          </ul>
        </div>

        <div class="hub__gauge">
          <div class="hub__gauge-top">
            <span class="hub__gauge-label">公招刷新次数（人脉资源）</span>
            <div class="hub__pips" aria-hidden="true">
              <i
                v-for="pip in chargePips"
                :key="pip.index"
                class="hub__pip"
                :class="{ 'is-filled': pip.filled, 'is-charging': pip.charging }"
              />
            </div>
          </div>

          <div class="hub__gauge-main">
            <strong class="rc-num hub__gauge-val">
              {{
                officeStatus.available !== null
                  ? `${officeStatus.available} / ${officeStatus.capacity}`
                  : '— / 3'
              }}
            </strong>
            <span v-if="officeStatus.full" class="rc-pill rc-pill--info rc-pill--plain"
              >已达上限</span
            >
            <span
              v-else-if="officeStatus.progress !== null"
              class="rc-pill rc-pill--live rc-pill--plain"
            >
              充能 {{ number(officeStatus.progress) }}%
            </span>
          </div>

          <div
            v-if="officeStatus.progress !== null && !officeStatus.full"
            class="hub__progress-bar"
          >
            <span :style="{ width: `${officeStatus.progress}%` }" />
          </div>

          <p class="hub__gauge-sub">
            <template v-if="officeStatus.full">次数已满 · 暂停恢复与办公室心情消耗</template>
            <template v-else-if="officeStatus.available !== null">
              下次恢复：<strong>{{ officeStatus.nextText }}</strong>
            </template>
            <template v-else>巡检办公室或公招界面后同步次数</template>
          </p>
        </div>
      </div>

      <!-- 驻员矩阵 -->
      <div
        v-if="
          state.officeOperators.length ||
          state.synergyOperators.length ||
          state.restingOperators.length
        "
        class="hub__sections"
      >
        <!-- 1. 人力办公室当值干员 -->
        <div v-if="state.officeOperators.length" class="hub__group">
          <h3 class="hub__group-title">人力办公室当值</h3>
          <article
            v-for="op in state.officeOperators"
            :key="op.name"
            class="duty-card"
            :class="{ 'is-exhausted': op.mood.exhausted }"
          >
            <div class="duty-card__main">
              <span class="rc-avatar duty-card__avatar">
                <img
                  v-if="!imageBroken('avatar:' + op.name)"
                  :src="op.avatar"
                  :alt="op.name + ' 头像'"
                  loading="lazy"
                  @error="markBroken('avatar:' + op.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(op.name) }}</span>
              </span>

              <div class="duty-card__info">
                <div class="duty-card__title-line">
                  <strong class="duty-card__name">{{ op.name }}</strong>
                  <span v-if="op.progression" class="rc-mono duty-card__prog">
                    {{ op.progression }}
                  </span>
                  <span v-else-if="op.progressionAssumed" class="duty-card__prog"
                    >默认满练推算</span
                  >
                </div>

                <div class="duty-card__skills">
                  <span class="duty-card__base-chip">在岗常驻 +{{ op.staffingBonus }}%</span>
                  <span
                    v-for="skill in op.skills"
                    :key="skill.name"
                    class="duty-card__skill"
                    :title="skill.description"
                  >
                    <img
                      v-if="skill.iconUrl && !imageBroken('skill:' + op.name + ':' + skill.name)"
                      :src="skill.iconUrl"
                      alt=""
                      @error="markBroken('skill:' + op.name + ':' + skill.name)"
                    />
                    <strong>{{ skill.name }}</strong>
                    <em>+{{ skill.bonusPercent }}%</em>
                    <small v-if="skill.extraNote">（{{ skill.extraNote }}）</small>
                  </span>
                  <span v-for="effect in op.sideEffects" :key="effect" class="duty-card__side-chip">
                    {{ effect }}
                  </span>
                </div>
              </div>

              <div class="duty-card__bonus">
                <strong class="rc-num">+{{ op.personalBonus }}%</strong>
                <span>个人联络</span>
              </div>
            </div>

            <!-- 心情条与续航时长 -->
            <div class="duty-card__mood">
              <div
                class="duty-card__mood-bar"
                :class="'is-' + (state.refreshFull ? 'paused' : op.mood.tone)"
                role="progressbar"
                :aria-label="op.name + ' 当前心情'"
                :aria-valuenow="op.mood.known ? Math.round(op.mood.value) : 0"
                aria-valuemin="0"
                aria-valuemax="24"
              >
                <span :style="{ width: `${op.mood.known ? op.mood.percent : 0}%` }" />
              </div>
              <span class="rc-mono duty-card__mood-val">心情 {{ op.mood.text }}</span>
              <span class="rc-mono duty-card__mood-rate">{{ op.rateLabel }}</span>
              <span v-if="op.remainingText" class="duty-card__endurance">{{
                op.remainingText
              }}</span>
            </div>
          </article>
        </div>

        <!-- 2. 跨设施公招联动干员（控制中枢 / 精干设施） -->
        <div
          v-if="
            state.synergyOperators.length || (state.controlAura.count > 0 && state.officeOccupied)
          "
          class="hub__group"
        >
          <h3 class="hub__group-title">跨设施公招联动</h3>

          <div v-if="state.synergyOperators.length" class="synergy-list">
            <article
              v-for="item in state.synergyOperators"
              :key="item.key"
              class="synergy-row"
              :title="item.detail"
            >
              <span class="rc-avatar synergy-row__avatar">
                <img
                  v-if="!imageBroken('avatar:' + item.name)"
                  :src="item.avatar"
                  :alt="item.name + ' 头像'"
                  loading="lazy"
                  @error="markBroken('avatar:' + item.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(item.name) }}</span>
              </span>

              <div class="synergy-row__body">
                <div class="synergy-row__top">
                  <strong class="synergy-row__name">{{ item.name }}</strong>
                  <span class="synergy-row__room">{{ item.roomLabel }}</span>
                  <span class="synergy-row__skill">
                    <img
                      v-if="
                        item.skillIcon && !imageBroken('skill:' + item.name + ':' + item.skillName)
                      "
                      :src="item.skillIcon"
                      alt=""
                      @error="markBroken('skill:' + item.name + ':' + item.skillName)"
                    />
                    {{ item.skillName }}
                  </span>
                </div>
                <span class="rc-mono synergy-row__mood" :class="'is-' + item.mood.tone">
                  心情 {{ item.mood.known ? item.mood.text : '待实测' }}
                </span>
              </div>

              <span class="synergy-row__badge" :class="'is-' + item.effectTone">
                {{ item.effectBadge }}
              </span>
            </article>
          </div>

          <!-- 控制中枢全员基础心情协理条 -->
          <div v-if="state.controlAura.count > 0 && state.officeOccupied" class="aura-strip">
            <div class="aura-strip__avatars">
              <span
                v-for="cOp in state.controlAura.operators"
                :key="cOp.name"
                class="rc-avatar aura-strip__avatar"
                :title="`${cOp.name}（控制中枢 · 心情 ${cOp.mood.text}）`"
              >
                <img
                  v-if="!imageBroken('ctrl:' + cOp.name)"
                  :src="cOp.avatar"
                  :alt="cOp.name"
                  loading="lazy"
                  @error="markBroken('ctrl:' + cOp.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(cOp.name) }}</span>
              </span>
            </div>
            <span class="aura-strip__text">
              控制中枢 {{ state.controlAura.count }} 人清醒协理 · 办公室心情消耗额外
              <strong>-{{ state.controlAura.reductionPerHour.toFixed(2) }} /h</strong>
            </span>
          </div>
        </div>

        <!-- 3. 宿舍休整候补干员 -->
        <div v-if="state.restingOperators.length" class="hub__group">
          <h3 class="hub__group-title">宿舍休整轮换</h3>
          <div class="resting-list">
            <div v-for="rest in state.restingOperators" :key="rest.key" class="resting-chip">
              <span class="rc-avatar resting-chip__avatar">
                <img
                  v-if="!imageBroken('rest:' + rest.name)"
                  :src="rest.avatar"
                  :alt="rest.name"
                  loading="lazy"
                  @error="markBroken('rest:' + rest.name)"
                />
                <span v-else class="rc-avatar__fallback">{{ initialOf(rest.name) }}</span>
              </span>
              <div class="resting-chip__body">
                <div class="resting-chip__top">
                  <strong>{{ rest.name }}</strong>
                  <span class="resting-chip__role">{{ rest.roleLabel }}</span>
                </div>
                <span class="rc-mono resting-chip__meta">
                  {{ rest.roomLabel }} · 心情 {{ rest.mood.text }} 恢复中
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="rc-empty">
        <p class="rc-empty__title">
          {{ state.source === 'none' ? '尚未读取到基建进驻记录' : '当前人力办公室无人值班' }}
        </p>
        <p class="rc-empty__copy">
          {{
            state.source === 'none'
              ? '启动基建排班或在排班编辑器配置人力办公室后，这里会自动展示联络干员、效率拆解、跨设施联动与心情续航。'
              : '人力办公室空置时人脉资源暂停自然恢复；安排联络干员进驻即可激活刷新加速。'
          }}
        </p>
      </div>
    </div>
  </details>
</template>

<style scoped>
.hub {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px 16px;
  min-width: 0;
}

.hub__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.hub__lv {
  color: var(--rc-muted);
}

/* 顶部双仪表 */
.hub__gauges {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.hub__gauge {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--rc-line-soft);
  border-radius: var(--rc-r);
  background: var(--rc-surface-2);
  min-width: 0;
}

.hub__gauge-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.hub__gauge-label {
  color: var(--rc-muted);
  font-size: 12px;
  font-weight: 600;
}

.hub__saved-chip {
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--rc-green-soft);
  color: var(--rc-green-ink);
  font-size: 11px;
  font-weight: 700;
}

.hub__gauge-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
}

.hub__gauge-val {
  font-size: 26px;
  color: var(--rc-ink);
}

.hub__gauge-val.is-idle {
  font-size: 20px;
  color: var(--rc-muted);
}

.hub__delta {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--rc-accent-soft);
  color: var(--rc-accent-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.hub__pips {
  display: inline-flex;
  gap: 4px;
}

.hub__pip {
  width: 16px;
  height: 6px;
  border-radius: 2px;
  background: var(--rc-line);
}

.hub__pip.is-filled {
  background: var(--rc-accent);
}

.hub__pip.is-charging {
  background: color-mix(in srgb, var(--rc-accent) 45%, var(--rc-line));
}

.hub__progress-bar {
  height: 4px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  overflow: hidden;
}

.hub__progress-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-accent);
}

.hub__gauge-sub {
  margin: 0;
  color: var(--rc-muted);
  font-size: 12px;
  line-height: 1.4;
}

.hub__gauge-sub strong {
  color: var(--rc-ink-2);
}

.hub__formula {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 2px 0 0;
  padding: 6px 0 0;
  border-top: 1px dashed var(--rc-line-soft);
  list-style: none;
  font-size: 11.5px;
}

.hub__formula li {
  display: inline-flex;
  gap: 3px;
}

.hub__formula span {
  color: var(--rc-muted);
}

.hub__formula strong {
  color: var(--rc-ink-2);
}

/* 驻员区块 */
.hub__sections {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hub__group {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.hub__group-title {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--rc-muted);
  letter-spacing: 0.04em;
}

/* 办公室主力卡 */
.duty-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--rc-line);
  border-left: 3px solid var(--rc-accent);
  border-radius: var(--rc-r);
  background: var(--rc-surface);
}

.duty-card.is-exhausted {
  border-left-color: var(--rc-red);
  background: color-mix(in srgb, var(--rc-red-soft) 35%, var(--rc-surface));
}

.duty-card__main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.duty-card__avatar {
  width: 48px;
  height: 48px;
  border-radius: 9px;
  font-size: 16px;
}

.duty-card__info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.duty-card__title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.duty-card__name {
  font-size: 15.5px;
  font-weight: 800;
  color: var(--rc-ink);
}

.duty-card__prog {
  color: var(--rc-muted);
  font-size: 12px;
}

.duty-card__skills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.duty-card__base-chip,
.duty-card__side-chip {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--rc-surface-2);
  color: var(--rc-muted);
  font-size: 11.5px;
  font-weight: 600;
}

.duty-card__side-chip {
  background: var(--rc-accent-soft);
  color: var(--rc-accent-ink);
}

.duty-card__skill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border: 1px solid var(--rc-line-soft);
  border-radius: 5px;
  background: var(--rc-surface-2);
  color: var(--rc-ink);
  font-size: 12px;
}

.duty-card__skill img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.duty-card__skill em {
  font-style: normal;
  font-weight: 700;
  color: var(--rc-accent-ink);
}

.duty-card__skill small {
  color: var(--rc-muted);
  font-size: 11px;
}

.duty-card__bonus {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: 0 0 auto;
}

.duty-card__bonus strong {
  font-size: 22px;
  color: var(--rc-accent-ink);
}

.duty-card__bonus span {
  font-size: 11px;
  color: var(--rc-muted);
}

/* 心情条 */
.duty-card__mood {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--rc-line-soft);
}

.duty-card__mood-bar {
  width: 96px;
  height: 6px;
  border-radius: 999px;
  background: var(--rc-line-soft);
  overflow: hidden;
  flex: 0 0 auto;
}

.duty-card__mood-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--rc-green);
}

.duty-card__mood-bar.is-warn > span {
  background: var(--rc-amber);
}

.duty-card__mood-bar.is-exhausted > span {
  background: var(--rc-red);
}

.duty-card__mood-bar.is-paused > span {
  background: var(--rc-accent);
}

.duty-card__mood-val {
  color: var(--rc-ink-2);
  font-weight: 600;
}

.duty-card__mood-rate {
  color: var(--rc-muted);
}

.duty-card__endurance {
  margin-left: auto;
  color: var(--rc-green-ink);
  font-size: 12px;
  font-weight: 600;
}

/* 跨设施联动列表 */
.synergy-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.synergy-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 11px;
  border: 1px solid var(--rc-line-soft);
  border-radius: var(--rc-r);
  background: var(--rc-surface-2);
  min-width: 0;
}

.synergy-row__avatar {
  width: 36px;
  height: 36px;
  border-radius: 7px;
  font-size: 13px;
}

.synergy-row__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.synergy-row__top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.synergy-row__name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--rc-ink);
}

.synergy-row__room {
  color: var(--rc-muted);
  font-size: 12px;
}

.synergy-row__skill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--rc-surface);
  color: var(--rc-ink-2);
  font-size: 11.5px;
  font-weight: 600;
}

.synergy-row__skill img {
  width: 14px;
  height: 14px;
  object-fit: contain;
}

.synergy-row__mood {
  color: var(--rc-muted);
  font-size: 11.5px;
}

.synergy-row__mood.is-warn {
  color: var(--rc-amber-ink);
}

.synergy-row__mood.is-exhausted {
  color: var(--rc-red-ink);
}

.synergy-row__badge {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--rc-surface);
  color: var(--rc-muted);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.synergy-row__badge.is-accent {
  background: var(--rc-accent-soft);
  color: var(--rc-accent-ink);
}

.synergy-row__badge.is-info {
  background: var(--rc-green-soft);
  color: var(--rc-green-ink);
}

/* 中枢全员协理条 */
.aura-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--rc-surface-2);
  font-size: 12px;
  color: var(--rc-muted);
}

.aura-strip__avatars {
  display: flex;
  align-items: center;
}

.aura-strip__avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  margin-left: -5px;
  border: 1.5px solid var(--rc-surface);
  font-size: 10px;
}

.aura-strip__avatar:first-child {
  margin-left: 0;
}

.aura-strip__text strong {
  color: var(--rc-ink-2);
}

/* 宿舍休整候补 */
.resting-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.resting-chip {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 11px;
  border: 1px dashed var(--rc-line);
  border-radius: 8px;
  background: var(--rc-surface);
}

.resting-chip__avatar {
  width: 32px;
  height: 32px;
  border-radius: 7px;
  font-size: 12px;
}

.resting-chip__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.resting-chip__top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.resting-chip__role {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--rc-amber-soft);
  color: var(--rc-amber-ink);
  font-size: 11px;
  font-weight: 700;
}

.resting-chip__meta {
  color: var(--rc-muted);
  font-size: 11.5px;
}

@media (max-width: 640px) {
  .hub {
    padding: 14px;
  }

  .hub__gauges {
    grid-template-columns: 1fr;
  }

  .duty-card__endurance {
    margin-left: 0;
  }
}
</style>
