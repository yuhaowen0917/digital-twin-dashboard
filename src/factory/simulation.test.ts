import { expect, it } from 'vitest'
import { lines, machines, arms, packers, perLine, forward, pickup, depot, roadPoint } from './layout'
import { Dispatch, Factory, location } from './simulation'

it('assigns unique machines and aligns both pickup stations with each loop', () => {
  expect(new Set(machines.map((m) => m.id)).size).toBe(216)
  expect(arms.length + packers.length).toBe(24)
  for (const line of lines) {
    expect(machines.filter((m) => m.line === line)).toHaveLength(perLine)
    expect(roadPoint(line.route, pickup(line.index))).toEqual({ x: line.x, z: line.z + 17 })
    expect(roadPoint(line.route, depot)).toEqual({ x: 0, z: line.z + 23 })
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
  dispatch.enqueue(1)
  expect(dispatch.cars[1].task?.line).toBe(1)
  dispatch.enqueue(0)
  expect(dispatch.enqueue(1, true)).toBe(true)
  expect(dispatch.enqueue(1, true)).toBe(false)
  expect(dispatch.cars.slice(2).every((c) => !c.task)).toBe(true)
  for (let i = 0; i < 8000; i++) dispatch.advance()
  expect(dispatch.queue).toHaveLength(0)
  expect(dispatch.cars.reduce((n, c) => n + c.completed, 0)).toBe(3)
})

it('keeps clearance through turns and reconciles light counts over an hour', () => {
  const factory = new Factory()
  let minGap = Infinity
  let physicalGap = Infinity
  for (let i = 0; i < 72000; i++) {
    factory.advance(0.05)
    for (let n = 0; n < 6; n += 2) {
      const a = factory.dispatch.cars[n]
      const b = factory.dispatch.cars[n + 1]
      minGap = Math.min(minGap, forward(a.position, b.position), forward(b.position, a.position))
      const p = location(a),
        q = location(b)
      physicalGap = Math.min(physicalGap, Math.hypot(p.x - q.x, p.z - q.z))
    }
    if (i % 400 === 0) {
      expect(Object.values(factory.totals).reduce((a, b) => a + b)).toBe(machines.length)
      expect(factory.running.reduce((a, b) => a + b)).toBe(factory.totals.green)
      expect(factory.active.every((a) => factory.lights[a.machine] === a.severity)).toBe(true)
    }
  }
  expect(minGap).toBeGreaterThanOrEqual(7.499)
  expect(physicalGap).toBeGreaterThan(5.2)
  expect(factory.history).toHaveLength(50)
  expect(factory.dispatch.cars.every((c) => c.completed > 10)).toBe(true)
})
it('produces the same snapshot regardless of frame batching', () => {
  const a = new Factory(),
    b = new Factory()
  for (let n = 0; n < 4000; n++) a.advance(0.025)
  for (let n = 0; n < 20; n++) b.advance(5)
  expect(a.dispatch.cars).toEqual(b.dispatch.cars)
  expect(a.lights).toEqual(b.lights)
})
