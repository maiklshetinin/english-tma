// Запуск: npx tsx courses.index.test.ts — оглавление курсов (meta/coursesIndex): список за одно чтение, архив в том же ответе (10.12.2026)
import { store, db, FieldValue } from './fake-db.js'
import { makeCourses } from './courses.js'
import { makeLearn } from './learn.js'

const C = makeCourses({ db, FieldValue })
let bad = 0
const ok = (name: string, c: unknown) => { console.log(c ? 'PASS' : 'FAIL', name); if (!c) bad++ }
const me = 'tg:1', other = 'tg:2'
const body = (title: string, n = 2) => ({ title, mode: 'wave', progress: 0, items: Array.from({ length: n }, (_, i) => ({ id: 'i' + i, type: 'lesson', title: 'У' + i })), loose: [] })
const ix = () => store.get('meta/coursesIndex')

// читаем базу через счётчик: сколько документов отдано запросам и get()
let reads = 0
const origCollection = db.collection.bind(db)
db.collection = (c: string) => { const o = origCollection(c); const doc = o.doc.bind(o); const get = o.get.bind(o)
  return { ...o, doc: (id?: string) => { const r = doc(id); const g = r.get.bind(r); return { ...r, get: async () => { reads++; return g() } } },
    get: async () => { const r = await get(); reads += r.size; return r },
    select: (...f: string[]) => { const q = o.select(...f); return { ...q, get: async () => { const r = await q.get(); reads += r.size; return r } } } } }

await C.put(me, 'a', body('A', 3)); await C.put(other, 'b', body('B', 1)); await C.put(me, 'c', body('C', 2))
ok('put пишет строку в оглавление', ix().courses.a.count === 3 && ix().courses.a.title === 'A' && ix().courses.a.teacherId === me && ix().courses.b.teacherId === other && ix().courses.a.assigned === 0)

reads = 0
const r1 = await C.listAll(me, { arch: 'skip' })
ok('список из оглавления: 3 курса, чтений ≤ 2 (оглавление + users/{uid} один раз), а не 1 + N', r1.courses.length === 3 && reads <= 2)
reads = 0
const r2 = await C.listAll(me, { arch: 'skip' })
ok('второй раз — ровно одно чтение (архив уже скопирован в оглавление)', reads === 1 && r2.courses.length === 3)
ok('сортировка по updatedAt, у строки есть count и assigned', r2.courses[0].updatedAt! >= r2.courses[2].updatedAt! && r2.courses.every((x: any) => Number.isInteger(x.count) && x.assigned === 0))

// архив: источник — users/{uid}.courseArch, копия — index.arch[uid]
store.set('users/' + me, { courseArch: ['b'] }); store.delete('meta/coursesIndex')
const r3 = await C.listAll(me, { arch: 'skip' }), r4 = await C.listAll(me, { arch: 'only' })
ok('архив из users/{uid} при первом чтении копируется в оглавление', ix().arch[me].join() === 'b')
ok('skip — без архивных, only — только архивные, archived — id архивных', r3.courses.map((x: any) => x.id).sort().join() === 'a,c' && r4.courses.map((x: any) => x.id).join() === 'b' && r3.archived.join() === 'b')
await C.mirrorArch(me, ['a', 'zzz'])
const r5 = await C.listAll(me, { arch: 'skip' })
ok('после mirrorArch: чужой/удалённый id в archived не попадает, курс a ушёл из ряда', r5.archived.join() === 'a' && r5.courses.map((x: any) => x.id).sort().join() === 'b,c')
await C.mirrorArch(me, [])
ok('mine — только свои (teacherId)', (await C.list(me, { mine: true })).map((x: any) => x.id).sort().join() === 'a,c' && (await C.list(other, { mine: true })).map((x: any) => x.id).join() === 'b')

// правки курса обновляют строку
await C.setCover('a', { cover: 't/tg_1/c/a/cover.jpg' })
ok('обложка — в оглавлении', ix().courses.a.cover === 't/tg_1/c/a/cover.jpg' && (await C.list(me)).find((x: any) => x.id === 'a')!.cover === 't/tg_1/c/a/cover.jpg')
await C.setCover('a', { cover: null })
ok('убрали обложку — поля cover в списке нет', !('cover' in (await C.list(me)).find((x: any) => x.id === 'a')!))
const L = makeLearn({ db, FieldValue, get: (id: unknown) => C.get(id), filesOf: (c: any) => C.filesOf(c), tz: 'UTC' } as any)
store.set('students/s1', { name: 'Аня' }); store.set('students/s2', { name: 'Боря' })
await L.assign('a', { studentId: 's1', on: true }); await L.assign('a', { studentId: 's2', on: true }); await L.assign('a', { studentId: 's1', on: true })
ok('назначение: число учеников в оглавлении', ix().courses.a.assigned === 2 && (await C.list(me)).find((x: any) => x.id === 'a')!.assigned === 2)
await L.assign('a', { studentId: 's2', on: false })
ok('снятие назначения — число уменьшилось', ix().courses.a.assigned === 1)
await C.put(other, 'a', { ...body('A2', 5), title: 'Новое имя' })
ok('правка коллеги: название и count обновились, автор, обложка (нет) и число назначенных сохранены', ix().courses.a.title === 'Новое имя' && ix().courses.a.count === 5 && ix().courses.a.teacherId === me && ix().courses.a.assigned === 1)
await C.remove('c')
ok('удаление курса — строка убрана', !('c' in ix().courses) && (await C.list(me)).every((x: any) => x.id !== 'c'))

// самолечение
store.delete('meta/coursesIndex')
ok('нет оглавления — собирается из курсов (с count, assigned, teacherId)', (await C.list(me)).length === 2 && ix().courses.a.assigned === 1 && ix().courses.b.teacherId === other)
store.set('meta/coursesIndex', { courses: { ...ix().courses, ghost: { assigned: 1 } }, arch: { [me]: [] } })
ok('неполная строка (курса нет) — оглавление пересобрано, призрак убран, архив сохранён', (await C.list(me)).length === 2 && !('ghost' in ix().courses) && Array.isArray(ix().arch[me]))
// лимит курсов — по оглавлению
const many: any = { courses: {}, arch: {} }; for (let i = 0; i < 100; i++) many.courses['x' + i] = { title: 'x', count: 0, cover: '', updatedAt: 1, assigned: 0, teacherId: me }
store.set('meta/coursesIndex', many)
let st = 0; try { await C.put(me, 'new1', body('N')) } catch (e: any) { st = e.status }
ok('сотый курс — 413 по оглавлению', st === 413)

console.log(bad ? `\n${bad} failed` : '\nall passed'); if (bad) process.exit(1)
