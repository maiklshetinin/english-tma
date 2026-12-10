// Слот tpl: «какая плитка меню у экрана». Эталон — прежний tplOf из lesson.ts (до переноса веток в def.ts), скопированный сюда слово в слово
// для перенесённых типов (choice, order, speak, gap, talk, kp); mf пока по-старому — его ветки остались в lesson.ts, их здесь не проверяем.
// Новый tplOf обязан давать то же самое на всех сочетаниях флагов. Эталон не «улучшать» — он нужен, чтобы замечать любое изменение.
import { describe, it, expect } from 'vitest'
import { DEFS, defOf } from './defs'
import { tplOf, BOOK, fishStep, newStep } from '../utils/lesson'
import { isWhole, hasHint } from './gap/model'

function legacyTplOf(s: any): string {
  if (s.bk && BOOK[s.bk]) return (s.bs === 'page' ? 'pg_' : '') + s.bk          // экран из группы «Тест · упражнения Насти» / «Учебник 1:1»
  if (s.kind === 'choice') return s.show === 'text' ? 'audiotest' : 'choice'
  // «Собери слово» (по буквам) и «Повтори за диктором» убраны из меню как дубли (17.11.2026): старые такие экраны работают как раньше,
  // а в меню и на ветке — «Собери фразу» и «Повтори слово»
  if (s.kind === 'kp') return 'kpblurtext5'          // «Ответ по смыслу» — единственная плитка типа
  if (s.kind === 'order') return 'order'
  if (s.kind === 'speak') return 'sayword'
  if (s.kind === 'gap') return s.opts?.length ? 'fill' : isWhole(s.phrase) ? 'translate' : hasHint(s.phrase) ? 'brackets' : 'type'
  if (s.kind === 'talk') {          // talk: язык (en-GB и флаг busuu = en-US) и «рация» (ptt) — слово в слово прежний talkTpl из talk/defaults.ts
    const lang = s.lang === 'en-GB' || (!s.lang && s.busuu === true) ? 'en-US' : s.lang === 'en-US' || s.lang === 'es-ES' ? s.lang : 'pl-PL'
    return (lang === 'en-US' ? 'en_' : lang === 'es-ES' ? 'es_' : '') + (s.ptt ? 'talkptt' : 'talk')
  }
  return s.kind
}
const KINDS10 = DEFS.map((d) => d.kind)
const MX: [string, any][] = []
for (const show of [undefined, 'text', 'pics']) for (const ask of [undefined, 'audio', 'tr']) MX.push(['choice', { show, ask }])
for (const phrase of [undefined, '', 'a [b] c', 'a [b] (be) c', '[whole thing]', '  [x]  ', '[a] [b]', 'x (y) [z]', 'plain', '[a/b] (c)']) for (const opts of [undefined, [], [{ w: 'a' }]]) MX.push(['gap', { phrase, opts }])
for (const by of [undefined, 'letters']) MX.push(['order', { by }], ['speak', { by }])
for (const k of KINDS10) for (const bk of [undefined, ...Object.keys(BOOK), 'zzz']) for (const bs of [undefined, 'page']) MX.push([k, { bk, bs }])
for (const k of KINDS10) for (const x of [{}, { tn: 'mine' }, { show: 'text' }, { ptt: true }, { ball: true }, { lang: 'es-ES' }, { opts: [{ w: 'a' }] }]) MX.push([k, x])
for (const ptt of [undefined, false, true]) for (const lang of [undefined, 'pl-PL', 'en-US', 'en-GB', 'es-ES', 'xx-XX']) for (const busuu of [undefined, true]) MX.push(['talk', { ptt, lang, busuu }])

describe('tpl: какая плитка у экрана', () => {
  it('новый tplOf = прежний на всех сочетаниях флагов (%d экранов)'.replace('%d', String(MX.length)), () => {
    for (const [k, f] of MX) { const s = { id: 'a', kind: k, ...f } as any; expect(tplOf(s), k + ' ' + JSON.stringify(f)).toBe(legacyTplOf(s)) }
  })
  it('плитка всегда из плиток своего типа (книжные экраны — из групп bk / pg_)', () => {
    for (const [k, f] of MX) {
      const s = { id: 'a', kind: k, ...f } as any
      if (s.bk && BOOK[s.bk]) { expect(tplOf(s)).toBe((s.bs === 'page' ? 'pg_' : '') + s.bk); continue }
      const ids = defOf(k)!.templates.map((t) => t.id); expect(ids, k + ' ' + JSON.stringify(f)).toContain(tplOf(s))
    }
  })
  it('у типа без tpl одна плитка с id = kind; у типа с tpl образец и пустой экран попадают в его плитки', () => {
    for (const d of DEFS) {
      if (!d.tpl) { expect(d.templates.map((t) => t.id), d.kind).toContain(d.kind); continue }
      const ids = d.templates.map((t) => t.id)
      expect(ids, d.kind).toContain(tplOf(fishStep(d.kind as any))); expect(ids, d.kind).toContain(tplOf(newStep(d.kind as any)))
    }
    expect(DEFS.filter((d) => d.tpl).map((d) => d.kind).sort()).toEqual(['choice', 'gap', 'kp', 'speak', 'talk'])          // у остальных семи — одна плитка с id = kind, слота нет
  })
  it('порядок проверок внутри типа: «с вариантами» важнее скобок и целой фразы', () => {
    expect(tplOf({ id: 'a', kind: 'gap', phrase: '[a] (b)', opts: [{ w: 'x' }] } as any)).toBe('fill'); expect(tplOf({ id: 'a', kind: 'speak' } as any)).toBe('sayword')
  })
})
