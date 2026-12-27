import * as T from 'three'
import { box, cyl, black, steel, dark, white, yellow, cyan, orange } from '../src/models.ts'
import { gateX, rackPitch, shelfLevels, packers, depot, roadPoint } from '../src/factory/layout.ts'

// 车身、伸缩门架与货叉分别合批，在浏览器中按同一台叉车的位姿驱动。
export async function warehouse(populate, save) {
  const body = new T.Group(),
    lift = new T.Group(),
    mast = new T.Group()
  // 无驾驶室的叉取式 AMR。封闭配重舱、前后避障雷达、顶部导航头及双级门架。
  const shell = 0xd6e0e8
  box(body, black, 0, 0.3, -0.18, 1.84, 0.43, 2.32, 0.13)
  box(body, 0x344150, 0, 0.64, -0.16, 1.82, 0.34, 2.22, 0.12)
  box(body, shell, 0, 1.42, -0.18, 1.78, 1.51, 2.11, 0.21)
  box(body, orange, 0, 2.12, -0.18, 1.81, 0.17, 2.13, 0.07)
  box(body, black, 0, 2.22, -0.16, 1.66, 0.09, 1.94, 0.04)
  box(body, steel, 0, 1.48, 0.878, 1.05, 0.94, 0.045, 0.02)
  box(body, black, 0, 1.6, 0.907, 0.8, 0.29, 0.04)
  box(body, cyan, 0, 1.62, 0.93, 0.52, 0.045, 0.025)
  for (let j = -2; j <= 2; j++) box(body, dark, j * 0.14, 1.19, 0.91, 0.08, 0.14, 0.02)
  box(body, dark, 0, 2.44, 0.44, 0.71, 0.46, 0.13, 0.05).rotation.x = -0.31
  box(body, 0x1c91b4, 0, 2.45, 0.51, 0.58, 0.34, 0.02).rotation.x = -0.31
  box(body, black, 0, 2.93, -0.41, 0.26, 1.42, 0.25)
  box(body, steel, 0, 3.58, -0.41, 0.67, 0.18, 0.43)
  cyl(body, black, 0, 3.82, -0.41, 0.22, 0.32)
  cyl(body, cyan, 0, 3.85, -0.41, 0.23, 0.047)
  cyl(body, 0xef4030, 0, 4.06, -0.41, 0.205, 0.19)
  for (const s of [-1, 1]) {
    for (const z of [-0.89, 0.59]) {
      cyl(body, black, s * 0.68, 0.29, z, 0.22, 0.26).rotation.z = Math.PI / 2
      cyl(body, steel, s * 0.82, 0.29, z, 0.11, 0.025).rotation.z = Math.PI / 2
    }
    cyl(body, black, s * 0.79, 0.6, 0.87, 0.16, 0.26)
    cyl(body, cyan, s * 0.79, 0.61, 0.87, 0.165, 0.045)
    cyl(body, yellow, s * 0.62, 2.29, 0.34, 0.105, 0.065)
    cyl(body, 0xe63532, s * 0.62, 2.36, 0.34, 0.084, 0.1)
    box(body, dark, s * 0.893, 1.49, -0.57, 0.024, 1.08, 0.41)
    for (let i = 0; i < 6; i++) box(body, steel, s * 0.91, 1.21 + i * 0.088, -0.57, 0.018, 0.027, 0.29)
    box(body, cyan, s * 0.905, 0.84, -0.09, 0.023, 0.045, 1.46)
    box(body, black, s * 0.72, 1.93, -1.38, 0.18, 3.55, 0.2)
    cyl(body, steel, s * 0.45, 1.75, -1.35, 0.084, 2.88)
    for (let k = 0; k < 22; k++)
      box(mast, k % 2 ? steel : black, s * 0.42, 0.52 + k * 0.136, -1.54, 0.085, 0.13, 0.09)
    cyl(mast, dark, s * 0.42, 3.39, -1.54, 0.13, 0.08).rotation.z = Math.PI / 2
    box(mast, steel, s * 0.55, 1.98, -1.53, 0.13, 3.18, 0.13)
    box(lift, black, s * 0.62, 0.47, -1.69, 0.19, 1.19, 0.16)
    box(lift, steel, s * 0.62, -0.055, -2.85, 0.19, 0.11, 2.34)
    box(lift, yellow, s * 0.62, -0.055, -3.94, 0.2, 0.12, 0.16)
  }
  box(body, dark, 0, 3.65, -1.38, 1.62, 0.18, 0.2)
  box(mast, steel, 0, 3.51, -1.53, 1.17, 0.12, 0.13)
  for (const y of [0.15, 0.96]) box(lift, black, 0, y, -1.68, 1.86, 0.14, 0.13)
  for (let i = -2; i <= 2; i++) box(lift, steel, i * 0.24, 0.55, -1.68, 0.044, 0.72, 0.085)
  const single = new T.Group()
  body.name = 'Chassis'
  mast.name = 'Mast'
  lift.name = 'Fork'
  lift.position.y = 0.51
  single.add(body, mast, lift)
  await save('forklift', single)
  lift.position.y = 0
  const origins = packers.map((p) => ({ x: p.x, z: roadPoint(p.line.route, depot).z + 3.35 }))
  const parked = origins.map((p) => ({ ...p, z: p.z + 6.28 }))
  populate('Forklifts', body, parked)
  populate('ForkMasts', mast, parked)
  populate(
    'ForkCarriages',
    lift,
    parked.map((p) => ({ ...p, y: 0.51 })),
  )

  const zone = new T.Group()
  box(zone, 0x263e50, 0, 0.015, 4.67, 20.65, 0.104, 10.9)
  box(zone, 0x186061, 0, 0.08, 6.28, 19.94, 0.024, 4.45)
  for (let i = -9; i <= 9; i += 2) box(zone, white, i, 0.11, 6.28, 0.84, 0.025, 0.085)
  for (const side of [-1, 1]) {
    box(zone, yellow, side * 10.15, 0.11, 4.65, 0.12, 0.03, 10.72)
    for (let j = 0; j < 5; j++) box(zone, yellow, side * 10.11, 0.57, 0.6 + j * 2.2, 0.12, 0.96, 0.12)
    box(zone, black, side * 10.11, 0.97, 5, 0.1, 0.1, 9)
  }
  box(zone, yellow, 0, 0.11, 9.81, 20.4, 0.03, 0.13)
  // 货位只在托盘两侧承重，留出两条贯通的进叉槽。
  for (const col of [-2, -1, 0, 1, 2]) {
    const x = col * rackPitch
    const levels = col === 0 ? [1.66] : col === 2 ? [0.84] : shelfLevels
    const h = levels.length > 1 ? 5.34 : levels[0]
    for (const side of [-1, 1]) {
      for (const z of [-1, 1]) {
        box(zone, 0x2275af, x + side * 1.65, h / 2, z, 0.15, h, 0.15)
        box(zone, yellow, x + side * 1.65, 0.33, z, 0.23, 0.59, 0.23)
      }
      for (const y of levels) {
        box(zone, orange, x + side * 1.35, y - 0.115, 0, 0.62, 0.23, 2.16)
        box(zone, steel, x + side * 1.13, y - 0.045, 0, 0.32, 0.09, 2.15)
      }
    }
    for (const y of levels) {
      box(zone, dark, x, y - 0.34, 0, 3.35, 0.15, 2.1)
      box(zone, col === 0 ? cyan : col === 2 ? yellow : orange, x, y - 0.34, 1.08, 3.44, 0.14, 0.08)
      box(zone, white, x - 1.06, y - 0.34, 1.13, 0.57, 0.095, 0.025)
    }
    if (levels.length > 1) box(zone, 0x2172a1, x, 5.32, 0, 3.43, 0.14, 2.2)
  }
  populate('WarehouseZones', zone, origins)
  const gate = new T.Group()
  box(gate, dark, 0, 0.78, 0, 3.14, 1.51, 2.56)
  for (let j = -5; j <= 5; j++) box(gate, steel, 0, 1.59, j * 0.214, 2.99, 0.14, 0.159)
  for (const side of [-1, 1]) {
    box(gate, 0x1e527d, side * 1.51, 1.82, 0.65, 0.16, 3.64, 0.46)
    box(gate, yellow, side * 1.51, 0.62, 0.65, 0.18, 1.24, 0.48)
    box(gate, cyan, side * 1.408, 2.58, 0.65, 0.05, 1.11, 0.28)
  }
  box(gate, dark, 0, 3.64, 0.65, 3.22, 0.39, 0.5)
  box(gate, cyan, 0, 3.66, 0.911, 2.62, 0.081, 0.02)
  const gates = packers
    .filter((p) => p.bay === 0)
    .map((p) => ({ x: gateX(p.index), z: origins[p.index].z }))
  populate('DispatchGates', gate, gates)
}
