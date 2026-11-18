import { ref } from 'vue'

export const MANUAL_STATUSES = Object.freeze([
  'awaiting_choice',
  'queued',
  'applied',
  'stale',
  'cancelled',
  'failed'
])

export const MANUAL_STATUS_LABELS = Object.freeze({
  awaiting_choice: '待选择',
  queued: '等待执行',
  applied: '已开招',
  stale: '已失效',
  cancelled: '已忽略',
  failed: '执行失败'
})

export function emptyManual() {
  return { generated_at: null, items: [] }
}

function finiteInteger(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum
}

function normalizeCandidate(value) {
  if (!value || typeof value !== 'object') return null
  const charId = typeof value.char_id === 'string' && value.char_id ? value.char_id : null
  const name = typeof value.name === 'string' && value.name ? value.name : null
  if (!charId || !name) return null
  return {
    char_id: charId,
    name,
    stars: finiteInteger(value.stars, 1, 6) ? value.stars : null
  }
}

function normalizeCombination(value) {
  if (!value || !Array.isArray(value.tags)) return null
  const tags = value.tags.filter((tag) => typeof tag === 'string' && tag).slice(0, 3)
  if (!tags.length || !finiteInteger(value.stars, 1, 6)) return null
  return {
    tags,
    stars: value.stars,
    candidates: (Array.isArray(value.candidates) ? value.candidates : [])
      .map(normalizeCandidate)
      .filter(Boolean)
      .slice(0, 24)
  }
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null
  if (!finiteInteger(value.id, 1, Number.MAX_SAFE_INTEGER)) return null
  if (!finiteInteger(value.slot, 1, 4)) return null
  const tags = (Array.isArray(value.tags) ? value.tags : [])
    .filter((tag) => typeof tag === 'string' && tag)
    .slice(0, 5)
  if (!tags.length) return null
  return {
    id: value.id,
    slot: value.slot,
    status: MANUAL_STATUSES.includes(value.status) ? value.status : 'stale',
    reason: typeof value.reason === 'string' ? value.reason : '',
    tag_group_id: typeof value.tag_group_id === 'string' ? value.tag_group_id : null,
    tags,
    observed_at: typeof value.observed_at === 'number' ? value.observed_at : null,
    expected_star: finiteInteger(value.expected_star, 1, 6) ? value.expected_star : null,
    selected_tags: Array.isArray(value.selected_tags)
      ? value.selected_tags.filter((tag) => typeof tag === 'string').slice(0, 3)
      : null,
    duration_minutes: finiteInteger(value.duration_minutes, 60, 540)
      ? value.duration_minutes
      : null,
    combinations: (Array.isArray(value.combinations) ? value.combinations : [])
      .map(normalizeCombination)
      .filter(Boolean)
      .slice(0, 25),
    recommended: normalizeCombination(value.recommended),
    status_detail: typeof value.status_detail === 'string' ? value.status_detail : null,
    created_at: typeof value.created_at === 'number' ? value.created_at : null,
    updated_at: typeof value.updated_at === 'number' ? value.updated_at : null
  }
}

export function normalizeManual(value) {
  if (!value || !Array.isArray(value.items)) throw new Error('公招手动处理格式无效')
  return {
    generated_at: typeof value.generated_at === 'number' ? value.generated_at : null,
    items: value.items.map(normalizeItem).filter(Boolean).slice(0, 20)
  }
}

export function createRecruitmentManual(axios) {
  const data = ref(emptyManual())
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref('')
  const saving = ref(false)
  const choosingId = ref(null)
  let sequence = 0
  let disposed = false

  async function load() {
    if (disposed) return
    const request = ++sequence
    loading.value = true
    error.value = ''
    try {
      const response = await axios.get(`${import.meta.env.VITE_HTTP_URL}/recruitment/manual`, {
        timeout: 15000
      })
      if (disposed || request !== sequence) return
      data.value = normalizeManual(response.data)
      loaded.value = true
    } catch {
      if (!disposed && request === sequence) error.value = '公招待处理读取失败，请重试'
    } finally {
      if (!disposed && request === sequence) loading.value = false
    }
  }

  function replaceItem(item) {
    const items = data.value.items.filter((row) => row.id !== item.id)
    data.value = {
      ...data.value,
      items: [item, ...items].sort(
        (left, right) => (right.created_at ?? 0) - (left.created_at ?? 0)
      )
    }
  }

  async function mutate(id, request, failure) {
    if (disposed || saving.value) return null
    saving.value = true
    choosingId.value = id
    error.value = ''
    try {
      const response = await request()
      if (disposed) return null
      const item = normalizeItem(response.data?.item)
      if (!item) throw new Error('公招手动处理格式无效')
      if (item.status === 'awaiting_choice' || item.status === 'queued') replaceItem(item)
      else
        data.value = { ...data.value, items: data.value.items.filter((row) => row.id !== item.id) }
      return { item, scheduled: response.data?.scheduled === true }
    } catch {
      if (!disposed) error.value = failure
      return null
    } finally {
      saving.value = false
      choosingId.value = null
    }
  }

  function choose(id, tags) {
    return mutate(
      id,
      () =>
        axios.post(
          `${import.meta.env.VITE_HTTP_URL}/recruitment/manual`,
          { id, tags },
          { timeout: 15000 }
        ),
      '提交手动选择失败，请重试'
    )
  }

  function cancel(id) {
    return mutate(
      id,
      () =>
        axios.delete(`${import.meta.env.VITE_HTTP_URL}/recruitment/manual/${id}`, {
          timeout: 15000
        }),
      '取消手动处理失败，请重试'
    )
  }

  function dispose() {
    disposed = true
    sequence++
  }

  return { data, loading, loaded, error, saving, choosingId, load, choose, cancel, dispose }
}
