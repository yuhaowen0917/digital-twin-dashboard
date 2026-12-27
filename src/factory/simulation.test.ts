import { locatePart, tourShot } from './tracking'
import { expect, it } from 'vitest'
import {
  circuit,
  lines,
  machines,
  arms,
  packers,
  perLine,
  forward,
  pickup,
  depot,
  roadPoint,
  routes,
  packersPerLine,
  spacing,
  stationPeriod,
  railSpeed,
  armService,
  taktSeconds,
  packSeconds,
  palletSize,
  palletInterval,
  fleet,
  railPose,
  doorPose,
} from './layout'
import { Dispatch, Factory, location } from './simulation'

it('assigns unique machines and aligns every pickup station with its loop', () => {
  expect(new Set(machines.map((m) => m.id)).size).toBe(216)
  expect(arms.flatMap((arm) => arm.served)).toEqual(machines)
  for (const arm of arms) {
    expect(arm.served.every((m) => m.line === arm.line && m.stage === arm.stage)).toBe(true)
    expect(
      arm.served.length * armService + (3 * (arm.right - arm.left)) / railSpeed,
    ).toBeLessThanOrEqual(taktSeconds)
  }
  expect(packSeconds * palletSize).toBeLessThanOrEqual(stationPeriod)
  expect(fleet.length).toBeGreaterThan(lines.length)
  for (const line of lines) {
    expect(machines.filter((m) => m.line === line)).toHaveLength(perLine)
    const stations = packers.filter((p) => p.line === line)
    expect(stations).toHaveLength(packersPerLine)
    for (const p of stations)
      expect(roadPoint(line.route, pickup(p.index))).toEqual({ x: p.x, z: line.z + 17 })
    expect(roadPoint(line.route, depot)).toEqual({ x: 0, z: line.z + 23 })
  }
})

it('reaches every assigned door within the rail speed limit', () => {
  for (const arm of arms) {
    const positions = new Set<number>()
    let previous = railPose(arm, 0).x
    let peakSpeed = 0
    for (let tick = 1; tick <= taktSeconds * 20; tick++) {
      const { x, phase } = railPose(arm, tick / 20)
      if (phase > 0 && phase < armService) positions.add(x)
      peakSpeed = Math.max(peakSpeed, Math.abs(x - previous) * 20)
      previous = x
    }
    expect(peakSpeed).toBeLessThanOrEqual(railSpeed)
    expect(positions).toEqual(new Set(arm.served.map((m) => m.x - 0.42)))
  }
})

it('opens only the docked machine and closes before each rail move', () => {
  const arm = arms[0]
  for (const [i, arrival] of [0, 14.5, 29].entries()) {
    const at = (elapsed: number) => railPose(arm, arrival + elapsed)
    for (const t of [0, 0.375, 0.75, 1.6, 5, 8.4, 9.25, 9.625]) {
      const pose = at(t)
      expect(pose.target).toBe(arm.served[i])
      expect(pose.x).toBeCloseTo(arm.served[i].x - 0.42)
      expect(doorPose(pose.phase).open).toBe(t === 0 ? 0 : t === 0.375 || t === 9.625 ? 0.5 : 1)
    }
    for (const t of [10, 11, 14]) {
      expect(at(t).target).toBeUndefined()
      expect(doorPose(at(t).phase).open).toBe(0)
    }
  }
  expect(railPose(arm, taktSeconds)).toEqual(railPose(arm, 0))
})

it('retains the red light until recovery even after acknowledging a fault', () => {
  const factory = new Factory()
  const alarm = factory.active.find((a) => a.severity === 'red')!
  factory.acknowledge(alarm.id)
  factory.advance(1)
  expect(factory.lights[alarm.machine]).toBe('red')
  expect(factory.active).toContain(alarm)
  factory.advance(alarm.start + 93 - 1)
  expect(factory.history).toContainEqual({ ...alarm, ack: true, end: alarm.start + 93 })
  expect(factory.active).not.toContain(alarm)
  expect(factory.lights[alarm.machine]).not.toBe('red')
})

it('dispatches full pallets and serializes pickup at a shared station', () => {
  const dispatch = new Dispatch()
  const target = packers[packersPerLine]
  const available = dispatch.cars.filter((c) => c.route === target.line.route)
  const distance = (position: number) => forward(position, pickup(target.index))
  const nearest = available.sort((a, b) => distance(a.position) - distance(b.position))[0]
  const pallet = (id: number) => ({
    id,
    parts: Array.from({ length: palletSize }, (_, i) => ({
      id: id * 12 + i,
      born: 0,
      path: [0, 12, 24],
    })),
  })
  dispatch.enqueue(target.index, pallet(1))
  expect(nearest.task?.station).toBe(target.index)
  dispatch.enqueue(target.index, pallet(2), true)
  expect(dispatch.queue).toHaveLength(1)
  expect(() => dispatch.enqueue(target.index, { id: 3, parts: [] })).toThrow()
  expect(dispatch.cars.filter((c) => c.task)).toHaveLength(1)
  for (let i = 0; i < 8000; i++) dispatch.advance()
  expect(dispatch.queue).toHaveLength(0)
  expect(dispatch.cars.reduce((n, c) => n + c.completed, 0)).toBe(2)
})

it('keeps clearance through turns and reconciles light counts over an hour', () => {
  const factory = new Factory()
  let minGap = Infinity
  let physicalGap = Infinity
  const groups = routes.map((route) => factory.dispatch.cars.filter((c) => c.route === route))
  let maxQueue = 0
  for (let i = 0; i < 72000; i++) {
    factory.advance(0.05)
    maxQueue = Math.max(maxQueue, factory.dispatch.queue.length)
    for (const group of groups) {
      for (let n = 0; n < group.length; n++) {
        const a = group[n],
          b = group[(n + 1) % group.length]
        minGap = Math.min(minGap, forward(a.position, b.position))
        const p = location(a),
          q = location(b)
        physicalGap = Math.min(physicalGap, Math.hypot(p.x - q.x, p.z - q.z))
      }
    }
    if (i % 400 === 0) {
      expect(Object.values(factory.totals).reduce((a, b) => a + b)).toBe(machines.length)
      expect(factory.running.reduce((a, b) => a + b)).toBe(factory.totals.green)
      expect(factory.active.every((a) => factory.lights[a.machine] === a.severity)).toBe(true)
    }
  }
  expect(minGap).toBeGreaterThanOrEqual(spacing - 1e-6)
  expect(physicalGap).toBeGreaterThan(5.2)
  expect(factory.history).toHaveLength(50)
  const completed = factory.dispatch.cars.reduce((n, c) => n + c.completed, 0)
  expect(maxQueue).toBeLessThanOrEqual(packers.length)
  // 故障和不合格品会降低实际产量，通过在途、缓存和已交付守恒核对。
  expect(completed).toBeGreaterThan(((lines.length * 3600) / palletInterval) * 0.85)
  expect(factory.production.inspected).toBe(
    factory.production.packed +
      factory.production.rejected +
      factory.production.bays.filter((b) => b.held).length,
  )
  expect(factory.production.packed).toBe(
    factory.production.palletCount * palletSize +
      factory.production.bays.reduce((n, b) => n + b.parts.length, 0),
  )
  expect(groups.every((group) => group.some((c) => c.completed > 0))).toBe(true)
})
it('produces the same snapshot regardless of frame batching', () => {
  const a = new Factory(),
    b = new Factory()
  for (let n = 0; n < 4000; n++) a.advance(0.025)
  for (let n = 0; n < 20; n++) b.advance(5)
  expect(a.dispatch.cars).toEqual(b.dispatch.cars)
  expect(a.lights).toEqual(b.lights)
})
it('prevents fault exchanges and traces each full pallet through three operations', () => {
  const f = new Factory()
  expect(f.reserve(0)).toBe(true)
  expect(f.reserve(0)).toBe(false)
  const ids = new Set<number>()
  let last = 0
  let invalid = 0
  for (let i = 0; i < 6000; i++) {
    f.advance(0.05)
    for (const a of f.active)
      if (a.severity === 'red' && f.production.tools[a.machine].service) invalid++
    const p = f.dispatch.lastDelivery
    if (!p || p.id === last) continue
    last = p.id
    expect(p.parts).toHaveLength(12)
    for (const part of p.parts) {
      expect(part.path.map((i) => machines[i].stage)).toEqual([0, 1, 2])
      expect(new Set(part.path.map((i) => machines[i].line)).size).toBe(1)
      expect(ids.has(part.id)).toBe(false)
      ids.add(part.id)
    }
  }
  expect(ids.size).toBeGreaterThan(120)
  expect(invalid).toBe(0)
  expect(f.production.bays[0].priority).toBe(false)
})
it('recharges on the return lane before accepting more work', () => {
  const d = new Dispatch()
  const car = d.cars[0]
  car.battery = 12
  car.position = depot - 47
  const positions = d.cars.filter((c) => c.route === 0)
  positions.forEach((c, i) => (c.position = (depot - 47 + i * 35) % circuit))
  d.enqueue(0, {
    id: 1,
    parts: Array.from({ length: 12 }, (_, id) => ({ id, born: 0, path: [0, 12, 24] })),
  })
  expect(car.task).toBeNull()
  d.advance()
  expect(car.charging).toBe(true)
  expect(car.battery).toBeGreaterThan(12)
})
it('follows one workpiece to a confirmed warehouse receipt and checks all tour shots', () => {
  const f = new Factory()
  const part = f.production.tools[0].current ?? f.production.tools[0].incoming!
  const visited = new Set<string>()
  for (let t = 0; t < 800; t++) {
    const state = locatePart(f, part)
    visited.add(state.view.kind)
    if (state.view.kind === 'depot') break
    f.advance(1)
  }
  expect(visited).toEqual(
    new Set(['machine', 'line', 'inspection', 'robot', 'car', 'forklift', 'depot']),
  )
  expect(part.warehouse).toBe(0)
  expect(part.path.map((index) => machines[index].process)).toEqual(['车削', '铣削', '钻孔'])
  for (let i = 0; i < 54; i++) {
    const view = tourShot(f, i, false)
    expect(view.index).toBeGreaterThanOrEqual(0)
    if (i % 9 === 5) expect(view).toEqual({ kind: 'compound', index: Math.floor(i / 9) })
    if (i % 9 === 8) expect(view.kind).toBe('forklift')
  }
  expect(f.production.lastReject?.warehouse).toBeUndefined()
  expect(locatePart(f, f.production.lastReject!).label).toContain('隔离')
})
