import { defineStore } from 'pinia'

export const machines = ['车削', '铣削', '钻孔', '尺寸检测', '双臂装托']
export const durations = [42, 48, 36, 12, 10]
export const views = ['车间全景', '加工单元', '双臂装托', 'AMR 跟随']
export const takt = 48
export const palletSize = 12
const batch = takt * palletSize
const shift = 8 * 3600
// 从白班第 5 小时开始演示。上一个托盘在途，本单第 1 件刚通过检测。
const initialShiftTime = 5 * 3600
const initialPacked = 312
const deliveryDuration = 64
const roundTrip = 160
export const mod = (n: number, d: number) => ((n % d) + d) % d
export const pad = (n: number) => String(n).padStart(2, '0')
export function clock(t: number) {
  const seconds = Math.floor(mod(t + 13 * 3600, 86400))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':')
}

// 用模拟时间推导交接次数，避免倍速播放跨过落座、签收帧时漏记。
// cycle 是加工时钟，t 是物流时钟。收尾时 cycle 停在整托边界，t 继续推进。
export function snapshot(
  t: number,
  cycle: number,
  lastPickup: number,
  draining: boolean,
  shiftStart: number,
) {
  const shipped = Math.floor(cycle / batch)
  const part = Math.floor(cycle / takt) - Number(draining)
  const phase = draining ? takt : mod(cycle, takt)
  const order = shipped - Number(draining)
  const slot = part % palletSize
  const elapsed = t - lastPickup
  const goal = order % 2 === 0 ? 'B' : 'C'
  const filled = draining ? 0 : slot + Number(phase >= 8)
  const passed = initialPacked + part + 1
  const shiftIndex = Math.floor((t + initialShiftTime) / shift)
  const count = passed - shiftStart
  const dispatched = initialPacked + shipped * palletSize
  const delivered = dispatched - (elapsed < deliveryDuration ? palletSize : 0)
  const stages = [20, 18, 30, 36, 0].map((offset, i) =>
    Math.min(durations[i], mod(phase - offset, takt)),
  )
  const action = ['对位取料', '左手抓取', '双臂翻转', '对齐槽位', '松指复位', '等待来料'][
    Math.min(5, Math.floor(phase / 2))
  ]
  const cars = [0, 1].map((i) => {
    const active = i === shipped % 2
    const age = active ? elapsed : elapsed + batch
    const target = i === 0 ? 'C' : 'B'
    const untilPickup = active || draining ? Infinity : batch - mod(cycle, batch)
    const state =
      untilPickup <= 36
        ? '取托中'
        : age < 60
          ? '运输中'
          : age < deliveryDuration
            ? '卸托中'
            : age < roundTrip
              ? '返程中'
              : age < 400
                ? '充电中'
                : '待命中'
    const battery = Math.round(
      92 - Math.min(age, roundTrip) * 0.2 + (Math.min(240, Math.max(0, age - roundTrip)) * 32) / 240,
    )
    return {
      id: 'AMR-0' + (i + 1),
      age,
      target,
      state,
      battery,
      untilPickup,
      load: age < deliveryDuration ? palletSize : 0,
    }
  })
  return {
    t,
    cycle,
    draining,
    part,
    phase,
    order,
    slot,
    elapsed,
    filled,
    goal,
    count,
    passed,
    dispatched,
    stages,
    action,
    cars,
    shiftIndex,
    pending: passed - delivered,
    delivered,
    code: 'WO-' + (1027 + order),
    piece: 'P-' + String(passed).padStart(4, '0'),
  }
}

export const useLine = defineStore('line', {
  state: () => ({
    time: 0,
    cycle: 2,
    lastPickup: -2,
    draining: false,
    shiftStart: 0,
    playing: true,
    rate: 1,
    view: 0,
    car: 0,
    labels: true,
    loop: true,
  }),
  getters: {
    data: (s) => snapshot(s.time, s.cycle, s.lastPickup, s.draining, s.shiftStart),
    finished: (s) => s.draining && s.time >= s.lastPickup + roundTrip,
  },
  actions: {
    tick(delta: number) {
      if (!this.playing) return
      const seconds = delta * this.rate
      const now = this.time + seconds
      const nextBatch = (Math.floor(this.cycle / batch) + 1) * batch
      const shiftEnd =
        (Math.floor((this.time + initialShiftTime) / shift) + 1) * shift - initialShiftTime
      if (now >= shiftEnd) {
        const limit = this.loop ? Infinity : nextBatch
        const change = this.draining ? this.cycle : Math.min(limit, this.cycle + shiftEnd - this.time)
        // 恰好在交班时合格的零件归新班，基数只含边界前已完成的数量。
        this.shiftStart = initialPacked + Math.ceil(change / takt)
      }
      if (!this.draining) {
        if (this.cycle + seconds >= nextBatch) {
          this.lastPickup = this.time + (nextBatch - this.cycle)
          this.draining = !this.loop
        }
        this.cycle = this.draining ? nextBatch : this.cycle + seconds
      }
      this.time = this.draining ? Math.min(now, this.lastPickup + roundTrip) : now
      if (this.finished) this.playing = false
    },
    toggleLoop() {
      this.loop = !this.loop
      if (this.loop) this.draining = false
    },
  },
})
