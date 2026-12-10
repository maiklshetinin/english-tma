// «Подключили одной строкой — удалили папку, и больше ничего чистить не надо»: ничто вне папки типа не знает его имени.
// Исключения — две строки подключения: defs.ts (логика) и index.js (вид). Ловит новый «хвост» сразу, а не при удалении папки.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { DEFS, defOf } from './defs'
import { TEMPLATES, stepsFromJson } from '../utils/lesson'
import { presetTpls, splitKey } from './presets'
import { presetForm } from './presetJson'

const SRC = join(__dirname, '..')
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : files(p)) : [p] })
const code = files(SRC).filter((p) => /\.(ts|vue|js)$/.test(p) && !/\.test\.ts$/.test(p))
const rel = (p: string) => relative(SRC, p).split(sep).join('/')
const read = (p: string) => readFileSync(p, 'utf8')

// Плеер пока знает типы поимённо (BY_PRESS, ветки kp, kpResult): исключение уйдёт, когда плеер перейдёт на общий интерфейс упражнения.
// Проверка нужна, чтобы НОВЫХ хвостов не появлялось: всё остальное про тип знает только его папка.
const PLAYER = 'pages/courses/components/LessonPlayer.vue'
const WIRING = ['exercises/defs.ts', 'exercises/index.js']          // две строки подключения: логика и вид

/** файлы вне папки типа, которые на него ссылаются: импортом (кроме подключения и allow) и именем (idRe, кроме allow) */
function leaks(kind: string, idRe: RegExp, allow: string[] = []) {
  const outside = code.filter((p) => !rel(p).startsWith(`exercises/${kind}/`))
  const imp = new RegExp(`from\\s+['"][^'"]*/${kind}/|import\\.meta\\.glob\\([^)]*${kind}`)
  return {
    imports: outside.filter((p) => !WIRING.includes(rel(p)) && !allow.includes(rel(p)) && imp.test(read(p))).map(rel),
    ids: outside.filter((p) => !allow.includes(rel(p)) && idRe.test(read(p))).map(rel),
  }
}

describe('перенесённый тип talk подключён в одном месте', () => {
  const ids = () => DEFS.find((d) => d.kind === 'talk')!.templates.map((t) => t.id)
  it('никто вне exercises/talk/ не импортирует из неё (кроме defs.ts и index.js)', () => {
    expect(leaks('talk', /^$/).imports).toEqual([])
  })
  it('id его плиток и kind не зашиты в код вне папки (кроме плеера)', () => {
    expect(leaks('talk', new RegExp(`['"\`](${ids().join('|')}|talk)['"\`]`), [PLAYER]).ids).toEqual([])
  })
})

describe('перенесённый тип kp подключён в одном месте', () => {
  it('из exercises/kp/ импортирует только плеер (kpResult) — кроме defs.ts и index.js', () => {
    expect(leaks('kp', /^$/, [PLAYER]).imports).toEqual([])
  })
  it('kind и id плитки не зашиты в код вне папки (кроме плеера и подписи слова в CourseViewer)', () => {
    expect(leaks('kp', /kind\s*[=!]==?\s*['"]kp['"]|['"]kpblurtext5['"]/, [PLAYER, 'pages/courses/components/CourseViewer.vue']).ids).toEqual([])
  })
  it('оформление, плитка, вкладка и формат импорта — из описания', () => {
    const d = defOf('kp')!
    expect(d.templates.map((t) => t.id)).toEqual(['kpblurtext5']); expect(TEMPLATES.find((x) => x.id === 'kpblurtext5')).toMatchObject({ kind: 'kp', tab: 'kp', group: { t: 'Ответ по смыслу' } })
    expect(presetForm('kpblurtext5')).toEqual({ kind: 'kp' }); expect(presetTpls()).toContain('kpblurtext5')
    const r = stepsFromJson(JSON.stringify({ pass_threshold: 70, questions: [{ id: 3, star: true, question: 'Q?', reference_html: '<p><b class="acc">A</b> b</p>' }] }))!
    expect(r.steps).toMatchObject([{ kind: 'kp', text: 'Q?', ideal: '==A== b', star: true, n: 3, pass: 70 }])
    expect(d.parseJson!({ kind: 'kp' })).toBeUndefined()
  })
  it('поле ideal — только у kp: у чужого типа при загрузке JSON отбрасывается', () => {
    expect(stepsFromJson(JSON.stringify([{ kind: 'choice', text: 'Q', ideal: 'zzz' }]))!.steps[0]).not.toHaveProperty('ideal')
  })
})

describe('слот ai и tab / group в описаниях', () => {
  it('плитки типов с ai — в списке настроек курса; форма берётся из flags плитки', () => {
    for (const d of DEFS.filter((x) => x.ai)) for (const t of d.templates) {
      expect(presetTpls(), t.id).toContain(t.id); expect(splitKey(t.id + '-2')).toEqual({ base: t.id, n: 2 })
      const m: any = t.make(), f: any = presetForm(t.id)
      expect(f.kind).toBe(d.kind); for (const k of d.flags ?? []) expect(f[k]).toBe(m[k])
    }
    expect(presetForm('nope')).toBeUndefined()
  })
  it('talk: форма плиток и вкладки', () => {
    expect(presetForm('talk')).toEqual({ kind: 'talk' }); expect(presetForm('en_talkptt')).toEqual({ kind: 'talk', ptt: true, lang: 'en-US' }); expect(presetForm('es_talk')).toEqual({ kind: 'talk', lang: 'es-ES' })
    const tab = (id: string) => TEMPLATES.find((x) => x.id === id)?.tab
    expect([tab('talk'), tab('talkptt'), tab('es_talk'), tab('es_talkptt'), tab('en_talk'), tab('kpblurtext5')]).toEqual(['kp', 'kp', 'es', 'es', undefined, 'kp'])
    expect(TEMPLATES.find((x) => x.id === 'es_talkptt')?.group).toEqual({ t: 'Разговор · рация', d: 'нажал — говоришь, по-испански' })
  })
  it('старое имя talkptt2 переводит описание типа', () => { expect(defOf('talk')!.ai!.legacyKey!('talkptt2-3')).toBe('en_talkptt-3'); expect(defOf('talk')!.ai!.legacyKey!('talkptt')).toBe('talkptt') })
})
