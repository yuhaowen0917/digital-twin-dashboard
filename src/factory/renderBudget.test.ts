import { it, expect } from 'vitest'
import * as T from 'three'
import { staticBatch, ResolutionBudget } from './renderBudget'

it('reduces resolution only after sustained load and caps recovery', () => {
  const b = new ResolutionBudget()
  const sample = (fps: number, seconds: number) => {
    for (let n = 0; n < fps * seconds; n++) b.record(1 / fps)
  }
  sample(20, 3)
  expect(b.scale).toBe(1)
  sample(20, 2)
  expect(b.scale).toBe(0.9)
  sample(10, 24)
  expect(b.scale).toBe(0.7)
  b.reset()
  sample(60, 4)
  expect(b.scale).toBe(0.7)
  sample(60, 24)
  expect(b.scale).toBe(1)
})
it('restores original selection indices and transforms after camera changes', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3)
  const m = new T.Matrix4()
  for (let i = 0; i < 3; i++) mesh.setMatrixAt(i, m.makeTranslation(4 * i, 0, 0))
  const b = staticBatch(mesh)
  const clip = new T.Frustum()
  const move = (x: number, scale: number) =>
    b.update(clip.setFromProjectionMatrix(m.makeScale(scale, 1, 1).setPosition(-x * scale, 0, 0)))
  move(8, 1)
  expect(mesh.count).toBe(1)
  expect(b.original(0)).toBe(2)
  move(20, 1)
  expect(mesh.count).toBe(0)
  move(4, 0.1)
  expect(mesh.count).toBe(3)
  for (let i = 0; i < 3; i++) {
    expect(b.original(i)).toBe(i)
    mesh.getMatrixAt(i, m)
    expect(m.elements[12]).toBe(i * 4)
  }
})
