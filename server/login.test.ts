// Запуск: npx tsx login.test.ts  (без Firebase — база имитируется в памяти)
import { makeLogin } from './login.js'

import { store, db, FieldValue } from './fake-db.js'
const auth = { createCustomToken: async (uid: string, claims: object) => JSON.stringify({ uid, ...claims }) }
const login = makeLogin({ db, auth, FieldValue, teacherIds: ['1'], devIds: ['7'] })

let bad = 0
const ok = (name: string, c: unknown) => { console.log(c ? 'PASS' : 'FAIL', name); if (!c) bad++ }
const tryLogin = async (id: number, startParam = '', extra: object = {}): Promise<any> => { try { return JSON.parse((await login({ user: { id, first_name: 'N' + id, username: 'u' + id, photo_url: 'p' + id, ...extra }, startParam })).token) } catch (e: any) { return { err: e.status } } }

store.set('students/s1', { name: 'Маша', archived: false, status: 'invited', tgId: null })
store.set('invites/inviteCodeAAAA', { studentId: 's1' })
store.set('invites/inviteCodeBBBB', { studentId: 's1' })
store.set('invites/inviteCodeZZZZ', { studentId: 'nope' })

let r = await tryLogin(1);                                  ok('преподаватель из TEACHER_IDS', r.role === 'teacher' && r.studentId === null)
ok('у преподавателя нет флага разработчика', !r.dev)
r = await tryLogin(7);                                      ok('разработчик из DEV_IDS: преподаватель + dev', r.role === 'teacher' && r.dev === true)
r = await tryLogin(50);                                     ok('посторонний без приглашения → 403', r.err === 403)
r = await tryLogin(50, 'invite_inviteCodeZZZZ');            ok('приглашение на несуществующего ученика → 403', r.err === 403)
r = await tryLogin(50, 'invite_unknownCode1234');           ok('несуществующий код → 403', r.err === 403)
r = await tryLogin(10, 'invite_inviteCodeAAAA');            ok('ученик по приглашению', r.role === 'student' && r.studentId === 's1' && r.uid === 'tg:10')
ok('запись ученика привязана и активна', store.get('students/s1').tgId === 10 && store.get('students/s1').status === 'active' && store.get('students/s1').photoUrl === 'p10')
ok('приглашение помечено использованным', store.get('invites/inviteCodeAAAA').usedBy === 'tg:10')
ok('создан users/tg:10 с ролью student', store.get('users/tg:10')?.role === 'student' && store.get('users/tg:10')?.studentId === 's1')
r = await tryLogin(11, 'invite_inviteCodeAAAA');            ok('повторное использование ссылки другим аккаунтом → 403', r.err === 403)
r = await tryLogin(10);                                     ok('ученик заходит без ссылки', r.role === 'student' && r.studentId === 's1')
r = await tryLogin(10, '', { photo_url: 'NEW' });           ok('фото ученика обновляется в записи', store.get('students/s1').photoUrl === 'NEW')
r = await tryLogin(12, 'invite_inviteCodeBBBB');            ok('новое приглашение на ту же запись → привязан другой аккаунт', r.role === 'student' && store.get('students/s1').tgId === 12)
ok('старый аккаунт потерял доступ (users удалён)', !store.has('users/tg:10'))
r = await tryLogin(10);                                     ok('старый аккаунт → 403', r.err === 403)
store.set('students/s1', { ...store.get('students/s1'), archived: true })
r = await tryLogin(12);                                     ok('ученик в архиве → 403', r.err === 403)
store.set('students/s2', { name: 'Петя', archived: true }); store.set('invites/inviteCodeCCCC', { studentId: 's2' })
r = await tryLogin(13, 'invite_inviteCodeCCCC');            ok('приглашение на архивного → 403', r.err === 403)
r = await tryLogin(1);                                      ok('преподаватель входит как раньше', r.role === 'teacher')
// Запись ученика удалили (в т. ч. вручную в базе), а users/tg:<id> остался со старым studentId — новая ссылка должна пускать
store.set('users/tg:20', { role: 'student', studentId: 'deleted', tgId: 20, createdAt: 'old' })
r = await tryLogin(20);                                     ok('старая привязка на удалённую запись → 403', r.err === 403)
store.set('students/s3', { name: 'Саша', archived: false, status: 'invited', tgId: null }); store.set('invites/inviteCodeDDDD', { studentId: 's3' })
r = await tryLogin(20, 'invite_inviteCodeDDDD');            ok('новая ссылка при старой битой привязке → вход', r.role === 'student' && r.studentId === 's3')
ok('users/tg:20 перепривязан к новой записи', store.get('users/tg:20')?.studentId === 's3' && store.get('users/tg:20')?.createdAt === 'old')
ok('новая запись активна и привязана', store.get('students/s3').tgId === 20 && store.get('students/s3').status === 'active')
r = await tryLogin(20);                                     ok('дальше входит без ссылки', r.role === 'student' && r.studentId === 's3')
// Ученик с живой записью открыл ссылку на новую запись — переходит на неё, старая снова «ждёт приглашения»
store.set('students/s4', { name: 'Саша 2', archived: false, status: 'invited', tgId: null }); store.set('invites/inviteCodeEEEE', { studentId: 's4' })
r = await tryLogin(20, 'invite_inviteCodeEEEE');            ok('ссылка на другую запись → переход', r.studentId === 's4' && store.get('students/s3').tgId === null && store.get('students/s3').status === 'invited')
r = await tryLogin(20, 'invite_inviteCodeEEEE');            ok('та же (уже использованная) ссылка не мешает входу', r.role === 'student' && r.studentId === 's4')
// Убрали преподавателя из TEACHER_IDS: в базе у него осталась роль teacher, но войти он больше не может
const login2 = makeLogin({ db, auth, FieldValue, teacherIds: [], devIds: ['7'] })
const st2 = await login2({ user: { id: 1, first_name: 'N1', username: 'u1', photo_url: 'p1' }, startParam: '' }).then(() => 200, (e: any) => e.status)
ok('убран из TEACHER_IDS — вход закрыт (403), хотя в базе роль teacher', st2 === 403 && store.get('users/tg:1').role === 'teacher')
// --- список учеников одним документом: вход ученика сбрасывает копию, если что-то в записи изменилось ---
{
  const view = () => ({ v: 1, at: Date.now(), alive: { s9: { name: 'Зина' } }, archived: {} })
  store.set('students/s9', { name: 'Зина', archived: false, status: 'invited', tgId: null }); store.set('invites/inviteCodeFFFF', { studentId: 's9' })
  store.set('studentsView/all', view())
  let r2 = await tryLogin(30, 'invite_inviteCodeFFFF')
  ok('копия списка: ученик привязал аккаунт по ссылке — копия сброшена', r2.role === 'student' && !store.has('studentsView/all'))
  store.set('studentsView/all', view())
  r2 = await tryLogin(30)
  ok('копия списка: ученик вошёл, ничего не изменилось — копия на месте', r2.role === 'student' && store.has('studentsView/all'))
  r2 = await tryLogin(30, '', { photo_url: 'ДРУГОЕ' })
  ok('копия списка: у ученика сменилось фото — копия сброшена', store.get('students/s9').photoUrl === 'ДРУГОЕ' && !store.has('studentsView/all'))
}
process.exit(bad ? 1 : 0)
