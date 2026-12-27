import { ref, shallowRef, triggerRef, onMounted, onUnmounted } from 'vue'
import { Factory } from './simulation'
import { createView, loadHall, release, type View } from './view'
import { lines, arms, packersPerLine, processes, perStage, machineGroup } from './layout'

export function useFactory() {
  // 场景每帧读取仿真对象，面板只需每 250 毫秒更新。避免对几何体和设备表做深层代理。
  const model = shallowRef(new Factory())
  const canvas = ref<HTMLCanvasElement>()
  const markers = ref<HTMLElement>()
  const view = ref<View>({ kind: 'all', index: 0 })
  const playing = ref(true)
  const rate = ref(1)
  const tour = ref(new URLSearchParams(location.search).has('tour'))
  const ready = ref(false)
  const error = ref('')
  const full = ref(false)
  let world: ReturnType<typeof createView> | undefined
  let disposed = false
  let frameId = 0,
    previous = 0,
    lastUpdate = 0,
    time = 0
  let nextShot = 9,
    shot = 0

  function focus(next: View, automatic = false) {
    if (!automatic) tour.value = false
    view.value = next
    world?.focus(next)
  }
  function toggleTour() {
    tour.value = !tour.value
    if (tour.value) {
      playing.value = true
      rate.value = 1
      nextShot = time + 9
      shot = 0
    }
    focus({ kind: 'all', index: 0 }, true)
  }
  function changeShot() {
    shot++
    const line = Math.floor(shot / 6) % lines.length
    const car = model.value.dispatch.cars.findIndex((c) => c.phase === '运输')
    const shots: View[] = [
      { kind: 'all', index: 0 },
      { kind: 'line', index: line },
      { kind: 'robot', index: (line * processes.length * perStage) / machineGroup },
      { kind: 'robot', index: arms.length + line * packersPerLine },
      { kind: 'car', index: car < 0 ? line : car },
      { kind: 'machine', index: model.value.active[0]?.machine ?? 0 },
    ]
    focus(shots[shot % shots.length], true)
    nextShot = time + 9
  }
  function frame(now: number) {
    // 切回后台标签页后限幅，避免一次推进整段离屏时间。
    const delta = previous ? Math.min(0.25, (now - previous) / 1000) : 0
    previous = now
    if (playing.value) {
      model.value.advance(delta * rate.value)
      time = model.value.production.time
      if (tour.value && time >= nextShot) changeShot()
      if (now - lastUpdate >= 250) {
        triggerRef(model)
        lastUpdate = now
      }
    }
    world?.render(delta, time, tour.value)
    frameId = requestAnimationFrame(frame)
  }
  function updateFull() {
    full.value = !!document.fullscreenElement
  }
  async function fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  onMounted(async () => {
    document.addEventListener('fullscreenchange', updateFull)
    try {
      const hall = await loadHall(model.value)
      if (disposed) {
        release(hall.root)
        return
      }
      world = createView(
        hall,
        canvas.value!,
        Array.from(markers.value!.children) as HTMLElement[],
        model.value,
        focus,
      )
      world.focus(view.value)
      ready.value = true
      frameId = requestAnimationFrame(frame)
    } catch (e) {
      error.value = '车间模型加载失败，请检查 GLB 文件和 WebGL 2 支持'
      console.error(e)
    }
  })
  onUnmounted(() => {
    disposed = true
    document.removeEventListener('fullscreenchange', updateFull)
    cancelAnimationFrame(frameId)
    world?.dispose()
  })
  return {
    model,
    canvas,
    markers,
    view,
    focus,
    tour,
    toggleTour,
    ready,
    error,
    full,
    fullscreen,
    rate,
    playing,
  }
}
