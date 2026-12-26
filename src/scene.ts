import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  arm,
  amr,
  box,
  group,
  v,
  conveyor,
  cnc,
  bake,
  humanoid,
  sleeve,
  slot,
  cyan,
  yellow,
  steel,
  dark,
  white,
  green,
  black,
} from './models'
import { snapshot, mod, durations } from './line'
import { plantLighting, fleetImage } from './finishes'

export function workshop(
  canvas: HTMLCanvasElement,
  labels: HTMLElement[],
  select: (i: number) => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-15, 15, 12, -12, 0.1, 160)
  const controls = new OrbitControls(camera, canvas)
  controls.maxPolarAngle = Math.PI * 0.48
  controls.minZoom = 0.65
  controls.maxZoom = 5
  controls.enableDamping = true
  controls.screenSpacePanning = true
  const sun = new T.DirectionalLight(0xfff6e9, 1.98)
  sun.position.set(-8, 20, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 0.5, far: 55 })
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00016
  const rim = new T.DirectionalLight(0x65beff, 1.7)
  rim.position.set(6, 6, -12)
  scene.add(sun, rim, new T.HemisphereLight(0xe4f2ff, 0x657698, 1.08))
  const grid = new T.GridHelper(140, 140, 0x41678c, 0x41678c)
  grid.position.y = -0.54
  grid.material.transparent = true
  grid.material.opacity = 0.14
  scene.add(grid)
  const fixed = group(scene)
  box(fixed, 0x23374c, 0, -0.34, 0, 24.4, 0.45, 19.4, 0.15)
  box(fixed, 0x425b73, 0, -0.085, 0, 24.1, 0.17, 19.1)
  box(fixed, 0x334358, 0, 0.012, 6.41, 24, 0.024, 3.52)
  for (const side of [-1, 1]) {
    box(fixed, yellow, 0, 0.035, 6.4 + side * 1.77, 23.8, 0.024, 0.075)
    box(fixed, steel, 0, 0.02, side * 9.31, 23.7, 0.04, 0.15)
    box(fixed, steel, side * 11.82, 0.02, 0, 0.15, 0.04, 18.5)
    box(fixed, cyan, side * 12.12, -0.28, 0, 0.035, 0.04, 18.7)
  }
  box(fixed, cyan, 0, -0.26, 9.72, 23.9, 0.039, 0.02)
  for (let i = -11; i < 12; i += 1.5) box(fixed, white, i, 0.035, 6.43, 0.81, 0.015, 0.055)
  for (let i = -10; i <= 11; i += 3) {
    for (const s of [-1, 1])
      box(fixed, yellow, i, 0.05, 5.41 + s * 0.13, 0.49, 0.02, 0.09).rotation.y = s * 0.6
  }
  const effects = plantLighting(renderer, scene, fixed)
  const thumbnail = fleetImage(renderer, scene)
  const doors: ReturnType<typeof cnc>[] = []
  for (const x of [-6.3, 1.5]) {
    box(fixed, 0x40516a, x, 0.02, -5.65, 6.42, 0.04, 5.62)
    for (const s of [-1, 1]) box(fixed, yellow, x + s * 3.2, 0.05, -5.62, 0.064, 0.03, 5.64)
    box(fixed, yellow, x, 0.05, -8.42, 6.42, 0.03, 0.064)
    doors.push(cnc(fixed, scene, x, -6.24, 0))
  }
  doors.push(cnc(fixed, scene, 9.01, -1.26, -Math.PI / 2))
  conveyor(fixed, -2.65, -2.81, 16.55)
  conveyor(fixed, 5.95, -0.09, 6.51, Math.PI / 2)
  conveyor(fixed, 1, 2.6, 9)
  // 检测门两根立柱跨过滚筒输送线，门内保留零件通道。
  for (const side of [-1, 1]) {
    box(fixed, dark, 0.61, 1.37, 2.6 + side * 0.84, 1.05, 2.74, 0.27)
    box(fixed, white, 0.61, 1.38, 2.6 + side * 0.86, 0.86, 2.4, 0.28)
  }
  box(fixed, white, 0.61, 2.86, 2.6, 1.35, 0.57, 2.13, 0.09)
  box(fixed, cyan, 0.61, 2.54, 2.6, 1.03, 0.08, 1.6)
  box(fixed, black, 0.61, 2.86, 3.68, 0.76, 0.28, 0.06)
  box(fixed, green, 0.61, 2.86, 3.72, 0.49, 0.065, 0.03)
  box(fixed, dark, -5.75, 0.54, 2.61, 2.11, 1.08, 1.75)
  box(fixed, steel, -5.75, 1.1, 2.61, 2.15, 0.1, 1.75)
  box(fixed, dark, -4, 0.57, 2.6, 0.7, 1.14, 1.2)
  for (let i = 0; i < 12; i++) {
    const { x, z } = slot(i)
    box(fixed, black, x, 1.15, z, 0.41, 0.025, 0.41)
  }
  // 护栏按本地 X 轴拼接，转角复用整段几何。
  function rail(x: number, z: number, length: number, angle = 0) {
    const g = group(fixed, x, 0, z)
    g.rotation.y = angle
    for (let i = 0; i <= length; i += 1) {
      box(g, yellow, i, 0.59, 0, 0.075, 1.18, 0.075)
      box(g, dark, i, 0.1, 0, 0.16, 0.19, 0.16)
    }
    for (const h of [0.58, 1.14]) box(g, yellow, length / 2, h, 0, length, 0.067, 0.067)
  }
  rail(-11.4, -8.85, 22)
  rail(-11.35, -8.85, 5, -Math.PI / 2)
  rail(11.45, -8.85, 12, -Math.PI / 2)
  rail(-10.7, 4.14, 3)
  rail(-3.73, 4.14, 5)
  rail(5.79, 4.14, 5)
  for (const x of [-10, -8.58]) {
    for (const z of [-0.45, 1.18, 2.81]) {
      box(fixed, dark, x, 0.18, z, 1.31, 0.35, 1.37)
      box(fixed, 0x2a74a2, x, 0.65, z, 1.25, 0.75, 1.31)
      for (const y of [0.41, 0.94]) box(fixed, 0x398fb8, x, y, z, 1.33, 0.07, 1.4)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          sleeve(fixed).position.set(x - 0.38 + 0.38 * i, 1.09, z - 0.39 + 0.39 * j)
        }
    }
  }
  bake(fixed)
  const arms = [arm(scene, -7.63, -1.09), arm(scene, 1.49, -0.93), arm(scene, 8.24, 2.6)]
  const robot = humanoid(scene)
  const vehicles = [amr(scene), amr(scene)]
  const transfer = group(scene)
  box(transfer, steel, -5.75, 1.06, 2.58, 2.05, 0.16, 1.56)
  const pieces = Array.from({ length: 12 }, (_, i) => {
    const piece = sleeve(transfer)
    piece.position.copy(slot(i))
    return piece
  })
  const stock = Array.from({ length: 14 }, () => sleeve(scene))
  const cameras = [
    [v(0, 0.95, 0), v(11, 27, 35), 1],
    [v(-2, 1, -3.9), v(9, 11, 34), 1.85],
    [v(-5.15, 1.77, 2.24), v(-12, 16, 33), 4.38],
    [v(), v(12, 12, 29), 4],
    [v(0.56, 1.9, 2.44), v(-22, 12, 29), 3.2],
    [v(8.04, 1.92, 0.02), v(-25, 15, 28), 2.62],
  ] as const
  let width = 1,
    height = 1
  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    const w = Math.max(30.9, (23.6 * width) / height)
    camera.left = -w / 2
    camera.right = w / 2
    camera.top = ((w / 2) * height) / width
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  })
  resize.observe(canvas)
  const anchors = [
    v(-6.3, 3.82, -6.2),
    v(1.5, 3.82, -6.2),
    v(9, 3.8, -1.26),
    v(0.6, 3.3, 2.6),
    v(-5.15, 3.55, 1.53),
  ]
  let view = -1,
    car = 0,
    fly = false
  function focus(index: number, id: number, instant = false) {
    view = index
    car = id
    fly = true
    if (instant) {
      controls.target.copy(cameras[index][0])
      camera.position.copy(controls.target).add(cameras[index][1])
      fly = false
    }
  }
  focus(0, 0, true)
  let following = false
  controls.addEventListener('start', () => {
    fly = false
    following = false
  })
  const ray = new T.Raycaster()
  let startX = 0,
    startY = 0
  canvas.onpointerdown = (e) => {
    startX = e.clientX
    startY = e.clientY
  }
  canvas.onclick = (e) => {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) return
    ray.setFromCamera(new T.Vector2((2 * e.offsetX) / width - 1, 1 - (2 * e.offsetY) / height), camera)
    const point = ray.intersectObjects(scene.children, true)[0]?.point
    if (!point) return
    const nearest = anchors
      .map((p, i) => ({ i, d: Math.hypot(point.x - p.x, point.z - p.z) }))
      .sort((a, b) => a.d - b.d)[0]
    if (nearest.d < 3) select(nearest.i)
  }
  function render(data: ReturnType<typeof snapshot>, delta: number, tour: boolean) {
    const { cycle: t, phase, slot: current, filled, cars } = data
    arms.forEach((update, i) => update(t + i * 5))
    doors.forEach((update, i) => update(data.stages[i] / durations[i]))
    robot(phase, current)
    // 封托前最后 4 秒将托盘移到小车顶升位置，跨过批次边界后改由车载托盘显示。
    const slide = current === 11 && !data.draining ? T.MathUtils.smoothstep(phase, 44, 48) : 0
    transfer.position.set(-0.05 * slide, -0.18 * slide, 2.22 * slide)
    pieces.forEach((item, i) => (item.visible = i < filled))
    stock.forEach((item, i) => {
      const d = mod(i * 2.23 + t * 0.17, 31.22)
      if (d < 16.5) item.position.set(-10.55 + d, 1.31, -2.81)
      else if (d < 21.91) item.position.set(5.95, 1.31, d - 19.31)
      else item.position.set(5.95 - (d - 21.91), 1.31, 2.6)
    })
    vehicles.forEach((update, i) => {
      const position = update(cars[i].age, i, cars[i].untilPickup)
      anchors[5 + i] = position.clone().add(v(0, 1.63, 0))
    })
    const moving = cars.findIndex((c) => c.age < 64)
    effects.move(t, moving < 0 ? 0 : anchors[5 + moving].x, moving === 0 ? 8.4 : 0)
    if (fly && view === 3) following = true
    if (fly || (view === 3 && following) || tour) {
      const [center, offset, zoom] = cameras[view]
      const target = view === 3 ? anchors[5 + car].clone().add(v(0, -1, 0)) : center
      const eye = offset.clone()
      if (tour) eye.applyAxisAngle(v(0, 1, 0), Math.sin(data.t * 0.24) * (view === 0 ? 0.07 : 0.23))
      // 按经过的秒数衰减，让展播镜头在不同刷新率下保持一致的跟随速度。
      const ease = 1 - Math.exp(-delta * (tour ? 3.2 : 6.5))
      camera.position.lerp(target.clone().add(eye), ease)
      controls.target.lerp(target, ease)
      camera.zoom += (zoom - camera.zoom) * ease
      camera.updateProjectionMatrix()
      if (
        camera.position.distanceTo(target.clone().add(offset)) < 0.01 &&
        Math.abs(camera.zoom - zoom) < 0.002
      )
        fly = false
    }
    controls.update()
    renderer.render(scene, camera)
    labels.forEach((el, i) => {
      const pos = anchors[i].clone().project(camera)
      el.style.transform =
        'translate(' +
        ((pos.x + 1) * width) / 2 +
        'px,' +
        ((1 - pos.y) * height) / 2 +
        'px) translate(-50%,-100%)'
      el.style.visibility = camera.zoom > 1.35 ? 'hidden' : 'visible'
    })
  }
  function dispose() {
    effects.dispose()
    sun.shadow.dispose()
    resize.disconnect()
    controls.dispose()
    scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.GridHelper) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    renderer.dispose()
  }
  return { render, focus, dispose, thumbnail }
}
