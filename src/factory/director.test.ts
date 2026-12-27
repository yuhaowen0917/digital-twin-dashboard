import { it, expect } from 'vitest'
import { Factory } from './simulation'
import { Director, reelSeconds } from './director'

it('skips idle sample arms and follows the same shipment across six reels', () => {
  const f = new Factory(),
    director = new Director('promo', 0)
  let shots = 0,
    handoffs = 0
  for (let round = 0; round < 6; round++) {
    let id: number | undefined
    for (let i = 0; i < reelSeconds * 4; i++) {
      const { view, label } = director.frame(f)
      if (view.kind === 'compound') {
        shots++
        expect(f.production.samples[view.index].active).toBeDefined()
        expect(f.production.compound(view.index).phase).toBeLessThan(27)
      }
      if (view.kind === 'car') id = f.dispatch.cars[view.index].task!.pallet.id
      if (view.kind === 'forklift') {
        handoffs++
        expect(id).toBeDefined()
        expect(f.dispatch.stores[view.index].job?.pallet.id).toBe(id)
        expect(label).toContain('T-' + id)
      }
      f.advance(0.25)
    }
    expect(id).toBeDefined()
  }
  expect(shots).toBeGreaterThan(0)
  expect(handoffs).toBeGreaterThan(0)
})
it('holds one part identity through to its receipt and shows an active alarm in inspection mode', () => {
  const f = new Factory(),
    d = new Director('story', 0)
  const id = d.frame(f).label.split('　')[0]
  let received = false
  for (let j = 0; j < 900; j++) {
    const { label, view } = d.frame(f)
    expect(label.startsWith(id)).toBe(true)
    if (view.kind === 'depot') {
      received = true
      break
    }
    f.advance(1)
  }
  expect(received).toBe(true)
  const audit = new Director('monitor', f.production.time)
  f.advance(97)
  expect(audit.frame(f).view.kind).toBe('machine')
})
