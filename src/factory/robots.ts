import * as T from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

// GLB 带关键帧，车间里同一型号有多台。只对母版求一次姿态序列，运行时按相位
// 读取关节矩阵。绘制批次与零件种类相关，不随重复摆放的机器人数量相乘。
export function robotMotion<Station extends { x: number; z: number }>(
  parent: T.Group,
  model: GLTF,
  stations: Station[],
  scale: number,
  pose: (station: Station, time: number) => { x: number; phase: number },
  proxy: T.InstancedMesh,
) {
  const source = model.scene
  const clip = model.animations[0]
  const mixer = new T.AnimationMixer(source)
  mixer.clipAction(clip).play()
  const fps = 24
  const count = Math.round(clip.duration * fps)
  const parts: T.Mesh[] = []
  source.traverse((node) => {
    if (node instanceof T.Mesh) parts.push(node)
  })
  const batches = parts.map((part) => {
    const batch = new T.InstancedMesh(part.geometry, part.material, stations.length)
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.frustumCulled = false
    parent.add(batch)
    return batch
  })
  const poses = new Float32Array(count * parts.length * 16)
  for (let frame = 0; frame < count; frame++) {
    mixer.setTime(frame / fps)
    source.updateMatrixWorld(true)
    parts.forEach((part, i) => part.matrixWorld.toArray(poses, (frame * parts.length + i) * 16))
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(source)
  const bases = stations.map(({ x, z }) =>
    new T.Matrix4().makeScale(scale, scale, scale).setPosition(x, 0.12, z),
  )
  const local = new T.Matrix4()
  const world = new T.Matrix4()
  const bounds = new T.Sphere(new T.Vector3(), 7)
  return (time: number, frustum: T.Frustum) => {
    let visible = 0
    bases.forEach((base, i) => {
      const { x, phase } = pose(stations[i], time)
      base.setPosition(x, 0.12, stations[i].z)
      // 拾取代理和关节实例使用同一条地轨，确保移动后点选仍对应正确的机器人。
      proxy.setMatrixAt(i, base)
      // 同一台机器人的所有关节共享剔除结果，保留未裁剪的拾取代理和门联动。
      bounds.center.set(x, 2, stations[i].z)
      if (!frustum.intersectsSphere(bounds)) return
      // 循环片段终点与首帧相同。地轨空移时回到首帧，避免残留插值中的工件。
      const sample = phase >= clip.duration ? 0 : Math.min(count - 1, Math.floor(phase * fps))
      batches.forEach((batch, j) => {
        local.fromArray(poses, (sample * parts.length + j) * 16)
        batch.setMatrixAt(visible, world.multiplyMatrices(base, local))
      })
      visible++
    })
    proxy.boundingSphere = null
    for (const batch of batches) {
      batch.count = visible
      batch.instanceMatrix.needsUpdate = true
    }
  }
}
