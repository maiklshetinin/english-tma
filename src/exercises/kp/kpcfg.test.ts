import { describe, it, expect } from 'vitest'
import { kpCfg, kpFields, kpShown, PASS } from './defaults'
import { applyStepJson, stepJson, tplOf, TEMPLATES } from '../../utils/lesson'
import { stepSchema, checkKeys } from '../schema'
import { assemble } from '../assemble'

describe('«Ответ по смыслу»: настройки в JSON экрана', () => {
  it('умолчания кода: зачёт 60 %, язык польский', () => {
    const c = kpCfg({ kind: 'kp' })
    expect(c.pass).toBe(PASS); expect(c.lang).toBe('pl-PL')
  })
  it('в экране хранится только отличие порога от умолчания; неверное отбрасывается', () => {
    expect(kpFields({ pass: 60 })).toEqual({})
    expect(kpFields({ pass: 500 })).toEqual({}); expect(kpFields({ pass: 70 })).toEqual({ pass: 70 })
  })
  it('поля прежнего Live-стенографа игнорируются', () => {
    expect(kpFields({ ballPrompt: 'x', ballTool: 'y', topic: 'z', request: { ballLive: {} } })).toEqual({})
    expect(kpFields({ pass: 70, ballPrompt: 'x' })).toEqual({ pass: 70 })
  })
  it('в JSON показан порог зачёта — и ничего больше', () => {
    expect(Object.keys(kpShown({ kind: 'kp' }))).toEqual(['pass'])
  })
  it('шаблон один; экран kind kp — всегда kpblurtext5', () => {
    expect(TEMPLATES.filter((t) => t.kind === 'kp').map((t) => t.id)).toEqual(['kpblurtext5'])
    expect(tplOf({ id: 'a', kind: 'kp' } as any)).toBe('kpblurtext5')
  })
  it('JSON экрана: применили без правок — ничего лишнего; неизвестный ключ (старый флаг) не проходит', () => {
    const s: any = { id: 'k1', kind: 'kp', text: 'Pytanie?', ideal: 'Odpowiedź' }
    const j = JSON.stringify(stepJson(s))
    expect(applyStepJson(s, j)).toBe(''); expect(s).toEqual({ id: 'k1', kind: 'kp', text: 'Pytanie?', ideal: 'Odpowiedź' })
    expect(checkKeys({ kind: 'kp', text: 'x', ballText: true }, stepSchema(s), 'kp').map((i) => i.key)).toEqual(['ballText'])
  })
  it('«Как собирается»: моделям текст не уходит, есть язык и порог', () => {
    const a: any = assemble({ id: 'k1', kind: 'kp', text: 'Pytanie?', ideal: 'Odpowiedź' } as any)
    const t = JSON.stringify(a)
    expect(t).toMatch(/pl-PL/); expect(t).toMatch(/60%/); expect(t).not.toMatch(/ballPrompt|стенограф/)
  })
})
