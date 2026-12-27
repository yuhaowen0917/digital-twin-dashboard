import * as T from 'three'
import { slots } from './warehouse'
import type { Factory } from './simulation'

// 货位标签仅在近景显示。所有库区共用九张编号，位置由调度货位的实际坐标生成。
export function rackLabels(scene: T.Scene, factory: Factory) {
  const atlas = document.createElement('canvas')
  atlas.width = 128 * slots.length
  atlas.height = 48
  const ctx = atlas.getContext('2d')!
  ctx.fillStyle = '#10273c'
  ctx.fillRect(0, 0, atlas.width, 48)
  ctx.textAlign = 'center'
  ctx.font = 'bold 40px Arial'
  ctx.fillStyle = '#ecffff'
  const vertices: number[] = [],
    uv: number[] = []
  slots.forEach((slot, i) => {
    ctx.fillText(slot.code, 128 * i + 64, 39)
    for (const { origin } of factory.dispatch.stores) {
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ]) {
        vertices.push(
          origin.x + slot.x - 1.45 + u * 0.85,
          slot.height - 0.5 + v * 0.32,
          origin.z + 1.155,
        )
        uv.push((i + u) / slots.length, v)
      }
    }
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const map = new T.CanvasTexture(atlas)
  map.colorSpace = T.SRGBColorSpace
  const labels = new T.Mesh(geo, new T.MeshBasicMaterial({ map }))
  scene.add(labels)
  return labels
}

// 在车辆局部坐标中绘制前方扫描扇面和扫线，纯展示层，不作为避碰判据。
export function scanner(scene: T.Scene) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: { phase: { value: 0 } },
    vertexShader: `varying vec2 local;
    void main(){local=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec2 local; uniform float phase;
    void main(){
      float r=length(local), a=atan(local.y,local.x);
      float sweep=1.-smoothstep(.0,.15,abs(a-phase));
      float border=smoothstep(3.32,3.36,r);
      gl_FragColor=vec4(.075,.84,1.,.08+.35*sweep+.55*border);
    }`,
  })
  const sector = new T.Mesh(new T.RingGeometry(0.16, 3.4, 60, 1, -0.78, 1.56), material)
  sector.rotation.order = 'YXZ'
  sector.rotation.x = -Math.PI / 2
  scene.add(sector)
  return sector
}
