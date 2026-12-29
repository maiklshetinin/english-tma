// Цвета кружочков учеников. Кружок с буквой виден только без фото, поэтому уникальность бережём именно для них.
export const COLORS = ['#ff4b4b', '#1cb0f6', '#ce82ff', '#58cc02', '#ff9600', '#2b70c9', '#ff86d0',
  '#c99700', '#00845a', '#00a7b5', '#5b50d6', '#c2185b', '#8d5a3b', '#5f6b7a']

export interface Painted { name: string; color?: string; photoUrl?: string }
const initial = (name: string) => name.trim().charAt(0).toUpperCase()

/** Самый редкий цвет среди кружков без фото; при равенстве — где нет той же буквы; затем keep (привычный цвет) */
export function freeColor(others: Painted[], name: string, keep?: string): string {
  const score = (c: string) => {
    const same = others.filter((s) => !s.photoUrl && s.color === c)
    return same.length * 1000 + same.filter((s) => initial(s.name) === initial(name)).length * 10 + (c === keep ? 0 : 1)
  }
  return COLORS.reduce((best, c) => (score(c) < score(best) ? c : best))
}

/** Перекрасить всех. Порядок важен: кто раньше в списке, тому достаётся уникальный и по возможности прежний цвет */
export function spreadColors<T extends Painted>(list: T[]): (T & { color: string })[] {
  const done: (T & { color: string })[] = []
  for (const s of list) done.push({ ...s, color: freeColor(done, s.name, s.color) })
  return done
}
