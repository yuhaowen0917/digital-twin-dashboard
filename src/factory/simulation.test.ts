import { expect, it } from 'vitest'
import {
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

it('dispatches the nearest car along the route and prevents duplicate waiting requests', () => {
  const dispatch = new Dispatch()
  const target = packers[packersPerLine]
  const available = dispatch.cars.filter((c) => c.route === target.line.route)
  const distance = (position: number) => forward(position, pickup(target.index))
  const nearest = available.sort((a, b) => distance(a.position) - distance(b.position))[0]
  dispatch.enqueue(target.index)
  expect(nearest.task?.station).toBe(target.index)
  expect(dispatch.enqueue(target.index, true)).toBe(true)
  expect(dispatch.enqueue(target.index, true)).toBe(false)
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
  expect(completed).toBeGreaterThanOrEqual((lines.length * 3600) / palletInterval - fleet.length)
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
