// Прямое совпадение (бывшее kpblurtext5): слова эталона ищем прямо в расшифровке речи ученика (Transcribe Live) и открываем слово, если оно там есть.
// Чистые функции (импорт только rich.js) (тест: cover.test.ts).
// Правила (31.12.2026):
//  1) любое слово, и короткое тоже, открывается само; сказано один раз — открыто первое такое в эталоне, повторили — следующее;
//  2) слово из 5+ букв засчитывается и с другим окончанием, короткое — только точно;
//  3) совсем короткое (1–2 буквы) открывается и без произнесения, если зажато между двумя открытыми (ASR их часто глотает);
//  4) числа: цифра в эталоне ↔ числительное словом в расшифровке («6» ↔ «szóstego») и наоборот («cztery» ↔ «4»).
import { plain } from './rich'
const stemD = (w) => String(w).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5)
const lowD = (w) => String(w).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '')
const plainD = (t) => plain(t).replace(/^• /gm, '- ')
// дефис и тире не склеивают слова: «1914-1918» — это два слова, каждое открывается само (в эталоне и в расшифровке). «e-mail», «6-go» не делим
const DASH = /(?<=[\p{L}\p{N}]{2}[-‐‑–—])(?=[\p{L}\p{N}]{2})/u
const splitD = (t) => String(t).split(/\s+/).flatMap((c) => c.split(DASH).map((w, k, a) => ({ w, g: k < a.length - 1 }))).filter((x) => x.w)          // g — после слова нет пробела
const NUMP = { 0: ['zer'], 1: ['jed', 'pierw'], 2: ['dwa', 'dwie', 'dwó', 'dwu', 'drug'], 3: ['trzy', 'trzec', 'trzej'], 4: ['czter', 'czwar'], 5: ['pięć', 'pięci', 'piąt'],
  6: ['sześ', 'szóst'], 7: ['siedem', 'siedmi', 'siódm'], 8: ['osiem', 'ośmi', 'ósm'], 9: ['dziewię', 'dziewią'], 10: ['dziesię', 'dziesią'], 11: ['jedena'], 12: ['dwuna'], 13: ['trzyna'],
  14: ['czterna'], 15: ['piętna'], 16: ['szesna'], 17: ['siedemna'], 18: ['osiemna'], 19: ['dziewiętna'], 20: ['dwadzie', 'dwudzie'], 30: ['trzydzie'], 40: ['czterdzie'],
  50: ['pięćdzie'], 60: ['sześćdzie'], 70: ['siedemdzie'], 80: ['osiemdzie'], 90: ['dziewięćdzie'], 100: ['sto', 'set'], 1000: ['tysi'] }
const numPre = (t) => { const n = +t; if (NUMP[n]) return NUMP[n]; if (n > 20 && n < 100) return [...(NUMP[n - (n % 10)] ?? []), ...(NUMP[n % 10] ?? [])]; return [] }

// английские числа — только целым словом («ten» не должно открываться на «tennis»)
const EN1 = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const EN1o = 'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ')
const EN10 = [, , 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
function numEn(n) {
  if (n < 20) return EN1[n] ? [EN1[n], EN1o[n]] : []
  if (n === 100) return ['hundred']
  if (n === 1000) return ['thousand']
  const a = EN10[Math.floor(n / 10)], u = n % 10
  if (n > 99 || !a) return []
  return u ? [a, EN1[u], EN1o[u], a + EN1[u], a + EN1o[u]] : [a, a.slice(0, -1) + 'ieth']
}
const numOf = (w, en) => (en ? /^(\d+)(st|nd|rd|th)?$/ : /^(\d+)$/).exec(w)?.[1]
// сокращения: в эталоне «don't», а расшифровка написала «do not» — склеиваем (только если в эталоне нет полной формы)
const SHORT = [["don't", 'do not'], ["doesn't", 'does not'], ["didn't", 'did not'], ["isn't", 'is not'], ["aren't", 'are not'], ["wasn't", 'was not'], ["can't", 'can not'], ["can't", 'cannot'],
  ["won't", 'will not'], ["haven't", 'have not'], ["I'm", 'I am'], ["it's", 'it is'], ["that's", 'that is'], ["I've", 'I have'], ["I'll", 'I will']]
function shorten(text, ideal) {
  const id = ideal.replace(/’/g, "'").toLowerCase()
  return SHORT.reduce((t, [s, full]) => {
    const has = (x) => new RegExp(`\\b${x}\\b`, 'i').test(id)
    return has(s) && !has(full) ? t.replace(new RegExp(`\\b${full}\\b`, 'gi'), s) : t
  }, text)
}

const foldD = (w) => lowD(w).normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l')          // без диакритики: «Mikołaja» = «Mikolaja» (распознавание часто их теряет)
/** Слово речи t подходит слову эталона w: то же слово или одно — начало другого (окончание: «biskup» = «biskupa», разница ≤ 3 буквы).
 *  Только так: «Mikołajki» и «Mikołaja» — РАЗНЫЕ слова (общее начало «Mikołaj» ещё не совпадение), раньше по первым 5 буквам открывались оба */
const sameWord = (w, t) => { if (w === t) return true; const [a, b] = w.length <= t.length ? [w, t] : [t, w]; return a.length >= 5 && b.length - a.length <= 3 && b.startsWith(a) }

// ── Номера пунктов («1.» … «10.» в начале строки) ──
// Сказал номер — цифрой или словом («dwa», «drugi», «drugiej») — открылся ОДИН такой номер, первый по тексту; сказал ещё раз — следующий.
// Формы перечислены целиком: «czwartek», «piątek», «dwanaście» номерами не считаются (без диакритики, как после foldD)
const ORD = '(y|a|e|ego|ej|ym)'
const POINT_PL = ['jed(en|na|no|nego|nej|nym)|pierwsz(y|a|e|ego|ej|ym)', 'dwa|dwie|dwoch|dwu|drug(i|a|ie|iego|iej|im)', 'trzy|trzech|trzec(i|ia|ie|iego|iej|im)',
  'cztery|czterech|czwart' + ORD, 'piec|pieciu|piat' + ORD, 'szesc|szesciu|szost' + ORD, 'siedem|siedmiu|siodm' + ORD, 'osiem|osmiu|osm' + ORD,
  'dziewiec|dziewieciu|dziewiat' + ORD, 'dziesiec|dziesieciu|dziesiat' + ORD].map((x) => new RegExp(`^(${x})$`))
// «dwudziestego czwartego», «dwa tysiące», «pierwszego maja» — это число или дата из рассказа, не номер пункта
const BEFORE = /^(dwadziesc|dwudziest|trzydzie|czterdzie|piecdzie|szescdzie|siedemdzie|osiemdzie|dziewiecdzie|sto$|dwiescie|trzysta|czterysta|\p{L}+set$|tysi|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)/u
const AFTER = /^(tysi|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia)/
const pointSaid = (list, j, n, en) => {
  const t = list[j]
  if (numOf(t, en) === String(n)) return true
  if (!(en ? numEn(n).includes(t) : POINT_PL[n - 1].test(t))) return false
  return !BEFORE.test(list[j - 1] ?? '') && (en || !AFTER.test(list[j + 1] ?? ''))
}
/** Номера слов эталона, которые — номера пунктов: «1.» … «10.» (или «1)») первым в строке */
function pointsOf(text) {
  const at = new Map(); let i = 0
  for (const line of text.split('\n')) {
    const ws = splitD(line).filter((x) => stemD(x.w)), m = /^(10|[1-9])[.)]$/.exec(ws[0]?.w ?? '')
    if (m) at.set(i, +m[1])
    i += ws.length
  }
  return at
}

/** Слова эталона, открытые по совпадению с расшифровкой. text — строка расшифровки.
 *  Слабая проверка (05.12.2026): сказанное слово открывает ОДНО слово эталона — каждое слово речи «тратится»,
 *  поэтому «Mikołajki» не откроет заодно и «Mikołaja», а одно «Mikołaja» — только первое такое слово эталона, не все.
 *  prev — boolean[] открытых ранее слов: они остаются открытыми.
 *  tail[i] — сколько последних букв открытого слова размыто (не совпали); prevTail — то же с прошлого раза.
 *  → { pct, hit: boolean[], tail: number[], words: [{ w, s }], missed: string[], items: [], matched: число открытых слов, marks: [{ w, on }] }
 *  Повторы в расшифровке засчитываются все (31.12.2026): сказал слово ещё раз — открывается следующее такое же в эталоне. */
export function directCover(ideal, text, prev = [], prevTail = [], lang = 'pl-PL') {
  const en = lang === 'en-US'
  const nums = (d) => (en ? numEn(+d) : numPre(d)), numHit = (t, p) => (en ? t === p : t.startsWith(foldD(p)))
  const words = splitD(plainD(ideal)).map(({ w, g }) => ({ w, g, s: stemD(w) })).filter((x) => x.s)
  const said0 = splitD(en ? shorten(String(text ?? ''), String(ideal ?? '')) : String(text ?? '')), raw = said0.map((x) => x.w)
  const list = raw.map(foldD)          // выровнено с raw (пустые после свёртки — как есть)
  const pool = list.map((t) => ({ t, used: false, on: false }))          // on — подсветить в чате (зачтено)
  const hit = words.map((_, i) => !!prev?.[i]), tail = words.map((_, i) => (prev?.[i] ? prevTail?.[i] || 0 : 0))          // 06.12.2026: prev — уже открытые слова: открытое не закрывается (расшифровка могла измениться/очиститься)
  const sentEnd = (j) => /[.!?]$/.test(words[j].w)          // слово последнее в предложении
  const near = (i) => [i - 1 >= 0 && !sentEnd(i - 1) ? i - 1 : -1, i + 1 < words.length && !sentEnd(i) ? i + 1 : -1].filter((j) => j >= 0)
  // слово эталона берёт себе слово речи: сначала точное, потом с другим окончанием; взяли — другим словам эталона оно уже не достанется
  const take = (fw) => { const t = pool.find((x) => !x.used && x.t === fw) || pool.find((x) => !x.used && sameWord(fw, x.t)); if (!t) return false; t.used = t.on = true; return true }
  // 0) номера пунктов — раньше всех слов: они и в тексте стоят раньше
  const points = pointsOf(plainD(ideal))
  points.forEach((n, i) => {
    const j = pool.findIndex((x, k) => !x.used && pointSaid(list, k, n, en))
    if (j >= 0) { pool[j].used = pool[j].on = true; hit[i] = true }
  })
  // Числа тоже «тратят» сказанное: одно сказанное — одно место в эталоне.
  // Часть числа — варианты его начала («24» = «dwudziest…» + «czwart…»); сказанное цифрами помнит, какие части ещё не отданы
  const partsOf = (n) => (!en && n > 20 && n < 100 && n % 10 ? [numPre(n - (n % 10)), numPre(n % 10)] : [nums(n)]).filter((p) => p.length)
  const left = new Map()
  const takeNum = (num) => {
    const same = pool.find((x) => !x.used && numOf(x.t, en) === num)
    if (same) { same.used = same.on = true; return true }
    const found = []
    for (const part of partsOf(+num)) {
      const t = pool.find((x) => !x.used && !found.includes(x) && x.t && part.some((p) => numHit(x.t, p)))
      if (!t) return false
      found.push(t)
    }
    for (const t of found) t.used = t.on = true
    return found.length > 0
  }
  // в эталоне слово-числительное («drugim»), а расшифровка написала цифру («2»)
  const takeDigit = (fw) => pool.some((t) => {
    const n = numOf(t.t, en); if (!n || (t.used && !left.has(t))) return false
    const parts = left.get(t) ?? partsOf(+n), k = parts.findIndex((part) => part.some((p) => numHit(fw, p)))
    if (k < 0) return false
    left.set(t, parts.filter((_, m) => m !== k)); t.used = t.on = true
    return true
  })
  // 1) сильные: 5+ букв, числа
  words.forEach((x, i) => {
    if (points.has(i)) return
    const lw = lowD(x.w), fw = foldD(x.w)
    const num = numOf(lw, en)
    if (num) { if (takeNum(num)) hit[i] = true; return }
    if (take(fw)) { hit[i] = true; tail[i] = 0 }          // сказано целиком — размытие снимается
    else if (fw.length >= 3 && takeDigit(fw)) hit[i] = true
  })
  // 1б) 06.12.2026: «почти слово» — не совпали 1–2 ПОСЛЕДНИЕ буквы (5+ букв, общее начало ≥ 3 и ≥ длина−2): слово открывается, а несовпавшие последние буквы остаются размытыми (tail[i] — сколько).
  // Уже открытое с размытым хвостом (в т.ч. из прошлого раза) тоже «тратит» своё слово речи — иначе то же слово речи открыло бы ещё одно слово эталона
  words.forEach((x, i) => {
    if (hit[i] && !tail[i]) return
    const fw = foldD(x.w); if (fw.length < 5) return
    for (const t of pool) {
      if (t.used) continue
      let cp = 0; while (cp < fw.length && cp < t.t.length && fw[cp] === t.t[cp]) cp++
      if (cp >= 3 && fw.length - cp >= 1 && fw.length - cp <= 2 && t.t.length - cp <= 3) {
        const nt = fw.length - cp; tail[i] = hit[i] ? Math.min(tail[i], nt) : nt; hit[i] = true; t.used = t.on = true
        return
      }
    }
  })
  // 1в) английский: коротких слов много — 3 слова эталона подряд, сказанные подряд, открываются целиком («I woke up»)
  if (en) {
    const said = list.filter(Boolean)
    const eq = (w, t) => { const n = numOf(lowD(w), en); return n ? numOf(t, en) === n || nums(n).includes(t) : foldD(w) === t }
    for (let i = 0; i + 2 < words.length; i++) if (!sentEnd(i) && !sentEnd(i + 1) && said.some((_, j) => [0, 1, 2].every((k) => said[j + k] && eq(words[i + k].w, said[j + k])))) hit[i] = hit[i + 1] = hit[i + 2] = true
  }
  // 2) 1–2 буквы («w», «z») распознавание часто глотает: открываем, если слово зажато между двумя открытыми
  const h2 = [...hit]
  words.forEach((x, i) => {
    if (!hit[i] && !points.has(i) && foldD(x.w).length < 3 && i > 0 && !sentEnd(i - 1) && h2[i - 1] && !sentEnd(i) && h2[i + 1]) hit[i] = true
  })
  const marks = raw.map((w, j) => ({ w, g: said0[j].g, on: pool[j].on }))
  const missed = []; let run = []
  const end = () => { if (run.length >= 3) missed.push(run.map((x, k) => x.w + (x.g || k === run.length - 1 ? '' : ' ')).join('').replace(/[,;:]$/, '')); run = [] }
  words.forEach((x, i) => { if (hit[i]) end(); else { run.push(x); if (/[.!?]$/.test(x.w)) end() } }); end()
  const matched = hit.filter(Boolean).length
  return { pct: words.length ? Math.round((matched / words.length) * 100) : 0, hit, tail, words, missed, items: [], matched, marks }
}
