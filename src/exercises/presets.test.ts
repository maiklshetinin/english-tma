import { describe, it, expect, afterEach } from 'vitest'
import { setPresets } from './presets'
import { presetJson, presetFromJson, presetKeys } from './presetJson'
import { kpCfg } from './karta-polaka/kp/defaults'
import { talkCfg } from './talk/defaults'
import { stepJson, applyStepJson } from '../utils/lesson'

afterEach(() => setPresets({}))
describe('настройки упражнения курса («{ }» на плитке меню)', () => {
  it('общие настройки курса — у всех экранов без своих; свои у экрана главнее', () => {
    setPresets({ kp: { ballTool: 'Общий', pass: 70 } })
    expect(kpCfg({}).ballTool).toBe('Общий'); expect(kpCfg({}).pass).toBe(70)
    expect(kpCfg({ ballTool: 'Свой', pass: 80 })).toMatchObject({ ballTool: 'Свой', pass: 80 })
  })
  it('JSON экрана без изменений — экран не отрывается от общих; совпало с общим — не хранится', () => {
    setPresets({ kp: { ballTool: 'Общий' } })
    const s: any = { id: 'a', kind: 'kp', text: 'Q', ideal: 'A' }
    expect(applyStepJson(s, JSON.stringify({ ...stepJson(s), ballTool: 'Общий' }))).toBe('')
    expect(s).toEqual({ id: 'a', kind: 'kp', text: 'Q', ideal: 'A' })
  })
  it('плитка: показывает действующее (код ← курс), сохраняет только отличия от кода; язык, замок и просьба — только из типа', () => {
    setPresets({ talkptt: { voice: 'Puck', guard: '', lock: 'EN', lang: 'en-US' } })
    expect(presetJson('talkptt')).toMatchObject({ voice: 'Puck' })
    for (const k of ['lang', 'lock', 'guard']) expect(presetJson('talkptt')).not.toHaveProperty(k)          // 24.11.2026: язык зашит в тип
    expect(talkCfg({ ptt: true })).toMatchObject({ lang: 'pl-PL', guard: 'Odpowiadaj wyłącznie po polsku.' })
    const j = { ...presetJson('kp'), ballTool: 'Моя функция', pass: 60 }
    expect(presetFromJson('kp', JSON.stringify(j)).fields).toEqual({ ballTool: 'Моя функция' })
    expect(presetFromJson('talk', JSON.stringify({ lock: '', lang: 'en-US', voice: 'Puck' })).fields).toEqual({ voice: 'Puck' })
    expect(presetKeys('kp')).toEqual(expect.arrayContaining(['ballPrompt', 'ballTool']))
  })
  it('рация pl и en — общие настройки курса у каждой свои (talkptt, en_talkptt); старый talkptt2 читается как en_talkptt', () => {
    setPresets({ talkptt: { voice: 'KP' }, en_talkptt: { voice: 'EN' } })
    expect(talkCfg({ ptt: true }).voice).toBe('KP')
    expect(talkCfg({ ptt: true, lang: 'en-US' }).voice).toBe('EN')
    setPresets({ talkptt: { voice: 'KP' } })
    expect(talkCfg({ ptt: true, lang: 'en-US' })).toMatchObject({ voice: 'Kore', lang: 'en-US', guard: 'Please reply only in English.' })          // у en_talkptt своих настроек нет — умолчания кода
    expect(presetJson('en_talkptt')).not.toMatchObject({ voice: 'KP' })
    setPresets({ talkptt2: { voice: 'OLD' } })
    expect(talkCfg({ ptt: true, lang: 'en-US' }).voice).toBe('OLD')
  })
  it('роль и первая реплика курса на чужом языке у польской рации не берутся — умолчания польские', () => {
    setPresets({ talkptt: { opener: "Hello! Let's talk about traveling in Spain. Have you ever been to Spain, or is it on your travel bucket list?" }, 'talkptt-1': { prompt: 'Jesteś życzliwą nauczycielką.' } })
    expect(talkCfg({ ptt: true, pv: 1 })).toMatchObject({ opener: 'Dzień dobry. Proszę zacząć rozmowę.', prompt: 'Jesteś życzliwą nauczycielką.' })
    setPresets({ talkptt: { opener: 'Dzień dobry! Proszę zacząć.' } })
    expect(talkCfg({ ptt: true }).opener).toBe('Dzień dobry! Proszę zacząć.')
  })
  it('испанский — свой тип: es_talk, es_talkptt; язык из пресета не меняется', () => {
    setPresets({ es_talkptt: { voice: 'Puck' }, talkptt: { lang: 'es-ES' } })
    expect(talkCfg({ ptt: true, lang: 'es-ES' })).toMatchObject({ lang: 'es-ES', voice: 'Puck', guard: 'Responde solo en español.' })
    expect(talkCfg({ ptt: true }).lang).toBe('pl-PL')
  })
})

describe('прежний ID плитки kpblurtext5', () => {
  it('настройки и пресеты курса переезжают под kp; новое имя главнее старого', async () => {
    const { renameKeys } = await import('./presets')
    expect(renameKeys({ kpblurtext5: { pass: 70 }, 'kpblurtext5-2': { name: 'A' } })).toEqual({ kp: { pass: 70 }, 'kp-2': { name: 'A' } })
    expect(renameKeys({ kpblurtext5: { pass: 70 }, kp: { pass: 80 } })).toEqual({ kp: { pass: 80 } })
    const same = { kp: {} }; expect(renameKeys(same)).toBe(same)
  })
})
