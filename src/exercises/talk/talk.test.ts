import { describe, it, expect } from 'vitest'
import { stepJson, applyStepJson, stepsFromJson, tplOf, TEMPLATES, typeId, tplFromType, type Step } from '../../utils/lesson'
import { DEF_PROMPT, LOCK, OPENER, EN_PROMPT, EN_LOCK, EN_OPENER, LANGS, EVAL_PROMPT, EVAL_ASK, talkCfg, talkTpl, gradeOn, talkFields, talkSystem, talkRole, EXAM_PROMPT, EXAM_STAR, notesItems, notesAdd, notesRemove, notesHas, noteClean, NOTE_MAX } from './defaults'
import { gradeFromReply } from './grade'
import { diffWords } from './diff'
import { requests } from '../requests'

// «Разговор с Gemini» (только польский): JSON экрана показывает всё, что уходит в Live-модель, а в экране хранятся только отличия (20.11.2026)
describe('«Разговор с Gemini»: JSON экрана', () => {
  it('пустой экран → stepJson со всеми умолчаниями', () => {
    expect(stepJson({ id: 'a', kind: 'talk', text: '' })).toEqual({ kind: 'talk', text: '', ...talkCfg({}) })          it('проверка реплик (4.12.2026): включена только у talk и en_talk', () => {
    expect(gradeOn({ kind: 'talk' })).toBe(true); expect(gradeOn({ kind: 'talk', busuu: true })).toBe(true)
    expect(gradeOn({ kind: 'talk', ptt: true })).toBe(false); expect(gradeOn({ kind: 'talk', avatar: true })).toBe(false); expect(gradeOn({ kind: 'talk', exam: true, ptt: true })).toBe(false); expect(gradeOn({ kind: 'talk', lang: 'es-ES' })).toBe(true); expect(gradeOn({ kind: 'talk', lang: 'es-ES', ptt: true })).toBe(false)          // es-talk — то же упражнение, что en-talk (6.12.2026); es-talkptt — без проверки
  })
  it('вердикт из ответа Gemini (grade.ts): двоеточие → исправление до точки; похвала → верно; иначе неясно', () => {
    expect(gradeFromReply('¡Muy bien! ¿Y qué hiciste después?')).toEqual({ ok: true })          // испанская похвала (es-talk, 6.12.2026)
    expect(gradeFromReply('Casi: Ayer fui al mercado con mi madre. Repite, por favor.')).toEqual({ ok: false, fix: 'Ayer fui al mercado con mi madre.' })
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: Pierwsza chwilka była, kiedy poszedłem do łazienki, gdzie umyłem zęby i twarz. Powtórz proszę ten poprawny wariant.')).toEqual({ ok: false, fix: 'Pierwsza chwilka była, kiedy poszedłem do łazienki, gdzie umyłem zęby i twarz.' })
    expect(gradeFromReply('Chyba miałeś na myśli: nic nie mówiłem, bo odpoczywałem. Jeśli chcesz, powiedz, co robiłeś później.')).toEqual({ ok: false, fix: 'nic nie mówiłem, bo odpoczywałem. Jeśli chcesz, powiedz, co robiłeś później.' })
    expect(gradeFromReply('Not quite. Better to say: I went to the bathroom. Please repeat.')).toEqual({ ok: false, fix: 'I went to the bathroom.' })
    expect(gradeFromReply('Close! You can say: "I have been here since 12:30." Try again.')).toEqual({ ok: false, fix: 'I have been here since 12:30." Try again.' })
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: Pierwsza chwilka')).toEqual({ ok: false, fix: 'Pierwsza chwilka' })          // ещё печатается
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: ')).toEqual({ ok: false })
    expect(gradeFromReply('Świetnie! Bardzo ładnie powtórzyłeś.')).toEqual({ ok: true }); expect(gradeFromReply('Tak, to zdanie było poprawne.')).toEqual({ ok: true }); expect(gradeFromReply('Great! Nice sentence.')).toEqual({ ok: true })
    for (const t of ['Śmiało, nie spiesz się.', 'Nie do końca cię zrozumiałam.', 'It is 12:30 now', '']) expect(gradeFromReply(t)).toBeNull()
  })

  // 23.11.2026: как на плитке — все настройки
    const j: any = { kind: 'talk', text: '', ...talkCfg({}) }
    expect(j).toEqual({ kind: 'talk', text: '', lang: 'pl-PL', prompt: DEF_PROMPT, lock: LOCK, opener: OPENER,
      voice: 'Kore', model: 'auto', silenceMs: 1200, endSens: 'low', temperature: null, noiseSuppression: false,
      guard: 'Odpowiadaj wyłącznie po polsku.', evalPrompt: EVAL_PROMPT, evalAsk: EVAL_ASK, notes: '', request: {} })
    expect(talkSystem(talkCfg({}))).toBe(LOCK + ' ' + DEF_PROMPT)
  })

  it('применили JSON со своими voice / silenceMs → в экране только отличия', () => {
    const s: Step = { id: 'a', kind: 'talk', text: 'Rozmowa' }
    expect(applyStepJson(s, JSON.stringify({ ...stepJson(s), voice: 'Puck', silenceMs: 2000 }))).toBe('')
    expect(s).toEqual({ id: 'a', kind: 'talk', text: 'Rozmowa', voice: 'Puck', silenceMs: 2000 })
    expect(stepJson(s)).toEqual({ kind: 'talk', text: 'Rozmowa', ...talkCfg(s) }); expect(talkCfg(s)).toMatchObject({ lock: LOCK, opener: OPENER, prompt: DEF_PROMPT })
  })

  it('свои opener / model / prompt сохраняются; temperature, endSens, noiseSuppression — тоже; замок — только из типа', () => {
    const s: Step = { id: 'b', kind: 'talk' }
    const j = { ...stepJson(s), lock: 'Speak English.', opener: 'Dzień dobry, proszę usiąść.', model: 'gemini-live-2.5-flash', prompt: 'Jesteś kelnerem w Krakowie.', temperature: 0.4, endSens: 'high', noiseSuppression: true }
    expect(applyStepJson(s, JSON.stringify(j))).toBe('')
    expect(s).toEqual({ id: 'b', kind: 'talk', opener: 'Dzień dobry, proszę usiąść.', model: 'gemini-live-2.5-flash', prompt: 'Jesteś kelnerem w Krakowie.', temperature: 0.4, endSens: 'high', noiseSuppression: true })
    expect(talkSystem(talkCfg(s))).toBe(LOCK + ' Jesteś kelnerem w Krakowie.')
  })

  it('язык — из типа (24.11.2026): pl по умолчанию, en — рация Busuu, es — es_talk; lang из JSON у польского типа не хранится', () => {
    const s: any = stepsFromJson(JSON.stringify([{ kind: 'talk', lang: 'en-US', prompt: 'You are a barista.', voice: 'Kore' }]))!.steps[0]
    expect(s.lang).toBeUndefined(); expect(talkCfg(s)).toMatchObject({ lang: 'pl-PL', lock: LOCK })
    const es: any = stepsFromJson(JSON.stringify([{ type: 'es-talkptt', text: 'Hola' }]))!.steps[0]
    expect(es).toMatchObject({ kind: 'talk', ptt: true, lang: 'es-ES' }); expect(tplOf(es)).toBe('es_talkptt'); expect(talkCfg(es).lang).toBe('es-ES')
    const en: any = stepsFromJson(JSON.stringify([{ type: 'en-talkptt2' }]))!.steps[0]
    expect(talkCfg(en)).toMatchObject({ lang: 'en-US', lock: EN_LOCK, opener: EN_OPENER, prompt: EN_PROMPT })
    const ent: any = stepsFromJson(JSON.stringify([{ type: 'en-talk', text: 'Hi' }]))!.steps[0]          // 4.12.2026: английский «Разговор с Gemini» (Как в Busuu)
    expect(ent).toMatchObject({ kind: 'talk', busuu: true }); expect(ent.ptt).toBeUndefined(); expect(tplOf(ent)).toBe('en_talk')
    expect(talkCfg(ent)).toMatchObject({ lang: 'en-US', lock: EN_LOCK, opener: EN_OPENER, prompt: EN_PROMPT }); expect(talkTpl(ent)).toBe('en_talk')
    const ei: any = stepsFromJson(JSON.stringify([{ type: 'en-talk', text: 'Hi', ideal: 'Polish ref' }]))!.steps[0]          // эталона у en-talk нет: поле не берётся, роль — английская
    expect(ei.ideal).toBeUndefined(); expect(talkCfg({ ...ei, ideal: 'x' }).prompt).toBe(EN_PROMPT)
    expect(talkCfg({ lang: 'xx' }).lang).toBe('pl-PL')
    expect(LANGS['en-US'].code).toBe('EN'); expect('Dzień dobry, jak się masz?'.match(LANGS['en-US'].alien)!.length).toBeGreaterThanOrEqual(2)
  })

  it('"" в JSON у первой реплики — пусто; замок и просьба вернуться к языку — всегда из типа; оценка речи — в общих настройках', () => {
    const s: any = { id: 'z', kind: 'talk', text: 'T' }
    const all: any = talkCfg(s)
    expect(all).toMatchObject({ guard: 'Odpowiadaj wyłącznie po polsku.' }); expect(all.evalAsk).toContain('{transcript}')
    expect(applyStepJson(s, JSON.stringify({ ...stepJson(s), lock: '', opener: '', guard: '' }))).toBe('')
    const c = talkCfg(s)
    expect([c.lock, c.opener, c.guard]).toEqual([LOCK, '', 'Odpowiadaj wyłącznie po polsku.'])
  })

  it('неверные значения отбрасываются; умолчания не хранятся', () => {
    expect(talkFields({ lang: 'xx-XX', silenceMs: 50, temperature: 5, endSens: 'mid', voice: 'Kore', model: 'auto', prompt: DEF_PROMPT, lock: LOCK, opener: OPENER, noiseSuppression: 'yes' })).toEqual({})
  })

  it('«Править → Применить» не теряет model у «Ответа по смыслу»; «Транскрипция» — только польский (pl-stt)', () => {
    const r = stepsFromJson(JSON.stringify([{ kind: 'stt', text: 'Hola', lang: 'es-ES' }, { kind: 'kp', text: 'Q', ideal: 'A', model: 'gemini-2.5-flash' }]))!
    expect(r.steps[0].lang).toBeUndefined(); expect(r.steps[1].model).toBe('gemini-2.5-flash')
  })

  it('ID с языком — только у упражнений с ИИ: pl-kp, pl-talkexam-2, en-talkptt2; choice — без языка', () => {
    expect(typeId('kp')).toBe('pl-kp'); expect(typeId('choice')).toBe('choice'); expect(tplFromType('en-choice')).toBeNull(); expect(typeId('es_talk')).toBe('es-talk'); expect(typeId('talkptt2')).toBe('en-talkptt2'); expect(typeId('en_talk')).toBe('en-talk'); expect(tplFromType('en-talk')).toBe('en_talk'); expect(tplFromType('en-talkptt2')).toBe('talkptt2'); expect(tplFromType('pl-talk')).toBe('talk')
    expect(tplFromType('pl-kp')).toBe('kp'); expect(tplFromType('kp')).toBe('kp'); expect(tplFromType('en-kp')).toBeNull(); expect(tplFromType('es-talkptt')).toBe('es_talkptt')
    const r: any = stepsFromJson(JSON.stringify([{ type: 'pl-talkexam-2', text: 'Q', ideal: 'A' }, { type: 'talkexam-3', text: 'Q' }]))!.steps
    expect(r[0]).toMatchObject({ kind: 'talk', exam: true, pv: 2 }); expect(r[1]).toMatchObject({ exam: true, pv: 3 })
  })

  it('«Разговор с персонажем» (тест): тот же talk с avatar: true — свой шаблон, флаг не теряется при «Применить»', () => {
    const s = TEMPLATES.find((t) => t.id === 'talkava')!.make() as Step
    expect(s.kind).toBe('talk'); expect(s.avatar).toBe(true); expect(tplOf(s)).toBe('talkava'); expect(tplOf({ id: 'x', kind: 'talk' })).toBe('talk')
    expect(applyStepJson(s, JSON.stringify({ ...stepJson(s), silenceMs: 1500 }))).toBe('')
    expect(s.avatar).toBe(true); expect(s.silenceMs).toBe(1500)
  })
})

describe('«Собеседование · рация» (24.11.2026)', () => {
  it('из JSON: вопрос, эталон, звезда, номер — у экрана; шаблон talkexam; роль — шаблон курса', () => {
    const s: any = stepsFromJson(JSON.stringify([{ kind: 'talk', exam: true, text: 'Kiedy obchodzimy Mikołajki?', ideal: '==Mikołajki== są **6 grudnia**.\n• prezenty', star: true, n: 2 }]))!.steps[0]
    expect(s).toMatchObject({ exam: true, ptt: true, star: true, n: 2, text: 'Kiedy obchodzimy Mikołajki?' })
    expect(tplOf(s)).toBe('talkexam'); expect(TEMPLATES.some((x) => x.id === 'talkexam')).toBe(true)
    const c = talkCfg(s)
    expect(c.prompt).toBe(EXAM_PROMPT)
    const role = talkRole(c, s)
    expect(role).toContain('«Kiedy obchodzimy Mikołajki?»'); expect(role).toContain('Mikołajki są 6 grudnia.\n- prezenty'); expect(role).toContain(EXAM_STAR)
    expect(role).not.toMatch(/\{(question|reference|star)\}/)
    expect(talkRole(c, { ...s, star: false })).not.toContain(EXAM_STAR)
  })
  it('обычная рация — роль без меток, как раньше; в «Запросе в API» — роль с вопросом', () => {
    expect(talkRole(talkCfg({ ptt: true }), { text: 'x' })).toBe(talkSystem(talkCfg({ ptt: true })))
    const r = requests({ kind: 'talk', exam: true, ptt: true, text: 'Q?', ideal: 'A' })
    expect((r[0].body as any).setup.systemInstruction.parts[0].text).toContain('«Q?»')
  })
  it('JSON экрана: эталон и звезда остаются при «Применить»', () => {
    const s: any = stepsFromJson(JSON.stringify([{ kind: 'talk', exam: true, text: 'Q', ideal: 'A', star: true }]))!.steps[0]
    expect(applyStepJson(s, JSON.stringify({ ...stepJson(s), ideal: 'B' }))).toBe('')
    expect(s).toMatchObject({ exam: true, ideal: 'B', star: true, ptt: true })
  })
})

describe('notes (1.12.2026): список «Задание» для ученика', () => {
  it('строка или массив → одна строка с пунктами; в экране хранится только своё', () => {
    expect(talkCfg({}).notes).toBe('')
    expect(talkCfg({ notes: ['3', ' 7 ', ''] }).notes).toBe('3\n7')
    expect(talkFields({ notes: '12. a\n13. b' })).toEqual({ notes: '12. a\n13. b' })
    expect(talkFields({ notes: '' })).toEqual({})
  })

  it('выделенное в чате добавляется в конец списка, повтор не добавляется, пробелы схлопываются', () => {
    let r = notesAdd('', '  Dzień\n dobry ')
    expect(r).toEqual({ notes: 'Dzień dobry', added: true })
    r = notesAdd(r.notes, 'proszę'); expect(r).toEqual({ notes: 'Dzień dobry\nproszę', added: true })
    expect(notesAdd(r.notes, 'PROSZĘ')).toEqual({ notes: 'Dzień dobry\nproszę', added: false })
    expect(notesAdd(r.notes, '   ').added).toBe(false); expect(notesHas(r.notes, 'proszę')).toBe(true)
    expect(noteClean('x'.repeat(500))).toHaveLength(NOTE_MAX)
  })
  it('старый список в одну строку («a, b») при добавлении превращается в строки; номера сохраняются', () => {
    expect(notesAdd('3, 7', 'dziękuję').notes).toBe('3\n7\ndziękuję')
    const n = notesAdd('12. a\n13. b', 'c').notes
    expect(notesItems(n)).toEqual([{ n: '12', t: 'a' }, { n: '13', t: 'b' }, { n: '3', t: 'c' }])
  })
  it('единственный пункт с запятой не разрезается при показе', () => {
    const n = notesAdd('', 'dzień dobry, proszę pana').notes
    expect(notesItems(n)).toEqual([{ n: '1', t: 'dzień dobry, proszę pana' }])
    expect(talkCfg({ notes: n }).notes).toBe(n); expect(talkFields({ notes: n })).toEqual({ notes: n })
  })
  it('удаление по номеру; последний пункт — пустой список (поле убирается из экрана)', () => {
    expect(notesRemove('a\nb\nc', 1)).toBe('a\nc')
    expect(notesRemove('a, b', 0)).toBe('b')
    expect(notesRemove('a', 0)).toBe(''); expect(talkFields({ notes: notesRemove('a', 0) })).toEqual({})
    expect(notesRemove('a\nb', 5)).toBe('a\nb')
  })
})

import { diffWords, type Word } from './diff'
const bad = (ws: Word[]) => ws.map(w => w.filter(p => p.d).map(p => p.t).join('')).filter(Boolean)
describe('diffWords', () => {
  it('зачёркивает лишнее слово и только ошибочное окончание', () => {
    const r = diffWords('A chciałbym zacząć od swojej pobudki albo przebudzenie.', 'Chciałbym zacząć od swojej pobudki albo przebudzeniem.')
    expect(bad(r.said)).toEqual([])          // «A» в начале — вне поправленного куска (6.12.2026); «przebudzenie.» — слово верное, не хватило только «m»
    expect(bad(r.fix)).toEqual(['m'])
    expect(r.fix.at(-1)).toEqual([{ t: 'przebudzenie' }, { t: 'm', d: true }, { t: '.' }])
  })
  it('неверное окончание: зачёркнут хвост ученика и подсвечен хвост эталона', () => {
    const r = diffWords('Mam dobry dom', 'Mam dobrą dom')
    expect(bad(r.said)).toEqual(['y']); expect(bad(r.fix)).toEqual(['ą'])
  })
  it('лишняя буква в начале слова: зачёркнута только она', () => {
    const r = diffWords('W łazience czyściłem zęby i umyłem twarz.', 'W łazience czyściłem zęby i myłem twarz.')
    expect(bad(r.said)).toEqual(['u']); expect(bad(r.fix)).toEqual([])
  })
  it('совсем другое слово — целиком', () => {
    const r = diffWords('Idę do kina', 'Idę do szkoły')
    expect(bad(r.said)).toEqual(['kina']); expect(bad(r.fix)).toEqual(['szkoły'])
  })
  it('эталон — кусок фразы: слова вне куска не зачёркиваем', () => {
    const r = diffWords('Mój wczorajszy dzień rozpoczynał się od pobudku.', 'od pobudki.')
    expect(bad(r.said)).toEqual(['u']); expect(bad(r.fix)).toEqual(['i'])
  })
  it('пропущенное слово подсвечивается только в эталоне', () => {
    const r = diffWords('Idę do domu', 'Idę dziś do domu')
    expect(bad(r.said)).toEqual([]); expect(bad(r.fix)).toEqual(['dziś'])
  })
})
describe('diffWords: лишнее в начале и в конце — не ошибка (6.12.2026)', () => {
  const marked = (w: { t: string; d?: boolean }[][]) => w.flat().filter(p => p.d).map(p => p.t)
  it('«Hello,» в начале не зачёркивается, настоящие ошибки внутри — да', () => {
    const r = diffWords('Hello, yesterday I woke up early because I was working.', 'Yesterday I woke up early because I had to work.')
    expect(marked(r.said)).toEqual(['was', 'ing']); expect(marked(r.fix)).toEqual(['had', 'to'])
  })
  it('лишнее слово в конце тоже не зачёркивается, а замена внутри — да', () => {
    expect(marked(diffWords('I woke up early okay', 'I woke up early').said)).toEqual([])
    expect(marked(diffWords('Idę do kina', 'Idę do szkoły').said)).toEqual(['kina'])
    expect(marked(diffWords('I Hello woke up', 'I woke up').said)).toEqual(['Hello'])
  })
})
describe('diffWords: недосказанное окончание (6.12.2026)', () => {
  const mk = (w: { t: string; m?: boolean }[][]) => w.flat().filter(p => p.m).map(p => p.t)
  it('«otworzył» → «otworzyłem»: слово ученика помечено m, зачёркнутого нет, в эталоне подсвечено «em»', () => {
    const r = diffWords('Tam otworzył lodówkę i wyciągnął produkty dla śniadania.', 'otworzyłem lodówkę i wyciągnąłem produkty do śniadania.')
    expect(mk(r.said)).toEqual(['otworzył', 'wyciągnął']); expect(bad(r.said)).toEqual(['dla']); expect(bad(r.fix)).toEqual(['em', 'em', 'do'])
  })
  it('лишнее окончание или замена буквы — не m', () => {
    expect(mk(diffWords('Mam dobry dom', 'Mam dobrą dom').said)).toEqual([])
    expect(mk(diffWords('przebudzenie.', 'przebudzeniem.').said)).toEqual(['przebudzenie'])
  })
})
describe('gradeFromReply: без двоеточия, но с просьбой повторить (6.12.2026)', () => {
  it('эталон — всё перед «Powtórz» / «Repeat»', () => {
    expect(gradeFromReply('Wstałem około dziesiątej. Powtórz, proszę, ten fragment.')).toEqual({ ok: false, fix: 'Wstałem około dziesiątej.' })
    expect(gradeFromReply('To była kiełbasa i ser. Powtórz proszę to zdanie tylko raz.')).toEqual({ ok: false, fix: 'To była kiełbasa i ser.' })
    expect(gradeFromReply('Prawie dobrze. Wstałem około dziesiątej. Powtórz proszę.')).toEqual({ ok: false, fix: 'Wstałem około dziesiątej.' })
  })
  it('одно короткое «Blisko!» — не эталон; похвала по-прежнему верно', () => {
    expect(gradeFromReply('Blisko! Powtórz proszę.')).toBeNull()
    expect(gradeFromReply('Świetnie! Powtórz proszę jeszcze raz.')).toEqual({ ok: true })
  })
})
describe('gradeFromReply: кавычки вокруг эталона', () => {
  it('закрывающая кавычка перед точкой не попадает в эталон', () => {
    expect(gradeFromReply('To ważny moment! Poprawnie mówimy: "od pobudki". Powtórz proszę.')).toEqual({ ok: false, fix: 'od pobudki.' })
  })
})
describe('gradeFromReply: эталон из нескольких предложений — до «Powtórz» / «Repeat»', () => {
  it('Powtórz: исправление целиком, а не до первой точки', () => {
    expect(gradeFromReply('Rozumiem. Powiedz poprawnie: „Obudziłem się około dziesiątej. W pierwszej kolejności, kiedy już wstałem, poszedłem do łazienki i umyłem zęby oraz twarz”. Powtórz to proszę, tylko jeden raz.'))
      .toEqual({ ok: false, fix: 'Obudziłem się około dziesiątej. W pierwszej kolejności, kiedy już wstałem, poszedłem do łazienki i umyłem zęby oraz twarz.' })
  })
  it('Repeat (английский)', () => {
    expect(gradeFromReply('Almost. Say it like this: \"I woke up at ten. Then I went to the bathroom.\" Repeat it once, please.'))
      .toEqual({ ok: false, fix: 'I woke up at ten. Then I went to the bathroom.' })
  })
  it('Powtórz ещё не напечатано — показываем всё, что есть', () => {
    expect(gradeFromReply('Powiedz poprawnie: „Obudziłem się około dziesiątej. W pierwszej')).toEqual({ ok: false, fix: 'Obudziłem się około dziesiątej. W pierwszej' })
  })
  it('нет слова Powtórz / Repeat — до конца сообщения', () => {
    expect(gradeFromReply('Dobrze. Korygując końcówki, powiedz proszę za mną jeden raz: Zaczątem od pobudki. Wstałem około dziesiątej.')).toEqual({ ok: false, fix: 'Zaczątem od pobudki. Wstałem około dziesiątej.' })
  })
})
describe('gradeFromReply: любая форма слова Powtórz', () => {
  it('«Powtórzesz to poprawnie…» тоже стоп-слово', () => {
    expect(gradeFromReply('To naturalne. Powiedz proszę: \"Najpierw się obudziłem\". Powtórzesz to poprawnie jeden raz?')).toEqual({ ok: false, fix: 'Najpierw się obudziłem.' })
  })
})
describe('gradeFromReply: английские формулировки просьбы повторить', () => {
  it('Please repeat / Can you repeat / Repeating', () => {
    expect(gradeFromReply('Not quite. Better to say: I went to the bathroom. Please repeat.')).toEqual({ ok: false, fix: 'I went to the bathroom.' })
    expect(gradeFromReply('Try this: \"I woke up at ten. Then I left.\" Can you repeat it correctly once?')).toEqual({ ok: false, fix: 'I woke up at ten. Then I left.' })
    expect(gradeFromReply('Say: I woke up at ten. Then I left. Repeating it once is enough.')).toEqual({ ok: false, fix: 'I woke up at ten. Then I left.' })
  })
})
describe('diffWords: время цифрами и словами — не ошибка', () => {
  const marked = (w: { t: string; d?: boolean }[][]) => w.flat().filter(p => p.d).map(p => p.t)
  it('«10:00» ↔ «dziesiątej» не подсвечивается, остальные ошибки — да', () => {
    const r = diffWords('Porabiałam. Najpierw obudziłam się około 10:00.', 'Najpierw obudziłem się około dziesiątej.')
    expect(marked(r.said)).toEqual(['a']); expect(marked(r.fix)).toEqual(['e'])
  })
  it('наоборот: ученик сказал словами, эталон — цифрами', () => {
    const r = diffWords('Wstałem około dziesiątej', 'Wstałem około 10:00')
    expect(marked(r.said)).toEqual([]); expect(marked(r.fix)).toEqual([])
  })
})

describe('Картинка в разговор (5.12.2026)', () => {
  it('Live получает её кадром realtimeInput.video — не текстом и не звуком', async () => {
    const { imageMsg } = await import('../../utils/live')
    expect(imageMsg('QUJD')).toEqual({ realtimeInput: { video: { data: 'QUJD', mimeType: 'image/jpeg' } } })
    expect(imageMsg('QUJD', 'image/png').realtimeInput.video.mimeType).toBe('image/png')
  })
  it('у каждого языка есть подсказка, чтобы Gemini отреагировала на картинку', () => {
    for (const l of Object.values(LANGS)) expect(l.image.length).toBeGreaterThan(10)
    expect(LANGS['pl-PL'].image).toMatch(/zdjęcie/)
  })
})
