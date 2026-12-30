// Упражнение переехало в другой урок или Chapter — переносим его память в review/<кто>.
// Ключ записи «screen:курс:урок:экран» содержит урок: без переноса FSRS «теряется».
// Меняются только ключ и подписи (tr — урок, unit — Chapter). f, s, due, seen, ok, bad, hist, fav не трогаем.
// Лог — строки «[review-move]»: логи Render и «Консоль сервера» в панели разработчика.
import type { Firestore } from 'firebase-admin/firestore'
import type { ReviewItem } from './review.js'
import { moveHist } from './reviewHist.js'
import type { CourseItem } from './courses.js'

type Doc = { items?: CourseItem[]; loose?: CourseItem[] }
interface Place { lesson: string; title: string; unitId: string; unit: string }

/** Где лежит каждый экран. null — на доске (вне уроков). Один id в нескольких местах — пропускаем: непонятно, чья память */
function places(doc: Doc): Map<string, Place | null> {
  const out = new Map<string, Place | null>(), twice = new Set<string>()
  const add = (id: string, p: Place | null) => { if (out.has(id)) twice.add(id); out.set(id, p) }
  let unitId = '', unit = ''
  for (const x of doc.items ?? []) {
    if (x.type === 'unit') { unitId = x.id; unit = `${x.title ?? ''} ${x.sub ?? ''}`.trim().slice(0, 120); continue }
    for (const st of x.steps ?? []) add(st.id, { lesson: x.id, title: x.title ?? '', unitId, unit })
  }
  for (const x of doc.loose ?? []) for (const st of x.steps ?? []) add(st.id, null)
  for (const id of twice) out.delete(id)
  return out
}

export async function moveScreenMemory(db: Firestore, course: string, before: Doc, after: Doc): Promise<string[]> {
  const was = places(before), moved = new Map<string, Place>()
  for (const [step, p] of places(after)) {
    if (!p || !was.has(step)) continue          // на доске или новый экран
    const o = was.get(step)
    if (!o || o.lesson !== p.lesson || o.unitId !== p.unitId) moved.set(step, p)
  }
  if (!moved.size) return []
  console.log(`[review-move] курс ${course}: переехали экраны ${[...moved.keys()].join(', ')}`)

  const prefix = `screen:${course}:`
  const all: string[] = []
  for (const d of (await db.collection('review').get()).docs) {
    let lines: string[] = []
    let renamed: [string, string][] = []
    await db.runTransaction(async (tx) => {
      const items: Record<string, ReviewItem> = { ...((await tx.get(d.ref)).data()?.items ?? {}) }
      const log: string[] = [], pairs: [string, string][] = []
      for (const [key, x] of Object.entries(items)) {
        if (!key.startsWith(prefix)) continue
        const rest = key.slice(prefix.length), cut = rest.indexOf(':'), oldLesson = rest.slice(0, cut), step = rest.slice(cut + 1)
        const p = moved.get(step)
        if (!p) continue
        const to = `${prefix}${p.lesson}:${step}`, other = to !== key ? items[to] : undefined
        const age = (i: ReviewItem) => i.f?.last ?? i.seen
        delete items[key]
        if (to !== key) pairs.push([key, to])
        // по новому ключу уже что-то есть — оставляем запись с более свежим ответом
        const best = other && age(other) > age(x) ? other : x
        items[to] = { ...best, key: to, tr: p.title, unit: p.unit }
        log.push(`[review-move] ${d.id}: экран ${step}, урок ${oldLesson} «${x.tr}» → ${p.lesson} «${p.title}», Chapter «${x.unit ?? ''}» → «${p.unit}»${other ? ' (были две записи, оставлена свежая)' : ''}`)
      }
      if (log.length) tx.update(d.ref, { items })
      lines = log; renamed = pairs
    })
    await moveHist(db, d.id, renamed)          // полная история переезжает вместе с ключом
    lines.forEach((l) => console.log(l))
    all.push(...lines)
  }
  console.log(`[review-move] курс ${course}: обновлено записей — ${all.length}`)
  return all
}
