// Локальный стек одной командой: `npm run local`
//   эмуляторы Firebase (Firestore :8080, Auth :9099, интерфейс :4000) + сервер (:3000) + фронт (:5173).
// Данные базы сохраняются в папку emu-data/ при выходе (Ctrl+C) и подхватываются при следующем запуске.
//
//   npm run local                  → войти как преподаватель (Telegram id 111111)
//   npm run local -- --as 222222   → войти как другой пользователь (например, ученик)
//   npm run local -- --start <код> → передать start_param (код приглашения ученика)
//   npm run local -- --front-only  → только фронт, а сервер (Render) и база (Firebase) — тестовые, удалённые; настройки в .env.cloud
//   npm run local -- --prepare     → только создать server/.env и .env.emu, ничего не запускать
//   npm run local -- --reset       → стереть локальную базу (emu-data/) перед запуском
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) }
const PROJECT = 'demo-tma'                       // префикс demo- = эмулятор никогда не обращается к настоящему Firebase
const BOT_TOKEN = '123456:LOCAL_FAKE_TOKEN'      // фейковый: подписываем им initData сами, настоящий бот не нужен
const TEACHER_ID = 111111
const frontOnly = !!arg('front-only', false)
const asId = Number(arg('as', TEACHER_ID))
const startParam = String(arg('start', '') === true ? '' : arg('start', ''))

// Режим --front-only: настройки тестового облака берём из .env.cloud (шаблон — tools/cloud.env.example)
if (frontOnly) {
  const cfgFile = path.join(root, '.env.cloud')
  if (!fs.existsSync(cfgFile)) { console.error('Нет файла .env.cloud — скопируйте tools/cloud.env.example в .env.cloud и заполните.'); process.exit(1) }
  const cfg = Object.fromEntries(fs.readFileSync(cfgFile, 'utf8').split(/\r?\n/).filter((l) => /^\s*[A-Z_]+\s*=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
  const need = ['VITE_API_URL', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'BOT_TOKEN', 'TG_ID']
  const miss = need.filter((k) => !cfg[k] || /your-|^xxx|^</i.test(cfg[k]))
  if (miss.length) { console.error('В .env.cloud не заполнено: ' + miss.join(', ')); process.exit(1) }
  const id = Number(arg('as', cfg.TG_ID))
  const sign = (user, start) => {
    const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) })
    if (start) p.set('start_param', start)
    const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n')
    const secret = crypto.createHmac('sha256', 'WebAppData').update(cfg.BOT_TOKEN).digest()
    p.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'))
    return p.toString()
  }
  const st = arg('start', ''); const start = st === true ? '' : String(st)
  fs.writeFileSync(path.join(root, '.env.emu'), [
    `VITE_API_URL=${cfg.VITE_API_URL.replace(/\/+$/, '')}`, `VITE_BOT_USERNAME=${cfg.VITE_BOT_USERNAME || 'test_bot'}`,
    ...['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID'].map((k) => `${k}=${cfg[k]}`),
    `VITE_DEV_INIT_DATA=${sign({ id, first_name: cfg.TG_NAME || 'Tester', username: cfg.TG_USERNAME || `tester_${id}` }, start)}`, '',
  ].join('\n'))
  console.log(`режим front-only: сервер ${cfg.VITE_API_URL}, вход как Telegram id ${id}`)
  if (arg('prepare', false)) process.exit(0)
  const c = spawn('npx vite --mode emu --host --port 5173 --strictPort', { cwd: root, shell: true, stdio: 'inherit' })
  process.on('SIGINT', () => c.kill('SIGINT')); c.on('exit', (code) => process.exit(code ?? 0))
  await new Promise(() => {})
}

// 1) server/.env — создаём один раз (если файл уже есть, не трогаем)
const serverEnv = path.join(root, 'server', '.env')
if (!fs.existsSync(serverEnv)) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  const sa = { type: 'service_account', project_id: PROJECT, private_key_id: 'local', private_key: privateKey, client_email: `local@${PROJECT}.iam.gserviceaccount.com`, client_id: '1' }
  fs.writeFileSync(serverEnv, [
    '# Создано tools/local.mjs — ТОЛЬКО для локального стека с эмуляторами, ключ фейковый',
    `BOT_TOKEN=${BOT_TOKEN}`, 'BOT_USERNAME=local_bot', `TEACHER_IDS=${TEACHER_ID}`, `DEV_IDS=${TEACHER_ID}`,
    'ALLOWED_ORIGIN=http://localhost:5173,http://127.0.0.1:5173', 'SCHEDULE_TZ=Europe/Warsaw',
    'FIRESTORE_EMULATOR_HOST=127.0.0.1:8080', 'FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099', `GCLOUD_PROJECT=${PROJECT}`,
    `FIREBASE_SERVICE_ACCOUNT='${JSON.stringify(sa)}'`, '',
  ].join('\n'))
  console.log('создан server/.env')
}

// 2) .env.emu — фронт: подписанный initData (как у Telegram). Свежий при каждом запуске: сервер принимает подпись не старше суток
const signInitData = (user, start) => {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) })
  if (start) p.set('start_param', start)
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n')
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
  p.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'))
  return p.toString()
}
const user = { id: asId, first_name: asId === TEACHER_ID ? 'Teacher' : `User ${asId}`, username: `local_${asId}` }
fs.writeFileSync(path.join(root, '.env.emu'), [
  'VITE_API_URL=http://localhost:3000', 'VITE_BOT_USERNAME=local_bot',
  'VITE_FIREBASE_API_KEY=fake-api-key', `VITE_FIREBASE_AUTH_DOMAIN=${PROJECT}.firebaseapp.com`, `VITE_FIREBASE_PROJECT_ID=${PROJECT}`, 'VITE_FIREBASE_APP_ID=1:1:web:local',
  'VITE_AUTH_EMULATOR=http://127.0.0.1:9099', `VITE_DEV_INIT_DATA=${signInitData(user, startParam)}`, '',
].join('\n'))
console.log(`вход как Telegram id ${asId}${asId === TEACHER_ID ? ' (преподаватель)' : ''}`)
if (arg('prepare', false)) process.exit(0)

// 3) запуск
const data = path.join(root, 'emu-data')
if (arg('reset', false)) fs.rmSync(data, { recursive: true, force: true })
const children = []
const run = (name, cmd, cwd = root) => {
  const c = spawn(cmd, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const pipe = (s, out) => s.on('data', (b) => String(b).split(/\r?\n/).filter(Boolean).forEach((l) => out.write(`[${name}] ${l}\n`)))
  pipe(c.stdout, process.stdout); pipe(c.stderr, process.stderr)
  c.on('exit', (code) => { if (!stopping) { console.error(`[${name}] завершился (код ${code}) — останавливаю остальное`); stop(1) } })
  children.push(c); return c
}
let stopping = false
const stop = (code = 0) => {
  if (stopping) return; stopping = true
  // эмулятор при SIGINT/SIGTERM сам записывает базу в emu-data — ждём его, а не убиваем сразу
  children.forEach((c) => { try { process.platform === 'win32' ? spawn('taskkill', ['/pid', String(c.pid), '/T'], { shell: true }) : c.kill('SIGINT') } catch {} })
  setTimeout(() => process.exit(code), 8000)
  let left = children.filter((c) => c.exitCode === null).length
  if (!left) process.exit(code)
  children.forEach((c) => c.on('exit', () => { if (--left <= 0) process.exit(code) }))
}
process.on('SIGINT', () => stop(0)); process.on('SIGTERM', () => stop(0))

const waitPort = (port, ms = 120000) => new Promise((ok, fail) => {
  const t0 = Date.now()
  const tryOnce = () => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); ok() }); s.on('error', () => { s.destroy(); Date.now() - t0 > ms ? fail(new Error(`порт ${port} не открылся`)) : setTimeout(tryOnce, 500) }) }
  tryOnce()
})

const imp = fs.existsSync(path.join(data, 'firebase-export-metadata.json')) ? ' --import=./emu-data' : ''
console.log(imp ? 'база: подхватываю emu-data/' : 'база: пустая (emu-data/ ещё нет)')
run('emu', `npx -y firebase-tools emulators:start --only auth,firestore --project ${PROJECT}${imp} --export-on-exit=./emu-data`)
await Promise.all([waitPort(8080), waitPort(9099)]).catch((e) => { console.error(e.message + '. Проверьте, что установлена Java (java -version).'); stop(1) })
if (!fs.existsSync(path.join(root, 'server', 'node_modules'))) await new Promise((ok) => spawn('npm install', { cwd: path.join(root, 'server'), shell: true, stdio: 'inherit' }).on('exit', ok))
run('server', 'npm run dev', path.join(root, 'server'))
await waitPort(3000).catch(() => {})
run('front', 'npx vite --mode emu --host --port 5173 --strictPort')
console.log('\nФронт:     http://localhost:5173/english-tma/\nСервер:    http://localhost:3000\nБаза (UI): http://localhost:4000\nОстановить: Ctrl+C (база сохранится в emu-data/)\n')
