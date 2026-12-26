<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import {
  Presentation,
  Boxes,
  LayoutGrid,
  Route,
  Truck,
  Maximize,
  Minimize,
  Activity,
  ChartNoAxesCombined,
  ScanLine,
  Layers,
  Tags,
  RotateCcw,
  Play,
  Pause,
  Repeat2,
  ChevronRight,
  X,
  Radio,
  Sun,
  Bot,
  Factory,
  MapPin,
  Search,
  ChevronDown,
} from 'lucide-vue-next'
import { clock, durations, machines, useLine, views, pad } from './line'
import { workshop } from './scene'
import Trend from './Trend.vue'

const line = useLine()
const d = computed(() => line.data)
const tabs = ['车间总览', '生产追踪', '物流调度']
const navIcons = [LayoutGrid, Route, Truck]
const viewIcons = [Boxes, Factory, Bot, ScanLine]
const nav = ref(0)
const detail = ref(-1)
const fullscreen = ref(false)
const error = ref('')
const canvas = ref<HTMLCanvasElement>()
const markers = ref<HTMLElement>()
const thumbnail = ref('')
const tour = ref(new URLSearchParams(location.search).has('tour'))
const shots = ['车间全景', '数控加工', '双臂协作装托', '无人搬运', '在线尺寸检测', '精密钻孔']
function tourStep() {
  const { phase, cars, part } = d.value
  const moving = cars.findIndex((car) => car.age < 60 || car.untilPickup <= 32)
  if (phase < 10 || phase >= 46) return 2
  if (phase < 21) return 0
  if (phase < 33) return part % 2 ? 5 : 1
  return moving >= 0 ? 3 : 4
}
function toggleTour() {
  const start = !tour.value
  home()
  if (start) {
    if (!line.loop) line.toggleLoop()
    line.rate = 1
    line.playing = true
    tour.value = true
  }
}
let world: ReturnType<typeof workshop> | undefined
let request = 0
let last = 0
const query = ref('')
const ids = ['CNC-01', 'CNC-02', 'CNC-03', 'QC-01', 'HR-01', 'AMR-01', 'AMR-02']
const trace = computed(() => {
  const latest = d.value.passed
  const term = query.value.trim().toUpperCase()
  const index = Number(term.replace(/^P-?/, ''))
  if (term) return Number.isInteger(index) && index > 0 && index <= latest ? [index] : []
  return Array.from({ length: 8 }, (_, i) => latest - i)
})
function locate(index: number, id = 0, automatic = false) {
  if (!automatic) tour.value = false
  line.view = index
  line.car = id
  world?.focus(index, id)
}
function toggleLoop() {
  tour.value = false
  line.toggleLoop()
}
function changeView(i: number) {
  nav.value = 0
  detail.value = -1
  const moving = d.value.cars.findIndex((car) => car.age < 160 || car.untilPickup <= 36)
  locate(i, i === 3 ? Math.max(0, moving) : 0)
}
function select(index: number) {
  detail.value = index
  nav.value = 0
  locate([1, 1, 5, 4, 2, 3, 3][index], Math.max(0, index - 5))
}
function home() {
  nav.value = 0
  detail.value = -1
  locate(0)
}
function tab(i: number) {
  home()
  nav.value = i
  query.value = ''
}
function state(i: number) {
  if (i >= 5) return d.value.cars[i - 5].state
  if (d.value.draining) return '待机中'
  if (i === 4) return d.value.action
  return d.value.stages[i] < durations[i] ? (i === 3 ? '检测中' : '加工中') : '等料中'
}
function play() {
  if (line.finished) line.toggleLoop()
  line.playing = !line.playing
}
function screen() {
  fullscreen.value = !!document.fullscreenElement
}
async function expand() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
function frame(now: number) {
  const delta = Math.min((now - last) / 1000, 0.25)
  if (last) line.tick(delta)
  last = now
  if (tour.value) {
    const shot = tourStep()
    if (shot !== line.view)
      locate(
        shot,
        Math.max(
          0,
          d.value.cars.findIndex((c) => c.age < 60 || c.untilPickup <= 32),
        ),
        true,
      )
  }
  world?.render(d.value, delta, tour.value)
  request = requestAnimationFrame(frame)
}
onMounted(async () => {
  document.addEventListener('fullscreenchange', screen)
  await nextTick()
  try {
    world = workshop(canvas.value!, Array.from(markers.value!.children) as HTMLElement[], select)
    thumbnail.value = world.thumbnail
    request = requestAnimationFrame(frame)
  } catch (e) {
    error.value = '三维场景加载失败，请检查 WebGL 2 支持'
    console.error(e)
  }
})
onUnmounted(() => {
  cancelAnimationFrame(request)
  document.removeEventListener('fullscreenchange', screen)
  world?.dispose()
})
</script>

<template>
  <div class="dashboard" :class="{ tour }">
    <header>
      <div class="brand"><span>零件加工单元特写</span></div>
      <nav>
        <button v-for="(name, i) in tabs" :key="name" :class="{ active: nav === i }" @click="tab(i)">
          <component :is="navIcons[i]" />{{ name }}
        </button>
      </nav>
      <div class="clock">
        <a href="/" style="color: var(--aqua); text-decoration: none">返回全厂</a>
        <span class="online"><i />模拟{{ line.playing ? '运行' : '暂停' }}</span
        ><span>{{ clock(line.time) }}</span>
        <button title="全屏" @click="expand"><Minimize v-if="fullscreen" /><Maximize v-else /></button>
      </div>
    </header>
    <main>
      <section class="scene">
        <canvas ref="canvas" @dblclick="home" @pointerdown="tour = false" @wheel="tour = false" />
        <div class="markers" v-show="line.labels" ref="markers">
          <button v-for="(name, i) in [...machines, 'AMR-01', 'AMR-02']" :key="name" @click="select(i)">
            <i :class="{ idle: state(i).includes('等') || state(i) === '待命中' }" />{{ name }}
          </button>
        </div>
        <div class="scene-top">
          <div class="line-title">
            <span>A</span> 零件加工线 <small>{{ d.code }}</small>
          </div>
          <div class="tools">
            <button class="present" :class="{ active: tour }" @click="toggleTour">
              <Presentation />{{ tour ? '退出展播' : '自动展播' }}
            </button>
            <button
              :class="{ active: line.labels }"
              title="设备标签"
              @click="line.labels = !line.labels"
            >
              <Tags />
            </button>
            <button title="复位视角" @click="home"><RotateCcw /></button>
          </div>
        </div>
        <div class="shot" v-if="tour">{{ shots[line.view] }}</div>
        <div class="views" v-else>
          <button
            v-for="(name, i) in views"
            :key="name"
            :class="{ active: line.view === i }"
            @click="changeView(i)"
          >
            <component :is="viewIcons[i]" />{{ name }}
          </button>
        </div>
        <div class="error" v-if="error">{{ error }}</div>
        <article v-if="nav !== 0 || detail !== -1" class="dialog">
          <h3>
            {{ nav ? tabs[nav] : ids[detail] + ' · ' + (machines[detail] || '托盘运输') }}
            <button @click="home" title="关闭"><X /></button>
          </h3>
          <template v-if="nav === 1">
            <label><Search /><input v-model="query" placeholder="输入零件编号，如 P-0312" /></label>
            <div class="record" v-for="n in trace" :key="n">
              <strong>P-{{ String(n).padStart(4, '0') }}</strong>
              <span>{{ Math.floor((n - 1) / 12) % 2 ? 'C' : 'B' }} 线</span>
              <span>{{
                n <= d.delivered
                  ? '已交付'
                  : n <= d.dispatched
                    ? '运输中'
                    : n === d.passed && d.phase < 8
                      ? '待装托'
                      : '已装托'
              }}</span>
            </div>
            <p v-if="!trace.length">未找到该编号的合格件</p>
          </template>
          <template v-else-if="nav === 2">
            <div class="record" v-for="(car, i) in d.cars" :key="car.id">
              <strong>{{ car.id }}</strong>{{ car.state }} · {{ car.battery }}%
              <button @click="select(5 + i)">跟随 <ChevronRight /></button>
            </div>
            <p>当前工单 {{ d.code }} · A 线 → {{ d.goal }} 线</p>
            <p>累计交付 {{ d.delivered }} 件 · 待交付 {{ d.pending }} 件</p>
          </template>
          <template v-else>
            <p>
              运行状态 <strong>{{ state(detail) }}</strong>
            </p>
            <template v-if="detail < 5">
              <p>
                工单 <strong>{{ d.code }}</strong>
              </p>
              <p>
                标准节拍 <strong>{{ durations[detail] }} 秒</strong>
              </p>
              <p v-if="detail === 4">
                装托进度 <strong>{{ d.filled }} / 12</strong>
              </p>
              <p v-else>
                工序进度
                <strong>{{ Math.round((100 * d.stages[detail]) / durations[detail]) }}%</strong>
              </p>
            </template>
            <template v-else>
              <p>
                电量 <strong>{{ d.cars[detail - 5].battery }}%</strong>
              </p>
              <p>
                运输件数 <strong>{{ d.cars[detail - 5].load }}</strong>
              </p>
            </template>
          </template>
        </article>
      </section>
      <aside class="left">
        <article class="production">
          <h3>
            <ChartNoAxesCombined />生产概览
            <small><Sun />{{ ['白班', '中班', '夜班'][d.shiftIndex % 3] }}</small>
          </h3>
          <div class="inside">
            <div class="sub">当班合格产量 <span>件</span></div>
            <div class="count">
              <strong>{{ d.count }}</strong> / 520 <b>{{ (d.count / 5.2).toFixed(1) }}%</b>
            </div>
            <div class="bar"><div :style="{ width: Math.min(100, d.count / 5.2) + '%' }" /></div>
            <div class="stats">
              <div>
                在制品 <strong>14 <small>件</small></strong>
              </div>
              <div>
                一次合格率
                <strong
                  >{{ d.shiftIndex === 0 ? (((d.count - 1) / (d.count + 4)) * 100).toFixed(1) : '100'
                  }}<small> %</small></strong
                >
              </div>
            </div>
            <div class="sub legend">产量趋势 <span>实际</span><span>计划</span></div>
            <Trend :count="d.count" :shift="d.shiftIndex" />
          </div>
        </article>
        <article class="stations">
          <h3><Activity />工序监控 <small>节拍 / 秒</small></h3>
          <button class="machine" v-for="(name, i) in machines" :key="i" @click="select(i)">
            <div>
              <strong>{{ name }}</strong><small>{{ ids[i] }}</small>
            </div>
            <div class="machine-bar">
              <span :class="{ waiting: d.stages[i] === durations[i] }">{{ state(i) }}</span>
              <div class="bar">
                <div :style="{ width: (100 * d.stages[i]) / durations[i] + '%' }" />
              </div>
            </div>
            <strong>{{ durations[i] }}</strong>
          </button>
        </article>
      </aside>
      <aside class="right">
        <article class="fleet">
          <h3>
            <Truck />物流监控 <small><i />2 台在线</small>
          </h3>
          <div class="inside">
            <div class="stats">
              <div>
                待交付 <strong>{{ d.pending }} <small>件</small></strong>
              </div>
              <div>
                累计交付 <strong>{{ d.delivered }} <small>件</small></strong>
              </div>
            </div>
            <button v-for="(car, i) in d.cars" :key="car.id" class="car" @click="select(i + 5)">
              <div class="car-title">
                <strong>{{ car.id }}</strong><span :class="{ idle: car.state === '待命中' }">{{
                  car.state
                }}</span
                ><ChevronRight />
              </div>
              <div class="car-body">
                <img class="vehicle" :src="thumbnail" alt="" />
                <div class="cargo">
                  <div>
                    <MapPin />{{
                      car.untilPickup <= 36
                        ? '前往装托位'
                        : car.age < 64
                          ? 'A 线 → ' + car.target + ' 线'
                          : car.age < 160
                            ? '返回充电区'
                            : '充电区 0' + (i + 1)
                    }}
                  </div>
                  <div>
                    <span class="battery"><b :style="{ width: car.battery + '%' }" /></span
                    >{{ car.battery }}%
                  </div>
                </div>
              </div>
            </button>
          </div>
        </article>
        <article class="pallet">
          <h3>
            <Layers />托盘装载 <small>{{ d.goal }} 线</small>
          </h3>
          <div class="inside">
            <div class="tray-title">
              TP-{{ pad((d.order % 6) + 1) }} <strong>{{ d.filled }} <small>/ 12</small></strong>
            </div>
            <div class="slots">
              <button
                v-for="n in 12"
                :key="n"
                :class="{ filled: n <= d.filled, current: n === d.slot + 1 && d.phase < 8 }"
                :title="'槽位 ' + n"
                @click="select(4)"
              >
                {{ pad(n) }}
              </button>
            </div>
            <div class="slot-legend"><span>已装载</span><span>待装载</span></div>
          </div>
        </article>
      </aside>
    </main>
    <footer>
      <Radio /><strong>实时动态</strong>
      <time>{{ clock(d.draining ? line.lastPickup : line.time - d.phase) }}</time>
      <div class="message" v-if="d.draining">
        {{ d.code }} 已完成装托，{{ d.pending ? '正在交付' : '全部签收' }}
      </div>
      <div class="message" v-else>
        {{ d.piece }} 尺寸检测合格，{{ d.phase < 8 ? '正在装入' : '已装入' }} {{ d.goal }} 线托盘第
        {{ d.slot + 1 }} 槽
      </div>
      <button :class="{ active: line.loop }" @click="toggleLoop">
        <Repeat2 />{{ line.loop ? '自动循环' : '单轮运行' }}
      </button>
      <button class="play" :title="line.playing ? '暂停' : '继续'" @click="play">
        <Pause v-if="line.playing" /><Play v-else />
      </button>
      <label class="rate"
        ><select v-model.number="line.rate" @change="tour = false" aria-label="模拟倍速">
          <option v-for="r in [1, 5, 20]" :value="r">{{ r }}×</option></select
        ><ChevronDown
      /></label>
    </footer>
  </div>
</template>
