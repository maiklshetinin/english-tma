// «Live · текст под блюром · поток + Transcribe» (02.12.2026): у Live кириллица — берём Transcribe, иначе Live — exercises/kp/kpstt.js
import { describe, it, expect } from 'vitest'
import { pickSaid, pickTr, hasForeign } from './kpstt'
import { saidCover } from '../../utils/kpball'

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

// kpblurtext5 (ballTr, 05.12.2026): слова эталона открываются прямо по двум расшифровкам
import { directCover } from './kpstt'
describe('directCover', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry. Dzieci dostają prezenty w butach.'
  it('нет расшифровок — ничего не открыто', () => {
    const r = directCover(ideal, ['', '']); expect(r.pct).toBe(0); expect(r.matched).toBe(0)
  })
  it('Transcribe польскими буквами: открываются слова, «na», «z», «w» — только рядом с открытыми', () => {
    const r = directCover(ideal, ['', 'Mikołajki obchodzimy szóstego grudnia na cześć świętego Mikołaja biskupa z Miry'])
    const on = r.words.filter((_, i) => r.hit[i]).map((x) => x.w)
    expect(on).toEqual(expect.arrayContaining(['Mikołajki', 'obchodzimy', '6', 'grudnia', 'na', 'cześć', 'świętego', 'Mikołaja,', 'biskupa', 'z', 'Miry.']))
    expect(on).not.toContain('Dzieci'); expect(on).not.toContain('prezenty'); expect(on).not.toContain('w')
  })
  it('слово есть только у Live (Transcribe не расслышал) — тоже открывается', () => {
    const r = directCover(ideal, ['dzieci dostają prezenty', ''])
    expect(r.words.filter((_, i) => r.hit[i]).map((x) => x.w)).toEqual(expect.arrayContaining(['Dzieci', 'prezenty']))
  })
  it('кириллица не открывает ничего', () => { expect(directCover(ideal, ['Миколайки обходимо 6 грудня', '']).matched).toBeLessThanOrEqual(1) })
  it('цифра у Live — слово в эталоне («cztery» ↔ «4»)', () => {
    const r = directCover('Adwent trwa cztery tygodnie.', ['trwa 4 tygodnie', ''])
    expect(r.words.filter((_, i) => r.hit[i]).map((x) => x.w)).toContain('cztery')
  })
  it('предлог «w» без соседей не открывается случайно', () => {
    const r = directCover('Dzieci dostają prezenty w butach.', ['w', 'w']); expect(r.matched).toBe(0)
  })
  it('missed: непокрытый хвост', () => {
    const r = directCover('Mikołajki obchodzimy grudnia. Dzieci dostają prezenty.', ['Mikołajki obchodzimy grudnia', ''])
    expect(r.missed).toEqual(['Dzieci dostają prezenty.'])
  })
})

describe('directCover: слабая проверка', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  const on = (r: any) => r.words.filter((_: any, i: number) => r.hit[i]).map((x: any) => x.w)
  it('«Mikołajki» не открывает заодно «Mikołaja»', () => {
    const r = directCover(ideal, ['Mikołajki', 'Mikołajki']); expect(on(r)).toEqual(['Mikołajki'])
  })
  it('«Mikołaja» открывает «Mikołaja,», а не «Mikołajki»', () => {
    expect(on(directCover(ideal, ['Mikołaja', ''])).includes('Mikołajki')).toBe(false)
  })
  it('окончание: «biskup» = «biskupa»; без диакритики тоже', () => {
    expect(on(directCover(ideal, ['biskup swietego', ''])).sort()).toEqual(['biskupa', 'świętego'].sort())
  })
  it('одно слово речи — одно слово эталона', () => {
    const r = directCover('Dzieci lubią prezenty. Prezenty są pod poduszką.', ['prezenty', '']); expect(on(r)).toEqual(['prezenty.'])
  })
})

describe('directCover: открытое не закрывается', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  it('prev держит открытые слова, даже когда расшифровка очистилась', () => {
    const a = directCover(ideal, ['Mikołajki obchodzimy grudnia', ''])
    expect(a.matched).toBeGreaterThan(0)
    const b = directCover(ideal, ['', ''], a.hit)
    expect(b.hit).toEqual(a.hit); expect(b.pct).toBe(a.pct)
  })
  it('новые слова добавляются к открытым', () => {
    const a = directCover(ideal, ['Mikołajki', ''])
    const b = directCover(ideal, ['biskupa', ''], a.hit)
    expect(b.matched).toBe(a.matched + 1)
  })
})

describe('directCover: не совпали 1–2 последние буквы', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  it('«świętej» открывает «świętego», размыты последние 2 буквы', () => {
    const r = directCover(ideal, ['swietej', ''] ); const i = r.words.findIndex((x: any) => x.w === 'świętego')
    expect(r.hit[i]).toBe(true); expect(r.tail[i]).toBe(2)
  })
  it('потом сказано целиком — размытие снимается', () => {
    const a = directCover(ideal, ['swietej', '']); const b = directCover(ideal, ['swietego', ''], a.hit, a.tail)
    expect(b.tail[b.words.findIndex((x: any) => x.w === 'świętego')]).toBe(0)
  })
  it('«Mikołajki» по-прежнему не открывает «Mikołaja»', () => {
    const r = directCover(ideal, ['Mikołajki', '']); expect(r.hit[r.words.findIndex((x: any) => x.w === 'Mikołaja,')]).toBe(false)
  })
})

describe('directCover: одно слово речи — одно слово эталона (в т.ч. с прошлого раза)', () => {
  const ideal = 'Pisanka to malowane jajko wielkanocne. Jajko jest symbolem życia.'
  it('слово «jajka» один раз не открывает оба «jajko»', () => {
    const a = directCover(ideal, ['', 'A pisanka jajke'])
    const b = directCover(ideal, ['', 'A pisanka jest malowana na różne wzory jajka.'], a.hit, a.tail)
    expect(b.hit[b.words.findIndex((x: any) => x.w === 'Jajko')]).toBe(false)
  })
  it('marks: подсвечены слова речи, по которым открыто слово', () => {
    const r = directCover(ideal, ['', 'a pisanka xyz'])
    expect(r.marks[1].filter((m: any) => m.on).map((m: any) => m.w)).toEqual(['pisanka'])
  })
})

describe('directCover: подсветка короткого слова — одно на одно', () => {
  it('«na» сказано дважды, открыто одно — подсвечено одно, у открытого соседа', () => {
    const r = directCover('Pisanka to malowane na różne kolory jajka.', ['', 'Pisanka jest malowane na różne wzory jajka. na różne kolory'])
    expect(r.marks[1].filter((m: any) => m.on && m.w === 'na').length).toBe(1)
    expect(r.marks[1][3].on).toBe(true)
  })
})

describe('directCover: src — какая расшифровка открыла слово', () => {
  it('1 — Live, 2 — Transcribe, 3 — обе; с прошлого раза сохраняется', () => {
    const ideal = 'Pisanka to malowane na różne kolory jajka.'
    const r = directCover(ideal, ['Pisanka jajka', 'Pisanka kolory'])
    const at = (w: string) => r.words.findIndex((x: any) => x.w === w)
    expect(r.src[at('Pisanka')]).toBe(3); expect(r.src[at('kolory')]).toBe(2); expect(r.src[at('jajka.')]).toBe(1)
    expect(directCover(ideal, ['', ''], r.hit, r.tail, r.src).src).toEqual(r.src)
  })
})

describe('directCover: две расшифровки — одна речь (выравнивание)', () => {
  const ideal = 'Mikołajki obchodzimy w grudniu. Święto Mikołaja biskupa z Miry jest piękne.'
  it('переврaнное слово от опоздавшей расшифровки не открывает похожее слово дальше', () => {
    const a = directCover(ideal, ['Mikołajki obchodzimy', ''])
    const b = directCover(ideal, ['Mikołajki obchodzimy', 'Mikołaja obchodzimy'], a.hit, a.tail, a.src)
    expect(b.hit[b.words.findIndex((x: any) => x.w === 'Mikołaja')]).toBe(false)
  })
  it('слово, услышанное только одной расшифровкой, по-прежнему открывается', () => {
    const r = directCover(ideal, ['Mikołajki', 'Mikołajki biskupa'])
    expect(r.hit[r.words.findIndex((x: any) => x.w === 'biskupa')]).toBe(true)
  })
})

describe('directCover: эхо — Live повторяет уже сказанное', () => {
  const ideal = 'Kraszanka jest jajko barwione na jednolity kolor. Pisanki i kraszanki symbolizują życie.'
  it('повтор куска (3+ слов) не открывает похожее слово дальше по эталону', () => {
    const live = 'Także jest kraszanka. Jajko barwione na jednolity kolor. Także jest kraszanka. Jajko barwione na jednolity kolor.'
    const r = directCover(ideal, [live, ''])
    expect(r.hit[r.words.findIndex((x: any) => x.w === 'kraszanki')]).toBe(false)
    expect(r.marks[0].some((m: any) => m.echo)).toBe(true)
  })
  it('обычная речь без повторов — как раньше', () => {
    const r = directCover(ideal, ['Jajko barwione na jednolity kolor', ''])
    expect(r.matched).toBeGreaterThanOrEqual(5)
  })
})

describe('directCover: uniq — слово от Live принимается один раз', () => {
  const ideal = 'Pisanka to malowane na różne kolory jajko. Kraszanka jest jajko barwione na jednolity kolor. Pisanki i kraszanki symbolizują życie.'
  it('Live повторяет — повторы не открывают другие слова', () => {
    const live = 'Pisanka jest malowana na różne kolory kolory jajko Pisanka jest malowana na różne kolory jajko'
    const r = directCover(ideal, [live, ''], [], [], [], { uniq: [true, false] })
    expect(r.hit[r.words.findIndex((x: any) => x.w === 'kolor')]).toBe(false)
    expect(r.marks[0].filter((m: any) => m.echo).length).toBeGreaterThan(0)
  })
})

describe('directCover: заикание', () => {
  it('«kolory kolory» подряд — второе не открывает «kolor» дальше', () => {
    const r = directCover('Pisanka na różne kolory. Jajko na jednolity kolor.', ['', 'Pisanka na różne kolory kolory'])
    expect(r.hit[r.words.findIndex((x: any) => x.w === 'kolor.')]).toBe(false)
  })
})
