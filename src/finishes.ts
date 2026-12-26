import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { box, group, cyl, steel, dark, black, cyan, yellow, v, amr } from './models'

function texture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const surface = document.createElement('canvas')
  surface.width = w
  surface.height = h
  draw(surface.getContext('2d')!)
  const map = new T.CanvasTexture(surface)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function plantLighting(renderer: T.WebGLRenderer, scene: T.Scene, fixed: T.Group) {
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.57

  const halo = texture(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(0.24, '#ffffff73')
    gradient.addColorStop(0.65, '#ffffff18')
    gradient.addColorStop(1, '#ffffff00')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)
  })
  const maps = [halo]
  const led = new T.SpriteMaterial({
    map: halo,
    color: 0x00d7ff,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  function glow(x: number, y: number, z: number, w: number, h: number) {
    const sprite = new T.Sprite(led)
    sprite.scale.set(w, h, 1)
    sprite.position.set(x, y, z)
    scene.add(sprite)
  }
  const contact = new T.MeshBasicMaterial({
    map: halo,
    color: 0x000712,
    transparent: true,
    depthWrite: false,
    opacity: 0.96,
  })
  for (const [x, z, w, h] of [
    [-6, -6, 10, 9],
    [1.5, -6, 10, 9],
    [9, -1, 8, 11],
    [-5.3, 2.6, 6, 5],
    [-7.6, -1, 4, 3],
    [1.5, -1, 4, 3],
    [8.25, 2.6, 4, 3],
    [-9.3, 1, 6, 9],
    [0.6, 2.6, 6, 5],
    [-3, -2.8, 22, 4],
    [2, 2.6, 13, 4],
  ]) {
    const plane = new T.Mesh(new T.PlaneGeometry(w, h), contact)
    plane.position.set(x, 0.075, z)
    plane.rotation.x = -Math.PI / 2
    scene.add(plane)
  }
  function stencil(text: string, x: number, y: number, z: number, w: number, flat = false, rot = 0) {
    const map = texture(512, 108, (ctx) => {
      ctx.font = 'bold 85px Arial'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#dbf6ff'
      ctx.fillText(text, 256, 84, 500)
    })
    maps.push(map)
    const plate = new T.Mesh(
      new T.PlaneGeometry(w, w * 0.21),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    )
    plate.rotation.set(flat ? -Math.PI / 2 : 0, rot, 0)
    plate.position.set(x, y, z)
    scene.add(plate)
  }
  // Pipe supports, overhead power bus and utility risers at the back of the cell.
  for (const x of [-11.5, -3, 5.4, 11.5]) {
    box(fixed, dark, x, 2.46, -9, 0.43, 4.92, 0.42)
    box(fixed, steel, x, 2.46, -8.79, 0.29, 4.91, 0.05)
    box(fixed, cyan, x, 3.9, -8.75, 0.065, 1.54, 0.03)
    for (let i = 0; i < 5; i++)
      box(fixed, i % 2 ? black : yellow, x, 0.23 + i * 0.24, -8.75, 0.42, 0.24, 0.04)
    for (const y of [3.63, 4.7]) box(fixed, dark, x, y, -8.76, 0.55, 0.18, 0.67)
    glow(x, 4.3, -8.6, 1.1, 2)
  }
  for (const y of [4.14, 4.48]) cyl(fixed, steel, 0, y, -8.67, 0.12, 23.55).rotation.z = Math.PI / 2
  for (let i = -11; i <= 11; i++) {
    for (const y of [4.14, 4.48]) cyl(fixed, dark, i, y, -8.67, 0.145, 0.076).rotation.z = Math.PI / 2
  }
  box(fixed, dark, 0, 4.95, -8.9, 23.8, 0.26, 0.55)
  for (const x of [-9, -5, -1, 3, 7, 10]) {
    box(fixed, cyan, x, 4.92, -8.61, 2.15, 0.08, 0.02)
    glow(x, 4.95, -8.58, 3.5, 0.62)
  }
  for (const [i, x] of [-6.3, 1.5].entries()) {
    box(fixed, black, x - 0.41, 3.09, -4.18, 2, 0.32, 0.035)
    stencil('CNC-0' + (i + 1), x - 0.41, 3.09, -4.15, 1.4)
    glow(x - 0.4, 1.23, -4.34, 3.6, 0.57)
    glow(x + 2.17, 4.14, -5.24, 0.85, 1.31)
  }
  box(fixed, dark, 10.61, 2.64, -1.26, 0.02, 0.62, 2.8)
  stencil('CNC-03', 10.63, 2.64, -1.26, 2.21, false, Math.PI / 2)
  stencil('QC-01', 0.6, 2.65, 3.74, 1.04)
  stencil('AMR    /    B', 0, 0.064, 8.83, 2.78, true)
  stencil('AMR    /    C', 8.4, 0.064, 8.83, 2.78, true)
  stencil('LINE    A', -9.7, 0.064, 8.8, 2.7, true)
  for (let x = -11; x <= 11; x += 2) {
    box(fixed, steel, x, -0.31, 9.721, 0.69, 0.22, 0.025)
    box(fixed, cyan, x, -0.31, 9.744, 0.39, 0.055, 0.015)
    glow(x, -0.29, 9.77, 2.4, 0.57)
  }
  for (let x = -11; x <= 11; x += 1) {
    for (const z of [4.5, 8.3]) box(fixed, black, x, 0.041, z, 0.36, 0.015, 0.11).rotation.y = -0.45
  }
  for (const x of [-10.4, -4.61, 3.8]) {
    const bank = group(fixed, x, 0, -2.8)
    for (const side of [-1, 1]) box(bank, cyan, 0, 1.12, side * 0.64, 0.9, 0.055, 0.04)
  }
  // Moving guide lights represent the direction of travel, independent of stock quantities.
  const path = new T.CurvePath<T.Vector3>()
  const points = [
    v(-10.95, 1.22, -2.16),
    v(5.32, 1.22, -2.16),
    v(5.32, 1.22, 1.97),
    v(-3.5, 1.22, 1.97),
  ]
  points.slice(1).forEach((point, i) => path.add(new T.LineCurve3(points[i], point)))
  const lights = Array.from({ length: 9 }, () => new T.Sprite(led))
  lights.forEach((l) => {
    l.scale.set(0.8, 0.48, 1)
    scene.add(l)
  })
  const scanner = box(scene, cyan, 0.6, 1.36, 2.64, 0.026, 0.47, 1.28)
  const scanLight = new T.Sprite(led)
  scanLight.scale.set(2.3, 1.15, 1)
  scene.add(scanLight)
  const guide = box(scene, cyan, 0, 0.062, 6.14, 1, 0.014, 0.067)
  const pulse = new T.Sprite(led)
  pulse.scale.set(1.8, 0.65, 1)
  scene.add(pulse)
  return {
    move(t: number, carX: number, goalX: number) {
      lights.forEach((l, i) => l.position.copy(path.getPoint((t * 0.045 + i / lights.length) % 1)))
      scanner.position.x = 0.6 + Math.sin(t * 3) * 0.39
      scanLight.position.copy(scanner.position)
      guide.position.x = (carX + goalX) / 2
      guide.scale.x = Math.abs(goalX - carX)
      pulse.position.set(T.MathUtils.lerp(carX, goalX, (t * 0.45) % 1), 0.1, 6.14)
      pulse.visible = guide.scale.x > 0.1
    },
    dispose() {
      maps.forEach((map) => map.dispose())
      env.dispose()
      led.dispose()
    },
  }
}

// Use the same vehicle model and lighting for the fleet panel.
export function fleetImage(renderer: T.WebGLRenderer, source: T.Scene) {
  const stage = new T.Scene()
  stage.environment = source.environment
  stage.environmentIntensity = 0.82
  const camera = new T.OrthographicCamera(-1.52, 1.52, 1.05, -1.05, 0.1, 25)
  const light = new T.DirectionalLight(0xffffff, 2.2)
  light.position.set(-2, 6, 4)
  stage.add(light, new T.HemisphereLight(0xffffff, 0xb3d6ff, 1.25))
  const vehicle = amr(stage)
  const origin = vehicle(560, 0, Infinity)
    .clone()
    .add(v(0, 0.37, 0))
  camera.position.copy(origin).add(v(-2.9, 2.4, 4))
  camera.lookAt(origin)
  renderer.setSize(264, 182, false)
  renderer.render(stage, camera)
  const image = renderer.domElement.toDataURL()
  stage.traverse((node) => {
    if (node instanceof T.Mesh) node.geometry.dispose()
  })
  return image
}
