// ИИ: любой OpenAI-совместимый API (OpenAI, DeepSeek, OpenRouter, YandexGPT) или GigaChat
const https = require('https');
const crypto = require('crypto');

let giga = { token: null, exp: 0 };

function httpsJson(url, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    // У GigaChat сертификат Минцифры, которого нет в стандартной базе — отключаем проверку только для него
    const req = https.request({ hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method, headers, rejectUnauthorized: false, timeout: 60000 }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { const j = JSON.parse(d); res.statusCode >= 400 ? reject(new Error(j.message || d)) : resolve(j); } catch { reject(new Error(d.slice(0, 200))); } });
    });
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('Таймаут ИИ')));
    if (body) req.write(body); req.end();
  });
}

async function gigaToken(key, scope) {
  if (giga.token && Date.now() < giga.exp - 60000) return giga.token;
  const j = await httpsJson('https://ngw.devices.sberbank.ru:9443/api/v2/oauth', {
    headers: { Authorization: 'Basic ' + key, RqUID: crypto.randomUUID(), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: 'scope=' + (scope || 'GIGACHAT_API_PERS'),
  });
  giga = { token: j.access_token, exp: j.expires_at };
  return giga.token;
}

// Модель можно указать списком через запятую: при перегрузке/недоступности берётся следующая
async function chat(cfg, messages) {
  if (!cfg || cfg.provider === 'none' || !cfg.apiKey) return null;
  const list = String(cfg.model || '').split(',').map(x => x.trim().replace(/^models\//, '')).filter(Boolean);
  if (list.length > 1) {
    let err;
    for (const m of list) {
      try { return await chat1({ ...cfg, model: m }, messages, 1); }
      catch (e) { err = e; if (!/ответил (404|429|500|502|503)|пустой ответ/.test(e.message)) throw e; }
    }
    throw err;
  }
  return chat1({ ...cfg, model: list[0] || cfg.model }, messages);
}

async function chat1(cfg, messages, tries = 3) {
  if (cfg.provider === 'gigachat') {
    const t = await gigaToken(cfg.apiKey, cfg.scope);
    const body = JSON.stringify({ model: cfg.model || 'GigaChat', messages, temperature: 0.8 });
    const j = await httpsJson('https://gigachat.devices.sberbank.ru/api/v1/chat/completions', { headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body });
    return j.choices[0].message.content.trim();
  }
  let r;
  for (let i = 0; i < tries; i++) {
    r = await fetch((cfg.baseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cfg.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.model || 'gpt-4o-mini', messages, temperature: 0.8 }),
    signal: AbortSignal.timeout(60000),
  });
    if (![429, 500, 502, 503].includes(r.status) || i === tries - 1) break;
    await new Promise(z => setTimeout(z, 3000 * (i + 1)));
  }
  const raw = await r.text();
  let j = {}; try { j = JSON.parse(raw); } catch {}
  if (Array.isArray(j)) j = j[0] || {};
  if (!r.ok) {
    const m = j.error?.message || raw.slice(0, 200).replace(/<[^>]+>/g, ' ').trim();
    const hint = r.status === 404 ? ' (проверь адрес API и название модели)' : r.status === 401 || r.status === 403 ? ' (ключ неверный или без доступа)' : r.status === 429 ? ' (лимит запросов, подожди минуту)' : r.status === 503 ? ' (сервис ИИ перегружен, попробуй позже или другую модель)' : '';
    throw new Error('ИИ ответил ' + r.status + hint + (m ? ': ' + m : ''));
  }
  const t = j.choices?.[0]?.message?.content;
  if (!t) throw new Error('ИИ вернул пустой ответ' + (raw ? ': ' + raw.slice(0, 200) : '') + '. Проверь модель.');
  return t.trim();
}

const SITE = { none: 'своего сайта нет', template: 'вместо сайта только страница в сервисе (Taplink, YCLIENTS и т.п.)', dead: 'сайт не открывается', own: 'есть свой сайт' };

function leadInfo(l) {
  return [
    `Компания: ${l.name}`, `Город: ${l.cityName || l.city}`, `Сфера: ${(l.rubrics || []).join(', ')}`,
    `Адрес: ${l.address}`, `Рейтинг 2ГИС: ${l.rating || 'нет'} (${l.reviews} отзывов)`,
    `Сайт: ${SITE[l.siteStatus === 'dead' ? 'dead' : l.siteType]}`, l.owner ? `Владелец: ${l.owner}` : '',
    l.demoUrl ? `Готов бесплатный демо-сайт: ${l.demoUrl}` : '',
  ].filter(Boolean).join('\n');
}

const RULES = `Пиши по-русски, на «вы», живо и коротко: 2–4 предложения, без канцелярита и восклицательных знаков подряд.
Первое сообщение начинай с «Здравствуйте!». Не начинай с «Я делаю сайты/ботов». Дальше — конкретика про их бизнес.
Не выдумывай факты, которых нет в данных. Если в данных нет ссылки на готовое демо — НЕ пиши, что демо уже сделано, а предложи сделать его бесплатно. Если ссылка есть — вставь её прямо в текст.
Вы уже переписываетесь в мессенджере: не спрашивай «скинуть ли ссылку в мессенджер». Адрес упоминай только как «ваш автосервис/кафе на …», не прицепляй его к слову «сайт».
Если сайт не открывается — скажи мягко («у меня не открылся»), без давления.
Закончи одним простым вопросом. Без подписи, смайликов не больше одного.`;

async function message(cfg, lead, mode, history) {
  const about = cfg?.about || 'Делаю сайты и Telegram-ботов для малого бизнеса: запись, меню, заявки.';
  const hist = (history || []).map(m => (m.dir === 'out' ? 'Я: ' : 'Они: ') + m.text).join('\n');
  const task = {
    first: 'Напиши первое сообщение этой компании.',
    followup: 'Они не ответили на прошлое сообщение. Напиши короткое ненавязчивое напоминание, с новым поводом, не повторяя прошлое.',
    reply: 'Напиши ответ на их последнее сообщение, мягко веди к созвону или показу демо.',
  }[mode] || 'Напиши первое сообщение.';
  const ai = await chat(cfg, [
    { role: 'system', content: `Ты помогаешь фрилансеру находить клиентов. О нём: ${about}\n${RULES}` },
    { role: 'user', content: `${leadInfo(lead)}\n\nПереписка:\n${hist || '(пока пусто)'}\n\nЗадача: ${task}\nВерни только текст сообщения.` },
  ]);
  return ai || template(lead, mode);
}

function template(l, mode) {
  const nr = n => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? 'отзыв' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'отзыва' : 'отзывов'; };
  const praise = l.reviews >= 10 ? (l.rating ? `у вас рейтинг ${String(l.rating).replace('.', ',')} и ${l.reviews} ${nr(l.reviews)} в 2ГИС — видно, что вас любят` : `у вас ${l.reviews} ${nr(l.reviews)} в 2ГИС — видно, что вас любят`) : 'нашёл вас в 2ГИС';
  if (mode === 'followup') return `Здравствуйте ещё раз! Не хочу надоедать — просто уточню, удобно ли вам посмотреть${l.demoUrl ? ' демо: ' + l.demoUrl : ' пример, который я подготовил'}? Это бесплатно и ни к чему не обязывает.`;
  if (mode === 'reply') return 'Спасибо, что ответили! Могу показать, как это будет выглядеть именно у вас — займёт 10 минут. Когда вам удобно созвониться?';
  const site = {
    none: 'Заметил, что своего сайта у вас нет — а клиенты часто ищут меню, цены и запись именно там.',
    template: 'Заметил, что вместо сайта у вас страница в сервисе — она мало что рассказывает о вас и плохо находится в поиске.',
    dead: 'Попробовал открыть ваш сайт — он сейчас не работает, клиенты могут уходить к соседям.',
    own: 'Посмотрел ваш сайт и есть пара идей, как получать с него больше заявок.',
  }[l.siteStatus === 'dead' ? 'dead' : l.siteType];
  return `Здравствуйте! Пишу по поводу «${l.name}»: ${praise}. ${site} ${l.demoUrl ? 'Набросал для вас бесплатный демо-вариант: ' + l.demoUrl + ' —' : 'Могу бесплатно набросать демо-вариант под вас —'} как вам идея?`;
}

async function demoMenu(cfg, lead, niche) {
  const isFood = typeof niche === 'object' && niche ? (niche.key === 'food' || niche.key === 'bar') : !!niche;
  const label = (typeof niche === 'object' && niche?.label) || '';
  const where = [lead.cityName || lead.city, lead.address].filter(Boolean).join(', ');
  const ask = isFood
    ? `Составь правдоподобное демо-меню для заведения «${lead.name}»${label ? ` (ниша: ${label})` : ''} (${(lead.rubrics || []).join(', ')}, ${where}). 3 раздела по 3–4 позиции, кухня и цены должны соответствовать городу и формату заведения, цены в рублях.`
    : `Составь правдоподобный список услуг для «${lead.name}»${label ? ` (ниша: ${label})` : ''} (${(lead.rubrics || []).join(', ')}, ${where}). 2–3 раздела по 3–4 услуги с описанием, цены в рублях «от», характерные для этой ниши и города.`;
  const txt = await chat(cfg, [{ role: 'user', content: ask + '\nОтвет строго JSON без пояснений: {"tagline":"короткий живой слоган на русском","sections":[{"title":"","items":[{"name":"","desc":"","price":""}]}]}' }]);
  if (!txt) return null;
  return JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim());
}

module.exports = { chat, message, demoMenu, template };
