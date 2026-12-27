// 全景、GLB 导出与调度共用米制坐标，Y 为高度，Z 正方向指向车间南侧。
export const processes = ['车削', '铣削', '钻孔']
export const perStage = 12
const machinePitch = 6
export const perLine = perStage * processes.length
// 北侧加工区 -26…15，AGV 双车道 15…25.5，成品仓储 25.5…36，余量留作隔离。
export const linePitch = 64
export const hallCenter = 6
export const rackPitch = 3.85
export const shelfLevels = [0.75, 2.35, 3.95]
export const palletScale = 1.35
export const lineNames = ['A', 'B', 'C', 'D', 'E', 'F']
export const lines = lineNames.map((id, index) => ({
  id,
  index,
  route: Math.floor(index / 2),
  x: index % 2 ? 44 : -44,
  z: (Math.floor(index / 2) - 1) * linePitch,
}))
export const rowZ = (stage: number) => -20 + stage * 10.5
export const machines = lines.flatMap((line) =>
  Array.from({ length: perLine }, (_, offset) => {
    const stage = Math.floor(offset / perStage)
    const col = offset % perStage
    const index = line.index * perLine + offset
    return {
      index,
      id: 'CNC-' + String(index + 1).padStart(3, '0'),
      line,
      stage,
      process: processes[stage],
      x: line.x + (col - (perStage - 1) / 2) * machinePitch + (col < perStage / 2 ? -2.6 : 2.6),
      z: line.z + rowZ(stage),
    }
  }),
)
export type Machine = (typeof machines)[number]
// 满负荷按瓶颈工序每台 48 秒一件估算。固定单元独立承担换件，轨道始终在本组机床正前方。
export const taktSeconds = 48
export const palletSize = 12
export const armService = 10
export const doorTravel = 0.84
const doorSeconds = 0.75

// 开关门占用换件首尾的停靠时间。空移时相位固定在末帧，所有门保持关闭。
export function doorPose(phase: number) {
  const t = Math.max(0, Math.min(1, phase / doorSeconds, (armService - phase) / doorSeconds))
  const open = t * t * (3 - 2 * t)
  const label =
    open === 0 ? '已关闭' : open === 1 ? '已开启' : phase < doorSeconds ? '开启中' : '关闭中'
  return { open, label }
}
export const railSpeed = 2.5
// smoothstep 峰速是均速的 1.5 倍。加一台机床须同时计入多一次换件及一个往返机距。
const extraTravelTime = (2 * machinePitch * 1.5) / railSpeed
const maxCoverage = Math.floor((taktSeconds + extraTravelTime) / (armService + extraTravelTime))
// 每排左右各半，取不跨越中间通道且能均分半排的最大组长。
export const machineGroup =
  Array.from({ length: perStage / 2 }, (_, i) => perStage / 2 - i).find(
    (n) => n <= maxCoverage && (perStage / 2) % n === 0,
  ) ?? 1
export const railDistance = 4.35
export const conveyorDistance = 6.6
export const arms = machines
  .filter((m) => m.index % machineGroup === 0)
  .map((first) => {
    const served = machines.slice(first.index, first.index + machineGroup)
    const left = served[0].x - 0.42
    const right = served[served.length - 1].x - 0.42
    return {
      x: (left + right) / 2,
      z: first.z + railDistance,
      left,
      right,
      served,
      line: first.line,
      stage: first.stage,
    }
  })
export type Arm = (typeof arms)[number]

// 每组从左到右服务三台，再空移回首台。三次平滑移动的峰值速度均不超过轨道速度。
export function railPose(arm: Arm, time: number) {
  const cycle =
    ((Math.round((time + arm.served[0].index * 1.3) * 1e6) % (taktSeconds * 1e6)) / 1e6 + taktSeconds) %
    taktSeconds
  const travel = taktSeconds - armService * arm.served.length
  let start = 0
  for (const [index, machine] of arm.served.entries()) {
    const next = arm.served[(index + 1) % arm.served.length]
    const duration =
      arm.right === arm.left
        ? travel
        : (travel * Math.abs(next.x - machine.x)) / (2 * (arm.right - arm.left))
    const end = start + armService + duration
    if (cycle < end) {
      const p = Math.max(0, (cycle - start - armService) / duration)
      const x = machine.x - 0.42 + (next.x - machine.x) * p * p * (3 - 2 * p)
      const phase = Math.min(cycle - start, armService)
      return { x, phase, target: phase < armService ? machine : undefined }
    }
    start = end
  }
  return { x: arm.left, phase: 0, target: undefined }
}

// 装托区按不超过 85% 的目标利用率配置；3 条支路各有独立装托台和道路接驳点。
export const packSeconds = 10
export const palletInterval = (taktSeconds * palletSize) / perStage
export const packersPerLine = Math.ceil((packSeconds * palletSize) / (palletInterval * 0.85))
export const stationPeriod = palletInterval * packersPerLine
export const packers = lines.flatMap((line) =>
  Array.from({ length: packersPerLine }, (_, bay) => ({
    line,
    bay,
    id: line.id + (bay + 1),
    index: line.index * packersPerLine + bay,
    x: line.x + (bay - (packersPerLine - 1) / 2) * (72 / packersPerLine),
    z: line.z + 10.7,
    // 两线交替放行，同一环路内的各个接驳点错峰出托。
    offset: ((2 * bay + (line.index % 2)) * palletInterval) / 2 + line.route * 8,
  })),
)

export const halfRoad = 83
export const laneWidth = 6
export const circuit = 4 * halfRoad + 2 * laneWidth
export const depot = 3 * halfRoad + laneWidth
export const dropoff = (station: number) => depot - packers[station].x
export const gateX = (station: number) => (packers[station].x > 0 ? 6 : -79.8)
export const outboundStop = (station: number) => dropoff(station) - 2 * rackPitch
export const gateStop = (station: number) => depot - gateX(station)
export const pickup = (station: number) => packers[station].x + halfRoad
export const vehicleSpeed = 2.4
export const dwellSeconds = 4
// 半圆处弦长小于道路里程，8.6 米保证弯道车心间距仍超过 5.2 米。
export const spacing = 8.6
export const circuitSeconds = circuit / vehicleSpeed + 2 * dwellSeconds
export const routes = Array.from(new Set(lines.map((line) => line.route)))
// 一托预留一圈的行驶与装卸时间，按 80% 目标负载向上取整。所有车辆初始均布，单向行驶且不超车。
export const fleet = routes.flatMap((route) => {
  const linesOnRoute = lines.filter((line) => line.route === route).length
  const demand = linesOnRoute / palletInterval
  // 出库车在返程道取托，按半圈额外周转时间预留运力。
  const count = Math.ceil((circuitSeconds * 1.5 * demand) / 0.8)
  if (circuit / count < spacing) throw new Error('环路容量不足，需拆分物流路线')
  return Array.from({ length: count }, (_, i) => ({ route, position: ((i + 0.35) * circuit) / count }))
})
export const forward = (from: number, to: number) => (to - from + circuit) % circuit
// 以原矩形里程为调度坐标，端部 12 米里程映射为半圆，保留所有接驳点坐标。
export function roadPoint(route: number, s: number) {
  const north = (route - 1) * linePitch + 17
  const radius = laneWidth / 2
  const turn = 2 * halfRoad - radius
  if (s >= radius && s <= turn) return { x: s - halfRoad, z: north }
  if (s >= turn + 2 * laneWidth && s <= circuit - 3 * radius)
    return { x: depot - s, z: north + laneWidth }
  const east = s > turn && s < turn + 2 * laneWidth
  const theta = east
    ? ((s - turn) * Math.PI) / (2 * laneWidth)
    : ((s < radius ? s + 3 * radius : s - circuit + 3 * radius) * Math.PI) / (2 * laneWidth)
  const sign = east ? 1 : -1
  return {
    x: sign * (halfRoad - radius + radius * Math.sin(theta)),
    z: north + radius - sign * radius * Math.cos(theta),
  }
}

export function heading(position: number) {
  const a = roadPoint(0, position),
    b = roadPoint(0, (position + 0.01) % circuit)
  return Math.atan2(a.z - b.z, b.x - a.x)
}
export function onCharger(position: number) {
  return Math.abs(Math.abs(position - depot) - 42) <= 7
}
