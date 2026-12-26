// «Подсказка»: описание типа (def.ts) — без монтирования компонентов, быстро.
import { describe, it, expect } from 'vitest'
import tipDef from './def'
import type { ExerciseDef } from '../../_core/define'
import J from './tip.json'
import { hitsOf } from '../../../pages/review/utils'
import { stepsFromJson, isAuto } from '../../../utils/lesson'

const def: ExerciseDef = tipDef          // как его видит реестр (у самого def тип узкий: play — только { auto })
const step = (extra: any = {}) => ({ id: 'x', kind: 'tip', ...extra }) as any

describe('tip: описание', () => {
  it('совпадает с tip.json', () => {
    expect(def.kind).toBe(J.kind); expect(def.title).toBe(J.title); expect(def.head).toBe(J.head); expect(def.min).toBe(J.min)
    expect(def.templates.map((t) => t.id).sort()).toEqual(J.templates.filter((t) => !t.startsWith('pg_')).sort())
  })
  it('пустой экран и образец: образец проходим, пустой — нет', () => {
    expect(def.blank()).toEqual({ text: '', opts: [] })
    expect(def.issue!(step(def.fish!()))).toBe('')
    expect(def.issue!(step(def.blank()))).toBe('Нет текста подсказки')
  })
  it('образец: правило с жирным и четыре фразы со звуком, шаблон меню отдаёт тот же образец', () => {
    const f: any = def.fish!()
    expect(f.text).toContain('**see you later**'); expect(f.opts).toHaveLength(4)
    expect(f.opts.every((o: any) => o.w && o.t && o.audio.endsWith('.mp3'))).toBe(true)
    expect(def.templates[0].make()).toEqual(f)
  })
  it('issue: хватает правила или хотя бы одной строки таблицы', () => {
    expect(def.issue!(step({ text: 'Rule' }))).toBe('')
    expect(def.issue!(step({ text: '   ' }))).toBe('Нет текста подсказки')
    expect(def.issue!(step({ opts: [{ w: 'Hi' }] }))).toBe('')
    expect(def.issue!(step({ text: ' ', opts: [] }))).toBe('Нет текста подсказки')
    expect(def.issue!(step({ opts: [{ w: '' }] }))).toBe('')          // как было: строка есть — экран проходим, даже пустая
  })
  it('подпись на рельсе не задана — название типа подставит lesson.ts', () => { expect(def.label).toBeUndefined() })
})

describe('tip: как идёт в плеере', () => {
  it('без оценки и кнопки; «пройден» сам при открытии', () => {
    expect(def.play!.auto).toBe(true); expect(def.play!.graded).toBeFalsy(); expect(def.play!.button).toBeFalsy()
    expect(isAuto(step())).toBe(true)
  })
  it('нет своего состояния и проверки ответа', () => {
    expect(def.play!.init).toBeUndefined(); expect(def.play!.verdict).toBeUndefined(); expect(def.play!.canCheck).toBeUndefined()
  })
})

describe('tip: слова в Review', () => {
  it('каждая строка таблицы — «встречалось» (ok: null), звук и перевод сохраняются', () => {
    const s = step({ opts: [{ w: 'See you!', t: 'Увидимся!', audio: 'a.mp3' }, { w: 'Bye' }] })
    expect(def.words!(s, {})).toEqual([{ text: 'See you!', tr: 'Увидимся!', audio: 'a.mp3', ok: null }, { text: 'Bye', tr: undefined, audio: undefined, ok: null }])
  })
  it('hitsOf берёт слова из описания: пробелы чистятся, пустые строки выбрасываются, результат ответа не влияет', () => {
    const s = step({ opts: [{ w: '  See   you ', t: ' Увидимся ' }, { w: '  ' }, { w: 'Bye' }] })
    for (const ok of [null, true, false]) expect(hitsOf(s, { ok })).toEqual([{ text: 'See you', tr: 'Увидимся', ok: null }, { text: 'Bye', tr: '', ok: null }])
    expect(hitsOf(step({ text: 'только правило' }))).toEqual([])
  })
})

describe('tip: загрузка JSON', () => {
  it('строки таблицы НЕ режутся по limits.opts (как было: лимит только в правке)', () => {
    const r = stepsFromJson(JSON.stringify([{ kind: 'tip', opts: Array.from({ length: 20 }, (_, i) => 'w' + i) }]))!
    expect(r.steps[0].opts).toHaveLength(20); expect(J.limits.opts).toBe(6)
  })
})
