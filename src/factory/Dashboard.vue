<script setup lang="ts">
import { computed, ref, triggerRef } from 'vue'
import {
  LayoutGrid,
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
import { clock } from '../line'
import { lines, machines, perLine, arms, packers } from './layout'
import { useFactory } from './useFactory'
import type { Vehicle, Alarm, Signal } from './simulation'
import './dashboard.css'

const {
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
} = useFactory()
const history = ref(false)
const labels = ref(true)
const dispatching = ref(false)
const selectedLine = ref(0)
const feedback = ref('')
const signalLabels: Record<Signal, string> = { green: '运行', amber: '待机 / 预警', red: '故障' }
const totals = computed(() => model.value.totals)
const utilization = computed(() => ((totals.value.green / machines.length) * 100).toFixed(1))
const alarms = computed(() => (history.value ? [...model.value.history] : [...model.value.active]))
const cars = computed(() => model.value.dispatch.cars.map((car) => ({ ...car })))
const completed = computed(() => cars.value.reduce((sum, car) => sum + car.completed, 0))
const selected = computed(() =>
  view.value.kind === 'machine' ? machines[view.value.index] : undefined,
)
const currentAlarm = computed(() => model.value.active.find((a) => a.machine === selected.value?.index))
const following = computed(() => (view.value.kind === 'car' ? cars.value[view.value.index] : undefined))
const viewName = computed(() => {
  if (view.value.kind === 'robot') {
    const index = view.value.index
    return index >= arms.length
      ? lines[index - arms.length].id + ' 线 · 双臂装托'
      : lines[Math.floor(index / 3)].id + ' 线 · 工业臂 ' + (index + 1)
  }
  if (selected.value) return selected.value.id + ' · ' + selected.value.process
  if (following.value) return following.value.id + ' · ' + following.value.phase
  if (view.value.kind === 'line') return lines[view.value.index].id + ' 线 · 加工单元'
  return view.value.kind === 'top' ? '物流路网' : '全厂视角'
})

function home() {
  dispatching.value = false
  focus({ kind: 'all', index: 0 })
}
function showRobot() {
  const index =
    view.value.kind === 'line'
      ? view.value.index + arms.length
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
  dispatching.value = !dispatching.value
  feedback.value = ''
  focus({ kind: dispatching.value ? 'top' : 'all', index: 0 })
}
function addTask() {
  const line = selectedLine.value
  const added = model.value.dispatch.enqueue(line, true)
  feedback.value = lines[line].id + ' 线' + (added ? '取托任务已受理' : '已有排队任务')
  triggerRef(model)
}
function acknowledge(alarm: Alarm) {
  model.value.acknowledge(alarm.id)
  triggerRef(model)
}
function task(car: Vehicle) {
  return car.task
    ? lines[car.task.line].id + ' 线 → ' + (car.route + 1) + ' 号库'
    : car.route + 1 + ' 号环路'
}
function togglePresentation() {
  dispatching.value = false
  toggleTour()
}
</script>

<template>
  <div class="dashboard factory">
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
        <div v-if="!ready" class="error">{{ error || '正在加载车间模型…' }}</div>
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
            <button :class="{ active: tour }" class="present" @click="togglePresentation">
              <Presentation />{{ tour ? '退出展播' : '自动展播' }}
            </button>
            <button :class="{ active: labels }" title="产线标签" @click="labels = !labels">
              <Tags />
            </button>
            <button title="复位视角" @click="home"><RotateCcw /></button>
          </div>
        </div>
        <div v-if="!tour" class="views">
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
        <div v-else class="shot">{{ viewName }}</div>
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
        <article class="alerts">
          <h3>
            <BellRing />{{ history ? '恢复记录' : '实时告警' }} <b>{{ alarms.length }}</b>
            <button @click="history = !history"><History />{{ history ? '当前' : '历史' }}</button>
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
        <article v-if="dispatching" class="details">
          <h3>
            <PackagePlus />调度任务 <button @click="logistics" title="关闭"><X /></button>
          </h3>
          <div class="inside">
            <label
              >取托产线
              <select v-model.number="selectedLine" aria-label="取托产线">
                <option v-for="line in lines" :key="line.id" :value="line.index">
                  {{ line.id }} 线 → {{ line.route + 1 }} 号库
                </option>
              </select>
            </label>
            <button class="submit" @click="addTask"><Truck />追加取托任务</button>
            <div role="status">{{ feedback || '按顺行距离自动分配空闲车辆' }}</div>
            <div class="pair">
              排队中<strong>{{ model.dispatch.queue.length }} 单</strong>
            </div>
            <div class="jobs">
              <div v-for="job in model.dispatch.queue" :key="job.id" class="pair">
                #{{ job.id }} · {{ lines[job.line].id }} 线 → {{ lines[job.line].route + 1 }} 号库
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
              设备<strong>{{ selected.id }}</strong>
            </div>
            <div class="pair">
              工序<strong>{{ selected.line.id }} 线 · {{ selected.process }}</strong>
            </div>
            <div class="pair">
              三色灯<span :class="model.lights[selected.index]"
                ><i /> {{ signalLabels[model.lights[selected.index]] }}</span
              >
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
        <article v-else class="fleet-panel">
          <h3>
            <Truck />AGV 运输 <button @click="logistics">调度 <ChevronRight /></button>
          </h3>
          <button
            v-for="(car, i) in cars"
            :key="car.id"
            :class="{ chosen: following === car }"
            @click="track(i)"
          >
            <strong>{{ car.id }}</strong><span>{{ task(car) }}</span
            ><b :class="car.yielding ? 'amber' : car.task ? 'green' : 'cruise'">{{
              car.yielding ? '让行' : car.phase
            }}</b>
          </button>
        </article>
      </aside>
    </main>
    <footer>
      <Radio /><strong>物流动态</strong>
      <span class="fact"><Route />{{ cars.filter((c) => c.task).length }} 执行</span>
      <span class="fact">{{ model.dispatch.queue.length }} 排队</span>
      <span class="fact">{{ completed }} 托已交付</span>
      <span class="spacer" />
      <span class="online" v-if="following"><MapPin />{{ following.id }} · {{ task(following) }}</span>
      <button v-else class="live" @click="logistics"><Truck />调度任务</button>
      <button class="play" :title="playing ? '暂停' : '继续'" @click="playing = !playing">
        <Pause v-if="playing" /><Play v-else />
      </button>
      <label class="rate"
        ><select v-model.number="rate" @change="tour = false" aria-label="模拟倍速">
          <option v-for="r in [1, 5, 20]" :key="r" :value="r">{{ r }}×</option></select
        ><ChevronDown
      /></label>
    </footer>
  </div>
</template>
