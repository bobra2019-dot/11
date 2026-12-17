// Telegram внутри RazOffer: вход в личный аккаунт, отправка сообщений лидам, приём ответов.
// Сессия хранится только на твоём сервере (data/db.json).
const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { NewMessage } = require('telegram/events');
const { Logger } = require('telegram/extensions');
const { computeCheck } = require('telegram/Password');
const bigInt = require('big-integer');
const QR = require('qrcode');

const clients = {};   // uid -> TelegramClient
const pending = {};   // uid -> { client, phone, hash, apiId, apiHash }
const sentIds = new Set(); // id сообщений, отправленных с сайта (чтобы не задвоить)
let ctx;              // { store, onMessage(uid, peerId, dir, text, msgId) }

const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Сервер не смог соединиться с Telegram. Проверь, что сервер не в России (там Telegram может блокироваться).')), ms))]);
const conf = uid => (ctx.store.db.settings[uid] ||= {}).tg ||= {};
const mk = (session, apiId, apiHash) => new TelegramClient(new StringSession(session || ''), +apiId, apiHash, { connectionRetries: 5, baseLogger: new Logger('error') });

// Понятные ошибки вместо кодов Telegram
function human(e) {
  const m = e?.errorMessage || e?.message || String(e);
  if (e?.seconds) return `Telegram просит подождать ${Math.ceil(e.seconds / 60)} мин. Слишком частые действия.`;
  const map = {
    PHONE_NUMBER_INVALID: 'Неверный номер. Формат: +79991234567',
    PHONE_CODE_INVALID: 'Неверный код', PHONE_CODE_EXPIRED: 'Код устарел, запроси новый',
    PASSWORD_HASH_INVALID: 'Неверный облачный пароль', API_ID_INVALID: 'Неверные api_id / api_hash',
    PEER_FLOOD: 'Telegram временно запретил писать незнакомым (спам-ограничение). Напиши @SpamBot, чтобы узнать срок. Пока пиши через кнопку «Открыть в Telegram» с телефона.',
    USER_PRIVACY_RESTRICTED: 'Человек запретил писать ему незнакомым', YOU_BLOCKED_USER: 'Ты заблокировал этот контакт',
    USER_IS_BLOCKED: 'Компания тебя заблокировала', INPUT_USER_DEACTIVATED: 'Аккаунт удалён',
    USERNAME_NOT_OCCUPIED: 'Такого @username нет', USERNAME_INVALID: 'Такого @username нет',
    PHONE_NUMBER_BANNED: 'Этот номер заблокирован в Telegram', PHONE_NUMBER_FLOOD: 'Слишком много попыток входа с этого номера, подожди несколько часов', SEND_CODE_UNAVAILABLE: 'Telegram больше не может отправить код этим способом. Подожди пару часов', PHONE_CODE_HASH_EMPTY: 'Запроси код заново',
    AUTH_KEY_UNREGISTERED: 'Сессия Telegram закончилась, подключи заново в «Настройках»',
  };
  return map[m] || m;
}

async function attach(uid, client) {
  clients[uid] = client;
  client.addEventHandler(async ev => {
    try {
      const msg = ev.message;
      if (!ev.isPrivate || !msg?.message) return;
      const peer = String(msg.peerId?.userId ?? msg.senderId);
      if (msg.out && sentIds.has(uid + ':' + msg.id)) return;
      ctx.onMessage(uid, peer, msg.out ? 'out' : 'in', msg.message, msg.id);
    } catch (e) { console.error('tg event', e.message); }
  }, new NewMessage({}));
}

async function boot(c) {
  ctx = c;
  for (const [uid, s] of Object.entries(ctx.store.db.settings)) {
    if (!s.tg?.session) continue;
    try { const cl = mk(s.tg.session, s.tg.apiId, s.tg.apiHash); await cl.connect(); await attach(+uid, cl); console.log('Telegram подключён для', uid); }
    catch (e) { console.error('Telegram не подключился:', human(e)); }
  }
}

// ---- вход ----
async function start(uid, { apiId, apiHash, phone }) {
  if (!+apiId || !apiHash) throw new Error('Нужны api_id и api_hash с my.telegram.org');
  phone = String(phone).replace(/[^\d+]/g, '');
  if (pending[uid]) await pending[uid].client.destroy().catch(() => {});
  const client = mk('', apiId, apiHash);
  try {
    const r = await within(25e3, (async () => { await client.connect(); return client.invoke(new Api.auth.SendCode({ phoneNumber: phone, apiId: +apiId, apiHash, settings: new Api.CodeSettings({}) })); })());
    pending[uid] = { client, phone, hash: r.phoneCodeHash, apiId: +apiId, apiHash };
    return where(r);
  } catch (e) { await client.destroy().catch(() => {}); throw new Error(human(e)); }
}
// Куда Telegram отправил код — показываем человеку
function where(r) {
  const t = r.type?.className || '', n = r.nextType?.className || '';
  const map = {
    'auth.SentCodeTypeApp': 'Код отправлен в приложение Telegram: открой чат «Telegram» (с синей галочкой) на телефоне или компьютере, где ты уже вошёл.',
    'auth.SentCodeTypeSms': 'Код отправлен по SMS.', 'auth.SentCodeTypeSmsWord': 'Код отправлен по SMS.', 'auth.SentCodeTypeSmsPhrase': 'Код отправлен по SMS.',
    'auth.SentCodeTypeFirebaseSms': 'Код отправлен по SMS.', 'auth.SentCodeTypeFragmentSms': 'Код отправлен через Fragment (для анонимных номеров).',
    'auth.SentCodeTypeCall': 'Telegram позвонит и продиктует код.', 'auth.SentCodeTypeFlashCall': 'Будет звонок: код — последние цифры номера.',
    'auth.SentCodeTypeMissedCall': 'Будет сброшенный звонок: код — последние цифры номера, с которого звонили.',
    'auth.SentCodeTypeEmailCode': `Код отправлен на почту для входа${r.type?.emailPattern ? ' (' + r.type.emailPattern + ')' : ''}.`,
  };
  if (t === 'auth.SentCodeTypeSetUpEmailRequired') throw new Error('Telegram требует сначала привязать почту для входа. В приложении Telegram: Настройки → Конфиденциальность → Почта для входа. Потом попробуй снова.');
  return { where: map[t] || 'Код отправлен. Проверь чат «Telegram» в приложении и SMS.', canResend: !!n, len: r.type?.length || 5 };
}
async function resend(uid) {
  const p = pending[uid]; if (!p) throw new Error('Сначала запроси код');
  try { const r = await p.client.invoke(new Api.auth.ResendCode({ phoneNumber: p.phone, phoneCodeHash: p.hash })); p.hash = r.phoneCodeHash; return where(r); }
  catch (e) { throw new Error(human(e)); }
}
async function finish(uid, p) {
  const me = await p.client.getMe();
  Object.assign(conf(uid), { apiId: p.apiId, apiHash: p.apiHash, session: p.client.session.save(), me: { name: [me.firstName, me.lastName].filter(Boolean).join(' '), username: me.username || '', phone: me.phone || '' } });
  ctx.store.save(); delete pending[uid];
  if (clients[uid]) await clients[uid].destroy().catch(() => {});
  await attach(uid, p.client);
  return status(uid);
}
async function code(uid, code) {
  const p = pending[uid]; if (!p) throw new Error('Сначала запроси код');
  try { await p.client.invoke(new Api.auth.SignIn({ phoneNumber: p.phone, phoneCodeHash: p.hash, phoneCode: String(code).trim() })); }
  catch (e) { if (e.errorMessage === 'SESSION_PASSWORD_NEEDED') return { needPassword: true }; throw new Error(human(e)); }
  return finish(uid, p);
}
// ---- вход по QR-коду: без SMS и кодов, сканируешь с телефона ----
async function qrStart(uid, { apiId, apiHash }) {
  if (!+apiId || !apiHash) throw new Error('Нужны api_id и api_hash с my.telegram.org');
  if (pending[uid]) await pending[uid].client.destroy().catch(() => {});
  const client = mk('', apiId, apiHash);
  await within(25e3, client.connect()).catch(async e => { await client.destroy().catch(() => {}); throw e; });
  const p = pending[uid] = { client, apiId: +apiId, apiHash, qr: null, state: 'qr', error: '' };
  client.signInUserWithQrCode({ apiId: +apiId, apiHash }, {
    qrCode: async ({ token }) => { p.qr = await QR.toDataURL('tg://login?token=' + token.toString('base64url'), { margin: 1, width: 280 }); },
    password: async hint => { p.state = 'password'; p.hint = hint || ''; return new Promise(ok => { p.pwResolve = ok; }); },
    onError: async e => { if (p.state === 'password') { p.error = human(e); p.pwDone?.(); return false; } p.error = human(e); return true; },
  }).then(() => finish(uid, p).then(() => { p.state = 'done'; p.pwDone?.(); }))
    .catch(e => { p.state = 'error'; p.error = p.error || human(e); p.pwDone?.(); client.destroy().catch(() => {}); });
  for (let i = 0; i < 30 && !p.qr && p.state === 'qr'; i++) await new Promise(r => setTimeout(r, 300));
  return qrState(uid);
}
function qrState(uid) {
  const p = pending[uid];
  if (!p) return { state: status(uid).connected ? 'done' : 'none' };
  return { state: p.state, qr: p.qr, error: p.error, hint: p.hint };
}
async function password(uid, pw) {
  const p = pending[uid]; if (!p) throw new Error('Сначала запроси код');
  if (p.pwResolve) {
    p.error = ''; const r = p.pwResolve; p.pwResolve = null;
    await new Promise(ok => { p.pwDone = ok; r(pw); setTimeout(ok, 20e3); });
    p.pwDone = null;
    if (status(uid).connected) return status(uid);
    throw new Error(p.error || 'Не удалось войти, попробуй ещё раз');
  }
  try { const srp = await p.client.invoke(new Api.account.GetPassword()); await p.client.invoke(new Api.auth.CheckPassword({ password: await computeCheck(srp, pw) })); }
  catch (e) { throw new Error(human(e)); }
  return finish(uid, p);
}
async function logout(uid) {
  const c = clients[uid]; delete clients[uid];
  if (c) { await within(10e3, c.invoke(new Api.auth.LogOut())).catch(() => {}); await c.destroy().catch(() => {}); }
  const s = ctx.store.db.settings[uid]; if (s) delete s.tg; ctx.store.save();
}
function status(uid) {
  const t = ctx.store.db.settings[uid]?.tg || {};
  const today = new Date().toDateString();
  return { connected: !!(t.session && clients[uid]), me: t.me || null, limit: t.limit || 20, newToday: t.day === today ? t.newCount || 0 : 0 };
}
function setLimit(uid, n) { conf(uid).limit = Math.max(1, Math.min(+n || 20, 50)); ctx.store.save(); }

// ---- поиск компании в Telegram ----
const digits = p => p.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
async function resolve(uid, lead) {
  const client = clients[uid];
  if (lead.tgPeer) return new Api.InputPeerUser({ userId: bigInt(lead.tgPeer.id), accessHash: bigInt(lead.tgPeer.hash) });
  const users = [], phones = new Set();
  for (const v of lead.contacts.tg) {
    const m = v.match(/t\.me\/(\+?[\w\d]+)/i); if (!m) continue;
    if (m[1].startsWith('+')) phones.add(digits(m[1])); else users.push(m[1]);
  }
  for (const p of lead.contacts.phones) { const d = digits(p); if (/^79\d{9}$/.test(d)) phones.add(d); }
  for (const name of users) {
    try { const r = await client.invoke(new Api.contacts.ResolveUsername({ username: name })); const u = r.users[0]; if (u && !u.bot) return save(lead, u); } catch {}
  }
  for (const ph of [...phones].slice(0, 2)) {
    const r = await client.invoke(new Api.contacts.ImportContacts({ contacts: [new Api.InputPhoneContact({ clientId: bigInt(Date.now()), phone: '+' + ph, firstName: lead.name.slice(0, 60), lastName: '' })] }));
    const u = r.users[0];
    if (u) { await client.invoke(new Api.contacts.DeleteContacts({ id: [u] })).catch(() => {}); return save(lead, u); }
  }
  return null;
}
function save(lead, u) {
  lead.tgPeer = { id: String(u.id), hash: String(u.accessHash), username: u.username || '', name: [u.firstName, u.lastName].filter(Boolean).join(' ') };
  ctx.store.save();
  return new Api.InputPeerUser({ userId: u.id, accessHash: u.accessHash });
}

// ---- отправка с защитой от спам-блока ----
async function send(uid, lead, text) {
  const client = clients[uid]; if (!client) throw new Error('Telegram не подключён. Настройки → Telegram');
  const isNew = !lead.tgPeer;
  const t = conf(uid), today = new Date().toDateString();
  if (t.day !== today) { t.day = today; t.newCount = 0; }
  if (isNew) {
    if (t.newCount >= (t.limit || 20)) throw new Error(`Лимит новых чатов на сегодня (${t.limit || 20}) исчерпан. Это защита от бана. Тем, кому уже писал, отправлять можно.`);
    const wait = 40e3 - (Date.now() - (t.lastNew || 0));
    if (wait > 0) throw new Error(`Подожди ${Math.ceil(wait / 1000)} сек. перед новым чатом. Так Telegram не заподозрит спам.`);
  }
  try {
    const peer = await resolve(uid, lead);
    if (!peer) throw new Error('Компания не найдена в Telegram: номер не зарегистрирован или скрыт настройками. Попробуй WhatsApp или звонок.');
    const m = await client.sendMessage(peer, { message: text });
    sentIds.add(uid + ':' + m.id);
    if (isNew) { t.newCount++; t.lastNew = Date.now(); }
    ctx.store.save();
    return { id: m.id, to: lead.tgPeer };
  } catch (e) { throw new Error(human(e)); }
}

// ---- уведомления себе («Избранное»): горячие лиды и ответы ----
async function notify(uid, text) {
  const client = clients[uid];
  if (!client) return false;
  try { await client.sendMessage('me', { message: String(text).slice(0, 1500) }); return true; }
  catch { return false; }
}

module.exports = { boot, start, resend, qrStart, qrState, code, password, logout, status, setLimit, send, notify };
