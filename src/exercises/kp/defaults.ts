// «Ответ по смыслу» (kind: 'kp') — единственное упражнение этого типа (бывшее kpblurtext5, «Live · текст под блюром · прямое совпадение»).
// Эталон показан текстом под размытием; ученик отвечает голосом, слова эталона открываются по совпадению с расшифровкой его речи
// (Transcribe Live, kp/cover.js). Моделям промптов не уходит: Transcribe только пишет услышанное, процент считает приложение.
//
// Настройка экрана одна — порог зачёта (pass). kpCfg(step) — действующие настройки (умолчания кода ← настройки упражнения в курсе,
// src/exercises/presets.ts ← свои поля экрана); kpShown — что из них показать в JSON; kpFields — из JSON оставить только отличия от умолчаний
// (их и храним в экране и на сервере). Поля прежнего стенографа (ballPrompt, ballTool, topic, request) убраны вместе с Live: в сохранённых экранах
// и настройках курсов они просто игнорируются.

import { same } from '../../utils/overlay'
import { presetFor } from '../presets'

export const PASS = 60                                    // зачёт — от 60 % (рекомендация курса: 60–70 % «идеального» ответа — уже хорошо)
/** язык упражнения — польский, зашит в тип (pl-kpblurtext5); в JSON его нет */
export const LANG = 'pl-PL'
/** id шаблона упражнения (src/utils/lesson.ts TEMPLATES, настройки курса, тип «pl-kpblurtext5») */
export const KP_TPL = 'kpblurtext5'

export interface KpCfg {
  pass: number
  lang: string
}

const okPass = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100

/** Умолчания кода, свои поля поверх (без настроек курса) */
function kpCode(s: any): KpCfg {
  return { pass: okPass(s?.pass) ? s.pass : PASS, lang: LANG }
}
/** Действующие настройки экрана: умолчания кода ← настройки упражнения в курсе ← свои поля экрана */
export function kpCfg(s: any): KpCfg {
  const mine: any = {}
  for (const [k, v] of Object.entries(s ?? {})) if (v !== undefined && v !== null) mine[k] = v
  return kpCode({ ...presetFor(KP_TPL, s?.pv), ...mine })          // pv — пресет типа (kpblurtext5-2)
}

/** Что показывать в JSON экрана — ровно то, что настраивается */
export function kpShown(s: any): Partial<KpCfg> {
  return { pass: kpCfg(s).pass }
}

/** Поля экрана из JSON: только отличия от действующих умолчаний (код ← курс) и только верного вида */
export function kpFields(raw: any): Partial<KpCfg> {
  const o: any = {}
  if (!raw || typeof raw !== 'object') return o
  const x: any = kpCode(raw), d: any = kpCfg({})          // x — значения JSON (неверные — умолчания кода), d — что было бы без своих полей
  if (raw.pass !== undefined && !same(x.pass, d.pass)) o.pass = x.pass
  return o
}

/** умолчания кода (без настроек курса) — от них считаются отличия настроек упражнения курса (presetJson.ts) */
export const kpDefaults = (s?: any): KpCfg => kpCode(s ?? {})
