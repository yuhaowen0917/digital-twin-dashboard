import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'

// 使用与车间相同的 TypeScript 仿真模块，Node 24 下为项目的相对导入补上扩展名。
registerHooks({
  resolve(specifier, context, next) {
    const local = specifier.startsWith('./') && !specifier.endsWith('.ts')
    return next(local ? specifier + '.ts' : specifier, context)
  },
})
const { Factory } = await import('../src/factory/simulation.ts')
const factory = new Factory()
const { dispatch, production } = factory
const hours = Number(process.argv[2] ?? 24)
assert(Number.isInteger(hours) && hours > 0, '请传入正整数小时数')
let peakQueue = 0
function audit() {
  const loads = new Set()
  function add(pallet) {
    assert(!loads.has(pallet.id), '重复托盘 T-' + pallet.id)
    loads.add(pallet.id)
  }
  const tasks = [...dispatch.queue]
  for (const car of dispatch.cars) if (car.task) tasks.push(car.task)
  for (const task of tasks) add(task.pallet)
  for (const bay of production.bays) if (bay.full) add(bay.full)
  for (const store of dispatch.stores) store.visit(add)
  let active = 0
  for (const tool of production.tools) active += Number(!!tool.current) + Number(!!tool.incoming)
  for (const stages of production.buffers) for (const queue of stages) active += queue.length
  assert.equal(production.issued, production.inspected + active, '在制品核对失败')
  assert.equal(
    production.inspected,
    production.packed + production.rejected + production.bays.filter((b) => b.held).length,
    '检验数核对失败',
  )
  for (const alarm of factory.active)
    if (alarm.severity === 'red') assert(!production.tools[alarm.machine].service, '故障设备换件')
  // 每个托盘只在装托台、任务、货架、叉车、出库台之一出现，离开发货口才退出守恒表。
  return production.palletCount - loads.size - dispatch.dispatched
}
const before = audit()
for (let second = 1; second <= hours * 3600; second++) {
  factory.advance(1)
  peakQueue = Math.max(peakQueue, dispatch.queue.length)
  assert.equal(audit(), before, '托盘核对失败，仿真秒数 ' + second)
  if (second % 3600 === 0)
    console.log({
      hours: second / 3600,
      deliveries: dispatch.cars.reduce((n, c) => n + c.completed, 0),
      dispatched: dispatch.dispatched,
      peakQueue,
    })
}
