// 全景、GLB 导出与调度共用米制坐标，Y 为高度，Z 正方向指向车间南侧。
export const processes = ['车削', '铣削', '钻孔']
export const perStage = 12
export const perLine = perStage * processes.length
export const linePitch = 52
export const lineNames = ['A', 'B', 'C', 'D', 'E', 'F']
export const lines = lineNames.map((id, index) => ({
  id,
  index,
  route: Math.floor(index / 2),
  x: index % 2 ? 44 : -44,
  z: (Math.floor(index / 2) - 1) * linePitch,
}))
export const rowZ = (stage: number) => -19 + stage * 11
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
      x: line.x + (col - 5.5) * 6.35 + (col < 6 ? -3.4 : 3.4),
      z: line.z + rowZ(stage),
    }
  }),
)
export type Machine = (typeof machines)[number]
export const arms = lines.flatMap((line) =>
  processes.map((_, stage) => ({ x: line.x, z: line.z + rowZ(stage) + 0.7 })),
)
export const packers = lines.map((line) => ({ x: line.x, z: line.z + 10.7 }))

export const halfRoad = 83
export const laneWidth = 6
export const circuit = 4 * halfRoad + 2 * laneWidth
export const depot = 3 * halfRoad + laneWidth
export const pickup = (line: number) => lines[line].x + halfRoad
export const forward = (from: number, to: number) => (to - from + circuit) % circuit
// 环路以左上角为里程零点。顺序经过两线取货点、东侧转弯和南侧中转库。
export function roadPoint(route: number, s: number) {
  const north = (route - 1) * linePitch + 17
  if (s < 2 * halfRoad) return { x: s - halfRoad, z: north }
  if (s < 2 * halfRoad + laneWidth) return { x: halfRoad, z: north + s - 2 * halfRoad }
  if (s < 4 * halfRoad + laneWidth) return { x: 3 * halfRoad + laneWidth - s, z: north + laneWidth }
  return { x: -halfRoad, z: north + circuit - s }
}
