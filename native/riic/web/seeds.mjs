// A fixed plan lives for the lifetime of this pool. Workers share compiled
// Wasm code. Each keeps its own catalog, plan handle and simulation memory.
import { createMowerClient } from './client.mjs'
import { sampled } from './request.mjs'

async function loadModule(wasm, signal) {
  if (wasm instanceof WebAssembly.Module) return wasm
  if (wasm === undefined || typeof wasm === 'string' || wasm instanceof URL) {
    const response = await fetch(wasm ?? new URL('./mower_riic.wasm', import.meta.url), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)])
    })
    if (!response.ok) throw new Error('无法加载演算模块，HTTP ' + response.status)
    wasm = await response.arrayBuffer()
  }
  return WebAssembly.compile(wasm)
}

export async function createSeedPool(
  plan,
  settings,
  {
    workers = Math.min(4, globalThis.navigator?.hardwareConcurrency || 1),
    wasm,
    gameData,
    signal,
    createWorker
  } = {}
) {
  signal?.throwIfAborted()
  if (!Number.isSafeInteger(workers) || workers < 1) throw new RangeError('线程数应为正整数')
  workers = Math.min(workers, globalThis.navigator?.hardwareConcurrency || 4)
  if (settings?.expectationMode !== false) throw new TypeError('批量种子需要抽样模式')
  const snapshot = structuredClone(sampled({ plan, settings, gameData }))
  const init = new AbortController()
  const ready = signal ? AbortSignal.any([init.signal, signal]) : init.signal
  const module = await loadModule(wasm, ready)
  ready.throwIfAborted()
  const members = []
  let closed = false

  function stop(abort) {
    if (closed) return
    closed = true
    init.abort()
    for (const { client } of members) {
      if (abort) client.cancel()
      else client.close()
    }
    members.length = 0
  }
  const cancel = () => stop(true)

  async function spawn() {
    const client = await createMowerClient({
      wasm: module,
      gameData: snapshot.gameData,
      signal: ready,
      createWorker
    })
    try {
      const handle = await client.compile(snapshot.plan, snapshot.settings, { signal: ready })
      ready.throwIfAborted()
      members.push({ client, handle })
    } catch (error) {
      client.close()
      throw error
    }
  }

  try {
    await Promise.all(Array.from({ length: workers }, spawn))
    ready.throwIfAborted()
  } catch (error) {
    stop(false)
    throw error
  }

  async function simulateSeeds(seeds, { signal } = {}) {
    if (closed) throw new Error('演算池已关闭')
    signal?.throwIfAborted()
    if (typeof seeds === 'string' || typeof seeds?.[Symbol.iterator] !== 'function')
      throw new TypeError('请传入种子的可迭代集合')
    const values = Array.from(seeds, (seed) => {
      if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
        throw new RangeError('种子应为 32 位无符号整数')
      return seed
    })
    signal?.throwIfAborted()
    if (closed) throw new Error('演算池已关闭')
    const result = new Array(values.length)
    // Small chunks let the next idle Worker pick up stragglers. No two
    // chunks claim the same input index, including repeated seeds.
    const size = Math.min(8, Math.max(1, Math.ceil(values.length / (4 * workers))))
    let next = 0
    async function consume({ client, handle }) {
      while (next < values.length) {
        const start = next
        next += size
        const slice = values.slice(start, next)
        const rows = await client.simulateSeeds(handle, slice)
        if (rows.length !== slice.length) throw new Error('批量返回的样本数与请求不符')
        for (let i = 0; i < rows.length; i++) result[start + i] = rows[i]
      }
    }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      await Promise.all(members.map(consume))
      signal?.throwIfAborted()
      return result
    } catch (error) {
      stop(false)
      throw signal?.reason ?? error
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }

  return Object.freeze({ simulateSeeds, workers, cancel, close: () => stop(false) })
}
