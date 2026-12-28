// Consecutive physical arrangements share a snapshot until a room or a bed changes.
// Store the numeric columns in IEEE 754 doubles so event endpoints and signed zero
// survive both Worker transfer and IndexedDB without rounding.
const pending = new WeakMap()
const segmentFormat = 'income-segments-1'
const timelineFormat = 'income-intervals-1'
const segmentFields = ['start', 'end', 'occupants', 'bedOccupants', 'morale', 'efficiencyPercent']

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function columns(keys) {
  return (
    Array.isArray(keys) &&
    !keys.includes(undefined) &&
    keys.every((key) => typeof key === 'string') &&
    new Set(keys).size === keys.length
  )
}

function numericBuffer(length) {
  // The ordinary wire format also handles reports too large for one contiguous buffer.
  try {
    return new Float64Array(length)
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

function sameColumns(row, keys) {
  if (!record(row)) return false
  return sameKeys(Object.keys(row), keys)
}
function sameKeys(columns, keys) {
  if (columns.length !== keys.length) return false
  for (let i = 0; i < columns.length; i++) if (columns[i] !== keys[i]) return false
  return true
}

function packIncomeSegments(report) {
  const rows = report?.segments
  if (
    !Array.isArray(rows) ||
    rows.length < 64 ||
    !record(rows[0]?.morale) ||
    !record(rows[0]?.efficiencyPercent)
  )
    return null
  const morale = Object.keys(rows[0].morale)
  const rooms = Object.keys(rows[0].efficiencyPercent)
  const width = 2 + morale.length + rooms.length
  const values = numericBuffer(rows.length * width)
  if (!values) return null
  const positions = []
  let offset = 0
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    // A new operator or differently ordered keys require the ordinary wire format.
    if (
      !sameColumns(row, segmentFields) ||
      typeof row.start !== 'number' ||
      typeof row.end !== 'number' ||
      !record(row.occupants) ||
      !record(row.bedOccupants) ||
      !sameColumns(row.morale, morale) ||
      !sameColumns(row.efficiencyPercent, rooms)
    )
      return null
    const previous = rows[i - 1]
    if (
      !previous ||
      previous.occupants !== row.occupants ||
      previous.bedOccupants !== row.bedOccupants
    )
      positions.push({ index: i, occupants: row.occupants, bedOccupants: row.bedOccupants })
    values[offset++] = row.start
    values[offset++] = row.end
    for (let j = 0; j < morale.length; j++) {
      const mood = row.morale[morale[j]]
      if (typeof mood !== 'number') return null
      values[offset++] = mood
    }
    for (let j = 0; j < rooms.length; j++) {
      const efficiency = row.efficiencyPercent[rooms[j]]
      if (typeof efficiency !== 'number') return null
      values[offset++] = efficiency
    }
  }
  return { format: segmentFormat, morale, rooms, values, positions }
}

function validSegments(packet) {
  const { morale, rooms, values, positions } = packet
  if (
    packet.format !== segmentFormat ||
    !columns(morale) ||
    !columns(rooms) ||
    !(values instanceof Float64Array) ||
    !Array.isArray(positions) ||
    positions[0]?.index !== 0
  )
    return false
  const count = values.length / (2 + morale.length + rooms.length)
  if (!Number.isInteger(count) || !count) return false
  let last = -1
  for (const position of positions) {
    if (
      !Number.isInteger(position?.index) ||
      position.index <= last ||
      position.index >= count ||
      !record(position.occupants) ||
      !record(position.bedOccupants)
    )
      return false
    last = position.index
  }
  return true
}

function expand({ morale, rooms, values, positions }) {
  const rows = []
  const moodTemplate = Object.fromEntries(morale.map((id) => [id, 0]))
  const efficiencyTemplate = Object.fromEntries(rooms.map((id) => [id, 0]))
  let offset = 0
  let group = 0
  while (offset < values.length) {
    if (positions[group + 1]?.index === rows.length) group++
    const { occupants, bedOccupants } = positions[group]
    const start = values[offset++]
    const end = values[offset++]
    const moods = { ...moodTemplate }
    const efficiencies = { ...efficiencyTemplate }
    for (let j = 0; j < morale.length; j++) moods[morale[j]] = values[offset++]
    for (let j = 0; j < rooms.length; j++) efficiencies[rooms[j]] = values[offset++]
    rows.push({
      start,
      end,
      occupants: { ...occupants },
      bedOccupants: { ...bedOccupants },
      morale: moods,
      efficiencyPercent: efficiencies
    })
  }
  return rows
}

function timelineTracks(data) {
  if (
    !Array.isArray(data?.facilityTracks) ||
    !Array.isArray(data.operatorTracks) ||
    data.facilityTracks.some((room) => !Array.isArray(room?.slots))
  )
    return null
  return [...data.facilityTracks.flatMap((room) => room.slots), ...data.operatorTracks]
}

function symbolValue(value) {
  return value == null || typeof value === 'string' || typeof value === 'boolean'
}

// Rows of each timeline track share a schema. A bit marks dictionary indices,
// including undefined fields. Actual numbers are copied verbatim, including -0.
function packTimelineRows(data) {
  const tracks = timelineTracks(data)
  if (!tracks || tracks.some((track) => !Array.isArray(track?.intervals))) return null
  const count = tracks.reduce((n, track) => n + track.intervals.length, 0)
  if (count < 2048) return null
  const keys = Object.keys(tracks.find((track) => track.intervals.length).intervals[0] ?? {})
  if (!keys.length || keys.length > 31) return null
  const values = numericBuffer(count * (keys.length + 1))
  if (!values) return null
  const symbols = new Map()
  let i = 0
  for (const track of tracks) {
    for (const row of track.intervals) {
      if (!sameColumns(row, keys)) return null
      const start = i++
      let mask = 0
      for (let j = 0; j < keys.length; j++) {
        const value = row[keys[j]]
        if (typeof value === 'number') values[i++] = value
        else {
          if (!symbolValue(value)) return null
          let index = symbols.get(value)
          if (index === undefined) symbols.set(value, (index = symbols.size))
          values[i++] = index
          mask |= 1 << j
        }
      }
      values[start] = mask
    }
  }
  const dictionary = Array.from(symbols.keys())
  // Replace the track arrays only after all rows have matched the schema.
  const header = (track) => ({ ...track, intervals: track.intervals.length })
  const packed = {
    ...data,
    facilityTracks: data.facilityTracks.map((room) => ({ ...room, slots: room.slots.map(header) })),
    operatorTracks: data.operatorTracks.map(header)
  }
  return { format: timelineFormat, keys, dictionary, values, data: packed }
}

function validTimeline({ values, keys, dictionary, data }) {
  const tracks = timelineTracks(data)
  if (
    !tracks ||
    !(values instanceof Float64Array) ||
    !columns(keys) ||
    !keys.length ||
    keys.length > 31 ||
    !Array.isArray(dictionary) ||
    !dictionary.every(symbolValue) ||
    tracks.some((track) => !Number.isSafeInteger(track?.intervals) || track.intervals < 0) ||
    tracks.reduce((sum, track) => sum + track.intervals, 0) * (keys.length + 1) !== values.length
  )
    return false
  for (let i = 0; i < values.length; i += keys.length + 1) {
    const mask = values[i]
    if (!Number.isInteger(mask) || mask < 0 || mask >= 2 ** keys.length) return false
    for (let j = 0; j < keys.length; j++) {
      if (!(mask & (1 << j))) continue
      const index = values[i + j + 1]
      if (!Number.isInteger(index) || index < 0 || index >= dictionary.length) return false
    }
  }
  return true
}

function expandTimeline({ values, keys, dictionary, data: header }) {
  // A queued IndexedDB write can still own the header when the user opens the chart.
  const data = structuredClone(header)
  let offset = 0
  const shape = Object.fromEntries(keys.map((key) => [key, undefined]))
  for (const track of timelineTracks(data)) {
    const rows = []
    for (let k = 0; k < track.intervals; k++) {
      const mask = values[offset++]
      const row = { ...shape }
      for (let j = 0; j < keys.length; j++) {
        const value = values[offset++]
        row[keys[j]] = mask & (1 << j) ? dictionary[value] : value
      }
      rows.push(row)
    }
    track.intervals = rows
  }
  return data
}
const transactionFormat = 'income-transactions-1'
const resourceFields = ['time', 'type', 'delta']
const entryFields = ['reason', 'delta']

// transact() records every change three times. Pack only an exact correspondence,
// preserving the order of other events and their shared order objects.
function packTransactions(production) {
  const { events, ledger } = production ?? {}
  const count = ledger?.entries?.length
  // Packing a sparse ledger costs more than copying the remaining events.
  if (
    !Array.isArray(events) ||
    !record(ledger) ||
    !Array.isArray(ledger.entries) ||
    count < 512 ||
    count * 3 < events.length ||
    !Array.isArray(ledger.appliedReasons) ||
    ledger.appliedReasons.length !== count
  )
    return
  const values = [],
    other = [],
    templates = [],
    latest = new Map()
  let cursor = 0
  for (let i = 0; i < events.length; i++) {
    if (!Object.hasOwn(events, i)) return
    const event = events[i]
    if (!event?.delta || !sameColumns(event, resourceFields)) {
      other.push(event)
      continue
    }
    const { time, type, delta } = event
    const entry = ledger.entries[cursor]
    if (
      typeof time !== 'number' ||
      typeof type !== 'string' ||
      !sameColumns(entry, entryFields) ||
      entry.reason !== String(cursor + 1) + ':' + type ||
      entry.reason !== ledger.appliedReasons[cursor] ||
      !record(delta) ||
      entry.delta === delta
    )
      return
    const keys = Object.keys(delta)
    if (!sameColumns(entry.delta, keys)) return
    let index = latest.get(type)
    if (index === undefined || !sameKeys(keys, templates[index].keys)) {
      index = templates.length
      latest.set(type, index)
      templates.push({ type, keys })
    }
    values.push(i, time, index)
    for (const key of keys) {
      const n = delta[key]
      if (typeof n !== 'number' || !Object.is(n, entry.delta[key])) return
      values.push(n)
    }
    cursor++
  }
  if (cursor !== count || templates.length > count / 2) return
  const packed = numericBuffer(values.length)
  if (!packed) return
  packed.set(values)
  return { format: transactionFormat, count, values: packed, other, templates }
}

function restoreTransactions(production) {
  const packet = production?.events
  if (packet == null || Array.isArray(packet)) return
  const { count, values, other, templates } = packet
  const invalid = () => {
    throw new Error('演算资源流水数据格式不兼容')
  }
  if (
    packet.format !== transactionFormat ||
    !(values instanceof Float64Array) ||
    !values.length ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    count * 3 > values.length ||
    !Array.isArray(other) ||
    !Array.isArray(templates) ||
    templates.includes(undefined) ||
    !record(production.ledger) ||
    !Array.isArray(production.ledger.entries) ||
    production.ledger.entries.length ||
    !Array.isArray(production.ledger.appliedReasons) ||
    production.ledger.appliedReasons.length ||
    !templates.every((t) => typeof t?.type === 'string' && columns(t.keys))
  )
    invalid()
  // Verify all offsets before exposing either view. Row n has exactly n
  // deltas before it. The remaining predecessors must be ordinary events.
  let next = 0,
    n = 0
  for (let i = 0; i < values.length; n++) {
    const index = values[i],
      id = values[i + 2]
    if (
      !Number.isInteger(index) ||
      index < next ||
      index - n > other.length ||
      !Number.isInteger(id) ||
      id < 0 ||
      id >= templates.length
    )
      invalid()
    next = index + 1
    i += 3 + templates[id].keys.length
    if (i > values.length) invalid()
  }
  if (n !== count) invalid()

  const ledger = production.ledger
  const views = {
    events: () => {
      unpack()
      return production.events
    },
    ledger: () => {
      unpack()
      return production.ledger
    }
  }
  const owns = (key) => Object.getOwnPropertyDescriptor(production, key)?.get === views[key]
  const intact = () => owns('events') && owns('ledger')
  pending.set(production, { key: 'events', packet, ledger, intact })
  // Both arrays reference the same encoded transactions. Expand together
  // on the first read or write so no write is lost when the peer is read.
  function unpack() {
    const events = [],
      entries = [],
      appliedReasons = []
    let offset = 0
    const shapes = templates.map((t) => Object.fromEntries(t.keys.map((k) => [k, 0])))
    for (let i = 0; i < values.length;) {
      const index = values[i++],
        time = values[i++],
        id = values[i++]
      while (events.length < index) events.push(other[offset++])
      const { type, keys } = templates[id]
      const delta = { ...shapes[id] }
      for (const key of keys) delta[key] = values[i++]
      const reason = String(entries.length + 1) + ':' + type
      events.push({ time, type, delta })
      entries.push({ reason, delta: { ...delta } })
      appliedReasons.push(reason)
    }
    while (offset < other.length) events.push(other[offset++])
    // A consumer can delete or redefine either property before reading its peer.
    if (owns('events')) publish(production, 'events', events)
    if (owns('ledger')) publish(production, 'ledger', { ...ledger, entries, appliedReasons })
    pending.delete(production)
  }
  for (const [key, get] of Object.entries(views)) {
    Object.defineProperty(production, key, {
      configurable: true,
      enumerable: true,
      get,
      set(value) {
        unpack()
        production[key] = value
      }
    })
  }
}

// The Worker hands over ownership of the numeric buffers exactly once.
// Keep short reports or an unexpected schema in their ordinary cloneable form.
// The native adapter checks the compact column lengths, values and position
// indexes before this conversion. Keep archive v2 and lazy decoding. A growing
// operator set needs the original row shape, without filling earlier intervals.
export function packNativeIncomeResult(result, expandSegments) {
  const report = result.simulationReport
  const packet = report.compactSegments
  if (packet && packet.indexes.length && packet.widths.every((n) => n === packet.operators.length)) {
    const { times, indexes, operators: morale, rooms, moods, efficiency } = packet
    const values = numericBuffer(times.length + moods.length + efficiency.length)
    if (!values) throw new Error('演算报告超出可用内存')
    const positions = []
    let offset = 0
    let mood = 0
    let rate = 0
    for (let i = 0; i < indexes.length; i++) {
      if (indexes[i] !== indexes[i - 1]) {
        const [occupants, bedOccupants] = packet.positions[indexes[i]]
        positions.push({ index: i, occupants, bedOccupants })
      }
      values[offset++] = times[i * 2]
      values[offset++] = times[i * 2 + 1]
      for (let j = 0; j < morale.length; j++) values[offset++] = moods[mood++]
      for (let j = 0; j < rooms.length; j++) values[offset++] = efficiency[rate++]
    }
    report.segments = { format: segmentFormat, morale, rooms, values, positions }
    delete report.compactSegments
  } else {
    result = expandSegments(result)
  }
  packIncomeResult(result)
  return result
}

export function packIncomeResult(result) {
  if (!result?.success) return []
  const transfers = []
  const segments = packIncomeSegments(result.simulationReport)
  if (segments) {
    result.simulationReport.segments = segments
    transfers.push(segments.values.buffer)
  }
  const timeline = result.timelineData && packTimelineRows(result.timelineData)
  if (timeline) {
    result.timelineData = timeline
    transfers.push(timeline.values.buffer)
  }
  const production = result.simulationReport?.production
  const transactions = packTransactions(production)
  if (transactions) {
    production.events = transactions
    production.ledger = { ...production.ledger, entries: [], appliedReasons: [] }
    transfers.push(transactions.values.buffer)
  }
  return transfers
}

function publish(target, key, value) {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    configurable: true,
    enumerable: true
  })
}

function defer(target, key, packet, decode) {
  const replace = (value) => {
    publish(target, key, value)
    pending.delete(target)
    return value
  }
  const get = () => replace(decode(packet))
  const intact = () => Object.getOwnPropertyDescriptor(target, key)?.get === get
  pending.set(target, { key, packet, intact })
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get,
    set: replace
  })
}

export function restoreIncomeResult(result) {
  const report = result?.simulationReport
  const segments = report && !pending.has(report) ? report.segments : undefined
  const timeline = result && !pending.has(result) ? result.timelineData : undefined
  const packedSegments = segments != null && !Array.isArray(segments)
  const packedTimeline = timeline && Object.hasOwn(timeline, 'format')
  if (packedSegments && !validSegments(segments)) throw new Error('演算分段数据格式不兼容')
  if (packedTimeline && (timeline.format !== timelineFormat || !validTimeline(timeline)))
    throw new Error('演算时间轴数据格式不兼容')
  if (!pending.has(report?.production)) restoreTransactions(report?.production)
  if (packedSegments) defer(report, 'segments', segments, expand)
  else if (Array.isArray(segments)) {
    // A short or nonuniform report may still share consecutive Worker snapshots.
    // Clone from the end so each row keeps its own writable positions.
    for (let i = segments.length - 1; i > 0; i--) {
      const row = segments[i],
        previous = segments[i - 1]
      if (row?.occupants && row.occupants === previous?.occupants)
        row.occupants = { ...row.occupants }
      if (row?.bedOccupants && row.bedOccupants === previous?.bedOccupants)
        row.bedOccupants = { ...row.bedOccupants }
    }
  }
  if (packedTimeline) defer(result, 'timelineData', timeline, expandTimeline)
}

export function pendingIncomePacket(target, key) {
  const entry = pending.get(target)
  if (!entry?.intact()) return
  if (key === 'ledger' && entry.key === 'events') return entry.ledger
  return entry.key === key ? entry.packet : undefined
}
