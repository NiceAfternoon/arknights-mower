<script>
/**
 * 干员列表的排序、星级筛选与首屏截断：只挑出名称有效的记录，按次数降序。
 * 单独导出纯函数，便于在不渲染组件的情况下验证排序与上限。
 */
export function operatorRows(operators, starFilter = null, limit = 24) {
  const all = (Array.isArray(operators) ? operators : []).filter(
    (row) => row && typeof row.name === 'string' && row.name
  )
  const filtered = Number.isInteger(starFilter)
    ? all.filter((row) => row.stars === starFilter)
    : all
  const sorted = [...filtered].sort(
    (left, right) =>
      (right.count ?? -1) - (left.count ?? -1) ||
      (right.rate ?? -1) - (left.rate ?? -1) ||
      left.name.localeCompare(right.name, 'zh-CN')
  )
  const size = Number.isInteger(limit) && limit > 0 ? limit : 24
  return {
    total: sorted.length,
    rows: sorted,
    limit: size,
    hidden: Math.max(0, sorted.length - size)
  }
}

/** 头像加载失败时显示的姓名首字；名字缺失时用问号，不拼头像地址。 */
export function avatarFallback(name) {
  const first = Array.from(String(name || '').trim())[0]
  return first || '?'
}
</script>

<script setup>
/**
 * 招到的干员：出货次数排名的头像卡墙。头像取 /avatar/<中文名>.webp，
 * 公招位分布用四根小竖条表示；前 24 位之后可展开。
 */
import { computed, ref, watch } from 'vue'
import { avatarUrl, number, percent, starColor } from './format'

const props = defineProps({
  operators: { type: Array, default: () => [] },
  starFilter: { type: Number, default: null },
  limit: { type: Number, default: 24 }
})
const emit = defineEmits(['clear-filter'])

const expanded = ref(false)
const sorted = computed(() => operatorRows(props.operators, props.starFilter, props.limit))
const visible = computed(() =>
  expanded.value ? sorted.value.rows : sorted.value.rows.slice(0, props.limit)
)
const filtering = computed(() => Number.isInteger(props.starFilter))

watch(
  () => props.starFilter,
  () => {
    expanded.value = false
  }
)

function toggleExpanded() {
  expanded.value = !expanded.value
}

/** 公招位分布完整时才画小竖条，缺记录不补零；高度按本卡最多的一席归一。 */
function slotBars(row) {
  const slots = Array.isArray(row.slots) ? row.slots : []
  if (slots.length !== 4 || slots.some((slot) => !Number.isInteger(slot?.count))) return []
  const max = Math.max(1, ...slots.map((slot) => slot.count))
  return slots.map((slot) => ({
    slot: slot.slot,
    count: slot.count,
    height: Math.round((slot.count / max) * 100) + '%'
  }))
}

function slotSummary(row) {
  return slotBars(row)
    .map((slot) => slot.slot + ' 号位 ' + number(slot.count) + ' 次')
    .join('，')
}

function clearFilter() {
  emit('clear-filter')
}

function hideBroken(event) {
  const image = event?.target
  if (image) image.style.display = 'none'
}
</script>

<template>
  <section
    class="rc-wall rc-panel rc-rise"
    :style="{ '--rc-i': 2 }"
    aria-labelledby="rc-wall-title"
  >
    <header class="rc-wall__head">
      <div>
        <h3 id="rc-wall-title" class="rc-wall__title">招到的干员</h3>
      </div>
      <div class="rc-wall__meta">
        <span v-if="filtering" class="rc-wall__filter">
          <span class="rc-pill rc-pill--gold rc-pill--plain">{{ starFilter }}★</span>
          <button type="button" class="rc-link" @click="clearFilter">清除</button>
        </span>
        <span class="rc-mono rc-wall__count">{{ sorted.total }} 位 · 按出货次数排序</span>
      </div>
    </header>

    <div v-if="!sorted.total" class="rc-empty rc-wall__empty">
      <p class="rc-empty__title">{{ filtering ? '该星级还没有出货' : '还没有出货记录' }}</p>
      <p class="rc-empty__copy">
        {{
          filtering
            ? '在星级分布中再次点击该档位可取消筛选。'
            : '运行 Mower 后，每次公招出货会自动记在这里。'
        }}
      </p>
    </div>

    <div v-else class="rc-wall__grid">
      <article
        v-for="row in visible"
        :key="row.char_id || row.name"
        class="rc-wall__card"
        :style="{ '--rc-star-tone': starColor(row.stars) }"
      >
        <span
          class="rc-wall__avatar rc-avatar rc-avatar--ring"
          :style="{ '--rc-star-tone': starColor(row.stars) }"
        >
          <span class="rc-avatar__fallback rc-wall__fallback">{{ avatarFallback(row.name) }}</span>
          <img
            v-if="row.name"
            :src="avatarUrl(row.name)"
            :alt="`${row.name} 头像`"
            loading="lazy"
            @error="hideBroken"
          />
        </span>
        <span class="rc-wall__times rc-num" :title="`${number(row.count)} 次`">
          {{ number(row.count) }}
        </span>
        <div class="rc-wall__line">
          <span class="rc-wall__name" :title="row.name">{{ row.name }}</span>
          <span class="rc-wall__star" :style="{ color: starColor(row.stars) }"
            >{{ row.stars }}★</span
          >
        </div>
        <div class="rc-wall__foot">
          <span class="rc-wall__rate">{{ percent(row.rate) }}</span>
          <span
            v-if="slotBars(row).length"
            class="rc-wall__slots"
            :aria-label="row.name + '：' + slotSummary(row)"
          >
            <span
              v-for="bar in slotBars(row)"
              :key="bar.slot"
              class="rc-wall__slot"
              :class="{ 'is-off': bar.count === 0 }"
              :title="`${bar.slot} 号位 ${number(bar.count)} 次`"
            >
              <i :style="{ height: bar.height }"></i>
            </span>
          </span>
        </div>
      </article>
    </div>

    <footer v-if="sorted.total > sorted.limit" class="rc-wall__footer">
      <button type="button" class="rc-btn rc-btn--sm rc-btn--ghost" @click="toggleExpanded">
        {{ expanded ? '收起' : `查看全部 ${sorted.total} 位` }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.rc-wall {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 22px 18px;
}

.rc-wall__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.rc-wall__title {
  margin: 6px 0 0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.rc-wall__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.rc-wall__filter {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.rc-wall__count {
  color: var(--rc-faint);
}

.rc-wall__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.rc-wall__card {
  --rc-star-tone: var(--rc-muted);
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  grid-template-areas:
    'avatar line times'
    'avatar foot foot';
  align-items: center;
  gap: 3px 10px;
  min-width: 0;
  padding: 10px 0;
  border-bottom: 1px solid var(--rc-line-soft);
}

.rc-wall__avatar {
  grid-area: avatar;
  width: 42px;
  height: 42px;
}

.rc-wall__avatar img {
  position: absolute;
  inset: 0;
}

.rc-wall__fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.rc-wall__times {
  grid-area: times;
  justify-self: end;
  font-size: 19px;
  font-weight: 700;
  line-height: 1;
}

.rc-wall__line {
  grid-area: line;
  display: flex;
  align-items: baseline;
  justify-content: flex-start;
  gap: 6px;
  min-width: 0;
}

.rc-wall__name {
  overflow: hidden;
  color: var(--rc-ink-2);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rc-wall__star {
  flex: 0 0 auto;
  font-family: var(--rc-display);
  font-size: 12px;
  font-weight: 700;
}

.rc-wall__foot {
  grid-area: foot;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.rc-wall__rate {
  color: var(--rc-muted);
  font-family: var(--rc-mono);
  font-size: 11px;
}

.rc-wall__slots {
  display: inline-flex;
  align-items: flex-end;
  gap: 3px;
  height: 18px;
  margin-left: auto;
}

.rc-wall__slot {
  display: flex;
  align-items: flex-end;
  width: 4px;
  height: 100%;
  overflow: hidden;
  border-radius: 2px;
  background: var(--rc-line-soft);
}

.rc-wall__slot i {
  display: block;
  width: 100%;
  min-height: 2px;
  border-radius: 2px;
  background: var(--rc-ink-2);
  opacity: 0.8;
}

.rc-wall__slot.is-off i {
  opacity: 0.25;
}

.rc-wall__footer {
  display: flex;
  justify-content: center;
}

.rc-wall__empty {
  margin-top: 2px;
}

@media (max-width: 720px) {
  .rc-wall {
    padding: 16px 16px 14px;
  }

  .rc-wall__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
