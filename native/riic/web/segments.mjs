// Corresponds to Record::compact. A new operator extends the tracked prefix
// only from that interval onwards. Never backfill earlier intervals.
function check(condition, column) {
  if (!condition) throw Error('Invalid compactSegments.' + column)
}

const dictionary = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !ArrayBuffer.isView(value)

export function compactRows(packet) {
  check(dictionary(packet), 'packet')
  const { times, positions, indexes, operators, widths, moods, rooms, efficiency } = packet
  const fields = { times, positions, indexes, operators, widths, moods, rooms, efficiency }
  for (const key of ['positions', 'operators', 'rooms']) check(Array.isArray(fields[key]), key)
  for (const key of ['times', 'moods', 'efficiency'])
    check(Array.isArray(fields[key]) || fields[key] instanceof Float64Array, key)
  for (const key of ['indexes', 'widths'])
    check(Array.isArray(fields[key]) || fields[key] instanceof Uint32Array, key)
  for (const key of Object.keys(packet)) check(Object.hasOwn(fields, key), key)
  for (const [key, ids] of Object.entries({ operators, rooms })) {
    check(ids.every((id) => typeof id === 'string') && new Set(ids).size === ids.length, key)
  }
  const length = indexes.length
  check(times.length === 2 * length, 'times')
  check(widths.length === length, 'widths')
  check(efficiency.length === rooms.length * length, 'efficiency')
  let count = 0
  let lastIndex = -1
  for (let i = 0; i < length; i++) {
    const width = widths[i]
    check(
      Number.isInteger(width) && width >= (widths[i - 1] ?? 0) && width <= operators.length,
      'widths[' + i + ']'
    )
    count += width
    check(Number.isInteger(indexes[i]) && indexes[i] >= 0, 'indexes[' + i + ']')
    if (indexes[i] > lastIndex) {
      check(indexes[i] === ++lastIndex, 'indexes[' + i + ']')
      const pair = positions[lastIndex]
      check(
        Array.isArray(pair) && pair.length === 2 && pair.every(dictionary),
        'positions[' + lastIndex + ']'
      )
    }
  }
  check(positions.length === lastIndex + 1, 'positions')
  check(count === moods.length, 'moods')
  for (const [key, values] of Object.entries({ times, moods, efficiency })) {
    for (let i = 0; i < values.length; i++) check(Number.isFinite(values[i]), key)
  }

  // Materialize just the row being compared. Shared placements are read-only.
  return {
    length,
    *[Symbol.iterator]() {
      let mood = 0
      let rate = 0
      let template = {}
      // Start with neutral fields so V8 can store mixed integers and doubles
      // without converting every property to a boxed double. Fill before yield.
      const rates = Object.fromEntries(rooms.map((room) => [room, null]))
      for (let i = 0; i < length; i++) {
        const [occupants, bedOccupants] = positions[indexes[i]]
        if (widths[i] !== widths[i - 1])
          template = Object.fromEntries(operators.slice(0, widths[i]).map((name) => [name, null]))
        const morale = { ...template }
        const efficiencyPercent = { ...rates }
        for (let k = 0; k < widths[i]; k++) morale[operators[k]] = moods[mood++]
        for (const room of rooms) efficiencyPercent[room] = efficiency[rate++]
        yield {
          start: times[i * 2],
          end: times[i * 2 + 1],
          occupants,
          bedOccupants,
          morale,
          efficiencyPercent
        }
      }
    }
  }
}

// Repeated placements share their dictionaries. Treat them as read-only.
export function iterSegments(result) {
  const report = result?.simulationReport
  if (!report) throw new Error('需要完整的演算报告')
  if (Array.isArray(report.segments)) {
    if (Object.hasOwn(report, 'compactSegments')) throw new Error('演算分段格式冲突')
    return report.segments.values()
  }
  return compactRows(report.compactSegments)[Symbol.iterator]()
}

export function expandSegments(result) {
  const report = result?.simulationReport
  if (!report) return result
  const rows = iterSegments(result)
  if (Array.isArray(report.segments)) return result
  const { compactSegments, ...rest } = report
  // The editable UI report owns both dictionaries for each row. A consumer
  // working directly from iterSegments can instead share their storage.
  const segments = Array.from(rows, (row) => {
    row.occupants = { ...row.occupants }
    row.bedOccupants = { ...row.bedOccupants }
    return row
  })
  return { ...result, simulationReport: { ...rest, segments } }
}
