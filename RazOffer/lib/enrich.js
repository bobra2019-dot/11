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
module.exports = { checkSite };
