// Сбор компаний из веб-версии 2ГИС: страница поиска -> карточки фирм
const UA = 'Mozilla/5.0';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru' }, redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (r.status >= 300 && r.status < 400) throw new Error('2ГИС перенаправил запрос: ' + r.headers.get('location'));
  if (!r.ok) throw new Error('2ГИС ответил ' + r.status);
  return r.text();
}

// initialState лежит в странице как JS-строка в одинарных кавычках — разбираем без eval
function unquote(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '\\') {
      const n = raw[++i];
      if (n === "'") out += "'";
      else if (n === '"') out += '\\"';
      else if (n === 'x') { out += '\\u00' + raw.substr(i + 1, 2); i += 2; }
      else out += '\\' + n;
    } else if (c === '"') out += '\\"';
    else out += c;
  }
  return JSON.parse('"' + out + '"');
}
function state(html) {
  const t = "initialState = JSON.parse('";
  const i = html.indexOf(t);
  if (i < 0) throw new Error('2ГИС изменил страницу — данные не найдены');
  const e = html.indexOf("')", i + t.length);
  return JSON.parse(unquote(html.slice(i + t.length, e)));
}

function base(p) {
  return {
    gisId: String(p.id).split('_')[0],
    name: p.name,
    address: p.address_name || '',
    lat: p.point?.lat, lon: p.point?.lon,
    rubrics: (p.rubrics || []).map(r => r.name),
    rating: p.reviews?.general_rating || 0,
    reviews: p.reviews?.general_review_count || 0,
    branches: p.org?.branch_count || 1,
  };
}

async function searchPage(city, query, page) {
  const url = `https://2gis.ru/${city}/search/${encodeURIComponent(query)}${page > 1 ? '/page/' + page : ''}`;
  const S = state(await get(url));
  const items = Object.values(S.data?.entity?.profile || {}).map(x => x.data).filter(p => p && p.type === 'branch').map(base);
  const meta = Object.values(S.data?.search?.profile || {})[0]?.data || {};
  return { items, pages: meta.pages || 1, total: meta.total || items.length };
}

async function firm(city, gisId) {
  const S = state(await get(`https://2gis.ru/${city}/firm/${gisId}`));
  const p = Object.values(S.data?.entity?.profile || {}).map(x => x.data).find(x => x && String(x.id).startsWith(gisId));
  if (!p) throw new Error('Карточка не найдена');
  const c = { phones: [], emails: [], tg: [], wa: [], vk: [], ig: [], other: [], sites: [] };
  for (const g of p.contact_groups || []) for (const x of g.contacts || []) {
    const v = x.url || x.value || x.text;
    const map = { phone: 'phones', email: 'emails', telegram: 'tg', whatsapp: 'wa', vkontakte: 'vk', instagram: 'ig', website: 'sites' };
    const key = map[x.type] || 'other';
    let val = x.type === 'phone' ? x.value : x.type === 'website' ? (x.url || x.print_text || x.text) : v;
    if (x.type === 'whatsapp' && val) val = val.split('?')[0];
    if (key === 'other' && !/^https?:/.test(v || '')) continue;
    if (val && !c[key].includes(val)) c[key].push(val);
  }
  return { ...base(p), contacts: c };
}

module.exports = { searchPage, firm, sleep };
