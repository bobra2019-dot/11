// RazOffer — поиск малого бизнеса без сайта, контакты, ИИ-сообщения и мини-CRM
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const gis = require('./lib/gis');
const ai = require('./lib/ai');
const demo = require('./lib/demo');
const { siteType, score, isFood, mainSite } = require('./lib/score');
const { checkSite } = require('./lib/enrich');
const CITIES = require('./lib/cities');
const tg = require('./lib/tg');

const PORT = +process.env.PORT || 3100;
const PUBLIC = path.join(__dirname, 'public');
const db = () => store.db;
const now = () => Date.now();
const DAY = 864e5;

// ---------- ключи доступа ----------
const newKey = () => 'RZ-' + Array.from({ length: 3 }, () => crypto.randomBytes(2).toString('hex').toUpperCase()).join('-');
if (!db().users.some(u => u.role === 'admin')) {
  const key = newKey();
  db().users.push({ id: store.id(), key, name: 'Админ', role: 'admin', active: true, expires: null, created: now() });
  store.flush();
  fs.writeFileSync(path.join(store.DIR, 'admin-key.txt'), key + '\n');
}
const adminKey = db().users.find(u => u.role === 'admin').key;

function auth(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const s = db().sessions[t];
  if (!s) return null;
  const u = db().users.find(x => x.id === s.uid);
  if (!u || !u.active || (u.expires && u.expires < now())) return null;
  return u;
}

// ---------- лиды ----------
const cityName = slug => (CITIES.find(c => c[0] === slug) || [slug, slug])[1];
function rescore(l) {
  Object.assign(l, score(l));
  return l;
}
const STATUSES = ['new', 'written', 'replied', 'meeting', 'client', 'rejected', 'skip'];

// ---------- очередь сбора (одна задача за раз, бережно к 2ГИС) ----------
let running = false;
async function runQueue() {
  if (running) return; running = true;
  try {
    let job;
    while ((job = db().jobs.find(j => j.status === 'queued'))) await runJob(job);
  } finally { running = false; }
}
async function runJob(job) {
  job.status = 'running'; job.started = now(); store.save();
  try {
    let page = 1, pages = 1;
    do {
      const r = await gis.searchPage(job.city, job.query, page);
      pages = Math.min(r.pages, job.maxPages); job.total = r.total; job.pages = pages;
      for (const b of r.items) {
        if (job.status === 'cancel') throw new Error('Остановлено');
        job.seen++;
        const exists = db().leads.find(l => l.uid === job.uid && l.gisId === b.gisId);
        if (exists) { job.dupes++; store.save(); continue; }
        await gis.sleep(1200 + Math.random() * 800);
        let f;
        try { f = await gis.firm(job.city, b.gisId); } catch { f = { ...b, contacts: { phones: [], emails: [], tg: [], wa: [], vk: [], ig: [], other: [], sites: [] } }; }
        const lead = {
          id: store.id(), uid: job.uid, jobId: job.id, ...f, city: job.city, cityName: cityName(job.city), query: job.query,
          siteType: siteType(f.contacts.sites), siteStatus: null, owner: '', status: 'new', note: '', nextAt: null,
          created: now(), updated: now(),
        };
        if (lead.siteType === 'own') {
          const c = await checkSite(mainSite(lead.contacts.sites));
          lead.siteStatus = c.status;
          if (c.found) for (const k of Object.keys(c.found)) for (const v of c.found[k]) if (!lead.contacts[k].includes(v)) lead.contacts[k].push(v);
        }
        db().leads.push(rescore(lead));
        job.added++; if (lead.priority === 'hot') job.hot++;
        store.save();
      }
      page++;
      if (page <= pages) await gis.sleep(2000 + Math.random() * 1000);
    } while (page <= pages);
    job.status = 'done';
  } catch (e) {
    job.status = job.status === 'cancel' ? 'cancelled' : 'error'; job.error = e.message;
  }
  job.finished = now(); store.save();
}
// после перезапуска сервера возобновляем незаконченное
db().jobs.filter(j => j.status === 'running').forEach(j => j.status = 'queued');
setTimeout(runQueue, 1000);

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
function send(res, code, data, type) {
  const body = type ? data : JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
const body = req => new Promise((ok, bad) => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 2e6) req.destroy(); });
  req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch { bad(new Error('Неверный JSON')); } });
});
const pub = u => { const { key, ...rest } = u; return { ...rest, key: key.slice(0, 7) + '…' }; };

const routes = [];
const on = (m, p, fn, opt = {}) => routes.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn, ...opt });

on('POST', '/api/login', async (req, res, { b }) => {
  const u = db().users.find(x => x.key === String(b.key || '').trim().toUpperCase());
  if (!u) return send(res, 401, { error: 'Ключ не найден' });
  if (!u.active) return send(res, 403, { error: 'Ключ отключён' });
  if (u.expires && u.expires < now()) return send(res, 403, { error: 'Срок действия ключа истёк' });
  const t = crypto.randomBytes(24).toString('hex');
  db().sessions[t] = { uid: u.id, created: now() };
  u.lastLogin = now(); store.save();
  send(res, 200, { token: t, user: pub(u) });
}, { open: true });

on('GET', '/api/me', (req, res, { u }) => send(res, 200, { user: pub(u), cities: CITIES, statuses: STATUSES, tg: tg.status(u.id) }));
on('GET', '/api/unread', (req, res, { u }) => send(res, 200, { n: db().leads.filter(l => l.uid === u.id && l.unread).length }));
on('POST', '/api/logout', (req, res) => { delete db().sessions[(req.headers.authorization || '').replace('Bearer ', '')]; store.save(); send(res, 200, { ok: true }); });

// ключи (только админ)
on('GET', '/api/keys', (req, res) => send(res, 200, db().users.map(u => ({ ...u, leads: db().leads.filter(l => l.uid === u.id).length }))), { admin: true });
on('POST', '/api/keys', (req, res, { b }) => {
  const u = { id: store.id(), key: newKey(), name: String(b.name || 'Без имени').slice(0, 60), role: 'user', active: true, expires: b.days ? now() + b.days * DAY : null, created: now() };
  db().users.push(u); store.save(); send(res, 200, u);
}, { admin: true });
on('PATCH', '/api/keys/:id', (req, res, { b, p }) => {
  const u = db().users.find(x => x.id === +p.id); if (!u || u.role === 'admin') return send(res, 404, { error: 'Нет ключа' });
  if ('active' in b) u.active = !!b.active;
  if ('days' in b) u.expires = b.days ? now() + b.days * DAY : null;
  if ('name' in b) u.name = String(b.name).slice(0, 60);
  store.save(); send(res, 200, u);
}, { admin: true });
on('DELETE', '/api/keys/:id', (req, res, { p }) => {
  const u = db().users.find(x => x.id === +p.id); if (!u || u.role === 'admin') return send(res, 404, { error: 'Нет ключа' });
  db().users = db().users.filter(x => x !== u);
  for (const [t, s] of Object.entries(db().sessions)) if (s.uid === u.id) delete db().sessions[t];
  store.save(); send(res, 200, { ok: true });
}, { admin: true });

// поиск
on('POST', '/api/jobs', (req, res, { u, b }) => {
  const city = String(b.city || '').trim(), query = String(b.query || '').trim();
  if (!/^[a-z_]+$/.test(city) || !query) return send(res, 400, { error: 'Укажи город и сферу' });
  const job = { id: store.id(), uid: u.id, city, cityName: cityName(city), query, maxPages: Math.max(1, Math.min(+b.pages || 3, 65)), status: 'queued', seen: 0, added: 0, dupes: 0, hot: 0, total: 0, created: now() };
  db().jobs.push(job); store.save(); runQueue(); send(res, 200, job);
});
on('GET', '/api/jobs', (req, res, { u }) => send(res, 200, db().jobs.filter(j => j.uid === u.id).slice(-30).reverse()));
on('POST', '/api/jobs/:id/cancel', (req, res, { u, p }) => {
  const j = db().jobs.find(x => x.id === +p.id && x.uid === u.id); if (!j) return send(res, 404, {});
  j.status = j.status === 'queued' ? 'cancelled' : 'cancel'; store.save(); send(res, 200, j);
});

// лиды
on('GET', '/api/leads', (req, res, { u, q }) => {
  let L = db().leads.filter(l => l.uid === u.id);
  if (q.status) L = L.filter(l => l.status === q.status);
  if (q.priority) L = L.filter(l => l.priority === q.priority);
  if (q.site) L = L.filter(l => (l.siteStatus === 'dead' ? 'dead' : l.siteType) === q.site);
  if (q.city) L = L.filter(l => l.city === q.city);
  if (q.job) L = L.filter(l => l.jobId === +q.job);
  if (q.q) { const s = q.q.toLowerCase(); L = L.filter(l => (l.name + ' ' + l.address + ' ' + l.rubrics.join(' ')).toLowerCase().includes(s)); }
  L.sort((a, b) => b.score - a.score || b.reviews - a.reviews);
  send(res, 200, L);
});
const own = (u, id) => db().leads.find(l => l.id === +id && l.uid === u.id);
on('GET', '/api/leads/:id', (req, res, { u, p, q }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, { error: 'Нет лида' });
  if (l.unread && !q.peek) { l.unread = false; store.save(); }
  send(res, 200, { ...l, messages: db().messages.filter(m => m.leadId === l.id) });
});
on('PATCH', '/api/leads/:id', (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  if (b.status && STATUSES.includes(b.status)) l.status = b.status;
  for (const k of ['note', 'owner', 'nextAt']) if (k in b) l[k] = b[k];
  l.updated = now(); store.save(); send(res, 200, l);
});
on('DELETE', '/api/leads/:id', (req, res, { u, p }) => {
  db().leads = db().leads.filter(l => !(l.id === +p.id && l.uid === u.id)); store.save(); send(res, 200, { ok: true });
});
function addMsg(l, dir, text, channel = '', extra = {}) {
  const m = { id: store.id(), leadId: l.id, dir: dir === 'in' ? 'in' : 'out', text: String(text || '').slice(0, 4000), channel, created: now(), ...extra };
  db().messages.push(m);
  if (m.dir === 'out') { if (['new', 'written'].includes(l.status)) l.status = 'written'; l.nextAt = now() + 2 * DAY; }
  else { if (['new', 'written'].includes(l.status)) l.status = 'replied'; l.nextAt = now(); l.unread = true; }
  l.updated = now(); store.save(); return m;
}
on('POST', '/api/leads/:id/messages', (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  if (!String(b.text || '').trim()) return send(res, 400, { error: 'Пустое сообщение' });
  send(res, 200, addMsg(l, b.dir, b.text, b.channel || ''));
});
// Telegram
on('POST', '/api/leads/:id/tg', async (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  const text = String(b.text || '').trim(); if (!text) return send(res, 400, { error: 'Поле пустое' });
  try { const r = await tg.send(u.id, l, text); send(res, 200, addMsg(l, 'out', text, 'tg', { tgId: r.id })); }
  catch (e) { send(res, 400, { error: e.message }); }
});
on('GET', '/api/tg', (req, res, { u }) => send(res, 200, tg.status(u.id)));
on('POST', '/api/tg/start', async (req, res, { u, b }) => { try { send(res, 200, await tg.start(u.id, b)); } catch (e) { send(res, 400, { error: e.message }); } });
on('POST', '/api/tg/qr', async (req, res, { u, b }) => { try { send(res, 200, await tg.qrStart(u.id, b)); } catch (e) { send(res, 400, { error: e.message }); } });
on('GET', '/api/tg/qr', (req, res, { u }) => send(res, 200, tg.qrState(u.id)));
on('POST', '/api/tg/resend', async (req, res, { u }) => { try { send(res, 200, await tg.resend(u.id)); } catch (e) { send(res, 400, { error: e.message }); } });
on('POST', '/api/tg/code', async (req, res, { u, b }) => { try { send(res, 200, await tg.code(u.id, b.code)); } catch (e) { send(res, 400, { error: e.message }); } });
on('POST', '/api/tg/password', async (req, res, { u, b }) => { try { send(res, 200, await tg.password(u.id, String(b.password || ''))); } catch (e) { send(res, 400, { error: e.message }); } });
on('POST', '/api/tg/limit', (req, res, { u, b }) => { tg.setLimit(u.id, b.limit); send(res, 200, tg.status(u.id)); });
on('POST', '/api/tg/logout', async (req, res, { u }) => { await tg.logout(u.id); send(res, 200, { ok: true }); });
tg.boot({
  store,
  onMessage(uid, peer, dir, text, msgId) {
    const l = db().leads.find(x => x.uid === uid && x.tgPeer?.id === peer); if (!l) return;
    if (db().messages.some(m => m.leadId === l.id && m.tgId === msgId)) return;
    addMsg(l, dir, text, 'tg', { tgId: msgId });
  },
});
// ---------- Автоотправка первых сообщений в Telegram ----------
const AUTO = uid => (db().settings[uid] ||= {}).auto ||= { queue: [], log: [], paused: false, nextAt: 0 };
const mskHour = () => (new Date().getUTCHours() + 3) % 24;
const canTg = l => l.tgPeer || l.contacts.tg.length || l.contacts.phones.some(p => /^79\d{9}$/.test(p.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7')));
const fresh = l => l && l.status === 'new' && !db().messages.some(m => m.leadId === l.id && m.dir === 'out');
function autoLog(a, l, ok, info) { a.log.unshift({ at: now(), leadId: l?.id, name: l?.name || '?', ok, info: String(info || '').slice(0, 300) }); a.log = a.log.slice(0, 50); }
function autoPub(uid) {
  const a = AUTO(uid), h = mskHour(), t = tg.status(uid);
  return { queue: a.queue.length, paused: a.paused, nextAt: a.nextAt, workHours: h >= 10 && h < 19, tg: !!t.connected, sentToday: t.newToday || 0, limit: t.limit || 20, log: a.log.slice(0, 15), names: a.queue.slice(0, 5).map(id => db().leads.find(l => l.id === id)?.name).filter(Boolean) };
}
on('GET', '/api/auto', (req, res, { u }) => send(res, 200, autoPub(u.id)));
on('POST', '/api/auto', (req, res, { u, b }) => {
  const a = AUTO(u.id), ids = (b.ids || []).map(Number);
  let added = 0, skipped = 0;
  for (const id of ids) {
    const l = own(u, id);
    if (!fresh(l) || !canTg(l) || a.queue.includes(id)) { skipped++; continue; }
    a.queue.push(id); added++;
  }
  a.paused = false; store.save(); send(res, 200, { added, skipped, ...autoPub(u.id) });
});
on('POST', '/api/auto/stop', (req, res, { u, b }) => { const a = AUTO(u.id); if (b.clear) a.queue = []; a.paused = !b.clear; store.save(); send(res, 200, autoPub(u.id)); });
on('POST', '/api/auto/resume', (req, res, { u }) => { AUTO(u.id).paused = false; store.save(); send(res, 200, autoPub(u.id)); });
let autoBusy = false;
async function autoTick() {
  if (autoBusy) return; autoBusy = true;
  try {
    const h = mskHour();
    for (const uid of Object.keys(db().settings || {}).map(Number)) {
      const a = db().settings[uid].auto; if (!a || !a.queue.length || a.paused) continue;
      if (h < 10 || h >= 19 || Date.now() < (a.nextAt || 0) || !tg.status(uid).connected) continue;
      const id = a.queue[0], l = db().leads.find(x => x.id === id && x.uid === uid);
      if (!fresh(l)) { a.queue.shift(); store.save(); continue; }
      let text;
      try { text = await ai.message(db().settings[uid].ai, l, 'first', []); } catch (e) { text = ai.template(l, 'first'); }
      if (!fresh(l)) { a.queue.shift(); store.save(); continue; } // пока писал ИИ, ты мог написать сам
      try {
        const r = await tg.send(uid, l, text);
        addMsg(l, 'out', text, 'tg', { tgId: r.id, auto: true });
        autoLog(a, l, true, text);
        a.queue.shift();
        a.nextAt = Date.now() + (90 + Math.random() * 150) * 1000; // 1,5–4 мин между сообщениями
      } catch (e) {
        const m = e.message || '';
        if (/Лимит новых чатов/.test(m)) { a.nextAt = Date.now() + 60 * 60e3; if (!a.log[0] || !/Лимит/.test(a.log[0].info)) autoLog(a, null, false, 'Дневной лимит исчерпан — продолжу завтра'); }
        else if (/Подожди (\d+)/.test(m)) a.nextAt = Date.now() + (+m.match(/Подожди (\d+)/)[1] + 5) * 1000;
        else if (/просит подождать (\d+) мин/.test(m)) a.nextAt = Date.now() + (+m.match(/просит подождать (\d+) мин/)[1] + 1) * 60e3;
        else if (/спам-ограничение|FLOOD|заблокирован в Telegram|Сессия Telegram закончилась/i.test(m)) { a.paused = true; autoLog(a, l, false, 'Telegram ограничил отправку, автоотправка на паузе: ' + m); }
        else { a.queue.shift(); autoLog(a, l, false, m); l.note = ((l.note || '') + '\nАвтоотправка: ' + m).trim(); a.nextAt = Date.now() + 20e3; }
      }
      store.save();
    }
  } catch (e) { console.error('auto', e); }
  autoBusy = false;
}
setInterval(autoTick, 15e3);

on('POST', '/api/leads/:id/ai', async (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  const cfg = db().settings[u.id]?.ai;
  try { send(res, 200, { text: await ai.message(cfg, l, b.mode, db().messages.filter(m => m.leadId === l.id)), ai: !!cfg?.apiKey }); }
  catch (e) { send(res, 200, { text: ai.template(l, b.mode), error: 'ИИ не ответил, взят шаблон: ' + e.message }); }
});
on('POST', '/api/leads/:id/demo', async (req, res, { u, p }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  const slug = await demo.build(l, ai, db().settings[u.id]?.ai, isFood(l));
  l.demoUrl = (process.env.PUBLIC_URL || `http://${req.headers.host}`) + '/d/' + slug;
  store.save(); send(res, 200, { url: l.demoUrl });
});
on('GET', '/api/export.csv', (req, res, { u }) => {
  const L = db().leads.filter(l => l.uid === u.id);
  const cols = ['name', 'cityName', 'address', 'rubrics', 'priority', 'score', 'siteType', 'rating', 'reviews', 'phones', 'tg', 'wa', 'vk', 'ig', 'emails', 'sites', 'status', 'note'];
  const cell = v => '"' + String(Array.isArray(v) ? v.join(' ') : v ?? '').replace(/"/g, '""') + '"';
  const csv = '\ufeff' + cols.join(';') + '\n' + L.map(l => cols.map(c => cell(l[c] ?? l.contacts?.[c])).join(';')).join('\n');
  send(res, 200, csv, 'text/csv; charset=utf-8');
});

// план на день
on('GET', '/api/today', (req, res, { u }) => {
  const L = db().leads.filter(l => l.uid === u.id);
  const t0 = new Date().setHours(0, 0, 0, 0);
  const sent = db().messages.filter(m => m.dir === 'out' && m.created >= t0 && L.some(l => l.id === m.leadId)).length;
  const pick = l => ({ id: l.id, name: l.name, cityName: l.cityName, priority: l.priority, status: l.status, rubrics: l.rubrics.slice(0, 2), nextAt: l.nextAt, unread: !!l.unread });
  send(res, 200, {
    sent, goal: db().settings[u.id]?.goal || 10,
    replied: L.filter(l => l.status === 'replied' || l.unread).map(pick),
    followup: L.filter(l => l.status === 'written' && l.nextAt && l.nextAt <= now()).map(pick),
    hot: L.filter(l => l.status === 'new' && l.priority === 'hot').sort((a, b) => b.score - a.score).slice(0, 10).map(pick),
    counts: Object.fromEntries(STATUSES.map(s => [s, L.filter(l => l.status === s).length])),
    total: L.length, newToday: L.filter(l => l.created >= t0).length,
  });
});

// настройки
on('GET', '/api/settings', (req, res, { u }) => {
  const s = db().settings[u.id] || {};
  send(res, 200, { ...s, ai: s.ai ? { ...s.ai, apiKey: s.ai.apiKey ? '••••' + s.ai.apiKey.slice(-4) : '' } : { provider: 'none' } });
});
on('PUT', '/api/settings', (req, res, { u, b }) => {
  const s = db().settings[u.id] || (db().settings[u.id] = {});
  if (b.ai) { const keep = s.ai?.apiKey; s.ai = { ...b.ai }; if (!b.ai.apiKey || b.ai.apiKey.startsWith('••••')) s.ai.apiKey = keep || ''; }
  if (b.goal) s.goal = Math.max(1, Math.min(+b.goal, 200));
  store.save(); send(res, 200, { ok: true });
});
on('POST', '/api/settings/test-ai', async (req, res, { u }) => {
  try { const t = await ai.chat(db().settings[u.id]?.ai, [{ role: 'user', content: 'Ответь одним словом: работает?' }]); send(res, t ? 200 : 400, t ? { text: t } : { error: 'ИИ не настроен' }); }
  catch (e) { send(res, 400, { error: e.message }); }
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      const r = routes.find(r => r.m === req.method && r.re.test(url.pathname));
      if (!r) return send(res, 404, { error: 'Нет такого метода' });
      const u = r.open ? null : auth(req);
      if (!r.open && !u) return send(res, 401, { error: 'Нужен вход' });
      if (r.admin && u.role !== 'admin') return send(res, 403, { error: 'Только для админа' });
      const b = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await body(req) : {};
      return await r.fn(req, res, { u, b, p: url.pathname.match(r.re).groups || {}, q: Object.fromEntries(url.searchParams) });
    }
    if (url.pathname.startsWith('/d/')) {
      const f = path.join(store.DIR, 'demos', path.basename(url.pathname) + '.html');
      return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), MIME['.html']) : send(res, 404, 'Демо не найдено', 'text/plain; charset=utf-8');
    }
    let f = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUBLIC, 'index.html');
    send(res, 200, fs.readFileSync(f), MIME[path.extname(f)] || 'application/octet-stream');
  } catch (e) {
    console.error(e); if (!res.headersSent) send(res, 500, { error: e.message });
  }
});
// пересчёт типа сайта по новым правилам
{ let n = 0; for (const l of db().leads || []) { const t = siteType(l.contacts?.sites); if (l.siteType !== t) { l.siteType = t; rescore(l); n++; } } if (n) store.save(); }
server.listen(PORT, () => console.log(`RazOffer: http://localhost:${PORT}\nКлюч админа: ${adminKey}`));
