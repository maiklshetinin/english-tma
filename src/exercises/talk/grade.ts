// «Проверка реплик» (4.12.2026, тест) — без промпта и функций: вердикт по реплике ученика читаем из ответа Gemini, которая идёт следом.
// Правило одно и для любого языка: в ответе есть «двоеточие» → после него исправленная фраза — до предложения, которое начинается со слова
// «Powtórz…» / «Repeat…» (/ «Repite…», любая форма: Powtórzesz, Repeating; допускается «Please repeat», «Can you repeat», «Now repeat»): «…: „Obudziłem się około dziesiątej. W pierwszej kolejności… twarz”. Powtórz to proszę…» — исправление целиком, в нём может быть
// несколько предложений. Такого предложения нет (или оно ещё не напечатано) — берём всё до конца сообщения (5.12.2026; раньше — до первой точки):
// «Blisko! Lepiej powiedzieć tak: Pierwsza chwilka była… twarz. Powtórz proszę…» — реплика неверна, исправление «Pierwsza chwilka była… twarz.»
// Двоеточия нет, а ответ начинается с похвалы («Świetnie!», «Tak, poprawne», «Great!») — верно. Иначе — неясно (null): реплика без подсветки.
export interface Grade { ok: boolean; fix?: string }

// двоеточие, после которого идёт пробел и текст; не время «12:30» и не «http:»
const COLON = /(?<![\d])\s*:\s+/
// похвала в начале ответа (польский / английский)
const PRAISE = /^\s*["«„]?\s*(?:świetnie|dobrze|super|bardzo\s+dobrze|doskonale|wspaniale|fantastycznie|rewelacyjnie|tak[,.!\s]|zgadza\s+się|dokładnie|poprawnie|brawo|great|good|nice|well\s+done|perfect|excellent|exactly|that'?s\s+(?:right|correct)|yes[,.!\s]|correct|right[,.!\s]|awesome)/i

// конец исправления: знак конца предложения (с кавычкой после него), а следом предложение, которое начинается с просьбы повторить
const REPEAT = /[.!?…]+["»”“']*(?=\s+(?:(?:please|now|can you|could you|will you|would you|you can|you may|you should|let'?s|try to|proszę|teraz|czy możesz|możesz)\s+)*(?:powtórz|repeat|repite))/i

const clean = (t: string) => t.replace(/^[\s"«„'‘“]+|[\s"»”'’“]+$/g, '').trim()
/** Вердикт по ответу Gemini: { ok: false, fix? } — есть двоеточие (исправление до точки); { ok: true } — похвала; null — неясно */
export function gradeFromReply(reply: string): Grade | null {
  const t = String(reply ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return null
  const m = COLON.exec(t)
  if (m) {
    const rest = t.slice(m.index + m[0].length), rep = REPEAT.exec(rest)          // до «Powtórz» / «Repeat»; его нет — до конца сообщения (печатается — показываем что есть)
    const fix = clean(rep ? rest.slice(0, rep.index + rep[0].length) : rest).replace(/["»”“]+([.!?…]*)$/, '$1')          // «od pobudki".» → «od pobudki.»
    return fix ? { ok: false, fix } : { ok: false }
  }
  return PRAISE.test(t) ? { ok: true } : null
}
