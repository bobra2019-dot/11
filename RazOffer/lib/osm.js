// Второй источник лидов — OpenStreetMap (Nominatim + Overpass API): без ключей и регистрации.
// Данные бережём в кэш: город геокодируется один раз, список по запросу живёт час.
const CITIES = require('./cities');
const UA = 'RazOffer/1.1 (lead finder; contact: server admin)';

const cityName = slug => (CITIES.find(c => c[0] === slug) || [slug, slug])[1];
const normQ = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME = re => `["name"~"${re}",i]`;

const geoCache = new Map();  // имя города -> { bbox: [south, west, north, east] }
const listCache = new Map(); // city|query -> { items, at }
const elCache = new Map();   // gisId -> { tags, lat, lon }

// Сфера → теги OSM. Дополнительно всегда ищем по названию («Кафе У Тёти» и т.п.)
const RULES = [
  [/барбер|стрижк|парикмах/, ['["shop"~"^(hairdresser|beauty)$"]']],
  [/маникюр|педикюр|ногтев/, ['["shop"="beauty"]']],
  [/салон красоты/, ['["shop"="beauty"]']],
  [/кафе|кофейн|кофе |^кофе$|закусочн/, ['["amenity"~"^(cafe|fast_food)$"]']],
  [/ресторан/, ['["amenity"="restaurant"]']],
  [/^бар$|^бар |паб/, ['["amenity"~"^(bar|pub)$"]']],
  [/пекарн|булочн|выпечк|кондитер/, ['["shop"~"^(bakery|confectionery)$"]']],
  [/автосервис|автомастер|ремонт автомобил|ремонт машин/, ['["craft"~"^(car_repair|vehicle_repair)$"]', '["amenity"="car_repair"]']],
  [/автомойк|мойка авто|детейлинг/, ['["craft"="car_wash"]', '["shop"="car_wash"]']],
  [/шиномонтаж|шины/, ['["shop"="tyres"]']],
  [/стоматолог|зубн/, ['["healthcare"="dentist"]']],
  [/ветеринар|ветклиник/, ['["healthcare"="veterinary"]', '["amenity"="veterinary"]']],
  [/груминг|стрижка собак/, ['["shop"="pet_grooming"]', NAME('груминг')]],
  [/фитнес|тренаж|йога/, ['["leisure"~"^(fitness_centre|sports_centre)$"]']],
  [/танц/, [NAME('танц')]],
  [/детский центр|развивающ/, [NAME('детск|развивающ')]],
  [/фотостуди|фотоателье/, ['["shop"="photo"]', NAME('фотостуди|фотоателье')]],
  [/клининг|уборка/, ['["shop"="cleaning"]', NAME('клининг|уборк')]],
  [/ремонт телефонов|ремонт смартфон|сервисный центр/, ['["shop"~"^(phone|mobile_phone)$"]', '["craft"~"^(electronics_repair|telecom)$"]', NAME('ремонт телефонов|сервисн')]],
  [/цветы|флорист/, ['["shop"="florist"]']],
  [/тату/, ['["shop"="tattoo"]', '["craft"="tattoo"]']],
  [/пицц/, [NAME('пицц')]],
];

function clausesFor(query) {
  const q = normQ(query);
  const out = [];
  for (const [re, cls] of RULES) if (re.test(q)) out.push(...cls);
  if (q.length >= 3) out.push(NAME(escapeRe(q)));
  if (!out.length) out.push(NAME(escapeRe(q) || 'а')); // короткий запрос без правил — ищем по названию
  return [...new Set(out)];
}

async function geocode(city) {
  const nm = cityName(city);
  if (geoCache.has(nm)) return geoCache.get(nm);
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ru&q=${encodeURIComponent(nm + ', Россия')}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error('Nominatim ответил ' + r.status);
  const j = await r.json();
  if (!j?.length) throw new Error('Город не найден в OpenStreetMap: ' + nm);
  const bb = j[0].boundingbox.map(Number); // [south, north, west, east]
  const g = { bbox: [bb[0], bb[2], bb[1], bb[3]] }; // south, west, north, east
  geoCache.set(nm, g);
  return g;
}

async function overpass(ql) {
  let err;
  for (const url of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(ql), signal: AbortSignal.timeout(90000),
      });
      if (!r.ok) throw new Error('Overpass ответил ' + r.status);
      const j = await r.json();
      return j.elements || [];
    } catch (e) { err = e; }
  }
  throw new Error('Не удалось получить данные OpenStreetMap: ' + (err?.message || ''));
}

const RUB = {
  cafe: 'Кафе', fast_food: 'Фастфуд', restaurant: 'Ресторан', bar: 'Бар', pub: 'Паб', biergarten: 'Пивной сад',
  hairdresser: 'Парикмахерская', beauty: 'Салон красоты', bakery: 'Пекарня', confectionery: 'Кондитерская',
  car_repair: 'Автосервис', vehicle_repair: 'Автосервис', car_wash: 'Автомойка', tyres: 'Шиномонтаж',
  dentist: 'Стоматология', veterinary: 'Ветклиника', pet_grooming: 'Груминг',
  fitness_centre: 'Фитнес', sports_centre: 'Спортзал', photo: 'Фотоателье', cleaning: 'Клининг',
  florist: 'Цветы', tattoo: 'Тату', pharmacy: 'Аптека', supermarket: 'Магазин', convenience: 'Магазин',
  furniture: 'Мебель', electronics: 'Электроника', dry_cleaning: 'Химчистка', tailor: 'Ателье',
  driving_school: 'Автошкола', language_school: 'Языковая школа', music_school: 'Музыкальная школа',
};
function rubrics(t) {
  const out = [];
  for (const k of ['amenity', 'shop', 'craft', 'leisure', 'healthcare', 'office']) {
    const v = t[k]; if (!v) continue;
    out.push(RUB[v] || `${k}=${v}`);
  }
  if (!out.length) out.push('Организация');
  return [...new Set(out)].slice(0, 4);
}
function addr(t) {
  return t['addr:full'] || [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ') || '';
}
function contacts(t) {
  const c = { phones: [], emails: [], tg: [], wa: [], vk: [], ig: [], other: [], sites: [] };
  const push = (k, v) => { for (const x of String(v || '').split(/[;,]/).map(s => s.trim()).filter(Boolean)) if (!c[k].includes(x)) c[k].push(x); };
  push('phones', t.phone || t['contact:phone']);
  push('emails', t.email || t['contact:email']);
  push('sites', t.website || t['contact:website'] || t.url);
  const soc = (key, bucket, base) => {
    const v = t[key]; if (!v) return;
    push(bucket, /^https?:/i.test(v) ? v : base + v.replace(/^@/, ''));
  };
  soc('contact:telegram', 'tg', 'https://t.me/');
  soc('telegram', 'tg', 'https://t.me/');
  soc('contact:whatsapp', 'wa', 'https://wa.me/');
  soc('whatsapp', 'wa', 'https://wa.me/');
  soc('contact:vkontakte', 'vk', 'https://vk.com/');
  soc('contact:vk', 'vk', 'https://vk.com/');
  soc('contact:instagram', 'ig', 'https://instagram.com/');
  soc('instagram', 'ig', 'https://instagram.com/');
  return c;
}
function base(gisId, t, lat, lon) {
  return { gisId, name: t.name, address: addr(t), lat, lon, rubrics: rubrics(t), rating: 0, reviews: 0, branches: 1 };
}

async function searchPage(city, query, page) {
  const key = city + '|' + normQ(query);
  let c = listCache.get(key);
  if (!c || Date.now() - c.at > 60 * 60e3) {
    const g = await geocode(city);
    const unions = clausesFor(query).map(cl => `  nwr${cl}(${g.bbox.join(',')});`).join('\n');
    const els = await overpass(`[out:json][timeout:60];\n(\n${unions}\n);\nout tags center;`);
    const items = [];
    for (const e of els) {
      const t = e.tags || {};
      if (!t.name || items.length >= 800) continue;
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (lat == null || lon == null) continue;
      const gisId = `osm_${e.type}_${e.id}`;
      elCache.set(gisId, { t, lat, lon });
      items.push(base(gisId, t, lat, lon));
    }
    c = { items, at: Date.now() };
    listCache.set(key, c);
    if (listCache.size > 30) for (const [k, v] of listCache) if (Date.now() - v.at > 60 * 60e3) listCache.delete(k);
  }
  const pages = Math.max(1, Math.ceil(c.items.length / 12));
  return { items: c.items.slice((page - 1) * 12, page * 12), pages, total: c.items.length };
}

async function firm(city, gisId) {
  const e = elCache.get(gisId);
  if (!e) throw new Error('Данные OSM не загружены — перезапусти задачу');
  return { ...base(gisId, e.t, e.lat, e.lon), contacts: contacts(e.t) };
}

module.exports = { searchPage, firm };
