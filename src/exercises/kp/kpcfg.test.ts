import { describe, it, expect } from 'vitest'
import { kpCfg, kpFields, kpShown, kpReady, fill, PASS, BALL } from './defaults'
import { applyStepJson, stepJson, tplOf, TEMPLATES } from '../../utils/lesson'
import { stepSchema, checkKeys } from '../schema'
import { assemble } from '../assemble'

describe('«Ответ по смыслу»: настройки в JSON экрана', () => {
  it('умолчания кода: зачёт 60 %, промпт стенографа', () => {
    const c = kpCfg({ kind: 'kp' })
    expect(c.pass).toBe(PASS); expect(c.ballPrompt).toBe(BALL.ballPrompt); expect(c.ballTool).toBe(BALL.ballTool)
  })
  it('в экране хранятся только отличия от умолчаний; неверное отбрасывается', () => {
    expect(kpFields({ pass: 60, topic: 'x', ballTool: BALL.ballTool })).toEqual({ topic: 'x' })
    expect(kpFields({ pass: 500 })).toEqual({}); expect(kpFields({ pass: 70 })).toEqual({ pass: 70 })
    expect(kpFields({ ballPrompt: '' })).toEqual({ ballPrompt: '' })          // стёрли в JSON — значит пусто
  })
  it('метки {lang}, {langHow}, {topic} подставляются перед отправкой; {question}, {reference} — отдельно', () => {
    const c = kpReady(kpCfg({ topic: 'Тема' }))
    expect(c.ballPrompt).toMatch(/Тема, польский язык/); expect(c.ballPrompt).not.toMatch(/\{(lang|langHow|topic)\}/)
    expect(fill('{question}|{reference}', { question: 'q', reference: 'r' })).toBe('q|r')
  })
  it('в JSON показано всё, что уходит в модель', () => {
    expect(Object.keys(kpShown({ kind: 'kp' })).sort()).toEqual(['ballPrompt', 'ballTool', 'pass', 'request', 'topic'])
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
  it('запрос к модели собирается из настроек экрана', () => {
    const a: any = assemble({ id: 'k1', kind: 'kp', text: 'Pytanie?', ideal: 'Odpowiedź', topic: 'Тест' } as any)
    expect(JSON.stringify(a)).toMatch(/Тест/)
  })
})
