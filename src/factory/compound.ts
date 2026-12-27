// 单位为米，坐标相对各条线中心。设备建模、关节采样与零件实例共用同一套交接点。
export const review = {
  duration: 27,
  divert: 1.05,
  pickup: 2.58,
  dock: 4,
  bench: 8.55,
  laneZ: 12.75,
  partZ: 10.96,
  partY: 1.774,
}
function smooth(t: number, a: number, b: number) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

const stages: [number, string][] = [
  [1.7, '分流接件'],
  [4.4, '定位夹取'],
  [6, '提件收臂'],
  [10, '移动送检'],
  [12.65, '放件退爪'],
  [14.35, '光学复测'],
  [17, '取回样件'],
  [21, '携件返回'],
  [25, '回放松爪'],
]
export function compoundPose(seconds: number) {
  const { duration, dock, bench, laneZ, pickup, partY, partZ } = review
  const t = Math.max(0, Math.min(seconds, duration))
  // 复测完成后沿原路径取回。底盘只在夹紧、收臂后运行。
  const u = Math.min(t, duration - t)
  const x = dock + (bench - dock) * smooth(u, 6, 10)
  const reach = (a: number, b: number, c: number, d: number) => smooth(u, a, b) - smooth(u, c, d)
  const left = reach(1, 3.3, 4.9, 6)
  const right = reach(10, 11.25, 12.65, 13.5)
  const lower = reach(3.3, 4, 4.4, 4.9) + reach(11.25, 11.85, 12.25, 12.65)
  const grip = reach(4, 4.4, 11.85, 12.25)
  const dx = (pickup - dock) * left
  const dz = -1.05 + (partZ - laneZ + 1.05) * (left + right)
  const y = partY + 0.65 * (1 - lower)
  const carrying = u >= 4.4 && u <= 11.85
  const feed = t < duration / 2 ? smooth(t, 0, 1.7) : smooth(duration - t, 1, 2)
  const release = smooth(t, duration - 1, duration)
  return {
    x,
    dx,
    dz,
    y,
    grip,
    carrying,
    px: carrying ? x + dx : u < 4.4 ? 1.51 + (pickup - 1.51) * feed : bench,
    py: carrying ? y : partY + (1.9 - partY) * release,
    pz: carrying ? laneZ + dz : partZ + (12.14 - partZ) * release,
    scanning: t >= 12.65 && t <= duration - 12.65,
    angle: (release * Math.PI) / 2,
    label: stages.find(([until]) => t < until)?.[1] ?? '回流装托',
  }
}
