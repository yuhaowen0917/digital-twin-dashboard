import { activeStore } from './warehouse'
import { ref, shallowRef, triggerRef, onMounted, onUnmounted } from 'vue'
import { Factory } from './simulation'
import { createView, loadHall, release, type View } from './view'
import { locatePart } from './tracking'
import { Director, type Mode } from './director'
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
  const tour = ref(params.has('tour'))
  const mode = ref<Mode>(
    params.get('tour') === 'story' ? 'story' : params.get('tour') === 'monitor' ? 'monitor' : 'promo',
  )
  const caption = ref('')
  const pacing = ref(1)
  let director = new Director(mode.value, 0)
  let resume = tour.value
  let lastInput = 0
  function interaction() {
    lastInput = performance.now()
  }
  function manualRate() {
    tour.value = false
    resume = false
  }

  const tracked = shallowRef<Part>()
  const trace = ref('')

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

  function focus(next: View, automatic = false) {
    if (!automatic) {
      tour.value = false
      tracked.value = undefined
    }
    view.value = next
    world?.focus(next)
  }
  function startTour(next: Mode) {
    mode.value = next
    director = new Director(next, model.value.production.time)
    tracked.value = undefined
    tour.value = resume = true
    playing.value = true
    rate.value = 1
    focus({ kind: 'all', index: 0 }, true)
    changeShot()
  }
  function toggleTour() {
    if (!tour.value) return startTour(mode.value)
    manualRate()
    focus({ kind: 'all', index: 0 })
  }
  function changeShot() {
    const state = director.frame(model.value)
    caption.value = state.label
    pacing.value = director.speed
    if (view.value.kind !== state.view.kind || view.value.index !== state.view.index)
      focus(state.view, true)
  }
  function frame(now: number) {
    // 切回后台标签页后限幅，避免一次推进整段离屏时间。
    const delta = previous ? Math.min(0.25, (now - previous) / 1000) : 0
    previous = now
    if (playing.value) {
      if (resume && !tour.value && !tracked.value && performance.now() - lastInput > 45000)
        startTour(mode.value)
      model.value.advance(delta * (tour.value ? director.speed : rate.value))
      time = model.value.production.time
      if (tour.value) changeShot()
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
    mode,
    startTour,
    caption,
    pacing,
    interaction,
    manualRate,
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
