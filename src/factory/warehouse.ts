import { packers, roadPoint, depot, rackPitch, shelfLevels } from './layout'
import type { Pallet } from './production'

export const slots = shelfLevels.flatMap((height, level) =>
  [-2, -1, 1].map((col, i) => ({
    x: col * rackPitch,
    height,
    code: String.fromCharCode(65 + i) + (level + 1),
  })),
)
export const receiving = { x: 0, height: 1.66 }
export const shipping = { x: 2 * rackPitch, height: 0.84 }
export const inserted = 2.92
export const aisle = 6.28
const travelHeight = 0.51
const liftClearance = 0.28
type Position = { x: number; height: number }
type Job = { kind: '入库' | '出库'; pallet: Pallet; slot: number; from: Position; to: Position }
type Waypoint = {
  label: string
  x: number
  z: number
  lift: number
  seconds: number
  event?: 'pick' | 'place'
}

// 每个工位有独立的全向叉取 AMR 作业区。货叉朝北，沿通道横移，停车后才允许高位举升。
export class Store {
  readonly stock: (Pallet | undefined)[] = slots.map(() => undefined)
  readonly origin: { x: number; z: number }
  readonly id: string
  readonly route: number
  readonly index: number
  inbound?: Pallet
  job?: Job
  exitBusy = false
  shipped = 0
  stored = 0
  x = 0
  z = aisle
  lift = travelHeight
  private cargo: 'source' | 'fork' | 'destination' = 'source'
  get approaching() {
    return !!this.job && this.cargo === 'source'
  }
  get loaded() {
    return this.cargo === 'fork'
  }
  requested?: number
  private order: number[] = []
  private cursor = 0
  private moves: Waypoint[] = []
  private elapsed = 0
  private start = { x: 0, z: aisle, lift: travelHeight }

  constructor(station: (typeof packers)[number]) {
    this.index = station.index
    this.id = station.id
    this.route = station.line.route
    this.origin = { x: station.x, z: roadPoint(this.route, depot).z + 3.35 }
  }
  get phase() {
    return this.moves[0]?.label ?? '待命'
  }
  get occupied() {
    return this.order.length
  }
  get freeDock() {
    return (
      !this.inbound &&
      !(
        this.job?.kind === '入库' &&
        (this.cargo === 'source' || (this.loaded && this.z < aisle - 0.01 && this.x === 0))
      )
    )
  }
  request(slot: number) {
    if (!this.stock[slot] || this.requested !== undefined) return false
    this.requested = slot
    return true
  }
  private schedule() {
    // 轮转分配货位，出库默认按上架先后；点选的托盘在当前动作完成后优先。
    if (
      this.inbound &&
      this.occupied < slots.length &&
      (this.requested === undefined || this.exitBusy)
    ) {
      while (this.stock[this.cursor]) this.cursor = (this.cursor + 1) % slots.length
      const slot = this.cursor
      this.cursor = (slot + 1) % slots.length
      this.job = { kind: '入库', slot, pallet: this.inbound, from: receiving, to: slots[slot] }
      this.inbound = undefined
    } else if (!this.exitBusy && (this.requested !== undefined || this.occupied > 3)) {
      const slot = this.requested ?? this.order[0]
      this.requested = undefined
      this.job = { kind: '出库', slot, pallet: this.stock[slot]!, from: slots[slot], to: shipping }
      this.stock[slot] = undefined
      this.order.splice(this.order.indexOf(slot), 1)
    } else return
    this.cargo = 'source'
    const { from, to } = this.job
    const waypoint = (
      label: string,
      x: number,
      z: number,
      lift: number,
      seconds: number,
      event?: Waypoint['event'],
    ) => {
      this.moves.push({ label, x, z, lift, seconds, event })
    }
    // 货叉顶面先低于托盘底，再插入并顶升。退出货架后降到运输高度，禁止高位横移。
    const align = (p: Position, loaded: boolean, prevX: number) => {
      const y = p.height + (loaded ? liftClearance : -0.15)
      waypoint(
        loaded ? '载货横移' : '空车对位',
        p.x,
        aisle,
        travelHeight,
        Math.max(0.4, Math.abs(prevX - p.x) / 1.8),
      )
      waypoint(loaded ? '举升对层' : '调整叉高', p.x, aisle, y, 0.65 + Math.abs(y - travelHeight))
      waypoint(loaded ? '送托入位' : '前进插叉', p.x, inserted, y, 2.8)
    }
    const leave = (p: Position, loaded: boolean) => {
      const y = p.height + (loaded ? liftClearance : -0.15)
      waypoint(loaded ? '顶升取托' : '落叉脱离', p.x, inserted, y, 0.85)
      waypoint(loaded ? '带托退架' : '空叉退出', p.x, aisle, y, 2.8)
      waypoint('降叉复位', p.x, aisle, travelHeight, 0.6 + Math.abs(y - travelHeight))
    }
    align(from, false, this.x)
    waypoint('叉齿承托', from.x, inserted, from.height, 0.5, 'pick')
    leave(from, true)
    align(to, true, from.x)
    waypoint('落托定位', to.x, inserted, to.height, 0.85, 'place')
    leave(to, false)
  }
  advance(dt: number, release?: (pallet: Pallet) => void) {
    if (!this.job) this.schedule()
    const job = this.job
    if (!job) return
    const move = this.moves[0]
    this.elapsed += dt
    const t = Math.min(1, this.elapsed / move.seconds)
    const u = t * t * (3 - 2 * t)

    for (const axis of ['x', 'z', 'lift'] as const)
      this[axis] = this.start[axis] + (move[axis] - this.start[axis]) * u
    if (t < 1) return
    this.elapsed = 0
    this.start = { x: this.x, z: this.z, lift: this.lift }
    this.moves.shift()
    if (move.event === 'pick') this.cargo = 'fork'
    if (move.event === 'place') {
      this.cargo = 'destination'
      if (job.kind === '入库') {
        this.stock[job.slot] = job.pallet
        this.order.push(job.slot)
        this.stored++
        for (const part of job.pallet.parts) {
          part.warehouse = this.route
          part.storeIndex = this.index
          part.bin = this.id + '-' + slots[job.slot].code
        }
      } else {
        this.shipped++
        for (const part of job.pallet.parts) part.shipped = true
      }
    }
    if (!this.moves.length) {
      // 退叉结束再交给车队。出库口从排队到取托完成保持独占。
      if (job.kind === '出库' && release) {
        this.exitBusy = true
        release(job.pallet)
      }
      this.job = undefined
      this.cargo = 'source'
    }
  }
  // 一个托盘同时只有一个可见位置，放稳后交由库存或出库辊台接管。
  visit(show: (p: Pallet, x: number, y: number, z: number) => void) {
    const { x, z } = this.origin
    if (this.inbound) show(this.inbound, x, receiving.height, z)
    this.stock.forEach((p, i) => {
      if (p) show(p, x + slots[i].x, slots[i].height, z)
    })
    const j = this.job
    if (!j) return
    if (this.loaded) show(j.pallet, x + this.x, this.lift, z + this.z - inserted)
    else if (this.cargo === 'source') show(j.pallet, x + j.from.x, j.from.height, z)
    else if (j.kind === '出库') show(j.pallet, x + j.to.x, j.to.height, z)
  }
}
export function activeStore(list: Store[], route?: number) {
  const candidates = list.filter((s) => s.job)
  return (
    candidates.find((s) => s.approaching && (route === undefined || s.route === route)) ??
    candidates.find((s) => s.approaching) ??
    candidates.find((s) => s.loaded) ??
    candidates[0] ??
    list[0]
  )
}
