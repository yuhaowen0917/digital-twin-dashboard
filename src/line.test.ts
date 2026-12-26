import { beforeEach, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useLine } from './line'

beforeEach(() => setActivePinia(createPinia()))

it('counts a placement once and freezes it while paused', () => {
  const line = useLine()
  line.tick(5.9)
  expect(line.data.filled).toBe(0)
  line.playing = false
  line.tick(15)
  expect(line.data.filled).toBe(0)
  line.playing = true
  line.tick(0.2)
  expect(line.data.filled).toBe(1)
})
it.each([1, 5, 20])('alternates B / C / B at %dx without duplicate handoffs', (rate) => {
  const line = useLine()
  line.rate = rate
  for (const destination of ['B', 'C', 'B']) {
    expect(line.data.goal).toBe(destination)
    const previous = line.data.delivered
    for (let n = 0; n < 576; n++) line.tick(1 / rate)
    expect(line.data.delivered).toBe(previous + 12)
    expect(line.data.pending).toBe(13)
  }
})
it('finishes the final delivery without starting another order', () => {
  const line = useLine()
  line.toggleLoop()
  for (let n = 0; n < 800; n++) line.tick(1)
  expect(line.playing).toBe(false)
  expect(line.data.pending).toBe(0)
  expect(line.data.delivered).toBe(324)
  expect(line.data.count).toBe(324)
  line.toggleLoop()
  line.playing = true
  line.tick(1)
  expect(line.data.pending).toBe(1)
  expect(line.data.goal).toBe('C')
})
