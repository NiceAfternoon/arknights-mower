// Dedicated module Worker. One init loads a catalog for all subsequent requests.
// With transferReport enabled on init, successful full reports use 'recorded'
// with two transferred buffers. Other replies retain 'complete' or 'error'.
// Use Worker.terminate() to interrupt a synchronous run and discard the session.
import { sampled } from './request.mjs'
import { readRecorded, reply } from './report.mjs'

const encoder = new TextEncoder()

function encode(data) {
  return encoder.encode(
    JSON.stringify(data, (_, value) => {
      if (typeof value === 'number' && !Number.isFinite(value))
        throw new TypeError('演算输入含非有限数值')
      return value
    })
  )
}

async function load({ wasm, gameData, transferReport = false }) {
  if (wasm === undefined || typeof wasm === 'string') {
    const response = await fetch(wasm ?? new URL('./mower_riic.wasm', import.meta.url), {
      signal: AbortSignal.timeout(30000)
    })
    if (!response.ok) throw new Error('无法加载演算模块，HTTP ' + response.status)
    wasm = await response.arrayBuffer()
  }
  const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm)
  const { exports: lib } = await WebAssembly.instantiate(module)
  if (lib.riic_abi_version() !== 1) throw new Error('收益演算模块版本不兼容')
  const reportOperation =
    lib.riic_packed_report_version?.() === 2 ? 3 : lib.riic_report_version?.() === 1 ? 2 : 1
  const session = lib.riic_new()
  if (!session) throw new Error('无法创建演算会话')

  function execute(bytes, operation) {
    // Any allocation can grow memory and invalidate all previously created views.
    if (bytes.byteLength > 0x7fffffff) throw new RangeError('演算输入超出 Wasm 缓冲区上限')
    const input = lib.riic_prepare(session, bytes.byteLength) >>> 0
    if (!input) throw new Error('无法分配演算输入缓冲区')
    if (input + bytes.byteLength > lib.memory.buffer.byteLength)
      throw new WebAssembly.RuntimeError('演算输入缓冲区无效')
    new Uint8Array(lib.memory.buffer, input, bytes.byteLength).set(bytes)
    const length = lib.riic_execute(session, operation) >>> 0
    if (!length) throw new WebAssembly.RuntimeError('演算引擎异常')
    const output = lib.riic_output(session) >>> 0
    if (!output || output + length > lib.memory.buffer.byteLength)
      throw new WebAssembly.RuntimeError('演算输出缓冲区无效')
    try {
      const data = new Uint8Array(lib.memory.buffer, output, length)
      return operation === 2 || operation === 3
        ? readRecorded(data, transferReport)
        : { result: reply(data), transfers: [] }
    } finally {
      lib.riic_prepare(session, 0)
    }
  }

  try {
    const bytes =
      gameData === undefined || gameData instanceof ArrayBuffer
        ? new Uint8Array(gameData)
        : gameData instanceof Uint8Array
          ? gameData
          : encode(gameData)
    execute(bytes, 0)
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) lib.riic_free(session)
    throw error
  }
  return {
    request(command) {
      if (command.op === 'compile') command = sampled(command)
      else if (command.op === 'simulate') command.input = sampled(command.input)
      else if (command.op === 'simulate_batch' && Array.isArray(command.inputs))
        command.inputs = command.inputs.map(sampled)
      const full = command.op === 'simulate' && (command.detail ?? 'full') === 'full'
      return execute(encode(command), full ? reportOperation : 1)
    },
    close: () => lib.riic_free(session)
  }
}

let engine
async function run({ id, ...command }) {
  let response = { result: null, transfers: [] }
  if (command.op === 'init') {
    if (engine) throw new Error('游戏数据已经加载')
    engine = await load(command)
  } else if (command.op === 'close') {
    engine?.close()
    engine = undefined
  } else {
    if (!engine) throw new Error('请先加载游戏数据')
    response = engine.request(command)
  }
  const type = response.recorded ? 'recorded' : 'complete'
  self.postMessage({ id, type, result: response.result }, response.transfers)
  if (command.op === 'close') self.close()
}

// Preserve message order even when compile arrives during asynchronous initialization.
let pending = Promise.resolve()
self.onmessageerror = () => {
  // Deserialization failed before the request ID could be read.
  self.postMessage({ type: 'error', error: '演算请求传输失败', fatal: true })
  self.close()
}
self.onmessage = ({ data }) => {
  pending = pending
    .then(() => run(data))
    .catch((error) => {
      // An instance that trapped may contain partially updated data. Discard it as a unit.
      const fatal = error instanceof WebAssembly.RuntimeError
      if (fatal) engine = undefined
      self.postMessage({
        id: data?.id,
        type: 'error',
        error: error.message || String(error),
        fatal
      })
    })
}
