import { rackLabels, scanner } from './overlays'
import { shipping } from './warehouse'
import { review } from './compound'
import * as T from 'three'
import { distantPallet, staticVisibility } from './renderBudget'
import { cuttingTicks, type Part, type Pallet } from './production'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { robotMotion } from './robots'
import { nameplates } from './signage'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  arms,
  lines,
  machines,
  roadPoint,
  circuit,
  heading,
  dwellSeconds,
  hallCenter,
  gateX,
  palletScale,
  packers,
  doorPose,
  doorTravel,
  conveyorDistance,
  palletSize,
  routes,
} from './layout'
import { location, type Factory, type Signal } from './simulation'

export type View = {
  kind:
    | 'all'
    | 'top'
    | 'line'
    | 'machine'
    | 'car'
    | 'robot'
    | 'inspection'
    | 'gate'
    | 'depot'
    | 'forklift'
    | 'compound'
  index: number
}
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const colors = {
  green: new T.Color(0x24ff9b),
  amber: new T.Color(0xffb127),
  red: new T.Color(0xff263e),
}
const unlit = new T.Color(0x192434)

function softDisc() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32)
  gradient.addColorStop(0, '#fff')
  gradient.addColorStop(0.19, '#ffffffd0')
  gradient.addColorStop(0.45, '#ffffff52')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(canvas)
}

export async function loadHall(factory: Factory) {
  const loader = new GLTFLoader()
  const [hall, arm, human, compound] = await Promise.all(
    ['factory', 'robot-arm', 'humanoid', 'compound-amr'].map((name) =>
      loader.loadAsync(import.meta.env.BASE_URL + 'models/' + name + '.glb'),
    ),
  )
  const left = hall.scene.getObjectByName('DoorLeft') as T.InstancedMesh
  const right = hall.scene.getObjectByName('DoorRight') as T.InstancedMesh
  // 窗和门共享同一实例矩阵，材质按透明与不透明分开排序。
  for (const [name, leaf] of [
    ['WindowLeft', left],
    ['WindowRight', right],
  ] as const) {
    const pane = hall.scene.getObjectByName(name) as T.InstancedMesh
    pane.instanceMatrix = leaf.instanceMatrix
  }
  const matrix = new T.Matrix4()
  for (const leaf of [left, right]) leaf.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const moveArms = robotMotion(
    hall.scene,
    arm,
    arms,
    1.12,
    (station) => {
      // 与关节共用采样时刻。每次写回整组，跳帧或跨周期也不会留下未关闭的门。
      const pose = factory.production.pose(station)
      const travel = doorTravel * doorPose(pose.phase).open
      for (const m of station.served) {
        const offset = pose.target === m ? travel : 0
        left.setMatrixAt(m.index, matrix.makeTranslation(m.x - offset, 0, m.z))
        right.setMatrixAt(m.index, matrix.makeTranslation(m.x + offset, 0, m.z))
      }
      return pose
    },
    hall.scene.getObjectByName('Arms') as T.InstancedMesh,
  )
  const moveHumans = robotMotion(
    hall.scene,
    human,
    packers,
    1.35,
    (station) => {
      const bay = factory.production.bays[station.index]
      return {
        x: station.x,
        phase: bay.slot * 10 + Math.min(9.91, factory.production.time - bay.start),
      }
    },
    hall.scene.getObjectByName('Packers') as T.InstancedMesh,
  )
  const moveCompounds = robotMotion(
    hall.scene,
    compound,
    lines.map((l) => ({ ...l, z: l.z + review.laneZ })),
    1,
    (station) => {
      const { x, phase } = factory.production.compound(station.index)
      return { x: station.x + x, phase }
    },
    hall.scene.getObjectByName('Compounds') as T.InstancedMesh,
  )
  return {
    moveCompounds,
    root: hall.scene,
    moveArms(time: number, frustum: T.Frustum) {
      moveArms(time, frustum)
      left.instanceMatrix.needsUpdate = right.instanceMatrix.needsUpdate = true
    },
    moveHumans,
  }
}
export function release(root: T.Object3D) {
  const materials = new Set<T.Material>()
  root.traverse((node) => {
    if (node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Line) {
      node.geometry.dispose()
      if (node instanceof T.InstancedMesh) node.dispose()
      const list: T.Material[] = Array.isArray(node.material) ? node.material : [node.material]
      list.forEach((m) => materials.add(m))
    }
  })
  materials.forEach((m) => m.dispose())
}

export function createView(
  assets: Awaited<ReturnType<typeof loadHall>>,
  canvas: HTMLCanvasElement,
  markers: HTMLElement[],
  factory: Factory,
  onSelect: (view: View) => void,
  onPart: (p: Part) => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio))
  const scene = new T.Scene()
  function lighting() {
    const studio = new RoomEnvironment()
    const pmrem = new T.PMREMGenerator(renderer)
    const env = pmrem.fromScene(studio, 0.04, 0.1, 100)
    scene.environment = env.texture
    scene.environmentIntensity = 0.34
    pmrem.dispose()
    studio.dispose()
    return env
  }
  let env = lighting()
  const hall = assets.root
  scene.add(hall)
  const visibility = staticVisibility(hall)
  const frustum = new T.Frustum()
  const clip = new T.Matrix4()
  const atlas = nameplates(scene)
  const labels = rackLabels(scene, factory)
  const sector = scanner(scene)
  const sun = new T.DirectionalLight(0xfff5e8, 2.24)
  sun.position.set(-46, 85, 50)
  const rim = new T.DirectionalLight(0x77bfff, 1.72)
  rim.position.set(30, 42, -68)
  scene.add(sun, rim, new T.HemisphereLight(0xd4eeff, 0x738ca1, 1.76))
  const grid = new T.GridHelper(840, 140, 0x307195, 0x307195)
  grid.material.transparent = true
  grid.material.opacity = 0.25
  grid.position.y = -3
  scene.add(grid)
  const camera = new T.OrthographicCamera(-110, 110, 90, -90, 0.5, 1500)
  const controls = new OrbitControls(camera, canvas)
  controls.maxPolarAngle = Math.PI * 0.46
  controls.minPolarAngle = 0.01
  controls.enableDamping = true
  controls.minZoom = 0.65
  controls.maxZoom = 21
  controls.screenSpacePanning = false
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const width = Math.max(221, (181 * w) / h)
    camera.left = -width / 2
    camera.right = width / 2
    camera.top = (width * h) / (2 * w)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  resize()

  function instances(name: string) {
    const mesh = hall.getObjectByName(name)
    if (!(mesh instanceof T.InstancedMesh)) throw new Error('模型缺少实例组 ' + name)
    return mesh
  }
  const boundaries = [instances('WestGallery'), instances('EastGallery'), instances('NorthWall')]
  const equipment = instances('Machines')
  const doors = [instances('DoorLeft'), instances('DoorRight')]
  const industrial = instances('Arms')
  const humans = instances('Packers')
  // 厂房文件单独打开时包含静态姿态，运行时只用于拾取，画面采用带关节动画的实例。
  const compounds = instances('Compounds')
  compounds.visible = humans.visible = industrial.visible = false
  const vehicles = instances('Vehicles')
  const tooling = [0, 1, 2].map((stage) => instances('Tooling' + stage))
  const wheels = instances('DriveWheels'),
    deck = instances('LiftDeck')
  const offsets = [-1, 1].flatMap((s) =>
    [-1, 1].map((t) => new T.Matrix4().makeTranslation(s * 0.69, 0.18, t * 0.72)),
  )
  const roll = new T.Matrix4(),
    chassis = new T.Matrix4()
  const trucks = instances('Forklifts')
  const forks = instances('ForkCarriages')
  const masts = instances('ForkMasts')
  const zones = instances('WarehouseZones')
  const source = instances('Cargo')
  source.visible = false
  // 同一批次绘制车载、辊台、叉车和货架托盘，容量包含每个库区的交接缓存。
  const loads = new T.InstancedMesh(
    source.geometry,
    source.material,
    source.count + packers.length * (factory.dispatch.stores[0].stock.length + 5),
  )
  scene.add(loads)
  const farPallet = distantPallet()
  const visibleBounds = new T.Sphere()
  function inView(x: number, y: number, z: number, r: number) {
    visibleBounds.center.set(x, y, z)
    visibleBounds.radius = r
    return frustum.intersectsSphere(visibleBounds)
  }
  const palletIds: Pallet[] = []
  const loadScale = v(palletScale, palletScale, palletScale)
  function showPallet(p: Pallet, x: number, y: number, z: number, angle = 0) {
    if (!inView(x, y, z, 2.2)) return
    palletIds[loads.count] = p
    loads.setMatrixAt(loads.count++, matrix.makeRotationY(angle).scale(loadScale).setPosition(x, y, z))
  }
  function moveStorage() {
    loads.geometry = camera.zoom < 3 ? farPallet : source.geometry
    loads.count = 0
    for (const store of factory.dispatch.stores) {
      const x = store.origin.x + store.x,
        z = store.origin.z + store.z,
        i = store.index
      trucks.setMatrixAt(i, matrix.makeTranslation(x, 0, z))
      masts.setMatrixAt(i, matrix.makeTranslation(x, Math.max(0, store.lift - 2.35), z))
      forks.setMatrixAt(i, matrix.makeTranslation(x, store.lift, z))
      store.visit(showPallet)
      const bay = factory.production.bays[i],
        p = packers[i]
      if (bay.full) {
        const u =
          bay.release === undefined
            ? 0
            : T.MathUtils.smoothstep(factory.production.time - bay.release, 0, 2)
        showPallet(bay.full, p.x - 0.84 * (1 - u), 1.33 + 0.25 * u, p.z + 1.59 + 2.35 * u)
      }
    }
    for (const task of factory.dispatch.queue) {
      if (task.outbound) {
        const { origin } = factory.dispatch.stores[task.station]
        showPallet(task.pallet, origin.x + shipping.x, shipping.height, origin.z)
        continue
      }
      const p = packers[task.station]
      showPallet(task.pallet, p.x, 1.58, p.z + 3.94)
    }
    for (const batch of [trucks, masts, forks, loads]) {
      batch.instanceMatrix.needsUpdate = true
      batch.boundingSphere = null
    }
  }
  const status: Record<Signal, T.InstancedMesh> = {
    green: instances('TowerGreen'),
    amber: instances('TowerAmber'),
    red: instances('TowerRed'),
  }
  const stackMaterial = new T.MeshBasicMaterial()
  for (const lamp of Object.values(status)) lamp.material = stackMaterial
  const disc = softDisc()
  const matrix = new T.Matrix4()
  const rotation = new T.Quaternion().setFromAxisAngle(v(1, 0, 0), -Math.PI / 2)
  // 每台机床共用同一张接触阴影贴图，避免全厂每帧重算阴影贴图。
  const shadows = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: disc,
      color: 0x020611,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
    machines.length,
  )
  for (const m of machines)
    shadows.setMatrixAt(m.index, matrix.compose(v(m.x, 0.19, m.z), rotation, v(11, 9, 1)))
  scene.add(shadows)

  const contact = new T.InstancedMesh(
    shadows.geometry,
    shadows.material,
    factory.dispatch.cars.length + packers.length + lines.length,
  )
  contact.frustumCulled = false
  scene.add(contact)
  const shadowSize = v()
  function footprint(x: number, z: number, w: number, d: number, yaw = 0) {
    contact.setMatrixAt(
      contact.count++,
      matrix
        .makeRotationY(yaw)
        .multiply(flat)
        .scale(shadowSize.set(w, d, 1))
        .setPosition(x, 0.196, z),
    )
  }
  const positions = new T.Float32BufferAttribute(new Float32Array(machines.length * 3), 3)
  const tint = new T.Float32BufferAttribute(new Float32Array(machines.length * 3), 3)
  const bulbs = new T.BufferGeometry()
  bulbs.setAttribute('position', positions)
  bulbs.setAttribute('color', tint)
  const light = new T.PointsMaterial({
    map: disc,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    sizeAttenuation: false,
  })
  const points = new T.Points(bulbs, light)
  points.frustumCulled = false
  scene.add(points)
  const ringMaterial = new T.MeshBasicMaterial({
    color: 0xff344b,
    transparent: true,
    depthWrite: false,
  })
  const rings = new T.InstancedMesh(new T.RingGeometry(1, 1.17, 32), ringMaterial, lines.length)
  rings.frustumCulled = false
  scene.add(rings)
  let lastState = -1
  function refreshLamps() {
    if (lastState === factory.production.time) return
    lastState = factory.production.time
    rings.count = 0
    for (const m of machines) {
      const signal = factory.lights[m.index]
      for (const key of ['green', 'amber', 'red'] as const) {
        status[key].setColorAt(m.index, key === signal ? colors[key] : unlit)
      }
      const c = colors[signal]
      const y = signal === 'red' ? 4.99 : signal === 'amber' ? 4.58 : 4.17
      positions.setXYZ(m.index, m.x + 2.17, y, m.z + 1)
      tint.setXYZ(m.index, c.r, c.g, c.b)
      if (signal === 'red')
        rings.setMatrixAt(rings.count++, matrix.compose(v(m.x, 0.23, m.z), rotation, v(3.2, 3.2, 1)))
    }
    for (const lamp of Object.values(status)) lamp.instanceColor!.needsUpdate = true
    rings.instanceMatrix.needsUpdate = true
    tint.needsUpdate = positions.needsUpdate = true
  }
  const tintActive = new T.Color(0x37ddff),
    tintIdle = new T.Color(0x618ba2)
  const trackers = new T.InstancedMesh(
    new T.RingGeometry(2.54, 2.62, 56),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.82, depthWrite: false }),
    factory.dispatch.cars.length,
  )
  trackers.frustumCulled = false
  scene.add(trackers)
  const faultBeacons = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: disc, color: 0xff1b34, transparent: true, depthWrite: false }),
    lines.length,
  )
  faultBeacons.frustumCulled = false
  scene.add(faultBeacons)
  const strip = new T.MeshBasicMaterial({ color: 0x29dcff, transparent: true, opacity: 0.58 })
  const pulse = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ color: 0x8efaff }),
    routes.length * 26,
  )
  pulse.frustumCulled = false
  scene.add(pulse)
  const flat = new T.Matrix4().makeRotationX(-Math.PI / 2)
  const pathGeometry = new T.PlaneGeometry(1, 0.16)
  const lanes = new T.InstancedMesh(pathGeometry, strip, routes.length * circuit)
  for (const route of routes) {
    for (let s = 0; s < circuit; s++) {
      const p = roadPoint(route, s + 0.5)
      matrix.makeRotationY(heading(s + 0.5)).multiply(flat)
      lanes.setMatrixAt(route * circuit + s, matrix.setPosition(p.x, 0.17, p.z))
    }
  }
  scene.add(lanes)
  const unit = v(1.85, 1.85, 1.85)
  const streak = v(2.4, 0.33, 1)
  // 装货后车辆与托盘共享世界坐标，不同环路共享一个车辆绘制批次。
  for (const batch of [vehicles, loads, wheels, deck]) {
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.frustumCulled = false
  }
  // 已落位的工件和输送件共用一次实例绘制，机械手放开后再接管显示。
  const pieces = new T.InstancedMesh(
    new T.LatheGeometry(
      [
        [0.1, -0.21],
        [0.205, -0.21],
        [0.22, 0.18],
        [0.22, 0.21],
        [0.1, 0.21],
        [0.1, -0.21],
      ].map(([r, h]) => new T.Vector2(r, h)),
      16,
    ),
    new T.MeshStandardMaterial({ color: 0xd3ecff, metalness: 0.52, roughness: 0.29 }),
    packers.length * palletSize + machines.length * 4,
  )
  pieces.frustumCulled = false
  scene.add(pieces)
  const scan = new T.InstancedMesh(
    new T.PlaneGeometry(1.12, 0.72),
    new T.MeshBasicMaterial({
      color: 0x35fff1,
      transparent: true,
      opacity: 0.36,
      side: T.DoubleSide,
      depthWrite: false,
    }),
    packers.length + lines.length,
  )
  scan.frustumCulled = false
  scene.add(scan)
  const cutters = new T.InstancedMesh(
    new T.BoxGeometry(0.12, 0.94, 0.08),
    new T.MeshStandardMaterial({ color: 0xf7cd76, metalness: 0.45 }),
    machines.length,
  )
  cutters.frustumCulled = false
  scene.add(cutters)
  const pieceIds: Part[] = []
  function moveParts() {
    pieces.count = 0
    const place = (part: Part, x: number, y: number, z: number, angle = 0) => {
      if (!inView(x, y, z, 0.36)) return
      pieceIds[pieces.count] = part
      pieces.setMatrixAt(pieces.count++, matrix.makeRotationZ(angle).setPosition(x, y, z))
    }
    const flow = factory.production
    scan.count = 0
    cutters.count = 0
    for (const m of machines) {
      const tool = flow.tools[m.index]
      if (tool.service || !tool.current) continue
      place(tool.current, m.x - 0.42, 1.76, m.z + 1.47)
      if (!tool.remaining) continue
      // 主轴依据剩余加工时间推进，故障时进给和旋转一同冻结。
      const progress = 1 - tool.remaining / cuttingTicks
      const depth =
        Math.min(1, progress * 8, (1 - progress) * 8) * (0.84 + 0.06 * Math.sin(progress * 32))
      cutters.setMatrixAt(
        cutters.count++,
        matrix.makeRotationY(progress * 390).setPosition(m.x - 0.42, 3.3 - depth, m.z + 1.47),
      )
    }
    cutters.instanceMatrix.needsUpdate = true
    flow.bays.forEach((bay, index) => {
      const p = packers[index]
      bay.parts.forEach((item, i) =>
        place(item, p.x - 1.77 + (i % 4) * 0.62, 1.85, p.z + 0.94 + Math.floor(i / 4) * 0.65),
      )
    })
    flow.buffers.forEach((queues, index) =>
      queues.forEach((queue, stage) => {
        const line = lines[index]
        for (const { part, ready, station, reviewAt } of queue) {
          if (reviewAt !== undefined) {
            const pose = flow.compound(index)
            place(part, line.x + pose.px, pose.py, line.z + pose.pz, pose.angle)
            if (pose.scanning)
              scan.setMatrixAt(
                scan.count++,
                matrix.makeTranslation(
                  line.x + pose.px,
                  pose.py + 0.11,
                  line.z + pose.pz + 0.27 * Math.sin(flow.time * 10),
                ),
              )
            continue
          }
          const m = machines[part.path[part.path.length - 1]]
          const start = m.x - 0.42
          const end = line.x + (stage === 1 ? -39.8 : 39.8)
          const elapsed = flow.time - ready + (stage === 2 ? 12 : 18)
          const z = m.z + conveyorDistance
          if (station !== undefined) {
            const dest = packers[station]
            const u = Math.min(1, elapsed / 8)
            const feed = Math.min(1, Math.max(0, (elapsed - 8) / 4))
            if (feed > 0.43 && feed < 0.84)
              scan.setMatrixAt(
                scan.count++,
                matrix.makeTranslation(
                  dest.x + 1.51,
                  1.91,
                  dest.z - 0.37 + 0.22 * Math.sin(flow.time * 8),
                ),
              )
            place(
              part,
              start + (dest.x + 1.51 - start) * u,
              1.42 + feed * 0.48,
              z + (dest.z + 1.44 - z) * feed,
              (T.MathUtils.smoothstep(feed, 0.8, 1) * Math.PI) / 2,
            )
          } else if (elapsed < 12) place(part, start + ((end - start) * elapsed) / 12, 1.42, z)
          else if (elapsed < 18 && stage < 2) place(part, end, 1.42, z + (10.5 * (elapsed - 12)) / 6)
        }
      }),
    )
    for (const arm of arms) {
      const { target, phase, x } = flow.pose(arm)
      if (!target || phase < 4.7 || phase > 5.3) continue
      const next = flow.tools[target.index].incoming
      if (next)
        place(
          next,
          x + (target.stage === 1 ? 1 : -1) * (5.3 - phase) * 2,
          1.42,
          target.z + conveyorDistance,
        )
    }
    scan.instanceMatrix.needsUpdate = true
    pieces.boundingSphere = null
    pieces.instanceMatrix.needsUpdate = true
  }
  function animate(t: number) {
    moveParts()
    for (let i = 0; i < pulse.count; i++) {
      const s = (((i % 26) * circuit) / 26 + t * 6) % circuit
      const { x, z } = roadPoint(Math.floor(i / 26), s)
      pulse.setMatrixAt(
        i,
        matrix.makeRotationY(heading(s)).multiply(flat).scale(streak).setPosition(x, 0.185, z),
      )
    }
    pulse.instanceMatrix.needsUpdate = true
    moveStorage()
    contact.count = 0
    labels.visible = camera.zoom > 4
    sector.visible = false
    for (const store of factory.dispatch.stores)
      footprint(store.origin.x + store.x, store.origin.z + store.z, 4.2, 5)
    for (const l of lines)
      footprint(l.x + factory.production.compound(l.index).x, l.z + review.laneZ, 3.45, 3.2)
    for (const mesh of tooling) mesh.visible = camera.zoom >= 3
    factory.dispatch.cars.forEach((car, i) => {
      const { x, z } = location(car)
      trackers.setMatrixAt(i, matrix.compose(v(x, 0.22, z), rotation, v(1, 1, 1)))
      const yaw = heading(car.position)
      footprint(x, z, 8.5, 5.85, yaw)
      trackers.setColorAt(
        i,
        car.yielding ? colors.amber : car.charging ? colors.green : car.task ? tintActive : tintIdle,
      )
      if (view.kind === 'car' && view.index === i && camera.zoom > 3) {
        sector.visible = true
        sector.material.uniforms.phase.value = 0.74 * Math.sin(t * 3.5)
        sector.rotation.y = yaw
        sector.position.set(x + 2.1 * Math.cos(yaw), 0.24, z - 2.1 * Math.sin(yaw))
      }
      chassis.makeRotationY(yaw).scale(unit).setPosition(x, 0.16, z)
      vehicles.setMatrixAt(i, chassis)
      // 以累计行程计算轮轴相位，停车不空转，跨环路零点时也不反转。
      roll.makeRotationZ(-car.distance / (0.176 * unit.x))
      offsets.forEach((local, j) =>
        wheels.setMatrixAt(i * 4 + j, matrix.multiplyMatrices(chassis, local).multiply(roll)),
      )
      const u = 1 - car.dwell / dwellSeconds
      const lift =
        car.phase === '装托'
          ? T.MathUtils.smoothstep(u, 0.7, 1)
          : car.phase === '运输'
            ? 1
            : car.phase === '卸货'
              ? 1 - T.MathUtils.smoothstep(u, 0, 0.3)
              : 0
      const height = 1.75 + 0.18 * lift
      deck.setMatrixAt(i, matrix.copy(chassis).setPosition(x, 0.16 + 0.18 * lift, z))
      if (!car.task) return
      const station = packers[car.task.station]
      const cargo = car.task.pallet
      if (car.task.outbound && (car.phase === '取货' || car.phase === '装托')) {
        const { origin } = factory.dispatch.stores[station.index]
        const f = car.phase === '取货' ? 0 : T.MathUtils.smoothstep(u, 0, 0.7)
        // 出库台先升至接车高度再平移，货叉退出后才由车辆接管托盘。
        const roll = T.MathUtils.smoothstep(f, 0.35, 1)
        showPallet(
          cargo,
          origin.x + shipping.x,
          height - (1.75 - shipping.height) * (1 - T.MathUtils.smoothstep(f, 0, 0.35)),
          origin.z - 3.35 * roll,
          Math.PI,
        )
      } else if (car.phase === '取货') showPallet(cargo, station.x, 1.58, station.z + 3.94)
      else if (car.phase === '装托') {
        const f = T.MathUtils.smoothstep(u, 0, 0.7)
        showPallet(cargo, x, height - 0.17 * (1 - f), z - 2.36 * (1 - f))
      } else if (car.phase === '卸货') {
        const f = T.MathUtils.smoothstep(u, 0.3, 1)
        showPallet(cargo, x, height - 0.09 * f, z + 3.35 * f, Math.PI)
      } else showPallet(cargo, x, height, z, yaw)
    })
    wheels.instanceMatrix.needsUpdate = deck.instanceMatrix.needsUpdate = true
    wheels.boundingSphere = deck.boundingSphere = null
    vehicles.instanceMatrix.needsUpdate = loads.instanceMatrix.needsUpdate = true
    contact.instanceMatrix.needsUpdate = true
    trackers.instanceColor!.needsUpdate = true
    trackers.instanceMatrix.needsUpdate = true
    assets.moveArms(t, frustum)
    assets.moveHumans(t, frustum)
    assets.moveCompounds(t, frustum)
    faultBeacons.count = 0
    const size = Math.max(1.3, 9 / camera.zoom) * (1 + 0.2 * Math.sin(4 * t))
    for (const alert of factory.active) {
      if (alert.severity !== 'red') continue
      const m = machines[alert.machine]
      faultBeacons.setMatrixAt(
        faultBeacons.count++,
        matrix.compose(v(m.x + 2.17, 5, m.z + 1), camera.quaternion, v(size, size, 1)),
      )
    }
    faultBeacons.instanceMatrix.needsUpdate = true
    ringMaterial.opacity = 0.62 + 0.32 * Math.cos(4 * t)
    light.size = Math.min(34, canvas.clientWidth * 0.012 * camera.zoom)
  }

  const outline = new T.LineLoop(
    new T.BufferGeometry().setFromPoints([v(-1), v(1), v(1, 0, 1), v(-1, 0, 1)]),
    new T.LineBasicMaterial({ color: 0x71f6ff }),
  )
  scene.add(outline)
  let view: View = { kind: 'all', index: 0 }
  let manual = false
  const origin = v(0, 0, hallCenter)
  const offset = v(64, 212, 240)
  camera.position.copy(offset)
  let shotAge = 0
  function focus(next: View) {
    shotAge = 0
    view = next
    manual = false
  }
  controls.addEventListener('start', () => {
    manual = true
  })
  function frameCamera(delta: number, tour: boolean, t: number) {
    const { kind, index } = view
    const target = origin.clone()
    const eye = offset.clone()
    let zoom = 0.85
    outline.visible = false
    if (kind === 'line') {
      const line = lines[index]
      target.set(line.x, 0, line.z - 3)
      zoom = 2.18
      outline.visible = true
      outline.position.set(line.x, 0.28, line.z - 24.4)
      outline.scale.set(41.9, 1, 39.6)
    }
    if (kind === 'top') {
      eye.set(0, 340, 4)
      zoom = 0.8
    }
    if (kind === 'machine') {
      const m = machines[index]
      target.set(m.x, 2, m.z)
      eye.set(112, 129, 286)
      zoom = 12
      outline.visible = true
      outline.position.set(m.x, 0.28, m.z - 2.58)
      outline.scale.set(3.06, 1, 5.2)
    }
    if (kind === 'robot') {
      const human = index >= arms.length
      const p = human ? packers[index - arms.length] : arms[index]
      target.set(human ? p.x : factory.production.pose(arms[index]).x, 2, p.z + (human ? 1 : -0.7))
      eye.set(human ? -99 : -196, human ? 141 : 235, 310)
      zoom = human ? 20 : 19
    }
    if (kind === 'compound') {
      const line = lines[index]
      target.set(line.x + factory.production.compound(index).x - 0.32, 1.72, line.z + 11.83)
      eye.set(-183, 171, 234)
      zoom = 20
    }
    if (kind === 'inspection') {
      const p = packers[index]
      target.set(p.x + 1.5, 1.5, p.z - 0.7)
      eye.set(140, 290, 180)
      zoom = 17
    }
    if (kind === 'gate') {
      const store = factory.dispatch.stores[index]
      target.set(gateX(index), 1.3, store.origin.z)
      eye.set(124, 245, 196)
      zoom = 10
    }
    if (kind === 'depot') {
      const dock = factory.dispatch.stores[index].origin
      target.set(dock.x, 1.6, dock.z + 2.8)
      eye.set(32, 162, 280)
      zoom = 9.2
    }
    if (kind === 'forklift') {
      const f = factory.dispatch.stores[index]
      target.set(f.origin.x + f.x, 1.9 + f.lift * 0.22, f.origin.z + f.z - 1.7)
      eye.set(196, 188, 216)
      zoom = 14
    }
    if (kind === 'car') {
      const p = location(factory.dispatch.cars[index])
      target.set(p.x, 1, p.z)
      eye.set(22, 195, 250)
      zoom = 6.5
    }
    if (!manual) {
      if (tour) {
        shotAge += delta
        const close = zoom > 5
        const orbit = close ? 0.22 : 0.085
        if (kind !== 'top') eye.applyAxisAngle(v(0, 1, 0), Math.sin(shotAge * 0.29 - 1) * orbit)
        // 远距离跨区先拉高机位，抵达目标再推近，避免平移时镜头穿过前景设备。
        const distance = controls.target.distanceTo(target)
        if (close) {
          const pullback = T.MathUtils.smoothstep(distance, 3, 30)
          eye.y += pullback * 180
          zoom = T.MathUtils.lerp(
            zoom * (0.91 + 0.09 * T.MathUtils.smoothstep(shotAge, 0, 6)),
            2.8,
            pullback,
          )
        }
      }
      const amount = 1 - Math.exp(-delta * (tour ? 2.5 : 5))
      controls.target.lerp(target, amount)
      camera.position.lerp(target.add(eye), amount)
      camera.zoom += (zoom - camera.zoom) * amount
      camera.updateProjectionMatrix()
    }
    controls.update()
  }
  const ray = new T.Raycaster()
  const cursor = new T.Vector2()
  let downX = 0,
    downY = 0
  canvas.onpointerdown = (e) => {
    downX = e.clientX
    downY = e.clientY
  }
  canvas.onclick = (e) => {
    if (Math.hypot(downX - e.clientX, downY - e.clientY) > 5) return
    cursor.set((2 * e.offsetX) / canvas.clientWidth - 1, 1 - (2 * e.offsetY) / canvas.clientHeight)
    ray.setFromCamera(cursor, camera)
    // 车辆每帧改变位置，拾取前更新实例包围球，避免首次点击后缓存旧范围。
    vehicles.computeBoundingSphere()
    const hit = ray.intersectObjects(
      [
        pieces,
        trucks,
        forks,
        masts,
        loads,
        zones,
        equipment,
        ...doors,
        instances('WindowLeft'),
        instances('WindowRight'),
        vehicles,
        wheels,
        deck,
        industrial,
        humans,
        compounds,
        ...Object.values(status),
      ],
      false,
    )[0]
    if (hit?.instanceId === undefined) return
    hit.instanceId = visibility.original(hit.object, hit.instanceId)
    if (hit.object === wheels || hit.object === deck) {
      onSelect({
        kind: 'car',
        index: hit.object === deck ? hit.instanceId : Math.floor(hit.instanceId / 4),
      })
      return
    }
    if (hit.object === compounds) {
      onSelect({ kind: 'compound', index: hit.instanceId })
      return
    }
    if (hit.object === loads) {
      onPart(palletIds[hit.instanceId].parts[0])
      return
    }
    if ([trucks, forks, masts, zones].some((b) => b === hit.object)) {
      onSelect({ kind: 'forklift', index: hit.instanceId })
      return
    }
    if (hit.object === pieces) {
      onPart(pieceIds[hit.instanceId])
      return
    }
    if (hit.object === industrial || hit.object === humans) {
      onSelect({ kind: 'robot', index: hit.instanceId + (hit.object === humans ? arms.length : 0) })
    } else onSelect({ kind: hit.object === vehicles ? 'car' : 'machine', index: hit.instanceId })
  }
  let lastTime = -1
  let lastZoom = -1
  const previousMatrix = new T.Matrix4()
  let dirty = true
  const viewportObserver = new ResizeObserver(() => {
    dirty = true
    resize()
  })
  viewportObserver.observe(canvas)
  function render(delta: number, time: number, tour: boolean) {
    frameCamera(delta, tour, time)
    camera.updateMatrixWorld()
    if (
      !dirty &&
      time === lastTime &&
      camera.zoom === lastZoom &&
      previousMatrix.equals(camera.matrixWorld)
    )
      return
    dirty = false
    lastTime = time
    lastZoom = camera.zoom
    previousMatrix.copy(camera.matrixWorld)
    // 手动绕到立面外侧时隐去镜头前的管廊，保留远侧轮廓。
    boundaries[0].visible = camera.position.x > controls.target.x - 35
    boundaries[1].visible = camera.position.x < controls.target.x + 35
    boundaries[2].visible = camera.position.z > controls.target.z
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    visibility.update(frustum)
    refreshLamps()
    animate(time)
    renderer.render(scene, camera)
    markers.forEach((marker, i) => {
      const line = lines[i]
      const anchor = v(line.x - 35, 5.6, line.z - 21).project(camera)
      marker.style.transform =
        'translate(' +
        ((anchor.x + 1) * canvas.clientWidth) / 2 +
        'px,' +
        ((1 - anchor.y) * canvas.clientHeight) / 2 +
        'px) translate(-50%,-100%)'
      marker.style.visibility = camera.zoom > 1.52 ? 'hidden' : 'visible'
    })
  }
  function dispose() {
    viewportObserver.disconnect()
    canvas.onclick = canvas.onpointerdown = null
    controls.dispose()
    disc.dispose()
    atlas.dispose()
    labels.material.map?.dispose()
    farPallet.dispose()
    release(scene)
    env.dispose()
    renderer.dispose()
  }
  return {
    focus,
    render,
    dispose,
    restore() {
      env.dispose()
      env = lighting()
      dirty = true
    },
    scale(factor: number) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * factor)
      dirty = true
    },
    stats() {
      const { render, memory } = renderer.info
      return {
        triangles: render.triangles,
        calls: render.calls,
        textures: memory.textures,
        geometries: memory.geometries,
        width: canvas.width,
        height: canvas.height,
      }
    },
  }
}
