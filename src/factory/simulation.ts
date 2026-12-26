import {
  circuit,
  depot,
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
  stationPeriod,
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
type Task = { id: number; station: number; manual: boolean }
type Phase = '巡航' | '取货' | '装托' | '运输' | '卸货'
export type Vehicle = {
  id: string
  route: number
  position: number
  phase: Phase
  dwell: number
  task: Task | null
  completed: number
  yielding: boolean
}

const step = 0.05

const faults = ['主轴驱动故障', '夹具锁紧异常', '刀库换刀超时']
const warnings = ['刀具寿命预警', '冷却液液位偏低', '排屑器负载偏高']

function newCar(index: number): Vehicle {
  return {
    id: 'AGV-' + String(index + 1).padStart(2, '0'),
    ...fleet[index],
    phase: '巡航',
    dwell: 0,
    task: null,
    completed: 0,
    yielding: false,
  }
}

export function location(car: Vehicle) {
  return roadPoint(car.route, car.position)
}

export class Dispatch {
  readonly cars = fleet.map((_, index) => newCar(index))
  queue: Task[] = []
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
  enqueue(station: number, manual = false) {
    if (!packers[station]) return false
    // 自动出托必须逐单入账；只有手工重复提交才合并。
    if (manual && this.queue.some((job) => job.station === station && job.manual)) return false
    this.queue.push({ station, manual, id: ++this.serial })
    this.assign()
    return true
  }
  requestPallets(time: number) {
    for (const station of packers) {
      if ((time - station.offset) % stationPeriod === 0) this.enqueue(station.index)
    }
  }
  private assign() {
    this.queue = this.queue.filter((job) => {
      const route = packers[job.station].line.route
      // 同一个接驳点只能有一辆车前往取货，前一车取完离开后下一车才能进位。
      if (
        this.cars.some(
          (c) => c.task?.station === job.station && (c.phase === '取货' || c.phase === '装托'),
        )
      )
        return true
      const available = this.cars.filter((c) => !c.task && c.route === route)
      if (!available.length) return true
      const eta = (c: Vehicle) => forward(c.position, pickup(job.station)) / vehicleSpeed
      // 最多容许迟到一个环路出托间隔，在此范围内兼顾班内已完成的搬运量。
      const fastest = Math.min(...available.map(eta))
      const candidates = available.filter((c) => eta(c) <= fastest + palletInterval / 2)
      const score = (c: Vehicle) => eta(c) + c.completed * dwellSeconds
      const car = candidates.sort((a, b) => score(a) - score(b))[0]
      car.task = job
      car.phase = '取货'
      return false
    })
  }
  private unloadOrDepart(car: Vehicle) {
    if (car.phase === '装托') {
      car.phase = '运输'
    } else {
      car.phase = '巡航'
      car.task = null
      car.completed++
    }
  }
  advance() {
    // 同步读取步首里程，防止数组中靠后的车错误利用本步刚腾出的空间。
    const before = this.before
    this.cars.forEach((car, i) => (before[i] = car.position))
    for (const [i, car] of this.cars.entries()) {
      car.yielding = false
      if (car.phase === '装托' || car.phase === '卸货') {
        car.dwell -= step
        if (car.dwell <= 0) this.unloadOrDepart(car)
        continue
      }
      const other = this.ahead[i]
      const allowed = other === i ? Infinity : Math.max(0, forward(before[i], before[other]) - spacing)
      const remaining = car.task
        ? forward(car.position, car.phase === '取货' ? pickup(car.task.station) : depot)
        : Infinity
      const travel = Math.min(remaining, vehicleSpeed * step)
      car.yielding = allowed < travel
      car.position = (car.position + Math.min(travel, allowed)) % circuit
      if (!car.yielding && remaining <= travel) {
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
  readonly active: Alarm[] = []
  readonly history: Alarm[] = []
  readonly lights: Signal[] = machines.map(() => 'green')
  readonly running = lines.map(() => 0)
  totals = { green: 0, amber: 0, red: 0 }

  constructor() {
    // 用两轮错峰出托预热车队。班次交付量只计入开屏后完成的卸货。
    for (let t = -2 * stationPeriod; t < 0; t++) {
      this.dispatch.requestPallets(t)
      for (let tick = 0; tick < 1 / step; tick++) this.dispatch.advance()
    }
    this.dispatch.cars.forEach((car) => (car.completed = 0))
    this.dispatch.requestPallets(0)
    this.updateMachines()
  }

  advance(seconds: number) {
    this.remainder += seconds
    while (this.remainder + 1e-9 >= step) {
      this.remainder -= step
      this.ticks++
      this.dispatch.advance()
      if (this.ticks % (1 / step) === 0) {
        this.seconds = this.ticks * step
        this.updateMachines()
        this.dispatch.requestPallets(this.seconds)
      }
    }
  }

  acknowledge(id: number) {
    const alarm = this.active.find((item) => item.id === id)
    if (alarm) alarm.ack = true
  }

  private updateMachines() {
    const t = this.seconds
    // 普通换件等待只显示黄灯。告警具有独立生命周期，确认不会掩盖仍存在的故障。
    for (const machine of machines) {
      this.lights[machine.index] =
        (machine.index * 17 + Math.floor(t / 6)) % (15 + machine.line.index * 3) === 0
          ? 'amber'
          : 'green'
    }
    for (const line of lines) {
      const offset = line.index * 17
      const round = Math.floor((t + offset) / 108)
      const start = round * 108 - offset
      const current = this.active.find((a) => machines[a.machine].line === line)
      if (current && t - current.start >= 93) {
        current.end = t
        this.history.unshift(current)
        this.history.length = Math.min(this.history.length, 50)
        this.active.splice(this.active.indexOf(current), 1)
      }
      if (start === t || (!t && t - start < 93)) {
        const machine = line.index * perLine + ((round * 7 + line.index * 5 + 9) % perLine)
        const red = (round + line.index) % 3 === 0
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
    for (const alarm of this.active) this.lights[alarm.machine] = alarm.severity
    this.totals = { green: 0, amber: 0, red: 0 }
    this.running.fill(0)
    this.lights.forEach((color, index) => {
      this.totals[color]++
      if (color === 'green') this.running[machines[index].line.index]++
    })
  }
}
