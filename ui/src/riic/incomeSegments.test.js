import { expect, it } from 'vitest'
import { calculateIncome } from './incomeWorker'
import { defaultIncomeSettings } from './income'
import { createIncomeSession } from './incomeSession'

it('transfers every sample, without expanding the report in the session', async () => {
  const plan = {
    default: 'plan1',
    conf: { workaholic: '杜林' },
    backup_plans: [],
    plan1: {
      room_1_1: { name: '制造站', product: 'gold', plans: [{ agent: '杜林', replacement: [] }] },
      room_1_3: { name: '发电站', plans: [] }
    }
  }
  const settings = {
    ...defaultIncomeSettings(),
    expectationMode: false,
    seed: 42,
    operatorMode: 'maximum',
    inventorySource: 'manual',
    weightMode: 'custom',
    warmupDays: 1,
    sampleDays: 2
  }
  const baseline = calculateIncome(plan, settings)
  expect(baseline.success, baseline.error).toBe(true)
  const worker = { terminate() {}, postMessage() {} }
  let done
  const session = createIncomeSession({
    createWorker: () => worker,
    update(state) {
      if (state.running === false) done = state
    }
  })
  session.start(plan, settings)
  // Install the same handler used by the production Worker in a Node test.
  const previous = globalThis.self
  let wire, sent
  try {
    globalThis.self = {
      postMessage(message, transfer) {
        if (message.type === 'progress') return
        sent = transfer
        wire = structuredClone(message, { transfer })
      }
    }
    const { vi } = await import('vitest')
    vi.resetModules()
    await import('./incomeWorker')
    globalThis.self.onmessage({ data: { plan, settings } })
  } finally {
    if (previous === undefined) delete globalThis.self
    else globalThis.self = previous
  }
  expect(wire.type, wire.error).toBe('complete')
  expect(sent?.length).toBeGreaterThan(0)
  expect(sent[0].byteLength).toBe(0)
  const report = wire.result.simulationReport
  expect(report.segments.length).toBe(baseline.simulationReport.segments.length)
  worker.onmessage({ data: wire })
  expect(done.error).toBeFalsy()
  expect(Object.getOwnPropertyDescriptor(report, 'segments').get).toBeTypeOf('function')
  expect(done.result).toStrictEqual(baseline)
}, 30000)
import {
  createIncomeSegmentRecorder,
  incomeSegments,
  pendingIncomePacket,
  restoreIncomeResult,
  timelineSamples
} from './incomeSegments'
import { buildTimelineData } from './vendor/workbench/timeline/timelineModel'
import { incomeStability } from './incomeStability'

function samples() {
  return Array.from({ length: 1030 }, (_, i) => ({
    start: 23.9375 + i / 1024,
    end: 23.9375 + (i + 1) / 1024,
    occupants: { room_1_1_1: i < 125 ? 'A' : 'B' },
    bedOccupants: { dormitory_1_1: i < 125 ? 'B' : 'A' },
    morale: {
      A: i === 117 ? -0 : 12 + i / 1024,
      B: i === 129 ? 0 : 13,
      ...(i >= 1026 ? { C: 15 } : {})
    },
    efficiencyPercent: { room_1_1: 100 + i / 64 }
  }))
}

it('retains all sampling boundaries and keeps timeline and half-window summaries exact', () => {
  const report = {
    assumptions: { warmupHours: 24, sampleHours: 1 },
    elapsedHours: 25,
    rooms: [
      { roomId: 'room_1_1', roomType: 'manufacture' },
      { roomId: 'dormitory_1', roomType: 'dormitory' }
    ],
    segments: samples()
  }
  const recorder = createIncomeSegmentRecorder()
  report.segments.forEach(recorder.record)
  const packet = recorder.finish()
  expect(packet.blocks).toHaveLength(3)
  expect(packet.positions).toHaveLength(2)
  const endpoints = []
  const segments = timelineSamples(packet, 24, endpoints)
  expect(incomeStability({ ...report, segments })).toStrictEqual(incomeStability(report))
  expect(endpoints.length).toBeLessThan(report.segments.length)
  expect(buildTimelineData({ ...report, segments: endpoints })).toStrictEqual(
    buildTimelineData(report)
  )
  const result = { simulationReport: { segments: packet } }
  restoreIncomeResult(result)
  const saved = result.simulationReport
  expect(Array.from(incomeSegments(saved))).toStrictEqual(report.segments)
  expect(pendingIncomePacket(saved, 'segments')).toBe(packet)
  expect(saved.segments).toStrictEqual(report.segments)
  saved.segments[1].occupants.room_1_1_1 = 'C'
  expect(saved.segments[0].occupants.room_1_1_1).toBe('A')
  expect(pendingIncomePacket(saved, 'segments')).toBeUndefined()
})

it('rejects truncated numeric blocks and invalid position offsets before publishing a result', () => {
  const recorder = createIncomeSegmentRecorder()
  samples().forEach(recorder.record)
  const packet = recorder.finish()
  const damaged = structuredClone(packet)
  damaged.blocks[0].values = damaged.blocks[0].values.slice(1)
  expect(() => restoreIncomeResult({ simulationReport: { segments: damaged } })).toThrow('分段')
  packet.positions[1].index = 0
  expect(() => restoreIncomeResult({ simulationReport: { segments: packet } })).toThrow('分段')
})
