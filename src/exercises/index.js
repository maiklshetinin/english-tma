// Упражнения-шаблоны (18.11.2026): у каждого типа своя папка — разметка (.vue, один файл и для ученика, и для правки)
// и описание (.json: поля, как засчитывается ответ, какие слова идут в Review, навыки, время, лимиты).
// Общие детали — в parts/ (ExHead, ExMedia, ExAudio, ExText, ExRich, ExSay, ExTool, ExPop).
import './parts/ex.css'
import Intro from './busuu/intro/Intro.vue'
import Choice from './busuu/choice/Choice.vue'
import Tip from './busuu/tip/Tip.vue'
import Pairs from './busuu/pairs/Pairs.vue'
import Order from './busuu/order/Order.vue'
import Speak from './busuu/speak/Speak.vue'
import Gap from './busuu/gap/Gap.vue'
import Answer from './busuu/answer/Answer.vue'
import Odd from './uchebnik/odd/Odd.vue'
import Sort from './uchebnik/sort/Sort.vue'
import Kp from './karta-polaka/kp/Kp.vue'
import Talk from './talk/Talk.vue'
import Mf from './murphy/mf/Mf.vue'
import Card from './karta-polaka/card/Card.vue'
import intro from './busuu/intro/intro.json'
import choice from './busuu/choice/choice.json'
import tip from './busuu/tip/tip.json'
import pairs from './busuu/pairs/pairs.json'
import order from './busuu/order/order.json'
import speak from './busuu/speak/speak.json'
import gap from './busuu/gap/gap.json'
import answer from './busuu/answer/answer.json'
import odd from './uchebnik/odd/odd.json'
import sort from './uchebnik/sort/sort.json'
import kp from './karta-polaka/kp/kp.json'
import talk from './talk/talk.json'
import mf from './murphy/mf/mf.json'
import card from './karta-polaka/card/card.json'

export const EX = {
  intro: { ...intro, view: Intro },
  choice: { ...choice, view: Choice },
  tip: { ...tip, view: Tip },
  pairs: { ...pairs, view: Pairs },
  order: { ...order, view: Order },
  speak: { ...speak, view: Speak },
  gap: { ...gap, view: Gap },
  answer: { ...answer, view: Answer },
  odd: { ...odd, view: Odd },
  sort: { ...sort, view: Sort },
  kp: { ...kp, view: Kp },
  card: { ...card, view: Card },
  talk: { ...talk, view: Talk },
  mf: { ...mf, view: Mf },          // «Красный Мерфи» (25.11.2026): объяснение A–D и упражнения как в English Grammar in Use
}
/** Шаблон экрана по его типу (все 11 типов — тут) */
export const exOf = (s) => (s && EX[s.kind]) || null
