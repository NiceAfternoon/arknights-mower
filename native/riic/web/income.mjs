// Optional one-run adapter for ui/src/riic/incomeSession.js. The caller
// supplies its normal TypeScript Worker factory for the fallback path.
import { createMowerClient, expandSegments } from './client.mjs'
import { iterSegments } from './segments.mjs'
import { browserResult, readRecorded } from './report.mjs'
import { sampled } from './request.mjs'

// A desktop host may supply simulatePacked(input, { signal }) instead of
// loading Wasm. The host owns its connection and any native session.
export function createIncomeWorker({
  createFallbackWorker,
  simulatePacked,
  initializationFallbackOnly = false,
  prepareFull,
  ...options
} = {}) {
  const control = new AbortController()
  let started = false
  let fallback

  const worker = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(input) {
      if (started || control.signal.aborted) throw new Error('本次演算已经启动或取消')
      started = true
      const snapshot = sampled(structuredClone(input))
      // The session may set its listeners and cancel in the same turn.
      queueMicrotask(() => {
        if (!control.signal.aborted) run(snapshot)
      })
    },
    terminate() {
      if (control.signal.aborted) return
      control.abort()
      fallback?.terminate()
    }
  }

  function send(data) {
    if (!control.signal.aborted) worker.onmessage?.({ data })
  }

  function retry(snapshot, reason) {
    if (control.signal.aborted) return
    try {
      fallback = createFallbackWorker(reason)
      fallback.onmessage = ({ data }) => send(data)
      fallback.onerror = (event) => {
        if (!control.signal.aborted) worker.onerror?.(event)
      }
      fallback.onmessageerror = (event) => {
        if (!control.signal.aborted) worker.onmessageerror?.(event)
      }
      fallback.postMessage(snapshot)
    } catch (error) {
      send({ type: 'error', error: error.message || String(error) })
    }
  }

  async function run(snapshot) {
    let client, result, problem
    let submitted = false
    const signal = control.signal
    send({ type: 'progress', progress: { label: '正在准备排班数据', fraction: 0 } })
    try {
      signal.throwIfAborted()
      const { plan, settings } = snapshot
      if (simulatePacked !== undefined) {
        // Keep the fallback snapshot private even if the transport modifies
        // or transfers its input. Cancellation also suppresses late replies.
        submitted = true
        const packet = await simulatePacked(structuredClone({ plan, settings }), { signal })
        signal.throwIfAborted()
        const bytes = packet instanceof ArrayBuffer ? new Uint8Array(packet) : packet
        if (!(bytes instanceof Uint8Array)) throw new Error('原生演算响应格式无效')
        result = expandSegments(browserResult(readRecorded(bytes).result))
      } else {
        client = await createMowerClient({ ...options, signal })
        submitted = true
        if (prepareFull) send({ type: 'progress', progress: { label: 'Rust/Wasm · 正在演算排班和生产' } })
        result = await client.simulate({ plan, settings }, { expand: !prepareFull, signal })
      }
      if (result?.success !== true) throw new Error(result?.error ?? '演算未完成')
      if (prepareFull) {
        send({ type: 'progress', progress: { label: '正在整理完整收益报告' } })
        iterSegments(result) // Validate columns before using the archive fast path.
        result = prepareFull(result, expandSegments)
      } else if (!Array.isArray(result.simulationReport?.segments)) {
        throw new Error('演算缺少分段数据')
      }
    } catch (error) {
      problem = error
    } finally {
      client?.close()
    }
    if (signal.aborted) return
    if (problem && createFallbackWorker && (!initializationFallbackOnly || !submitted))
      retry(snapshot, problem)
    else if (!problem || result?.success === false) send({ type: 'complete', result })
    else send({ type: 'error', error: problem?.message || '演算失败' })
  }
  return worker
}
