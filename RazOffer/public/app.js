// RazOffer — интерфейс
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, c = '') => `<svg class="ic ${c}"><use href="#i-${n}"/></svg>`;
const tip = t => `<span class="tip" data-tip="${esc(t)}">?</span>`;
let ME = null, CITIES = [], route = 'today', LEADS = [], map = null, mini = null, pollT = null, drT = null, TG = { connected: false }, UNREAD = 0;

// ---------- API ----------
async function api(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.rz_token || '') }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  if (r.status === 401 && !url.endsWith('/login')) { logout(); throw new Error('Нужен вход'); }
  const j = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(j.error || 'Ошибка ' + r.status);
  return j;
}
function toast(t, bad) {
  const el = document.createElement('div');
  el.className = `card px-4 py-3 text-sm transition duration-500 translate-y-4 opacity-0 ${bad ? 'text-red-300' : ''}`;
  el.innerHTML = t; $('#toasts').append(el);
  requestAnimationFrame(() => el.classList.remove('translate-y-4', 'opacity-0'));
  setTimeout(() => { el.classList.add('opacity-0'); setTimeout(() => el.remove(), 500); }, 2600);
}
const copy = t => navigator.clipboard.writeText(t).then(() => toast('Скопировано'));

// ---------- справочники ----------
const PRI = { hot: ['Горячий', 'bg-rose-500/15 text-rose-300 border-rose-500/30'], warm: ['Тёплый', 'bg-amber-500/15 text-amber-300 border-amber-500/30'], low: ['Низкий', 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'] };
const SITE = { none: ['Нет сайта', 'text-emerald-300'], template: ['Шаблон', 'text-sky-300'], dead: ['Сайт не работает', 'text-orange-300'], own: ['Свой сайт', 'text-zinc-500'] };
const ST = { new: 'Новый', written: 'Написал', replied: 'Ответил', meeting: 'Созвон', client: 'Клиент', rejected: 'Отказ', skip: 'Не подходит' };
const ST_C = { new: 'text-zinc-300', written: 'text-sky-300', replied: 'text-(--acc)', meeting: 'text-violet-300', client: 'text-emerald-300', rejected: 'text-red-300', skip: 'text-zinc-500' };
const SPHERES = ['кафе', 'кофейня', 'пекарня', 'суши', 'барбершоп', 'салон красоты', 'маникюр', 'автосервис', 'автомойка', 'детейлинг', 'шиномонтаж', 'стоматология', 'ветклиника', 'груминг', 'фитнес', 'школа танцев', 'детский центр', 'фотостудия', 'клининг', 'ремонт телефонов', 'цветы', 'тату'];
const PALETTE = [['#ffffff', 'Белый'], ['#ffc2dc', 'Нежно-розовый'], ['#c4b5fd', 'Сиреневый'], ['#7dd3fc', 'Голубой'], ['#6ee7b7', 'Мятный'], ['#fca5a5', 'Коралловый'], ['#fcd34d', 'Золотой']];
const siteOf = l => l.siteStatus === 'dead' ? 'dead' : l.siteType;
const pri = p => `<span class="chip ${PRI[p][1]}">${PRI[p][0]}</span>`;
const date = t => t ? new Date(t).toLocaleDateString('ru', { day: 'numeric', month: 'short' }) : '';

// ---------- вход ----------
async function boot() {
  const ui = JSON.parse(localStorage.rz_ui || '{}');
  BG.set({ type: ui.type || 'bolts', color: ui.color || '#ffc2dc', power: ui.power ?? 1 });
  if (!localStorage.rz_token) return showLogin();
  try {
    const r = await api('/api/me'); ME = r.user; CITIES = r.cities; TG = r.tg || TG;
    $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#app').classList.add('flex');
    $('#meName').textContent = ME.name; $('#meRole').textContent = ME.role === 'admin' ? 'Администратор' : ME.expires ? 'Доступ до ' + new Date(ME.expires).toLocaleDateString('ru') : 'Бессрочный доступ';
    renderNav(); go(location.hash.slice(1) || 'today'); pollUnread();
  } catch { showLogin(); }
}
function showLogin() { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); $('#login').classList.add('flex'); $('#keyIn').focus(); }
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  try { const r = await api('/api/login', { method: 'POST', body: { key: $('#keyIn').value } }); localStorage.rz_token = r.token; boot(); }
  catch (err) { $('#loginErr').textContent = err.message; }
};
function logout() { api('/api/logout', { method: 'POST' }).catch(() => {}); localStorage.removeItem('rz_token'); showLogin(); }

// ---------- навигация ----------
const PAGES = [['today', 'Сегодня', 'sun'], ['search', 'Поиск', 'search'], ['leads', 'Лиды', 'users'], ['map', 'Карта', 'map'], ['help', 'Помощь', 'help'], ['settings', 'Настройки', 'gear']];
function renderNav() {
  const flat = ME.role === 'admin' ? [...PAGES, ['keys', 'Ключи', 'key']] : PAGES;
  const groups = [
    ['Работа', PAGES.slice(0, 4)],
    ['Ещё', PAGES.slice(4)],
    ...(ME.role === 'admin' ? [['Админ', [['keys', 'Ключи доступа', 'key']]]] : []),
  ];
  $('#nav').innerHTML = groups.map(([g, items]) => `
    <div class="mb-1 mt-3 px-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-600 first:mt-0">${g}</div>
    ${items.map(([k, t, i]) => `<a class="nav" data-r="${k}" href="#${k}">${ic(i)}${t}</a>`).join('')}`).join('');
  $('#mnav').innerHTML = flat.map(([k, t, i]) => `<a class="mnav" data-r="${k}" href="#${k}">${ic(i)}<span>${t.split(' ')[0]}</span></a>`).join('');
}
// новые ответы из Telegram: точка на «Сегодня» и уведомление
async function pollUnread() {
  clearTimeout(pollUnread.t);
  try {
    const { n } = await api('/api/unread');
    if (n > UNREAD) toast(`${ic('send', 'size-4 inline text-sky-400')} Новый ответ в Telegram`);
    UNREAD = n;
    document.querySelectorAll('[data-r="today"]').forEach(a => a.classList.toggle('dot', n > 0));
  } catch {}
  pollUnread.t = setTimeout(pollUnread, TG.connected ? 10000 : 60000);
}
function go(r) {
  route = r.split('?')[0]; clearInterval(pollT);
  document.querySelectorAll('.nav,.mnav').forEach(n => n.classList.toggle('on', n.dataset.r === route));
  if (map) { map.remove(); map = null; }
  if (route !== 'leads') { $('#selBar')?.remove(); clearTimeout(autoT); }
  ({ today, search, leads, map: mapView, help, settings, keys }[route] || today)(r);
}
addEventListener('hashchange', () => go(location.hash.slice(1)));
const view = (html) => { $('#view').innerHTML = `<div class="page">${html}</div>`; };
const head = (t, sub, right = '') => `<div class="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-white/[.07] pb-3.5 md:mb-5"><div><h1 class="text-xl font-bold tracking-tight md:text-2xl">${t}</h1>${sub ? `<p class="mt-0.5 text-xs text-zinc-500">${sub}</p>` : ''}</div>${right ? `<div class="flex flex-wrap items-center gap-2">${right}</div>` : ''}</div>`;

// ---------- Сегодня ----------
async function today() {
  const d = await api('/api/today');
  if (route !== 'today') return;
  const pct = Math.min(100, Math.round(d.sent / d.goal * 100));
  const list = (title, items, hint, empty) => `<div class="card p-4"><div class="sec">${title} <span class="text-zinc-400">${items.length}</span> ${tip(hint)}</div>
    ${items.length ? items.slice(0, 8).map(l => `<button onclick="openLead(${l.id})" class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-white/[.06]"><div class="min-w-0"><div class="flex items-center gap-2 truncate text-sm">${l.unread ? '<i class="size-2 shrink-0 rounded-full bg-sky-400"></i>' : ''}${esc(l.name)}</div><div class="truncate text-xs text-zinc-500">${esc(l.rubrics.join(', '))} · ${esc(l.cityName)}</div></div>${pri(l.priority)}</button>`).join('') : `<p class="px-3 py-2 text-sm text-zinc-500">${empty}</p>`}</div>`;
  const kpi = (v, t, s) => `<div class="card kpi p-4"><div class="k">${t}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const FUN = [['new', 'Новые', 'text-zinc-100'], ['written', 'Написал', 'text-sky-300'], ['replied', 'Ответили', 'text-(--acc)'], ['meeting', 'Созвон', 'text-violet-300'], ['client', 'Клиенты', 'text-emerald-300']];
  view(`${head('Сегодня', new Date().toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long' }), `<a class="btn" href="#search">${ic('search')}Новый поиск</a>`)}
  <div class="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
    <div class="card col-span-2 flex items-center gap-4 p-4 md:col-span-1">
      <div class="relative size-16 shrink-0 rounded-full" style="background:conic-gradient(var(--acc) ${pct}%,rgba(255,255,255,.08) 0)"><div class="absolute inset-[5px] flex items-center justify-center rounded-full bg-black text-sm font-bold">${d.sent}/${d.goal}</div></div>
      <div><div class="kpi"><div class="k">Цель на день</div></div><div class="mt-1 text-xs leading-relaxed text-zinc-400">Сообщений сегодня. Меняется в настройках.</div></div>
    </div>
    ${kpi(d.total, 'Всего лидов', `+${d.newToday} сегодня`)}${kpi(d.counts.replied + d.counts.meeting, 'В диалоге')}${kpi(d.counts.client, 'Клиентов')}
  </div>
  <div class="card mb-4 p-4">
    <div class="sec">Воронка ${tip('Клик по этапу откроет лиды этого статуса.')}</div>
    <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">${FUN.map(([k, label, cls]) => `<a href="#leads?status=${k}" class="group rounded-lg border border-white/[.07] bg-white/[.02] px-2 py-3 text-center transition hover:border-white/20 hover:bg-white/[.05]"><div class="text-xl font-bold ${cls}">${d.counts[k]}</div><div class="mt-0.5 text-[11px] text-zinc-500 transition group-hover:text-zinc-300">${label}</div></a>`).join('')}</div>
  </div>
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
    ${list('Ответили — ответь', d.replied, 'Компании, которые написали в ответ. Отвечай в первую очередь.', 'Пока никто не ответил')}
    ${list('Пора дожать', d.followup, 'Прошло 2 дня после твоего сообщения без ответа. Отправь короткое напоминание.', 'Никого дожимать не нужно')}
    ${list('Горячие — напиши первым', d.hot, 'Самые перспективные новые компании: без сайта, с отзывами и мессенджерами.', 'Запусти поиск, чтобы найти компании')}
  </div>`);
}

// ---------- Поиск ----------
const sVal = () => {
  const v = $('#sCity').value.trim(), c = CITIES.find(x => x[1].toLowerCase() === v.toLowerCase());
  return { city: c ? c[0] : v.toLowerCase(), query: $('#sQ').value.trim(), pages: +$('#sP').value, source: $('#sSrc').value, noChains: $('#sNc').checked, exclude: $('#sXw').value.trim() };
};
async function search() {
  view(`${head('Поиск компаний', 'Ищем по сфере и городу, собираем контакты и проверяем сайт')}
  <form id="sf" class="card mb-6 grid grid-cols-1 gap-4 p-5 md:grid-cols-[1fr_1.3fr_200px_auto] md:items-end">
    <div><label class="lbl">Город ${tip('Список крупных городов. Нужного нет — впиши латиницей, как в адресе 2gis.ru/НАЗВАНИЕ')}</label>
      <input id="sCity" class="inp" list="cities" placeholder="Нижний Новгород" value="Нижний Новгород"><datalist id="cities">${CITIES.map(c => `<option value="${esc(c[1])}">`).join('')}</datalist></div>
    <div><label class="lbl">Сфера ${tip('Автоматически добавим 1–2 похожих запроса (например, барбершоп → стрижка мужская), чтобы не пропустить компании.')}</label><input id="sQ" class="inp" placeholder="например, барбершоп"></div>
    <div><label class="lbl">Глубина: <b id="sPv" class="text-zinc-200">3</b> стр. ≈ <b id="sNv" class="text-zinc-200">36</b> компаний ${tip('Одна страница 2ГИС — 12 компаний. Собираем бережно, примерно 2 секунды на компанию, чтобы 2ГИС не заблокировал.')}</label>
      <input id="sP" type="range" min="1" max="20" value="3" class="w-full accent-(--acc)"></div>
    <button class="btn-acc h-[42px]">${ic('search')}Найти</button>
    <div class="flex flex-wrap items-center gap-3 md:col-span-4">
      <select id="sSrc" class="inp !w-auto" title="2ГИС — основной источник с отзывами. OpenStreetMap — открытая карта, иногда находит то, чего нет в 2ГИС.">
        <option value="gis">Источник: 2ГИС</option><option value="osm">Источник: OpenStreetMap</option></select>
      <label class="flex cursor-pointer items-center gap-2 text-sm text-zinc-300" title="Пропускать сети и компании с филиалами — они редко отвечают на предложение локального сайта"><input id="sNc" type="checkbox" class="size-4 accent-(--acc)"> Без сетей и филиалов</label>
      <input id="sXw" class="inp !w-auto min-w-40 flex-1" placeholder="Исключить слова: сеть, филиал, сеть кафе">
      <label class="flex cursor-pointer items-center gap-2 text-sm text-zinc-300" title="Раз в день, 9:00–21:00, сервер сам перезапустит этот поиск и добавит только новых"><input id="sAu" type="checkbox" class="size-4 accent-(--acc)"> авто ежедневно</label>
      <button type="button" class="btn" id="saveP">${ic('copy')}Сохранить поиск</button>
    </div>
    <div class="flex flex-wrap gap-1.5 md:col-span-4">${SPHERES.map(s => `<button type="button" class="chip cursor-pointer hover:bg-white/10" onclick="$('#sQ').value='${s}'">${s}</button>`).join('')}</div>
  </form>
  <div id="presets" class="mb-6 grid gap-3"></div>
  <div class="sec">Задачи</div><div id="jobs" class="grid gap-3"></div>
  <div class="card mt-6 p-4">
    <div class="sec">${ic('down')} Импорт своего списка ${tip('CSV или TXT, разделитель ; или , : Название;Адрес;Телефон;Сайт. Первая строка с заголовками необязательна. До 300 строк: каждую найдём в 2ГИС, дособерём контакты, проверим сайт и посчитаем приоритет. Дубли пропускаются.')}</div>
    <div class="flex flex-wrap gap-2">
      <input id="imCity" class="inp !w-44" list="cities" placeholder="Город" value="Нижний Новгород">
      <input id="imFile" type="file" accept=".csv,.txt,text/csv,text/plain" class="hidden">
      <button class="btn" type="button" onclick="$('#imFile').click()">${ic('down')}Выбрать CSV</button>
      <span id="imName" class="self-center text-xs text-zinc-500"></span>
      <button class="btn-acc" id="imGo" type="button" disabled>Импортировать</button>
    </div>
  </div>`);
  $('#sP').oninput = e => { $('#sPv').textContent = e.target.value; $('#sNv').textContent = e.target.value * 12; };
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    try { await api('/api/jobs', { method: 'POST', body: { ...sVal(), expand: true } }); toast('Поиск запущен'); jobs(); }
    catch (err) { toast(err.message, 1); }
  };
  $('#saveP').onclick = async () => {
    try { await api('/api/presets', { method: 'POST', body: { ...sVal(), expand: true, auto: $('#sAu').checked } }); toast('Поиск сохранён'); presets(); }
    catch (err) { toast(err.message, 1); }
  };
  $('#imFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { window.IMPORT_ROWS = parseCsv(await f.text()); $('#imName').textContent = `${f.name} · строк: ${IMPORT_ROWS.length}`; $('#imGo').disabled = !IMPORT_ROWS.length; }
    catch { toast('Не удалось прочитать файл', 1); }
  };
  $('#imGo').onclick = async () => {
    const v = $('#imCity').value.trim(), c = CITIES.find(x => x[1].toLowerCase() === v.toLowerCase());
    const city = c ? c[0] : v.toLowerCase();
    try { await api('/api/import', { method: 'POST', body: { city, rows: IMPORT_ROWS.slice(0, 300) } }); toast('Импорт запущен'); jobs(); }
    catch (err) { toast(err.message, 1); }
  };
  window.IMPORT_ROWS = [];
  jobs(); presets(); pollT = setInterval(jobs, 2500);
}
// CSV → [{name, address, phone, site, city}]: разделитель и заголовки определяются сами
function parseCsv(txt) {
  const lines = String(txt).replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const cnt = (s, ch) => (s.split(ch).length - 1);
  const sep = cnt(lines[0], ';') >= 1 && cnt(lines[0], ';') >= cnt(lines[0], ',') ? ';' : cnt(lines[0], '\t') > cnt(lines[0], ',') ? '\t' : ',';
  const rows = lines.map(l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, '')));
  let map = { name: 0, address: 1, phone: 2, site: 3, city: 4 };
  const h = rows[0].map(c => c.toLowerCase());
  if (h.some(c => /name|назв|компан|организ|бизнес/.test(c))) {
    const idx = (...keys) => { for (const k of keys) { const i = h.findIndex(c => c.includes(k)); if (i >= 0) return i; } return -1; };
    const n = idx('name', 'назв', 'компан', 'организ', 'бизнес');
    if (n < 0) return [];
    map = { name: n, address: idx('address', 'адрес'), phone: idx('phone', 'телефон', 'тел'), site: idx('site', 'сайт', 'url'), city: idx('city', 'город') };
    rows.shift();
  }
  const cell = (r, i) => (i >= 0 ? r[i] || '' : '');
  return rows.map(r => ({ name: cell(r, map.name), address: cell(r, map.address), phone: cell(r, map.phone), site: cell(r, map.site), city: cell(r, map.city) })).filter(r => r.name);
}
async function presets() {
  const el = $('#presets'); if (!el || route !== 'search') return;
  let P; try { P = await api('/api/presets'); } catch { return; }
  if (route !== 'search' || !$('#presets')) return;
  $('#presets').innerHTML = P.length ? `<div class="sec">Сохранённые поиски ${tip('Сохранённый поиск можно запустить руками или включить авто: раз в день, 9:00–21:00, сервер сам перезапустит его и добавит только новых компаний.')}</div>` + P.map(p => `
    <div class="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div class="min-w-0"><div class="flex flex-wrap items-center gap-2 text-sm font-semibold">${esc(p.query)} · ${esc(p.cityName)}
        <span class="chip">${p.pages} стр.${p.source === 'osm' ? ' · OSM' : ''}</span>
        ${p.auto ? '<span class="chip border-emerald-500/30 text-emerald-300">авто ежедневно</span>' : ''}
        ${p.noChains ? '<span class="chip">без сетей</span>' : ''}</div>
        <div class="mt-0.5 text-xs text-zinc-500">${p.lastRun ? 'запускался ' + date(p.lastRun) : 'ещё не запускался'}${p.exclude ? ' · исключить: ' + esc(p.exclude) : ''}</div></div>
      <div class="flex shrink-0 gap-2">
        <button class="btn-acc" onclick="runPreset(${p.id})">${ic('search')}Запустить</button>
        <button class="btn" onclick="presetAuto(${p.id},${!p.auto})" title="Автозапуск раз в день">${p.auto ? 'Авто: вкл' : 'Авто: выкл'}</button>
        <button class="btn !px-3 text-red-300" onclick="presetDel(${p.id})">${ic('trash')}</button></div>
    </div>`).join('') : '';
}
async function runPreset(id) { try { await api(`/api/presets/${id}/run`, { method: 'POST' }); toast('Поиск запущен'); jobs(); } catch (e) { toast(esc(e.message), 1); } }
async function presetAuto(id, on) { try { await api(`/api/presets/${id}`, { method: 'PATCH', body: { auto: on } }); toast(on ? 'Автозапуск включён' : 'Автозапуск выключен'); presets(); } catch (e) { toast(esc(e.message), 1); } }
async function presetDel(id) { if (!confirm('Удалить сохранённый поиск?')) return; try { await api(`/api/presets/${id}`, { method: 'DELETE' }); presets(); } catch (e) { toast(esc(e.message), 1); } }
async function jobs() {
  const J = await api('/api/jobs'); if (route !== 'search') return;
  const S = { queued: 'В очереди', running: 'Идёт сбор', done: 'Готово', error: 'Ошибка', cancel: 'Остановка…', cancelled: 'Остановлено' };
  const SC = { queued: 'text-zinc-400', running: 'text-sky-300', done: 'text-emerald-300', error: 'text-red-300', cancel: 'text-amber-300', cancelled: 'text-zinc-500' };
  $('#jobs').innerHTML = J.length ? J.map(j => {
    const all = j.expect || Math.min(j.total || 0, (j.pages || j.maxPages) * 12 * (j.queries?.length || 1)) || j.maxPages * 12;
    const pct = Math.min(100, Math.round(j.seen / (all || 1) * 100));
    const imp = j.kind === 'import';
    const title = imp ? `Импорт · ${esc(j.cityName)}` : `${esc(j.query)}${(j.queries?.length || 1) > 1 ? ` <span class="text-zinc-400">+${j.queries.length - 1} варианта</span>` : ''} · ${esc(j.cityName)}${j.source === 'osm' ? ' <span class="text-sky-300">OSM</span>' : ''}`;
    return `<div class="card p-4"><div class="flex items-center justify-between gap-3"><div class="min-w-0"><div class="truncate text-sm font-semibold">${title}</div>
      <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400"><span class="pill ${SC[j.status] || ''}"><i class="size-1.5 rounded-full bg-current"></i>${S[j.status]}</span><span>проверено ${j.seen} из ~${all}</span><span>· новых ${j.added}</span><span>· горячих <span class="text-rose-300">${j.hot}</span></span>${j.dupes ? `<span>· уже были ${j.dupes}</span>` : ''}${j.excluded ? `<span>· исключено ${j.excluded}</span>` : ''}${j.error ? `<span class="text-red-300">· ${esc(j.error)}</span>` : ''}</div></div>
      <div class="flex shrink-0 gap-2">${['queued', 'running'].includes(j.status) ? `<button class="btn" onclick="cancelJob(${j.id})">Стоп</button>` : ''}<a class="btn" href="#leads?job=${j.id}">Лиды</a></div></div>
      <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div class="h-full rounded-full bg-(--acc) transition-all duration-700 ${j.status === 'running' ? 'animate-pulse' : ''}" style="width:${j.status === 'done' ? 100 : pct}%"></div></div></div>`;
  }).join('') : '<div class="card p-5 text-sm text-zinc-500">Задач пока нет. Выбери город и сферу и нажми «Найти».</div>';
}
async function cancelJob(id) { await api(`/api/jobs/${id}/cancel`, { method: 'POST' }); jobs(); }

// ---------- Лиды ----------
let F = { status: '', priority: '', site: '', q: '', job: '', contact: '', sort: '', shared: '' };
async function leads(r) {
  const qs = new URLSearchParams(r.split('?')[1] || ''); F.job = qs.get('job') || '';
  if (qs.get('status') !== null) F.status = qs.get('status');
  view(`${head('Лиды', 'Воронка: новый → написал → ответил → созвон → клиент', `<a class="btn" href="/api/export.csv" onclick="return exportCsv(event)">${ic('down')}Excel (CSV)</a>`)}
  <div id="autoBox"></div>
  <div class="sticky top-0 z-20 mb-4 bg-zinc-950/90 py-2 backdrop-blur-xl">
    <div id="tabs" class="mb-2.5 flex flex-wrap gap-1.5"></div>
    <div class="card grid grid-cols-1 gap-2.5 p-2.5 shadow-xl shadow-black/40 md:grid-cols-2 xl:grid-cols-[1fr_160px_160px_170px_155px]">
      <input id="fq" class="inp" placeholder="Поиск по названию, адресу, сфере" value="${esc(F.q)}">
      <select id="fp" class="inp"><option value="">Любой приоритет</option>${Object.entries(PRI).map(([k, v]) => `<option value="${k}" ${F.priority === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <select id="fs" class="inp"><option value="">Любой сайт</option>${Object.entries(SITE).map(([k, v]) => `<option value="${k}" ${F.site === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <select id="fc" class="inp"><option value="">Любой контакт</option><option value="phone" ${F.contact === 'phone' ? 'selected' : ''}>С телефоном</option><option value="mess" ${F.contact === 'mess' ? 'selected' : ''}>Мессенджеры</option><option value="none" ${F.contact === 'none' ? 'selected' : ''}>Без контактов</option></select>
      <select id="fx" class="inp"><option value="">По баллам</option><option value="newest" ${F.sort === 'newest' ? 'selected' : ''}>Сначала новые</option><option value="reviews" ${F.sort === 'reviews' ? 'selected' : ''}>По отзывам</option></select>
      <label class="flex cursor-pointer items-center gap-2 self-center whitespace-nowrap text-[13px] text-zinc-400" title="Эти же компании уже собраны под другим ключом — дублировать не нужно"><input id="fsh" type="checkbox" class="size-4 accent-(--acc)" ${F.shared ? 'checked' : ''}> ↺ Только у коллег</label>
    </div>
  </div>
  ${F.job ? `<div class="mb-3 text-xs text-zinc-400">Показаны лиды одной задачи · <a class="text-(--acc) underline" href="#leads">показать все</a></div>` : ''}
  <div class="card overflow-hidden">
    <div class="max-h-[65vh] overflow-auto md:max-h-[calc(100vh-340px)]">
      <table class="tbl"><thead><tr>
        <th class="w-10"><input type="checkbox" id="selAll" class="size-4 cursor-pointer accent-(--acc)" title="Выбрать всех новых" onclick="selAll(this.checked)"></th>
        <th>Компания</th>
        <th class="w-32">Статус</th>
        <th class="w-32">Приоритет ${tip('Баллы за: нет сайта, шаблон вместо сайта, неработающий сайт, много отзывов, мессенджеры, рейтинг. Минус — свой сайт, сети, нет контактов.')}</th>
        <th class="hidden w-36 md:table-cell">Сайт</th>
        <th class="hidden w-32 md:table-cell">Контакты</th>
      </tr></thead><tbody id="tb"></tbody></table>
    </div>
  </div>`);
  let t; $('#fq').oninput = e => { clearTimeout(t); t = setTimeout(() => { F.q = e.target.value; loadLeads(); }, 250); };
  $('#fp').onchange = e => { F.priority = e.target.value; loadLeads(); };
  $('#fs').onchange = e => { F.site = e.target.value; loadLeads(); };
  $('#fc').onchange = e => { F.contact = e.target.value; loadLeads(); };
  $('#fx').onchange = e => { F.sort = e.target.value; loadLeads(); };
  $('#fsh').onchange = e => { F.shared = e.target.checked ? '1' : ''; loadLeads(); };
  loadLeads(); autoBox(); selBar();
}
async function loadLeads() {
  const all = await api('/api/leads?' + new URLSearchParams({ ...F, status: '' }));
  if (route !== 'leads') return;
  LEADS = F.status ? all.filter(l => l.status === F.status) : all;
  const cnt = s => all.filter(l => l.status === s).length;
  $('#tabs').innerHTML = [['', 'Все', all.length], ...Object.entries(ST).map(([k, v]) => [k, v, cnt(k)])].map(([k, v, n]) =>
    `<button class="seg ${F.status === k ? 'on' : ''}" onclick="F.status='${k}';loadLeads()">${v} <b>${n}</b></button>`).join('');
  const C = l => { const c = l.contacts; return [c.phones.length && ic('phone', 'size-4'), (c.tg.length || c.wa.length) && ic('chat', 'size-4 text-(--acc)'), c.vk.length && '<b class="text-[11px]">VK</b>', c.emails.length && ic('mail', 'size-4')].filter(Boolean).join(''); };
  const pill = k => `<span class="pill ${ST_C[k]}"><i class="size-1.5 rounded-full bg-current"></i>${ST[k]}</span>`;
  $('#tb').innerHTML = LEADS.length ? LEADS.slice(0, 500).map(l => `<tr onclick="openLead(${l.id})" class="group cursor-pointer">
    <td class="w-10" onclick="event.stopPropagation()">${l.status === 'new' ? `<input type="checkbox" class="sel size-4 cursor-pointer accent-(--acc)" value="${l.id}" ${SEL.has(l.id) ? 'checked' : ''} onchange="selOne(${l.id}, this.checked)">` : ''}</td>
    <td class="min-w-48"><div class="flex items-center gap-2 truncate font-medium">${l.unread ? '<i class="size-2 shrink-0 rounded-full bg-sky-400"></i>' : ''}${esc(l.name)}${l.shared ? `<span class="text-amber-400/90" title="Эту компанию уже собрал коллега — пригодится, если он её уже обработал">↺</span>` : ''}</div><div class="truncate text-xs text-zinc-500">${esc(l.rubrics.slice(0, 2).join(', '))} · ${esc(l.cityName)}${l.reviews ? ` · ★ ${l.rating} (${l.reviews})` : ''}</div></td>
    <td class="w-32">${pill(l.status)}${l.nextAt && l.status === 'written' ? `<div class="mt-1 text-[11px] text-zinc-500">дожать ${date(l.nextAt)}</div>` : ''}</td>
    <td class="w-32 whitespace-nowrap">${pri(l.priority)}<span class="ml-1.5 rounded bg-white/[.06] px-1.5 py-px font-mono text-[10px] text-zinc-400">${l.score}</span></td>
    <td class="hidden w-36 text-xs md:table-cell ${SITE[siteOf(l)][1]}">${SITE[siteOf(l)][0]}</td>
    <td class="hidden w-32 md:table-cell"><div class="flex items-center gap-2 text-zinc-400">${C(l) || '<span class="text-xs text-zinc-600">—</span>'}</div></td></tr>`).join('')
    : `<tr><td colspan="6" class="p-8 text-center text-zinc-500">Ничего не найдено. ${F.status || F.q || F.priority || F.site || F.contact || F.shared ? 'Попробуй сбросить фильтры.' : 'Запусти поиск во вкладке «Поиск».'}</td></tr>`;
}
// ---------- Автоотправка ----------
const SEL = new Set(); let autoT;
function selOne(id, on) { on ? SEL.add(id) : SEL.delete(id); selBar(); }
function selAll(on) { LEADS.filter(l => l.status === 'new').slice(0, 500).forEach(l => on ? SEL.add(l.id) : SEL.delete(l.id)); document.querySelectorAll('.sel').forEach(c => c.checked = on); selBar(); }
function selBar() {
  let b = $('#selBar');
  if (!SEL.size || route !== 'leads') { b?.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'selBar'; b.className = 'card fixed inset-x-3 z-30 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 p-3'; b.style.bottom = innerWidth < 768 ? 'calc(max(.75rem, env(safe-area-inset-bottom)) + 4.75rem)' : '1.5rem'; document.body.append(b); }
  b.innerHTML = `<div class="text-sm">Выбрано: <b>${SEL.size}</b></div><div class="flex gap-2"><button class="btn" onclick="SEL.clear();selAll(false)">Снять</button><button class="btn-acc" onclick="autoStart(this)">${ic('bolt')}Автоотправка в Telegram</button></div>`;
}
async function autoStart(btn) {
  const s = await api('/api/auto');
  if (!s.tg) return toast('Сначала подключи Telegram: Настройки → Telegram', 1);
  if (!confirm(`Написать ${SEL.size} компаниям автоматически?\n\n• Текст каждому пишет ИИ (или шаблон, если ИИ не ответит)\n• Отправка по одному раз в 1,5–4 минуты, круглосуточно (24/7)\n• Не больше ${s.limit} новых чатов в день (защита от бана)\n• Компании без Telegram и мобильного номера пропускаются\n\nОстановить можно в любой момент.`)) return;
  btn.disabled = true;
  try { const r = await api('/api/auto', { method: 'POST', body: { ids: [...SEL] } }); toast(`В очередь: ${r.added}${r.skipped ? ` · пропущено ${r.skipped} (нет Telegram/мобильного или уже писал)` : ''}`); SEL.clear(); selBar(); document.querySelectorAll('.sel').forEach(c => c.checked = false); $('#selAll') && ($('#selAll').checked = false); autoBox(); }
  catch (e) { toast(esc(e.message), 1); btn.disabled = false; }
}
async function autoBox() {
  clearTimeout(autoT); const el = $('#autoBox'); if (!el || route !== 'leads') return;
  let s; try { s = await api('/api/auto'); } catch { return; }
  if (!$('#autoBox')) return;
  const mins = s.nextAt > Date.now() ? Math.ceil((s.nextAt - Date.now()) / 60e3) : 0;
  const state = !s.queue ? 'Очередь пуста' : s.paused ? 'На паузе' : !s.tg ? 'Ждёт подключения Telegram' : s.sentToday >= s.limit ? 'Дневной лимит исчерпан — продолжу завтра' : mins ? `Следующее сообщение через ~${mins} мин` : 'Отправляю…';
  el.innerHTML = (s.queue || s.log.length) ? `<div class="card mb-4 space-y-3 p-4">
    <div class="flex flex-wrap items-center justify-between gap-2"><div class="min-w-0 flex-1"><div class="flex items-center gap-2 text-sm font-semibold">${ic('bolt')}Автоотправка ${tip('RazOffer сам пишет и отправляет первое сообщение выбранным лидам через твой Telegram. Если ты напишешь лиду вручную, он выпадет из очереди.')}</div>
    <div class="mt-0.5 text-xs break-words text-zinc-400">В очереди: <b class="text-zinc-200">${s.queue}</b> · новых чатов сегодня: ${s.sentToday}/${s.limit} · ${state}</div>${s.names.length ? `<div class="mt-0.5 truncate text-xs text-zinc-500">Дальше: ${s.names.map(esc).join(', ')}</div>` : ''}</div>
    <div class="flex gap-2">${s.queue ? (s.paused ? `<button class="btn-acc" onclick="autoCtl('resume')">Продолжить</button>` : `<button class="btn" onclick="autoCtl('stop')">Пауза</button>`) + `<button class="btn" onclick="autoCtl('stop',1)">Очистить</button>` : ''}</div></div>
    ${s.log.length ? `<details class="text-xs"><summary class="cursor-pointer text-zinc-400">Журнал (${s.log.length})</summary><div class="mt-2 max-h-60 space-y-1.5 overflow-y-auto">${s.log.map(x => `<div class="rounded-lg bg-white/5 p-2 ${x.ok ? '' : 'text-rose-300'}"><span class="text-zinc-500">${new Date(x.at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</span> ${x.ok ? '✓' : '<b>!</b>'} ${x.leadId ? `<a class="underline" onclick="openLead(${x.leadId})">${esc(x.name)}</a>` : ''}<div class="mt-0.5 ${x.ok ? 'text-zinc-400' : ''}">${esc(x.info)}</div></div>`).join('')}</div></details>` : ''}
  </div>` : '';
  autoT = setTimeout(autoBox, 15e3);
}
async function autoCtl(a, clear) {
  if (clear && !confirm('Убрать всех из очереди автоотправки?')) return;
  await api('/api/auto/' + (a === 'resume' ? 'resume' : 'stop'), { method: 'POST', body: { clear: !!clear } }); autoBox();
}
async function exportCsv(e) {
  e.preventDefault();
  const r = await fetch('/api/export.csv', { headers: { Authorization: 'Bearer ' + localStorage.rz_token } });
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'razoffer-leads.csv'; a.click();
}

// ---------- Карточка лида ----------
const msgHtml = M => M.map(m => `<div class="flex ${m.dir === 'out' ? 'justify-end' : ''}"><div class="max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${m.dir === 'out' ? 'bg-(--acc) text-black' : 'bg-white/10'}">${esc(m.text)}<div class="mt-1 text-[10px] opacity-60">${m.dir === 'out' ? 'Я' : 'Они'}${m.channel === 'tg' ? ' · Telegram' : ''} · ${new Date(m.created).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div></div>`).join('');
const mob = l => [...l.contacts.phones].map(p => p.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7')).find(d => /^79\d{9}$/.test(d));
const tgLink = l => l.tgPeer?.username ? 'https://t.me/' + l.tgPeer.username : l.contacts.tg[0] || (mob(l) ? 'https://t.me/+' + mob(l) : '');
const waLink = l => (l.contacts.wa[0] || '').split('?')[0] || (mob(l) ? 'https://wa.me/' + mob(l) : '');
// Быстрый способ: текст копируется, чат открывается в приложении
function openChat(url, wa) {
  const t = $('#draft').value.trim();
  if (t) navigator.clipboard.writeText(t).catch(() => {});
  window.open(wa && t ? url + '?text=' + encodeURIComponent(t) : url, '_blank');
  toast(wa ? 'Текст уже вставлен в WhatsApp. Отправь и нажми «Я отправил»' : t ? 'Текст скопирован, вставь в чат. Потом нажми «Я отправил»' : 'Чат открыт');
}
async function sendTg(id, btn) {
  const text = $('#draft').value.trim(); if (!text) return toast('Поле пустое', 1);
  btn.disabled = true; const h = btn.innerHTML; btn.innerHTML = 'Отправляю…';
  try { await api(`/api/leads/${id}/tg`, { method: 'POST', body: { text } }); toast('Отправлено в Telegram'); $('#draft').value = ''; openLead(id); }
  catch (e) { toast(esc(e.message), 1); btn.disabled = false; btn.innerHTML = h; }
}
async function openLead(id) {
  const l = await api('/api/leads/' + id);
  const c = l.contacts, s = siteOf(l);
  const gid = String(l.gisId || '');
  const firmLink = /^\d+$/.test(gid) ? `https://2gis.ru/${l.city}/firm/${gid}`
    : gid.startsWith('osm_') ? `https://www.openstreetmap.org/${gid.slice(4).replace('_', '/')}` : '';
  const hasAny = !!(c.phones.length || c.tg.length || c.wa.length || c.vk.length || c.ig.length || c.emails.length || c.sites.length);
  const digits = p => p.replace(/\D/g, '').replace(/^8/, '7');
  const link = (href, icon, text) => `<a href="${esc(href)}" target="_blank" class="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition hover:bg-white/5">${icon}<span class="truncate">${esc(text)}</span></a>`;
  const contacts = [
    ...c.phones.map(p => link('tel:' + p, ic('phone', 'text-zinc-400'), p)),
    ...c.phones.filter(p => /^\+?7?9/.test(digits(p).slice(1)) || digits(p).startsWith('79')).slice(0, 1).map(p => link('https://wa.me/' + digits(p), ic('chat', 'text-emerald-400'), 'WhatsApp по номеру')),
    ...c.wa.map(v => link(v, ic('chat', 'text-emerald-400'), 'WhatsApp')),
    ...c.tg.map(v => link(v, ic('send', 'text-sky-400'), v.replace(/^https?:\/\//, ''))),
    ...c.vk.map(v => link(v, '<b class="w-[18px] text-center text-xs text-blue-400">VK</b>', v.replace(/^https?:\/\//, ''))),
    ...c.ig.map(v => link(v, '<b class="w-[18px] text-center text-xs text-pink-400">IG</b>', v.replace(/^https?:\/\//, ''))),
    ...c.emails.map(v => link('mailto:' + v, ic('mail', 'text-zinc-400'), v)),
    ...c.sites.map(v => link(/^http/.test(v) ? v : 'http://' + v, ic('globe', 'text-zinc-400'), v)),
  ].join('') || '<p class="px-3 text-sm text-zinc-500">Контактов нет</p>';
  const msgs = msgHtml(l.messages);
  const tgL = tgLink(l), waL = waLink(l);
  const nextVal = l.nextAt ? new Date(l.nextAt - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
  $('#drawer').innerHTML = `
  <div class="flex items-start justify-between gap-3 border-b border-white/10 p-5">
    <div class="min-w-0"><div class="flex flex-wrap items-center gap-2">${pri(l.priority)}<span class="text-xs text-zinc-500">${l.score} баллов</span><span class="text-xs ${SITE[s][1]}">${SITE[s][0]}</span>${l.tgPeer ? `<span class="chip border-sky-500/30 text-sky-300">${ic('send', 'size-3')}Telegram</span>` : ''}${l.shared ? `<span class="chip border-amber-500/30 text-amber-300" title="Эту компанию уже собрал коллега">↺ у: ${esc(l.shared)}</span>` : ''}</div>
      <h2 class="mt-2 text-xl font-bold leading-tight">${esc(l.name)}</h2><div class="mt-1 text-sm text-zinc-400">${esc(l.rubrics.join(', '))}</div></div>
    <button class="btn !p-2" onclick="closeLead()">${ic('x')}</button></div>
  <div class="flex-1 space-y-5 overflow-y-auto p-5">
    <div class="flex flex-wrap gap-1.5">${l.why.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div>
    <div class="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      <div class="flex sm:col-span-2 items-center gap-2 text-zinc-300">${ic('pin', 'text-zinc-500')}${esc(l.cityName)}, ${esc(l.address)}</div>
      ${l.reviews ? `<div class="flex items-center gap-2 text-zinc-300">${ic('star', 'text-amber-300')}${l.rating} · ${l.reviews} отзывов</div>` : ''}
      ${l.branches > 1 ? `<div class="text-zinc-400">Филиалов: ${l.branches}</div>` : ''}
    </div>
    ${l.lat ? `<div id="mini" class="h-40 overflow-hidden rounded-xl border border-white/10"></div>` : ''}
    <div><div class="lbl">Контакты</div><div class="card !bg-white/[.02] p-1">${contacts}</div>
      ${!hasAny ? `<button class="btn mt-2 w-full" onclick="enrichLead(${l.id}, this)" title="ИИ попробует найти официальный сайт, VK или Telegram этой компании по названию и адресу. Каждая ссылка проверяется на живость.">${ic('spark')}Найти контакты через ИИ</button>` : ''}
      ${firmLink ? `<a class="mt-2 inline-block text-xs text-zinc-500 underline" target="_blank" href="${esc(firmLink)}">Открыть в ${gid.startsWith('osm_') ? 'OpenStreetMap' : '2ГИС'}</a>` : ''}</div>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div><div class="lbl">Статус</div><select class="inp" onchange="patchLead(${l.id},{status:this.value})">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${l.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div><div class="lbl">Напомнить ${tip('Когда вернуться к компании. Ставится само: через 2 дня после твоего сообщения.')}</div><input type="datetime-local" class="inp [color-scheme:dark]" value="${nextVal}" onchange="patchLead(${l.id},{nextAt:this.value?new Date(this.value).getTime():null})"></div>
      <div><div class="lbl">Владелец / ЛПР</div><input class="inp" value="${esc(l.owner)}" placeholder="Имя, если узнал" onchange="patchLead(${l.id},{owner:this.value})"></div>
      <div class="field-demo"><div class="lbl">Демо-сайт ${tip('Демо-страница собирается из данных компании: название, адрес, услуги и цены. Выбери модель оформления — тёмная, яркая или светлая. Ссылка уходит в первом сообщении при автоотправке.')}</div>
        <div class="flex gap-1 mb-2 flex-wrap">${[['noir', 'Тёмная'], ['splash', 'Яркая'], ['clean', 'Светлая'], ['resto', 'Ресторан']].map(([m, t]) => `<button class="chip ${l.demoModel === m ? 'on' : ''}" data-m="${m}" onclick="pickModel(this)">${t}</button>`).join('')}</div>
        ${l.demoUrl ? `<div class="flex gap-2"><a class="btn flex-1 truncate" target="_blank" href="${esc(l.demoUrl)}">Открыть</a><button class="btn !px-3" onclick="copy('${esc(l.demoUrl)}')">${ic('copy')}</button><button class="btn !px-3" title="Пересоздать в выбранной модели" onclick="makeDemo(${l.id},this)">${ic('spark')}</button></div>` : `<button class="btn w-full" onclick="makeDemo(${l.id},this)">${ic('spark')}Сделать демо</button>`}</div>
    </div>
    <div><div class="lbl">Заметка</div><textarea class="inp min-h-16" placeholder="Что важно помнить" onchange="patchLead(${l.id},{note:this.value})">${esc(l.note)}</textarea></div>
    <div><div class="lbl">Переписка ${tip('Сюда записываешь, что отправил и что ответили. Так работает «Пора дожать» и план на день.')}</div>
      <div id="msgs" class="space-y-2">${msgs || '<p class="text-sm text-zinc-500">Пока пусто. Сгенерируй первое сообщение ниже.</p>'}</div></div>
  </div>
  <div class="border-t border-white/10 p-4">
    <div class="mb-2 flex flex-wrap gap-1.5">
      <button class="chip cursor-pointer hover:bg-white/10" onclick="gen(${l.id},'first',this)">${ic('spark', 'size-3.5')}Первое сообщение</button>
      <button class="chip cursor-pointer hover:bg-white/10" onclick="gen(${l.id},'followup',this)">${ic('spark', 'size-3.5')}Дожать</button>
      <button class="chip cursor-pointer hover:bg-white/10" onclick="gen(${l.id},'reply',this)">${ic('spark', 'size-3.5')}Ответить</button>
    </div>
    <textarea id="draft" class="inp mb-2 min-h-24" placeholder="Текст сообщения"></textarea>
    <div class="flex flex-wrap gap-2">
      ${TG.connected ? `<button class="btn-acc" onclick="sendTg(${l.id},this)">${ic('send')}Отправить в Telegram</button>` : ''}
      ${tgL ? `<button class="btn" onclick="openChat('${esc(tgL)}')" title="Скопировать текст и открыть чат">${ic('send', 'text-sky-400')}${TG.connected ? '' : 'Telegram'}</button>` : ''}
      ${waL ? `<button class="btn" onclick="openChat('${esc(waL)}',1)" title="Открыть WhatsApp с готовым текстом">${ic('chat', 'text-emerald-400')}${TG.connected ? '' : 'WhatsApp'}</button>` : ''}
      <button class="btn" onclick="copy($('#draft').value)" title="Копировать">${ic('copy')}</button>
      <button class="${TG.connected ? 'btn' : 'btn-acc'}" onclick="logMsg(${l.id},'out')" title="Отметить, что отправил с телефона">${TG.connected ? 'Отправил сам' : ic('send') + 'Я отправил'}</button>
      <button class="btn" onclick="logMsg(${l.id},'in')" title="Вставь их ответ в поле и нажми">Они ответили</button>
      <button class="btn ml-auto !px-3 text-red-300" title="Удалить лид" onclick="delLead(${l.id})">${ic('trash')}</button>
    </div>
  </div>`;
  $('#dim').classList.remove('hidden'); requestAnimationFrame(() => $('#drawer').classList.remove('translate-x-[110%]'));
  clearInterval(drT);
  if (TG.connected && l.tgPeer) { let n = l.messages.length; drT = setInterval(async () => { const x = await api('/api/leads/' + id).catch(() => null); if (x && x.messages.length !== n) { n = x.messages.length; $('#msgs').innerHTML = msgHtml(x.messages); $('#msgs').lastElementChild?.scrollIntoView({ block: 'nearest' }); } }, 5000); }
  if (mini) { mini.remove(); mini = null; }
  if (l.lat) setTimeout(() => { mini = L.map('mini', { zoomControl: false, attributionControl: false }).setView([l.lat, l.lon], 16); tiles(mini); L.circleMarker([l.lat, l.lon], { radius: 8, color: getComputedStyle(document.documentElement).getPropertyValue('--acc'), fillOpacity: .9 }).addTo(mini); }, 350);
}
function closeLead() { clearInterval(drT); $('#drawer').classList.add('translate-x-[110%]'); $('#dim').classList.add('hidden'); if (route === 'leads') loadLeads(); if (route === 'today') today(); }
$('#dim').onclick = closeLead;
addEventListener('keydown', e => e.key === 'Escape' && closeLead());
async function patchLead(id, b) { await api('/api/leads/' + id, { method: 'PATCH', body: b }); toast('Сохранено'); }
async function gen(id, mode, btn) {
  btn.disabled = true; const t = btn.innerHTML; btn.innerHTML = 'Пишу…';
  try { const r = await api(`/api/leads/${id}/ai`, { method: 'POST', body: { mode } }); $('#draft').value = r.text; if (r.error) toast(r.error, 1); else if (!r.ai) toast('ИИ не подключён — взят шаблон. Подключи в «Настройках»'); }
  catch (e) { toast(e.message, 1); }
  btn.disabled = false; btn.innerHTML = t;
}
async function enrichLead(id, btn) {
  btn.disabled = true; const h = btn.innerHTML; btn.innerHTML = 'ИИ ищет контакты…';
  try {
    const r = await api(`/api/leads/${id}/enrich`, { method: 'POST' });
    toast(r.found ? `Найдено и проверено контактов: ${r.found}` : 'ИИ не нашёл подтверждённых контактов');
    openLead(id);
  } catch (e) { toast(esc(e.message), 1); btn.disabled = false; btn.innerHTML = h; }
}
async function logMsg(id, dir) {
  const text = $('#draft').value.trim(); if (!text) return toast(dir === 'in' ? 'Вставь их ответ в поле' : 'Поле пустое', 1);
  await api(`/api/leads/${id}/messages`, { method: 'POST', body: { dir, text } }); openLead(id);
}
function pickModel(chip) { // одиночный выбор модели демо
  chip.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
}
async function makeDemo(id, btn) {
  const model = btn.closest('.field-demo')?.querySelector('.chip.on')?.dataset.m; // без выбора — модель по нише
  btn.disabled = true; btn.innerHTML = 'Делаю…';
  try {
    const r = await api(`/api/leads/${id}/demo`, { method: 'POST', body: { model } });
    toast('Демо готово — ' + ({ noir: 'тёмная', splash: 'яркая', clean: 'светлая', resto: 'ресторанная' }[r.model] || r.model) + ' модель');
    openLead(id); window.open(r.url, '_blank');
  } catch (e) { toast(e.message, 1); btn.disabled = false; }
}
async function delLead(id) { if (!confirm('Удалить лид?')) return; await api('/api/leads/' + id, { method: 'DELETE' }); closeLead(); }

// ---------- Карта ----------
const tiles = m => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19, className: 'dark-tiles' }).addTo(m);
const distM = (a, b) => { // метры между двумя [lat, lon]
  const R = 6371e3, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};
async function mapView() {
  view(`${head('Карта', 'Все найденные компании. Цвет точки — приоритет')}
  <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-400">
    <span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-rose-400"></i>Горячий</span>
    <span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-amber-300"></i>Тёплый</span>
    <span class="flex items-center gap-1.5"><i class="size-2.5 rounded-full bg-zinc-500"></i>Низкий</span>
    <label class="flex items-center gap-1.5">Радиус от центра карты:
      <select id="mR" class="inp !w-auto !py-1 text-xs"><option value="0">весь город</option><option value="1">1 км</option><option value="2">2 км</option><option value="5">5 км</option><option value="10">10 км</option><option value="25">25 км</option><option value="50">50 км</option></select></label>
    <label class="flex cursor-pointer items-center gap-1.5"><input id="mHot" type="checkbox" class="size-3.5 accent-(--acc)"> только горячие</label>
    <span id="mCnt" class="text-zinc-500"></span>
    <span class="text-zinc-600">покрути карту — фильтр применится к новому центру</span>
  </div>
  <div id="bigmap" class="card h-[calc(100dvh-260px)] min-h-80 md:h-[calc(100vh-190px)] overflow-hidden"></div>`);
  const all = (await api('/api/leads')).filter(l => l.lat);
  map = L.map('bigmap').setView([56.3269, 44.0059], 11); tiles(map);
  const col = { hot: '#fb7185', warm: '#fcd34d', low: '#71717a' };
  const layer = L.layerGroup().addTo(map);
  const pts = all.map(l => ({
    l,
    m: L.circleMarker([l.lat, l.lon], { radius: 6, color: col[l.priority], weight: 1.5, fillOpacity: .8 })
      .bindPopup(`<b>${esc(l.name)}</b><br><span style="color:#a1a1aa">${esc(l.rubrics.slice(0, 2).join(', '))}</span><br><a href="#" onclick="openLead(${l.id});return false" style="color:var(--acc)">Открыть карточку</a>`),
  }));
  const applyF = () => {
    if (!map || route !== 'map') return;
    const R = +($('#mR')?.value || 0), hotOnly = $('#mHot')?.checked, c = map.getCenter();
    let n = 0;
    layer.clearLayers();
    for (const p of pts) {
      if (hotOnly && p.l.priority !== 'hot') continue;
      if (R && distM([c.lat, c.lng], [p.l.lat, p.l.lon]) > R * 1000) continue;
      p.m.addTo(layer); n++;
    }
    if ($('#mCnt')) $('#mCnt').textContent = `${n} из ${pts.length}`;
  };
  if (pts.length) map.fitBounds(L.featureGroup(pts.map(p => p.m)).getBounds().pad(.1));
  map.on('moveend', applyF);
  $('#mR').onchange = applyF; $('#mHot').onchange = applyF;
  applyF();
}

// ---------- Помощь ----------
function help() {
  const Q = [
    ['С чего начать?', 'Открой «Поиск», выбери город и сферу (например, барбершоп), нажми «Найти». Через пару минут во вкладке «Лиды» появятся компании, отсортированные по приоритету.'],
    ['Как не искать одно и то же каждый день?', 'Нажми «Сохранить поиск» (можно включить «авто ежедневно» прямо там). Сохранённые поиски лежат под формой: запуск в один клик, а с авто сервер раз в день с 9 до 21 сам перезапустит поиск — уже найденные компании пропустит, новые добавит. Они появятся в «Сегодня» среди горячих.'],
    ['Что дают «без сетей» и «исключить слова»?', 'Чекбокс «Без сетей и филиалов» отсекает компании с несколькими точками — они почти никогда не отвечают на предложение локального сайта. Поле «Исключить слова» режет по названию: написал «сеть, филиал» — такие лиды не попадут в базу, а счётчик покажет, сколько отсеяно.'],
    ['Как импортировать свой список?', 'Внизу страницы «Поиск» — блок «Импорт своего списка». Файл CSV или TXT с разделителем ; или , и колонками Название;Адрес;Телефон;Сайт (заголовок необязателен, город — поле рядом). Каждую строку RazOffer найдёт в 2ГИС, дособерёт контакты, проверит сайт и посчитает приоритет. Дубли пропускаются.'],
    ['Что за второй источник — OpenStreetMap?', 'В форме поиска можно выбрать источник: 2ГИС (с отзывами и рейтингом) или OpenStreetMap — открытая карта, иногда знающая о компаниях, которых нет в 2ГИС. У OSM нет отзывов, поэтому приоритет там считается по сайту и контактам. Компании, найденные в обоих источниках, не дублируются.'],
    ['Зачем фильтр «↺ Только у коллег»?', 'Если в команде несколько ключей, один и тот же бизнес собирается у всех. Метка «↺ имя» в списке показывает, что компанию уже собрал коллега, а фильтр позволяет убрать такие дубли из своей выборки.'],
    ['Что значит приоритет?', 'Это баллы. Плюс — если сайта нет, вместо сайта шаблонная страница (Taplink, YCLIENTS, QR-меню) или сайт не открывается, много отзывов, есть Telegram или WhatsApp, высокий рейтинг. Минус — свой нормальный сайт, сеть с филиалами, нет контактов. 45+ — горячий, 20+ — тёплый.'],
    ['Почему поиск идёт медленно?', 'Специально: примерно 2 секунды на компанию. Если собирать быстрее, 2ГИС начнёт блокировать сервер. 36 компаний — около полутора минут.'],
    ['Как писать компаниям?', 'Открой карточку → «Первое сообщение» → поправь текст. Если Telegram подключён — нажми «Отправить в Telegram», и всё. Если нет — нажми иконку Telegram или WhatsApp внизу: текст скопируется (в WhatsApp вставится сам), отправь его и нажми «Я отправил». Через 2 дня лид появится в «Пора дожать».'],
    ['Как подключить Telegram?', 'Настройки → Telegram. Нужны api_id и api_hash: зайди на my.telegram.org с телефона или ПК, войди по номеру, открой «API development tools», заполни App title и Short name (любые, например RazOffer) и нажми «Create application». Скопируй два значения в RazOffer, введи номер и код из Telegram. Ответы компаний будут сами появляться в карточке и на «Сегодня».'],
    ['Не забанят ли Telegram?', 'Риск есть, если писать много незнакомым. Защита встроена: не больше 20 новых чатов в день (меняется в настройках, максимум 50) и пауза 40 секунд между новыми чатами. Пиши лично и по делу, не одинаковым текстом всем. Лучше подключить отдельный рабочий номер. Если пришла ошибка про спам-ограничение — напиши @SpamBot и пока пиши с телефона.'],
    ['Почему «не найден в Telegram»?', 'У компании нет Telegram на этом номере, номер городской или человек скрыл себя от поиска по номеру. Тогда пиши в WhatsApp или звони.'],
    ['Зачем отмечать «Я отправил» и «Они ответили»?', 'Так приложение строит план на день: кому ответить, кого дожать, сколько ты написал сегодня. Без отметок оно не знает, что было.'],
    ['Можно, чтобы он писал сам?', 'Да. Во вкладке «Лиды» отметь галочками новых лидов и нажми «Автоотправка в Telegram». RazOffer сам напишет каждому через твой Telegram: по одному раз в 1,5–4 минуты, круглосуточно (24/7), и не больше дневного лимита. Автопоиск ниш во вкладке «Поиск» (галочка «авто» у пресета) тоже работает круглосуточно. Ответы появятся в карточке лида и на «Сегодня». Первые дни ставь лимит 10–15: новые аккаунты Telegram банит за массовые сообщения незнакомым.'],
    ['А чтобы совсем без рук?', 'В «Настройках» есть Автопилот: включи галку, впиши города и сферы через запятую — RazOffer сам будет искать компании по кругу, собирать лидов, ставить горячих в очередь и писать им первым с демо-сайтом,24/7. Меняется интервал поиска: 30 минут — 6 часов.'],
    ['Как подключить ИИ?', 'Настройки → ИИ. Подойдёт любой OpenAI-совместимый сервис (Gemini — кнопка «gemini», OpenAI, DeepSeek, OpenRouter, YandexGPT) или GigaChat от Сбера. Вставь ключ, нажми «Проверить». Без ключа работают шаблоны.'],
    ['Что такое демо-сайт?', 'Одностраничный сайт под конкретную компанию: название, рейтинг, адрес, кнопки «Позвонить» и «Как добраться», примерное меню или услуги. Ссылку можно вставить в сообщение — это сильно повышает шанс ответа.'],
    ['Можно ли рассылать автоматически?', 'Нет, и специально не сделано: массовая автоотправка быстро приводит к бану аккаунта, а рекламные рассылки без согласия нарушают закон. Каждое сообщение отправляешь ты сам одной кнопкой — 10–20 личных сообщений в день дают больше, чем 500 спама.'],
    ['Как выдать доступ другу?', 'Только у админа: «Ключи доступа» → впиши имя и срок → «Создать». Отправь ключ человеку. Его лиды видит только он. Ключ можно отключить в любой момент.'],
  ];
  view(`${head('Помощь', 'Ответы на частые вопросы')}<div class="grid gap-2">${Q.map(([q, a]) => `<details class="card group p-5"><summary class="flex cursor-pointer list-none items-center justify-between text-sm font-semibold">${q}<span class="text-zinc-500 transition group-open:rotate-45">${ic('x', 'rotate-45')}</span></summary><p class="mt-3 text-sm leading-relaxed text-zinc-400">${a}</p></details>`).join('')}</div>`);
}

// ---------- Настройки ----------
const PRESETS = { gemini: ['https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-flash-lite-latest, gemini-3.8-flash'], openai: ['https://api.openai.com/v1', 'gpt-4o-mini'], deepseek: ['https://api.deepseek.com', 'deepseek-chat'], openrouter: ['https://openrouter.ai/api/v1', 'openai/gpt-4o-mini'], yandex: ['https://llm.api.cloud.yandex.net/v1', 'gpt://ВАШ_FOLDER_ID/yandexgpt-lite'] };
async function settings() {
  const s = await api('/api/settings'), a = s.ai || { provider: 'none' }, ui = BG.get(), pl = s.pilot || {};
  view(`${head('Настройки')}
  <div class="grid gap-4 lg:grid-cols-2">
    <form id="aiF" class="card space-y-4 p-5">
      <div class="flex items-center gap-2 text-sm font-semibold">${ic('spark')}ИИ ${tip('Ключ хранится только на твоём сервере. Без ключа сообщения пишутся по шаблонам.')}</div>
      <div><div class="lbl">Сервис</div><select id="aP" class="inp">
        <option value="none">Без ИИ (шаблоны)</option><option value="openai">OpenAI-совместимый (Gemini, OpenAI, DeepSeek, OpenRouter, YandexGPT)</option><option value="gigachat">GigaChat (Сбер)</option></select></div>
      <div id="aOpen" class="space-y-4">
        <div class="flex flex-wrap gap-1.5">${Object.keys(PRESETS).map(k => `<button type="button" class="chip cursor-pointer hover:bg-white/10" onclick="preset('${k}')">${k}</button>`).join('')}</div>
        <div><div class="lbl">Адрес API (Base URL)</div><input id="aU" class="inp" value="${esc(a.baseUrl || '')}" placeholder="https://api.openai.com/v1"></div>
        <div><div class="lbl">Модель ${tip('Можно несколько через запятую: если первая перегружена, возьмётся следующая.')}</div><input id="aM" class="inp" value="${esc(a.model || '')}" placeholder="gpt-4o-mini"></div>
      </div>
      <div id="aGiga" class="space-y-4"><div><div class="lbl">Scope ${tip('Для физлиц — GIGACHAT_API_PERS. Для ИП/компаний — GIGACHAT_API_B2B или CORP.')}</div><input id="aS" class="inp" value="${esc(a.scope || 'GIGACHAT_API_PERS')}"></div></div>
      <div id="aKeyW"><div class="lbl">API-ключ ${tip('Для GigaChat — «Authorization key» из личного кабинета developers.sber.ru.')}</div><input id="aK" class="inp font-mono" value="${esc(a.apiKey || '')}" placeholder="вставь ключ"></div>
      <div><div class="lbl">О тебе и твоём предложении ${tip('ИИ использует это в каждом сообщении. Пиши конкретно: что делаешь, для кого, чем полезно.')}</div>
        <textarea id="aA" class="inp min-h-24" placeholder="Например: делаю сайты и Telegram-ботов для кафе и салонов: онлайн-запись, меню, заявки 24/7. Первый демо-вариант бесплатно.">${esc(a.about || '')}</textarea></div>
      <div class="flex gap-2"><button class="btn-acc">Сохранить</button><button type="button" class="btn" onclick="testAi(this)">Проверить</button></div>
    </form>
    <div class="space-y-4">
      <div class="card space-y-4 p-5">
        <div class="flex items-center gap-2 text-sm font-semibold">${ic('bolt')}Оформление</div>
        <div><div class="lbl">Фон</div><div class="grid grid-cols-3 gap-2">${[['bolts', 'Молнии'], ['stars', 'Звёзды'], ['none', 'Чёрный']].map(([k, v]) => `<button type="button" class="btn ${ui.type === k ? '!border-(--acc) text-(--acc)' : ''}" onclick="setUi({type:'${k}'})">${v}</button>`).join('')}</div></div>
        <div><div class="lbl">Цвет</div><div class="flex flex-wrap gap-2.5">${PALETTE.map(([c, n]) => `<button type="button" title="${n}" onclick="setUi({color:'${c}'})" class="size-9 cursor-pointer rounded-full border-2 transition hover:scale-110 ${ui.color === c ? 'border-white scale-110' : 'border-transparent'}" style="background:${c}"></button>`).join('')}</div></div>
        <div><div class="lbl">Интенсивность</div><input type="range" min="0.3" max="3" step="0.1" value="${ui.power}" class="w-full accent-(--acc)" oninput="setUi({power:+this.value},1)"></div>
      </div>
      <form id="pilotF" class="card space-y-3 p-5">
        <div class="flex items-center gap-2 text-sm font-semibold">${ic('bolt')}Автопилот ${tip('Сам ищет компании: города и запросы по кругу, собирает лидов и ставит горячих в очередь на сообщения. Работает 24/7, пока включён. Пишет ИИ с демо-сайтом.')}</div>
        <label class="flex cursor-pointer items-center gap-2 text-sm text-zinc-300"><input id="pOn" type="checkbox" class="size-4 accent-(--acc)" ${pl.on ? 'checked' : ''}> Включён — дальше всё само</label>
        <div><div class="lbl">Города (через запятую)</div><input id="pCities" class="inp" placeholder="Нижний Новгород, Казань, Москва" value="${esc(pl.cities || '')}"></div>
        <div><div class="lbl">Сферы (через запятую)</div><input id="pQ" class="inp" placeholder="кафе, барбершоп, автосервис" value="${esc(pl.queries || '')}"></div>
        <div class="flex items-end gap-2">
          <div class="flex-1"><div class="lbl">Поиск раз в</div><select id="pEvery" class="inp">${[[30, '30 мин'], [60, '1 час'], [120, '2 часа'], [360, '6 часов']].map(([m, t]) => `<option value="${m}" ${(pl.every || 60) === m ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <button class="btn-acc">Сохранить</button>
        </div>
        <p class="text-xs leading-relaxed text-zinc-500">Схема: ищет города по кругу → собирает лидов → ставит горячих в очередь → ИИ пишет первым и кидает демо. Останавливаешь снятием галочки.</p>
      </form>
      <div id="tgCard" class="card space-y-4 p-5"></div>
      <form id="goalF" class="card space-y-3 p-5"><div class="text-sm font-semibold">Цель сообщений в день</div>
        <div class="flex gap-2"><input id="goal" type="number" min="1" max="200" class="inp" value="${s.goal || 10}"><button class="btn">Сохранить</button></div></form>
      <div class="card p-5"><button class="btn w-full" onclick="logout()">${ic('out')}Выйти</button></div>
    </div>
  </div>`);
  $('#aP').value = a.provider || 'none'; aiVis(); $('#aP').onchange = aiVis;
  $('#aiF').onsubmit = async e => { e.preventDefault(); await api('/api/settings', { method: 'PUT', body: { ai: { provider: $('#aP').value, baseUrl: $('#aU').value.trim(), model: $('#aM').value.trim(), scope: $('#aS').value.trim(), apiKey: $('#aK').value.trim(), about: $('#aA').value.trim() } } }); toast('Сохранено'); };
  tgCard();
  $('#goalF').onsubmit = async e => { e.preventDefault(); await api('/api/settings', { method: 'PUT', body: { goal: +$('#goal').value } }); toast('Сохранено'); };
  $('#pilotF').onsubmit = async e => {
    e.preventDefault();
    const cities = $('#pCities').value.trim(), queries = $('#pQ').value.trim();
    if ($('#pOn').checked && (!cities || !queries)) return toast('Укажи города и сферы — или сними галку', 1);
    await api('/api/settings', { method: 'PUT', body: { pilot: { on: $('#pOn').checked, cities, queries, every: +$('#pEvery').value } } });
    toast($('#pOn').checked ? 'Автопилот включён — дальше всё само' : 'Автопилот выключен');
  };
}
// ---------- Telegram ----------
let TGW = null, tgQrT = null; // куда ушёл код; опрос QR
async function tgQr(b) {
  const apiId = $('#tgId').value.trim(), apiHash = $('#tgHash').value.trim();
  if (!apiId || !apiHash) return toast('Сначала вставь api_id и api_hash', 1);
  b.disabled = true; b.textContent = 'Готовлю QR-код…';
  try { const r = await api('/api/tg/qr', { method: 'POST', body: { apiId, apiHash } }); if (r.state === 'error') throw new Error(r.error); tgCard('qr'); }
  catch (e) { toast(esc(e.message), 1); b.disabled = false; b.textContent = 'Войти по QR-коду'; }
}
async function tgResend(b) { b.disabled = true; try { TGW = await api('/api/tg/resend', { method: 'POST' }); toast('Код отправлен ещё раз'); tgCard('code'); } catch (e) { toast(esc(e.message), 1); b.disabled = false; } }
async function tgCard(step) {
  TG = await api('/api/tg').catch(() => TG);
  const el = $('#tgCard'); if (!el) return;
  const top = `<div class="flex items-center gap-2 text-sm font-semibold">${ic('send', 'text-sky-400')}Telegram ${tip('Сообщения уходят из твоего аккаунта прямо с сайта, ответы приходят в карточку лида. Сессия хранится только на твоём сервере.')}</div>`;
  if (TG.connected) {
    el.innerHTML = `${top}
      <div class="flex items-center gap-3 rounded-xl bg-white/5 p-3"><div class="flex size-10 items-center justify-center rounded-full bg-sky-500/15 text-sky-300">${ic('send')}</div>
        <div class="min-w-0"><div class="truncate text-sm font-medium">${esc(TG.me?.name || 'Аккаунт')}</div><div class="truncate text-xs text-zinc-400">${TG.me?.username ? '@' + esc(TG.me.username) + ' · ' : ''}подключён</div></div></div>
      <div><div class="lbl">Новых чатов в день: <b class="text-zinc-200">${TG.newToday}</b> из <b class="text-zinc-200">${TG.limit}</b> ${tip('Защита от спам-блока. Новым считается чат с компанией, которой ты ещё не писал. Переписка с теми, кому уже писал, не ограничена.')}</div>
        <div class="flex gap-2"><input id="tgLim" type="number" min="1" max="50" class="inp" value="${TG.limit}"><button class="btn" onclick="tgLimit()">Сохранить</button></div></div>
      <button class="btn w-full text-red-300" onclick="tgOut()">${ic('out')}Отключить Telegram</button>`;
    return;
  }
  if (step === 'qr') {
    el.innerHTML = `${top}
      <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div class="shrink-0 rounded-2xl bg-white p-2"><img id="tgQrImg" class="size-48" alt="QR"></div>
        <ol class="list-decimal space-y-1.5 pl-4 text-sm leading-relaxed text-zinc-300">
          <li>Открой Telegram на <b>телефоне</b></li><li>Настройки → <b>Устройства</b> → <b>Подключить устройство</b></li><li>Наведи камеру на этот QR-код</li>
          <li class="text-xs text-zinc-500">Код обновляется сам каждые 30 секунд. Открой эту страницу на компьютере — с того же телефона отсканировать не получится.</li></ol></div>
      <p id="tgQrErr" class="text-sm text-red-300"></p>
      <button class="text-xs text-zinc-500 underline" onclick="clearInterval(tgQrT);tgCard()">Отмена</button>`;
    const tick = async () => {
      const r = await api('/api/tg/qr').catch(() => null); if (!r || !$('#tgQrImg')) return clearInterval(tgQrT);
      if (r.qr && $('#tgQrImg').src !== r.qr) $('#tgQrImg').src = r.qr;
      if (r.state === 'done') { clearInterval(tgQrT); toast('Telegram подключён'); tgCard(); }
      else if (r.state === 'password') { clearInterval(tgQrT); tgCard('pw'); }
      else if (r.state === 'error' || r.state === 'none') { clearInterval(tgQrT); $('#tgQrErr').textContent = r.error || 'QR-код устарел. Нажми «Отмена» и попробуй снова.'; }
    };
    clearInterval(tgQrT); tick(); tgQrT = setInterval(tick, 2000); return;
  }
  if (step === 'code' || step === 'pw') {
    el.innerHTML = `${top}
      <p class="text-sm text-zinc-300">${step === 'code' ? esc(TGW?.where || 'Код отправлен. Проверь чат «Telegram» в приложении и SMS.') : 'На аккаунте включён облачный пароль (двухэтапная проверка). Введи его.'}</p>
      <form id="tgF2" class="flex gap-2"><input id="tgV" class="inp font-mono" ${step === 'pw' ? 'type="password"' : 'inputmode="numeric"'} placeholder="${step === 'code' ? 'Код' : 'Облачный пароль'}" autocomplete="off"><button class="btn-acc">Войти</button></form>
      <div class="flex flex-wrap gap-x-4 gap-y-2 text-xs">${step === 'code' ? '<button class="text-(--acc) underline" onclick="tgResend(this)">Не пришёл? Отправить другим способом</button>' : ''}<button class="text-zinc-500 underline" onclick="tgCard()">Начать заново</button></div>`;
    $('#tgF2').onsubmit = async e => {
      e.preventDefault(); const b = e.submitter; b.disabled = true;
      try { const r = await api('/api/tg/' + (step === 'code' ? 'code' : 'password'), { method: 'POST', body: step === 'code' ? { code: $('#tgV').value } : { password: $('#tgV').value } });
        if (r.needPassword) return tgCard('pw'); toast('Telegram подключён'); tgCard(); }
      catch (err) { toast(esc(err.message), 1); b.disabled = false; }
    };
    $('#tgV').focus(); return;
  }
  el.innerHTML = `${top}
    <ol class="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-zinc-400">
      <li>Открой <a class="text-(--acc) underline" href="https://my.telegram.org" target="_blank">my.telegram.org</a> и войди по номеру</li>
      <li>«API development tools» → App title и Short name любые (например RazOffer) → «Create application»</li>
      <li>Скопируй сюда <b>App api_id</b> и <b>App api_hash</b></li></ol>
    <form id="tgF" class="space-y-3">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]"><div><div class="lbl">api_id</div><input id="tgId" class="inp font-mono" inputmode="numeric" placeholder="1234567"></div>
        <div><div class="lbl">api_hash</div><input id="tgHash" class="inp font-mono" placeholder="0123456789abcdef…" autocomplete="off"></div></div>
      <button type="button" class="btn-acc w-full" onclick="tgQr(this)">Войти по QR-коду</button>
      <details class="group"><summary class="cursor-pointer list-none text-xs text-zinc-500 underline">или войти по номеру и коду</summary>
        <div class="mt-3 space-y-3"><div><div class="lbl">Номер телефона ${tip('Лучше отдельный рабочий номер: если Telegram ограничит аккаунт за спам, основной не пострадает.')}</div><input id="tgPh" class="inp" type="tel" placeholder="+79991234567"></div>
        <button class="btn w-full">Получить код</button></div></details></form>`;
  $('#tgF').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter; b.disabled = true; b.textContent = 'Отправляю код…';
    try { TGW = await api('/api/tg/start', { method: 'POST', body: { apiId: $('#tgId').value.trim(), apiHash: $('#tgHash').value.trim(), phone: $('#tgPh').value } }); tgCard('code'); }
    catch (err) { toast(esc(err.message), 1); b.disabled = false; b.textContent = 'Получить код'; }
  };
}
async function tgLimit() { await api('/api/tg/limit', { method: 'POST', body: { limit: +$('#tgLim').value } }); toast('Сохранено'); tgCard(); }
async function tgOut() { if (!confirm('Отключить Telegram от RazOffer? Сессия будет удалена.')) return; await api('/api/tg/logout', { method: 'POST' }); TG = { connected: false }; tgCard(); }
function aiVis() { const p = $('#aP').value; $('#aOpen').classList.toggle('hidden', p !== 'openai'); $('#aGiga').classList.toggle('hidden', p !== 'gigachat'); $('#aKeyW').classList.toggle('hidden', p === 'none'); }
function preset(k) { $('#aU').value = PRESETS[k][0]; $('#aM').value = PRESETS[k][1]; $('#aP').value = 'openai'; $('#aP').dispatchEvent(new Event('change')); }
async function testAi(b) { b.disabled = true; $('#aiF').requestSubmit(); await new Promise(r => setTimeout(r, 400)); try { const r = await api('/api/settings/test-ai', { method: 'POST' }); toast('ИИ отвечает: ' + esc(r.text)); } catch (e) { toast(esc(e.message), 1); } b.disabled = false; }
function setUi(c, quiet) { BG.set(c); localStorage.rz_ui = JSON.stringify(BG.get()); if (!quiet) settings(); }

// ---------- Ключи ----------
async function keys() {
  const K = await api('/api/keys');
  view(`${head('Ключи доступа', 'Выдавай доступ к RazOffer. У каждого ключа свои лиды')}
  <form id="kf" class="card mb-4 grid grid-cols-1 gap-3 p-5 md:grid-cols-[1fr_200px_auto] md:items-end">
    <div><div class="lbl">Кому</div><input id="kn" class="inp" placeholder="Имя или ник"></div>
    <div><div class="lbl">Срок</div><select id="kd" class="inp"><option value="7">7 дней</option><option value="30" selected>30 дней</option><option value="90">90 дней</option><option value="365">1 год</option><option value="0">Бессрочно</option></select></div>
    <button class="btn-acc h-[42px]">${ic('key')}Создать ключ</button></form>
  <div class="card overflow-x-auto"><table class="tbl w-full min-w-[640px]"><thead><tr><th>Кто</th><th>Ключ</th><th>Срок</th><th>Лидов</th><th></th></tr></thead>
  <tbody>${K.map(k => { const exp = k.expires && k.expires < Date.now(); return `<tr class="border-b border-white/5 last:border-0">
    <td class="p-3"><div class="font-medium">${esc(k.name)}</div><div class="text-xs text-zinc-500">${k.role === 'admin' ? 'админ' : k.lastLogin ? 'заходил ' + date(k.lastLogin) : 'ещё не входил'}</div></td>
    <td class="p-3"><button class="flex cursor-pointer items-center gap-2 font-mono text-xs text-zinc-300 hover:text-white" onclick="copy('${k.key}')">${k.key}${ic('copy', 'size-3.5')}</button></td>
    <td class="p-3 text-xs ${!k.active || exp ? 'text-red-300' : 'text-zinc-400'}">${!k.active ? 'отключён' : exp ? 'истёк' : k.expires ? 'до ' + new Date(k.expires).toLocaleDateString('ru') : 'бессрочно'}</td>
    <td class="p-3 text-zinc-400">${k.leads}</td>
    <td class="p-3 text-right">${k.role === 'admin' ? '' : `<div class="flex justify-end gap-1.5"><button class="btn !py-1.5 text-xs" onclick="keyPatch(${k.id},{days:30})">+30 дн.</button><button class="btn !py-1.5 text-xs" onclick="keyPatch(${k.id},{active:${!k.active}})">${k.active ? 'Отключить' : 'Включить'}</button><button class="btn !px-2 !py-1.5 text-red-300" onclick="keyDel(${k.id})">${ic('trash', 'size-4')}</button></div>`}</td></tr>`; }).join('')}</tbody></table></div>`);
  $('#kf').onsubmit = async e => { e.preventDefault(); const k = await api('/api/keys', { method: 'POST', body: { name: $('#kn').value, days: +$('#kd').value } }); copy(k.key); keys(); };
}
async function keyPatch(id, b) { await api('/api/keys/' + id, { method: 'PATCH', body: b }); keys(); }
async function keyDel(id) { if (confirm('Удалить ключ и закрыть доступ?')) { await api('/api/keys/' + id, { method: 'DELETE' }); keys(); } }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot();
