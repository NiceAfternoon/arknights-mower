import { pendingIncomePacket, restoreIncomeResult } from './incomeSegments'
import { toRaw } from 'vue'
import { incomeManufacturingCosts } from './incomeManufacturingCosts'

const DATABASE = 'mower-income-results'
const STORE = 'results'
const KEY = 'latest'
const VERSION = 1
const BLOCK_VERSION = 3
let pending = Promise.resolve()

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    let settled = false
    const timer = setTimeout(() => fail(new Error('收益记录存储等待超时')), 5000)
    function fail(error) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onerror = () => fail(request.error)
    request.onblocked = () => fail(new Error('收益记录存储被其他窗口占用'))
    request.onsuccess = () => {
      if (settled) return request.result.close()
      settled = true
      clearTimeout(timer)
      resolve(request.result)
    }
  })
}
function access(mode, action) {
  const task = pending
    .catch(() => {})
    .then(async () => {
      const db = await openDatabase()
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, mode)
          const request = action(tx.objectStore(STORE))
          tx.oncomplete = () => resolve(request.result)
          tx.onabort = () => reject(tx.error || new Error('收益记录存储已中止'))
          tx.onerror = () => reject(tx.error)
        })
      } finally {
        db.close()
      }
    })
  // Keep operations ordered without pinning the previous result.
  pending = task.then(
    () => {},
    () => {}
  )
  return task
}
export async function loadIncomeArchive() {
  const record = await access('readonly', (store) => store.get(KEY))
  if (!record) return null
  if (
    ![VERSION, BLOCK_VERSION].includes(record.version) ||
    !record.result?.success ||
    !record.input?.plan ||
    !record.input?.settings ||
    !(record.snapshot?.image instanceof Blob) ||
    !record.snapshot?.plan ||
    !Array.isArray(record.progressLog)
  )
    throw new Error('已保存的收益记录格式不兼容')
  if (record.version === BLOCK_VERSION) {
    const packet = record.result.simulationReport?.segments
    if (!Array.isArray(packet?.blocks)) throw new Error('演算分段数据格式不兼容')
    await Promise.all(
      packet.blocks.map(async (block) => {
        if (!(block?.values instanceof Blob) || block.values.size % 8)
          throw new Error('演算分段数据格式不兼容')
        block.values = new Float64Array(await block.values.arrayBuffer())
      })
    )
    restoreIncomeResult(record.result)
  }
  const costs = incomeManufacturingCosts(record.result.simulationReport)
  if (costs && record.result.summary) {
    record.result.summary = { ...costs, ...record.result.summary }
  }
  return record
}
export function saveIncomeArchive(record) {
  // IndexedDB commits the result and its original image/plan in one transaction.
  const packed = pendingIncomePacket(toRaw(record.result?.simulationReport), 'segments')
  const plain = detachArchive({ ...record, version: packed ? BLOCK_VERSION : VERSION })
  return access('readwrite', (store) => {
    const current = store.get(KEY)
    current.onsuccess = () => {
      // Closing an older result in another tab must not replace a newer completed run.
      if (current.result?.savedAt > plain.savedAt) return
      store.put(plain, KEY)
    }
    return current
  })
}
// Remove nested Vue proxies without expanding shared simulation data into a JSON string.
function detachArchive(value, seen = new WeakMap()) {
  if (value === null || typeof value !== 'object') return value
  const raw = toRaw(value)
  if (raw instanceof Blob) return raw
  if (seen.has(raw)) return seen.get(raw)
  const copy = Array.isArray(raw) ? [] : {}
  seen.set(raw, copy)
  for (const key of Object.keys(raw)) {
    const packet = key === 'segments' && pendingIncomePacket(raw, key)
    if (packet) {
      // Snapshot separate binary blobs; the remaining record stays small enough to clone.
      copy[key] = {
        ...packet,
        blocks: packet.blocks.map((block) => ({ ...block, values: new Blob([block.values]) }))
      }
    } else copy[key] = detachArchive(raw[key], seen)
  }
  return copy
}
