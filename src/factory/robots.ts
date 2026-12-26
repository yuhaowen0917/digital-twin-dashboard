import * as T from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

// GLB 带关键帧，车间里同一型号有多台。只对母版求一次姿态序列，运行时按相位
// 读取关节矩阵。绘制批次与零件种类相关，不随重复摆放的机器人数量相乘。
export function robotMotion(
  parent: T.Group,
  model: GLTF,
  stations: { x: number; z: number }[],
  scale: number,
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
  let previous = -1
  return (time: number) => {
    const frame = Math.floor(time * fps) % count
    if (frame === previous) return
    previous = frame
    bases.forEach((base, i) => {
      const sample = (frame + 37 * i) % count
      batches.forEach((batch, j) => {
        local.fromArray(poses, (sample * parts.length + j) * 16)
        batch.setMatrixAt(i, world.multiplyMatrices(base, local))
      })
    })
    for (const batch of batches) batch.instanceMatrix.needsUpdate = true
  }
}
