import * as T from 'three'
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
  halfRoad,
  laneWidth,
  packers,
  railPose,
  stationPeriod,
  palletSize,
  routes,
} from './layout'
import { location, type Factory, type Signal } from './simulation'

export type View = { kind: 'all' | 'top' | 'line' | 'machine' | 'car' | 'robot'; index: number }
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

export async function loadHall() {
  const loader = new GLTFLoader()
  const [hall, arm, human] = await Promise.all(
    ['factory', 'robot-arm', 'humanoid'].map((name) => loader.loadAsync('/models/' + name + '.glb')),
  )
  const moveArms = robotMotion(
    hall.scene,
    arm,
    arms,
    1.12,
    railPose,
    hall.scene.getObjectByName('Arms') as T.InstancedMesh,
  )
  const moveHumans = robotMotion(
    hall.scene,
    human,
    packers,
    1.35,
    (station, time) => ({
      x: station.x,
      phase: (time + stationPeriod - station.offset) % (stationPeriod / palletSize),
    }),
    hall.scene.getObjectByName('Packers') as T.InstancedMesh,
  )
  return { root: hall.scene, moveArms, moveHumans }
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
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio))
  const scene = new T.Scene()
  const hall = assets.root
  scene.add(hall)
  const atlas = nameplates(scene)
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
  const observer = new ResizeObserver(resize)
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
  observer.observe(canvas)

  function instances(name: string) {
    const mesh = hall.getObjectByName(name)
    if (!(mesh instanceof T.InstancedMesh)) throw new Error('模型缺少实例组 ' + name)
    return mesh
  }
  const equipment = instances('Machines')
  const industrial = instances('Arms')
  const humans = instances('Packers')
  // 厂房文件单独打开时包含静态姿态，运行时只用于拾取，画面采用带关节动画的实例。
  humans.visible = industrial.visible = false
  const vehicles = instances('Vehicles')
  const loads = instances('Cargo')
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
    if (lastState === factory.seconds) return
    lastState = factory.seconds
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
  const trackers = new T.InstancedMesh(
    new T.RingGeometry(2.52, 2.88, 32),
    new T.MeshBasicMaterial({ color: 0xffac35 }),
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
  for (const route of routes) {
    const { z } = roadPoint(route, 0)
    for (const side of [-1, 1]) {
      const lane = new T.Mesh(new T.PlaneGeometry(halfRoad * 2, 0.17), strip)
      lane.rotation.x = -Math.PI / 2
      lane.position.set(0, 0.17, z + ((side + 1) * laneWidth) / 2)
      const turn = new T.Mesh(new T.PlaneGeometry(0.17, laneWidth), strip)
      turn.rotation.x = -Math.PI / 2
      turn.position.set(side * halfRoad, 0.17, z + laneWidth / 2)
      scene.add(lane, turn)
    }
  }
  // 装货后车辆与托盘共享世界坐标，不同环路共享一个车辆绘制批次。
  for (const batch of [vehicles, loads]) {
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.frustumCulled = false
  }
  function animate(t: number) {
    for (let i = 0; i < pulse.count; i++) {
      const s = (((i % 26) * circuit) / 26 + t * 6) % circuit
      const { x, z } = roadPoint(Math.floor(i / 26), s)
      const horizontal =
        s < 2 * halfRoad || (s > 2 * halfRoad + laneWidth && s < 4 * halfRoad + laneWidth)
      pulse.setMatrixAt(
        i,
        matrix.compose(v(x, 0.185, z), rotation, horizontal ? v(2.4, 0.33, 1) : v(0.33, 2.4, 1)),
      )
    }
    pulse.instanceMatrix.needsUpdate = true
    // 只提交有货车辆的托盘实例。把空托盘移到地面下方会在斜视角露出车间边缘。
    loads.count = 0
    factory.dispatch.cars.forEach((car, i) => {
      const { x, z } = location(car)
      trackers.setMatrixAt(i, matrix.compose(v(x, 0.22, z), rotation, v(1, 1, 1)))
      vehicles.setMatrixAt(i, matrix.makeScale(1.85, 1.85, 1.85).setPosition(x, 0.16, z))
      const loaded =
        car.phase === '运输' || car.phase === '卸货' || (car.phase === '装托' && car.dwell < 2)
      if (loaded) loads.setMatrixAt(loads.count++, matrix.setPosition(x, 1.71, z))
    })
    vehicles.instanceMatrix.needsUpdate = loads.instanceMatrix.needsUpdate = true
    trackers.instanceMatrix.needsUpdate = true
    assets.moveArms(t)
    assets.moveHumans(t)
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
  const origin = v()
  const offset = v(64, 212, 240)
  camera.position.copy(offset)
  function focus(next: View) {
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
    let zoom = 1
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
      zoom = 0.94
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
      target.set(human ? p.x : railPose(arms[index], t).x, 2, p.z + (human ? 1 : 0))
      eye.set(-99, human ? 141 : 215, 310)
      zoom = human ? 20 : 13
    }
    if (kind === 'car') {
      const p = location(factory.dispatch.cars[index])
      target.set(p.x, 1, p.z)
      eye.set(22, 195, 250)
      zoom = 6.5
    }
    if (!manual) {
      if (tour && kind !== 'top')
        eye.applyAxisAngle(v(0, 1, 0), Math.sin(t * 0.2) * (kind === 'all' ? 0.066 : 0.22))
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
      [equipment, vehicles, industrial, humans, ...Object.values(status)],
      false,
    )[0]
    if (hit?.instanceId === undefined) return
    if (hit.object === industrial || hit.object === humans) {
      onSelect({ kind: 'robot', index: hit.instanceId + (hit.object === humans ? arms.length : 0) })
    } else onSelect({ kind: hit.object === vehicles ? 'car' : 'machine', index: hit.instanceId })
  }
  function render(delta: number, time: number, tour: boolean) {
    refreshLamps()
    animate(time)
    frameCamera(delta, tour, time)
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
    observer.disconnect()
    canvas.onclick = canvas.onpointerdown = null
    controls.dispose()
    disc.dispose()
    atlas.dispose()
    release(scene)
    renderer.dispose()
  }
  return { focus, render, dispose }
}
