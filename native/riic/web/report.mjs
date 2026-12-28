const decoder = new TextDecoder('utf-8', { fatal: true })
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1

// The reference Worker creates these keys even when the value is undefined.
// JSON cannot carry them. Preserve explicit nulls and all supplied values.
function intervalFields(intervals) {
  for (const item of intervals) {
    if (!Object.hasOwn(item, 'startMorale')) item.startMorale = undefined
    if (!Object.hasOwn(item, 'endMorale')) item.endMorale = undefined
    if (!Object.hasOwn(item, 'efficiencyPercent')) item.efficiencyPercent = undefined
  }
}

export function browserResult(result) {
  for (const issue of result?.diagnostics ?? []) {
    if (!Object.hasOwn(issue, 'severity')) issue.severity = undefined
  }
  const inputs = result?.simulationReport?.inputs
  const assumptions = result?.simulationReport?.production?.assumptions
  if (assumptions && !Object.hasOwn(assumptions, 'droneRoomId')) assumptions.droneRoomId = undefined
  if (inputs?.options && !Object.hasOwn(inputs.options, 'observeInterval'))
    inputs.options.observeInterval = undefined
  for (const room of inputs?.schedule?.rooms ?? []) {
    if (!Object.hasOwn(room, 'product')) room.product = undefined
    for (const slot of room.slots) {
      if (!Object.hasOwn(slot, 'groupBindings')) slot.groupBindings = undefined
      if (!Object.hasOwn(slot, 'metadata')) slot.metadata = undefined
    }
  }
  for (const track of result?.timelineData?.facilityTracks ?? []) {
    for (const slot of track.slots) intervalFields(slot.intervals)
  }
  for (const track of result?.timelineData?.operatorTracks ?? []) intervalFields(track.intervals)
  return result
}

export function reply(bytes) {
  const response = JSON.parse(decoder.decode(bytes))
  if (!response || Object.keys(response).length !== 1) throw new Error('演算响应格式无效')
  if (Object.hasOwn(response, 'error')) throw new Error(response.error)
  if (!Object.hasOwn(response, 'result')) throw new Error('演算响应格式无效')
  return response.result
}

function invalid() {
  throw new Error('演算分段数据格式不兼容')
}

// Only the Worker owns the Wasm memory. Transfer two independent buffers so
// the receiver parses the ledger once and the numeric views stay aligned.
export function readRecorded(bytes, transferReport = false) {
  if (bytes[0] === 0x7b) {
    const result = reply(bytes)
    if (result?.success !== false) invalid()
    return { result, transfers: [] }
  }
  if (bytes.length < 32) invalid()
  const start = 32 + new DataView(bytes.buffer, bytes.byteOffset, 32).getUint32(8, true)
  if (start <= 32 || start > bytes.length) invalid()
  const buffer = bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + bytes.length)
  if (transferReport) {
    const metadata = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + start)
    return { recorded: true, result: { metadata, buffer }, transfers: [metadata, buffer] }
  }
  return { result: decodeReport(bytes.subarray(0, start), buffer), transfers: [buffer] }
}

export function receiveRecorded(packet) {
  if (!(packet?.metadata instanceof ArrayBuffer) || !(packet.buffer instanceof ArrayBuffer))
    invalid()
  return decodeReport(new Uint8Array(packet.metadata), packet.buffer)
}

// Slot names come from the room catalog, never from a plan. Check each
// placement before turning cell numbers into object keys.
function unpackPositions(table) {
  const { slots, operators, rows } = table ?? {}
  if (
    !Array.isArray(rows) ||
    !Array.isArray(operators) ||
    !Array.isArray(slots) ||
    !slots.length ||
    !slots.every((k) => typeof k === 'string' && /^[a-z0-9_]+_[0-9]+$/.test(k)) ||
    new Set(slots).size !== slots.length ||
    !operators.every((v) => typeof v === 'string')
  )
    invalid()
  const total = slots.length * operators.length
  if (!Number.isSafeInteger(total)) invalid()
  const seen = new Uint32Array(slots.length)
  for (let i = 0; i < rows.length; i++) {
    const pair = rows[i]
    if (!Array.isArray(pair) || pair.length !== 2) invalid()
    for (let j = 0; j < 2; j++) {
      const assigned = pair[j]
      if (!Array.isArray(assigned)) invalid()
      // Build each dictionary in one pass. Adding dozens of properties
      // individually slows down every later copy of this layout in V8.
      pair[j] = Object.fromEntries(
        assigned.map((cell) => {
          if (!Number.isSafeInteger(cell) || cell < 0 || cell >= total) invalid()
          const slot = cell % slots.length
          if (seen[slot] === i + 1) invalid()
          seen[slot] = i + 1
          return [slots[slot], operators[Math.floor(cell / slots.length)]]
        })
      )
    }
  }
  return rows
}

function unpackTimeline(timeline) {
  const templates = timeline?.intervalTemplates
  if (
    !Array.isArray(templates) ||
    !Array.isArray(timeline.operatorTracks) ||
    !Array.isArray(timeline.facilityTracks)
  )
    invalid()
  delete timeline.intervalTemplates
  for (const template of templates) {
    if (
      !Array.isArray(template) ||
      template.length !== 9 ||
      !template.slice(0, 6).every((v) => typeof v === 'string') ||
      !Number.isSafeInteger(template[6]) ||
      template[6] < 0 ||
      typeof template[7] !== 'string' ||
      typeof template[8] !== 'boolean'
    )
      invalid()
  }
  function expand(rows) {
    if (!Array.isArray(rows)) invalid()
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      if (!Array.isArray(row) || row.length !== 9) invalid()
      const [idx, id, start, end, duration, a, b, e, status] = row
      if (
        !Number.isInteger(idx) ||
        idx < 0 ||
        idx >= templates.length ||
        typeof id !== 'string' ||
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        !Number.isFinite(duration) ||
        (a !== null && !Number.isFinite(a)) ||
        (b !== null && !Number.isFinite(b)) ||
        (e !== null && !Number.isFinite(e)) ||
        typeof status !== 'string'
      )
        invalid()
      const [
        operatorId,
        operatorName,
        avatarUrl,
        roomId,
        roomName,
        roomType,
        slotIndex,
        slotKey,
        isDormitory
      ] = templates[idx]
      const v = {
        id,
        start,
        end,
        duration,
        operatorId,
        operatorName,
        avatarUrl,
        roomId,
        roomName,
        roomType,
        slotIndex,
        slotKey,
        isDormitory
      }
      if (a !== null) v.startMorale = a
      if (b !== null) v.endMorale = b
      if (e !== null) v.efficiencyPercent = e
      v.status = status
      rows[i] = v
    }
  }
  for (const f of timeline.facilityTracks) {
    if (!Array.isArray(f?.slots)) invalid()
    for (const s of f.slots) expand(s?.intervals)
  }
  for (const o of timeline.operatorTracks) expand(o?.intervals)
}

function unpackLedger(production) {
  const { events, ledger } = production ?? {}
  const range = ledger?.entries,
    labels = ledger?.appliedReasons
  if (
    !Array.isArray(events) ||
    !Array.isArray(range) ||
    range.length !== 2 ||
    !Array.isArray(labels) ||
    !labels.every((x) => typeof x === 'string')
  )
    invalid()
  const [first, count] = range
  if (
    !Number.isSafeInteger(first) ||
    first < 0 ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > events.length ||
    !Number.isSafeInteger(first + count)
  )
    invalid()
  const entries = new Array(count),
    reasons = new Array(count)
  let n = 0
  for (let i = 0; i < events.length; i++) {
    const row = events[i]
    if (!Array.isArray(row)) {
      if (!Number.isFinite(row?.time) || typeof row.type !== 'string') invalid()
      continue
    }
    const [time, label, delta] = row
    if (
      row.length !== 3 ||
      n >= count ||
      !Number.isFinite(time) ||
      !Number.isInteger(label) ||
      label < 0 ||
      label >= labels.length ||
      !delta ||
      typeof delta !== 'object' ||
      Array.isArray(delta) ||
      !Object.values(delta).every(Number.isFinite)
    )
      invalid()
    const type = labels[label],
      reason = first + n + ':' + type
    events[i] = { time, type, delta }
    // Consumers may change a ledger entry independently of its event.
    entries[n] = { reason, delta: { ...delta } }
    reasons[n++] = reason
  }
  if (n !== count) invalid()
  ledger.entries = entries
  ledger.appliedReasons = reasons
}

function decodeReport(bytes, buffer) {
  if (bytes.length < 32) invalid()
  const version = decoder.decode(bytes.subarray(0, 8))
  if (version !== 'RIICTBL1' && version !== 'RIICTBL2') invalid()
  const header = new DataView(bytes.buffer, bytes.byteOffset, 32)
  const start = 32 + header.getUint32(8, true)
  const timeCount = header.getUint32(12, true)
  const rows = header.getUint32(16, true)
  const widthCount = header.getUint32(20, true)
  const moodCount = header.getUint32(24, true)
  const rateCount = header.getUint32(28, true)
  if (
    start === 32 ||
    timeCount !== 2 * rows ||
    widthCount !== rows ||
    bytes.length !== start ||
    buffer.byteLength !== 8 * (timeCount + rows + moodCount + rateCount)
  )
    invalid()
  const result = reply(bytes.subarray(32, start))
  const packet = result?.simulationReport?.compactSegments
  if (
    result?.success !== true ||
    !Array.isArray(packet?.operators) ||
    !Array.isArray(packet.rooms) ||
    packet.rooms.length * rows !== rateCount
  )
    invalid()

  if (version === 'RIICTBL2') {
    packet.positions = unpackPositions(packet.positions)
    unpackTimeline(result.timelineData)
    unpackLedger(result.simulationReport.production)
  } else if (!Array.isArray(packet.positions)) invalid()

  const times = new Float64Array(buffer, 0, timeCount)
  const indexes = new Uint32Array(buffer, times.byteLength, rows)
  const widths = new Uint32Array(buffer, indexes.byteOffset + indexes.byteLength, rows)
  const moods = new Float64Array(buffer, widths.byteOffset + widths.byteLength, moodCount)
  const efficiency = new Float64Array(buffer, moods.byteOffset + moods.byteLength, rateCount)
  if (!littleEndian) {
    const view = new DataView(buffer)
    for (const column of [times, indexes, widths, moods, efficiency]) {
      for (let i = 0; i < column.length; i++) {
        const offset = column.byteOffset + column.BYTES_PER_ELEMENT * i
        column[i] =
          column instanceof Uint32Array
            ? view.getUint32(offset, true)
            : view.getFloat64(offset, true)
      }
    }
  }
  let used = 0
  for (let i = 0; i < rows; i++) {
    if (indexes[i] >= packet.positions.length || widths[i] > packet.operators.length) invalid()
    used += widths[i]
  }
  if (used !== moodCount) invalid()
  Object.assign(packet, { times, indexes, moods, widths, efficiency })
  return result
}
