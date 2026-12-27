import { arms, machines, packers } from './layout'
import type { Factory } from './simulation'
import type { Part } from './production'
import type { View } from './view'

export type Trace = { label: string; view: View }
// 按对象身份跟踪，跨机床、装托和运输任务不复制零件。入库后只需保留选中件。
export function locatePart(f: Factory, part: Part): Trace {
  const flow = f.production
  const tool = flow.tools.findIndex((t) => t.current === part || t.incoming === part)
  if (tool >= 0) {
    const m = machines[tool]
    return {
      label: m.id + ' · ' + m.process + ' · ' + flow.status(m),
      view: { kind: 'machine', index: tool },
    }
  }
  const last = machines[part.path[part.path.length - 1]]
  const batch = flow.buffers[last.line.index][last.stage].find((item) => item.part === part)
  if (batch) {
    if (batch.reviewAt !== undefined)
      return {
        label: last.line.id + ' 线 · 复合 AMR · ' + flow.compound(last.line.index).label,
        view: { kind: 'compound', index: last.line.index },
      }
    if (batch.station !== undefined && batch.ready - flow.time < 4)
      return { label: '清洗与光检', view: { kind: 'inspection', index: batch.station } }
    return {
      label: last.process + '完成 · ' + (batch.ready > flow.time ? '输送中' : '缓存等待'),
      view: { kind: 'line', index: last.line.index },
    }
  }
  const bay = flow.bays.findIndex(
    (b) => b.held === part || b.parts.includes(part) || b.full?.parts.includes(part),
  )
  if (bay >= 0)
    return {
      label:
        packers[bay].id +
        ' · ' +
        (flow.bays[bay].full ? '满托交接' : flow.bays[bay].held === part ? '双臂装托' : '等待满托'),
      view: { kind: 'robot', index: arms.length + bay },
    }
  const pending = f.dispatch.queue.find((task) => task.pallet.parts.includes(part))
  if (pending?.outbound) return { label: '出库待派车', view: { kind: 'depot', index: pending.station } }
  if (pending)
    return { label: '满托待派车', view: { kind: 'robot', index: arms.length + pending.station } }
  const car = f.dispatch.cars.findIndex((c) => c.task?.pallet.parts.includes(part))
  if (car >= 0) {
    const c = f.dispatch.cars[car]
    return {
      label: 'T-' + c.task!.pallet.id + ' · ' + c.id + ' · ' + c.phase,
      view:
        c.task!.outbound && c.phase === '取货'
          ? { kind: 'depot', index: c.task!.station }
          : c.phase === '取货'
            ? { kind: 'robot', index: arms.length + c.task!.station }
            : { kind: 'car', index: car },
    }
  }
  for (const store of f.dispatch.stores) {
    // 落托后叉车还要退叉和降叉，已落位的零件应交给货位镜头。
    if (
      store.inbound?.parts.includes(part) ||
      ((store.loaded || store.approaching) && store.job?.pallet.parts.includes(part))
    )
      return {
        label: store.id + ' · ' + (store.inbound?.parts.includes(part) ? '接驳待取' : store.phase),
        view: { kind: 'forklift', index: store.index },
      }
  }
  if (part.dispatched)
    return { label: part.bin + ' · 已发货', view: { kind: 'gate', index: part.storeIndex! } }
  if (part.warehouse !== undefined)
    return {
      label: part.bin + (part.shipped ? ' · 已出库' : ' · 已入库'),
      view: { kind: 'depot', index: part.storeIndex! },
    }
  return {
    label: part.rejected ? '检验未通过 · 已隔离' : '等待交接',
    view: { kind: 'line', index: last.line.index },
  }
}
