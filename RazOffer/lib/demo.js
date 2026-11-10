// Генератор демо-сайта (меню для кафе или услуги для остальных)
const fs = require('fs');
const path = require('path');
const { DIR } = require('./store');

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const FALLBACK_FOOD = { tagline: 'Вкусно, уютно и рядом с вами', sections: [
  { title: 'Горячее', items: [{ name: 'Паста карбонара', desc: 'Бекон, сливки, пармезан', price: '420 ₽' }, { name: 'Куриное филе гриль', desc: 'С овощами и соусом', price: '390 ₽' }, { name: 'Бефстроганов', desc: 'С картофельным пюре', price: '450 ₽' }, { name: 'Том ям', desc: 'Креветки, кокосовое молоко', price: '490 ₽' }] },
  { title: 'Салаты', items: [{ name: 'Цезарь с курицей', desc: 'Романо, сухарики, соус', price: '360 ₽' }, { name: 'Греческий', desc: 'Овощи, фета, оливки', price: '320 ₽' }, { name: 'Тёплый с говядиной', desc: 'Микс салата, кунжут', price: '410 ₽' }] },
  { title: 'Напитки', items: [{ name: 'Капучино', desc: '300 мл', price: '190 ₽' }, { name: 'Лимонад домашний', desc: '400 мл', price: '220 ₽' }, { name: 'Чай листовой', desc: 'Чайник 600 мл', price: '250 ₽' }] }] };
const FALLBACK_SERV = { tagline: 'Качественно, вовремя и с гарантией', sections: [
  { title: 'Основные услуги', items: [{ name: 'Консультация', desc: 'Разберёмся в задаче', price: 'бесплатно' }, { name: 'Базовая услуга', desc: 'Самое популярное', price: 'от 1 500 ₽' }, { name: 'Комплекс', desc: 'Всё и сразу со скидкой', price: 'от 3 900 ₽' }] },
  { title: 'Дополнительно', items: [{ name: 'Срочно', desc: 'В день обращения', price: '+30%' }, { name: 'Выезд', desc: 'По городу', price: 'от 500 ₽' }] }] };

function render(lead, data, food) {
  const phone = lead.contacts?.phones?.[0];
  const tg = lead.contacts?.tg?.[0];
  const sections = data.sections.map(s => `
    <section class="sec"><h2>${esc(s.title)}</h2><div class="grid">${s.items.map(i => `
      <div class="item"><div><b>${esc(i.name)}</b><p>${esc(i.desc)}</p></div><span>${esc(i.price)}</span></div>`).join('')}</div></section>`).join('');
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(lead.name)}</title><style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#0b0b0c;color:#f4f4f5;line-height:1.5}
.wrap{max-width:880px;margin:0 auto;padding:0 20px}.hero{padding:90px 0 60px;text-align:center;background:radial-gradient(ellipse at top,#2a1f2a,transparent 70%)}
.hero h1{font-size:clamp(32px,6vw,56px);letter-spacing:-1px}.hero p{color:#a1a1aa;margin-top:10px;font-size:18px}
.meta{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:22px}.pill{border:1px solid #27272a;border-radius:99px;padding:8px 16px;font-size:14px;color:#d4d4d8}
.btns{display:flex;gap:10px;justify-content:center;margin-top:28px;flex-wrap:wrap}.btn{background:#ffc2dc;color:#111;padding:14px 26px;border-radius:14px;text-decoration:none;font-weight:600}.btn.o{background:transparent;color:#fff;border:1px solid #3f3f46}
.sec{padding:40px 0}.sec h2{font-size:26px;margin-bottom:18px}.grid{display:grid;gap:10px}
.item{display:flex;justify-content:space-between;gap:20px;background:#141416;border:1px solid #1f1f23;border-radius:16px;padding:16px 18px}.item p{color:#a1a1aa;font-size:14px}.item span{white-space:nowrap;font-weight:600;color:#ffc2dc}
footer{text-align:center;color:#52525b;font-size:13px;padding:40px 0 60px}.demo{position:fixed;top:12px;left:50%;transform:translateX(-50%);background:#18181b;border:1px solid #27272a;color:#a1a1aa;font-size:12px;padding:6px 14px;border-radius:99px}
</style></head><body><div class="demo">Демо-версия · позиции и цены примерные</div>
<header class="hero"><div class="wrap"><h1>${esc(lead.name)}</h1><p>${esc(data.tagline || '')}</p>
<div class="meta">${lead.rating ? `<span class="pill">★ ${lead.rating} · ${lead.reviews} отзывов</span>` : ''}<span class="pill">${esc(lead.address)}</span></div>
<div class="btns">${phone ? `<a class="btn" href="tel:${esc(phone)}">${food ? 'Забронировать стол' : 'Записаться'}</a>` : ''}${tg ? `<a class="btn o" href="${esc(tg)}">Написать в Telegram</a>` : ''}<a class="btn o" href="https://2gis.ru/firm/${esc(lead.gisId)}">Как добраться</a></div></div></header>
<main class="wrap"><h2 style="font-size:14px;color:#71717a;text-transform:uppercase;letter-spacing:2px;margin-top:20px">${food ? 'Меню' : 'Услуги и цены'}</h2>${sections}</main>
<footer>${esc(lead.name)} · ${esc(lead.address)}</footer></body></html>`;
}

async function build(lead, ai, cfg, food) {
  let data = null;
  try { data = await ai.demoMenu(cfg, lead, food); } catch { data = null; }
  if (!data?.sections?.length) data = food ? FALLBACK_FOOD : FALLBACK_SERV;
  const slug = (lead.gisId || lead.id) + '-' + Math.random().toString(36).slice(2, 6);
  fs.writeFileSync(path.join(DIR, 'demos', slug + '.html'), render(lead, data, food));
  return slug;
}

module.exports = { build };
