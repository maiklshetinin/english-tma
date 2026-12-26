import { describe, it, expect } from 'vitest'
import { assemble } from './assemble'
import { BALL } from './karta-polaka/kp/defaults'

describe('«Как собирается»: что уйдёт в модели', () => {
  it('«Ответ по смыслу»: роль стенографа с подставленными вопросом и эталоном, функция heard, порог', () => {
    const { parts, warn } = assemble({ kind: 'kp', text: 'Kiedy?', ideal: '==6 grudnia==' })
    expect(parts.map((p) => p.to.split(':')[0].split(' ·')[0])).toEqual(['Live', 'Live', 'Язык и порог зачёта (не текст)'])
    expect(parts[0].text.startsWith(BALL.ballPrompt.slice(0, 20))).toBe(true); expect(parts[1].text).toBe(BALL.ballTool)
    expect(parts[2].text).toContain('зачёт от 60%'); expect(warn).toEqual([])
  })
  it('без вопроса и эталона — предупреждения', () => {
    expect(assemble({ kind: 'kp' }).warn.join(' ')).toMatch(/вопроса[\s\S]*эталона/)
  })
  it('рация: своя часть', () => {
    const t = assemble({ kind: 'talk', ptt: true, lock: '', guard: '' })
    expect(t.parts.find((p) => p.to.startsWith('Рация'))!.text).toMatch(/не просим/)
  })
})
