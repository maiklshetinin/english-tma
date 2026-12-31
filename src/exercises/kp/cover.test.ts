// Прямое совпадение: слова эталона открываются по расшифровке речи (kp/cover.js)
import { describe, it, expect } from 'vitest'
import { directCover } from './cover'

const on = (r: any) => r.words.filter((_: any, i: number) => r.hit[i]).map((x: any) => x.w)
const at = (r: any, w: string) => r.words.findIndex((x: any) => x.w === w)

describe('directCover', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry. Dzieci dostają prezenty w butach.'
  it('нет расшифровки — ничего не открыто', () => {
    const r = directCover(ideal, ''); expect(r.pct).toBe(0); expect(r.matched).toBe(0)
  })
  it('польские буквы: открываются слова, «na», «z», «w» — только рядом с открытыми', () => {
    const r = directCover(ideal, 'Mikołajki obchodzimy szóstego grudnia na cześć świętego Mikołaja biskupa z Miry')
    expect(on(r)).toEqual(expect.arrayContaining(['Mikołajki', 'obchodzimy', '6', 'grudnia', 'na', 'cześć', 'świętego', 'Mikołaja,', 'biskupa', 'z', 'Miry.']))
    expect(on(r)).not.toContain('Dzieci'); expect(on(r)).not.toContain('prezenty'); expect(on(r)).not.toContain('w')
  })
  it('кириллица не открывает ничего', () => { expect(directCover(ideal, 'Миколайки обходимо 6 грудня').matched).toBeLessThanOrEqual(1) })
  it('цифра в речи — слово в эталоне («cztery» ↔ «4»)', () => {
    expect(on(directCover('Adwent trwa cztery tygodnie.', 'trwa 4 tygodnie'))).toContain('cztery')
  })
  it('сказанное «w» открывается и без соседей', () => {
    expect(on(directCover('Dzieci dostają prezenty w butach.', 'w'))).toEqual(['w'])
  })
  it('missed: непокрытый хвост', () => {
    expect(directCover('Mikołajki obchodzimy grudnia. Dzieci dostają prezenty.', 'Mikołajki obchodzimy grudnia').missed).toEqual(['Dzieci dostają prezenty.'])
  })
})

describe('directCover: слабая проверка', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  it('«Mikołajki» не открывает заодно «Mikołaja»', () => { expect(on(directCover(ideal, 'Mikołajki'))).toEqual(['Mikołajki']) })
  it('«Mikołaja» открывает «Mikołaja,», а не «Mikołajki»', () => { expect(on(directCover(ideal, 'Mikołaja')).includes('Mikołajki')).toBe(false) })
  it('окончание: «biskup» = «biskupa»; без диакритики тоже', () => {
    expect(on(directCover(ideal, 'biskup swietego')).sort()).toEqual(['biskupa', 'świętego'].sort())
  })
  it('одно слово речи — одно слово эталона', () => {
    expect(on(directCover('Dzieci lubią prezenty. Prezenty są pod poduszką.', 'prezenty'))).toEqual(['prezenty.'])
  })
})

describe('directCover: открытое не закрывается', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  it('prev держит открытые слова, даже когда расшифровка очистилась', () => {
    const a = directCover(ideal, 'Mikołajki obchodzimy grudnia'); expect(a.matched).toBeGreaterThan(0)
    const b = directCover(ideal, '', a.hit); expect(b.hit).toEqual(a.hit); expect(b.pct).toBe(a.pct)
  })
  it('новые слова добавляются к открытым', () => {
    const a = directCover(ideal, 'Mikołajki'); const b = directCover(ideal, 'biskupa', a.hit)
    expect(b.matched).toBe(a.matched + 1)
  })
})

describe('directCover: не совпали 1–2 последние буквы', () => {
  const ideal = 'Mikołajki obchodzimy 6 grudnia na cześć świętego Mikołaja, biskupa z Miry.'
  it('«świętej» открывает «świętego», размыты последние 2 буквы', () => {
    const r = directCover(ideal, 'swietej'); const i = at(r, 'świętego')
    expect(r.hit[i]).toBe(true); expect(r.tail[i]).toBe(2)
  })
  it('потом сказано целиком — размытие снимается', () => {
    const a = directCover(ideal, 'swietej'); const b = directCover(ideal, 'swietego', a.hit, a.tail)
    expect(b.tail[at(b, 'świętego')]).toBe(0)
  })
  it('«Mikołajki» по-прежнему не открывает «Mikołaja»', () => { const r = directCover(ideal, 'Mikołajki'); expect(r.hit[at(r, 'Mikołaja,')]).toBe(false) })
})

describe('directCover: одно слово речи — одно слово эталона (в т.ч. с прошлого раза)', () => {
  const ideal = 'Pisanka to malowane jajko wielkanocne. Jajko jest symbolem życia.'
  it('слово «jajka» один раз не открывает оба «jajko»', () => {
    const a = directCover(ideal, 'A pisanka jajke')
    const b = directCover(ideal, 'A pisanka jest malowana na różne wzory jajka.', a.hit, a.tail)
    expect(b.hit[at(b, 'Jajko')]).toBe(false)
  })
  it('marks: подсвечены слова речи, по которым открыто слово', () => {
    expect(directCover(ideal, 'a pisanka xyz').marks.filter((m: any) => m.on).map((m: any) => m.w)).toEqual(['pisanka'])
  })
})

describe('directCover: подсветка короткого слова — одно на одно', () => {
  it('«na» сказано дважды, открыто одно — подсвечено одно, у открытого соседа', () => {
    const r = directCover('Pisanka to malowane na różne kolory jajka.', 'Pisanka jest malowane na różne wzory jajka. na różne kolory')
    expect(r.marks.filter((m: any) => m.on && m.w === 'na').length).toBe(1)
    expect(r.marks[3].on).toBe(true)
  })
})

describe('directCover: повторы в расшифровке', () => {
  const ideal = 'Kraszanka jest jajko barwione na jednolity kolor. Pisanki i kraszanki symbolizują życie.'
  it('повтор куска открывает похожее слово дальше по эталону', () => {
    const t = 'Także jest kraszanka. Jajko barwione na jednolity kolor. Także jest kraszanka. Jajko barwione na jednolity kolor.'
    const r = directCover(ideal, t)
    expect(r.hit[at(r, 'kraszanki')]).toBe(true)
  })
  it('обычная речь без повторов — как раньше', () => {
    expect(directCover(ideal, 'Jajko barwione na jednolity kolor').matched).toBeGreaterThanOrEqual(5)
  })
  it('«kolory kolory» подряд — второе открывает «kolor» дальше', () => {
    const r = directCover('Pisanka na różne kolory. Jajko na jednolity kolor.', 'Pisanka na różne kolory kolory')
    expect(r.hit[at(r, 'kolor.')]).toBe(true)
  })
})

describe('directCover: дефис и тире', () => {
  const ideal = 'I wojna światowa trwała w latach 1914-1918.'
  it('даты через дефис открываются по отдельности', () => {
    expect(on(directCover(ideal, 'wojna światowa trwała w latach 1914'))).toContain('1914-')
    expect(on(directCover(ideal, 'w latach 1914 1918'))).toEqual(expect.arrayContaining(['1914-', '1918.']))
  })
  it('в расшифровке дефис или тире тоже не мешает', () => {
    for (const t of ['1914-1918', '1914–1918']) expect(on(directCover(ideal, t))).toEqual(expect.arrayContaining(['1914-', '1918.']))
  })
  it('слова через дефис', () => {
    expect(directCover('Stosunki polsko-niemieckie.', 'stosunki polsko niemieckie').pct).toBe(100)
  })
})

describe('directCover: короткие слова без соседей', () => {
  const ideal = 'Rządził 5 dni. Po nim prezydentem został Wojciechowski. Po nim był kryzys.'
  const open = (t: string) => on(directCover(ideal, t))
  it('«po nim» открывает первую пару, повтор — вторую', () => {
    expect(open('po nim')).toEqual(['Po', 'nim'])
    expect(open('po nim po nim')).toEqual(['Po', 'nim', 'Po', 'nim'])
  })
  it('пересчёт с уже открытыми не открывает лишнего', () => {
    const a = directCover(ideal, 'po nim'); expect(directCover(ideal, 'po nim', a.hit, a.tail).hit).toEqual(a.hit)
  })
})
