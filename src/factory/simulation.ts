import { Store } from './warehouse'
import { Production, type Pallet } from './production'
import {
  circuit,
  dropoff,
  outboundStop,
  gateStop,
  forward,
  lines,
  machines,
  perLine,
  pickup,
  roadPoint,
  packers,
  fleet,
  routes,
  vehicleSpeed,
  dwellSeconds,
  palletSize,
  onCharger,
  palletInterval,
  spacing,
} from './layout'

export type Signal = 'green' | 'amber' | 'red'
export type Alarm = {
  id: number
  machine: number
  severity: 'red' | 'amber'
  message: string
  start: number
  ack: boolean
  end?: number
}
type Task = { id: number; station: number; manual: boolean; pallet: Pallet; outbound: boolean }
type Phase = '巡航' | '取货' | '装托' | '运输' | '卸货'
export type Vehicle = {
  id: string
  route: number
  distance: number
  position: number
  phase: Phase
  dwell: number
  task: Task | null
  completed: number
  speed: number
  battery: number
  charging: boolean
  yielding: boolean
}

const step = 0.05

const faults = ['主轴驱动故障', '夹具锁紧异常', '刀库换刀超时']
const warnings = ['刀具寿命预警', '冷却液液位偏低', '排屑器负载偏高']

function newCar(index: number): Vehicle {
  return {
    id: 'AGV-' + String(index + 1).padStart(2, '0'),
    ...fleet[index],
    distance: 0,
    phase: '巡航',
    dwell: 0,
    task: null,
    completed: 0,
    speed: vehicleSpeed,
    battery: 60 + (index % 8) * 5,
    charging: false,
    yielding: false,
  }
}

export function location(car: Vehicle) {
  return roadPoint(car.route, car.position)
}

export class Dispatch {
  readonly stores = packers.map((p) => new Store(p))
  readonly cars = fleet.map((_, index) => newCar(index))
  queue: Task[] = []
  lastDelivery?: Pallet
  dispatched = 0
  lastDispatch?: Pallet
  private collect = this.stores.map((store) => (p: Pallet) => this.enqueue(store.index, p, false, true))
  private serial = 0
  private readonly before = new Float64Array(fleet.length)
  private readonly ahead: number[] = []

  constructor() {
    // 环路禁止超车，初始里程的循环顺序就是整个运行期的前车关系，跨越零点也成立。
    for (const route of routes) {
      const order = this.cars
        .map((car, i) => ({ car, i }))
        .filter(({ car }) => car.route === route)
        .sort((a, b) => a.car.position - b.car.position)
      order.forEach(({ i }, j) => (this.ahead[i] = order[(j + 1) % order.length].i))
    }
  }
  enqueue(station: number, pallet: Pallet, manual = false, outbound = false) {
    if (!packers[station] || pallet.parts.length !== palletSize) throw Error('无效的满托任务')
    const task = { station, pallet, manual, outbound, id: ++this.serial }
    if (manual) this.queue.unshift(task)
    else this.queue.push(task)
    this.assign()
  }
  private assign() {
    this.queue = this.queue.filter((job) => {
      const route = packers[job.station].line.route
      // 同一个接驳点只能有一辆车前往取货，前一车取完离开后下一车才能进位。
      if (
        this.cars.some(
          (c) =>
            c.task?.station === job.station &&
            c.task.outbound === job.outbound &&
            (c.phase === '取货' || c.phase === '装托'),
        )
      )
        return true
      const available = this.cars.filter((c) => !c.task && c.battery > 18 && c.route === route)
      if (!available.length) return true
      const eta = (c: Vehicle) =>
        forward(c.position, job.outbound ? outboundStop(job.station) : pickup(job.station)) /
        vehicleSpeed
      // 最多容许迟到一个环路出托间隔，在此范围内兼顾班内已完成的搬运量。
      const fastest = Math.min(...available.map(eta))
      const candidates = available.filter((c) => eta(c) <= fastest + palletInterval / 2)
      const score = (c: Vehicle) =>
        eta(c) + c.completed * dwellSeconds + Math.max(0, 45 - c.battery) * 0.32 + (c.yielding ? 4 : 0)
      const car = candidates.sort((a, b) => score(a) - score(b))[0]
      car.task = job
      car.phase = '取货'
      return false
    })
  }
  private unloadOrDepart(car: Vehicle) {
    if (car.phase === '装托') {
      if (car.task!.outbound) this.stores[car.task!.station].exitBusy = false
      car.phase = '运输'
    } else {
      car.phase = '巡航'
      const task = car.task!
      if (task.outbound) {
        this.lastDispatch = task.pallet
        this.dispatched++
        for (const part of task.pallet.parts) part.dispatched = true
      } else {
        this.lastDelivery = task.pallet
        this.stores[task.station].inbound = task.pallet
        car.completed++
      }
      car.task = null
    }
  }
  advance() {
    for (const store of this.stores) store.advance(step, this.collect[store.index])
    // 同步读取步首里程，防止数组中靠后的车错误利用本步刚腾出的空间。
    const before = this.before
    this.cars.forEach((car, i) => (before[i] = car.position))
    for (const [i, car] of this.cars.entries()) {
      car.yielding = false
      if (car.phase === '装托' || car.phase === '卸货') {
        car.dwell -= step
        if (car.dwell <= 1e-9) this.unloadOrDepart(car)
        continue
      }
      const other = this.ahead[i]
      const allowed = other === i ? Infinity : Math.max(0, forward(before[i], before[other]) - spacing)
      const remaining = car.task
        ? forward(
            car.position,
            car.task.outbound
              ? car.phase === '取货'
                ? outboundStop(car.task.station)
                : gateStop(car.task.station)
              : car.phase === '取货'
                ? pickup(car.task.station)
                : dropoff(car.task.station),
          )
        : Infinity
      // 以制动距离限制进站速度，前车间距始终优先于加速度曲线。
      const braking = Math.sqrt(2 * 1.6 * remaining)
      const desired = Math.min(vehicleSpeed, braking)
      car.speed = Math.min(desired, car.speed + 1.2 * step)
      const travel = Math.min(remaining, car.speed * step)
      car.yielding = allowed < travel
      const moved = Math.min(travel, allowed)
      car.speed = moved / step
      car.distance += moved
      car.position = (car.position + moved) % circuit
      // 低电量车不再接新单，沿回程道经过感应段时补电。
      car.charging = onCharger(car.position) && car.battery < 95
      car.battery = Math.min(
        100,
        Math.max(0, car.battery - moved * 0.035 + (car.charging ? step * 1.45 : 0)),
      )
      if (!car.yielding && remaining <= travel) {
        car.speed = 0
        if (car.phase === '运输' && !car.task!.outbound && !this.stores[car.task!.station].freeDock) {
          car.yielding = true
          continue
        }
        car.phase = car.phase === '取货' ? '装托' : '卸货'
        car.dwell = dwellSeconds
      }
    }
    if (this.queue.length) this.assign()
  }
}

export class Factory {
  seconds = 0
  private ticks = 0
  private remainder = 0
  private alarmId = 0
  readonly dispatch = new Dispatch()
  readonly production = new Production()
  readonly baseline: { inspected: number; rejected: number; packed: number }
  readonly output: number[] = Array(12).fill(0)
  private send = (station: number, pallet: Pallet, priority: boolean) =>
    this.dispatch.enqueue(station, pallet, priority)
  private available = (index: number) =>
    !this.dispatch.queue.some((j) => !j.outbound && j.station === index) &&
    !this.dispatch.cars.some(
      (c) =>
        c.task?.station === index && !c.task.outbound && (c.phase === '取货' || c.phase === '装托'),
    )
  reserve(index: number) {
    const bay = this.production.bays[index]
    if (!bay || bay.priority) return false
    bay.priority = true
    return true
  }
  readonly active: Alarm[] = []
  readonly history: Alarm[] = []
  readonly lights: Signal[] = machines.map(() => 'green')
  readonly running = lines.map(() => 0)
  totals = { green: 0, amber: 0, red: 0 }

  constructor() {
    // 预热 24 分钟，使不同层货位进入轮转，开屏时在制、在途都带有真实工艺记录。
    for (let tick = -28800; tick <= 0; tick++) {
      this.production.advance(tick / 20, this.send, this.available)
      this.dispatch.advance()
    }
    const { inspected, rejected, packed } = this.production
    this.baseline = { inspected, rejected, packed }
    this.dispatch.cars.forEach((car) => (car.completed = 0))
    this.dispatch.lastDelivery = undefined
    this.dispatch.lastDispatch = undefined
    this.dispatch.dispatched = 0
    this.updateAlarms()
    this.updateMachines()
  }

  advance(seconds: number) {
    this.remainder += seconds
    while (this.remainder + 1e-9 >= step) {
      this.remainder -= step
      this.ticks++
      if (this.ticks % 20 === 0) {
        this.seconds = this.ticks / 20
        this.updateAlarms()
        if (this.seconds % 60 === 0) {
          this.output.shift()
          this.output.push(0)
        }
      }
      const before = this.production.packed
      this.production.advance(this.ticks / 20, this.send, this.available)
      this.output[11] += this.production.packed - before
      this.dispatch.advance()
      this.updateMachines()
    }
  }

  acknowledge(id: number) {
    const alarm = this.active.find((item) => item.id === id)
    if (alarm) alarm.ack = true
  }

  private updateAlarms() {
    const t = this.seconds
    for (const line of lines) {
      const offset = line.index * 17
      const round = Math.floor((t + offset) / 108)
      const start = round * 108 - offset
      const current = this.active.find((a) => machines[a.machine].line === line)
      if (current && t - current.start >= 93) {
        this.production.tools[current.machine].blocked = false
        current.end = t
        this.history.unshift(current)
        this.history.length = Math.min(this.history.length, 50)
        this.active.splice(this.active.indexOf(current), 1)
      }
      if (start === t || (!t && t - start < 93)) {
        let machine = line.index * perLine + ((round * 7 + line.index * 5 + 9) % perLine)
        const red = (round + line.index) % 3 === 0
        // 故障注入选择未进行换件的工位，避免夹爪在腔内时直接关门。
        if (red) {
          while (this.production.tools[machine].service)
            machine = line.index * perLine + ((machine + 1) % perLine)
          this.production.tools[machine].blocked = true
        }
        const message = (red ? faults : warnings)[(round + line.index + line.route) % 3]
        this.active.unshift({
          machine,
          id: ++this.alarmId,
          severity: red ? 'red' : 'amber',
          message,
          start,
          ack: false,
        })
      }
    }
    this.active.sort(
      (a, b) => Number(b.severity === 'red') - Number(a.severity === 'red') || b.start - a.start,
    )
  }
  private updateMachines() {
    this.production.tools.forEach((tool, i) => {
      this.lights[i] = tool.remaining > 0 && !tool.service ? 'green' : 'amber'
    })
    for (const alarm of this.active) this.lights[alarm.machine] = alarm.severity
    this.totals = { green: 0, amber: 0, red: 0 }
    this.running.fill(0)
    this.lights.forEach((color, index) => {
      this.totals[color]++
      if (color === 'green') this.running[machines[index].line.index]++
    })
  }
}
