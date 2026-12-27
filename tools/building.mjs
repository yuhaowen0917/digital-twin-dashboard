import * as T from 'three'
import { box, white, steel, dark, black, yellow, cyan } from '../src/models.ts'
import { routes, roadPoint, halfRoad, hallCenter, linePitch } from '../src/factory/layout.ts'

// 北立面与两侧管廊沿厂房外缘排布，保留车间中央的俯视窗口。
export function building(populate) {
  const north = hallCenter - 1.5 * linePitch
  const facade = new T.Group()
  box(facade, dark, 0, 3.3, 0, 9.95, 6.6, 0.4)
  box(facade, 0x325a78, 0, 4.25, 0.23, 9.7, 2.48, 0.12)
  for (let j = -4; j <= 4; j++) box(facade, steel, j, 4.25, 0.31, 0.075, 2.5, 0.12)
  box(facade, white, 0, 2.9, 0.31, 10, 0.2, 0.16)
  box(facade, steel, 0, 6.62, 0, 10, 0.24, 0.8)
  box(facade, cyan, 0, 6.4, 0.23, 8.65, 0.09, 0.16)
  box(facade, black, 4.83, 3.28, 0.25, 0.28, 6.56, 0.47)
  populate(
    'NorthWall',
    facade,
    Array.from({ length: 18 }, (_, i) => ({ x: -85 + i * 10, z: north + 0.26 })),
  )
  for (const s of [-1, 1]) {
    const gantry = new T.Group()
    const edge = s * 1.05
    for (const y of [5.5, 6.18]) box(gantry, steel, edge, y, 0, 0.42, 0.19, 16)
    for (let j = 0; j < 8; j++)
      box(gantry, dark, edge, 5.85, -7 + j * 2, 0.23, 0.105, 2.15).rotation.x = (j % 2 ? 1 : -1) * 0.33
    for (const [i, color] of [0x2689a5, 0xb64a31].entries())
      box(gantry, color, edge + s * 0.44, 5.76 + i * 0.27, 0, 0.19, 0.19, 16)
    for (const z of [-6, -2, 2, 6]) {
      box(gantry, steel, edge - s * 0.6, 5.97, z, 1.62, 0.12, 0.12)
      box(gantry, white, 0, 5.84, z, 0.59, 0.17, 2.32)
      box(gantry, cyan, 0, 5.76, z, 0.55, 0.042, 2.24)
    }
    box(gantry, steel, edge, 2.75, -7.85, 0.37, 5.55, 0.38)
    box(gantry, white, edge, 1.1, -6.49, 0.63, 2.2, 1.36)
    box(gantry, 0xd13937, edge, 1.06, -5.01, 0.63, 1.85, 0.96)
    box(gantry, white, edge - s * 0.32, 1.41, -5.01, 0.04, 0.28, 0.64)
    for (const z of [-5.94, -4.49]) box(gantry, yellow, edge - s * 0.49, 0.45, z, 0.14, 0.9, 0.14)
    populate(
      s > 0 ? 'EastGallery' : 'WestGallery',
      gantry,
      Array.from({ length: 12 }, (_, i) => ({ x: s * 87.65, z: north + 8 + i * 16 })),
    )
  }
  const crossing = new T.Group()
  for (let j = -6; j <= 6; j++) box(crossing, 0x97b7cb, 0, 0.128, j * 0.78, 1.82, 0.012, 0.34)
  for (const s of [-1, 1]) {
    box(crossing, yellow, s * 1.28, 0.127, 0, 0.079, 0.02, 10.45)
    for (const dx of [-1, 1]) {
      box(crossing, black, s * 1.32, 0.58, dx * 5.8, 0.17, 1.15, 0.17)
      box(crossing, yellow, s * 1.32, 0.99, dx * 5.8, 0.19, 0.24, 0.19)
    }
  }
  populate(
    'Crossings',
    crossing,
    routes.map((route) => ({ x: 0, z: roadPoint(route, halfRoad).z + 3 })),
  )
}
