import { expandSegments } from './segments.mjs'
import { browserResult, receiveRecorded } from './report.mjs'
export { iterSegments, expandSegments } from './segments.mjs'

const workerFactory = () => new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' })
const cancelled = () => new DOMException('演算会话已取消', 'AbortError')
// Every session owns its Worker through termination. Reusing its event ports
// would orphan promises held by the first session.
const claimed = new WeakSet()

// A synchronous Wasm call can only be interrupted by terminating its Worker.
// Cancelling a pending request therefore invalidates every handle in this session.
export async function createMowerClient({
  wasm,
  gameData,
  signal,
  createWorker = workerFactory
} = {}) {
  signal?.throwIfAborted()
  const worker = createWorker()
  if (claimed.has(worker)) throw new Error('该演算线程已被使用，请创建独立的 Worker')
  claimed.add(worker)
  const pending = new Map()
  const compiled = new Set()
  let closed = false
  let next = 0

  function stop(error) {
    if (closed) return
    closed = true
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    compiled.clear()
    for (const entry of pending.values()) {
      entry.cleanup()
      entry.reject(error)
    }
    pending.clear()
  }

  worker.onerror = (event) => stop(new Error(event.message || '演算线程异常'))
  worker.onmessageerror = () => stop(new Error('演算结果传输失败'))
  worker.onmessage = ({ data }) => {
    if (closed) return
    if (data?.fatal) return stop(new Error(data.error || '演算线程异常'))
    const entry = pending.get(data?.id)
    if (!entry) {
      if (!Number.isSafeInteger(data?.id) || data.id < 1 || data.id > next)
        stop(new Error('演算请求编号无效'))
      return
    }
    const recorded = data.type === 'recorded' && entry.full
    if (
      data.type !== 'error' &&
      ((!recorded && data.type !== 'complete') || !Object.hasOwn(data, 'result'))
    )
      return stop(new Error('演算响应格式无效'))
    pending.delete(data.id)
    entry.cleanup()
    if (data.type === 'error') entry.reject(new Error(data.error))
    else if (recorded) {
      try {
        entry.resolve(receiveRecorded(data.result))
      } catch (error) {
        entry.reject(error)
      }
    } else entry.resolve(data.result)
  }

  function call(command, signal) {
    return new Promise((resolve, reject) => {
      if (closed) throw new Error('演算会话已关闭')
      signal?.throwIfAborted()
      const id = ++next
      const abort = () => stop(signal.reason ?? cancelled())
      const cleanup = () => signal?.removeEventListener('abort', abort)
      signal?.addEventListener('abort', abort, { once: true })
      const full = command.op === 'simulate' && command.detail === 'full'
      pending.set(id, { resolve, reject, cleanup, full })
      try {
        worker.postMessage({ id, ...command })
      } catch (error) {
        pending.delete(id)
        cleanup()
        reject(error)
      }
    })
  }

  function handle(input) {
    if (!compiled.has(input)) throw new Error('排班已释放或属于其他演算会话')
    return input.handle
  }
  function normalize(input) {
    if (input && Object.hasOwn(input, 'handle')) handle(input)
    return input
  }
  function batch(values, detail, workers, signal) {
    if (closed) throw new Error('演算会话已关闭')
    signal?.throwIfAborted()
    if (workers !== 0 && workers !== 1) throw new RangeError('每个 Worker 只支持一个演算线程')
    if (detail !== 'score' && detail !== 'full') throw new TypeError('无效的演算报告类型')
    if (typeof values === 'string' || typeof values?.[Symbol.iterator] !== 'function')
      throw new TypeError('请传入排班或种子的可迭代集合')
    return { detail, workers }
  }
  try {
    await call({ op: 'init', wasm, gameData, transferReport: true }, signal)
  } catch (error) {
    stop(error)
    throw error
  }

  return {
    async compile(plan, settings, { signal } = {}) {
      const handle = await call({ op: 'compile', plan, settings }, signal)
      if (closed) throw new Error('演算会话已关闭')
      if (!Number.isInteger(handle) || handle < 1 || handle > 0xffffffff)
        throw new Error('编译排班编号无效')
      const input = Object.freeze({ handle })
      compiled.add(input)
      return input
    },
    async simulate(input, { detail = 'full', expand = false, signal } = {}) {
      if (detail !== 'score' && detail !== 'full') throw new TypeError('无效的演算报告类型')
      const result = await call({ op: 'simulate', input: normalize(input), detail }, signal)
      browserResult(result)
      return expand ? expandSegments(result) : result
    },
    async simulateBatch(inputs, { detail = 'score', workers = 0, signal } = {}) {
      const options = batch(inputs, detail, workers, signal)
      const rows = await call(
        { op: 'simulate_batch', inputs: Array.from(inputs, normalize), ...options },
        signal
      )
      return rows.map(browserResult)
    },
    async simulateSeeds(input, seeds, { detail = 'score', workers = 0, signal } = {}) {
      const options = batch(seeds, detail, workers, signal)
      const rows = await call(
        { op: 'simulate_seeds', handle: handle(input), seeds: Array.from(seeds), ...options },
        signal
      )
      return rows.map(browserResult)
    },
    async release(input) {
      const release = call({ op: 'release', handle: handle(input) })
      compiled.delete(input)
      try {
        await release
      } catch (error) {
        if (!closed) compiled.add(input)
        throw error
      }
    },
    cancel: () => stop(cancelled()),
    close: () => stop(new Error('演算会话已关闭'))
  }
}
