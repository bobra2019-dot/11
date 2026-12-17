// Проверка сайта и поиск соцсетей/почты на нём
async function checkSite(url) {
  const u = /^https?:/.test(url) ? url : 'http://' + url;
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
    // 401/403/429 — сайт жив, просто не пускает роботов или иностранные IP
    if ([401, 403, 429, 451].includes(r.status)) return { status: 'ok', found: {} };
    if (!r.ok) return { status: 'dead' };
    const html = (await r.text()).slice(0, 400000);
    const pick = re => [...new Set([...html.matchAll(re)].map(m => m[0].replace(/["'<>\s].*$/, '')))].slice(0, 3);
    return {
      status: 'ok',
      found: {
        tg: pick(/https?:\/\/t\.me\/[A-Za-z0-9_+]{3,}/g),
        wa: pick(/https?:\/\/(wa\.me|api\.whatsapp\.com\/send)[^"'\s<]*/g),
        vk: pick(/https?:\/\/vk\.com\/[A-Za-z0-9_.]{2,}/g),
        ig: pick(/https?:\/\/(www\.)?instagram\.com\/[A-Za-z0-9_.]{2,}/g),
        emails: [...new Set([...html.matchAll(/mailto:([^"'?\s<>]+)/g)].map(m => m[1]))].slice(0, 3),
      },
    };
  } catch { return { status: 'dead' }; }
}

// ИИ подсказывает ссылки на официальные страницы компании, мы проверяем каждую
// и оставляем только живые. chat — функция вида messages => ai.chat(cfg, messages).
async function aiFind(chat, l) {
  const prompt = [
    `Название: ${l.name}`, `Город: ${l.cityName || l.city}`, `Адрес: ${l.address}`,
    `Сфера: ${(l.rubrics || []).join(', ')}`,
  ].join('\n');
  const txt = await chat([
    { role: 'system', content: 'Ты ищешь официальные страницы компаний. Отвечай только валидным JSON, без пояснений и без markdown.' },
    { role: 'user', content: `${prompt}\n\nВерни JSON вида {"urls":["https://vk.com/...","https://t.me/..."]} — до 4 ссылок на официальный сайт, VK, Telegram или Instagram именно этого бизнеса. Вставляй только страницы, в существовании которых ты уверен и которые принадлежат этой компании. Не придумывай: при сомнении верни {"urls":[]}.` },
  ]);
  if (!txt) return {};
  let urls = [];
  try { urls = JSON.parse(String(txt).replace(/```json|```/g, '').trim()).urls || []; } catch { return {}; }
  const out = {};
  for (const raw of urls.slice(0, 4)) {
    const u = String(raw).trim();
    if (!/^https?:\/\//i.test(u)) continue;
    let h = '';
    try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { continue; }
    const c = await checkSite(u);
    if (c.status !== 'ok') continue; // мёртвые и несуществующие отбрасываем
    const bucket = /(^|\.)t\.me$/.test(h) ? 'tg' : /(^|\.)wa\.me$/.test(h) ? 'wa'
      : /(^|\.)vk\.(com|ru)$/.test(h) ? 'vk' : /(^|\.)instagram\.com$/.test(h) ? 'ig'
      : /(^|\.)youtube\.com$|(^|\.)tiktok\.com$|(^|\.)dzen\.ru$|(^|\.)avito\.ru$/.test(h) ? 'other' : 'sites';
    (out[bucket] ||= []).push(u);
    if (bucket === 'sites' && c.found) for (const k of Object.keys(c.found)) for (const v of c.found[k]) (out[k] ||= []).push(v);
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])];
  return out;
}

module.exports = { checkSite, aiFind };
