// RazOffer — поиск малого бизнеса без сайта, контакты, ИИ-сообщения и мини-CRM
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const gis = require('./lib/gis');
const osm = require('./lib/osm');
const ai = require('./lib/ai');
const demo = require('./lib/demo');
const { siteType, score, isFood, mainSite } = require('./lib/score');
const enrich = require('./lib/enrich');
const { expand, norm } = require('./lib/queries');
const CITIES = require('./lib/cities');
const tg = require('./lib/tg');
const SOURCES = { gis, osm };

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
let extHost = ''; // базовый URL, запоминаем при первом обращении — для автосенда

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

// ---------- дедуп: нормализация и индексы задачи ----------
const nPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const nKey = (city, name, addr) => (city || '') + '|' + norm(name) + '|' + norm(addr);

// свой дубль — пропускаем, чужой (другого ключа) — метка «уже у коллеги»
function buildIdx(uid) {
  const ownA = new Map(), ownN = new Map(), ownP = new Map(), ownG = new Map(), othA = new Map(), othP = new Map();
  const add = l => {
    const kA = nKey(l.city, l.name, l.address), kN = (l.city || '') + '|' + norm(l.name);
    if (l.uid === uid) {
      if (!ownA.has(kA)) ownA.set(kA, l);
      if (!ownN.has(kN)) ownN.set(kN, l);
      ownG.set(String(l.gisId), l);
      for (const p of l.contacts?.phones || []) { const np = nPhone(p); if (np && !ownP.has(np)) ownP.set(np, l); }
    } else {
      if (!othA.has(kA)) othA.set(kA, l);
      for (const p of l.contacts?.phones || []) { const np = nPhone(p); if (np && !othP.has(np)) othP.set(np, l); }
    }
  };
  for (const l of db().leads) add(l);
  return {
    add,
    gis: id => ownG.has(String(id)),
    addr: (city, name, a) => ownA.get(nKey(city, name, a)),
    name: (city, n) => ownN.get((city || '') + '|' + norm(n)),
    phone: np => ownP.get(np),
    sharedAddr: (city, name, a) => othA.get(nKey(city, name, a)),
    sharedPhone: np => othP.get(np),
  };
}
function sharedLead(idx, city, name, addr, phones) {
  const sh = idx.sharedAddr(city, name, addr) || phones.map(np => idx.sharedPhone(np)).find(Boolean);
  return sh ? (db().users.find(x => x.id === sh.uid)?.name || 'коллега') : '';
}
// похожесть названий для импорта: пересечение слов
function sim(a, b) {
  const A = new Set(norm(a).split(' ').filter(w => w.length > 1)), B = new Set(norm(b).split(' ').filter(w => w.length > 1));
  if (!A.size || !B.size) return 0;
  let hit = 0; for (const w of A) if (B.has(w)) hit++;
  return hit / Math.max(A.size, B.size);
}
function mergeContacts(l, found) {
  let n = 0;
  for (const [k, vals] of Object.entries(found || {})) {
    if (!Array.isArray(l.contacts[k]) || !Array.isArray(vals)) continue;
    for (const v of vals) if (v && !l.contacts[k].includes(v)) { l.contacts[k].push(v); n++; }
  }
  return n;
}

// ---------- очередь сбора (одна задача за раз, бережно к 2ГИС) ----------
let running = false;
async function runQueue() {
  if (running) return; running = true;
  try {
    let job;
    while ((job = db().jobs.find(j => j.status === 'queued'))) await runJob(job);
  } finally { running = false; }
}
function createJob(uid, o) {
  const queries = o.kind === 'import' ? [] : (o.expand === false ? [String(o.query || '').trim()] : expand(o.query));
  if (!queries.length) queries.push(String(o.query || '').trim());
  const job = {
    id: store.id(), uid, city: o.city, cityName: cityName(o.city), query: String(o.query || 'импорт').slice(0, 120),
    kind: o.kind || 'search', source: SOURCES[o.source] ? o.source : 'gis', queries,
    noChains: !!o.noChains, exclude: String(o.exclude || '').slice(0, 200),
    maxPages: Math.max(1, Math.min(+o.pages || 3, 65)),
    status: 'queued', seen: 0, added: 0, dupes: 0, excluded: 0, hot: 0, total: 0, expect: 0, created: now(),
  };
  if (o.kind === 'import') { job.rows = o.rows; job.expect = o.rows.length; }
  db().jobs.push(job); store.save(); runQueue();
  return job;
}
async function runJob(job) {
  job.status = 'running'; job.started = now(); store.save();
  try {
    if (job.kind === 'import') await runImport(job);
    else await runSearch(job);
    job.status = 'done';
  } catch (e) {
    job.status = job.status === 'cancel' ? 'cancelled' : 'error'; job.error = e.message;
  }
  job.finished = now(); store.save();
}

async function runSearch(job) {
  const src = SOURCES[job.source] || gis;
  const idx = buildIdx(job.uid);
  const excl = norm(job.exclude).split(' ').filter(w => w.length > 1);
  const queries = job.queries?.length ? job.queries : [job.query];
  const perItem = job.source === 'osm' ? 250 + Math.random() * 250 : 1200 + Math.random() * 800;
  for (const query of queries) {
    if (job.status === 'cancel') throw new Error('Остановлено');
    let page = 1, pages = 1;
    do {
      const r = await src.searchPage(job.city, query, page);
      pages = Math.min(r.pages, job.maxPages); job.total = r.total;
      if (page === 1) job.expect = (job.expect || 0) + Math.min(r.total || r.items.length, pages * 12);
      for (const b of r.items) {
        if (job.status === 'cancel') throw new Error('Остановлено');
        job.seen++;
        if (job.noChains && b.branches > 1) { job.excluded++; store.save(); continue; }
        if (excl.length && excl.some(w => norm(b.name).includes(w))) { job.excluded++; store.save(); continue; }
        const sameName = idx.name(job.city, b.name);
        if (idx.gis(b.gisId) || idx.addr(job.city, b.name, b.address) || (sameName && (sameName.branches > 1 || b.branches > 1))) {
          job.dupes++; store.save(); continue;
        }
        await gis.sleep(perItem);
        let f;
        try { f = await src.firm(job.city, b.gisId); } catch { f = { ...b, contacts: { phones: [], emails: [], tg: [], wa: [], vk: [], ig: [], other: [], sites: [] } }; }
        const phones = (f.contacts.phones || []).map(nPhone).filter(Boolean);
        if (phones.some(np => idx.phone(np))) { job.dupes++; store.save(); continue; }
        const lead = {
          id: store.id(), uid: job.uid, jobId: job.id, ...f, city: job.city, cityName: cityName(job.city), query, source: job.source,
          siteType: siteType(f.contacts.sites), siteStatus: null, owner: '', status: 'new', note: '', nextAt: null,
          created: now(), updated: now(),
        };
        if (lead.siteType === 'own') {
          const url = mainSite(lead.contacts.sites);
          const c = url ? await enrich.checkSite(url) : { status: null, found: null };
          lead.siteStatus = c.status;
          if (c.found) mergeContacts(lead, c.found);
        }
        lead.shared = sharedLead(idx, job.city, lead.name, lead.address, phones);
        db().leads.push(rescore(lead)); idx.add(lead);
        job.added++; if (lead.priority === 'hot') job.hot++;
        if (lead.priority === 'hot') pushNotify(job.uid, `🔥 Горячий лид: ${lead.name} · ${lead.cityName}`);
        store.save();
      }
      page++;
      if (page <= pages && job.source !== 'osm') await gis.sleep(2000 + Math.random() * 1000);
    } while (page <= pages);
    if (job.source !== 'osm') await gis.sleep(1200 + Math.random() * 800); // пауза между вариантами запроса
  }
}

// импорт своего списка: обогащаем из 2ГИС, проверяем сайт, считаем скор
async function runImport(job) {
  const idx = buildIdx(job.uid);
  job.expect = job.rows.length;
  for (const row of job.rows) {
    if (job.status === 'cancel') throw new Error('Остановлено');
    job.seen++;
    let city = job.city;
    if (row.city) { const c = CITIES.find(x => x[1].toLowerCase() === String(row.city).toLowerCase()); if (c) city = c[0]; }
    const rowPhones = String(row.phone || '').split(/[,;]/).map(nPhone).filter(Boolean);
    if (idx.addr(city, row.name, row.address) || rowPhones.some(np => idx.phone(np))) { job.dupes++; store.save(); continue; }
    let f = null;
    try {
      const r = await gis.searchPage(city, row.name, 1);
      const cand = r.items.map(x => ({ x, s: sim(row.name, x.name) })).sort((a, b) => b.s - a.s)[0];
      if (cand && cand.s >= 0.5) {
        await gis.sleep(1000 + Math.random() * 500);
        f = await gis.firm(city, cand.x.gisId);
      }
      await gis.sleep(700 + Math.random() * 400);
    } catch { f = null; }
    if (f && idx.gis(f.gisId)) { job.dupes++; store.save(); continue; }
    const contacts = { phones: [], emails: [], tg: [], wa: [], vk: [], ig: [], other: [], sites: [] };
    for (const p of String(row.phone || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)) if (!contacts.phones.includes(p)) contacts.phones.push(p);
    if (row.site) contacts.sites.push(String(row.site).trim());
    if (f) mergeContacts({ contacts }, f.contacts);
    const lead = {
      id: store.id(), uid: job.uid, jobId: job.id, gisId: f?.gisId || 'imp-' + store.id(),
      name: f?.name || row.name, address: f?.address || row.address || '', lat: f?.lat, lon: f?.lon,
      rubrics: f?.rubrics || [], rating: f?.rating || 0, reviews: f?.reviews || 0, branches: f?.branches || 1,
      city, cityName: cityName(city), query: 'импорт', source: 'import', contacts,
      siteType: siteType(contacts.sites), siteStatus: null, owner: '', status: 'new', note: '', nextAt: null,
      created: now(), updated: now(),
    };
    if (lead.siteType === 'own') {
      const url = mainSite(contacts.sites);
      const c = url ? await enrich.checkSite(url) : { status: null, found: null };
      lead.siteStatus = c.status;
      if (c.found) mergeContacts(lead, c.found);
    }
    lead.shared = sharedLead(idx, city, lead.name, lead.address, contacts.phones.map(nPhone).filter(Boolean));
    db().leads.push(rescore(lead)); idx.add(lead);
    job.added++; if (lead.priority === 'hot') job.hot++;
    store.save();
    await gis.sleep(1200 + Math.random() * 800);
  }
}
// после перезапуска сервера возобновляем незаконченное
db().jobs.filter(j => j.status === 'running').forEach(j => j.status = 'queued');
setTimeout(runQueue, 1000);

// ---------- уведомления в Telegram («Избранное»): очередь с троттлингом ----------
const nq = {};
function pushNotify(uid, text) {
  try { if (!tg.status(uid).connected) return; } catch { return; }
  const a = (nq[uid] ||= []);
  if (a.length >= 6) return;
  a.push(String(text).slice(0, 300));
}
setInterval(() => {
  for (const uid of Object.keys(nq)) {
    const a = nq[uid]; if (!a.length) continue;
    const chunk = a.splice(0, 3);
    if (a.length) { chunk.push('…и ещё ' + a.length); a.length = 0; }
    tg.notify(uid, chunk.join('\n')).catch(() => {});
  }
}, 12e4);

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
  send(res, 200, createJob(u.id, { city, query, pages: b.pages, source: b.source, expand: b.expand !== false, noChains: b.noChains, exclude: b.exclude }));
});
on('GET', '/api/jobs', (req, res, { u }) => send(res, 200, db().jobs.filter(j => j.uid === u.id).slice(-30).reverse()));
on('POST', '/api/jobs/:id/cancel', (req, res, { u, p }) => {
  const j = db().jobs.find(x => x.id === +p.id && x.uid === u.id); if (!j) return send(res, 404, {});
  j.status = j.status === 'queued' ? 'cancelled' : 'cancel'; store.save(); send(res, 200, j);
});

// ---------- сохранённые поиски (пресеты) + автозапуск ----------
const presets = uid => (db().settings[uid] ||= {}).presets ||= [];
on('GET', '/api/presets', (req, res, { u }) => send(res, 200, presets(u.id)));
on('POST', '/api/presets', (req, res, { u, b }) => {
  const city = String(b.city || '').trim(), query = String(b.query || '').trim();
  if (!/^[a-z_]+$/.test(city) || !query) return send(res, 400, { error: 'Укажи город и сферу' });
  const p = {
    id: store.id(), city, cityName: cityName(city), query, pages: Math.max(1, Math.min(+b.pages || 3, 65)),
    source: SOURCES[b.source] ? b.source : 'gis', expand: b.expand !== false, noChains: !!b.noChains,
    exclude: String(b.exclude || '').slice(0, 200), auto: !!b.auto, lastRun: 0, created: now(),
  };
  presets(u.id).push(p); store.save(); send(res, 200, p);
});
on('PATCH', '/api/presets/:id', (req, res, { u, p, b }) => {
  const pr = presets(u.id).find(x => x.id === +p.id); if (!pr) return send(res, 404, { error: 'Нет пресета' });
  if ('auto' in b) pr.auto = !!b.auto;
  if ('pages' in b) pr.pages = Math.max(1, Math.min(+b.pages || 3, 65));
  if ('noChains' in b) pr.noChains = !!b.noChains;
  if ('exclude' in b) pr.exclude = String(b.exclude || '').slice(0, 200);
  store.save(); send(res, 200, pr);
});
on('DELETE', '/api/presets/:id', (req, res, { u, p }) => {
  const list = presets(u.id), pr = list.find(x => x.id === +p.id); if (!pr) return send(res, 404, { error: 'Нет пресета' });
  db().settings[u.id].presets = list.filter(x => x !== pr); store.save(); send(res, 200, { ok: true });
});
on('POST', '/api/presets/:id/run', (req, res, { u, p }) => {
  const pr = presets(u.id).find(x => x.id === +p.id); if (!pr) return send(res, 404, { error: 'Нет пресета' });
  pr.lastRun = now();
  send(res, 200, createJob(u.id, pr));
});
// авто: раз в сутки (круглосуточно), по одному живому дублю не плодим
// + автопилот: сам ищет города×сферы по кругу и ставит горячих в очередь на сообщение
setInterval(() => {
  const t0 = new Date().setHours(0, 0, 0, 0);
  let changed = false;
  for (const [uid, s] of Object.entries(db().settings)) {
    for (const p of s.presets || []) {
      if (!p.auto || (p.lastRun || 0) >= t0) continue;
      if (db().jobs.some(j => j.uid === +uid && ['queued', 'running'].includes(j.status) && j.city === p.city && j.query === p.query)) continue;
      p.lastRun = now(); changed = true;
      createJob(+uid, p);
    }
    const pl = s.pilot;
    if (pl?.on) {
      const cities = String(pl.cities || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
      const queries = String(pl.queries || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
      if (cities.length && queries.length) {
        const busy = db().jobs.some(j => j.uid === +uid && ['queued', 'running'].includes(j.status));
        if (!busy && Date.now() - (pl.lastAt || 0) >= Math.max(15, +pl.every || 60) * 60e3) {
          const n = cities.length * queries.length, i = (pl.idx || 0) % n;
          createJob(+uid, { city: cities[i % cities.length], query: queries[Math.floor(i / cities.length) % queries.length], pages: 3, expand: true });
          pl.idx = i + 1; pl.lastAt = Date.now(); changed = true;
        }
        // очередь на отправку: держим до 5 горячих/тёплых лидов
        const a = AUTO(+uid);
        if (!a.paused) {
          const inQ = new Set(a.queue);
          const cand = db().leads.filter(l => l.uid === +uid && fresh(l) && canTg(l) && !inQ.has(l.id) && !l.noTg && ['hot', 'warm'].includes(l.priority))
            .sort((x, y) => (x.priority === y.priority ? (y.score || 0) - (x.score || 0) : x.priority === 'hot' ? -1 : 1));
          let added = 0;
          while (a.queue.length < 5 && cand.length && added < 5) { a.queue.push(cand.shift().id); added++; }
          if (added) changed = true;
        }
      }
    }
  }
  if (changed) store.save();
}, 60e3);

// ---------- импорт своего списка (CSV → лиды) ----------
on('POST', '/api/import', (req, res, { u, b }) => {
  const city = String(b.city || '').trim();
  if (!/^[a-z_]+$/.test(city)) return send(res, 400, { error: 'Укажи город' });
  const rows = (Array.isArray(b.rows) ? b.rows : []).map(r => ({
    name: String(r.name || '').slice(0, 120), address: String(r.address || '').slice(0, 200),
    phone: String(r.phone || '').slice(0, 60), site: String(r.site || '').slice(0, 200), city: String(r.city || '').slice(0, 60),
  })).filter(r => r.name.trim()).slice(0, 300);
  if (!rows.length) return send(res, 400, { error: 'Нет строк с названием' });
  send(res, 200, createJob(u.id, { kind: 'import', city, query: 'импорт', rows }));
});

// лиды
on('GET', '/api/leads', (req, res, { u, q }) => {
  let L = db().leads.filter(l => l.uid === u.id);
  if (q.status) L = L.filter(l => l.status === q.status);
  if (q.priority) L = L.filter(l => l.priority === q.priority);
  if (q.site) L = L.filter(l => (l.siteStatus === 'dead' ? 'dead' : l.siteType) === q.site);
  if (q.city) L = L.filter(l => l.city === q.city);
  if (q.job) L = L.filter(l => l.jobId === +q.job);
  if (q.contact === 'phone') L = L.filter(l => l.contacts.phones.length);
  if (q.contact === 'mess') L = L.filter(l => l.contacts.tg.length || l.contacts.wa.length);
  if (q.contact === 'none') L = L.filter(l => !l.contacts.phones.length && !l.contacts.tg.length && !l.contacts.wa.length && !l.contacts.vk.length && !l.contacts.emails.length && !l.contacts.sites.length);
  if (q.shared) L = L.filter(l => l.shared);
  if (q.q) { const s = q.q.toLowerCase(); L = L.filter(l => (l.name + ' ' + l.address + ' ' + l.rubrics.join(' ')).toLowerCase().includes(s)); }
  if (q.sort === 'newest') L.sort((a, b) => b.created - a.created);
  else if (q.sort === 'reviews') L.sort((a, b) => b.reviews - a.reviews || b.score - a.score);
  else L.sort((a, b) => b.score - a.score || b.reviews - a.reviews);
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
  else {
    if (['new', 'written'].includes(l.status)) l.status = 'replied';
    l.nextAt = now(); l.unread = true;
    if (channel === 'tg') pushNotify(l.uid, `💬 ${l.name} — ответ в Telegram`);
  }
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
const canTg = l => l.tgPeer || l.contacts.tg.length || l.contacts.phones.some(p => /^79\d{9}$/.test(p.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7')));
const fresh = l => l && l.status === 'new' && !db().messages.some(m => m.leadId === l.id && m.dir === 'out');
function autoLog(a, l, ok, info) { a.log.unshift({ at: now(), leadId: l?.id, name: l?.name || '?', ok, info: String(info || '').slice(0, 300) }); a.log = a.log.slice(0, 50); }
function autoPub(uid) {
  const a = AUTO(uid), t = tg.status(uid);
  return { queue: a.queue.length, paused: a.paused, nextAt: a.nextAt, workHours: true, tg: !!t.connected, sentToday: t.newToday || 0, limit: t.limit || 0, log: a.log.slice(0, 15), names: a.queue.slice(0, 5).map(id => db().leads.find(l => l.id === id)?.name).filter(Boolean) };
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
    for (const uid of Object.keys(db().settings || {}).map(Number)) {
      const a = db().settings[uid].auto; if (!a || !a.queue.length || a.paused) continue;
      if (Date.now() < (a.nextAt || 0) || !tg.status(uid).connected) continue; // 24/7: часы суток не ограничивают
      let tries = 0;
      while (a.queue.length && tries < 4 && !a.paused) {
        const id = a.queue[0], l = db().leads.find(x => x.id === id && x.uid === uid);
        if (!fresh(l)) { a.queue.shift(); store.save(); continue; }
        tries++;
        // демо-сайт с данными бизнеса — строим ДО текста; старые версии шаблонов пересобираем сами
        if (!l.demoUrl || (l.demoVer || 0) < demo.VER) {
          try {
            const base = process.env.PUBLIC_URL || extHost || `http://localhost:${PORT}`;
            const r = await demo.build(l, ai, db().settings[uid].ai);
            demo.remove(l.demoUrl); // подчистить прошлую версию
            l.demoUrl = base + '/d/' + r.slug;
            l.demoModel = r.model;
            l.demoVer = demo.VER;
            store.save();
          } catch (e) { console.error('auto-demo', e.message); }
        }
        let text;
        try { text = await ai.message(db().settings[uid].ai, l, 'first', []); } catch (e) { text = ai.template(l, 'first'); }
        if (!fresh(l)) { a.queue.shift(); store.save(); continue; } // пока писал ИИ, ты мог написать сам
        try {
          const r = await tg.send(uid, l, text);
          addMsg(l, 'out', text, 'tg', { tgId: r.id, auto: true });
          autoLog(a, l, true, text);
          a.queue.shift();
          a.nextAt = Date.now() + (90 + Math.random() * 150) * 1000; // отправил — обычная пауза 1,5–4 мин
          store.save();
          break;
        } catch (e) {
          const m = e.message || '';
          if (/Лимит новых чатов/.test(m)) { a.nextAt = Date.now() + 60 * 60e3; if (!a.log[0] || !/Лимит/.test(a.log[0].info)) autoLog(a, null, false, 'Telegram сам ограничил новые чаты — продолжу, когда снимет'); store.save(); break; }
          else if (/Подожди (\d+)/.test(m)) { a.nextAt = Date.now() + (+m.match(/Подожди (\d+)/)[1] + 5) * 1000; store.save(); break; }
          else if (/просит подождать (\d+) мин/.test(m)) { a.nextAt = Date.now() + (+m.match(/просит подождать (\d+) мин/)[1] + 1) * 60e3; store.save(); break; }
          else if (/спам-ограничение|FLOOD|заблокирован в Telegram|Сессия Telegram закончилась/i.test(m)) { a.paused = true; autoLog(a, l, false, 'Telegram ограничил отправку, автоотправка на паузе: ' + m); store.save(); break; }
          else {
            // не смог написать этому лиду — таймер не запускаем, сразу берём следующего
            a.queue.shift();
            autoLog(a, l, false, m);
            l.note = ((l.note || '') + '\nАвтоотправка: ' + m).trim();
            if (/не найдена в Telegram/.test(m)) l.noTg = now(); // чтобы автопилот не ставил его снова
            store.save();
          }
        }
      }
      store.save();
    }
  } catch (e) { console.error('auto', e); }
  autoBusy = false;
}
setInterval(autoTick, 15e3);

// ---------- дозаполнение: чужие сайты умирают, пустые лиды обогащаются ----------
async function recheckSites() {
  const cand = db().leads.filter(l => l.siteType === 'own' && l.siteStatus !== 'dead' && (!l.siteChecked || now() - l.siteChecked > 7 * DAY)).slice(0, 12);
  for (const l of cand) {
    l.siteChecked = now();
    try {
      const url = mainSite(l.contacts.sites);
      if (url) {
        const c = await enrich.checkSite(url);
        if (c.status && c.status !== l.siteStatus) {
          l.siteStatus = c.status; rescore(l);
          if (c.status === 'dead') pushNotify(l.uid, `⚠️ Сайт «${l.name}» не открывается — самое время написать`);
        }
        if (c.found) mergeContacts(l, c.found);
      }
    } catch {}
    await gis.sleep(700);
  }
  if (cand.length) store.save();
}
async function autoEnrich() {
  for (const [uid, s] of Object.entries(db().settings)) {
    const cfg = s.ai; if (!cfg?.apiKey) continue;
    const list = db().leads.filter(l => l.uid === +uid && l.status === 'new' && !l.enriched
      && ['hot', 'warm'].includes(l.priority)
      && !(l.contacts.phones.length || l.contacts.tg.length || l.contacts.wa.length || l.contacts.vk.length || l.contacts.emails.length || l.contacts.sites.length)
    ).slice(0, 3);
    for (const l of list) {
      l.enriched = now();
      try {
        const found = await enrich.aiFind(m => ai.chat(cfg, m), l);
        if (mergeContacts(l, found)) {
          l.siteType = siteType(l.contacts.sites);
          if (l.siteType === 'own' && !l.siteStatus) l.siteStatus = 'ok';
          rescore(l);
        }
      } catch (e) { console.error('autoEnrich', e.message); }
      store.save();
      await gis.sleep(500);
    }
  }
}
let maintBusy = false;
async function maintain() {
  if (maintBusy) return; maintBusy = true;
  try { await recheckSites(); await autoEnrich(); }
  catch (e) { console.error('maintain', e); }
  maintBusy = false;
}
setInterval(maintain, 6 * 3600e3);
setTimeout(maintain, 15 * 60e3);

on('POST', '/api/leads/:id/ai', async (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  const cfg = db().settings[u.id]?.ai;
  try { send(res, 200, { text: await ai.message(cfg, l, b.mode, db().messages.filter(m => m.leadId === l.id)), ai: !!cfg?.apiKey }); }
  catch (e) { send(res, 200, { text: ai.template(l, b.mode), error: 'ИИ не ответил, взят шаблон: ' + e.message }); }
});
// ИИ ищет официальные страницы компании по названию и адресу, ссылки проверяются на живость
on('POST', '/api/leads/:id/enrich', async (req, res, { u, p }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, { error: 'Нет лида' });
  const cfg = db().settings[u.id]?.ai;
  if (!cfg?.apiKey) return send(res, 400, { error: 'ИИ не настроен: Настройки → ИИ' });
  l.enriched = now();
  try {
    const found = await enrich.aiFind(m => ai.chat(cfg, m), l);
    const n = mergeContacts(l, found);
    l.siteType = siteType(l.contacts.sites);
    if (l.siteType === 'own' && !l.siteStatus) l.siteStatus = 'ok';
    rescore(l); l.updated = now(); store.save();
    send(res, 200, { found: n, lead: l });
  } catch (e) { send(res, 400, { error: e.message }); }
});
on('POST', '/api/leads/:id/demo', async (req, res, { u, p, b }) => {
  const l = own(u, p.id); if (!l) return send(res, 404, {});
  const base = process.env.PUBLIC_URL
    || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const { slug, model } = await demo.build(l, ai, db().settings[u.id]?.ai, { model: b?.model });
  extHost = base;
  demo.remove(l.demoUrl); // подчистить прошлую версию
  l.demoUrl = base + '/d/' + slug;
  l.demoModel = model;
  l.demoVer = demo.VER;
  store.save(); send(res, 200, { url: l.demoUrl, model });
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
  if (b.pilot) s.pilot = {
    on: !!b.pilot.on,
    cities: String(b.pilot.cities || '').slice(0, 500),
    queries: String(b.pilot.queries || '').slice(0, 300),
    every: Math.max(15, Math.min(+b.pilot.every || 60, 720)),
    idx: s.pilot?.idx || 0, lastAt: s.pilot?.lastAt || 0,
  };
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
