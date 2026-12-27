import { review, compoundPose } from './compound'
import {
  arms,
  lines,
  machines,
  packers,
  palletSize,
  processes,
  railPose,
  type Arm,
  type Machine,
} from './layout'

export const cuttingTicks = 37 * 20
export type Part = {
  id: number
  path: number[]
  born: number
  rejected?: boolean
  warehouse?: number
  storeIndex?: number
  bin?: string
  shipped?: boolean
  dispatched?: boolean
}
export type Pallet = { id: number; parts: Part[] }
export type Batch = { part: Part; ready: number; station?: number; reviewAt?: number }
type Tool = {
  current?: Part
  incoming?: Part
  service: boolean
  blocked: boolean
  remaining: number
}
type Bay = {
  parts: Part[]
  held?: Part
  start: number
  slot: number
  priority: boolean
  full?: Pallet
  release?: number
}
export const partName = (p: Part) => 'P-' + String(p.id).padStart(6, '0')

// 产线只有一个物料源。机床、缓存、抓手和托盘间转移同一个对象，禁止在下游补造工件。
export class Production {
  tools: Tool[] = machines.map(() => ({ service: false, blocked: false, remaining: 0 }))
  buffers = lines.map(() => processes.map(() => [] as Batch[]))
  samples: { active?: Batch; done: number }[] = lines.map(() => ({ done: 0 }))
  compound(index: number) {
    const sample = this.samples[index]
    const phase = sample.active ? Math.min(review.duration, this.time - sample.active.reviewAt!) : 0
    const pose = compoundPose(phase)
    return {
      ...pose,
      phase,
      label: !sample.active ? '待命' : phase >= review.duration ? '等待装托' : pose.label,
    }
  }
  activeCompound() {
    const index = this.samples.findIndex((s) => s.active && this.time - s.active.reviewAt! < 10)
    return index >= 0
      ? index
      : Math.max(
          0,
          this.samples.findIndex((s) => s.active),
        )
  }
  bays: Bay[] = packers.map(() => ({ parts: [], start: -Infinity, slot: 0, priority: false }))
  issued = 0
  packed = 0
  inspected = 0
  rejected = 0
  lastReject?: Part
  palletCount = 0
  time = 0
  private stations = lines.map((line) => packers.filter((p) => p.line === line))
  // 三个车间分区分别从不同装托位开始轮转，错开复测节拍。
  private nextBay = lines.map((line) => line.route % this.stations[line.index].length)
  private last = arms.map(() => -1)

  pose(arm: Arm) {
    const pose = railPose(arm, this.time)
    if (pose.target && !this.tools[pose.target.index].service)
      return { ...pose, phase: 0, target: undefined }
    return pose
  }

  status(m: Machine) {
    const tool = this.tools[m.index]
    if (tool.blocked) return '故障停机'
    if (tool.service) {
      const phase = railPose(arms[Math.floor(m.index / arms[0].served.length)], this.time).phase
      return phase < 0.75
        ? '开门'
        : phase < 4.7
          ? '下料'
          : phase < 5.3
            ? '交换物料'
            : phase < 9.25
              ? '上料'
              : '关门'
    }
    if (!tool.current) return '待料'
    return tool.remaining > 0 ? '加工中' : '待换件'
  }

  private dock(m: Machine) {
    const tool = this.tools[m.index]
    const queues = this.buffers[m.line.index]
    // 对下一件先做预留，缺料、未完工或出料区积压时跳过这一轮。
    if (tool.blocked || tool.remaining > 0 || queues[m.stage].length >= 24) return
    const feed = queues[m.stage - 1]
    if (feed && (!feed.length || feed[0].ready > this.time)) return
    tool.incoming = feed ? feed.shift()!.part : { id: ++this.issued, path: [], born: this.time }
    tool.service = true
  }

  // 每 50 ms 与物流同步推进；判断阈值而非浮点相等，倍速下不漏交接事件。
  advance(
    time: number,
    send: (station: number, pallet: Pallet, priority: boolean) => void,
    available: (index: number) => boolean,
  ) {
    this.time = time
    for (const tool of this.tools) if (!tool.blocked && tool.remaining > 0) tool.remaining--
    arms.forEach((arm, i) => {
      const { target, phase } = railPose(arm, time)
      const prev = this.last[i]
      if (prev !== -1 && prev !== target?.index) {
        const tool = this.tools[prev]
        if (tool.service) {
          tool.service = false
          // 预留一秒完成退刀与解锁。
          tool.remaining = cuttingTicks
        }
      }
      this.last[i] = target?.index ?? -1
      if (!target) return
      if (prev !== target.index) this.dock(target)
      const tool = this.tools[target.index]
      if (!tool.service) return
      if (phase >= 4.7 && tool.current && tool.incoming) {
        const part = tool.current
        part.path.push(target.index)
        const line = target.line.index
        const station = target.stage === 2 ? this.stations[line][this.nextBay[line]].index : undefined
        if (station !== undefined)
          this.nextBay[line] = (this.nextBay[line] + 1) % this.stations[line].length
        this.buffers[line][target.stage].push({
          part,
          station,
          ready: time + (target.stage === 2 ? 12 : 18),
        })
        tool.current = undefined
      }
      if (phase >= 8.4 && tool.incoming) {
        tool.current = tool.incoming
        tool.incoming = undefined
      }
    })
    for (const line of lines) {
      const queue = this.buffers[line.index][processes.length - 1]

      const sample = this.samples[line.index]
      // 中间工位在光检出口分流。样件继续由原缓存持有，其他工件可直接装托。
      for (let i = 0; i < queue.length;) {
        const batch = queue[i]
        const dest = packers[batch.station!]
        if (
          dest.bay === 1 &&
          !sample.active &&
          batch.ready > time &&
          batch.ready - time <= review.divert + 1e-8
        ) {
          batch.reviewAt = time
          batch.ready = time + review.duration
          sample.active = batch
        }
        const bay = this.bays[dest.index]
        if (time < batch.ready || bay.full || time - bay.start < 10) {
          i++
          continue
        }
        if (sample.active === batch) {
          sample.done++
          sample.active = undefined
        }
        queue.splice(i, 1)
        const { part } = batch
        this.inspected++
        // 可复现的抽检不合格场景，隔离件不参与装托。
        if (part.id % 101 === 0) {
          part.rejected = true
          this.rejected++
          this.lastReject = part
          continue
        }
        bay.held = part
        bay.slot = bay.parts.length
        bay.start = time
      }
    }
    this.bays.forEach((bay, index) => {
      if (bay.full) {
        // 接驳台忙时满托留在装托台，空闲后经两秒辊道输送才发出取托任务。
        if (bay.release === undefined && available(index)) bay.release = time
        if (bay.release !== undefined && time - bay.release >= 2) {
          send(index, bay.full, bay.priority)
          bay.full = undefined
          bay.release = undefined
          bay.priority = false
        }
        return
      }
      if (!bay.held || time - bay.start < 8) return
      bay.parts.push(bay.held)
      bay.held = undefined
      this.packed++
      if (bay.parts.length === palletSize) {
        bay.full = { id: ++this.palletCount, parts: bay.parts }
        bay.parts = []
      }
    })
  }
}
