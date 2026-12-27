import { activeStore } from './warehouse'
import { ref, shallowRef, triggerRef, onMounted, onUnmounted } from 'vue'
import { Factory } from './simulation'
import { createView, loadHall, release, type View } from './view'
import { locatePart, tourShot, shotDurations as durations } from './tracking'
import type { Part } from './production'

export function useFactory() {
  // 场景每帧读取仿真对象，面板只需每 100 毫秒更新。避免对几何体和设备表做深层代理。
  const model = shallowRef(new Factory())
  const canvas = ref<HTMLCanvasElement>()
  const markers = ref<HTMLElement>()
  const params = new URLSearchParams(location.search)
  const view = ref<View>(
    params.has('compound')
      ? { kind: 'compound', index: model.value.production.activeCompound() }
      : params.has('warehouse')
        ? {
            kind: 'forklift',
            index: activeStore(model.value.dispatch.stores).index,
          }
        : { kind: 'all', index: 0 },
  )
  const playing = ref(true)
  const rate = ref(1)
  const tour = ref(new URLSearchParams(location.search).has('tour'))
  const tracked = shallowRef<Part>()
  const trace = ref('')
  const monitor = ref(false)
  function trackPart(part: Part) {
    tour.value = false
    tracked.value = part
    follow()
  }
  function follow() {
    if (!tracked.value) return
    const state = locatePart(model.value, tracked.value)
    trace.value = state.label
    if (view.value.kind !== state.view.kind || view.value.index !== state.view.index)
      focus(state.view, true)
  }
  const ready = ref(false)
  const error = ref('')
  const full = ref(false)
  let world: ReturnType<typeof createView> | undefined
  let disposed = false
  let frameId = 0,
    previous = 0,
    lastUpdate = 0,
    time = 0
  let nextShot = durations[0],
    shot = 0

  function focus(next: View, automatic = false) {
    if (!automatic) {
      tour.value = false
      tracked.value = undefined
    }
    view.value = next
    world?.focus(next)
  }
  function toggleTour() {
    tracked.value = undefined
    tour.value = !tour.value
    if (tour.value) {
      playing.value = true
      rate.value = 1
      nextShot = time + durations[0]
      shot = 0
    }
    focus({ kind: 'all', index: 0 }, true)
  }
  function changeShot() {
    shot++
    focus(tourShot(model.value, shot, monitor.value), true)
    nextShot = time + durations[shot % durations.length]
  }
  function frame(now: number) {
    // 切回后台标签页后限幅，避免一次推进整段离屏时间。
    const delta = previous ? Math.min(0.25, (now - previous) / 1000) : 0
    previous = now
    if (playing.value) {
      model.value.advance(delta * rate.value)
      time = model.value.production.time
      if (tour.value && time >= nextShot) changeShot()
      if (now - lastUpdate >= 100) {
        follow()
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
        trackPart,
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
    monitor,
    tracked,
    trace,
    trackPart,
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
