import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const white = 0xbccbdc,
  steel = 0x718499,
  dark = 0x24354b,
  black = 0x101e2b,
  orange = 0xff670e,
  yellow = 0xffb533,
  cyan = 0x28dcff,
  green = 0x24ffad
const pi = Math.PI
export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
type Parent = T.Object3D
const materials = new Map<number, T.MeshStandardMaterial>()
function paint(color: number) {
  if (!materials.has(color)) {
    const light = [cyan, green].includes(color)
    materials.set(
      color,
      new T.MeshStandardMaterial({
        color,
        metalness: color === steel || color === 0xb3c6db ? 0.8 : 0.24,
        roughness: color === 0xb3c6db ? 0.22 : 0.39,
        emissive: light ? color : 0,
        emissiveIntensity: light ? 1 : 0,
      }),
    )
  }
  return materials.get(color)!
}
export function group(parent: Parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
function mesh(p: Parent, geo: T.BufferGeometry, c: number, x: number, y: number, z: number) {
  const m = new T.Mesh(geo, paint(c))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  p.add(m)
  return m
}
export function box(
  p: Parent,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) {
  return mesh(p, r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), c, x, y, z)
}
export function cyl(p: Parent, c: number, x: number, y: number, z: number, r: number, h: number) {
  return mesh(p, new T.CylinderGeometry(r, r, h, 20), c, x, y, z)
}

// 把静态零件变换到根节点局部坐标，再按材质合批。活动关节须留在合批树之外。
export function bake(root: T.Group) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const byMaterial = new Map<T.Material, T.BufferGeometry[]>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, [])
    byMaterial.get(o.material)!.push(geometry)
  })
  root.clear()
  byMaterial.forEach((geometries, material) => {
    const combined = new T.Mesh(mergeGeometries(geometries), material)
    combined.castShadow = combined.receiveShadow = true
    root.add(combined)
    geometries.forEach((g) => g.dispose())
  })
}

export function conveyor(p: Parent, x: number, z: number, len: number, angle = 0) {
  const g = group(p, x, 0, z)
  g.rotation.y = angle
  for (const side of [-1, 1]) {
    box(g, dark, 0, 1, side * 0.57, len, 0.28, 0.12)
    box(g, steel, 0, 1.16, side * 0.57, len, 0.05, 0.13)
    for (let i = -len / 2 + 0.35; i < len / 2; i += 1.4) {
      box(g, dark, i, 0.5, side * 0.48, 0.13, 1, 0.13)
      box(g, steel, i, 0.07, side * 0.48, 0.24, 0.14, 0.24)
    }
  }
  for (let i = -len / 2 + 0.12; i < len / 2; i += 0.24)
    cyl(g, steel, i, 1.02, 0, 0.103, 1.04).rotation.x = pi / 2
}

export function cnc(p: Parent, moving: Parent, x: number, z: number, angle: number, fixedLamp = true) {
  const g = group(p, x, 0, z)
  g.rotation.y = angle
  box(g, black, 0, 0.25, 0, 5.15, 0.5, 3.1, 0.08)
  // 将正面拆为后壁、立柱和横梁，留出夹爪伸入与夹具定位所需的腔体。
  box(g, white, 0, 1.93, -0.38, 5.25, 3.16, 2.36, 0.08)
  box(g, black, -0.42, 1.92, 0.84, 3.54, 2.82, 0.12)
  box(g, white, -2.4, 1.93, 1.17, 0.45, 3.16, 0.78)
  box(g, white, 1.98, 1.93, 1.17, 1.29, 3.16, 0.78)
  box(g, white, -0.42, 3.39, 1.17, 3.54, 0.24, 0.78)
  box(g, steel, -0.42, 1.25, 1.29, 1.34, 0.23, 0.8)
  cyl(g, steel, -0.42, 3.09, 1.47, 0.19, 0.4)
  cyl(g, cyan, -0.42, 2.85, 1.47, 0.13, 0.08)
  cyl(g, steel, -0.42, 1.46, 1.47, 0.18, 0.18)
  const doors = [-1, 1].map((side) => {
    const chamber = group(moving, x, 0, z)
    chamber.rotation.y = angle
    const g = group(chamber, 0, 0, 0.28)
    const dx = side * 0.84 - 0.42
    // 观察孔由实体边框组成，窗玻璃在整厂导出时单独合批。
    box(g, 0xaabbce, dx, 0.98, 1.67, 1.64, 0.8, 0.1)
    box(g, 0xaabbce, dx, 3.12, 1.67, 1.64, 0.32, 0.1)
    for (const edge of [-1, 1]) {
      box(g, 0xaabbce, dx + edge * 0.735, 2.17, 1.67, 0.17, 1.58, 0.1)
      box(g, dark, dx + edge * 0.643, 2.17, 1.74, 0.09, 1.58, 0.08)
      box(g, dark, dx, 2.17 + edge * 0.765, 1.74, 1.27, 0.075, 0.08)
    }
    const glass = box(g, 0x194562, dx, 2.17, 1.72, 1.23, 1.48, 0.025)
    glass.material = new T.MeshStandardMaterial({
      color: 0x327493,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
    glass.userData.window = true
    box(g, 0x528ba3, dx, 2.76, 1.82, 0.97, 0.06, 0.02)
    box(g, black, side * 0.12 - 0.42, 1.9, 1.85, 0.07, 0.89, 0.1)
    box(g, cyan, dx, 1.21, 1.74, 1.46, 0.039, 0.04)
    return g
  })
  box(g, orange, -0.42, 3.36, 1.59, 3.61, 0.14, 0.1)
  box(g, dark, 1.98, 2.03, 1.69, 0.92, 1.8, 0.25, 0.06)
  box(g, 0x227d9e, 1.98, 2.41, 1.83, 0.69, 0.67, 0.06)
  for (let i = 0; i < 4; i++) box(g, cyan, 1.91, 2.61 - i * 0.12, 1.87, 0.38, 0.026, 0.01)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++)
      box(
        g,
        i === 0 && j === 3 ? orange : steel,
        1.72 + 0.17 * j,
        1.49 + i * 0.15,
        1.84,
        0.11,
        0.09,
        0.04,
      )
  for (let i = 0; i < 9; i++) box(g, dark, 2.635, 1.01 + i * 0.13, 0, 0.02, 0.055, 2)
  box(g, steel, 0, 3.53, -0.05, 4.3, 0.07, 2.45)
  box(g, white, -0.6, 3.62, -0.05, 2.7, 0.15, 2.22)
  for (let i = 0; i < 2; i++) {
    cyl(g, black, 1.15, 3.61, -0.62 + i * 1.2, 0.48, 0.13)
    for (let j = -2; j <= 2; j++)
      box(g, steel, 1.15 + j * 0.14, 3.69, -0.62 + i * 1.2, 0.04, 0.04, 0.75)
  }
  cyl(g, dark, 2.17, 3.77, 1, 0.08, 0.55)
  if (fixedLamp) cyl(g, green, 2.17, 4.13, 1, 0.105, 0.28)
  return (progress: number) => {
    const open =
      1 - T.MathUtils.smoothstep(progress, 0, 0.12) + T.MathUtils.smoothstep(progress, 0.9, 1)
    doors[0].position.x = -open * 0.84
    doors[1].position.x = open * 0.84
  }
}
const up = v(0, 1, 0)
function connect(m: T.Mesh, a: T.Vector3, b: T.Vector3) {
  const d = b.clone().sub(a)
  m.position.lerpVectors(a, b, 0.5)
  m.scale.y = d.length()
  m.quaternion.setFromUnitVectors(up, d.normalize())
}

export function arm(p: Parent, x: number, z: number, transfer = false) {
  const g = group(p, x, 0, z)
  cyl(g, black, 0, 0.12, 0, 0.64, 0.24)
  cyl(g, orange, 0, 0.44, 0, 0.51, 0.44)
  cyl(g, dark, 0, 0.72, 0, 0.41, 0.15)
  for (let i = 0; i < 8; i++) {
    const angle = (i * pi) / 4
    cyl(g, steel, 0.565 * Math.cos(angle), 0.26, 0.565 * Math.sin(angle), 0.043, 0.07)
  }
  const pivot = group(g, 0, 0.8, 0)
  const joints = [0, 1, 2].map((i) => {
    const joint = group(pivot)
    const r = [0.43, 0.35, 0.235][i]
    cyl(joint, orange, 0, 0, 0, r, r * 2).rotation.z = pi / 2
    cyl(joint, dark, 0, 0, 0, r * 0.72, r * 2.07).rotation.z = pi / 2
    cyl(joint, steel, 0, 0, 0, r * 0.4, r * 2.13).rotation.z = pi / 2
    return joint
  })
  for (const joint of joints) bake(joint)
  const lower = box(pivot, orange, 0, 0, 0, 0.51, 1, 0.57, 0.09)
  const upper = box(pivot, orange, 0, 0, 0, 0.4, 1, 0.43, 0.08)
  const pipe = cyl(pivot, black, 0, 0, 0, 0.066, 1)
  const tool = joints[2]
  cyl(tool, dark, 0, -0.25, 0, 0.19, 0.29)
  const fingers = [-1, 1].map((s) => box(tool, steel, s * 0.17, -0.53, 0, 0.08, 0.34, 0.16))
  const part = transfer ? sleeve(pivot) : null
  return (t: number) => {
    const a = (t * pi) / 7
    pivot.rotation.y = (x > 7 ? -2.39 : pi) + Math.sin(a) * 0.82
    const bend = 0.13 + 0.28 * Math.sin(a * 2)
    const elbow = v(0, 1.77 * Math.cos(bend), 1.77 * Math.sin(bend))
    const wrist = elbow.clone().add(v(0, -1.56 * Math.sin(bend), 1.56 * Math.cos(bend)))
    if (transfer) {
      // 轨道工位面向机床、背靠输送带。抬腕后转向，按两段连杆的固定长度求肘点。
      const smooth = T.MathUtils.smoothstep
      const towardBelt = smooth(t, 2.6, 4.15) - smooth(t, 5.85, 7.4)
      // 先等门全开，再沿门中心线进退。回转必须在手腕离开门框后开始。
      const approach = Math.min(t, 10 - t)
      const machine = smooth(approach, 0.8, 1.55) - smooth(approach, 1.85, 2.6)
      const belt = smooth(t, 3.2, 4.3) - smooth(t, 5.7, 6.8)
      pivot.rotation.y = pi * (1 - towardBelt)
      wrist.set(0, 1.95 - 0.73 * machine - 1.03 * belt, 1.28 + 1.29 * machine + 0.73 * belt)
      const distance = wrist.length()
      const axis = Math.atan2(wrist.z, wrist.y)
      const angle = axis - Math.acos((1.77 ** 2 + distance ** 2 - 1.56 ** 2) / (2 * 1.77 * distance))
      elbow.set(0, 1.77 * Math.cos(angle), 1.77 * Math.sin(angle))
    }
    joints[1].position.copy(elbow)
    joints[2].position.copy(wrist)
    connect(lower, v(), elbow)
    connect(upper, elbow, wrist)
    connect(pipe, elbow.clone().add(v(0, 0.31, 0)), wrist.clone().add(v(0, 0.27, 0)))
    const grip = Math.min(t, 10 - t)
    const hold = T.MathUtils.smoothstep(grip, 1.55, 1.8) - T.MathUtils.smoothstep(grip, 4.4, 4.7)
    if (part) {
      // 松爪时工件留在夹具或带面上，闭门后隐藏，避免随地轨横移。
      if (grip < 1.55) part.position.set(0, 0.66, 2.57)
      else part.position.set(0, wrist.y - 0.56, wrist.z)
      // 出料与来料在输送带处错开，带上的移动由车间实例接续。
      part.scale.setScalar(grip >= 4.7 ? 0 : T.MathUtils.smoothstep(grip, 0, 0.09))
    }
    const gap = transfer ? 0.3 - 0.075 * hold : 0.14 + 0.05 * Math.cos(a)
    fingers.forEach((f, i) => (f.position.x = (i ? 1 : -1) * gap))
  }
}

export function sleeve(p: Parent) {
  const g = group(p)
  const outline = [
    [0.085, -0.18],
    [0.164, -0.18],
    [0.18, -0.164],
    [0.18, 0.13],
    [0.19, 0.15],
    [0.19, 0.18],
    [0.085, 0.18],
    [0.085, -0.18],
  ]
  mesh(
    g,
    new T.LatheGeometry(
      outline.map(([x, y]) => new T.Vector2(x, y)),
      24,
    ),
    0xb3c6db,
    0,
    0,
    0,
  )
  return g
}
export function slot(i: number) {
  return v(-6.44 + (i % 4) * 0.46, 1.33, 2.1 + Math.floor(i / 4) * 0.48)
}
export function humanoid(parent: Parent, factory = false) {
  const g = group(parent, -5.13, 0, 1.53)
  for (const s of [-1, 1]) {
    box(g, dark, s * 0.26, 0.13, 0.08, 0.42, 0.26, 0.71, 0.08)
    box(g, white, s * 0.26, 0.56, 0, 0.31, 0.83, 0.39, 0.1)
    cyl(g, black, s * 0.26, 0.97, 0, 0.19, 0.35).rotation.z = pi / 2
    box(g, white, s * 0.23, 1.28, 0, 0.38, 0.6, 0.42, 0.09)
  }
  cyl(g, black, 0, 1.69, 0, 0.37, 0.55)
  box(g, white, 0, 2.08, 0, 1.01, 0.83, 0.65, 0.2)
  box(g, dark, 0, 2.21, 0.3, 0.58, 0.23, 0.08, 0.04)
  box(g, cyan, 0, 2.22, 0.35, 0.35, 0.04, 0.02)
  cyl(g, black, 0, 2.55, 0, 0.15, 0.27)
  const head = group(g, 0, 2.91, 0)
  for (const s of [-1, 1]) {
    cyl(head, dark, s * 0.32, 0, 0, 0.115, 0.065).rotation.z = pi / 2
    cyl(head, cyan, s * 0.36, 0, 0, 0.081, 0.016).rotation.z = pi / 2
    cyl(g, dark, s * 0.54, 2.32, 0, 0.19, 0.16).rotation.z = pi / 2
    for (let i = 0; i < 3; i++) box(g, steel, s * 0.22, 1.91 + i * 0.052, 0.323, 0.2, 0.019, 0.01)
  }
  box(head, white, 0, 0, 0, 0.66, 0.69, 0.59, 0.19)
  box(head, black, 0, 0, 0.19, 0.62, 0.34, 0.35, 0.115)
  box(head, cyan, 0, 0, 0.37, 0.39, 0.045, 0.02)
  for (const s of [-1, 1]) {
    cyl(head, steel, s * 0.147, 0, 0.374, 0.067, 0.024).rotation.x = pi / 2
    cyl(head, black, s * 0.147, 0, 0.39, 0.05, 0.02).rotation.x = pi / 2
    cyl(head, cyan, s * 0.147, 0, 0.401, 0.025, 0.008).rotation.x = pi / 2
  }
  bake(head)
  const hands = [1, -1].map((s) => {
    const shoulder = v(s * 0.59, 2.32, 0)
    const elbow = cyl(g, black, 0, 0, 0, 0.16, 0.3)
    elbow.rotation.z = pi / 2
    const upper = box(g, white, 0, 0, 0, 0.29, 1, 0.32, 0.08)
    const lower = box(g, white, 0, 0, 0, 0.24, 1, 0.25, 0.07)
    const stripe = box(g, orange, 0, 0, 0, 0.26, 1, 0.27)
    const hand = group(g)
    box(hand, dark, 0, 0, 0, 0.17, 0.28, 0.2, 0.035)
    const fingers = Array.from({ length: 5 }, (_, i) => {
      const digit = group(hand, -s * 0.05, i === 0 ? 0 : (i - 2.5) * 0.061, 0)
      box(digit, white, -s * 0.056, 0, 0, 0.105, 0.046, 0.049, 0.009)
      cyl(digit, dark, -s * 0.126, 0, 0, 0.029, 0.048)
      const tip = group(digit, -s * 0.126, 0, 0)
      box(tip, white, -s * 0.055, 0, 0, 0.105, 0.043, 0.049, 0.01)
      return { digit, tip }
    })
    return (target: T.Vector3, grip: number) => {
      const mid = shoulder.clone().lerp(target, 0.5)
      const delta = target.clone().sub(shoulder)
      // 双段等长手臂的肘点位于肩腕连线的垂直平分面。左右侧使用相反的外弯方向。
      const normal = v(s, -1, -0.5).projectOnPlane(delta).normalize()
      mid.addScaledVector(normal, Math.sqrt(Math.max(0.02, 1.27 ** 2 - delta.lengthSq() / 4)))
      elbow.position.copy(mid)
      connect(upper, shoulder, mid)
      connect(lower, mid, target)
      connect(stripe, mid.clone().lerp(target, 0.3), mid.clone().lerp(target, 0.46))
      hand.position.copy(target)
      fingers.forEach(({ digit, tip }, i) => {
        const side = i === 0 ? -1 : 1
        digit.position.z = side * (0.255 - grip * 0.055)
        tip.rotation.y = -side * s * grip * 0.32
      })
    }
  })
  const part = sleeve(parent)
  const start = v(-4.01, 1.32, 2.6)
  const raised = v(-4.68, 2.08, 2.48)
  return (phase: number, index: number) => {
    const t = Math.min(phase, 10)
    const segment = (a: number, b: number) => T.MathUtils.smoothstep(t, a, b)
    const end = slot(index)
    const above = end.clone().add(v(0, 0.53, 0))
    const pos = start
      .clone()
      .lerp(raised, segment(2, 4))
      .lerp(above, segment(4, 7))
      .lerp(end, segment(7, 8))
    part.position.copy(pos)
    part.rotation.z = (pi / 2) * (1 - segment(4, 6))
    if (factory) part.scale.setScalar(t < 8 ? 1 : 0)
    else part.visible = t < 8
    head.rotation.y = (pos.x + 5.13) * 0.55
    head.rotation.x = 0.51
    const local = pos.sub(g.position)
    hands.forEach((update, i) => {
      const side = i === 0 ? 1 : -1
      const grip = i === 0 ? segment(0, 2) - segment(8, 10) : segment(3, 4) - segment(5, 6.2)
      const target = local.clone().add(v(side * 0.22, i ? -0.12 : 0.06, 0))
      update(v(side * 0.86, 1.67, 0.53).lerp(target, grip), grip)
    })
  }
}
export function vehicleBody(p: Parent, deckParent?: Parent, wheelParent?: Parent) {
  const g = group(p)
  box(g, black, 0, 0.24, 0, 2.23, 0.38, 1.57, 0.14)
  box(g, orange, 0, 0.48, 0, 2.28, 0.35, 1.59, 0.1)
  box(g, dark, 0, 0.71, 0, 2.06, 0.16, 1.42, 0.05)
  const deck = deckParent ?? g
  box(deck, black, 0, 0.79, 0, 1.78, 0.08, 1.05)
  for (let j = -3; j <= 3; j++) box(deck, steel, j * 0.24, 0.832, 0, 0.125, 0.055, 0.97, 0.018)
  box(g, black, 0, 0.42, 0.8, 0.87, 0.19, 0.04, 0.025)
  for (let j = -2; j <= 2; j++) box(g, steel, j * 0.145, 0.42, 0.828, 0.045, 0.116, 0.02)
  for (const s of [-1, 1]) {
    cyl(g, black, s * 1.02, 0.65, 0, 0.13, 0.16)
    cyl(g, cyan, s * 1.02, 0.695, 0, 0.135, 0.023)
    box(g, cyan, s * 1.165, 0.46, 0, 0.035, 0.06, 0.54)
    for (const side of [-1, 1]) {
      cyl(g, dark, s * 0.91, 0.69, side * 0.59, 0.118, 0.08)
      cyl(g, yellow, s * 0.91, 0.745, side * 0.59, 0.075, 0.06)
      if (!wheelParent || (s === 1 && side === 1)) {
        const wheel = group(
          wheelParent ?? g,
          wheelParent ? 0 : s * 0.69,
          wheelParent ? 0 : 0.18,
          wheelParent ? 0 : side * 0.72,
        )
        cyl(wheel, black, 0, 0, 0, 0.176, 0.15).rotation.x = pi / 2
        cyl(wheel, steel, 0, 0, 0, 0.109, 0.17).rotation.x = pi / 2
        cyl(wheel, dark, 0, 0, 0, 0.053, 0.184).rotation.x = pi / 2
        for (let j = 0; j < 3; j++)
          box(wheel, white, 0, 0, 0, 0.18, 0.017, 0.176).rotation.z = (j * pi) / 3
      }
    }
    box(g, cyan, s * 0.73, 0.46, 0.8, 0.47, 0.07, 0.02)
    box(g, black, s * 1.14, 0.43, 0, 0.04, 0.28, 0.68)
  }
  return g
}

export function amr(p: Parent) {
  const g = vehicleBody(p)
  const tray = group(g, 0, 0.8, 0)
  box(tray, steel, 0, 0.08, 0, 2.05, 0.16, 1.56)
  for (let i = 0; i < 12; i++)
    sleeve(tray).position.set((i % 4) * 0.46 - 0.69, 0.34, Math.floor(i / 4) * 0.48 - 0.48)
  bake(tray)
  return (age: number, id: number, untilPickup: number) => {
    const target = id ? 0 : 8.4
    const base = id ? 3.6 : 10.44
    const move = (a: number, b: number) => T.MathUtils.smoothstep(age, a, b)
    const x = T.MathUtils.lerp(-5.8, target, move(8, 53))
    const parkedZ = 8.1
    const returnZ = 6.1 + 2 * move(53, 64)
    const approach = T.MathUtils.smoothstep(36 - untilPickup, 0, 28)
    const docking = T.MathUtils.smoothstep(36 - untilPickup, 28, 36)
    const parkedX = T.MathUtils.lerp(x, base, move(92, 150))
    g.position.set(
      T.MathUtils.lerp(parkedX, -5.8, approach),
      0,
      returnZ - 1.3 * (1 - move(0, 8)) + (6.1 - parkedZ) * approach - 1.3 * docking,
    )
    tray.visible = age < 64
    tray.position.y = 0.8 + 0.17 * (move(0, 6) - move(60, 64))
    return g.position
  }
}
