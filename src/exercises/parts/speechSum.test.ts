import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { mistakeGroups, totalReport, newMistakeUi } from './speechSum'
import MistakeFeed from './MistakeFeed.vue'
import SpeechReport from './SpeechReport.vue'

const m = (quote: string, fix: string) => ({ quote, fix, why: 'почему' })
const rep = (level: string, mistakes: any[], intelligibility = 90) => ({ level, plus: false, confidence: 60, intelligibility,
  scores: { vocabulary: 70, grammar: 60, coherence: 80, fluency: 70, pronunciation: 70 }, mistakes, pron: [], strengths: [], tips: [], summary: '', model: 'x', ms: 1 })
const segs = [
  { n: 1, rep: rep('A2', [m('był strajki', 'były strajki'), m('przez warunków pracy', 'z powodu warunków pracy')], 80) },
  { n: 2, rep: null },
  { n: 3, rep: rep('B1', [m('W 1970 roku był strajki', 'w 1970 roku były strajki'), m('Przez warunków pracy.', 'z powodu warunków pracy'), m('wojsko strzelali', 'wojsko strzelało')]) },
]

describe('итог по всем проверкам', () => {
  it('повтор не дублируется, ошибка — за первой проверкой', () => {
    expect(mistakeGroups(segs).map((g) => [g.n, g.items.map((x) => x.quote)])).toEqual([
      [1, ['był strajki', 'przez warunków pracy']], [3, ['wojsko strzelali']]])
  })
  it('количество не ограничено', () => {
    const many = Array.from({ length: 30 }, (_, i) => m(`błąd numer ${i}`, `dobrze ${i}`))
    expect(mistakeGroups([{ n: 1, rep: rep('B1', many) }])[0].items).toHaveLength(30)
  })
  it('уровень и понятность — средние', () => {
    expect(totalReport(segs)).toMatchObject({ level: 'A2', plus: true, intelligibility: 85, checks: 2 })
    expect(totalReport([{ n: 1, rep: null }])).toBeNull()
  })
})

describe('уведомления и отчёт', () => {
  const items = () => mistakeGroups(segs).flatMap((g) => g.items)
  it('открыты сразу, сворачиваются, ✕ и «Закрыть все» отмечают closed', async () => {
    const ui = newMistakeUi()
    const w = mount(MistakeFeed, { props: { items: items(), ui } })
    expect(w.findAll('.mfc')).toHaveLength(3)
    await w.find('.mff').trigger('click'); expect(w.findAll('.mfc')).toHaveLength(0)
    await w.find('.mff').trigger('click')
    await w.find('.mfx').trigger('click'); expect(Object.keys(ui.closed)).toHaveLength(1)
    await w.find('.mfa').trigger('click'); expect(Object.keys(ui.closed)).toHaveLength(3)
  })
  it('«Не ошибка» убирает из счётчика и возвращается', async () => {
    const ui = newMistakeUi()
    const w = mount(SpeechReport, { props: { report: totalReport(segs), groups: mistakeGroups(segs), removed: ui.removed, bare: true } })
    expect(w.text()).toContain('Все ошибки · 3')
    await w.find('.no').trigger('click'); expect(w.text()).toContain('Все ошибки · 2')
    await w.find('.no').trigger('click'); expect(w.text()).toContain('Все ошибки · 3')
  })
  it('без groups отчёт прежний (упражнение stt)', () => {
    const w = mount(SpeechReport, { props: { report: segs[0].rep, bare: true } })
    expect(w.text()).not.toContain('Все ошибки'); expect(w.findAll('.ms')).toHaveLength(2)
  })
})
