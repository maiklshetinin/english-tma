import assert from 'node:assert/strict'
import { db, store, FieldValue } from './fake-db.js'
import { makeLearn } from './learn.js'
// @ts-ignore — js без типов
import { exList } from '../src/utils/runlog.js'

const gap = (id: string) => ({ id, kind: 'gap', text: id })
const unit = (id: string) => ({ id, type: 'unit', title: id })
const lesson = (id: string, ...s: string[]) => ({ id, type: 'lesson', title: id, steps: s.map(gap) })
let items: any[] = [unit('U1'), lesson('L1', 'e1', 'e2'), unit('U2'), lesson('L2')]
const learn = makeLearn({ db, FieldValue, filesOf: () => [], get: async () => ({ id: 'c1', title: 'К', items }) as any })
const teacher = { uid: '1', role: 'teacher' } as any
const at = Date.now() - 1000
const step = { ok: true, sec: 5, t: 1 }
store.clear()
await learn.teacherLog(teacher, 'c1', { run: 'run000001', itemId: 'L1', at, sec: 10, n: 2, fin: true, steps: { e1: step, e2: step } })
const rows = async () => Object.fromEntries(exList((await learn.runLogs(teacher)).runs).map((x: any) => [x.id, `${x.unit}/${x.title}`]))
const stats = async () => Object.fromEntries((await learn.exercisesDone(teacher)).ex.map((x) => [x.steps[0].id, `${x.unit}/${x.title}`]))

// перетащили один экран
items = [unit('U1'), lesson('L1', 'e2'), unit('U2'), lesson('L2', 'e1')]
for (const f of [rows, stats]) assert.deepEqual(await f(), { e1: 'U2/L2', e2: 'U1/L1' })
// старый урок удалён, экран остался в другом; удалённый экран не показываем
items = [unit('U2'), lesson('L2', 'e1')]
assert.deepEqual(await rows(), { e1: 'U2/L2' })
assert.deepEqual(await stats(), { e1: 'U2/L2' })
// урок удалён целиком вместе с экранами
items = [unit('U2'), lesson('L2')]
assert.deepEqual(await rows(), {})
console.log('journalMove: ok')
