// Мелочи, которые нужны и самим упражнениям, и utils/lesson.ts. Лежат тут, а не в lesson.ts, чтобы папка упражнения
// не импортировала lesson.ts (иначе круг: lesson.ts → реестр → упражнение → lesson.ts). lesson.ts их заново экспортирует.

/** Перемешать (для вариантов и пар у ученика) */
export function shuffle<T>(a: T[], rnd = Math.random): T[] {
  const r = a.slice()
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]] }
  return r
}

// Картинки и озвучка образцов («рыб») лежат в самом приложении (public/fish): полный адрес на сайте, чтобы сервер принял ссылку (https)
const FISH_BASE = 'https://maiklshetinin.github.io/english-tma/'
/** Адрес файла-образца из public/fish — для «рыбы» упражнения (lesson.ts его заново экспортирует) */
export const fish = (name: string) => {
  try { return new URL(`${import.meta.env.BASE_URL ?? '/'}fish/${name}`, typeof location !== 'undefined' && location.protocol === 'https:' ? location.origin : FISH_BASE).href } catch { return `${FISH_BASE}fish/${name}` }
}

/** Пресет, звезда и номер экрана при загрузке JSON — общие у «Ответа по смыслу» и разговоров (24.11.2026); неверные значения отбрасываются */
export function presetNo(o: any, s: any): void {
  if (Number.isInteger(o.pv) && o.pv > 0 && o.pv < 100) s.pv = o.pv          // пресет типа
  if (o.star === true) s.star = true          // звезда и номер
  if (Number.isInteger(o.n) && o.n > 0 && o.n < 100) s.n = o.n
}
