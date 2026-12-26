import { circuit, depot, forward, lines, machines, perLine, pickup, roadPoint } from './layout'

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
type Task = { id: number; line: number; manual: boolean }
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
const spacing = 7.5
const faults = ['主轴驱动故障', '夹具锁紧异常', '刀库换刀超时']
const warnings = ['刀具寿命预警', '冷却液液位偏低', '排屑器负载偏高']

function newCar(index: number): Vehicle {
  return {
    id: 'AGV-0' + (index + 1),
    route: Math.floor(index / 2),
    position: index % 2 ? 100 : 12,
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
  cars = lines.map((line) => newCar(line.index))
  queue: Task[] = []
  private serial = 0
  // 同一取货位只保留一个排队任务。车上已接走的托盘不占用下一批任务。
  enqueue(line: number, manual = false) {
    if (!lines[line] || this.queue.some((job) => job.line === line)) return false
    this.queue.push({ line, manual, id: ++this.serial })
    this.assign()
    return true
  }
  private assign() {
    this.queue = this.queue.filter((job) => {
      const available = this.cars.filter((c) => !c.task && c.route === lines[job.line].route)
      if (!available.length) return true
      const distance = (c: Vehicle) => forward(c.position, pickup(job.line))
      const car = available.sort((a, b) => distance(a) - distance(b))[0]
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
    // 每环恰好两台车。先快照两车里程再更新，避免遍历顺序影响让行判定。
    const before = this.cars.map((car) => car.position)
    for (const [i, car] of this.cars.entries()) {
      car.yielding = false
      if (car.phase === '装托' || car.phase === '卸货') {
        car.dwell -= step
        if (car.dwell <= 0) this.unloadOrDepart(car)
        continue
      }
      const other = i % 2 === 0 ? i + 1 : i - 1
      const allowed = Math.max(0, forward(before[i], before[other]) - spacing)
      const remaining = car.task
        ? forward(car.position, car.phase === '取货' ? pickup(car.task.line) : depot)
        : Infinity
      const travel = Math.min(remaining, (car.task ? 4.2 : 3.2) * step)
      car.yielding = allowed < travel
      car.position = (car.position + Math.min(travel, allowed)) % circuit
      if (!car.yielding && remaining <= travel) {
        car.phase = car.phase === '取货' ? '装托' : '卸货'
        car.dwell = 4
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
    // 先推进物流，打开大屏即能看到在途托盘。告警时间仍从模拟班次计算。
    for (const line of lines) {
      this.dispatch.enqueue(line.index)
      if (line.index % 2 === 1) {
        // 每组环路错开 14 秒投入运行。
        for (let tick = 0; tick < 14 / step; tick++) this.dispatch.advance()
      }
    }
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
        for (const line of lines) {
          if ((this.seconds + line.index * 8) % 112 === 0) this.dispatch.enqueue(line.index)
        }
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
