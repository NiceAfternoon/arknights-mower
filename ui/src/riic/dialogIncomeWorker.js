import { createIncomeWorker } from 'virtual:mower-income'
import { packNativeIncomeResult } from './incomeTransfer'

export const hasIncomeWasm = typeof createIncomeWorker === 'function'

export function dialogIncomeWorker(createTS, reportEngine, forceTS = false) {
  const supported =
    typeof WebAssembly !== 'undefined' &&
    typeof structuredClone === 'function' &&
    typeof globalThis.AbortSignal?.timeout === 'function' &&
    typeof globalThis.AbortSignal?.prototype?.throwIfAborted === 'function'
  const fallback = (error) => {
    reportEngine(error ? 'TypeScript（Wasm 初始化失败）' : 'TypeScript')
    return createTS()
  }
  if (forceTS || !hasIncomeWasm || !supported) return fallback()
  try {
    const worker = createIncomeWorker({
      createFallbackWorker: fallback,
      initializationFallbackOnly: true,
      prepareFull: packNativeIncomeResult
    })
    reportEngine('Rust/Wasm')
    return worker
  } catch (error) {
    return fallback(error)
  }
}
