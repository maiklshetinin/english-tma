// Оформление эталона: **жирный**, _курсив_, ==оранжевый==, __подчёркнутый__, {#a1b2c3:…} (свой цвет), {red:…} {green:…} {blue:…}, «• » — пункт. Чистые функции, без импортов.
export const COLORS = { orange: '#cd8a30', red: '#db153b', green: '#2e7d32', blue: '#1fadff' }
const ALNUM = /[\p{L}\p{N}]/u

/** разметка → [{ ch, b, i, c }] без служебных знаков */
// метка «набрано руками» (ставит карандаш): у такого эталона переносы строк и пробелы показываются как есть. Невидимый знак, trim() его не срезает
export const KEEP = '\u2063'
export const kept = (src) => String(src || '').startsWith(KEEP)

export function parse(src) {
  const out = []
  String(src || '').replaceAll(KEEP, '').replace(/\r/g, '').split('\n').forEach((line, n) => {
    if (n) out.push({ ch: '\n', b: false, i: false, u: false, c: '' })
    let b = false, i = false, u = false, o = false, c = ''
    for (let k = 0; k < line.length; k++) {
      const two = line.slice(k, k + 2)
      if (two === '**' && (b || line.indexOf('**', k + 2) >= 0)) { b = !b; k++; continue }
      if (two === '==' && (o || line.indexOf('==', k + 2) >= 0)) { o = !o; k++; continue }
      if (two === '__' && (u || line.indexOf('__', k + 3) >= 0)) { u = !u; k++; continue }
      const m = !c && /^\{(red|green|blue|#[0-9a-f]{6}):/.exec(line.slice(k, k + 10))
      if (m && line.indexOf('}', k) >= 0) { c = m[1]; k += m[0].length - 1; continue }
      if (c && line[k] === '}') { c = ''; continue }
      if (line[k] === '_') {
        const l = ALNUM.test(line[k - 1] || ''), r = ALNUM.test(line[k + 1] || '')
        if (i && !r) { i = false; continue }
        if (!i && !l && /_(?![\p{L}\p{N}])/u.test(line.slice(k + 2))) { i = true; continue }
      }
      out.push({ ch: line[k], b, i, u, c: c || (o ? 'orange' : '') })
    }
  })
  return out
}
export const plain = (src) => parse(src).map((x) => x.ch).join('')

/** одиночный перенос внутри абзаца (следы вставки из PDF) → пробел; пустая строка и пункт («•», «-», «1.») — остаются */
export const unwrap = (src) => kept(src) ? String(src).replaceAll(KEEP, '').replace(/\r/g, '') : String(src || '').replace(/\r/g, '').replace(/([^\n])[ \t]*\n(?![ \t]*(?:\n|[•\-–—]|\d{1,2}[.)]\s))[ \t]*/g, '$1 ').trim()

/** [{ ch, b, i, c }] → разметка */
export function serialize(chars) {
  const lines = [[]]
  for (const x of chars) x.ch === '\n' ? lines.push([]) : lines.at(-1).push({ ...x })
  const wrap = (arr, key, open, close, render) => {
    let s = '', k = 0
    while (k < arr.length) {
      const v = arr[k][key]; let e = k
      while (e < arr.length && arr[e][key] === v) e++
      let a = k, z = e
      if (v) { while (a < z && /\s/.test(arr[a].ch)) a++; while (z > a && /\s/.test(arr[z - 1].ch)) z-- }          // пробелы по краям — вне знаков
      s += render(arr.slice(k, a))
      if (z > a) s += v ? open(v) + render(arr.slice(a, z)) + close(v) : render(arr.slice(a, z))
      s += render(arr.slice(z, e)); k = e
    }
    return s
  }
  return lines.map((L) => {
    // курсив — только целыми словами: «_» внутри слова не читается обратно
    for (let k = 0; k < L.length; k++) if (L[k].i) {
      for (let j = k - 1; j >= 0 && ALNUM.test(L[j].ch) && ALNUM.test(L[j + 1].ch); j--) L[j].i = true
      for (let j = k + 1; j < L.length && !L[j].i && ALNUM.test(L[j].ch) && ALNUM.test(L[j - 1].ch); j++) L[j].i = true
    }
    const text = (a) => a.map((x) => x.ch).join('')
    const ital = (a) => wrap(a, 'i', () => '_', () => '_', text)
    const under = (a) => wrap(a, 'u', () => '__', () => '__', ital)
    const bold = (a) => wrap(a, 'b', () => '**', () => '**', under)
    return wrap(L, 'c', (c) => (c === 'orange' ? '==' : `{${c}:`), (c) => (c === 'orange' ? '==' : '}'), bold)
  }).join('\n')
}

/** соседние буквы одного вида → куски [{ t, cls, st, x }]; свой цвет — класс c-own и переменная --c */
export function runs(chars, extra = () => '') {
  const r = []
  chars.forEach((x, k) => {
    const own = x.c?.startsWith('#')
    const cls = [x.b && 'fb', x.i && 'fi', x.u && 'fu', x.c && 'c-' + (own ? 'own' : x.c), extra(k)].filter(Boolean).join(' '), st = own ? '--c:' + x.c : ''
    if (r.length && r.at(-1).cls === cls && r.at(-1).st === st) r.at(-1).t += x.ch
    else r.push({ t: x.ch, cls, st, x })
  })
  return r
}

/** буквы по словам — в том же порядке, что cov.words (cover.js, splitD): знаки без букв («—», «•») липнут к следующему слову */
export function styledWords(src) {
  const all = parse(src), words = []
  let cur = [], pre = [], br = 0, sp = 0, at = 0          // sp — пробелов перед словом сверх одного (в начале строки — все)
  const flush = () => {
    if (!cur.length) return
    if (cur.some((x) => ALNUM.test(x.ch))) { words.push({ chars: cur, pre, br: words.length ? br : 0, sp: at }); pre = []; br = 0 }
    else pre.push(...cur, { ch: ' ' })
    cur = []
  }
  all.forEach((x, k) => {
    if (/\s/.test(x.ch)) { flush(); if (x.ch === '\n') { br++; sp = 0 } else sp++; return }
    if (!cur.length) { const before = all[k - 1 - sp]; at = !sp ? 0 : !before || before.ch === '\n' ? sp : sp - 1; sp = 0 }
    cur.push(x)
    const t = (j) => all[j]?.ch || ''
    if (/[-‐‑–—]/.test(x.ch) && ALNUM.test(t(k - 1)) && ALNUM.test(t(k - 2)) && ALNUM.test(t(k + 1)) && ALNUM.test(t(k + 2))) flush()
  })
  flush()
  if (words.length && pre.length) words.at(-1).chars.push({ ch: ' ' }, ...pre)
  return words
}
