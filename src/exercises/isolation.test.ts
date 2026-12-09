// «Подключили одной строкой — удалили папку, и больше ничего чистить не надо»: ничто вне папки типа не знает его имени.
// Исключения — две строки подключения: defs.ts (логика) и index.js (вид). Ловит новый «хвост» сразу, а не при удалении папки.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { DEFS, defOf } from './defs'
import { TEMPLATES } from '../utils/lesson'
import { presetTpls, splitKey } from './presets'
import { presetForm } from './presetJson'

const SRC = join(__dirname, '..')
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : files(p)) : [p] })
const code = files(SRC).filter((p) => /\.(ts|vue|js)$/.test(p) && !/\.test\.ts$/.test(p))

describe('перенесённый тип talk подключён в одном месте', () => {
  it('никто вне exercises/talk/ не импортирует из неё (кроме defs.ts и index.js)', () => {
    const bad = code.filter((p) => !relative(SRC, p).startsWith(join('exercises', 'talk')) && !/exercises[\\/](defs\.ts|index\.js)$/.test(p))
      .filter((p) => /from\s+['"][^'"]*\/talk\/|import\.meta\.glob\([^)]*talk/.test(readFileSync(p, 'utf8'))).map((p) => relative(SRC, p))
    expect(bad).toEqual([])
  })
  it('id его плиток и kind не зашиты в код вне папки', () => {
    const ids = DEFS.find((d) => d.kind === 'talk')!.templates.map((t) => t.id)
    const re = new RegExp(`['"\`](${ids.join('|')}|talk)['"\`]`)
    const bad = code.filter((p) => !relative(SRC, p).startsWith(join('exercises', 'talk'))).filter((p) => re.test(readFileSync(p, 'utf8'))).map((p) => relative(SRC, p))
    expect(bad).toEqual([])
  })
})

describe('слот ai и tab / group в описаниях', () => {
  it('плитки типов с ai — в списке настроек курса; форма берётся из flags плитки', () => {
    for (const d of DEFS.filter((x) => x.ai)) for (const t of d.templates) {
      expect(presetTpls(), t.id).toContain(t.id); expect(splitKey(t.id + '-2')).toEqual({ base: t.id, n: 2 })
      const m: any = t.make(), f: any = presetForm(t.id)
      expect(f.kind).toBe(d.kind); for (const k of d.flags ?? []) expect(f[k]).toBe(m[k])
    }
    expect(presetForm('kpblurtext5')).toEqual({ kind: 'kp' }); expect(presetForm('nope')).toBeUndefined()
  })
  it('talk: форма плиток и вкладки', () => {
    expect(presetForm('talk')).toEqual({ kind: 'talk' }); expect(presetForm('en_talkptt')).toEqual({ kind: 'talk', ptt: true, lang: 'en-US' }); expect(presetForm('es_talk')).toEqual({ kind: 'talk', lang: 'es-ES' })
    const tab = (id: string) => TEMPLATES.find((x) => x.id === id)?.tab
    expect([tab('talk'), tab('talkptt'), tab('es_talk'), tab('es_talkptt'), tab('en_talk'), tab('kpblurtext5')]).toEqual(['kp', 'kp', 'es', 'es', undefined, 'kp'])
    expect(TEMPLATES.find((x) => x.id === 'es_talkptt')?.group).toEqual({ t: 'Разговор · рация', d: 'нажал — говоришь, по-испански' })
  })
  it('старое имя talkptt2 переводит описание типа', () => { expect(defOf('talk')!.ai!.legacyKey!('talkptt2-3')).toBe('en_talkptt-3'); expect(defOf('talk')!.ai!.legacyKey!('talkptt')).toBe('talkptt') })
})
