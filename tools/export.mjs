import { building } from './building.mjs'
import { compoundAMR } from './compound.mjs'
import { warehouse } from './warehouse.mjs'
// 离线打包：同一套几何用于可编辑的单机文件和大屏专用的实例化车间。
import { fixtures } from './fixtures.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  arm,
  vehicleBody,
  box,
  cnc,
  cyl,
  humanoid,
  black,
  dark,
  white,
  orange,
  steel,
  yellow,
  cyan,
  sleeve,
} from '../src/models.ts'
import {
  machines,
  lines,
  arms,
  packers,
  rowZ,
  railDistance,
  hallCenter,
  linePitch,
  halfRoad,
  roadPoint,
  processes,
  fleet,
  routes,
  armService,
  conveyorDistance,
  railPose,
} from '../src/factory/layout.ts'

// GLTFExporter 的二进制模式只用到 FileReader 的 Blob 读取接口。
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer
      this.onloadend()
    })
  }
}
const destination = new URL('../public/models/', import.meta.url)
await mkdir(destination, { recursive: true })
async function save(name, root, animations = []) {
  root.traverse((node) => {
    if (node.isMesh) node.geometry.normalizeNormals()
  })
  const bytes = await new GLTFExporter().parseAsync(root, { binary: true, animations })
  await writeFile(new URL(name + '.glb', destination), new Uint8Array(bytes))
  console.log(name, Math.round(bytes.byteLength / 1024), 'KiB')
}

// 从关节局部变换采样，保留父子层级，静止节点无需动画轨道。
function motion(root, seconds, pose) {
  const nodes = []
  root.traverse((node) => {
    node.name = 'part_' + nodes.length
    nodes.push(node)
  })
  const frames = Array.from({ length: seconds * 12 + 1 }, (_, i) => i / 12)
  const samples = nodes.map(() => ({ position: [], quaternion: [], scale: [] }))
  for (const t of frames) {
    pose(t)
    nodes.forEach((node, i) => {
      for (const key of Object.keys(samples[i])) samples[i][key].push(...node[key].toArray())
    })
  }
  pose(0)
  const tracks = []
  samples.forEach((sample, i) => {
    for (const [key, values] of Object.entries(sample)) {
      const size = key === 'quaternion' ? 4 : 3
      if (values.every((n, j) => Math.abs(n - values[j % size]) < 0.00001)) continue
      const Track = size === 4 ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
      tracks.push(new Track(nodes[i].name + '.' + key, frames, values))
    }
  })
  return new T.AnimationClip('Cycle', seconds, tracks)
}

// 全景的同一类零件合为一份顶点色几何，阵列里每台设备只占一个实例矩阵。
function compact(root) {
  root.updateMatrixWorld(true)
  const pieces = []
  root.traverse((node) => {
    if (!node.isMesh || !node.visible) return
    const source = node.geometry
    const geo = source.index ? source.toNonIndexed() : source.clone()
    geo.applyMatrix4(node.matrixWorld)
    geo.deleteAttribute('uv')
    const count = geo.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) node.material.color.toArray(colors, i * 3)
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(geo)
  })
  return mergeGeometries(pieces)
}
const hall = new T.Scene()
const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, metalness: 0.24 })
function populate(name, root, points, scale = 1) {
  const mesh = new T.InstancedMesh(compact(root), paint, points.length)
  mesh.name = name
  points.forEach(({ x, y = 0, z }, i) => {
    const matrix = new T.Matrix4().makeScale(scale, scale, scale)
    mesh.setMatrixAt(i, matrix.setPosition(x, y, z))
  })
  hall.add(mesh)
}
const machine = new T.Group()
const leaves = new T.Group()
machine.add(leaves)
const door = cnc(machine, leaves, 0, 0, 0, false)
// 单机文件保留三段灯罩。整厂将各颜色单独实例化，便于逐台点亮。
const tower = new T.Group()
const lenses = [0xe94546, 0xffb127, 0x24ce81]
lenses.forEach((color, i) => cyl(tower, color, 2.17, 4.99 - i * 0.41, 1, 0.245, 0.385))
machine.add(tower)
await save('cnc', machine, [motion(machine, 8, (t) => door(t / 8))])
machine.remove(tower)
door(0.5)
machine.remove(leaves)
for (const [i, side] of ['Left', 'Right'].entries()) {
  const leaf = leaves.children[i]
  const pane = leaf.children[0].children.find((child) => child.userData.window)
  const windowGroup = new T.Group()
  windowGroup.attach(pane)
  populate('Door' + side, leaf, machines)
  populate('Window' + side, windowGroup, machines)
  hall.getObjectByName('Window' + side).material = pane.material
}
populate('Machines', machine, machines)
for (const [i, name] of ['Red', 'Amber', 'Green'].entries()) {
  const lamp = new T.Group()
  cyl(lamp, lenses[i], 2.17, 4.99 - i * 0.41, 1, 0.245, 0.385)
  populate('Tower' + name, lamp, machines)
}
const robot = new T.Group()
const poseArm = arm(robot, 0, 0, true)
await save('robot-arm', robot, [motion(robot, armService, poseArm)])
poseArm(0)
populate(
  'Arms',
  robot,
  arms.map((station) => ({ ...station, x: railPose(station, 0).x, y: 0.12 })),
  1.12,
)
const human = new T.Group()
// 单元特写以输送线为原点，导出时平移到双脚中心，便于沿各线装托位复用。
const rig = new T.Group()
human.add(rig)
rig.position.set(5.13, 0, -1.53)
const poseHuman = humanoid(rig, true)
await save('humanoid', human, [motion(human, 120, (t) => poseHuman(t % 10, Math.floor(t / 10) % 12))])
poseHuman(4.5)
populate('Packers', human, packers, 1.35)
const truck = new T.Group()
const deck = new T.Group(),
  wheel = new T.Group()
vehicleBody(truck, deck, wheel)
const agv = new T.Group()
agv.add(truck, deck)
const wheelOffsets = [-1, 1].flatMap((s) => [-1, 1].map((t) => ({ x: s * 0.69, y: 0.18, z: t * 0.72 })))
for (const { x, y, z } of wheelOffsets) {
  const clone = wheel.clone()
  clone.position.set(x, y, z)
  agv.add(clone)
}
await save('agv', agv)
const cars = fleet.map((car) => roadPoint(car.route, car.position))
populate('Vehicles', truck, cars, 1.85)
populate('LiftDeck', deck, cars, 1.85)
populate(
  'DriveWheels',
  wheel,
  cars.flatMap((p) =>
    wheelOffsets.map((o) => ({ x: p.x + 1.85 * o.x, y: 1.85 * o.y, z: p.z + 1.85 * o.z })),
  ),
  1.85,
)
// 各工序的近景附件单独合批。远景不提交细小螺栓和接线管的三角面。
for (const stage of [0, 1, 2]) {
  const g = new T.Group()
  const trim = [0xf18b39, 0x26a6c4, 0x567cec][stage]
  box(g, trim, 0, 3.48, 1.72, 5.14, 0.09, 0.05)
  for (let i = 0; i < 2; i++)
    cyl(g, i ? cyan : yellow, 1.76 + 0.18 * i, 1.15, 1.851, 0.058, 0.12).rotation.x = Math.PI / 2
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) box(g, steel, side * 2.645, 2.44 + j * 0.082, -0.18, 0.04, 0.036, 1.56)
    for (let j = 0; j < 4; j++) cyl(g, dark, side * 1.76, 3.59, -1 + j * 0.61, 0.048, 0.08)
  }
  if (stage === 0) {
    for (let i = 0; i < 6; i++)
      cyl(g, steel, -1.47 + i * 0.24, 3.81, 0, 0.322, 0.043).rotation.z = Math.PI / 2
  } else if (stage === 1) {
    for (let i = 0; i < 10; i++)
      cyl(
        g,
        dark,
        -0.59 + 0.8 * Math.cos((i * Math.PI) / 5),
        4.18,
        0.8 * Math.sin((i * Math.PI) / 5),
        0.063,
        0.05,
      )
  } else {
    for (let j = 0; j < 5; j++) box(g, steel, -1 + j * 0.26, 4.46, -0.24, 0.092, 0.05, 1.15)
  }
  populate(
    'Tooling' + stage,
    g,
    machines.filter((m) => m.stage === stage),
  )
}
const pallet = new T.Group()
box(pallet, steel, 0, 0.11, 0, 2.03, 0.22, 1.53)
for (let i = 0; i < 12; i++)
  sleeve(pallet).position.set((i % 4) * 0.46 - 0.69, 0.39, Math.floor(i / 4) * 0.48 - 0.48)
await save('pallet', pallet)
populate(
  'Cargo',
  pallet,
  cars.map((p) => ({ ...p, y: 1.56 })),
  1.85,
)

const cell = new T.Group()
box(cell, 0x31485f, 0, 0.015, -4.6, 82, 0.12, 39)
for (const side of [-1, 1]) {
  box(cell, yellow, side * 40.8, 0.1, -4.6, 0.12, 0.04, 39)
  box(cell, steel, side * 41.45, 0.13, -4.6, 0.28, 0.14, 39)
  for (let z = -23; z <= 14; z += 2.5) {
    box(cell, dark, side * 41.45, 0.7, z, 0.28, 1.3, 0.28)
    box(cell, yellow, side * 41.45, 1.38, z, 0.29, 0.2, 0.29)
  }
  box(cell, yellow, side * 41.45, 1.2, -4.6, 0.085, 0.09, 39)
}
for (const [i] of processes.entries()) {
  const z = rowZ(i)
  const belt = z + conveyorDistance
  // 中央物料缓存区与两侧轨道分开，留出输送带连续通过的空间。
  box(cell, 0x16695f, 0, 0.09, z + 1.8, 4.7, 0.04, 7.4)
  for (const side of [-1, 1]) {
    box(cell, yellow, side * 2.34, 0.12, z + 1.8, 0.09, 0.035, 7.4)
    for (let j = 0; j < 2; j++) {
      const x = side * 1.08,
        center = z + 0.1 + j * 2.15
      box(cell, dark, x, 0.27, center, 1.85, 0.32, 1.8)
      box(cell, steel, x, 0.45, center, 1.78, 0.07, 1.72)
      for (const dx of [-0.4, 0.4])
        for (const dz of [-0.4, 0.4]) {
          cyl(cell, 0xb3c6db, x + dx, 0.7, center + dz, 0.32, 0.43)
          cyl(cell, dark, x + dx, 0.92, center + dz, 0.16, 0.02)
        }
    }
  }
  for (let j = 0; j < 6; j++) box(cell, white, -1.75 + j * 0.7, 0.13, z + 4.55, 0.33, 0.03, 1.18)
  box(cell, dark, 0, 0.82, belt, 79.6, 0.55, 1.32)
  box(cell, steel, 0, 1.12, belt, 79.6, 0.09, 1.1)
  box(cell, cyan, 0, 1.09, belt + 0.67, 79.6, 0.07, 0.068)
  for (let x = -39; x <= 39; x += 2) {
    box(cell, dark, x, 0.42, belt, 0.2, 0.8, 1.24)
    box(cell, black, x, 1.18, belt, 0.58, 0.06, 0.91)
  }
  // 两侧转运线位于机床外缘和护栏之间，三排按蛇形衔接。
  if (i < processes.length - 1) {
    const length = rowZ(i + 1) - z
    box(cell, dark, i % 2 ? -39.8 : 39.8, 0.85, belt + length / 2, 1.15, 0.48, length)
  }
}
const rail = new T.Group()
const railLength = arms[0].right - arms[0].left + 1.8
box(rail, black, 0, 0.07, 0, railLength, 0.14, 1.46)
for (const s of [-1, 1]) {
  box(rail, steel, 0, 0.15, s * 0.47, railLength, 0.08, 0.12)
  box(rail, yellow, 0, 0.15, s * 0.7, railLength, 0.03, 0.06)
}
populate('LinearRails', rail, arms)

// 每条地轨连同三台机床形成一个加工岛。侧护栏止于输送带前，避免截断横向物流。
const island = new T.Group()
const half = (arms[0].right - arms[0].left) / 2 + 2.87
const center = 0.42
const rear = -railDistance - 2.05
const front = conveyorDistance - railDistance - 0.87
box(island, 0x1c5259, center, 0.089, (rear + front) / 2, half * 2, 0.025, front - rear)
box(island, 0x23394b, center, 0.11, -railDistance, half * 2 - 0.28, 0.03, 3.85)
for (const side of [-1, 1]) {
  const edge = center + side * half
  box(island, yellow, edge, 0.12, (front + rear) / 2, 0.075, 0.032, front - rear)
  box(island, yellow, center, 0.12, side > 0 ? front : rear, half * 2, 0.032, 0.08)
  for (const z of [-2.6, -0.65, 1.3]) {
    box(island, yellow, edge, 1.01, z, 0.105, 1.86, 0.105)
    box(island, black, edge, 0.22, z, 0.24, 0.27, 0.24)
    box(island, black, edge, 1.97, z, 0.13, 0.08, 0.13)
  }
  for (let j = 0; j < 9; j++)
    box(island, black, edge, 0.33 + j * 0.19, -0.65, 0.035, j % 4 === 0 ? 0.07 : 0.022, 3.9)
  for (let j = 1; j < 20; j++) box(island, black, edge, 1.09, -2.6 + j * 0.195, 0.025, 1.52, 0.025)
}
populate('MachiningIslands', island, arms)

const station = new T.Group()
box(station, dark, 0, 0.8, 1.9, 5.5, 1.6, 2.35)
box(station, orange, 0, 1.4, 3.09, 5.48, 0.16, 0.08)
for (let i = 0; i < 12; i++)
  box(station, black, -1.77 + (i % 4) * 0.62, 1.61, 0.94 + Math.floor(i / 4) * 0.65, 0.53, 0.04, 0.53)
box(station, steel, 0, 0.9, 3.94, 3.5, 1.18, 1.66)
for (let x = -1.5; x <= 1.5; x += 0.3) box(station, black, x, 1.5, 3.94, 0.15, 0.1, 1.64)
box(station, 0x17768f, 0, 0.105, 6.3, 7, 0.06, 4.2)
populate('PackingStations', station, packers)
for (const x of [-34, -12, 34]) {
  box(cell, steel, x, 0.84, 11.6, 10, 1.6, 1.7)
  box(cell, dark, x, 1.74, 11.6, 10, 0.18, 1.8)
  for (const dx of [-3.3, 0, 3.3]) {
    box(cell, 0x246889, x + dx, 2.31, 11.6, 2.68, 1.09, 1.52)
    box(cell, cyan, x + dx, 2.28, 12.37, 1.1, 0.11, 0.03)
  }
}
populate('ProductionCells', cell, lines)
await warehouse(populate, save)
await compoundAMR(populate, save, motion)
const floor = new T.Group()
const depth = linePitch * 3
box(floor, 0x142c44, 0, -1.35, hallCenter, 180, 2.35, depth)
box(floor, 0x41566b, 0, -0.14, hallCenter, 178, 0.28, depth - 1)
for (const side of [-1, 1]) {
  box(floor, cyan, 0, -0.74, hallCenter + side * (depth / 2 + 0.02), 179, 0.17, 0.06)
  box(floor, cyan, side * 90.02, -0.74, hallCenter, 0.06, 0.17, depth - 1)
  for (let x = -85; x <= 85; x += 5)
    box(floor, black, x, -1.8, hallCenter + side * (depth / 2 + 0.01), 3, 0.35, 0.1)
}
for (const route of routes) {
  const { z } = roadPoint(route, halfRoad)
  box(floor, 0x162738, 0, 0.015, z + 3, 172, 0.08, 11)
  for (const side of [-1, 1]) box(floor, yellow, 0, 0.08, z + 3 + side * 5.44, 172, 0.045, 0.13)
  for (let x = -80; x <= 80; x += 4) box(floor, white, x, 0.09, z + 3, 1.65, 0.045, 0.12)
  box(floor, 0x17768f, 0, 0.105, z + 6, 7, 0.06, 4.2)
}
for (const x of [-86.7, 0, 86.7]) {
  for (const side of [-1, 1])
    box(floor, yellow, x + side * 1.08, 0.083, hallCenter, 0.084, 0.04, depth - 2)
  for (let z = hallCenter - depth / 2 + 2; z <= hallCenter + depth / 2 - 2; z += 2.5)
    box(floor, white, x, 0.081, z, 0.12, 0.03, 1.32)
}
for (const route of routes) {
  const z = roadPoint(route, halfRoad).z
  for (const side of [-1, 1]) {
    // 回程道感应补能区
    box(floor, 0x14636d, side * 42, 0.096, z + 6, 14, 0.056, 3.9)
    for (let j = -5; j <= 5; j++) box(floor, cyan, side * 42 + j, 0.133, z + 6, 0.15, 0.02, 2.9)
  }
}
fixtures(populate)
building(populate)
populate('Deck', floor, [{ x: 0, z: 0 }])
await save('factory', hall)
