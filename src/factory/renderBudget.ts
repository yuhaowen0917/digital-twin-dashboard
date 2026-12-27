import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as T from 'three'

// 每两秒评估一次。降档和升档采用不同门槛，避免近景切换或短暂卡顿触发连续重建。
export class ResolutionBudget {
  private frames = 0
  private elapsed = 0
  private streak = 0
  fps = 0
  scale = 1
  record(seconds: number) {
    if (seconds <= 0 || seconds > 0.5) {
      this.reset()
      return false
    }
    this.frames++
    this.elapsed += seconds
    if (this.elapsed < 2) return false
    this.fps = Math.round(this.frames / this.elapsed)
    this.frames = 0
    this.elapsed = 0
    this.streak =
      this.fps < 27 ? Math.min(0, this.streak) - 1 : this.fps > 51 ? Math.max(0, this.streak) + 1 : 0
    const before = this.scale
    if (this.streak <= -2 || this.streak >= 3) {
      this.scale = Math.max(
        0.7,
        Math.min(1, Math.round((before + Math.sign(this.streak) * 0.1) * 10) / 10),
      )
      this.streak = 0
    }
    return before !== this.scale
  }
  reset() {
    this.elapsed = this.frames = this.streak = this.fps = 0
  }
}

// Three.js 的整批包围球会覆盖整个车间。近景将可见实例写到绘制数组前部，
// 索引映射单独保存，确保点到的仍是原来的机床或货区编号。
export function staticBatch(mesh: T.InstancedMesh) {
  mesh.geometry.computeBoundingSphere()
  const local = mesh.geometry.boundingSphere!
  const matrices = Array.from({ length: mesh.count }, (_, i) => {
    const m = new T.Matrix4()
    mesh.getMatrixAt(i, m)
    return m
  })
  const ids = matrices.map((_, i) => i)
  const spheres = matrices.map((m) => local.clone().applyMatrix4(m).applyMatrix4(mesh.matrixWorld))
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  return {
    original: (i: number) => ids[i],
    update(frustum: T.Frustum) {
      let count = 0,
        dirty = false
      for (let i = 0; i < spheres.length; i++) {
        if (!frustum.intersectsSphere(spheres[i])) continue
        if (ids[count] !== i) {
          mesh.setMatrixAt(count, matrices[i])
          ids[count] = i
          dirty = true
        }
        count++
      }
      if (dirty || count !== mesh.count) {
        mesh.count = count
        mesh.boundingSphere = null
        mesh.instanceMatrix.needsUpdate = true
      }
    },
  }
}

export function staticVisibility(hall: T.Group) {
  hall.updateMatrixWorld(true)
  const batches = new Map<T.Object3D, ReturnType<typeof staticBatch>>()
  hall.traverse((node) => {
    if (
      node instanceof T.InstancedMesh &&
      /^(Machines|Tooling\d|ProcessKit\d|WarehouseZones|LinearRails|MachiningIslands|PackingStations|ProductionCells|WashAndInspect|Stock|ReviewStations)$/.test(
        node.name,
      )
    ) {
      batches.set(node, staticBatch(node))
    }
  })
  return {
    update(frustum: T.Frustum) {
      for (const batch of batches.values()) batch.update(frustum)
    },
    original: (object: T.Object3D, i: number) => batches.get(object)?.original(i) ?? i,
  }
}

// 全景保留托盘与 12 件工件的外轮廓，只有放大后才绘制倒角和轴套内壁。
export function distantPallet() {
  const base = new T.BoxGeometry(2.03, 0.22, 1.53).translate(0, 0.11, 0)
  const sleeve = new T.CylinderGeometry(0.19, 0.18, 0.36, 8)
  function paint(geometry: T.BufferGeometry, color: number) {
    const tint = new T.Color(color)
    const attr = new T.Float32BufferAttribute(
      new Float32Array(geometry.attributes.position.count * 3),
      3,
    )
    for (let j = 0; j < attr.count; j++) attr.setXYZ(j, tint.r, tint.g, tint.b)
    geometry.setAttribute('color', attr)
  }
  paint(base, 0x718499)
  paint(sleeve, 0xb3c6db)
  const parts = Array.from({ length: 12 }, (_, i) =>
    sleeve.clone().translate((i % 4) * 0.46 - 0.69, 0.39, Math.floor(i / 4) * 0.48 - 0.48),
  )
  return mergeGeometries([base, ...parts])
}
