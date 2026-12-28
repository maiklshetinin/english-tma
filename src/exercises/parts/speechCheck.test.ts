import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { assessSpeech } from '../../utils/speech'
import { newCheck, runCheck } from './speechCheck'
import SpeechVerdict from './SpeechVerdict.vue'

vi.mock('../../utils/speech', async (orig) => ({ ...(await orig<any>()), assessSpeech: vi.fn() }))
const send = vi.mocked(assessSpeech)
const rep = (level: string, n: number) => ({ level, plus: false, confidence: 60, intelligibility: 90,
  scores: { vocabulary: 70, grammar: 60, coherence: 80, fluency: 70, pronunciation: 70 },
  mistakes: Array.from({ length: n }, (_, i) => ({ quote: `błąd ${i}`, fix: `dobrze ${i}`, why: 'почему' })),
  pron: [], strengths: [], tips: [], summary: '', model: 'x', ms: 1 })
const chunks = [new Int16Array(1600)]
beforeEach(() => send.mockReset())

describe('одна отправка — один вердикт', () => {
  it('все ошибки из ответа; уведомления открыты и сворачиваются; «Не ошибка» — из отчёта', async () => {
    send.mockResolvedValue(rep('B1', 30) as any)
    const c = newCheck()
    await runCheck(c, chunks, {})
    expect(send).toHaveBeenCalledTimes(1)
    const w = mount(SpeechVerdict, { props: { check: c } })
    expect(w.findAll('.mfc')).toHaveLength(30)
    await w.find('.mff').trigger('click'); expect(w.findAll('.mfc')).toHaveLength(0)
    await w.find('.svb').trigger('click'); expect(w.text()).toContain('Ошибки · 30')
    await w.find('.no').trigger('click'); expect(w.text()).toContain('Ошибки · 29')
  })
  it('noFeed (итоговый футер КП): списка ошибок нет, в отчёте они есть', async () => {
    send.mockResolvedValue(rep('B2', 1) as any)
    const c = newCheck()
    await runCheck(c, chunks, {})
    const w = mount(SpeechVerdict, { props: { check: c, noFeed: true } })
    expect(w.find('.mf').exists()).toBe(false)
    await w.find('.svb').trigger('click')
    expect(document.body.querySelector('.svm')?.textContent).toContain('Ошибки · 1'); expect(w.find('.sr').exists() && w.element.contains(w.find('.sr').element)).toBe(false); expect(c.open).toBe(false)
    ;(document.body.querySelector('.svx') as HTMLElement).click(); await new Promise((r) => setTimeout(r)); expect(document.body.querySelector('.svm')).toBeNull()
    w.unmount()
  })
  it('опоздавший ответ прежней отправки не заменяет новый', async () => {
    let first: (v: any) => void = () => {}
    send.mockImplementationOnce(() => new Promise((r) => { first = r })).mockResolvedValueOnce(rep('B2', 1) as any)
    const c = newCheck()
    const a = runCheck(c, chunks, {}); await runCheck(c, chunks, {})
    first(rep('A1', 5)); await a
    expect(c.rep?.level).toBe('B2')
  })
  it('ошибка сети — можно повторить', async () => {
    send.mockRejectedValueOnce(new Error('Нет связи с Google')).mockResolvedValueOnce(rep('B1', 0) as any)
    const c = newCheck()
    await runCheck(c, chunks, {})
    const w = mount(SpeechVerdict, { props: { check: c } })
    expect(w.text()).toContain('Нет связи')
    await w.find('.svb').trigger('click'); await new Promise((r) => setTimeout(r))
    expect(c.st).toBe('done')
  })
})
