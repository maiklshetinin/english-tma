// «Выбери ответ»: готовые варианты для «рыб» — общее для описания (def.ts) и lesson.ts (fishLesson). lesson.ts импортирует отсюда.
import { fish } from '../../_core/util'

export const OPT = {
  ok: () => ({ w: 'go ahead', t: 'давай, вперёд', audio: fish('go-ahead.mp3') }),
  good: () => ({ w: 'sounds good', t: 'звучит отлично', audio: fish('sounds-good.mp3'), image: fish('sounds-good.jpg') }),
  fine: () => ({ w: 'it’s fine', t: 'всё в порядке', audio: fish('its-fine.mp3'), image: fish('its-fine.jpg') }),
  np: () => ({ w: 'no problem', t: 'без проблем', audio: fish('no-problem.mp3'), image: fish('no-problem.jpg') }),
}
