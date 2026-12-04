import { describe, it, expect } from 'vitest'
import { stepJson, applyStepJson, stepsFromJson, tplOf, TEMPLATES, typeId, tplFromType, type Step } from '../../utils/lesson'
import { DEF_PROMPT, LOCK, OPENER, EN_PROMPT, EN_LOCK, EN_OPENER, LANGS, EVAL_PROMPT, EVAL_ASK, talkCfg, talkTpl, gradeOn, talkFields, talkSystem, talkRole, EXAM_PROMPT, EXAM_STAR, notesItems, notesAdd, notesRemove, notesHas, noteClean, NOTE_MAX } from './defaults'
import { gradeFromReply } from './grade'
import { requests } from '../requests'

// «Разговор с Gemini» (только польский): JSON экрана показывает всё, что уходит в Live-модель, а в экране хранятся только отличия (20.11.2026)
describe('«Разговор с Gemini»: JSON экрана', () => {
  it('пустой экран → stepJson со всеми умолчаниями', () => {
    expect(stepJson({ id: 'a', kind: 'talk', text: '' })).toEqual({ kind: 'talk', text: '', ...talkCfg({}) })          it('проверка реплик (4.12.2026): включена только у talk и en_talk', () => {
    expect(gradeOn({ kind: 'talk' })).toBe(true); expect(gradeOn({ kind: 'talk', busuu: true })).toBe(true)
    expect(gradeOn({ kind: 'talk', ptt: true })).toBe(false); expect(gradeOn({ kind: 'talk', avatar: true })).toBe(false); expect(gradeOn({ kind: 'talk', exam: true, ptt: true })).toBe(false); expect(gradeOn({ kind: 'talk', lang: 'es-ES' })).toBe(false)
  })
  it('вердикт из ответа Gemini (grade.ts): двоеточие → исправление до точки; похвала → верно; иначе неясно', () => {
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: Pierwsza chwilka była, kiedy poszedłem do łazienki, gdzie umyłem zęby i twarz. Powtórz proszę ten poprawny wariant.')).toEqual({ ok: false, fix: 'Pierwsza chwilka była, kiedy poszedłem do łazienki, gdzie umyłem zęby i twarz.' })
    expect(gradeFromReply('Chyba miałeś na myśli: nic nie mówiłem, bo odpoczywałem. Jeśli chcesz, powiedz, co robiłeś później.')).toEqual({ ok: false, fix: 'nic nie mówiłem, bo odpoczywałem.' })
    expect(gradeFromReply('Not quite. Better to say: I went to the bathroom. Please repeat.')).toEqual({ ok: false, fix: 'I went to the bathroom.' })
    expect(gradeFromReply('Close! You can say: "I have been here since 12:30." Try again.')).toEqual({ ok: false, fix: 'I have been here since 12:30.' })
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: Pierwsza chwilka')).toEqual({ ok: false, fix: 'Pierwsza chwilka' })          // ещё печатается
    expect(gradeFromReply('Blisko! Lepiej powiedzieć tak: ')).toEqual({ ok: false })
    expect(gradeFromReply('Świetnie! Bardzo ładnie powtórzyłeś.')).toEqual({ ok: true }); expect(gradeFromReply('Tak, to zdanie było poprawne.')).toEqual({ ok: true }); expect(gradeFromReply('Great! Nice sentence.')).toEqual({ ok: true })
    for (const t of ['Śmiało, nie spiesz się.', 'Nie do końca cię zrozumiałam.', 'To była kiełbasa i ser. Powtórz proszę to zdanie tylko raz.', 'It is 12:30 now', '']) expect(gradeFromReply(t)).toBeNull()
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
