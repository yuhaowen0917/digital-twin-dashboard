import * as T from 'three'
import { box, cyl, steel, black, white, dark, yellow, orange, cyan } from '../src/models.ts'
import { machines, packers, lines, routes, roadPoint, depot } from '../src/factory/layout.ts'

// 共用机身、门和拾取索引，按工序追加不同的驱动模块和刀库。
export function fixtures(populate) {
  for (const [stage, color] of [0xf18b39, 0x26a6c4, 0x567cec].entries()) {
    const kit = new T.Group()
    box(kit, color, -0.42, 3.38, 1.66, 3.6, 0.13, 0.04)
    box(kit, color, -2.41, 1.96, 1.575, 0.4, 2.88, 0.04)
    box(kit, black, 0, 0.32, 1.57, 4.82, 0.28, 0.09)
    for (let j = 0; j < 6; j++) box(kit, steel, -2.41, 0.91 + j * 0.09, 1.605, 0.29, 0.026, 0.02)
    box(kit, yellow, 2.19, 1.14, 1.85, 0.28, 0.23, 0.05)
    cyl(kit, 0xd12f21, 2.19, 1.14, 1.91, 0.084, 0.11).rotation.x = Math.PI / 2
    // 后置排屑槽
    box(kit, dark, 0, 0.48, -1.83, 4.91, 0.89, 0.57)
    for (let j = 0; j < 10; j++) box(kit, steel, -2.12 + j * 0.47, 0.95, -1.83, 0.08, 0.07, 0.46)
    if (stage === 0) {
      cyl(kit, steel, -0.67, 3.81, 0, 0.31, 2.63).rotation.z = Math.PI / 2
      for (const x of [-1.8, 0.47]) cyl(kit, dark, x, 3.81, 0, 0.34, 0.12).rotation.z = Math.PI / 2
    } else if (stage === 1) {
      cyl(kit, dark, -0.59, 3.88, 0, 1.01, 0.39)
      cyl(kit, steel, -0.59, 4.11, 0, 0.53, 0.13)
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5
        box(
          kit,
          white,
          -0.59 + 0.8 * Math.cos(a),
          4.1,
          0.8 * Math.sin(a),
          0.22,
          0.15,
          0.22,
        ).rotation.y = -a
      }
    } else {
      box(kit, white, -0.47, 4.01, -0.24, 1.56, 0.69, 1.46)
      box(kit, color, -0.47, 4.39, -0.24, 1.58, 0.1, 1.48)
      for (let i = -2; i <= 2; i++) box(kit, black, -0.47 + i * 0.23, 4.02, 0.51, 0.1, 0.45, 0.05)
    }
    populate(
      'ProcessKit' + stage,
      kit,
      machines.filter((m) => m.stage === stage),
    )
  }
  const qc = new T.Group()
  // 从末道主带引出支线，按清洗、光检、取件顺序进入装托台。
  box(qc, dark, 1.51, 1.04, -0.65, 1.14, 0.58, 3.57)
  for (let i = 0; i < 15; i++) box(qc, steel, 1.51, 1.36, -2.25 + i * 0.24, 1.09, 0.09, 0.15)
  for (const s of [-1, 1]) {
    box(qc, 0x358a99, 1.51 + s * 0.64, 1.58, -1.76, 0.16, 1.74, 1.28)
    box(qc, white, 1.51 + s * 0.64, 1.2, -0.37, 0.17, 2.34, 0.28)
  }
  box(qc, white, 1.51, 2.55, -1.76, 1.47, 0.21, 1.29)
  box(qc, dark, 1.51, 2.42, -0.37, 1.48, 0.2, 0.33)
  box(qc, cyan, 1.51, 2.28, -0.37, 1.19, 0.07, 0.14)
  box(qc, orange, 2.48, 0.54, -1.17, 0.63, 0.98, 1.28)
  box(qc, black, 2.48, 1.04, -1.17, 0.54, 0.04, 1.17)
  populate('WashAndInspect', qc, packers)

  const rack = new T.Group()
  for (const side of [-1, 1]) {
    box(rack, 0x275d91, side * 3.39, 2.02, 0, 0.16, 4.04, 1.68)
    box(rack, yellow, side * 3.39, 0.38, 0, 0.23, 0.76, 1.8)
  }
  for (let k = 0; k < 3; k++) {
    box(rack, orange, 0, 0.33 + k * 1.28, 0, 6.82, 0.15, 1.68)
    for (let j = 0; j < 3; j++) {
      const x = (j - 1) * 2.12
      box(rack, k === 1 ? steel : 0x2e6786, x, 0.87 + k * 1.28, 0, 1.88, 0.91, 1.49)
      box(rack, white, x - 0.39, 0.89 + k * 1.28, 0.75, 0.6, 0.24, 0.03)
      box(rack, dark, x + 0.42, 0.99 + k * 1.28, 0.75, 0.48, 0.14, 0.03)
    }
  }
  populate(
    'Stock',
    rack,
    lines.flatMap((l) => [-31, -22, -13, 13, 22, 31].map((dx) => ({ x: l.x + dx, z: l.z - 24.95 }))),
  )
  const dock = new T.Group()
  box(dock, dark, 0, 0.79, 0, 6, 1.49, 1.75)
  for (let i = -6; i <= 6; i++) box(dock, steel, i * 0.42, 1.58, 0, 0.29, 0.13, 1.75)
  for (const side of [-1, 1]) box(dock, cyan, side * 2.95, 1.63, 0, 0.08, 0.12, 1.74)
  populate(
    'Receiving',
    dock,
    routes.map((route) => ({ x: 0, z: roadPoint(route, depot).z + 2.93 })),
  )
  const column = new T.Group()
  box(column, steel, 0, 3, 0, 0.51, 6, 0.51)
  box(column, dark, 0, 0.91, 0, 0.79, 1.82, 0.79)
  for (let i = 0; i < 3; i++) box(column, yellow, 0, 0.43 + i * 0.48, 0, 0.81, 0.21, 0.81)
  box(column, cyan, 0, 5.93, 0, 0.63, 0.18, 0.63)
  populate(
    'Structure',
    column,
    [-87.6, 87.6].flatMap((x) => Array.from({ length: 10 }, (_, i) => ({ x, z: -74 + i * 16 }))),
  )
}
