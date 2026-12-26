import * as T from 'three'
import { machines, perStage } from './layout'

// 所有铭牌共用一张图集和一个网格。编号由布局索引生成，与告警定位完全一致。
export function nameplates(scene: T.Scene) {
  const canvas = document.createElement('canvas')
  const w = 160,
    h = 40
  const rows = machines.length / perStage
  canvas.width = perStage * w
  canvas.height = rows * h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#102536'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#f2fcff'
  ctx.font = 'bold 28px Arial'
  ctx.textAlign = 'center'
  const positions: number[] = [],
    uv: number[] = [],
    triangles: number[] = []
  for (const m of machines) {
    const col = m.index % perStage
    const row = Math.floor(m.index / perStage)
    ctx.fillText(m.id, (col + 0.5) * w, row * h + 30)
    const left = m.x - 1.25
    const front = m.z + 2.055
    const offset = positions.length / 3
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(left + x * 1.66, 2.95 + y * 0.32, front)
      uv.push((col + x) / perStage, 1 - (row + 1 - y) / rows)
    }
    triangles.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(triangles)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const labels = new T.Mesh(geo, new T.MeshBasicMaterial({ map }))
  scene.add(labels)
  return map
}
