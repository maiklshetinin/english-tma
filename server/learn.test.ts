// Запуск: npx tsx learn.test.ts — курс у ученика: назначение, прохождение, файлы (без Firebase — база в памяти)
import { store, db, FieldValue } from './fake-db.js'
import { makeCourses } from './courses.js'
import { makeLearn } from './learn.js'
import type { TokenUser } from './types.js'
import { cacheStats, dropCache } from './cache.js'

const C = makeCourses({ db, FieldValue })
const L = makeLearn({ db, FieldValue, get: (id) => C.get(id), filesOf: (c) => C.filesOf(c), now: () => 1000 })
let bad = 0
const ok = (name: string, c: unknown) => { console.log(c ? 'PASS' : 'FAIL', name); if (!c) bad++ }
const code = async (p: Promise<unknown>) => { try { await p; return 200 } catch (e: any) { return e.status ?? 500 } }

store.set('students/s1', { name: 'Маша', archived: false, tgId: 10 })
store.set('students/s2', { name: 'Петя', archived: false, tgId: 11 })
const masha: TokenUser = { uid: 'tg:10', role: 'student', studentId: 's1' }
const petya: TokenUser = { uid: 'tg:11', role: 'student', studentId: 's2' }
const course = { title: 'A1', items: [{ id: 'u1', type: 'unit', title: 'Chapter 1' }, { id: 'a', type: 'lesson', title: 'Урок 1', steps: [{ id: 's1', kind: 'choice', q: 'Hi', opts: [{ w: 'a' }, { w: 'b' }], ans: 0 }, { id: 's2', kind: 'choice', q: 'Yo', opts: [{ w: 'a' }, { w: 'b' }], ans: 1 }] },
  { id: 'v', type: 'video', title: 'Кружок', file: 't/tg_1/c/k1/x.mp4' }, { id: 'b', type: 'lesson', title: 'Урок 2' }], loose: [{ id: 'l', type: 'photo', title: '', file: 't/tg_1/c/k1/secret.jpg', x: 0, y: 0 }] }
await C.put('tg:1', 'k1', course)
await C.put('tg:1', 'k2', { ...course, title: 'B1', items: [{ id: 'z', type: 'video', title: '', file: 't/tg_1/c/k2/y.mp4' }] })

// --- назначение ---
ok('без назначения ученик курсов не видит', (await L.myList(masha)).courses.length === 0)
ok('чужой курс — 404', (await code(L.myCourse(masha, 'k1'))) === 404)
await L.assign('k1', { studentId: 's1', on: true })
await L.assign('k1', { studentId: 's1', on: true })
ok('назначен (без дублей)', store.get('courses/k1').assigned.join() === 's1')
ok('список ученика: свой курс, 0 из 3', (await L.myList(masha)).courses.map((c) => `${c.id}:${c.done}/${c.total}`).join() === 'k1:0/3')
ok('Петя курс не видит', (await code(L.myCourse(petya, 'k1'))) === 404)
const mc = await L.myCourse(masha, 'k1')
ok('курс ученику — без черновиков доски', mc.items.length === 4 && !('loose' in mc))
await C.put('tg:1', 'k1', { ...course, title: 'A1 правка' })
ok('правка курса в редакторе назначение не сбрасывает', store.get('courses/k1').assigned.join() === 's1')
ok('несуществующий ученик — 404', (await code(L.assign('k1', { studentId: 'nope', on: true }))) === 404)

// --- прохождение ---
ok('перескочить вперёд нельзя — 409', (await code(L.done(masha, 'k1', { itemId: 'b', ok: 1, all: 1, sec: 5 }))) === 409)
let r = await L.done(masha, 'k1', { itemId: 'a', ok: 3, all: 4, sec: 60 })
ok('урок 1 пройден: done 1, результат', r.done === 1 && r.lessons.a.ok === 3 && r.lessons.a.at === 1000)
ok('ошибки урока сохраняются (только его экраны)', (await L.done(masha, 'k1', { itemId: 'a', ok: 1, all: 2, miss: ['s2', 'чужой', 's2'] })).lessons.a.miss?.join() === 's2')
ok('miss не массив — 400', (await code(L.done(masha, 'k1', { itemId: 'a', miss: 'x' }))) === 400)
r = await L.done(masha, 'k1', { itemId: 'v' })
ok('кружок отмечен', r.done === 2)
r = await L.done(masha, 'k1', { itemId: 'a', ok: 4, all: 4, sec: 50 })
ok('пройти заново: результат обновлён, done не уменьшился', r.done === 2 && r.lessons.a.ok === 4)
ok('ok больше all — 400', (await code(L.done(masha, 'k1', { itemId: 'b', ok: 5, all: 4 }))) === 400)
ok('чужое задание — 400', (await code(L.done(masha, 'k1', { itemId: 'u1' }))) === 400)
ok('прогресс в списке', (await L.myList(masha)).courses[0].done === 2)

// --- преподаватель смотрит ---
const of = await L.ofStudent('s1')
ok('у преподавателя: назначенный сверху, с прогрессом и списком заданий', of.courses[0].id === 'k1' && of.courses[0].assigned && of.courses[0].run.done === 2 && of.courses[0].tasks.length === 3 && !of.courses[1].assigned)

// --- файлы ---
const keys = await L.allowedKeys(masha)
ok('файлы: только своих курсов и без черновиков доски', keys.has('t/tg_1/c/k1/x.mp4') && !keys.has('t/tg_1/c/k1/secret.jpg') && !keys.has('t/tg_1/c/k2/y.mp4'))

// --- сброс преподавателем ---
await L.assign('k2', { studentId: 's1', on: true }); await L.done(masha, 'k2', { itemId: 'z' })
store.set('review/s1', { items: { a: {} } })
await L.reset('s1', { what: 'course', courseId: 'k2' })
ok('сброс одного курса: k2 с нуля, k1 на месте', !store.get('courseProgress/s1').c.k2 && store.get('courseProgress/s1').c.k1.done === 2)
ok('плохой what — 400', (await code(L.reset('s1', { what: 'x' }))) === 400)
await L.assign('k2', { studentId: 's1', on: false })

// --- снять ---
await L.assign('k1', { studentId: 's1', on: false })
ok('снят: курс пропал у ученика', (await L.myList(masha)).courses.length === 0 && (await code(L.myCourse(masha, 'k1'))) === 404)
ok('прогресс сохранился (назначат снова — продолжит)', store.get('courseProgress/s1').c.k1.done === 2)

const teacher: TokenUser = { uid: 'tg:1', role: 'teacher' }
ok('преподаватель: своё прохождение пустое', (await L.teacherRun(teacher, 'k1')).done === 0)
ok('преподаватель: вперёд нельзя — как ученику (409)', (await code(L.teacherDone(teacher, 'k1', { itemId: 'b' }))) === 409)
await L.teacherDone(teacher, 'k1', { itemId: 'a', ok: 1, all: 2, miss: ['s1'] })
ok('преподаватель: ошибки сохраняются, курс не назначен — не важно', (await L.teacherRun(teacher, 'k1')).lessons.a.miss?.join() === 's1' && store.has('courseProgress/teacher_tg:1'))
ok('прохождение преподавателя не трогает ученика', store.get('courseProgress/s1')?.c?.k1?.lessons?.a?.miss?.join() !== 's1')
await L.teacherReset(teacher, 'k1')
ok('преподаватель: сброс своего прохождения', (await L.teacherRun(teacher, 'k1')).done === 0)
// --- «Аналитика прогресса»: пройденные уроки с экранами коротко ---
{ const st = await L.lessonsDone(masha)
  const a = st.lessons.find((x) => x.id === 'a')
  ok('пройденные уроки: курс, Chapter, когда, верно / всего, экраны коротко', !!a && a.course === 'k1' && a.unit === 'Chapter 1' && a.at === 1000 && a.steps[0].kind === 'choice' && a.steps[0].o === 2 && !('q' in a.steps[0]))
  ok('непройденных уроков нет', !st.lessons.some((x) => x.id === 'b'))
  ok('преподаватель — уроки ученика; ученик чужие — 403', (await L.lessonsDone({ uid: 'tg:1', role: 'teacher' }, 's1')).lessons.length === st.lessons.length && (await code(L.lessonsDone(petya, 's1'))) === 403)
  ok('преподаватель без ученика — своё прохождение (пусто)', (await L.lessonsDone({ uid: 'tg:1', role: 'teacher' })).lessons.length === 0) }
// --- журнал заходов в уроки (по ходу урока, и незаконченный) ---
await L.assign('k1', { studentId: 's1', on: true })
{ const base = { run: 'run0001', itemId: 'a', at: 900, sec: 30, n: 2 }
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 2, x: '  b  ' }, чужой: { ok: true, sec: 1, t: 1 } } })
  let d = store.get('lessonLogs/s1_run0001')
  ok('журнал: заход записан до конца урока, чужие экраны отброшены', d && !d.fin && d.ok === 0 && d.all === 1 && d.steps.s1.x === 'b' && !('чужой' in d.steps))
  await L.log(masha, 'k1', { ...base, fin: true, steps: { s1: { ok: true, sec: 15, t: 3 } } })
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: true, sec: 15, t: 3 } } })
  d = store.get('lessonLogs/s1_run0001')
  ok('журнал: та же пачка ещё раз — перезапись, законченный назад не «в процессе»', d.fin === true && d.ok === 1 && d.steps.s1.t === 3)
  await L.log(masha, 'k1', { run: 'run0002', itemId: 'a', at: 950, sec: 5, n: 2, steps: {} })
  ok('журнал: плохой run / задание / время / экраны — 400', (await code(L.log(masha, 'k1', { ...base, run: 'x' }))) === 400 && (await code(L.log(masha, 'k1', { ...base, itemId: 'u1' }))) === 400
    && (await code(L.log(masha, 'k1', { ...base, at: 999999 }))) === 400 && (await code(L.log(masha, 'k1', { ...base, steps: [] }))) === 400 && (await code(L.log(masha, 'k1', { ...base, steps: { s1: { sec: -1 } } }))) === 400)
  ok('журнал: чужой курс — 404', (await code(L.log(petya, 'k1', base))) === 404)
  const { runs } = await L.runLogs(masha)
  ok('журнал: новые сверху, номер попытки, названия, экраны урока по порядку (не дошёл — без ok)', runs.length === 2 && runs[0].run === 'run0002' && runs[0].try === 2 && runs[1].try === 1
    && runs[0].title === 'Урок 1' && runs[0].courseTitle.startsWith('A1') && runs[0].unit === 'Chapter 1' && runs[1].steps[0].id === 's1' && runs[1].steps[0].ok === true && runs[1].steps[0].w === 'a' && runs[0].steps[0].ok === undefined && !('who' in runs[0]))
  await L.log(masha, 'k1', { run: 'run0004', itemId: 'a', at: 960, sec: 9, n: 2, steps: { s1: { ok: null, sec: 9, t: 0, x: 'odpowiedź', sc: 40, at: 965 }, s2: { ok: null, sec: 2, t: 0 } } })
  { const { ex } = await L.exercisesDone(masha)
    const mine = ex.filter((x) => x.at >= 900)
    ok('аналитика: пройденные упражнения — и из незаконченных заходов; просто открытый экран не считается', mine.length === 2 && !mine.some((x) => x.steps[0].id === 's2')
      && mine.some((x) => x.at === 965 && x.all === 0 && x.title === 'Урок 1') && mine.filter((x) => x.at === 900).length === 1)
    ok('журнал: время ответа у экрана; неверное — без него', store.get('lessonLogs/s1_run0004').steps.s1.at === 965
      && (await L.log(masha, 'k1', { run: 'run0005', itemId: 'a', at: 960, sec: 1, n: 2, steps: { s1: { ok: true, sec: 1, t: 1, at: 5 } } }), !('at' in store.get('lessonLogs/s1_run0005').steps.s1))) }
  await L.removeLogs(teacher, { studentId: 's1', runs: ['run0004', 'run0005'] })
  { // 06.12.2026: сводка по дням и раскрытие одного дня (журнал не тянет всё сразу)
    const days = (await L.runDays(masha)).days, all = (await L.runLogs(masha)).runs
    const n0 = all.reduce((a, r) => a + r.steps.filter((x) => x.ok !== undefined || x.sc != null || (x.t ?? 0) > 0 || x.x).length, 0)
    ok('журнал по дням: сводка без строк упражнений, число сходится с полным журналом', days.length > 0 && days.reduce((a, d) => a + d.n, 0) === n0 && days.every((d) => d.ok + d.bad <= d.n && !('ex' in d)))
    ok('журнал по дням: новые дни сверху', days.every((d, i) => i === 0 || days[i - 1].day > d.day))
    const d0 = days[0].day, one = (await L.runLogs(masha, undefined, { days: [d0], tz: 0 })).runs
    ok('журнал по дням: день раскрыт — только его упражнения, без текста ответа', one.length > 0 && one.reduce((a, r) => a + r.steps.length, 0) === days[0].n && one.every((r) => r.steps.every((x) => !('x' in x))))
    { await L.log(masha, 'k1', { run: 'talk0001', itemId: 'a', at: 970, sec: 52, n: 2, steps: { s1: { ok: null, sec: 52, t: 0, x: 'разговор с Gemini · 0:52', at: 975 } } })
      const t = (await L.runLogs(masha, undefined, { days: ['1970-01-01'], tz: 0 })).runs.find((r) => r.run === 'talk0001')?.steps.find((x) => x.id === 's1')
      ok('журнал по дням: «Разговор» без оценки — строка с пометкой «отвечал» (a: 1) и временем, текста ответа нет', !!t && t.a === 1 && t.sec === 52 && t.ok === null && !('x' in t))
      await L.removeLogs(teacher, { studentId: 's1', runs: ['talk0001'] }) }
    ok('журнал по дням: другой день — пусто', (await L.runLogs(masha, undefined, { days: ['1999-01-01'], tz: 0 })).runs.length === 0)
    ok('журнал по дням: пояс клиента сдвигает границу дня', (await L.runDays(masha, undefined, { tz: -24 * 60 + 1 })).days.length > 0)
    ok('журнал по дням: чужого ученика ученик не видит — 403', (await code(L.runDays(petya, 's1'))) === 403)
  }
  ok('журнал: преподаватель видит ученика, ученик чужой — 403', (await L.runLogs(teacher, 's1')).runs.length === 2 && (await code(L.runLogs(petya, 's1'))) === 403)
  await L.log(masha, 'k1', { ...base, run: 'run0003' })
  await L.removeLogs(teacher, { studentId: 's1', runs: ['run0003'] })
  ok('журнал: преподаватель удаляет один заход ученика, остальные на месте', !store.has('lessonLogs/s1_run0003') && store.has('lessonLogs/s1_run0001') && store.has('courseProgress/s1'))
  ok('журнал: плохие runs — 400', (await code(L.removeLogs(teacher, { runs: [] }))) === 400 && (await code(L.removeLogs(teacher, { runs: ['../x'] }))) === 400)
  await L.teacherLog(teacher, 'k1', { ...base, run: 'trun0001' })
  ok('журнал: преподаватель пишет своё, у ученика не видно', (await L.runLogs(teacher)).runs.length === 1 && (await L.runLogs(masha)).runs.length === 2)
  await L.teacherLog(teacher, 'k1', { ...base, run: 'trun0002' }); await L.removeLogs(teacher, {})
  ok('журнал: «Очистить журнал» (свой) — пусто, у ученика на месте', (await L.runLogs(teacher)).runs.length === 0 && (await L.runLogs(masha)).runs.length === 2)
  await L.teacherLog(teacher, 'k1', { ...base, run: 'trun0001' })
  await L.teacherReset(teacher, 'k1')
  ok('журнал: сброс своего прохождения стирает и журнал', (await L.runLogs(teacher)).runs.length === 0)
  await L.reset('s1', { what: 'course', courseId: 'k1' })
  ok('журнал: сброс курса ученика — журнал курса удалён', (await L.runLogs(masha)).runs.length === 0)
  await L.log(masha, 'k1', base) }
await L.reset('s1', { what: 'all' })
ok('сброс всего: журнал тоже', !store.has('lessonLogs/s1_run0001'))
ok('сброс всего: прохождение и словарь ученика удалены', !store.has('courseProgress/s1') && !store.has('review/s1'))

// --- кэш журнала: повторные чтения не ходят в базу, запись видна сразу ---
{
  await L.log(masha, 'k1', { run: 'cache001', itemId: 'a', at: 900, sec: 1, n: 1, steps: {} })
  await L.runLogs(masha); await L.resume(masha, 'k1'); await L.exercisesDone(masha); const r0 = cacheStats.reads
  await L.runLogs(masha); await L.resume(masha, 'k1'); await L.exercisesDone(masha); await L.runLogs(masha)
  ok('кэш журнала: журнал, «С места» и аналитика повторно — 0 чтений базы', cacheStats.reads === r0)
  await L.log(masha, 'k1', { run: 'cache002', itemId: 'a', at: 901, sec: 1, n: 1, steps: {} })
  ok('кэш журнала: новый заход виден сразу и без перечитывания журнала', (await L.runLogs(masha)).runs.some((r) => r.run === 'cache002') && cacheStats.reads === r0)
  await L.removeLogs(teacher, { studentId: 's1', runs: ['cache001'] })
  ok('кэш журнала: удалённый заход пропал', !(await L.runLogs(masha, undefined)).runs.some((r) => r.run === 'cache001'))
}

// --- журнал: виртуальные уроки плеера («Повторение» rv-…, «Повторить навыки» sk-…) ---
{ await L.log(masha, 'k1', { run: 'word0001', itemId: 'rv-u1', at: 970, sec: 3, n: 1, steps: { 'wd-abc123': { ok: true, sec: 3, t: 1, x: 'prezent · Хорошо', at: 975 } } })
  const v = (await L.ofStudent('s1')) && store.get('lessonLogs/s1_word0001')
  ok('журнал: своё слово в «Повторении» пишется', v?.steps['wd-abc123']?.x === 'prezent · Хорошо')
  store.delete('lessonLogs/s1_word0001') }
{ await L.log(masha, 'k1', { run: 'virt0001', itemId: 'rv-all', at: 970, sec: 8, n: 1, steps: { s1: { ok: true, sec: 8, t: 1, at: 975 }, чужой: { ok: true, sec: 1, t: 1 } } })
  const d = store.get('lessonLogs/s1_virt0001')
  ok('журнал: «Повторение» (rv-all) принимается, чужие экраны отброшены', d && d.item === 'rv-all' && d.ok === 1 && d.all === 1 && d.steps.s1.ok === true && !('чужой' in d.steps))
  const v = (await L.runLogs(masha)).runs.find((r) => r.run === 'virt0001')
  ok('журнал: виртуальный заход отдаётся с названием и только отвеченными экранами', v && v.title === 'Повторение' && v.type === 'repeat' && v.steps.length === 1 && v.steps[0].id === 's1' && v.steps[0].w === 'a')
  await L.log(masha, 'k1', { run: 'virt0002', itemId: 'sk-a', at: 971, sec: 1, n: 1, steps: {} })
  ok('журнал: «Повторить навыки» (sk-…) принимается', (await L.runLogs(masha)).runs.find((r) => r.run === 'virt0002')?.title === 'Повторить навыки')
  ok('журнал: выдуманный id по-прежнему 400', (await code(L.log(masha, 'k1', { run: 'virt0003', itemId: 'zzz', at: 972, sec: 1, n: 1, steps: {} }))) === 400 && (await code(L.log(masha, 'k1', { run: 'virt0004', itemId: 'rv-a b', at: 972, sec: 1, n: 1, steps: {} }))) === 400) }
// --- журнал: упражнение перетащили — путь берётся по тому, где экран лежит сейчас ---
{ const sc = (id: string) => ({ id, kind: 'choice', opts: [{ w: id }], ans: 0 })
  const tree = (first: unknown[], second: unknown[]) => ({ title: 'M', items: [{ id: 'u1', type: 'unit', title: 'Ch1' }, { id: 'a', type: 'lesson', title: 'A', steps: first }, { id: 'u2', type: 'unit', title: 'Ch2' }, { id: 'b', type: 'lesson', title: 'B', steps: second }], loose: [] })
  await C.put('tg:1', 'mv', tree([sc('m1'), sc('m2')], [sc('m3')])); await L.assign('mv', { studentId: 's1', on: true })
  const e = { ok: true, sec: 5, t: 1, at: 980 }
  await L.log(masha, 'mv', { run: 'move0001', itemId: 'a', at: 975, sec: 10, n: 2, steps: { m1: e, m2: e } })
  await L.log(masha, 'mv', { run: 'move0002', itemId: 'rv-all', at: 976, sec: 5, n: 1, steps: { m1: e } })
  const path = async (run: string) => (await L.runLogs(masha)).runs.filter((r) => r.run === run).map((r) => `${r.unit}/${r.title}:${r.steps.map((x) => x.id).join()}=${r.ok}`).join(' ')
  ok('перенос: «Повторение» — Chapter экрана, а не последний в курсе', (await path('move0002')) === 'Ch1/Повторение:m1=1')
  await C.put('tg:1', 'mv', tree([sc('m2')], [sc('m3'), sc('m1')]))
  ok('перенос: заход разделён по новым местам', (await path('move0001')) === 'Ch1/A:m2=1 Ch2/B:m1=1')
  ok('перенос: «Повторение» переехало в новый Chapter', (await path('move0002')) === 'Ch2/Повторение:m1=1')
  ok('перенос: сам заход в базе не менялся', store.get('lessonLogs/s1_move0001').item === 'a') }
// --- суммы журнала (07.12.2026): logStats по месяцам, только дельта при записи; строки дня — запросом по диапазону ---
{
  const sums = async () => JSON.stringify((await L.runDays(masha)).days)
  const total = (d: { days: { n: number }[] }) => d.days.reduce((a, x) => a + x.n, 0)
  const statKeys = () => [...store.keys()].filter((k) => k.startsWith('logStats/s1_'))
  await L.reset('s1', { what: 'all' })
  ok('суммы: сброс всего — документы сумм стёрты', statKeys().length === 0 && total(await L.runDays(masha)) === 0)
  const base = { run: 'sum00001', itemId: 'a', at: 900, sec: 30, n: 2 }
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 1, at: 905 } } })
  const a1 = await sums()
  ok('суммы: заход записан — день с одним упражнением', total(await L.runDays(masha)) === 1 && statKeys().length === 1)
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 1, at: 905 } } })
  ok('суммы: та же пачка ещё раз — ничего не прибавилось', (await sums()) === a1)
  await L.log(masha, 'k1', { ...base, fin: true, steps: { s1: { ok: true, sec: 20, t: 2, at: 910 } } })
  { const d = (await L.runDays(masha)).days[0]
    ok('суммы: заход изменился — прибавилась только разница (ошибка стала верным, время 20)', d.n === 1 && d.ok === 1 && d.bad === 0 && d.sec === 20 && d.ss === 100 && d.sn === 1) }
  await L.log(masha, 'k1', { run: 'sum00002', itemId: 'a', at: 950, sec: 5, n: 2, steps: { s1: { ok: null, sec: 3, t: 0, x: 'odpowiedź', sc: 40, at: 960 } } })
  { const d = (await L.runDays(masha)).days[0]
    ok('суммы: два захода в одном отрезке складываются, балл ИИ учтён', d.n === 2 && d.sec === 23 && d.ss === 140 && d.sn === 2) }
  ok('суммы: число упражнений в суммах = в полном журнале', total(await L.runDays(masha)) === (await L.runLogs(masha)).runs.filter((r) => r.run.startsWith('sum')).reduce((a, r) => a + r.steps.filter((x) => x.ok !== undefined || (x.t ?? 0) > 0 || x.sc != null || !!(x as { x?: string }).x).length, 0))
  await L.removeLogs(teacher, { studentId: 's1', run: 'sum00002', step: 's1' })
  { const d = (await L.runDays(masha)).days[0]
    ok('суммы: удалена одна запись — вычлась из сумм', d.n === 1 && d.sec === 20 && d.ss === 100) }
  await L.log(masha, 'k1', { run: 'sum00004', itemId: 'a', at: 970, sec: 2, n: 1, steps: { s1: { ok: true, sec: 2, t: 1, at: 971 } } })
  await L.removeLogs(teacher, { studentId: 's1', runs: ['sum00004'] })
  ok('суммы: удалён заход целиком — его упражнение вычлось', (await L.runDays(masha)).days[0]?.n === 1)
  await L.log(masha, 'k1', { run: 'sum00005', itemId: 'a', at: 975, sec: 2, n: 1, steps: { s1: { ok: true, sec: 2, t: 1, at: 976 } } })
  await L.reset('s1', { what: 'course', courseId: 'k1' })
  ok('суммы: сброс курса вычел его заходы', total(await L.runDays(masha)) === 0)
  await L.log(masha, 'k1', { run: 'sum00006', itemId: 'a', at: 980, sec: 2, n: 1, steps: { s1: { ok: true, sec: 2, t: 1, at: 981 } } })
  await L.removeLogs(teacher, { studentId: 's1' })
  ok('суммы: «Очистить журнал» стёрло и суммы', statKeys().length === 0 && total(await L.runDays(masha)) === 0)
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: true, sec: 4, t: 1, at: 920 } } })
  { const r0 = cacheStats.reads; dropCache(db, 'lstat:'); await L.runDays(masha)
    ok('суммы: открытие журнала — только документы сумм (по одному на месяц за 92 дня), не заходы', cacheStats.reads - r0 <= 5) }
  // строки дня — по диапазону: заход давнего дня не читается
  const old = -12 * 86_400_000
  store.set('lessonLogs/s1_old00001', { who: 's1', course: 'k1', item: 'a', run: 'old00001', at: old, upd: old, sec: 5, ok: 1, all: 1, n: 1, fin: true, steps: { s1: { ok: true, sec: 5, t: 1, at: old } } })
  dropCache(db, 'logs:', 'logr:')
  { const r0 = cacheStats.reads, today = (await L.runLogs(masha, undefined, { days: ['1970-01-01'], tz: 0 })).runs
    ok('строки дня: берутся только заходы дня (давний — не прочитан и не показан)', today.length === 1 && today[0].run === 'sum00001' && cacheStats.reads - r0 === 1)
    const was = (await L.runLogs(masha, undefined, { days: ['1969-12-20'], tz: 0 })).runs
    ok('строки дня: давний день раскрывается тем же запросом, свежие заходы не читаются', was.length === 1 && was[0].run === 'old00001') }
  store.delete('lessonLogs/s1_old00001')
}

// --- «С места» (07.12.2026): один документ resume/<кто>_<курс>, пишется вместе с заходом ---
{
  // как считал старый resume по всему журналу — для сверки
  const oldWay = (who: string, cid: string) => {
    const runs = [...store.entries()].filter(([k, v]) => k.startsWith('lessonLogs/') && v.who === who && v.course === cid).map(([, v]) => v).sort((a, b) => b.at - a.at)
    const items: Record<string, { at: number; fin: boolean; done: string[] }> = {}, stop = new Set<string>()
    for (const r of runs) {
      if (stop.has(r.item)) continue
      const p = items[r.item] ??= { at: r.at, fin: !!r.fin, done: [] }
      if (r.fin) { stop.add(r.item); continue }
      for (const [id, e] of Object.entries(r.steps as Record<string, any>)) if ((e.ok === true || e.ok === false || !!e.x || e.sc != null || (e.t ?? 0) > 0) && !p.done.includes(id)) p.done.push(id)
    }
    return items
  }
  const same = async () => JSON.stringify(Object.entries((await L.resume(masha, 'k1')).items).map(([k, v]) => [k, v.fin, [...v.done].sort()]).sort()) === JSON.stringify(Object.entries(oldWay('s1', 'k1')).map(([k, v]) => [k, v.fin, [...v.done].sort()]).sort())
  await L.reset('s1', { what: 'all' })
  ok('«С места»: пусто, пока заходов нет', Object.keys((await L.resume(masha, 'k1')).items).length === 0)
  await L.log(masha, 'k1', { run: 'rs000001', itemId: 'a', at: 900, sec: 5, n: 1, steps: { s1: { ok: true, sec: 2, t: 1, at: 905 }, s2: { ok: null, sec: 1, t: 0 } } })
  { const a = (await L.resume(masha, 'k1')).items.a
    ok('«С места»: заход не закончен — отвеченные экраны (без пропущенных)', a && a.fin === false && a.done.join() === 's1' && a.at === 900) }
  ok('«С места»: совпадает со старым подсчётом по журналу (1)', await same())
  await L.log(masha, 'k1', { run: 'rs000002', itemId: 'a', at: 950, sec: 5, n: 1, steps: { s2: { ok: false, sec: 1, t: 1, at: 955 } } })
  ok('«С места»: новый заход без законченного — экраны складываются из заходов', (await L.resume(masha, 'k1')).items.a.done.slice().sort().join() === 's1,s2' && await same())
  await L.log(masha, 'k1', { run: 'rs000002', itemId: 'a', at: 950, sec: 5, n: 1, steps: { s2: { ok: false, sec: 1, t: 1, at: 955 } } })
  ok('«С места»: та же пачка ещё раз — без изменений', (await L.resume(masha, 'k1')).items.a.done.length === 2 && await same())
  await L.log(masha, 'k1', { run: 'rs000002', itemId: 'a', at: 950, sec: 5, n: 1, fin: true, steps: { s2: { ok: true, sec: 1, t: 2, at: 957 } } })
  { const a = (await L.resume(masha, 'k1')).items.a
    ok('«С места»: заход закончен — fin и экраны с нуля', a.fin === true && a.done.length === 0 && await same()) }
  await L.log(masha, 'k1', { run: 'rs000003', itemId: 'a', at: 980, sec: 2, n: 1, steps: { s2: { ok: true, sec: 1, t: 1, at: 981 } } })
  { const a = (await L.resume(masha, 'k1')).items.a
    ok('«С места»: после законченного — только экраны нового захода', a.fin === false && a.done.join() === 's2' && await same()) }
  await L.log(masha, 'k1', { run: 'rs000004', itemId: 'b', at: 990, sec: 2, n: 1, steps: {} })
  ok('«С места»: у каждого урока своё место, заход без ответов тоже виден', (await L.resume(masha, 'k1')).items.b?.fin === false && await same())
  { const r0 = cacheStats.reads; dropCache(db, 'rs:'); await L.resume(masha, 'k1'); const r1 = cacheStats.reads; await L.resume(masha, 'k1')
    ok('«С места»: читается одним документом, повтор — из памяти', r1 - r0 === 1 && cacheStats.reads === r1) }
  ok('«С места»: чужой курс (другой ученик) — пусто', Object.keys((await L.resume(petya, 'k1')).items).length === 0)
  await L.removeLogs(teacher, { studentId: 's1', run: 'rs000003', step: 's2' })
  ok('«С места»: удалена запись журнала — место курса сброшено (копится заново)', Object.keys((await L.resume(masha, 'k1')).items).length === 0)
  await L.log(masha, 'k1', { run: 'rs000005', itemId: 'a', at: 1000, sec: 2, n: 1, steps: { s1: { ok: true, sec: 1, t: 1, at: 1001 } } })
  ok('«С места»: после сброса копится с новых заходов', (await L.resume(masha, 'k1')).items.a?.done.join() === 's1')
  await L.removeLogs(teacher, { studentId: 's1', runs: ['rs000005'] })
  ok('«С места»: удалён заход — место курса сброшено', Object.keys((await L.resume(masha, 'k1')).items).length === 0)
  await L.log(masha, 'k1', { run: 'rs000006', itemId: 'a', at: 1000, sec: 2, n: 1, steps: { s1: { ok: true, sec: 1, t: 1, at: 1001 } } })
  await L.reset('s1', { what: 'course', courseId: 'k1' })
  ok('«С места»: сброс курса стёр место', Object.keys((await L.resume(masha, 'k1')).items).length === 0 && ![...store.keys()].some((k) => k.startsWith('resume/s1_k1')))
  await L.log(masha, 'k1', { run: 'rs000007', itemId: 'a', at: 1000, sec: 2, n: 1, steps: { s1: { ok: true, sec: 1, t: 1, at: 1001 } } })
  await L.removeLogs(teacher, { studentId: 's1' })
  ok('«Очистить журнал» стёрло и «С места»', ![...store.keys()].some((k) => k.startsWith('resume/s1_')))
}

// --- «Аналитика» (07.12.2026): упражнения — в документах exLog по месяцам, журнал заходов не читается ---
{
  const exKeys = () => [...store.keys()].filter((k) => k.startsWith('exLog/s1_'))
  const exs = async () => (await L.exercisesDone(masha)).ex
  await L.reset('s1', { what: 'all' })
  ok('аналитика: сброс всего — документы упражнений стёрты', exKeys().length === 0 && (await exs()).length === 0)
  const base = { run: 'ex000001', itemId: 'a', at: 900, sec: 30, n: 2 }
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: true, sec: 10, t: 1, at: 905 }, s2: { ok: null, sec: 1, t: 0 } } })
  { const e = await exs()
    ok('аналитика: ответ на экран — упражнение; просто открытый экран не считается', e.length === 1 && e[0].at === 905 && e[0].ok === 1 && e[0].all === 1 && e[0].sec === 10 && e[0].steps[0].id === 's1' && e[0].title === 'Урок 1' && e[0].unit === 'Chapter 1' && exKeys().length === 1) }
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: true, sec: 10, t: 1, at: 905 }, s2: { ok: null, sec: 1, t: 0 } } })
  ok('аналитика: та же пачка ещё раз — ничего не добавилось', (await exs()).length === 1)
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 2, at: 905 }, s2: { ok: null, sec: 3, t: 0, x: 'odpowiedź', sc: 70, at: 960 } } })
  { const e = await exs(), a = e.find((x) => x.steps[0].id === 's1')!, b = e.find((x) => x.steps[0].id === 's2')!
    ok('аналитика: заход изменился — запись обновилась, новое добавилось (ответ без оценки: all 0)', e.length === 2 && a.ok === 0 && a.all === 1 && a.sec === 12 && b.all === 0 && b.at === 960 && e[0].at <= e[1].at) }
  ok('аналитика: число упражнений = отвеченных экранов в журнале', (await exs()).length === Object.values(store.get('lessonLogs/s1_ex000001').steps as Record<string, any>).filter((x) => x.ok !== null || x.t > 0 || x.x || x.sc != null).length)
  { const r0 = cacheStats.reads; dropCache(db, 'ex:'); await exs(); const r1 = cacheStats.reads; await exs()
    ok('аналитика: читается документами месяцев (один), а не заходами; повтор — из памяти', r1 - r0 === exKeys().length && cacheStats.reads === r1) }
  await L.log(masha, 'k1', { run: 'ex000002', itemId: 'b', at: 970, sec: 2, n: 1, steps: { s1: { ok: true, sec: 2, t: 1, at: 971 } } })
  ok('аналитика: другой урок того же курса — своя запись', (await exs()).length === 3)
  await L.removeLogs(teacher, { studentId: 's1', run: 'ex000001', step: 's2' })
  ok('аналитика: удалена одна запись журнала — исчезла из аналитики', (await exs()).length === 2 && !(await exs()).some((x) => x.at === 960))
  await L.removeLogs(teacher, { studentId: 's1', runs: ['ex000002'] })
  ok('аналитика: удалён заход — его упражнения исчезли', (await exs()).length === 1)
  // «С места»: ничего нового в пачке — документ не пишется
  store.delete('resume/s1_k1')
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 2, at: 905 } } })
  ok('«С места»: пачка без новых ответов не пишет документ заново', !store.has('resume/s1_k1'))
  await L.log(masha, 'k1', { ...base, steps: { s1: { ok: false, sec: 12, t: 2, at: 905 }, s2: { ok: true, sec: 1, t: 1, at: 980 } } })
  ok('«С места»: появился новый ответ — документ записан', store.get('resume/s1_k1')?.d_a?.length === 2)
  await L.reset('s1', { what: 'course', courseId: 'k1' })
  ok('аналитика: сброс курса вычел его упражнения', (await exs()).length === 0)
  await L.log(masha, 'k1', { ...base, run: 'ex000009', steps: { s1: { ok: true, sec: 1, t: 1, at: 906 } } })
  await L.removeLogs(teacher, { studentId: 's1' })
  ok('аналитика: «Очистить журнал» стёрло и упражнения', exKeys().length === 0 && (await exs()).length === 0)
}

if (bad) { console.log(`\n${bad} FAIL`); process.exit(1) } else console.log('\nall passed')
