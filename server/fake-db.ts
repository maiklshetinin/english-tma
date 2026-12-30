// Firestore в памяти — только для тестов (npm test). В проде не используется. Типы нарочно простые: это имитация, а не копия API.
type Doc = Record<string, any>
export const store = new Map<string, any>()   // any: в тестах читаем поля как есть, без проверок
const clone = (o: Doc | undefined): Doc | undefined => (o === undefined ? undefined : structuredClone(o))
const TS = { __ts: true }
let autoId = 0

class Snap {
  id: string; exists: boolean
  constructor(public ref: Ref, public _d: Doc | undefined) { this.id = ref.id; this.exists = _d !== undefined }
  get(f: string) { return this._d?.[f] }
  data() { return this._d }
}
type Ref = { path: string; id: string; get(): Promise<Snap>; set(d: Doc, o?: { merge?: boolean }): Promise<void>; update(d: Doc): Promise<void>; delete(): Promise<void> }
type Op = 'set' | 'update' | 'delete'
// Как настоящий Firestore: массив внутри массива и undefined записать нельзя (иначе в проде — 500)
function checkDoc(v: unknown, inArray = false): void {
  if (v === undefined) throw new Error('Cannot use "undefined" as a Firestore value')
  if (Array.isArray(v)) { if (inArray) throw new Error('Nested arrays are not supported'); v.forEach((x) => checkDoc(x, true)); return }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) for (const x of Object.values(v)) checkDoc(x, false)
}
// FieldValue.increment / arrayUnion — как в Firestore: применяются к тому, что уже лежит в документе
const resolve = (prev: Doc | undefined, d: Doc): Doc => Object.fromEntries(Object.entries(d).map(([k, v]) =>
  v && typeof v === 'object' && '__inc' in v ? [k, (Number(prev?.[k]) || 0) + v.__inc]
    : v && typeof v === 'object' && '__union' in v ? [k, [...(Array.isArray(prev?.[k]) ? prev![k] : []), ...v.__union.filter((x: unknown) => !(prev?.[k] ?? []).some((y: unknown) => JSON.stringify(y) === JSON.stringify(x)))]]
    : [k, v]))
const apply = (op: Op, ref: { path: string }, d?: Doc, o?: { merge?: boolean }) => {
  if (d && op !== 'delete') d = resolve(store.get(ref.path), d)
  if (op !== 'delete') checkDoc(d)
  const gone = (m: Doc) => { for (const k of Object.keys(m)) if (m[k] && typeof m[k] === 'object' && '__del' in m[k]) delete m[k]; return m }          // FieldValue.delete()
  // set с merge, как в Firestore, сливает вложенные словари по полям (и убирает поля с FieldValue.delete())
  const isPlain = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
  const merge = (prev: Doc, m: Doc): Doc => { const out = { ...prev }; for (const [k, v] of Object.entries(m)) { if (v && typeof v === 'object' && '__del' in v) delete out[k]; else if (isPlain(v) && isPlain(out[k]) && !('__ts' in v)) out[k] = merge(out[k], v); else out[k] = v } return out }
  if (op === 'set') store.set(ref.path, o?.merge ? merge(store.get(ref.path) ?? {}, d!) : gone({ ...d }))
  if (op === 'update') { if (!store.has(ref.path)) throw new Error('update of missing doc ' + ref.path); store.set(ref.path, { ...store.get(ref.path), ...d }) }
  if (op === 'delete') store.delete(ref.path)
}
const mkRef = (c: string, id: string): Ref => ({
  path: `${c}/${id}`, id,
  async get() { return new Snap(this, clone(store.get(this.path))) },
  async set(d, o) { apply('set', this, d, o) }, async update(d) { apply('update', this, d) }, async delete() { apply('delete', this) },
})
const query = (c: string, filters: [string, string, unknown][] = [], order?: string, lim?: number): any => ({
  select: (..._f: string[]) => query(c, filters, order, lim), orderBy: (f: string) => query(c, filters, f, lim), limit: (n: number) => query(c, filters, order, n),
  where: (f: string, op: string, v: unknown) => { if (!['==', 'array-contains', '>=', '<='].includes(op)) throw new Error('fake: only ==, array-contains, >=, <='); return query(c, [...filters, [f, op, v]]) },
  async get() {
    const docs = [...store.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/'))
      .map(k => new Snap(mkRef(c, k.slice(c.length + 1)), clone(store.get(k))))
      .filter(s => filters.every(([f, op, v]) => op === '==' ? s.get(f) === v : op === '>=' ? s.get(f) >= (v as any) : op === '<=' ? s.get(f) <= (v as any) : Array.isArray(s.get(f)) && s.get(f).includes(v)))
    if (order) docs.sort((a, b) => (a.get(order!) > b.get(order!) ? 1 : a.get(order!) < b.get(order!) ? -1 : 0))
    const out = lim ? docs.slice(0, lim) : docs
    return { docs: out, size: out.length }
  },
})

// getAll с fieldMask: из документа отдаются только перечисленные поля ('a' или 'a.b')
export const masks: string[][] = []
const getAll = async (...args: any[]) => {
  const opt = args.at(-1)?.fieldMask ? args.pop() : undefined
  if (opt) masks.push(opt.fieldMask)
  return Promise.all(args.map(async (ref: Ref) => {
    const s = await ref.get()
    if (!opt || !s.exists) return s
    const out: Doc = {}
    for (const path of opt.fieldMask as string[]) {
      const [a, b] = path.split('.'), v = s._d![a]
      if (b === undefined) { if (v !== undefined) out[a] = v } else if (v?.[b] !== undefined) (out[a] ??= {})[b] = v[b]
    }
    return new Snap(ref, out)
  }))
}

export const db: any = {
  getAll,
  collection: (c: string) => ({
    doc: (id?: string) => mkRef(c, id ?? `auto${++autoId}`),
    async add(d: Doc) { const ref = mkRef(c, `auto${++autoId}`); apply('set', ref, d); return ref },
    where: (f: string, op: string, v: unknown) => query(c).where(f, op, v),
    orderBy: (x: string) => query(c).orderBy(x),
    select: (..._f: string[]) => query(c),
    get: () => query(c).get(),
  }),
  batch() {
    const w: [Op, Ref, Doc?, { merge?: boolean }?][] = []
    return { update: (r: Ref, d: Doc) => w.push(['update', r, d]), delete: (r: Ref) => w.push(['delete', r]), set: (r: Ref, d: Doc, o?: { merge?: boolean }) => w.push(['set', r, d, o]),
      async commit() { for (const [op, r, d, o] of w) apply(op, r, d, o) } }
  },
  async runTransaction(fn: (tx: any) => Promise<unknown>) {
    const writes: [Op, Ref, Doc?, { merge?: boolean }?][] = []; let wrote = false
    const tx = {
      async getAll(...args: any[]) { if (wrote) throw new Error('read after write'); return getAll(...args) },
      async get(ref: any) { if (wrote) throw new Error('read after write'); return ref.path ? new Snap(ref, clone(store.get(ref.path))) : ref.get() },          // документ или запрос
      set(ref: Ref, d: Doc, o?: { merge?: boolean }) { wrote = true; writes.push(['set', ref, d, o]) },
      update(ref: Ref, d: Doc) { wrote = true; writes.push(['update', ref, d]) },
      delete(ref: Ref) { wrote = true; writes.push(['delete', ref]) },
    }
    await fn(tx)
    for (const [op, ref, d, o] of writes) apply(op, ref, d, o)
  },
}
export const FieldValue: any = { serverTimestamp: () => TS, increment: (n: number) => ({ __inc: n }), arrayUnion: (...v: unknown[]) => ({ __union: v }), delete: () => ({ __del: true }) }
