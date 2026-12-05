// «Live · текст под блюром · поток + Transcribe» (02.12.2026): у Live кириллица — берём Transcribe, иначе Live — utils/kpstt.js
import { describe, it, expect } from 'vitest'
import { pickSaid, pickTr, hasForeign } from './kpstt'
import { saidCover } from './kpball'

const LIVE_CYR = 'Миколайки обходимо 6 грудня'
const STT_PL = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa Miry.'

describe('kpstt', () => {
  it('hasForeign: кириллица — да, польский — нет', () => {
    expect(hasForeign(LIVE_CYR)).toBe(true)
    expect(hasForeign(STT_PL)).toBe(false)
    expect(hasForeign('6 grudnia')).toBe(false)
  })
  it('у Live кириллица, Transcribe что-то расслышал → берём Transcribe как есть', () => {
    const r = pickSaid(LIVE_CYR, STT_PL)
    expect(r.src).toBe('stt'); expect(r.said).toBe(STT_PL)
  })
  it('у Live польский → Live, Transcribe не трогает', () => {
    expect(pickSaid('Dzieci otrzymują drobne prezenty', STT_PL).src).toBe('live')
  })
  it('Transcribe ничего не расслышал → Live как было', () => {
    expect(pickSaid(LIVE_CYR, '').src).toBe('live'); expect(pickSaid(LIVE_CYR, '').said).toBe(LIVE_CYR)
  })
  it('Live без текста, Transcribe есть → Transcribe', () => {
    expect(pickSaid('', STT_PL).src).toBe('stt')
  })
  it('источник Live, Transcribe есть → alt = текст Transcribe (слова эталона ищем и в нём)', () => {
    const r = pickSaid('biskupa Smyry świętego Mikołaja', 'podczas biskupa z Miry Świętego Mikołaja.')
    expect(r.src).toBe('live'); expect(r.said).toBe('biskupa Smyry świętego Mikołaja'); expect(r.alt).toBe('podczas biskupa z Miry Świętego Mikołaja.')
  })
  it('источник Transcribe или Transcribe пустой → alt пустой', () => {
    expect(pickSaid(LIVE_CYR, STT_PL).alt).toBe(''); expect(pickSaid('Dzieci otrzymują', '').alt).toBe('')
  })
  // kpblurtext5 (ballTr, 05.12.2026): только Transcribe, текст Live не берётся
  it('pickTr: берёт только Transcribe, даже если у Live польский текст', () => {
    const r = pickTr(STT_PL)
    expect(r.src).toBe('stt'); expect(r.said).toBe(STT_PL); expect(r.alt).toBe(''); expect(r.strict).toBe(true)
  })
  it('pickTr: Transcribe пустой → said пустой и strict (не «Live как было»)', () => {
    const r = pickTr('  '); expect(r.said).toBe(''); expect(r.strict).toBe(true)
  })
  it('saidCover: strict + пустой said не открывает ни слова, обычный пустой said — весь кусок', () => {
    const ideal = 'Dzieci otrzymują drobne prezenty od świętego Mikołaja.'
    const ref = 'Dzieci otrzymują drobne prezenty'
    expect(saidCover(ideal, [{ ref, said: '', strict: true }]).pct).toBe(0)
    expect(saidCover(ideal, [{ ref, said: '' }]).pct).toBeGreaterThan(0)
    expect(saidCover(ideal, [{ ref, said: 'dzieci otrzymują prezenty', strict: true }]).pct).toBeGreaterThan(0)
  })
})
