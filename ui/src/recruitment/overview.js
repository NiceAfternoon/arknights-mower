import { ref } from 'vue'
import { emptyBaseStaffing, normalizeBaseStaffing } from './baseStaffing'

export const slotStates = {
  unknown: { label: '未观察', tone: 'muted' },
  available: { label: '空闲', tone: 'available' },
  recruiting: { label: '招募中', tone: 'recruiting' },
  completed: { label: '招募完成', tone: 'completed' },
  locked: { label: '未解锁', tone: 'muted' }
}

export function emptyOverview() {
  return {
    generated_at: null,
    slots: [1, 2, 3, 4].map((slot) => ({
      slot,
      state: 'unknown',
      observed_at: null,
      tags: null,
      tag_group_id: null,
      tag_observed_at: null,
      selected_tags: null,
      duration_minutes: null,
      started_at: null,
      expected_finish_at: null,
      last_result: null,
      link_status: null
    })),
    recent_events: [],
    base: emptyBaseStaffing()
  }
}

function timestamp(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

export function normalizeOverview(value) {
  if (!value || !Array.isArray(value.slots) || !Array.isArray(value.recent_events)) {
    throw new Error('公招记录格式无效')
  }
  const result = emptyOverview()
  result.generated_at = timestamp(value.generated_at)
  result.slots = result.slots.map((empty) => {
    const current = value.slots.find((row) => row?.slot === empty.slot)
    if (!current) return empty
    return {
      ...empty,
      ...current,
      state: Object.hasOwn(slotStates, current.state) ? current.state : 'unknown',
      observed_at: timestamp(current.observed_at),
      tag_observed_at: timestamp(current.tag_observed_at),
      started_at: timestamp(current.started_at),
      expected_finish_at: timestamp(current.expected_finish_at),
      tags: Array.isArray(current.tags)
        ? current.tags.slice(0, 5).filter((tag) => typeof tag?.tag === 'string')
        : null,
      selected_tags: Array.isArray(current.selected_tags)
        ? current.selected_tags.slice(0, 3).filter((tag) => typeof tag === 'string')
        : null
    }
  })
  result.recent_events = value.recent_events.slice(0, 50)
  result.base = normalizeBaseStaffing(value.base)
  return result
}

export function createRecruitmentOverview(axios) {
  const data = ref(emptyOverview())
  const loading = ref(false)
  const error = ref('')
  const loaded = ref(false)
  let version = 0
  let disposed = false

  async function load() {
    if (disposed) return
    const request = ++version
    loading.value = true
    error.value = ''
    try {
      const response = await axios.get(`${import.meta.env.VITE_HTTP_URL}/recruitment/overview`, {
        timeout: 15000
      })
      if (disposed || request !== version) return
      data.value = normalizeOverview(response.data)
      loaded.value = true
    } catch {
      if (!disposed && request === version) error.value = '公招记录读取失败，请重试'
    } finally {
      if (!disposed && request === version) loading.value = false
    }
  }

  function dispose() {
    disposed = true
    version++
  }

  return { data, loading, error, loaded, load, dispose }
}

export function formatTime(value) {
  const at = timestamp(value)
  return at === null
    ? '—'
    : new Date(at * 1000).toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
}

export function formatDuration(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) return '时长未记录'
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return `${hours ? `${hours}小时` : ''}${remainder ? `${remainder}分` : ''}`
}

function names(tags) {
  return (tags || []).map((tag) => (typeof tag === 'string' ? tag : tag.tag)).join('、')
}

export function describeRecord(row) {
  const payload = row.payload || {}
  switch (row.kind) {
    case 'tags_observed':
      return {
        title: payload.source === 'after_refresh' ? '刷新后的标签' : '识别标签',
        detail: names(payload.tags) || '标签识别不完整'
      }
    case 'result_observed':
    case 'result_reobserved':
      return {
        title: `获得干员 · ${payload.name || '干员未识别'}`,
        detail: `${payload.stars ? `${payload.stars}星干员` : '星级未记录'}${
          row.kind === 'result_reobserved' ? ' · 再次识别，是否重复待确认' : ''
        }`
      }
    case 'refresh_requested':
      return { title: '正在刷新标签', detail: 'Mower 已点击刷新，等待返回公招界面' }
    case 'refresh_confirmed':
      return { title: '标签已刷新', detail: '已从刷新确认返回公招界面' }
    case 'start_requested':
      return {
        title: '正在开始招募',
        detail: `${formatDuration(payload.duration_minutes)} · ${names(payload.selected_tags) || '不选择标签'}`
      }
    case 'start_confirmed':
      return { title: '已开招', detail: '对应公招位已进入招募状态' }
    case 'start_observed':
      return { title: '正在招募', detail: 'Mower 读取到的当前招募状态' }
    case 'collection_requested':
      return { title: '准备收取公招', detail: 'Mower 正在领取干员' }
    case 'slot_observed':
      return {
        title: `公招位${slotStates[payload.state]?.label || '状态未确认'}`,
        detail: 'Mower 从游戏画面识别的公招位状态'
      }
    case 'recognition_failed':
      return {
        title: '识别失败',
        detail: payload.stage === 'result' ? '本次识别没有读出干员名字' : '本次公招画面未能完整识别'
      }
    case 'decision': {
      const labels = {
        manual_rare_tag: payload.expected_star === 6 ? '高资已保留' : '小车标签已保留',
        manual_five_star: '五星标签已保留',
        no_permit: '公招券不足',
        permit_reserved: '已保留公招券',
        calculated: '计算公招标签组合'
      }
      return {
        title: labels[payload.reason] || '公招处理记录',
        detail:
          payload.reason === 'calculated'
            ? `本次处理：${payload.expected_star || '未知'}星组合`
            : '按当前公招设置处理'
      }
    }
    default:
      return { title: '公招观察记录', detail: '已保存这次观察' }
  }
}
