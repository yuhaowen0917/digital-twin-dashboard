import { it, expect } from 'vitest'
import { compoundPose, review } from './compound'
import { Factory } from './simulation'
import { locatePart } from './tracking'
import { lines, packers } from './layout'

it('travels with the workpiece gripped and leaves it on the bench during scanning', () => {
  let last = compoundPose(0)
  for (let tick = 1; tick <= review.duration * 20; tick++) {
    const pose = compoundPose(tick / 20)
    if (pose.x !== last.x) {
      expect(pose.carrying).toBe(true)
      expect(pose.dx).toBeCloseTo(0, 8)
      expect(pose.y).toBeGreaterThan(review.partY)
    }
    if (pose.carrying) {
      expect(pose.grip).toBe(1)
      expect(pose.px).toBeCloseTo(pose.x + pose.dx)
      expect(pose.py).toBeCloseTo(pose.y)
      expect(pose.pz).toBeCloseTo(review.laneZ + pose.dz)
    }
    if (pose.scanning) {
      expect(pose.grip).toBe(0)
      expect(pose.px).toBe(review.bench)
      expect(pose.py).toBe(review.partY)
      expect(pose.pz).toBe(review.partZ)
    }
    expect(Math.hypot(last.px - pose.px, last.py - pose.py, last.pz - pose.pz)).toBeLessThan(0.14)
    last = pose
  }
  expect(compoundPose(13.5).scanning).toBe(true)
  expect(last).toMatchObject({ px: 1.51, py: 1.9, pz: 12.14, x: review.dock })
})

it('returns the original sampled part to its assigned packing station across all lines', () => {
  const f = new Factory()
  const p = f.production
  const completed = new Set<number>()
  for (let tick = 0; tick < 1800 && completed.size < lines.length; tick++) {
    const before = p.samples.map((s) => s.active)
    f.advance(0.05)
    p.samples.forEach((sample, index) => {
      const batch = before[index]
      if (!batch || completed.has(index)) return
      if (sample.active === batch) {
        expect(locatePart(f, batch.part).view).toEqual({ kind: 'compound', index })
        return
      }
      const station = batch.station!
      expect(packers[station].bay).toBe(1)
      expect(packers[station].line.index).toBe(index)
      expect(batch.part.path).toHaveLength(3)
      expect(p.buffers[index][2]).not.toContain(batch)
      expect(p.time - batch.reviewAt!).toBeGreaterThanOrEqual(review.duration - 1e-8)
      if (batch.part.rejected) expect(p.lastReject).toBe(batch.part)
      else {
        expect(p.bays[station].held).toBe(batch.part)
        expect(locatePart(f, batch.part).view.kind).toBe('robot')
      }
      completed.add(index)
    })
  }
  expect(completed.size).toBe(lines.length)
})
