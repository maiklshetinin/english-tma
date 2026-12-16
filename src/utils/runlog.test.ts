import { describe, it, expect, beforeEach } from 'vitest'
import { makeRunLog, newRun, byDay, dur, seen, saveLocal, readLocal, removeLocal, DELAY, exList, exDays, exWord, daySums } from './runlog'

function clock() {
  let t = 1_000_000, fn: (() => void) | null = null
  return {
    now: () => t, go: (ms: number) => { t += ms }, fire: () => { const f = fn; fn = null; f?.() },
    timer: { set: (f: () => void) => { fn = f; return 1 }, clear: () => { fn = null } },
  }
}

describe('журнал захода в урок', () => {
  it('id захода — как проверяет сервер', () => { expect(newRun()).toMatch(/^[A-Za-z0-9]{6,32}$/) })

  it('пишет по ходу: время на экране, ответы, попытки, текст — пачкой через DELAY', () => {
    const c = clock(), sent: any[] = []
    const log = makeRunLog({ itemId: 'a', n: 3, send: (b) => sent.push(b), now: c.now, timer: c.timer })
    log.step('s1'); c.go(4000)
    log.answer('s1', { ok: false, text: ' cat ' }); c.go(2000)
    log.answer('s1', { ok: true, text: 'cats' })
    expect(sent).toHaveLength(0)
    c.fire()                                       // прошло DELAY — ушла пачка
    expect(DELAY).toBeGreaterThan(0)
    expect(sent[0]).toMatchObject({ itemId: 'a', n: 3, fin: false, steps: { s1: { ok: true, sec: 6, t: 2, x: 'cats' } } })
    log.step('s2'); c.go(3000); log.answer('s2', { ok: null })
    log.step('s3'); c.go(1500); log.answer('s3', { ok: true, score: 87.4 })
    log.finish()
    const b = sent.at(-1)
    expect(b.fin).toBe(true)
    expect(b.steps.s2).toEqual({ ok: null, sec: 3, t: 0 })
    expect(b.steps.s3).toMatchObject({ ok: true, t: 1, sc: 87 })
    expect(b.sec).toBe(11)
    expect(b.run).toBe(sent[0].run)                // один заход — один run
  })

  it('закрыл недоделанный урок — отправляет, что есть; без изменений — не шлёт', () => {
    const c = clock(), sent: any[] = []
    const log = makeRunLog({ itemId: 'a', n: 5, send: (b) => sent.push(b), now: c.now, timer: c.timer })
    log.step('s1'); c.go(1000); log.close()
    expect(sent).toHaveLength(1); expect(sent[0].fin).toBe(false); expect(sent[0].steps.s1.sec).toBe(1)
    log.flush(); expect(sent).toHaveLength(1)
    log.save(); expect(sent).toHaveLength(2)        // свернули вкладку — шлём сейчас
  })
})

describe('журнал по дням', () => {
  beforeEach(() => localStorage.clear())
  it('день: разных уроков, минуты, верно', () => {
    const at = new Date(2026, 10, 21, 10).getTime(), at2 = new Date(2026, 10, 20, 9).getTime()
    const runs = [
      { run: 'r1', course: 'k', item: 'a', at, sec: 600, ok: 3, all: 4, fin: true, steps: [] },
      { run: 'r2', course: 'k', item: 'a', at: at + 3600e3, sec: 300, ok: 1, all: 2, fin: false, steps: [] },
      { run: 'r3', course: 'k', item: 'b', at: at2, sec: 60, ok: 0, all: 0, fin: true, steps: [] },
    ]
    const d = byDay(runs)
    expect(d.map((x) => x.day)).toEqual(['2026-11-21', '2026-11-20'])
    expect(d[0]).toMatchObject({ lessons: 1, sec: 900, ok: 4, all: 6, fin: 1 })
    expect(d[0].runs).toHaveLength(2)
  })
  it('длительность и пройденные экраны', () => {
    expect(dur(40)).toBe('40 с'); expect(dur(720)).toBe('12 мин'); expect(dur(3900)).toBe('1 ч 05 мин')
    expect(seen({ steps: [{ id: 'a', ok: true, sec: 3 }, { id: 'b', ok: null, sec: 1 }, { id: 'c' }] })).toBe(2)
  })
  it('без сервера: в этом браузере, тот же заход перезаписывается, номер попытки', () => {
    saveLocal({ run: 'r1', course: 'k', item: 'a', at: 1, steps: [] })
    saveLocal({ run: 'r2', course: 'k', item: 'a', at: 2, steps: [] })
    saveLocal({ run: 'r1', course: 'k', item: 'a', at: 1, fin: true, steps: [] })
    const r = readLocal()
    expect(r.map((x: any) => `${x.run}:${x.try}`)).toEqual(['r2:2', 'r1:1'])
    expect(r[1].fin).toBe(true)
  })
  it('без сервера: удалить один заход и весь журнал', () => {
    saveLocal({ run: 'r1', course: 'k', item: 'a', at: 1, steps: [] }); saveLocal({ run: 'r2', course: 'k', item: 'b', at: 2, steps: [] })
    removeLocal(['r1']); expect(readLocal().map((x: any) => x.run)).toEqual(['r2'])
    removeLocal(); expect(readLocal()).toEqual([])
  })
})

describe('Журнал по упражнениям (24.11.2026)', () => {
  it('только пройденные (ответил) — новые сверху, время ответа у экрана', () => {
    const runs: any[] = [
      { run: 'r1', at: 1000, title: 'Урок', courseTitle: 'Курс', steps: [{ id: 'a', kind: 'kp', w: 'Q1', ok: true, sec: 30, t: 1, sc: 80, at: 5000 }, { id: 'b', kind: 'kp', w: 'Q2', ok: null, sec: 4, t: 0 }, { id: 'c', kind: 'kp', w: 'Q3' }] },
      { run: 'r2', at: 2000, steps: [{ id: 'a', kind: 'kp', ok: null, sec: 9, t: 0, x: 'ответ' }, { id: 'd', ok: false, sec: 5, t: 1 }] },
    ]
    const l = exList(runs)
    expect(l.map((e) => e.key)).toEqual(['r1/a', 'r2/a', 'r2/d'])
    expect(l[0]).toMatchObject({ at: 5000, sc: 80, ok: true, w: 'Q1', title: 'Урок' })
    expect(l[1].at).toBe(2000)          // без времени ответа — время захода
    expect('x' in l[1]).toBe(false)          // текст ответа в журнал не идёт
    const d = exDays(l)
    expect(d.reduce((a, g) => a + g.ex.length, 0)).toBe(3); expect(d[0].all + (d[1]?.all ?? 0)).toBe(2)
    expect(exWord(1) + exWord(3) + exWord(11)).toBe('упражнениеупражненияупражнений')
  })
  it('daySums: сводка по дням — как exDays, но без строк (графики и шапки дней, 06.12.2026)', () => {
    const l: any[] = [
      { at: new Date(2026, 11, 3, 12).getTime(), ok: true, sc: 80, sec: 30 }, { at: new Date(2026, 11, 3, 13).getTime(), ok: false, sc: null, sec: 10 },
      { at: new Date(2026, 11, 3, 14).getTime(), ok: null, sc: null, sec: 5 }, { at: new Date(2026, 11, 2, 9).getTime(), ok: true, sc: null, sec: 20 },
    ]
    const s = daySums(l), d = exDays(l)
    expect(s.map((x) => x.day)).toEqual(['2026-12-03', '2026-12-02'])
    expect(s[0]).toEqual({ day: '2026-12-03', n: 3, sec: 45, ok: 1, bad: 1, ss: 80, sn: 2 })          // балл: 80 (ИИ) и 0 (не зачтено); без оценки — не в среднем
    expect(s[1]).toMatchObject({ n: 1, ok: 1, bad: 0, ss: 100, sn: 1 })
    expect(s.map((x) => [x.n, x.ok, x.ok + x.bad])).toEqual(d.map((g) => [g.ex.length, g.ok, g.all]))
    expect(s.every((x) => !('ex' in x))).toBe(true)
  })
  it('makeRunLog: при ответе — время ответа', () => {
    let now = 100; const sent: any[] = []
    const log = makeRunLog({ itemId: 'i', n: 2, send: (b) => sent.push(b), now: () => now, timer: { set: () => 0, clear: () => {} } })
    log.step('a'); now = 700; log.answer('a', { ok: true }); log.flush()
    expect(sent[0].steps.a.at).toBe(700)
  })
})

describe('«Разговор» в раскрытом дне журнала (16.12.2026)', () => {
  it('сервер текст не присылает, только a: 1 — строка всё равно есть', () => {
    const run = { run: 'r1', at: 5, title: 'Урок', courseTitle: 'Курс', unit: 'U', steps: [{ id: 't1', kind: 'talk', w: 'Собеседование', ok: null, sec: 52, t: 0, a: 1, at: 9 }, { id: 'o1', kind: 'intro', w: 'Вступление', sec: 3 }] }
    const l = exList([run])
    expect(l.map((e) => e.id)).toEqual(['t1'])
    expect(l[0]).toMatchObject({ kind: 'talk', sec: 52, ok: null, at: 9 })
  })
})

describe('время экрана без оценки («Разговор», 16.12.2026)', () => {
  it('докладывает после каждой реплики — в журнале время растёт, а не застывает на первой', () => {
    const c = clock(), sent: any[] = []
    const log = makeRunLog({ itemId: 'a', n: 1, send: (b) => sent.push(b), now: c.now, timer: c.timer })
    log.step('t1')
    log.answer('t1', { ok: null, text: 'Dzień dobry', took: 12 })
    log.answer('t1', { ok: null, text: 'Dzień dobry · Adwent to czas', took: 95 })
    log.answer('t1', { ok: null, text: 'Dzień dobry · Adwent to czas', took: 60 })          // меньшее не затирает большее
    log.save()
    expect(sent[0].steps.t1).toMatchObject({ sec: 95, ok: null, x: 'Dzień dobry · Adwent to czas' })
    expect(sent[0].sec).toBe(95)
  })
  it('у экрана с оценкой время по-прежнему фиксируется на результате', () => {
    const c = clock(), sent: any[] = []
    const log = makeRunLog({ itemId: 'a', n: 1, send: (b) => sent.push(b), now: c.now, timer: c.timer })
    log.step('s1')
    log.answer('s1', { ok: true, took: 7 })
    log.answer('s1', { ok: true, took: 30 })          // повторный ответ после результата время не меняет
    log.save()
    expect(sent[0].steps.s1.sec).toBe(7)
  })
})
