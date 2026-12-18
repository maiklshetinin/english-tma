import { describe, it, expect } from 'vitest'
import { hitsOf, applyHits, levelOf, stateOf, kindOf, replay, recallAt, intervalOf, rate, previewOf, screenKind, screenWord, itemKind, type RItem } from './utils'
import type { Step } from '../../utils/lesson'

const DAY = 86_400_000
const ctx = { ex: 'x', lesson: 'Урок 1' }

describe('review', () => {
  it('слово или фраза', () => {
    expect(kindOf('merci')).toBe('word'); expect(kindOf('Hello!')).toBe('word'); expect(kindOf('…a ty?')).toBe('word'); expect(kindOf('a może…')).toBe('word'); expect(kindOf('to read')).toBe('word')
    expect(kindOf('See you later!')).toBe('phrase'); expect(kindOf('Czym się zajmujesz?')).toBe('phrase')
  })
  it('что проверяет экран', () => {
    expect(hitsOf({ id: '1', kind: 'intro', word: 'merci', tr: 'спасибо' } as Step)[0]).toMatchObject({ text: 'merci', ok: null })
    expect(hitsOf({ id: '2', kind: 'order', by: 'letters', phrase: 'bye' } as Step, { ok: false })[0]).toMatchObject({ text: 'bye', kind: 'word', ok: false })
    expect(hitsOf({ id: '3', kind: 'gap', phrase: 'And [you]?', tr: 'А ты?' } as Step, { ok: true })[0].text).toBe('And you?')
    const p = hitsOf({ id: '4', kind: 'pairs', pairs: [{ a: 'a', b: 'а' }, { a: 'b', b: 'б' }] } as Step, { ok: true, wrong: [1] })
    expect(p.map(h => h.ok)).toEqual([true, false])
  })
  it('знакомство без оценки — новое, памяти нет', () => {
    const items: Record<string, RItem> = {}
    applyHits(items, [{ text: 'merci', ok: null }], ctx, 1e12)
    expect(items.merci.f).toBeUndefined(); expect(stateOf(items.merci, 1e12)).toMatchObject({ isNew: true, level: 'weak', recall: null })
  })
  it('FSRS: верно растит стабильность через дни, в тот же день — нет; ошибка роняет', () => {
    const items: Record<string, RItem> = {}, t = 1e12
    applyHits(items, [{ text: 'merci', ok: true }], ctx, t)
    const s1 = items.merci.f!.s
    expect(s1).toBeGreaterThan(1); expect(s1).toBeLessThan(4); expect(stateOf(items.merci, t).level).toBe('weak')
    applyHits(items, [{ text: 'Merci', ok: true }], ctx, t + 60_000)
    expect(items.merci.f!.s).toBeCloseTo(s1, 2)                                   // повтор в тот же урок память не растит
    applyHits(items, [{ text: 'merci', ok: true }], ctx, t + 3 * DAY)
    const s2 = items.merci.f!.s; expect(s2).toBeGreaterThan(s1 * 2); expect(levelOf(s2)).toBe('medium')
    applyHits(items, [{ text: 'merci', ok: false }], ctx, t + 4 * DAY)
    expect(items.merci.f!.s).toBeLessThan(s2); expect(items.merci.f!.l).toBe(1)
    expect(items.merci.ok).toBe(3); expect(items.merci.bad).toBe(1); expect(items.merci.hist.length).toBe(4)
  })
  it('кривая забывания и интервал от желаемого запоминания', () => {
    expect(recallAt(10, 0)).toBe(1); expect(recallAt(10, 10)).toBeCloseTo(0.9, 2)
    expect(recallAt(10, 30)).toBeLessThan(recallAt(10, 10))
    expect(intervalOf(10, { retention: 0.9, maxDays: 36500 })).toBe(10)
    expect(intervalOf(10, { retention: 0.8, maxDays: 36500 })).toBeGreaterThan(10)
    expect(intervalOf(10, { retention: 0.95, maxDays: 36500 })).toBeLessThan(10)
    expect(intervalOf(1000, { retention: 0.9, maxDays: 30 })).toBe(30)
  })
  it('старые записи: память из истории', () => {
    const t = 1e12, old = { hist: [{ t: t + 3 * DAY, ok: true, ex: 'x' }, { t: t + 1000, ok: null, ex: 'x' }, { t, ok: true, ex: 'x' }] }
    const m = replay(old)!; expect(m.n).toBe(2); expect(levelOf(m.s)).toBe('medium')
    expect(stateOf(old as any, t + 3 * DAY).recall).toBe(100)
  })
})

describe('review: оценка ученика 1–4', () => {
  const t = 1e12
  it('true / false — как раньше: «Хорошо» / «Снова»', () => {
    expect(rate(undefined, true, t)).toEqual(rate(undefined, 3, t)); expect(rate(undefined, false, t)).toEqual(rate(undefined, 1, t))
  })
  it('«Легко» растит стабильность сильнее «Хорошо», «Трудно» слабее', () => {
    const base = rate(undefined, 3, t), at = t + 3 * DAY
    const s = (g: 1 | 2 | 3 | 4) => rate(base, g, at).s
    expect(s(4)).toBeGreaterThan(s(3)); expect(s(3)).toBeGreaterThan(s(2)); expect(s(2)).toBeGreaterThan(s(1))
  })
  it('applyHits: g идёт в FSRS и в историю; replay по истории даёт ту же память', () => {
    const items: Record<string, RItem> = {}
    applyHits(items, [{ key: 'screen:c:l:s', kind: 'screen', text: 'x', ok: true, g: 4 }], ctx, t)
    expect(items['screen:c:l:s'].f).toEqual(rate(undefined, 4, t, undefined, true)); expect(items['screen:c:l:s'].hist[0].g).toBe(4)
    expect(replay({ kind: 'screen', hist: items['screen:c:l:s'].hist })).toEqual(items['screen:c:l:s'].f)
  })
  it('без g история не получает поле g', () => {
    const items: Record<string, RItem> = {}
    applyHits(items, [{ text: 'merci', ok: true }], ctx, t)
    expect('g' in items.merci.hist[0]).toBe(false)
  })
  it('previewOf: по четырём кнопкам срок не убывает; у освоенного экрана «Снова» — шаг, остальные — дни', () => {
    const m = rate(undefined, 4, t, undefined, true), p = previewOf(m, m.due!)
    expect(p).toHaveLength(4); expect(p[0].minutes).toBeGreaterThan(0)                 // Снова → переизучение, 10 мин
    const d = p.slice(1).map(o => o.days)
    expect(Math.min(...d)).toBeGreaterThanOrEqual(1); expect(d[0]).toBeLessThanOrEqual(d[1]); expect(d[1]).toBeLessThanOrEqual(d[2])
    expect(previewOf(undefined, t)).toHaveLength(4)
  })
})

describe('review: шаги изучения у экранов (как в карточках)', () => {
  const t = 1e12, MIN = 60_000
  const scr = (): RItem => ({ key: 'screen:c:l:s', kind: 'screen', text: 'x', hist: [] } as any)
  it('новый экран: «Хорошо» — шаг 10 мин, «Легко» — сразу дни', () => {
    const p = previewOf(undefined, t)
    expect(p[0].minutes).toBeCloseTo(1, 5)          // Снова — 1 мин
    expect(p[2].minutes).toBeCloseTo(10, 5)         // Хорошо — 10 мин
    expect(p[3].minutes).toBe(0); expect(p[3].days).toBeGreaterThanOrEqual(1)
  })
  it('у экрана в памяти есть step и due; у слова — нет (слова считаются, как раньше)', () => {
    const a: Record<string, RItem> = {}
    applyHits(a, [{ key: 'screen:c:l:s', kind: 'screen', text: 'x', ok: true, g: 3 }], ctx, t)
    expect(a['screen:c:l:s'].f!.due).toBe(t + 10 * MIN); expect(a['screen:c:l:s'].due).toBe(t + 10 * MIN)
    const w: Record<string, RItem> = {}
    applyHits(w, [{ text: 'merci', ok: true }], ctx, t)
    expect(w.merci.f!.due).toBeUndefined()
  })
  it('stateOf: экран на шаге — due по шагу и learn; «Снова» не считается «подойдёт сразу»', () => {
    const a: Record<string, RItem> = {}
    applyHits(a, [{ key: 'screen:c:l:s', kind: 'screen', text: 'x', ok: false, g: 1 }], ctx, t)
    const st = stateOf(a['screen:c:l:s'], t + MIN)
    expect(st.learn).toBe(true); expect(st.due).toBe(t + MIN)          // Снова на новом — 1 мин
  })
  it('после выпуска из шагов экран ведётся в днях; due совпадает с подписью кнопки', () => {
    let m = rate(undefined, 4, t, undefined, true)                      // Легко — сразу в дни
    expect(m.st).toBe(2)
    const at = m.due!, d = previewOf(m, at)[2]
    expect(rate(m, 3, at, undefined, true).due).toBe(at + d.days * 86_400_000)
  })
  it('replay по истории экрана восстанавливает ту же память со step и due', () => {
    const a: Record<string, RItem> = {}
    for (const [k, g] of [[0, 3], [1, 3], [2, 4]] as const) applyHits(a, [{ key: 'screen:c:l:s', kind: 'screen', text: 'x', ok: true, g: g as 3 | 4 }], ctx, t + k * 10 * MIN)
    expect(replay(a['screen:c:l:s'])).toEqual(a['screen:c:l:s'].f)
  })
})

describe('упражнение в словаре: тег и Chapter', () => {
  it('kind и Chapter записываются и обновляются при ответе', () => {
    const a: Record<string, RItem> = {}, k = 'screen:c:l:s'
    applyHits(a, [{ key: k, kind: 'screen', text: 'Ответ по смыслу · Kiedy?', ok: true, ek: 'kp', unit: 'Chapter 21 Polska' }], ctx, 1000)
    expect(a[k].ek).toBe('kp'); expect(a[k].unit).toBe('Chapter 21 Polska')
    applyHits(a, [{ key: k, kind: 'screen', text: 'Ответ по смыслу · Kiedy?', ok: true, unit: 'Chapter 22' }], ctx, 2000)
    expect(a[k].ek).toBe('kp'); expect(a[k].unit).toBe('Chapter 22')          // нет нового значения — прежнее не стираем
  })
  it('старая запись без ek: kind — по названию в тексте', () => {
    expect(screenKind({ text: 'Ответ по смыслу · Kiedy?' })).toBe('kp')
    expect(screenKind({ text: 'Собери слово · dom' })).toBe('order')
    expect(screenKind({ ek: 'talk', text: 'что угодно' })).toBe('talk')
    expect(screenKind({ text: 'Слово без названия' })).toBe('')
    expect(screenWord({ text: 'Ответ по смыслу · Kiedy?' })).toBe('Kiedy?')
  })
})

describe('kind у слов и фраз', () => {
  it('ek записывается при ответе; у старых слов — по истории', () => {
    const a: Record<string, RItem> = {}
    applyHits(a, [{ text: 'dom', tr: 'дом', ok: true, ek: 'choice' }], ctx, 1000)
    expect(itemKind(a['dom'])).toBe('choice')
    const old = { kind: 'word', text: 'x', hist: [{ t: 3, ok: null, ex: 'Выбрано в уроке' }, { t: 2, ok: true, ex: 'Карточка слова' }, { t: 1, ok: null, ex: 'Новое слово' }] } as any
    expect(itemKind(old)).toBe('card')          // «Выбрано в уроке» пропущено — берём последнее упражнение урока
    expect(itemKind({ kind: 'word', text: 'x', hist: [{ t: 1, ok: null, ex: 'Выбрано в уроке' }] } as any)).toBe('card')          // слово, выделенное самим учеником, повторяется карточкой
    expect(itemKind({ kind: 'phrase', text: 'x y z', hist: [] } as any)).toBe('card')
  })
})
