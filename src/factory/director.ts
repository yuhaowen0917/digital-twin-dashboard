import { arms, lines, machines, packers, forward, dropoff, vehicleSpeed } from './layout'
import { review } from './compound'
import { partName, type Part, type Pallet } from './production'
import { locatePart, type Trace } from './tracking'
import type { Factory } from './simulation'
import type { View } from './view'

export const modes = { promo: '企业宣传', story: '全流程演示', monitor: '生产巡检' }
export type Mode = keyof typeof modes
const scene = (kind: View['kind'], index: number, label: string): Trace => ({
  view: { kind, index },
  label,
})
export const reelSeconds = 102

// 每个段落只选一次主体，接下来依靠仿真事件转场。速度改变时仍按仿真时钟判定交接。
export class Director {
  mode: Mode
  private started: number
  private line = 0
  private subject?: Trace
  private chapter = -1
  private sample?: Part
  private pallet?: Pallet
  private part?: Part
  get currentPart() {
    return this.part
  }
  private finished?: number
  speed = 1
  constructor(mode: Mode, now: number) {
    this.mode = mode
    this.started = now
  }
  private story(f: Factory): Trace {
    const p = f.production
    if (this.finished !== undefined && p.time - this.finished >= 5) {
      this.finished = undefined
      this.part = undefined
      this.line = (this.line + 1) % lines.length
    }
    if (!this.part) {
      const candidates = machines.filter(
        (m) => m.line.index === this.line && m.stage === 0 && !p.tools[m.index].blocked,
      )
      this.part = candidates
        .map((m) => p.tools[m.index].incoming ?? p.tools[m.index].current)
        .filter((part): part is Part => !!part)
        .sort((a, b) => b.born - a.born)[0]
    }
    if (!this.part) return scene('line', this.line, '原料待接入')
    const state = locatePart(f, this.part)
    if (this.part.rejected || this.part.warehouse !== undefined) {
      this.finished ??= p.time
      this.speed = 1
    } else {
      // 等待与长距离移动提速，设备接触、换件和落托恢复原速。
      const { kind, index } = state.view
      this.speed = 1
      if (kind === 'machine') {
        const tool = p.tools[index]
        this.speed = tool.service ? 1 : tool.blocked || !tool.remaining ? 6 : 2
      } else if (kind === 'car' && f.dispatch.cars[index].phase === '运输') this.speed = 2
      else if (kind === 'line') this.speed = 2
      else if (kind === 'robot' && index >= arms.length) {
        const b = p.bays[index - arms.length]
        if (b.held !== this.part && !b.full) this.speed = 6
      }
    }
    return { ...state, label: partName(this.part) + '　·　' + state.label }
  }
  private choose(f: Factory, i: number): Trace {
    const p = f.production
    const line = lines[this.line]
    const area = scene('line', this.line, line.id + ' 线　·　车削 / 铣削 / 钻孔')
    if (i === 0) return scene('all', 0, '六线协同　·　精密零件自动化生产')
    if (i === 1) return area
    if (i === 2) {
      const active = arms
        .map((arm, index) => ({ arm, index, ...p.pose(arm) }))
        .filter((o) => o.target && o.phase < 3)
      const a = active.find((o) => o.arm.line === line) ?? active[0]
      if (a) return scene('robot', a.index, a.target!.id + '　·　开门互锁与自动换件')
    }
    if (i === 3) {
      const next = p.buffers
        .flatMap((buffer) => buffer[2])
        .filter((b) => b.reviewAt === undefined && b.ready - p.time > 3 && b.ready - p.time < 6)
      const batch = next.find((b) => packers[b.station!].line === line) ?? next[0]
      if (batch)
        return scene('inspection', batch.station!, partName(batch.part) + '　·　清洗与光学检测')
    }
    if (i === 4) {
      const index = p.samples.findIndex(
        (s, j) => s.active && p.compound(j).phase < 8 && j === this.line,
      )
      const selected = index >= 0 ? index : p.activeCompound()
      this.sample = p.samples[selected].active?.part
      if (this.sample && p.compound(selected).phase < review.duration - 4)
        return scene('compound', selected, partName(this.sample) + '　·　移动取样与复测回流')
    }
    if (i === 5) {
      const ready = packers.filter((b) => p.bays[b.index].held && p.time - p.bays[b.index].start < 2.5)
      const station = ready.find((b) => b.line === line) ?? ready[0]
      if (station)
        return scene('robot', arms.length + station.index, station.id + '　·　双臂协作精密装托')
    }
    if (i === 6) return scene('top', 0, '物流路网　·　三条单向环路协同调度')
    if (i === 7) {
      const options = f.dispatch.cars
        .map((c, index) => ({
          c,
          index,
          eta: c.task ? forward(c.position, dropoff(c.task.station)) / vehicleSpeed : Infinity,
        }))
        .filter((o) => o.c.phase === '运输' && !o.c.task?.outbound)
      const score = (o: (typeof options)[number]) =>
        Math.abs(o.eta - 9) +
        (o.c.route === line.route ? 0 : 3) +
        (f.dispatch.stores[o.c.task!.station].job ? 4 : 0)
      const best = options.sort((a, b) => score(a) - score(b))[0]
      if (best) {
        this.pallet = best.c.task!.pallet
        return scene('car', best.index, 'T-' + this.pallet.id + '　·　满托运输与接驳')
      }
      return scene('top', 0, '车队调度　·　等待交接')
    }
    if (i === 8) {
      const alarm = f.active.find((a) => a.severity === 'red') ?? f.active[0]
      if (this.mode === 'monitor' && alarm)
        return scene('machine', alarm.machine, machines[alarm.machine].id + '　·　' + alarm.message)
      return scene('all', 0, '智能仓储　·　全厂生产总览')
    }
    return area
  }
  frame(f: Factory): Trace {
    if (this.mode === 'story') return this.story(f)
    const p = f.production
    if (p.time - this.started >= reelSeconds) {
      this.started += reelSeconds
      this.line = (this.line + 1) % lines.length
      this.chapter = -1
      this.pallet = undefined
    }
    const i = [8, 15, 24, 30, 51, 59, 65, 96, reelSeconds].findIndex(
      (end) => p.time - this.started < end,
    )
    if (i !== this.chapter || !this.subject) {
      this.chapter = i
      this.subject = this.choose(f, i)
    }
    const { kind, index } = this.subject.view
    if (
      kind === 'compound' &&
      (p.samples[index].active?.part !== this.sample || p.compound(index).phase >= review.duration)
    )
      this.subject = this.choose(f, 5)
    if (this.subject.view.kind === 'robot') {
      const j = this.subject.view.index
      const busy = j < arms.length ? p.pose(arms[j]).target : p.bays[j - arms.length].held
      if (!busy) this.subject = this.choose(f, 1)
    }
    // 由托盘对象决定接驳镜头，目的地忙时只展示接驳区，不追随正在搬运其他托盘的叉车。
    if (i === 7 && this.pallet) {
      const part = this.pallet.parts[0]
      const trace = locatePart(f, part)
      if (trace.view.kind === 'forklift' && f.dispatch.stores[trace.view.index].inbound === this.pallet)
        return scene('depot', trace.view.index, 'T-' + this.pallet.id + '　·　接驳到位')
      if (trace.view.kind !== 'car')
        return { ...trace, label: 'T-' + this.pallet.id + '　·　' + trace.label }
    }
    return this.subject
  }
}
