// Мелкие помощники упражнения «Ответ по смыслу» (src/exercises/kp) и значки ИИ-сервисов.

/** Эталон без разметки оформления (**жирный**, ==термин==, _курсив_, «• ») — так его видит модель */
export const kpPlain = (t) => String(t ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/(^|[^\p{L}\d])_(.+?)_(?![\p{L}\d])/gu, '$1$2').replace(/^• /gm, '- ')

/** Значок ИИ-сервиса (файлы — public/ai/); нет — пусто, показываем только название */
const AI_ICON = { ChatGPT: 'gpt.svg', Gemini: 'gemini.svg', Claude: 'Claude Spark - Clay.svg' }
export const aiIcon = (site) => (AI_ICON[site] ? import.meta.env.BASE_URL + 'ai/' + encodeURIComponent(AI_ICON[site]) : '')
