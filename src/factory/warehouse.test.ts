import { locatePart } from './tracking'
import { it, expect } from 'vitest'
import { Store, slots, aisle, inserted } from './warehouse'
import { lines, packers, palletSize, dropoff, roadPoint, linePitch } from './layout'
import type { Pallet } from './production'
import { Factory } from './simulation'

function pallet(id: number): Pallet {
  return {
    id,
    parts: Array.from({ length: palletSize }, (_, i) => ({
      id: id * 12 + i,
      born: 0,
      path: [0, 12, 24],
    })),
  }
}
function finish(store: Store) {
  for (let i = 0; i < 1200; i++) {
    store.advance(0.05)
    if (!store.job) return
  }
  throw Error('仓储作业超时')
}
it('aligns every receiving dock with its return lane and separates storage from the next line', () => {
  expect(packers.length * slots.length).toBe(162)
  for (const p of packers) {
    const store = new Store(p)
    const point = roadPoint(p.line.route, dropoff(p.index))
    expect(store.origin.x).toBeCloseTo(point.x)
    expect(store.origin.z - point.z).toBeCloseTo(3.35)
    expect(store.origin.z + 10).toBeLessThan(p.line.z + linePitch - 26)
    for (const other of packers) {
      if (other.index !== p.index && other.line.route === p.line.route)
        expect(Math.abs(other.x - p.x)).toBeGreaterThan(20.65)
    }
  }
  expect(lines).toHaveLength(6)
})
it('uses one physical pallet throughout all lift phases, keeps forks low in transit and ships FIFO', () => {
  const s = new Store(packers[0])
  const loads = slots.map((_, i) => pallet(i + 1))
  const seen = new Set<number>()
  let violations = 0
  for (const [i, p] of loads.entries()) {
    s.inbound = p
    for (let tick = 0; tick < 1200; tick++) {
      const prev = s.x
      s.advance(0.05)
      if (s.x !== prev && (Math.abs(s.lift - 0.51) > 1e-6 || Math.abs(s.z - aisle) > 1e-6)) violations++
      let count = 0
      s.visit((item, x, y, z) => {
        if (item !== p) return
        count++
        if (
          s.loaded &&
          (Math.abs(y - s.lift) > 1e-6 ||
            Math.abs(x - s.origin.x - s.x) > 1e-6 ||
            Math.abs(z - s.origin.z - s.z + inserted) > 1e-6)
        )
          violations++
      })
      if (count !== 1) violations++
      if (!s.job) break
    }
    expect(s.stock[i]).toBe(p)
    expect(p.parts.every((part) => part.bin === 'A1-' + slots[i].code)).toBe(true)
    seen.add(slots[i].height)
  }
  expect(violations).toBe(0)
  expect(seen.size).toBe(3)
  finish(s)
  expect(loads[0].parts[0].shipped).toBe(true)
  expect(s.request(0)).toBe(false)
  expect(s.request(7)).toBe(true)
  expect(s.request(8)).toBe(false)
  finish(s)
  expect(loads[7].parts[0].shipped).toBe(true)
  expect(s.shipped + s.occupied).toBe(loads.length)
})
it('accounts for every completed pallet between packing, staging, trucks, racks and departures', () => {
  const f = new Factory()
  for (let t = 0; t < 120; t++) {
    f.advance(5)
    const visible = new Set<number>()
    const add = (p: Pallet) => {
      if (visible.has(p.id)) throw Error('重复托盘 ' + p.id)
      visible.add(p.id)
    }
    for (const b of f.production.bays) if (b.full) add(b.full)
    for (const q of f.dispatch.queue) if (!q.outbound) add(q.pallet)
    for (const c of f.dispatch.cars) if (c.task && !c.task.outbound) add(c.task.pallet)
    let shipped = 0
    for (const s of f.dispatch.stores) {
      shipped += s.shipped
      s.visit((p) => {
        if (!p.parts[0].shipped) add(p)
      })
    }
    expect(visible.size + shipped).toBe(f.production.palletCount)
  }
})

it('retains each outbound load until the AGV unloads it at its line gate', () => {
  const f = new Factory(),
    d = f.dispatch
  const moved = new Set<number>()
  const outstanding = () =>
    d.stores.filter((s) => s.job?.kind === '出库' && s.job.pallet.parts[0].shipped).length +
    d.queue.filter((t) => t.outbound).length +
    d.cars.filter((c) => c.task?.outbound).length
  const count = () => d.stores.reduce((n, s) => n + s.shipped, 0)
  const baseline = count() - outstanding()
  for (let i = 0; i < 3000; i++) {
    f.advance(0.2)
    const load = d.lastDispatch
    if (load && !moved.has(load.id)) {
      expect(load.parts.every((part) => part.shipped && part.dispatched)).toBe(true)
      expect(locatePart(f, load.parts[0]).view.kind).toBe('gate')
      moved.add(load.id)
    }
    if (i % 5 === 0) {
      expect(count() - baseline).toBe(d.dispatched + outstanding())
      for (const s of d.stores) {
        const waiting =
          d.queue.filter((t) => t.outbound && t.station === s.index).length +
          d.cars.filter(
            (c) =>
              c.task?.outbound &&
              c.task.station === s.index &&
              (c.phase === '取货' || c.phase === '装托'),
          ).length
        if (waiting !== Number(s.exitBusy)) throw Error('重复占用 ' + s.id)
      }
    }
  }
  expect(d.dispatched).toBeGreaterThan(50)
})
