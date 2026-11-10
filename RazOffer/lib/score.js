// Тип сайта и приоритет лида
const HOSTS = /(^|\.)(taplink\.(cc|ws|ru|at)|tap\.link|yclients\.com|n\d+\.yclients\.com|booksy\.com|dikidi\.(net|ru|app)|vk\.com|vk\.ru|vk\.link|instagram\.com|t\.me|telegram\.me|wa\.me|whatsapp\.com|ok\.ru|2gis\.ru|2gis\.com|flamp\.ru|zoon\.ru|restoclub\.ru|tilda\.ws|wixsite\.com|ucoz\.(ru|net)|narod\.ru|business\.site|clients\.site|mssg\.me|linktr\.ee|hipolink\.(me|net)|sites\.google\.com|nethouse\.ru|mya5\.ru|avito\.ru|youtube\.com|tiktok\.com|dzen\.ru)$/i;
const PATHS = /(yandex\.(ru|com)\/(maps|profile|sprav))/i;
const TEMPLATE = { test: s => { const u = String(s || '').trim(); if (PATHS.test(u)) return true; let h = ''; try { h = new URL(/^https?:\/\//i.test(u) ? u : 'http://' + u).hostname.replace(/^www\./, ''); } catch { return false; } return HOSTS.test(h); } };

function siteType(sites) {
  if (!sites || !sites.length) return 'none';
  return sites.every(s => TEMPLATE.test(s)) ? 'template' : 'own';
}

function score(l) {
  let s = 0; const why = [];
  const t = l.siteStatus === 'dead' ? 'dead' : l.siteType;
  if (t === 'none') { s += 40; why.push('нет сайта'); }
  if (t === 'template') { s += 25; why.push('только шаблон/страница в сервисе'); }
  if (t === 'dead') { s += 30; why.push('сайт не открывается'); }
  if (t === 'own') { s -= 30; why.push('есть свой сайт'); }
  if (l.reviews >= 50) { s += 15; why.push('живой бизнес, много отзывов'); }
  else if (l.reviews >= 10) { s += 8; why.push('есть отзывы'); }
  const c = l.contacts || {};
  if (c.tg?.length || c.wa?.length) { s += 10; why.push('есть мессенджер'); }
  if (!c.phones?.length && !c.tg?.length && !c.wa?.length && !c.vk?.length) { s -= 20; why.push('нет контактов'); }
  if (l.rating >= 4.5) { s += 5; why.push('высокий рейтинг'); }
  if (l.branches > 3) { s -= 20; why.push('сеть из ' + l.branches + ' филиалов'); }
  const priority = s >= 45 ? 'hot' : s >= 20 ? 'warm' : 'low';
  return { score: s, priority, why };
}

const FOOD = /(кафе|ресторан|кофейн|бар|пицц|суши|роллы|столов|шаурм|бургер|пекарн|кондитер|еда|доставка еды|фастфуд|паб|чайхан|гриль|пельмен|блинн)/i;
const isFood = l => (l.rubrics || []).some(r => FOOD.test(r)) || FOOD.test(l.name || '');

const mainSite = sites => (sites || []).find(s => !TEMPLATE.test(s));
module.exports = { siteType, score, isFood, mainSite };
