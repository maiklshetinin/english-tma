// Запуск: npx tsx schedule.test.ts  (без Firebase — база в памяти)
import { store, db, FieldValue } from './fake-db.js'
import { makeStudents } from './students.js'
import type { TokenUser } from './types.js'
import { makeSchedule, weekStartOf, addDays, todayIn } from './schedule.js'
import { cacheStats, dropCache } from './cache.js'

let bad = 0
const ok = (name: string, c: unknown) => { console.log(c ? 'PASS' : 'FAIL', name); if (!c) bad++ }
// Копия уроков в документе недели (schedule/<ws>.lessons) должна совпадать с коллекцией lessons — возвращает недели, где расходится
const EMBF = ['date', 'hour', 'weekStart', 'studentIds', 'trial', 'color', 'done', 'prices', 'names', 'canceled', 'minute', 'note']
const drift = () => {
  const out: string[] = [], sortd = (o: Record<string, any>) => JSON.stringify(Object.keys(o).sort().map((id) => [id, Object.entries(o[id]).sort()]))
  for (const [k, w] of store.entries()) {
    if (!k.startsWith('schedule/') || !w.lessons) continue
    const ws = k.slice(9), want: Record<string, any> = {}
    for (const [lk, l] of store.entries()) if (lk.startsWith('lessons/') && l.weekStart === ws) want[lk.slice(8)] = Object.fromEntries(EMBF.filter((f) => l[f] !== undefined && l[f] !== null).map((f) => [f, l[f]]))
    if (sortd(w.lessons) !== sortd(want)) out.push(ws)
  }
  return out
}
const code = async (p: Promise<unknown>) => { try { await p; return 200 } catch (e: any) { return e.status ?? 500 } }

// Сегодня — воскресенье 25.10.2026 (Варшава), поэтому текущая неделя = 19–25 окт, следующая = 26 окт – 1 ноя
let clock = new Date('2026-10-25T12:00:00Z')
const S = makeSchedule({ db, FieldValue, tz: 'Europe/Warsaw', now: () => clock })
const ST = makeStudents({ db, FieldValue })
const teacher: TokenUser = { uid: 'tg:1', role: 'teacher' }
const A = '2026-10-21', B = '2026-10-27', FAR = '2026-11-03'      // ср текущей, вт следующей, вторник через неделю

// --- даты ---
ok('понедельник недели: вс 25.10 → 19.10', weekStartOf('2026-10-25') === '2026-10-19' && weekStartOf('2026-10-19') === '2026-10-19')
ok('addDays через границу месяца', addDays('2026-10-30', 3) === '2026-11-02')
ok('часовой пояс: 23:30 UTC в вс уже понедельник в Варшаве', todayIn('Europe/Warsaw', new Date('2026-10-25T23:30:00Z')) === '2026-10-26')

const masha = await ST.create({ name: 'Маша', level: 'A2' }, 'tg:1')
const petya = await ST.create({ name: 'Петя', level: 'B1' }, 'tg:1')
const olya = await ST.create({ name: 'Оля', level: 'B1' }, 'tg:1')

// --- обе недели создаются в базе сразу ---
let v = await S.list(teacher)
ok('пустые недели в базе не создаются (неделя появляется с первым уроком)', v.current.weekStart === '2026-10-19' && v.next.weekStart === '2026-10-26'
  && !store.has('schedule/2026-10-19') && !store.has('schedule/2026-10-26'))
ok('уроков пока нет', !v.current.lessons.length && !v.next.lessons.length)

// --- создание: ученик попал в слот → появилась сущность урока ---
ok('мусорные данные → 400', (await code(S.create({ studentId: masha.id, date: '2026-13-40', hour: 9 }, 'tg:1'))) === 400
  && (await code(S.create({ studentId: masha.id, date: A, hour: 7 }, 'tg:1'))) === 400
  && (await code(S.create({ studentId: masha.id, date: A, hour: 9.5 }, 'tg:1'))) === 400
  && (await code(S.create({ date: A, hour: 9 }, 'tg:1'))) === 400
  && (await code(S.create({ studentId: '../x', date: A, hour: 9 }, 'tg:1'))) === 400)
ok('дальше ±2 лет → 400', (await code(S.create({ studentId: masha.id, date: '2029-01-01', hour: 9 }, 'tg:1'))) === 400
  && (await code(S.create({ studentId: masha.id, date: '2024-06-03', hour: 9 }, 'tg:1'))) === 400)
ok('несуществующий ученик → 404', (await code(S.create({ studentId: 'nope', date: A, hour: 9 }, 'tg:1'))) === 404)
const l1 = await S.create({ studentId: masha.id, date: A, hour: 9 }, 'tg:1')
ok('урок создан: сущность в lessons, id слота записан в неделю', store.get(`lessons/${l1.id}`).studentIds[0] === masha.id
  && store.get(`lessons/${l1.id}`).weekStart === '2026-10-19' && store.get('schedule/2026-10-19').slots['2026-10-21_09'] === l1.id)
ok('служебных полей в ответе нет', !('createdBy' in l1) && !('weekStart' in l1))
ok('занятый слот → 409, второй урок не создан', (await code(S.create({ studentId: petya.id, date: A, hour: 9 }, 'tg:1'))) === 409
  && [...store.keys()].filter(k => k.startsWith('lessons/')).length === 1)
const l2 = await S.create({ studentId: petya.id, date: B, hour: 18 }, 'tg:1')
ok('следующая неделя пишется в свой документ', store.get('schedule/2026-10-26').slots['2026-10-27_18'] === l2.id)

// --- группа: несколько учеников в одном уроке ---
const g = await S.create({ studentIds: [masha.id, petya.id, masha.id], date: A, hour: 12 }, 'tg:1')
ok('групповой урок: ученики без дублей', g.studentIds.length === 2)
ok('группа с архивным/чужим учеником → 404', (await code(S.create({ studentIds: [masha.id, 'nope'], date: A, hour: 13 }, 'tg:1'))) === 404)

v = await S.list(teacher)
ok('список: уроки по неделям, по времени', v.current.lessons.map(l => l.id).join() === [l1.id, g.id].join() && v.next.lessons.length === 1)

// --- перенос ---
ok('перенос в занятый слот → 409', (await code(S.move(l1.id, { date: A, hour: 12 }))) === 409)
ok('перенос несуществующего → 404', (await code(S.move('nope', { date: A, hour: 10 }))) === 404)
ok('перенос дальше ±2 лет → 400', (await code(S.move(l1.id, { date: '2029-03-06', hour: 10 }))) === 400)
await S.move(l1.id, { date: A, hour: 9 })
ok('перенос в тот же слот ничего не ломает', store.get('schedule/2026-10-19').slots['2026-10-21_09'] === l1.id)
const m = await S.move(l1.id, { date: B, hour: 10 })
ok('перенос на другую неделю: старый слот свободен, новый занят, урок обновлён', m.date === B && !('2026-10-21_09' in store.get('schedule/2026-10-19').slots)
  && store.get('schedule/2026-10-26').slots['2026-10-27_10'] === l1.id && store.get(`lessons/${l1.id}`).weekStart === '2026-10-26')

// --- обмен ---
await S.swap(l1.id, l2.id)
ok('обмен: уроки поменялись слотами, в неделях всё сходится', store.get(`lessons/${l1.id}`).hour === 18 && store.get(`lessons/${l2.id}`).hour === 10
  && store.get('schedule/2026-10-26').slots['2026-10-27_18'] === l1.id && store.get('schedule/2026-10-26').slots['2026-10-27_10'] === l2.id)
await S.swap(l1.id, g.id)
ok('обмен между неделями', store.get(`lessons/${l1.id}`).weekStart === '2026-10-19' && store.get(`lessons/${g.id}`).weekStart === '2026-10-26'
  && store.get('schedule/2026-10-19').slots['2026-10-21_12'] === l1.id && store.get('schedule/2026-10-26').slots['2026-10-27_18'] === g.id)
ok('обмен урока с самим собой → 400, с чужим id → 404', (await code(S.swap(l1.id, l1.id))) === 400 && (await code(S.swap(l1.id, 'nope'))) === 404)

// --- удаление ---
await S.remove(l2.id)
ok('удаление: урока нет, слот свободен', !store.has(`lessons/${l2.id}`) && !('2026-10-27_10' in store.get('schedule/2026-10-26').slots))
ok('повторное удаление → 404', (await code(S.remove(l2.id))) === 404)
const again = await S.create({ studentId: petya.id, date: B, hour: 10 }, 'tg:1')
ok('освободившийся слот можно занять снова', !!again.id)

// --- ученик видит только своё ---
store.set(`students/${masha.id}`, { ...store.get(`students/${masha.id}`), tgId: 10, status: 'active' })
const mUser: TokenUser = { uid: 'tg:10', role: 'student', studentId: masha.id }
v = await S.list(mUser)
const mine = [...v.current.lessons, ...v.next.lessons]
ok('ученик видит только уроки со своим участием', mine.length === 2 && mine.every(l => l.studentIds.length === 1 && l.studentIds[0] === masha.id))
ok('ученик с чужим studentId / без роли ничего не видит', ![...(await S.list({ uid: 'tg:10', role: 'student', studentId: petya.id })).current.lessons].length
  && ![...(await S.list({ uid: 'tg:99' })).next.lessons].length)

// --- архив: ученик уходит из уроков, пустой урок удаляется ---
await ST.archive(petya.id); await S.dropStudent(petya.id)
ok('архив: одиночный урок ученика удалён вместе со слотом', !store.has(`lessons/${again.id}`) && !('2026-10-27_10' in store.get('schedule/2026-10-26').slots))
ok('архив: из группы ученик убран, урок остался', JSON.stringify(store.get(`lessons/${g.id}`).studentIds) === JSON.stringify([masha.id]))
ok('архивного ученика нельзя поставить в расписание', (await code(S.create({ studentId: petya.id, date: A, hour: 15 }, 'tg:1'))) === 404)
store.set(`students/${masha.id}`, { ...store.get(`students/${masha.id}`), archived: true })
ok('архивный ученик расписание не читает', ![...(await S.list(mUser)).current.lessons, ...(await S.list(mUser)).next.lessons].length)
store.set(`students/${masha.id}`, { ...store.get(`students/${masha.id}`), archived: false })      // вернули флаг (дальше Маша нужна активной; самоочистка убрала бы её из уроков)

// --- «урок проведён»: статус и зафиксированная цена ---
const kat = await ST.create({ name: 'Катя', price: 100 }, 'tg:1'), lev = await ST.create({ name: 'Лев', price: 80 }, 'tg:1')
const D1 = '2026-10-30'
const dl = await S.create({ studentId: kat.id, date: D1, hour: 8 }, 'tg:1')
const dg = await S.create({ studentIds: [kat.id, lev.id], date: D1, hour: 22 }, 'tg:1')
const find = async (u: TokenUser, id: string) => [...(await S.list(u)).current.lessons, ...(await S.list(u)).next.lessons].find(l => l.id === id)
ok('новый урок: не проведён, цен нет', dl.done === false && !('prices' in dl))
const dd = await S.setDone(dl.id, { done: true })
ok('отметка: done и цена ученика зафиксирована', dd.done === true && dd.prices?.[kat.id] === 100 && store.get(`lessons/${dl.id}`).done === true && store.get(`lessons/${dl.id}`).prices[kat.id] === 100)
// цена ученика потом меняется задним числом — у проведённого урока она остаётся прежней
store.set(`students/${kat.id}`, { ...store.get(`students/${kat.id}`), price: 999, priceHistory: [{ from: '', price: 999 }] })
ok('после смены цены проведённый урок остался по зафиксированной цене', (await find(teacher, dl.id))?.prices?.[kat.id] === 100)
ok('повторная отметка ничего не пересчитывает', (await S.setDone(dl.id, { done: true })).prices?.[kat.id] === 100)
ok('проведённый урок нельзя перенести, поменять, удалить → 409', (await code(S.move(dl.id, { date: D1, hour: 9 }))) === 409 && (await code(S.swap(dl.id, dg.id))) === 409 && (await code(S.swap(dg.id, dl.id))) === 409 && (await code(S.remove(dl.id))) === 409 && store.has(`lessons/${dl.id}`))
const dg2 = await S.setDone(dg.id, { done: true })
ok('групповой урок: цена у каждого ученика своя (по истории на время урока)', dg2.prices?.[lev.id] === 80 && dg2.prices?.[kat.id] === 999)
store.set(`students/${kat.id}`, { ...store.get(`students/${kat.id}`), tgId: 21, status: 'active' })
const kUser: TokenUser = { uid: 'tg:21', role: 'student', studentId: kat.id }
const kDone = await find(kUser, dg.id)
ok('ученик видит статус «проведён» и только свою цену', kDone?.done === true && JSON.stringify(kDone.prices) === JSON.stringify({ [kat.id]: 999 }) && kDone.studentIds.length === 1)
ok('ученик видит и свой первый урок проведённым', (await find(kUser, dl.id))?.done === true)
const un = await S.setDone(dl.id, { done: false })
ok('снять отметку: done=false, цен нет, у ученика статус вернулся', un.done === false && !('prices' in un) && (await find(kUser, dl.id))?.done === false)
ok('после снятия отметки урок снова можно перенести', (await S.move(dl.id, { date: D1, hour: 9 })).hour === 9)
ok('setDone: не boolean → 400, мусорный id → 400, нет урока → 404', (await code(S.setDone(dl.id, { done: 'yes' as any }))) === 400 && (await code(S.setDone(dl.id, undefined))) === 400 && (await code(S.setDone('../x', { done: true }))) === 400 && (await code(S.setDone('nope', { done: true }))) === 404)

// --- состав урока: добавить / убрать учеников (группа) ---
const zoe = await ST.create({ name: 'Зоя', price: 50 }, 'tg:1')
const sl = await S.create({ studentId: lev.id, date: D1, hour: 14 }, 'tg:1')
const sg = await S.setStudents(sl.id, { studentIds: [lev.id, zoe.id, zoe.id] })
ok('состав: ученик добавлен, дубли убраны, урок в том же слоте', JSON.stringify(sg.studentIds) === JSON.stringify([lev.id, zoe.id])
  && JSON.stringify(store.get(`lessons/${sl.id}`).studentIds) === JSON.stringify([lev.id, zoe.id]) && sg.hour === 14 && store.get('schedule/2026-10-26').slots['2026-10-30_14'] === sl.id)
const sr = await S.setStudents(sl.id, { studentIds: [zoe.id] })
ok('состав: ученик убран, урок остался', JSON.stringify(sr.studentIds) === JSON.stringify([zoe.id]) && store.has(`lessons/${sl.id}`))
ok('состав: пусто / больше 12 / мусор → 400', (await code(S.setStudents(sl.id, { studentIds: [] }))) === 400 && (await code(S.setStudents(sl.id, undefined))) === 400
  && (await code(S.setStudents(sl.id, { studentIds: Array.from({ length: 13 }, (_, i) => `x${i}`) }))) === 400 && (await code(S.setStudents(sl.id, { studentIds: ['../x'] }))) === 400)
ok('состав: архивный / несуществующий ученик → 404, нет урока → 404', (await code(S.setStudents(sl.id, { studentIds: [zoe.id, petya.id] }))) === 404
  && (await code(S.setStudents(sl.id, { studentIds: ['nope'] }))) === 404 && (await code(S.setStudents('nope', { studentIds: [zoe.id] }))) === 404)
await S.setStudents(sl.id, { studentIds: [lev.id, zoe.id] })
const sd = await S.setDone(sl.id, { done: true })
ok('группа после правки: при отметке цена фиксируется у каждого', sd.prices?.[lev.id] === 80 && sd.prices?.[zoe.id] === 50)
ok('проведённый урок: состав не меняется → 409', (await code(S.setStudents(sl.id, { studentIds: [zoe.id] }))) === 409 && store.get(`lessons/${sl.id}`).studentIds.length === 2)

// --- самоочистка: ученика удалили из базы вручную / архивировали флагом — его непроведённые уроки чистятся при чтении расписания ---
const extStudents = () => { store.delete('studentsView/all'); dropCache(db, 'students:') }          // правка учеников мимо сервера (консоль Firebase): копию списка сбрасываем руками
const h1 = await ST.create({ name: 'Гоша' }, 'tg:1'), h2 = await ST.create({ name: 'Даня' }, 'tg:1')
const solo = await S.create({ studentId: h1.id, date: D1, hour: 16 }, 'tg:1')
const pair = await S.create({ studentIds: [h1.id, h2.id], date: D1, hour: 17 }, 'tg:1')
const kept = await S.create({ studentId: h1.id, date: D1, hour: 18 }, 'tg:1'); await S.setDone(kept.id, { done: true })
store.delete(`students/${h1.id}`); extStudents()                                    // как удаление в консоли Firebase
v = await S.list(teacher)
const all = [...v.current.lessons, ...v.next.lessons]
ok('самоочистка: одиночный урок «сироты» удалён, слот свободен', !store.has(`lessons/${solo.id}`) && !('2026-10-30_16' in store.get('schedule/2026-10-26').slots) && !all.some(l => l.id === solo.id))
ok('самоочистка: из группы «сирота» убран, урок остался', JSON.stringify(store.get(`lessons/${pair.id}`).studentIds) === JSON.stringify([h2.id]))
ok('самоочистка: проведённый урок не тронут (история)', JSON.stringify(store.get(`lessons/${kept.id}`).studentIds) === JSON.stringify([h1.id]))
ok('самоочистка: повторно ничего не меняет', (await S.heal()) === 0)
ok('копия недели сходится с уроками после правок и самоочистки', drift().length === 0)

// --- удалить навсегда: уроки (прошлые недели тоже) ---
const p1 = await ST.create({ name: 'Рома', price: 70 }, 'tg:1'), p2 = await ST.create({ name: 'Тая', price: 60 }, 'tg:1')
const pDone = await S.create({ studentIds: [p1.id, p2.id], date: D1, hour: 19 }, 'tg:1'); await S.setDone(pDone.id, { done: true })
const pSolo = await S.create({ studentId: p1.id, date: D1, hour: 20 }, 'tg:1')
const pGroup = await S.create({ studentIds: [p1.id, p2.id], date: D1, hour: 21 }, 'tg:1')
store.set('lessons/old', { date: '2026-10-14', hour: 9, weekStart: '2026-10-12', studentIds: [p1.id], done: true, prices: { [p1.id]: 70 }, createdBy: 'tg:1', createdAt: {} })   // давняя неделя
await S.purgeStudent(p1.id, 'Рома')
ok('удаление: проведённый урок остался с ценой и именем удалённого', store.get(`lessons/${pDone.id}`).studentIds.includes(p1.id) && store.get(`lessons/${pDone.id}`).prices[p1.id] === 70 && store.get(`lessons/${pDone.id}`).names[p1.id] === 'Рома')
ok('удаление: давний проведённый урок тоже получил имя', store.get('lessons/old').names[p1.id] === 'Рома')
ok('удаление: одиночный будущий урок удалён со слотом, из группы — убран', !store.has(`lessons/${pSolo.id}`) && !('2026-10-30_20' in store.get('schedule/2026-10-26').slots)
  && JSON.stringify(store.get(`lessons/${pGroup.id}`).studentIds) === JSON.stringify([p2.id]))
const named = (await find(teacher, pDone.id))!
ok('урок с удалённым навсегда: отметку «проведён» не снять → 409', (await code(S.setDone(pDone.id, { done: false }))) === 409 && store.get(`lessons/${pDone.id}`).done === true)
ok('преподаватель видит имя удалённого в уроке', named.names?.[p1.id] === 'Рома')

// --- «отменил ученик»: без оплаты, урок остаётся в слоте ---
const c1 = await ST.create({ name: 'Ира', price: 100 }, 'tg:1'), c2 = await ST.create({ name: 'Юра', price: 60 }, 'tg:1')
const cl = await S.create({ studentIds: [c1.id, c2.id], date: D1, hour: 10 }, 'tg:1')
const cx = await S.setCanceled(cl.id, { studentId: c1.id, canceled: true })
ok('отмена: отмечен один ученик группы, урок в слоте', !!cx.canceled?.[c1.id] && !cx.canceled?.[c2.id] && store.get('schedule/2026-10-26').slots['2026-10-30_10'] === cl.id)
ok('отмена: мусор → 400, ученик не из урока → 404, нет урока → 404', (await code(S.setCanceled(cl.id, { studentId: c1.id, canceled: 'y' as any }))) === 400
  && (await code(S.setCanceled(cl.id, { studentId: '../x', canceled: true }))) === 400 && (await code(S.setCanceled(cl.id, { studentId: zoe.id, canceled: true }))) === 404
  && (await code(S.setCanceled('nope', { studentId: c1.id, canceled: true }))) === 404)
const cd = await S.setDone(cl.id, { done: true })
ok('проведён: отменивший не платит — его цены в уроке нет', cd.prices?.[c2.id] === 60 && !(c1.id in (cd.prices ?? {})))
ok('проведённый урок: отмену не поменять → 409', (await code(S.setCanceled(cl.id, { studentId: c2.id, canceled: true }))) === 409)
await S.setDone(cl.id, { done: false })
await S.setCanceled(cl.id, { studentId: c2.id, canceled: true })
ok('отменили все: «проведён» нельзя → 409', (await code(S.setDone(cl.id, { done: true }))) === 409)
const back = await S.setCanceled(cl.id, { studentId: c1.id, canceled: false })
ok('вернуть: отметка снята', !back.canceled?.[c1.id] && !!back.canceled?.[c2.id])
await S.setStudents(cl.id, { studentIds: [c1.id] })
ok('убрали ученика из урока — его отметка «отменил» тоже ушла', !store.get(`lessons/${cl.id}`).canceled[c2.id])
await S.setCanceled(cl.id, { studentId: c1.id, canceled: true })
store.set(`students/${c1.id}`, { ...store.get(`students/${c1.id}`), tgId: 31, status: 'active' })
const cMine = await find({ uid: 'tg:31', role: 'student', studentId: c1.id }, cl.id)
ok('ученик видит свою отмену', !!cMine?.canceled?.[c1.id])

// --- архивация не трогает проведённые уроки (деньги остаются) ---
const a1 = await ST.create({ name: 'Ася', price: 90 }, 'tg:1'), a2 = await ST.create({ name: 'Боря', price: 40 }, 'tg:1')
const aSoloDone = await S.create({ studentId: a1.id, date: D1, hour: 11 }, 'tg:1'); await S.setDone(aSoloDone.id, { done: true })
const aGroupDone = await S.create({ studentIds: [a1.id, a2.id], date: D1, hour: 12 }, 'tg:1'); await S.setDone(aGroupDone.id, { done: true })
const aPlanned = await S.create({ studentId: a1.id, date: D1, hour: 13 }, 'tg:1')
await ST.archive(a1.id); await S.dropStudent(a1.id)
ok('архив: проведённый одиночный урок остался с ценой', store.has(`lessons/${aSoloDone.id}`) && store.get(`lessons/${aSoloDone.id}`).prices[a1.id] === 90 && store.get('schedule/2026-10-26').slots['2026-10-30_11'] === aSoloDone.id)
ok('архив: в проведённой группе ученик остался', JSON.stringify(store.get(`lessons/${aGroupDone.id}`).studentIds) === JSON.stringify([a1.id, a2.id]))
ok('архив: запланированный урок удалён', !store.has(`lessons/${aPlanned.id}`))
ok('архив: у проведённого урока с архивным отметку не снять → 409', (await code(S.setDone(aSoloDone.id, { done: false }))) === 409 && store.get(`lessons/${aSoloDone.id}`).done === true)
await S.list(teacher)
ok('самоочистка тоже не трогает проведённые уроки архивного', store.has(`lessons/${aSoloDone.id}`) && store.get(`lessons/${aGroupDone.id}`).studentIds.includes(a1.id))

// --- начало внутри часа и заметка ---
const n1 = await ST.create({ name: 'Нина' }, 'tg:1')
const N1 = '2026-10-31'
const nl = await S.create({ studentId: n1.id, date: N1, hour: 14, minute: 30 }, 'tg:1')
ok('создание с минутой: 14:30', nl.minute === 30 && store.get(`lessons/${nl.id}`).minute === 30)
const nd = await S.setDetails(nl.id, { minute: 15, note: '  принести учебник  ' })
ok('детали: минута и заметка (обрезана по краям)', nd.minute === 15 && nd.note === 'принести учебник')
ok('детали: минута не из 0/15/30/45 → 400, пусто → 400, нет урока → 404', (await code(S.setDetails(nl.id, { minute: 20 }))) === 400 && (await code(S.setDetails(nl.id, {}))) === 400 && (await code(S.setDetails('nope', { minute: 0 }))) === 404)
ok('детали: заметка ограничена 300 символами', (await S.setDetails(nl.id, { note: 'x'.repeat(500) })).note!.length === 300)
ok('минута ноль и пустая заметка не отдаются', !('minute' in (await S.setDetails(nl.id, { minute: 0, note: '' }))))
await S.setDetails(nl.id, { minute: 30, note: 'секрет' })
const moved = await S.move(nl.id, { date: N1, hour: 15 })
ok('перенос сохраняет минуту и заметку', moved.minute === 30 && moved.note === 'секрет')
store.set(`students/${n1.id}`, { ...store.get(`students/${n1.id}`), tgId: 41, status: 'active' })
const nMine = await find({ uid: 'tg:41', role: 'student', studentId: n1.id }, nl.id)
ok('ученик видит время 15:30, но не заметку', nMine?.minute === 30 && !nMine?.note)

// --- история уроков (календарь по месяцам) ---
const h3 = await ST.create({ name: 'Глеб', price: 70 }, 'tg:1'), h4 = await ST.create({ name: 'Дина' }, 'tg:1')
store.set('lessons/past1', { date: '2026-09-15', hour: 10, weekStart: '2026-09-14', studentIds: [h3.id, h4.id], done: true, prices: { [h3.id]: 70, [h4.id]: 50 }, note: 'секрет', createdBy: 'tg:1', createdAt: {} })
const hl = await S.create({ studentId: h3.id, date: '2026-10-31', hour: 18 }, 'tg:1')
store.set(`students/${h3.id}`, { ...store.get(`students/${h3.id}`), tgId: 51, status: 'active' })
const gUser: TokenUser = { uid: 'tg:51', role: 'student', studentId: h3.id }
const hist = await S.history(gUser)
ok('история: прошлые месяцы и текущие уроки, по времени', hist.map(l => l.id).join() === ['past1', hl.id].join())
ok('история ученика: только он сам, своя цена, без заметки', JSON.stringify(hist[0].studentIds) === JSON.stringify([h3.id]) && JSON.stringify(hist[0].prices) === JSON.stringify({ [h3.id]: 70 }) && !hist[0].note)
ok('история: чужой studentId / без роли — пусто', !(await S.history({ uid: 'tg:99', role: 'student', studentId: h3.id })).length && !(await S.history({ uid: 'tg:99' })).length)
const tHist = await S.history(teacher, h4.id)
ok('история у преподавателя: по ?studentId, со всеми учениками и заметкой', tHist.length === 1 && tHist[0].studentIds.length === 2 && tHist[0].note === 'секрет')
const rg = await S.range('2026-01-01', '2026-12-31')
ok('уроки за период: все ученики, по времени, в пределах дат', rg.length > 0 && rg.every(l => l.date >= '2026-01-01' && l.date <= '2026-12-31') && rg.every((l, i) => !i || rg[i - 1].date <= l.date))
ok('период: кривые даты и больше 400 дней — 400', (await code(S.range('2026-1-1', '2026-02-01'))) === 400 && (await code(S.range('2025-01-01', '2026-12-31'))) === 400 && (await code(S.range('2026-03-01', '2026-02-01'))) === 400)
ok('история у преподавателя без studentId → 400', (await code(S.history(teacher, undefined))) === 400)

// --- смена недели: в понедельник «следующая» становится «текущей», старая неделя остаётся в базе ---
clock = new Date('2026-10-25T23:30:00Z')                   // уже понедельник 26.10 по Варшаве
v = await S.list(teacher)
ok('в понедельник окно сдвинулось: текущая 26.10, следующая 02.11; прошлая неделя с уроками осталась в базе, пустая следующая не создана', v.current.weekStart === '2026-10-26' && v.next.weekStart === '2026-11-02'
  && store.has('schedule/2026-10-19') && !store.has('schedule/2026-11-02') && v.current.lessons.some(l => l.id === g.id))

// --- любые недели: вперёд сколько угодно, неделя в базе — только с уроками ---
const far = await S.create({ studentId: masha.id, date: '2027-03-10', hour: 11 }, 'tg:1')
ok('урок через несколько месяцев: неделя появилась в базе', store.has('schedule/2027-03-08') && store.get('schedule/2027-03-08').slots['2027-03-10_11'] === far.id)
ok('список недель в базе — по возрастанию, с новой неделей', (await S.weeksList()).at(-1) === '2027-03-08' && JSON.stringify(await S.weeksList()) === JSON.stringify([...(await S.weeksList())].sort()))
const wk = await S.week('2027-03-08')
ok('неделя целиком по понедельнику', wk.weekStart === '2027-03-08' && wk.lessons.length === 1 && wk.lessons[0].id === far.id)
ok('неделя: не понедельник / мусор → 400', (await code(S.week('2027-03-10'))) === 400 && (await code(S.week('x'))) === 400)
await S.remove(far.id)
ok('убрали последний урок недели — недели нет в базе и в списке', !store.has('schedule/2027-03-08') && !(await S.weeksList()).includes('2027-03-08'))
const mv = await S.create({ studentId: masha.id, date: '2027-04-07', hour: 9 }, 'tg:1')
await S.move(mv.id, { date: '2027-04-14', hour: 9 })
ok('перенос в другую неделю: старая пустая неделя удалена, новая появилась', !store.has('schedule/2027-04-05') && store.has('schedule/2027-04-12'))
// Правка базы мимо сервера (как в консоли Firebase): снимки закрытых месяцев и кэш недель надо сбросить руками
const external = () => { for (const k of [...store.keys()]) if (k.startsWith('lessonMonths/')) store.delete(k); dropCache(db, 'mon:', 'w:', 'hist:') }
// --- доход по ученикам: только проведённые уроки по зафиксированной цене, отменившие не считаются; запас сбрасывается ---
external()
store.set('lessons/e1', { date: '2026-09-02', hour: 9, weekStart: '2026-08-31', studentIds: ['e1', 'e2'], done: true, prices: { e1: 1000, e2: 700 }, canceled: { e2: 'x' } })
store.set('lessons/e2', { date: '2026-10-05', hour: 9, weekStart: '2026-10-05', studentIds: ['e1'], done: true, prices: { e1: 1200 } })
store.set('lessons/e3', { date: '2026-10-06', hour: 9, weekStart: '2026-10-05', studentIds: ['e1'], done: false })
S.dropEarnings()
let earn = await S.earnings()
ok('доход: по месяцам, без отменивших и непроведённых', earn.e1?.['2026-09'] === 1000 && earn.e1?.['2026-10'] === 1200 && !earn.e2)
store.set('lessons/e4', { date: '2026-10-07', hour: 9, weekStart: '2026-10-05', studentIds: ['e1'], done: true, prices: { e1: 500 } })
ok('доход: до сброса — из запаса', (await S.earnings()).e1['2026-10'] === 1200)
S.dropEarnings(); dropCache(db, 'w:')          // урок добавлен в базу мимо сервера — кэш недели тоже сбросим
ok('доход: после сброса — пересчитан', (await S.earnings()).e1['2026-10'] === 1700)
// --- пробный урок — стикер без учеников ---
const tr = await S.create({ trial: true, date: '2027-05-05', hour: 11, note: '  Аня, из Instagram  ' }, 'tg:1')
ok('пробный урок: без учеников, с текстом', tr.trial === true && tr.studentIds.length === 0 && tr.note === 'Аня, из Instagram')
ok('пробный урок занимает слот', (await code(S.create({ studentId: masha.id, date: '2027-05-05', hour: 11 }, 'tg:1'))) === 409)
ok('без trial пустой урок по-прежнему 400', (await code(S.create({ date: '2027-05-05', hour: 12 }, 'tg:1'))) === 400)
ok('пробный урок в неделе — у преподавателя', (await S.week('2027-05-03')).lessons.some(l => l.id === tr.id && l.trial))
ok('текст стикера правится как заметка', (await S.setDetails(tr.id, { note: 'Аня, B1' })).note === 'Аня, B1')
ok('цвет стикера меняется', (await S.setDetails(tr.id, { color: 'pink' })).color === 'pink' && (store.get('lessons/' + tr.id) as any).color === 'pink')
ok('чужой цвет → 400', (await code(S.setDetails(tr.id, { color: 'black' as any }))) === 400)
ok('стикер создаётся сразу с цветом', (await S.create({ trial: true, date: '2027-05-05', hour: 15, color: 'green' }, 'tg:1')).color === 'green')
const tr2 = await S.create({ trial: true, date: '2027-05-05', hour: 13 }, 'tg:1')
ok('пробный урок без учеников и бесплатный: состав не меняется → 409', (await code(S.setStudents(tr2.id, { studentIds: [masha.id] }))) === 409
  && (store.get('lessons/' + tr2.id) as any).studentIds.length === 0)
await S.remove(tr.id)
ok('пробный урок убирается', !store.has('lessons/' + tr.id))
await S.remove(tr2.id)
// --- снимки закрытых месяцев (07.12.2026): lessonMonths/<ГГГГ-ММ> ---
{
  const snapKeys = () => [...store.keys()].filter((k) => k.startsWith('lessonMonths/')).sort()
  const J = (x: unknown) => JSON.stringify(x)
  external()
  store.set('lessons/m1', { date: '2026-09-02', hour: 9, weekStart: '2026-08-31', studentIds: ['x1'], done: true, prices: { x1: 100 } })
  store.set('lessons/m2', { date: '2026-09-30', hour: 10, weekStart: '2026-09-28', studentIds: ['x1', 'x2'], done: false })
  store.set('lessons/m3', { date: '2026-08-10', hour: 9, weekStart: '2026-08-10', studentIds: ['x1'], done: true, prices: { x1: 80 }, note: 'n' })
  const r1 = await S.range('2026-08-01', '2026-09-30')
  ok('снимки: период в закрытых месяцах — все уроки по времени, снимки сохранены', ['m1', 'm2', 'm3'].every((id) => r1.some((l) => l.id === id)) && r1.every((l, i) => !i || byTimeOk(r1[i - 1], l))
    && snapKeys().includes('lessonMonths/2026-08') && snapKeys().includes('lessonMonths/2026-09'))
  ok('снимки: в снимке то же, что отдаёт range (заметка, цены)', (store.get('lessonMonths/2026-08').lessons as any[]).some((l) => l.id === 'm3' && l.note === 'n' && l.prices.x1 === 80))
  { dropCache(db, 'mon:'); const r0 = cacheStats.reads, again = await S.range('2026-08-01', '2026-09-30'), r1n = cacheStats.reads
    ok('снимки: два закрытых месяца — два чтения (по документу на месяц), результат тот же', r1n - r0 === 2 && J(again) === J(r1))
    await S.range('2026-08-01', '2026-09-30')
    ok('снимки: повтор — из памяти, 0 чтений', cacheStats.reads === r1n) }
  { const had = snapKeys().join()
    await S.setDetails('e2', { note: 'октябрь' })
    ok('снимки: правка урока в текущем месяце снимки не трогает', snapKeys().join() === had) }
  await S.setDetails('m2', { note: 'новая' })
  ok('снимки: правка урока в закрытом месяце — снимок этого месяца удалён, соседний цел', !store.has('lessonMonths/2026-09') && store.has('lessonMonths/2026-08'))
  ok('снимки: после правки в ответе новое, снимок построен заново', (await S.range('2026-09-01', '2026-09-30')).find((l) => l.id === 'm2')?.note === 'новая' && store.has('lessonMonths/2026-09'))
  external(); await S.range('2026-01-01', '2026-02-28')
  ok('снимки: пустой месяц снимком не сохраняется', !store.has('lessonMonths/2026-01') && !store.has('lessonMonths/2026-02'))
  // период через границу: прошлое — снимки, текущий и будущие — из недель, ничего не потеряно и не задвоено
  external()
  { const rg2 = await S.range('2026-01-01', '2026-12-31'), want = [...store.entries()].filter(([k, v]) => k.startsWith('lessons/') && v.date >= '2026-01-01' && v.date <= '2026-12-31').map(([k]) => k.slice(8)).sort()
    ok('снимки: период через границу месяцев — те же уроки, что лежат в базе, без повторов', J(rg2.map((l) => l.id).sort()) === J(want)) }
  // доход: из снимков и текущего месяца, как раньше по всем проведённым урокам
  { external(); S.dropEarnings()
    const e = await S.earnings(), want: Record<string, Record<string, number>> = {}
    for (const [k, x] of store.entries()) if (k.startsWith('lessons/') && x.done === true && x.date.slice(0, 7) <= '2026-10') for (const [sid, p] of Object.entries(x.prices ?? {}) as [string, number][]) { if (x.canceled?.[sid] || !(p > 0)) continue; ((want[sid] ??= {})[x.date.slice(0, 7)] = (want[sid][x.date.slice(0, 7)] ?? 0) + p) }
    const sortd = (o: Record<string, Record<string, number>>) => Object.fromEntries(Object.entries(o).sort().map(([k, v]) => [k, Object.fromEntries(Object.entries(v).sort())]))
    ok('доход из снимков и текущего месяца = по всем проведённым урокам', J(sortd(e)) === J(sortd(want)) && e.x1['2026-08'] === 80 && e.x1['2026-09'] === 100) }
  // отметили проведённым урок закрытого месяца — доход и снимок обновились
  store.set('lessons/m5', { date: '2026-09-20', hour: 9, weekStart: '2026-09-14', studentIds: [masha.id], done: false })
  external(); await S.range('2026-09-01', '2026-09-30')
  await S.setDone('m5', { done: true })
  ok('снимки: отметка «проведён» в закрытом месяце — снимок сброшен, в ответе урок проведён', !store.has('lessonMonths/2026-09') && (await S.range('2026-09-01', '2026-09-30')).find((l) => l.id === 'm5')?.done === true)
}
function byTimeOk(a: { date: string; hour: number }, b: { date: string; hour: number }) { return a.date < b.date || (a.date === b.date && a.hour <= b.hour) }
// --- копия уроков недели внутри документа недели (07.12.2026): schedule/<ws>.lessons ---
{
  external()
  const WS = '2026-11-16', WS2 = '2026-11-23', WS3 = '2026-11-30', J = JSON.stringify
  const c1 = await S.create({ studentId: masha.id, date: '2026-11-17', hour: 9 }, 'tg:1')
  const c2 = await S.create({ studentIds: [masha.id, olya.id], date: '2026-11-18', hour: 10 }, 'tg:1')
  const c3 = await S.create({ trial: true, note: 'стикер', date: '2026-11-19', hour: 11 }, 'tg:1')
  ok('копия: новая неделя без копии, пока её не читали', !('lessons' in store.get('schedule/' + WS)))
  dropCache(db, 'w:')
  { const r0 = cacheStats.reads, wk = await S.week(WS)
    ok('копия: первое чтение собирает неделю из уроков и сохраняет (1 документ недели + 3 урока)', wk.lessons.length === 3 && !!store.get('schedule/' + WS).lessons && cacheStats.reads - r0 === 4 && drift().length === 0) }
  dropCache(db, 'w:')
  { const r0 = cacheStats.reads, wk = await S.week(WS)
    ok('копия: дальше неделя читается одним документом, а не уроками', wk.lessons.length === 3 && cacheStats.reads - r0 === 1) }
  const steps: [string, () => Promise<unknown>][] = [
    ['перенос в той же неделе', () => S.move(c1.id, { date: '2026-11-20', hour: 9 })],
    ['перенос в другую неделю', () => S.move(c1.id, { date: '2026-11-24', hour: 9 })],
    ['состав урока', () => S.setStudents(c2.id, { studentIds: [olya.id, masha.id] })],
    ['минута и заметка', () => S.setDetails(c2.id, { minute: 30, note: 'заметка' })],
    ['отмена ученика', () => S.setCanceled(c2.id, { studentId: olya.id, canceled: true })],
    ['возврат отмены', () => S.setCanceled(c2.id, { studentId: olya.id, canceled: false })],
    ['обмен уроков между неделями', async () => { await S.week(WS2); await S.swap(c1.id, c2.id) }],
    ['проведён', () => S.setDone(c2.id, { done: true })],
    ['снята отметка', () => S.setDone(c2.id, { done: false })],
    ['удалён урок', () => S.remove(c3.id)],
    ['ученик удалён навсегда (проведённый урок хранит имя)', async () => { await S.setDone(c2.id, { done: true }); await S.purgeStudent(olya.id, 'Оля') }],
  ]
  const broken: string[] = []
  for (const [name, run] of steps) { await run(); dropCache(db, 'w:'); await S.week(WS); await S.week(WS2); if (drift().length) broken.push(name) }
  ok('копия: после каждой правки урока (создание, перенос, обмен, состав, заметка, отмена, проведён, удаление, ученик удалён) сходится с уроками' + (broken.length ? ' — ' + broken.join(', ') : ''), !broken.length)
  ok('копия: обе недели собраны (копии есть)', !!store.get('schedule/' + WS)?.lessons && !!store.get('schedule/' + WS2)?.lessons)
  // правка недели без копии копию не заводит — неделя соберётся при чтении
  const c4 = await S.create({ studentId: masha.id, date: '2026-12-01', hour: 9 }, 'tg:1')
  await S.setDetails(c4.id, { note: 'x' })
  ok('копия: правка полей в неделе без копии её не создаёт', !('lessons' in store.get('schedule/' + WS3)))
  dropCache(db, 'w:')
  ok('копия: неделя без копии читается и собирается заново', (await S.week(WS3)).lessons[0]?.note === 'x' && !!store.get('schedule/' + WS3).lessons && drift().length === 0)
  // копия разошлась со слотами (лишний или пропавший урок) — не верим ей, собираем из уроков
  { const w = store.get('schedule/' + WS3); store.set('schedule/' + WS3, { ...w, lessons: { ...w.lessons, ghost: { date: '2026-12-02', hour: 9, weekStart: WS3, studentIds: [] } } })
    dropCache(db, 'w:'); const wk = await S.week(WS3)
    ok('копия: лишний урок в копии не показывается, копия исправлена', !wk.lessons.some((l) => l.id === 'ghost') && !('ghost' in store.get('schedule/' + WS3).lessons) && drift().length === 0) }
  // слоты есть, копии нет (неделя старого вида) — собирается один раз
  { const w = store.get('schedule/' + WS3); const { lessons: _x, ...legacy } = w; store.set('schedule/' + WS3, legacy); dropCache(db, 'w:')
    ok('копия: неделя старого вида (слоты без копии) читается и дополняется', (await S.week(WS3)).lessons.length === 1 && !!store.get('schedule/' + WS3).lessons) }
  // неделя без документа (уроки записаны мимо сервера) — читается запросом, как раньше
  store.set('lessons/loose1', { date: '2026-12-15', hour: 9, weekStart: '2026-12-14', studentIds: [], createdBy: 'x' }); dropCache(db, 'w:')
  ok('копия: нет документа недели — уроки читаются запросом по неделе', (await S.week('2026-12-14')).lessons.some((l) => l.id === 'loose1'))
  store.delete('lessons/loose1')
  { const g = J(await S.list(teacher)); dropCache(db, 'w:'); ok('копия: список двух недель с копиями и без — одинаковый', J(await S.list(teacher)) === g) }
  ok('копия: по всему тесту нигде не разошлась с уроками', drift().length === 0)
}

// --- история ученика (07.12.2026): прошлые месяцы — снимками, текущий и будущие — запросом по ученику и дате ---
{
  const J = JSON.stringify, cur = '2026-10'
  external(); dropCache(db, 'hist:', 'firstmonth')
  const expectIds = (sid: string) => [...store.entries()].filter(([k, l]) => k.startsWith('lessons/') && (l.studentIds ?? []).includes(sid)).map(([k, l]) => ({ id: k.slice(8), date: l.date, hour: l.hour }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour).slice(-1000).map((x) => x.id)
  const sids = [masha.id, petya.id, olya.id]
  const got = await Promise.all(sids.map(async (sid) => (await S.history(teacher, sid)).map((l) => l.id)))
  ok('история: уроки ученика за все месяцы (снимки + текущий) — те же и в том же порядке, что лежат в базе', sids.every((sid, i) => J(got[i]) === J(expectIds(sid))) && got.some((g) => g.length > 3))
  { const sid = masha.id, closed = [...new Set([...store.entries()].filter(([k, l]) => k.startsWith('lessons/') && l.date.slice(0, 7) < cur).map(([, l]) => l.date.slice(0, 7)))].length
    dropCache(db, 'hist:', 'mon:')
    const r0 = cacheStats.reads; await S.history(teacher, sid)
    const monthsSpan = (() => { const f = [...store.values()].filter((l) => l.date && l.studentIds).map((l) => l.date.slice(0, 7)).sort()[0]; let n = 0; for (let ym = f; ym < cur; ym = ym.slice(5) === '12' ? `${+ym.slice(0, 4) + 1}-01` : `${ym.slice(0, 5)}${String(+ym.slice(5) + 1).padStart(2, '0')}`) n++; return n })()
    const live = expectIds(sid).filter((id) => store.get('lessons/' + id).date >= cur + '-01').length
    ok(`история: читает снимки месяцев (по документу) и уроки ученика текущего месяца, а не все его уроки (${cacheStats.reads - r0} чтений)`, cacheStats.reads - r0 <= monthsSpan + live + 1 && closed >= 1) }
  { const idxDb: any = { ...db, collection: (c: string) => { const col = db.collection(c); if (c !== 'lessons') return col
      return { ...col, where: (f: string, op: string, v: unknown) => { const q = col.where(f, op, v); return op !== 'array-contains' ? q : { get: () => q.get(), where: () => ({ get: async () => { throw Object.assign(new Error('9 FAILED_PRECONDITION: The query requires an index'), { code: 9 }) } }) } } } } }
    const S2 = makeSchedule({ db: idxDb, FieldValue, tz: 'Europe/Warsaw', now: () => clock })
    const a = await S2.history(teacher, masha.id)
    ok('история: нет индекса studentIds + date — не падает, читает все уроки ученика, результат тот же', J(a.map((l) => l.id)) === J(expectIds(masha.id))) }
  { const own = await S.history(mUser)
    ok('история: ученик видит только свои уроки и свою цену (как в списке)', own.length > 0 && own.every((l) => l.studentIds.length === 1 && l.studentIds[0] === masha.id && !('note' in l))) }
}

process.exit(bad ? 1 : 0)
