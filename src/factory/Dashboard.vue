<script setup lang="ts">
import { computed, ref, triggerRef, watch } from 'vue'
import {
  LayoutGrid,
  Forklift,
  Bot,
  Truck,
  Boxes,
  Maximize,
  Minimize,
  Activity,
  Factory as Plant,
  ChevronRight,
  BellRing,
  Presentation,
  Map,
  Tags,
  ScanLine,
  Play,
  Pause,
  ChevronDown,
  History,
  X,
  CircleAlert,
  MapPin,
  CheckCheck,
  Route,
  Radio,
  ArrowUpRight,
  RotateCcw,
  PackagePlus,
  Check,
} from 'lucide-vue-next'
import { slots, activeStore } from './warehouse'
import { review } from './compound'
import { partName } from './production'
import { clock } from '../line'
import {
  lines,
  machines,
  perLine,
  arms,
  packers,
  packersPerLine,
  processes,
  routes,
  doorPose,
  machineGroup,
} from './layout'
import { modes, type Mode } from './director'
import { useFactory } from './useFactory'
import type { Vehicle, Alarm, Signal } from './simulation'
import './dashboard.css'

const {
  model,
  trackPart,
  tracked,
  trace,
  mode,
  startTour,
  caption,
  storyPart,
  pacing,
  interaction,
  manualRate,
  canvas,
  markers,
  view,
  focus,
  tour,
  toggleTour,
  ready,
  recovering,
  performanceLabel,
  reload,
  error,
  full,
  fullscreen,
  rate,
  playing,
} = useFactory()
const metrics = ref(false)
watch(tour, (enabled) => {
  if (enabled) dispatching.value = false
})
const results = computed(() => {
  const { baseline, production: p } = model.value
  const checked = p.inspected - baseline.inspected
  const failed = p.rejected - baseline.rejected
  return {
    checked,
    failed,
    packed: p.packed - baseline.packed,
    quality: checked ? ((1 - failed / checked) * 100).toFixed(1) + '%' : '—',
  }
})
function followPart() {
  dispatching.value = false
  const f = model.value.production
  const start = selected.value?.index ?? (view.value.kind === 'line' ? view.value.index * perLine : 0)
  const t = f.tools[start]
  const part = t.current ?? t.incoming ?? f.tools.find((item) => item.current)?.current
  if (part) trackPart(part)
}
const history = ref(false)
const labels = ref(true)
const dispatching = ref(false)
const selectedStation = ref(0)
const route = ref(0)
const store = computed(() =>
  view.value.kind === 'forklift' ? model.value.dispatch.stores[view.value.index] : undefined,
)
const compound = computed(() => {
  if (view.value.kind !== 'compound') return
  const { index } = view.value
  const flow = model.value.production
  return {
    ...flow.compound(index),
    line: lines[index],
    part: flow.samples[index].active?.part,
    done: flow.samples[index].done,
  }
})
function showCompound(index = model.value.production.activeCompound()) {
  dispatching.value = false
  focus({ kind: 'compound', index })
}
const warehouseTotal = computed(() => model.value.dispatch.stores.reduce((n, s) => n + s.occupied, 0))
function storage(index?: number) {
  dispatching.value = false
  const list = model.value.dispatch.stores
  const active = activeStore(list, route.value)
  focus({ kind: 'forklift', index: index ?? active.index })
}
function ship(index: number) {
  const s = store.value
  if (!s || !s.request(index)) return
  storage(s.index)
  triggerRef(model)
}
const robots = [
  ...arms.map((arm, i) => ({
    line: arm.line,
    name: processes[arm.stage] + ' · 工业臂 ' + (i + 1),
    index: i,
    coverage: arm.served[0].id + ' ~ ' + arm.served[arm.served.length - 1].id,
  })),
  ...packers.map((station) => ({
    line: station.line,
    name: '双臂装托 · ' + station.id,
    index: arms.length + station.index,
    coverage: station.id + ' → ' + (station.line.route + 1) + ' 号库',
  })),
]
const robot = computed(() => (view.value.kind === 'robot' ? robots[view.value.index] : undefined))
watch(view, (next) => {
  if (next.kind === 'forklift') {
    dispatching.value = false
    route.value = packers[next.index].line.route
  }
  if (next.kind === 'car') route.value = model.value.dispatch.cars[next.index].route
  if (next.kind === 'line' || next.kind === 'compound') route.value = lines[next.index].route
})
const feedback = ref('')
const signalLabels: Record<Signal, string> = { green: '运行', amber: '换件 / 预警', red: '故障' }
const totals = computed(() => model.value.totals)
const utilization = computed(() => ((totals.value.green / machines.length) * 100).toFixed(1))
const alarms = computed(() => (history.value ? [...model.value.history] : [...model.value.active]))
const cars = computed(() => model.value.dispatch.cars.map((car, index) => ({ ...car, index })))
const completed = computed(() => cars.value.reduce((sum, car) => sum + car.completed, 0))
const selected = computed(() =>
  view.value.kind === 'machine' ? machines[view.value.index] : undefined,
)
const doorStatus = computed(() => {
  const m = selected.value
  const index = m ? Math.floor(m.index / machineGroup) : robot.value?.index
  if (index === undefined || !arms[index]) return ''
  const { target, phase } = model.value.production.pose(arms[index])
  if (m) return target === m ? doorPose(phase).label : '已关闭'
  return target ? target.id + ' · ' + doorPose(phase).label : '移位中 · 已关闭'
})
const workpiece = computed(() => {
  const tool = selected.value && model.value.production.tools[selected.value.index]
  const subject = tracked.value ?? (tour.value ? storyPart.value : undefined)
  const p =
    subject && (subject === tool?.current || subject === tool?.incoming)
      ? subject
      : (tool?.current ?? tool?.incoming)
  return p ? partName(p) : '待料'
})
const currentAlarm = computed(() => model.value.active.find((a) => a.machine === selected.value?.index))
const following = computed(() => (view.value.kind === 'car' ? cars.value[view.value.index] : undefined))
const viewName = computed(() => {
  if (view.value.kind === 'forklift') {
    const f = model.value.dispatch.stores[view.value.index]
    return f.id + ' · 叉取 AMR · ' + f.phase
  }
  if (compound.value) return compound.value.line.id + ' 线 · 复合 AMR · ' + compound.value.label
  if (robot.value) return robot.value.line.id + ' 线 · ' + robot.value.name
  if (selected.value) return selected.value.id + ' · ' + selected.value.process
  if (following.value) return following.value.id + ' · ' + following.value.phase
  if (view.value.kind === 'line') return lines[view.value.index].id + ' 线 · 加工单元'
  if (view.value.kind === 'inspection') return packers[view.value.index].id + ' · 清洗与光检'
  if (view.value.kind === 'gate') return packers[view.value.index].line.id + ' 线 · 发货口'
  if (view.value.kind === 'depot') return packers[view.value.index].id + ' · 成品货架'
  return view.value.kind === 'top' ? '物流路网' : '全厂视角'
})

function home() {
  dispatching.value = false
  focus({ kind: 'all', index: 0 })
}
function chooseRobot(event: Event) {
  focus({ kind: 'robot', index: Number((event.target as HTMLSelectElement).value) })
}
function showRobot() {
  dispatching.value = false
  const index =
    view.value.kind === 'line'
      ? view.value.index * packersPerLine + arms.length
      : view.value.kind === 'robot'
        ? (view.value.index + 1) % (arms.length + packers.length)
        : arms.length
  focus({ kind: 'robot', index })
}
function locate(machine: number) {
  dispatching.value = false
  focus({ kind: 'machine', index: machine })
}
function track(index: number) {
  dispatching.value = false
  focus({ kind: 'car', index })
}
function logistics() {
  if (!dispatching.value)
    selectedStation.value = packers.find((p) => p.line.route === route.value)!.index
  dispatching.value = !dispatching.value
  feedback.value = ''
  focus({ kind: dispatching.value ? 'top' : 'all', index: 0 })
}
function addTask() {
  const station = packers[selectedStation.value]
  const added = model.value.reserve(station.index)
  feedback.value = station.id + (added ? ' 下一满托已优先预约' : ' 已预约')
  route.value = station.line.route
  triggerRef(model)
}
function acknowledge(alarm: Alarm) {
  model.value.acknowledge(alarm.id)
  triggerRef(model)
}
function outbound() {
  const list = model.value.dispatch.cars
  const moving = list.findIndex((c) => c.task?.outbound && c.phase === '运输')
  const car = moving >= 0 ? list[moving] : list.find((c) => c.task?.outbound)
  const part =
    car?.task?.pallet.parts[0] ??
    model.value.dispatch.queue.find((t) => t.outbound)?.pallet.parts[0] ??
    model.value.dispatch.lastDispatch?.parts[0]
  if (part) {
    dispatching.value = false
    trackPart(part)
  }
}
function task(car: Vehicle) {
  if (car.task?.outbound) return packers[car.task.station].id + ' → 发货口'
  return car.task
    ? packers[car.task.station].id + ' → ' + (car.route + 1) + ' 号库'
    : car.route + 1 + ' 号环路'
}
function togglePresentation() {
  dispatching.value = false
  toggleTour()
}
</script>

<template>
  <div class="dashboard factory" @pointerdown="interaction" @wheel="interaction" @keydown="interaction">
    <header>
      <div class="brand"><span>精密加工车间数字孪生</span></div>
      <nav>
        <button :class="{ active: !dispatching }" @click="home"><LayoutGrid />车间总览</button>
        <button :class="{ active: dispatching }" @click="logistics"><Truck />AGV 调度</button>
        <a href="/?cell=1">工艺特写<ArrowUpRight /></a>
      </nav>
      <div class="clock">
        <span class="online"><i />模拟{{ playing ? '运行' : '暂停' }}</span>
        <span>{{ clock(model.seconds) }}</span>
        <button title="全屏" @click="fullscreen"><Minimize v-if="full" /><Maximize v-else /></button>
      </div>
    </header>
    <main>
      <section class="scene">
        <canvas ref="canvas" @dblclick="home" @pointerdown="tour = false" @wheel="tour = false" />
        <div v-if="!ready || recovering" class="error" role="status">
          {{ recovering ? '正在恢复图形环境，已暂停仿真' : error || '正在加载车间模型…' }}
          <button v-if="error || recovering" @click="reload">重新加载</button>
        </div>
        <output v-if="performanceLabel" class="render-stats">{{ performanceLabel }}</output>
        <div ref="markers" v-show="labels" class="markers">
          <button
            v-for="line in lines"
            :key="line.id"
            @click="focus({ kind: 'line', index: line.index })"
          >
            {{ line.id }} 线
          </button>
        </div>
        <div class="scene-top">
          <div class="line-title"><Boxes />{{ viewName }}</div>
          <div class="tools">
            <select
              v-if="tour"
              aria-label="展播模式"
              class="tour-mode"
              :value="mode"
              @change="startTour(($event.target as HTMLSelectElement).value as Mode)"
            >
              <option v-for="(label, key) in modes" :key="key" :value="key">{{ label }}</option>
            </select>
            <button
              v-else-if="!tracked"
              title="从选中机床或首台车床跟随工件"
              class="present"
              @click="followPart"
            >
              <ScanLine />零件追踪
            </button>
            <button :class="{ active: tour }" class="present" @click="togglePresentation">
              <Presentation />{{ tour ? '退出展播' : '自动展播' }}
            </button>
            <button :class="{ active: labels }" title="产线标签" @click="labels = !labels">
              <Tags />
            </button>
            <button title="复位视角" @click="home"><RotateCcw /></button>
          </div>
        </div>
        <div v-if="tracked" class="views trace">
          <strong>{{ partName(tracked) }}</strong>
          <span
            v-for="(name, i) in processes"
            :key="name"
            :class="{ green: tracked.path.length > i }"
            >{{ tracked.path[i] === undefined ? name : machines[tracked.path[i]].id }}</span
          >
          <b>{{ trace }}</b><button title="结束追踪" @click="home"><X /></button>
        </div>
        <div v-else-if="!tour" class="views">
          <button :class="{ active: view.kind === 'all' }" @click="home"><Boxes />全厂</button>
          <button :class="{ active: view.kind === 'top' }" @click="focus({ kind: 'top', index: 0 })">
            <Map />俯视
          </button>
          <button
            v-for="line in lines"
            :key="line.id"
            :class="{ active: view.kind === 'line' && view.index === line.index }"
            @click="focus({ kind: 'line', index: line.index })"
          >
            {{ line.id }} 线
          </button>
        </div>
        <div v-else class="shot">{{ caption }}</div>
      </section>

      <aside class="west">
        <article class="overview">
          <h3><Activity />设备总览 <small>全车间</small></h3>
          <div class="asset-count">
            <div>
              <strong>{{ machines.length }}</strong>机床
            </div>
            <button title="切换机器人特写" @click="showRobot">
              <strong>{{ arms.length + packers.length }}</strong>机器人
            </button>
            <div>
              <strong>{{ cars.length }}</strong>AGV
            </div>
            <button title="复合 AMR 取放" @click="showCompound()">
              <strong>{{ lines.length }}</strong>复合 AMR
            </button>
          </div>
          <div class="health">
            <div
              class="dial"
              :style="{
                '--run': (totals.green * 100) / machines.length + '%',
                '--warn': ((totals.green + totals.amber) * 100) / machines.length + '%',
              }"
            >
              <div>
                <b>{{ utilization }}<small>%</small></b
                >运行率
              </div>
            </div>
            <div>
              <div v-for="(name, key) in signalLabels" :key="key" class="signal-row" :class="key">
                <i /><span>{{ name }}</span
                ><strong>{{ totals[key] }}</strong>
              </div>
            </div>
          </div>
        </article>
        <article class="lines">
          <h3><Plant />产线状态 <small>运行 / 总数</small></h3>
          <button
            v-for="line in lines"
            :key="line.id"
            :class="{ chosen: view.kind === 'line' && view.index === line.index }"
            @click="focus({ kind: 'line', index: line.index })"
          >
            <b>{{ line.id }} 线</b>
            <span class="cells">
              <span v-for="n in perLine" :key="n" :class="model.lights[line.index * perLine + n - 1]" />
            </span>
            <span
              ><strong>{{ model.running[line.index] }}</strong> / {{ perLine }}</span
            >
            <ChevronRight />
          </button>
        </article>
      </aside>
      <aside class="east">
        <article v-if="tour ? mode !== 'monitor' : metrics" class="performance">
          <h3>
            <Activity />生产实绩<button v-if="!tour" @click="metrics = false">
              实时告警 <ChevronRight /></button
            ><small v-else>本次运行</small>
          </h3>
          <div class="metric-grid">
            <div>
              检验件数<strong>{{ results.checked }}</strong>
            </div>
            <div>
              一次合格率<strong class="green">{{ results.quality }}</strong>
            </div>
            <div>
              合格装托<strong>{{ results.packed }}</strong>
            </div>
            <div>
              隔离件数<strong class="amber">{{ results.failed }}</strong>
            </div>
          </div>
          <div class="trend-title">
            每分钟装托量 · 近 12 分钟 <b>{{ model.output[11] }} 件</b>
          </div>
          <div class="bars">
            <i
              v-for="(n, i) in model.output"
              :key="i"
              :title="n + ' 件'"
              :style="{ height: Math.max(3, (n * 96) / Math.max(1, ...model.output)) + '%' }"
            />
          </div>
          <div class="trend-title">
            最近送达
            <b>{{
              model.dispatch.lastDelivery
                ? 'T-' + model.dispatch.lastDelivery.id + ' · 12 件'
                : '等待交付'
            }}</b>
          </div>
        </article>
        <article v-else class="alerts">
          <h3>
            <BellRing />{{ history ? '恢复记录' : '实时告警' }} <b>{{ alarms.length }}</b>
            <button v-if="!tour" @click="metrics = true">实绩</button
            ><button @click="history = !history"><History />{{ history ? '当前' : '历史' }}</button>
          </h3>
          <div class="alert-list">
            <div v-if="!alarms.length" class="empty">暂无{{ history ? '恢复记录' : '活动告警' }}</div>
            <div
              v-for="alarm in alarms"
              :key="alarm.id"
              class="alarm"
              :class="history ? 'green' : alarm.severity"
            >
              <button @click="locate(alarm.machine)" :title="'定位 ' + machines[alarm.machine].id">
                <CircleAlert v-if="!history" /><CheckCheck v-else />
                <span
                  ><strong>{{ alarm.message }}</strong
                  ><small
                    >{{ machines[alarm.machine].line.id }} 线 · {{ machines[alarm.machine].id }}</small
                  ></span
                >
              </button>
              <div>
                <small>{{ clock(alarm.end ?? alarm.start) }}</small>
                <button v-if="!history && !alarm.ack" @click="acknowledge(alarm)">确认</button>
                <small v-else>{{ history ? '已恢复' : '已确认' }}</small>
              </div>
            </div>
          </div>
        </article>
        <article v-if="compound" class="details compound">
          <h3>
            <Bot />复合 AMR · 线边抽检<button @click="home" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <select
              aria-label="选择复合 AMR"
              :value="view.index"
              @change="showCompound(Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="l in lines" :key="l.id" :value="l.index">
                {{ l.id }} 线 · 复合 AMR · {{ model.production.compound(l.index).label }}
              </option>
            </select>
            <div class="pair">
              在检样件<strong>{{ compound.part ? partName(compound.part) : '等待分流' }}</strong>
            </div>
            <div class="pair">
              夹爪状态<strong>{{
                compound.grip === 1 ? '夹紧' : compound.grip === 0 ? '张开' : '开合中'
              }}</strong>
            </div>
            <div class="pair">
              任务进度<strong>{{ compound.phase.toFixed(1) }} / {{ review.duration }} s</strong>
            </div>
            <div class="pair">
              累计复测<strong>{{ compound.done }} 件</strong>
            </div>
            <button
              class="submit"
              :disabled="!compound.part"
              @click="compound.part && trackPart(compound.part)"
            >
              <ScanLine />追踪当前样件
            </button>
          </div>
        </article>
        <article v-else-if="store" class="details storage">
          <h3>
            <Forklift />成品仓储 · {{ store.route + 1 }} 号库
            <button @click="home" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <select
              aria-label="选择叉取 AMR"
              :value="store.index"
              @change="storage(Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="s in model.dispatch.stores" :key="s.id" :value="s.index">
                {{ s.id }} 叉取 AMR · {{ s.phase }} · {{ s.occupied }} / 9 托
              </option>
            </select>
            <div class="pair">
              货叉 {{ store.lift.toFixed(2) }} m
              <strong>{{
                store.job
                  ? store.job.kind + ' T-' + store.job.pallet.id + ' · ' + slots[store.job.slot].code
                  : '等待搬运'
              }}</strong>
            </div>
            <div class="bins">
              <button
                v-for="i in [6, 7, 8, 3, 4, 5, 0, 1, 2]"
                :key="i"
                :disabled="!store.stock[i] || store.requested !== undefined"
                :class="{
                  stocked: store.stock[i],
                  reserved: store.requested === i || store.job?.slot === i,
                }"
                @click="ship(i)"
              >
                {{ slots[i].code }}
                <b>{{
                  store.stock[i] ? 'T-' + store.stock[i]?.id : store.job?.slot === i ? '作业' : '空'
                }}</b>
              </button>
            </div>
            <small>{{
              store.requested !== undefined
                ? '已预约 ' + slots[store.requested].code + ' 出库'
                : '点击有货库位优先出库 · 超过 3 托自动出库'
            }}</small>
          </div>
        </article>
        <article v-else-if="dispatching" class="details">
          <h3>
            <PackagePlus />调度任务 <button @click="logistics" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <label
              >取托工位
              <select v-model.number="selectedStation" aria-label="取托工位" @change="feedback = ''">
                <option v-for="station in packers" :key="station.id" :value="station.index">
                  {{ station.id }} → {{ station.line.route + 1 }} 号库
                </option>
              </select>
            </label>
            <button class="submit" @click="addTask"><Truck />优先预约下一满托</button>
            <div role="status">{{ feedback || '满 12 件后自动派车' }}</div>
            <div class="pair">
              排队中<strong>{{ model.dispatch.queue.length }} 单</strong>
            </div>
            <div class="jobs">
              <div v-for="job in model.dispatch.queue" :key="job.id" class="pair">
                #{{ job.id }} · {{ packers[job.station].id }} →
                {{ job.outbound ? '发货口' : packers[job.station].line.route + 1 + ' 号库' }}
                <small>{{ job.manual ? '手动' : '自动' }}</small>
              </div>
              <small v-if="!model.dispatch.queue.length">暂无排队任务</small>
            </div>
          </div>
        </article>
        <article v-else-if="selected" class="details">
          <h3>
            <ScanLine />机床详情 <button @click="home" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <div class="pair">
              设备<strong>{{ selected.id }} · {{ model.production.status(selected) }}</strong>
            </div>
            <div class="pair">
              工序<button class="live" @click="followPart">
                {{ selected.line.id }} 线 · {{ selected.process }} · {{ workpiece }} <ScanLine />
              </button>
            </div>
            <div class="pair">
              三色灯<span :class="model.lights[selected.index]"
                ><i /> {{ signalLabels[model.lights[selected.index]] }}</span
              >
            </div>
            <div class="pair">
              防护门<strong>{{ doorStatus }}</strong>
            </div>
            <div class="pair">
              当前告警<strong>{{ currentAlarm?.message || '无' }}</strong>
            </div>
            <div v-if="currentAlarm" class="pair">
              持续时间<strong>{{ model.seconds - currentAlarm.start }} 秒</strong>
            </div>
            <button
              class="submit"
              v-if="currentAlarm && !currentAlarm.ack"
              @click="acknowledge(currentAlarm)"
            >
              <Check />确认告警
            </button>
            <button v-else class="submit" @click="focus({ kind: 'line', index: selected.line.index })">
              查看产线
            </button>
          </div>
        </article>
        <article v-else-if="robot" class="details">
          <h3>
            <ScanLine />机器人分工<button @click="home" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <select aria-label="选择机器人" :value="robot.index" @change="chooseRobot">
              <optgroup v-for="line in lines" :key="line.id" :label="line.id + ' 线'">
                <option
                  v-for="r in robots.filter((r) => r.line === line)"
                  :key="r.index"
                  :value="r.index"
                >
                  {{ line.id }} 线 · {{ r.name }}
                </option>
              </optgroup>
            </select>
            <div class="pair">
              服务范围<strong>{{ robot.coverage }}</strong>
            </div>
            <div class="pair" v-if="robot.index < arms.length">
              轨道行程<strong
                >{{ (arms[robot.index].right - arms[robot.index].left).toFixed(1) }} 米</strong
              >
            </div>
            <div class="pair" v-else>
              装托进度<strong
                >{{
                  model.production.bays[robot.index - arms.length].full
                    ? 12
                    : model.production.bays[robot.index - arms.length].parts.length
                }}
                / 12 件</strong
              >
            </div>
            <div v-if="doorStatus" class="pair">
              防护门<strong>{{ doorStatus }}</strong>
            </div>
            <button class="submit" @click="focus({ kind: 'line', index: robot.line.index })">
              查看产线
            </button>
          </div>
        </article>
        <article v-else class="fleet-panel">
          <h3>
            <Truck />AGV 运输 <button @click="logistics">调度 <ChevronRight /></button>
          </h3>
          <div class="routes">
            <button v-for="r in routes" :key="r" :class="{ active: r === route }" @click="route = r">
              {{
                lines
                  .filter((l) => l.route === r)
                  .map((l) => l.id)
                  .join(' / ')
              }}
              线
            </button>
          </div>
          <div class="fleet-list">
            <button
              v-for="car in cars.filter((c) => c.route === route)"
              :key="car.id"
              :title="car.id + ' · ' + task(car) + ' · ' + car.battery.toFixed(0) + '%'"
              :class="{ chosen: following === car }"
              @click="track(car.index)"
            >
              <strong>{{ car.id }}</strong><b
                :class="car.yielding ? 'amber' : car.task ? 'green' : 'cruise'"
                >{{ car.charging ? '补能' : car.yielding ? '让行' : car.phase }}</b
              >
            </button>
          </div>
        </article>
      </aside>
    </main>
    <footer>
      <Radio /><strong>物流动态</strong>
      <span class="fact"><Route />{{ cars.filter((c) => c.task).length }} 执行</span>
      <span class="fact">{{ model.dispatch.queue.length }} 排队</span>
      <button class="fact live" title="追踪出库发货" @click="outbound">
        交付 {{ completed }} · 发货 {{ model.dispatch.dispatched }} 托
      </button>
      <button class="live fact" title="仓储搬运" @click="storage()">
        <Forklift />叉取 AMR · 仓储 {{ warehouseTotal }} / {{ slots.length * packers.length }}
      </button>
      <span class="spacer" />
      <span class="online" v-if="following"
        ><MapPin />{{ following.id }} · {{ task(following) }} · {{ following.battery.toFixed(0) }}% ·
        {{ following.speed.toFixed(1) }} m/s</span
      >
      <button v-else class="live" @click="logistics"><Truck />调度任务</button>
      <button class="play" :title="playing ? '暂停' : '继续'" @click="playing = !playing">
        <Pause v-if="playing" /><Play v-else />
      </button>
      <span v-if="tour && mode === 'story'" class="online">自动 {{ pacing }}×</span>
      <label v-else class="rate"
        ><select v-model.number="rate" @change="manualRate" aria-label="模拟倍速">
          <option v-for="r in [1, 5, 20]" :key="r" :value="r">{{ r }}×</option></select
        ><ChevronDown
      /></label>
    </footer>
  </div>
</template>
