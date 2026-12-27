import * as T from 'three'
import { review, compoundPose } from '../src/factory/compound.ts'
import { lines } from '../src/factory/layout.ts'
import {
  bake,
  box,
  cyl,
  group,
  v,
  white,
  steel,
  black,
  dark,
  cyan,
  orange,
  yellow,
} from '../src/models.ts'

function inspectionCell() {
  const cell = new T.Group()
  const { partZ, partY, bench, dock, laneZ, pickup } = review
  const top = partY - 0.21
  const outlet = group(cell, pickup, 0, partZ)
  box(outlet, dark, -0.09, top - 0.18, 0, 1.08, 0.24, 0.69)
  for (let j = 0; j < 6; j++) {
    cyl(outlet, steel, 0.34 - j * 0.165, top - 0.07, 0, 0.07, 0.62).rotation.x = Math.PI / 2
  }
  const table = group(cell, bench, 0, partZ)
  box(table, white, 0, 0.8, -0.14, 1.85, 1.28, 1.37, 0.09)
  box(table, dark, 0, top - 0.1, -0.14, 1.92, 0.16, 1.4, 0.04)
  cyl(table, steel, 0, top - 0.01, 0, 0.44, 0.02)
  for (const side of [-1, 1]) {
    box(table, dark, side * 0.77, 1.99, -0.31, 0.21, 1.06, 0.52, 0.04)
    box(table, cyan, side * 0.65, 2.03, -0.29, 0.04, 0.68, 0.36)
    cyl(table, black, side * 0.77, 1.81, 0.025, 0.083, 0.25).rotation.x = Math.PI / 2
  }
  box(table, black, 0, 1.18, 0.554, 0.98, 0.24, 0.06)
  box(table, cyan, 0, 1.2, 0.59, 0.65, 0.044, 0.02)
  box(cell, 0x185065, 6.3, 0.105, laneZ, 6.96, 0.03, 2.44)
  for (const side of [-1, 1]) {
    box(cell, yellow, 6.3, 0.127, laneZ + side * 1.18, 6.96, 0.012, 0.06)
    for (const x of [dock, bench]) box(cell, cyan, x, 0.127, laneZ + side * 0.98, 1.35, 0.012, 0.06)
  }
  for (let x = 3.5; x < 9.5; x += 0.74) box(cell, white, x, 0.127, laneZ, 0.36, 0.012, 0.08)
  return cell
}

function chassis(root) {
  // 全向底盘上安装控制柜，四角布置扫描窗，侧面保留检修面板和急停按钮。
  const base = group(root)
  box(base, black, 0, 0.17, 0, 1.7, 0.32, 1.65, 0.14)
  box(base, white, 0, 0.32, 0, 1.65, 0.24, 1.62, 0.09)
  box(base, dark, 0, 0.46, 0, 1.44, 0.12, 1.38, 0.04)
  box(base, white, 0, 0.85, 0, 1.52, 0.72, 1.34, 0.06)
  box(base, steel, 0, 1.21, 0, 1.55, 0.05, 1.36, 0.02)
  box(base, orange, 0, 0.53, 0, 1.53, 0.052, 1.35, 0.02)
  for (const s of [-1, 1]) {
    box(base, black, 0, 0.32, 0.81 * s, 0.61, 0.16, 0.03)
    box(base, cyan, 0, 0.32, 0.83 * s, 0.47, 0.046, 0.02)
    for (const z of [-0.7, 0.7]) {
      cyl(base, black, 0.73 * s, 0.21, z, 0.125, 0.22)
      cyl(base, cyan, 0.73 * s, 0.22, z, 0.128, 0.032)
    }
    box(base, dark, 0.76 * s, 0.88, 0, 0.024, 0.48, 0.92)
    for (let i = 0; i < 6; i++) box(base, steel, 0.778 * s, 0.7 + i * 0.066, 0, 0.015, 0.025, 0.71)
  }
  box(base, dark, -0.12, 0.86, 0.67, 0.96, 0.5, 0.04)
  box(base, 0x2786a6, -0.12, 0.92, 0.7, 0.78, 0.24, 0.02)
  for (let i = 0; i < 3; i++) box(base, cyan, -0.36 + i * 0.21, 0.9, 0.72, 0.13, 0.04, 0.02)
  cyl(base, yellow, 0.54, 0.93, 0.68, 0.104, 0.065).rotation.x = Math.PI / 2
  cyl(base, 0xe43630, 0.54, 0.93, 0.74, 0.066, 0.075).rotation.x = Math.PI / 2
  cyl(base, dark, 0, 1.29, 0, 0.36, 0.13)
  cyl(base, cyan, 0, 1.36, 0, 0.31, 0.04)
  cyl(base, white, 0, 1.48, 0, 0.29, 0.2)
  bake(base)
}

export async function compoundAMR(populate, save, motion) {
  const root = new T.Group()
  chassis(root)
  const shoulder = v(0, 1.58, 0)
  const upper = 1.48,
    lower = 1.36
  function link(len, r) {
    const g = group(root)
    cyl(g, 0xe1e8ed, 0, len / 2, 0, r, len - 0.18)
    for (const h of [0.24, len - 0.24]) cyl(g, steel, 0, h, 0, r + 0.008, 0.065)
    bake(g)
    return g
  }
  function bearing(r) {
    const g = group(root)
    cyl(g, dark, 0, 0, 0, r, r * 2.12).rotation.z = Math.PI / 2
    for (const s of [-1, 1]) {
      cyl(g, white, s * r * 1.05, 0, 0, r * 0.87, 0.06).rotation.z = Math.PI / 2
      cyl(g, 0x1478a5, s * r * 1.22, 0, 0, r * 0.65, 0.035).rotation.z = Math.PI / 2
    }
    bake(g)
    return g
  }
  const a = link(upper, 0.159),
    b = link(lower, 0.125)
  const pivot = bearing(0.24),
    elbow = bearing(0.216),
    wrist = bearing(0.157)
  const hand = group(root)
  cyl(hand, steel, 0, -0.124, 0, 0.14, 0.15)
  box(hand, black, 0, -0.221, 0, 0.78, 0.104, 0.24, 0.03)
  box(hand, orange, 0, -0.21, 0.12, 0.56, 0.046, 0.02)
  box(hand, steel, 0.23, -0.095, 0.12, 0.14, 0.15, 0.14)
  cyl(hand, black, 0.23, -0.17, 0.12, 0.06, 0.06)
  cyl(hand, cyan, 0.23, -0.205, 0.12, 0.04, 0.016)
  bake(hand)
  const fingers = [-1, 1].map(() => box(root, dark, 0, 0, 0, 0.066, 0.36, 0.14, 0.014))
  const up = v(0, 1, 0)
  function pose(t) {
    const { dx, dz, y, grip } = compoundPose(t)
    const end = v(dx, y + 0.54 - 0.12, dz)
    // 由腕部目标解两段定长连杆，选肘朝上的解，使携件移动时夹爪保持竖直。
    const axis = end.clone().sub(shoulder)
    const distance = axis.length()
    if (distance > upper + lower || distance < Math.abs(upper - lower))
      throw Error('复合 AMR 超出工作半径')
    axis.normalize()
    const projected = (upper ** 2 - lower ** 2 + distance ** 2) / (2 * distance)
    const normal = up.clone().addScaledVector(axis, -axis.y).normalize()
    const joint = shoulder
      .clone()
      .addScaledVector(axis, projected)
      .addScaledVector(normal, Math.sqrt(upper ** 2 - projected ** 2))
    a.position.copy(shoulder)
    b.position.copy(joint)
    a.quaternion.setFromUnitVectors(up, joint.clone().sub(shoulder).normalize())
    b.quaternion.setFromUnitVectors(up, end.clone().sub(joint).normalize())
    pivot.position.copy(shoulder)
    elbow.position.copy(joint)
    wrist.position.copy(end)
    for (const o of [pivot, elbow, wrist]) o.rotation.y = Math.atan2(dx, dz)
    hand.position.copy(end)
    fingers.forEach((finger, i) =>
      finger.position.set(dx + (i ? 1 : -1) * (0.331 - 0.078 * grip), end.y - 0.441, dz),
    )
  }
  await save('compound-amr', root, [motion(root, review.duration, pose)])
  populate(
    'Compounds',
    root,
    lines.map((l) => ({ x: l.x + review.dock, y: 0.12, z: l.z + review.laneZ })),
  )
  populate('ReviewStations', inspectionCell(), lines)
}
