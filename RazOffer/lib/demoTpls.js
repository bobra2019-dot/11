// Четыре модели демо-сайта: noir (тёмная премиум), splash (яркая), clean (светлая),
// resto (ресторан — по мотивам загруженного restaurant-website-development: ember-огонь, Playfair).
// Один HTML-файл: без внешних зависимостей, кроме шрифтов Google (с фолбэком на системные).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function gisLink(l) {
  const gid = String(l.gisId || '');
  if (/^\d+$/.test(gid)) return l.city ? `https://2gis.ru/${l.city}/firm/${gid}` : `https://2gis.ru/firm/${gid}`;
  if (gid.startsWith('osm_')) return `https://www.openstreetmap.org/${gid.slice(4).replace('_', '/')}`;
  return '';
}
const plural = (n, a, b, c) => { const x = n % 10, y = n % 100; return x === 1 && y !== 11 ? a : x >= 2 && x <= 4 && (y < 12 || y > 14) ? b : c; };

function prep(l, data, niche) {
  const c = l.contacts || {};
  const digits = String(c.phones?.[0] || '').replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
  const mob = /^79\d{9}$/.test(digits) ? digits : '';
  const wa = c.wa?.[0] || (mob ? 'https://wa.me/' + mob : '');
  const total = (data.sections || []).reduce((n, s) => n + (s.items || []).length, 0);
  const stats = [];
  if (l.rating > 0) stats.push([l.rating, 'Рейтинг', 1]);
  if (l.reviews > 0) stats.push([l.reviews, 'Отзывов', 0]);
  if (total > 0) stats.push([total, niche.key === 'food' || niche.key === 'bar' ? 'Позиций' : 'Услуг', 0]);
  const sections = (data.sections || []).map(s => ({
    title: s.title || '', items: (s.items || []).map(i => ({ name: i.name || '', desc: i.desc || '', price: i.price || '' })),
  }));
  return {
    name: l.name, city: l.cityName || l.city || '', address: l.address || '',
    rating: l.rating || 0, reviews: l.reviews || 0,
    phone: c.phones?.[0] || '', tg: c.tg?.[0] || '', wa, vk: c.vk?.[0] || '', ig: c.ig?.[0] || '',
    gis: gisLink(l), tagline: data.tagline || '', about: (niche.about || '').replace('{name}', l.name),
    cta: niche.cta, sectionsTitle: niche.sectionsTitle, marquee: niche.marquee || [],
    features: niche.features || [], accent: niche.accent, accent2: niche.accent2,
    sections, total, stats, niche: niche.label,
  };
}

// ---- общие куски ----
const badge = `<div class="badge">Демо-версия · позиции и цены примерные</div>`;
function stick(p) {
  return `<div class="stick" id="stick">
    ${p.phone ? `<a class="s-main" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.cta)}</a>` : ''}
    ${(p.tg || p.wa) ? `<a class="s-sec" href="${esc(p.tg || p.wa)}">Написать</a>` : ''}
    ${p.gis ? `<a class="s-sec" href="${esc(p.gis)}">Маршрут</a>` : ''}
  </div>`;
}
function ctaBtns(p, cls) {
  return `${p.phone ? `<a class="${cls} main" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.cta)}</a>` : ''}
    ${(p.tg || p.wa) ? `<a class="${cls}" href="${esc(p.tg || p.wa)}">${p.tg ? 'Написать в Telegram' : 'Написать в WhatsApp'}</a>` : ''}
    ${p.gis ? `<a class="${cls}" href="${esc(p.gis)}">Как добраться</a>` : ''}`;
}
function mqHtml(p) {
  const line = p.marquee.map(w => `<span>${esc(w)}</span>`).join('<i>✦</i>');
  return `<div class="mq"><div class="mq-t">${line}<i>✦</i>${line}</div></div>`;
}
function statsHtml(p) {
  if (p.stats.length < 2) return '';
  return `<section class="stats">${p.stats.map(([v, t, d], i) => `<div class="st rv" style="--d:${i * .08}s"><b data-to="${v}" data-dec="${d}">0</b><span>${t}</span></div>`).join('')}</section>`;
}
function contactsHtml(p, cls) {
  const row = (label, val, href) => val ? `<a class="${cls}" href="${esc(href)}"><span>${label}</span><b>${esc(val)}</b></a>` : '';
  return `<section class="contacts">
    <div class="c-card rv">
      ${row('Адрес', p.address, p.gis || '#')}
      ${row('Телефон', p.phone, p.phone ? 'tel:' + p.phone.replace(/[^\d+]/g, '') : '#')}
      ${p.gis ? `<a class="${cls}" href="${esc(p.gis)}"><span>Карта</span><b>2ГИС · как добраться</b></a>` : ''}
      ${p.vk ? `<a class="${cls}" href="${esc(p.vk)}"><span>Соцсети</span><b>VK</b></a>` : ''}
      ${p.ig ? `<a class="${cls}" href="${esc(p.ig)}"><span>Фото</span><b>Instagram</b></a>` : ''}
    </div>
  </section>`;
}
// Общий скрипт: появление при прокрутке, счётчики, нижняя панель (без шаблонных строк)
const JS = `<script>(function(){
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});},{threshold:.12});
document.querySelectorAll('.rv').forEach(function(el){io.observe(el);});
var cu=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;var el=e.target,to=parseFloat(el.dataset.to),dec=+(el.dataset.dec||0),t0=null;
function step(t){if(t0===null)t0=t;var pr=Math.min(1,(t-t0)/900),v=to*(1-Math.pow(1-pr,3));el.textContent=v.toFixed(dec);if(pr<1)requestAnimationFrame(step);}
requestAnimationFrame(step);cu.unobserve(el);});},{threshold:.6});
document.querySelectorAll('[data-to]').forEach(function(el){cu.observe(el);});
var st=document.getElementById('stick'),hd=document.getElementById('hd');
function onScroll(){var y=scrollY;if(st)st.classList.toggle('show',y>420);if(hd)hd.classList.toggle('on',y>30);}
addEventListener('scroll',onScroll,{passive:true});onScroll();
})();<\/script>`;
const REDUCED = `<style>@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.rv{opacity:1!important;transform:none!important}}</style><noscript><style>.rv{opacity:1!important;transform:none!important}</style></noscript>`;
const FONTS = {
  noir: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,500;0,700;1,500&display=swap" rel="stylesheet">`,
  splash: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Unbounded:wght@500;700;900&display=swap" rel="stylesheet">`,
  clean: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@1,500&display=swap" rel="stylesheet">`,
  resto: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap" rel="stylesheet">`,
};
function head(p, model, css) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.name)}</title><meta name="description" content="${esc(p.tagline || p.name)}">
${FONTS[model]}${REDUCED}<style>
:root{--a:${p.accent};--b:${p.accent2}}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}
body{font-family:Manrope,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.55;-webkit-font-smoothing:antialiased}
a{text-decoration:none;color:inherit}
.badge{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:60;font-size:11px;letter-spacing:.06em;text-transform:uppercase;padding:6px 14px;border-radius:99px;pointer-events:none;backdrop-filter:blur(8px)}
.wrap{max-width:960px;margin:0 auto;padding:0 20px}
.rv{opacity:0;transform:translateY(20px);transition:opacity .7s cubic-bezier(.22,1,.36,1) var(--d,0s),transform .7s cubic-bezier(.22,1,.36,1) var(--d,0s)}
.rv.in{opacity:1;transform:none}
${css}</style></head><body>`;
}

// ================= МОДЕЛЬ 1 · NOIR =================
function noir(p) {
  const css = `
body{background:#0a0a0b;color:#f4f4f5;overflow-x:hidden}
.badge{background:rgba(24,24,27,.7);border:1px solid rgba(255,255,255,.12);color:#a1a1aa}
.orb{position:absolute;border-radius:50%;filter:blur(70px);pointer-events:none;opacity:.5}
.o1{width:420px;height:420px;background:radial-gradient(circle,${p.accent}55,transparent 70%);top:-140px;right:-120px;animation:fl 11s ease-in-out infinite alternate}
.o2{width:340px;height:340px;background:radial-gradient(circle,${p.accent2}44,transparent 70%);bottom:-80px;left:-100px;animation:fl 13s ease-in-out infinite alternate-reverse}
@keyframes fl{to{transform:translate(40px,30px) scale(1.12)}}
.hero{position:relative;min-height:92svh;display:flex;align-items:center;justify-content:center;text-align:center;padding:110px 0 70px;overflow:hidden}
.hero::after{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 40%,#0a0a0b 100%);pointer-events:none}
.hero .wrap{position:relative;z-index:1}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--a);border:1px solid color-mix(in srgb,var(--a) 35%,transparent);border-radius:99px;padding:7px 16px}
h1{font-family:"Playfair Display",Georgia,serif;font-size:clamp(40px,8vw,84px);line-height:1.04;letter-spacing:-.02em;margin:26px 0 0;background:linear-gradient(115deg,#fff 15%,var(--a) 50%,#fff 85%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:sheen 7s linear infinite}
@keyframes sheen{to{background-position:-220% 0}}
.tag{font-size:clamp(16px,2.4vw,21px);color:#a1a1aa;margin-top:16px;max-width:640px;margin-inline:auto}
.pills{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:24px}
.pill{border:1px solid rgba(255,255,255,.14);border-radius:99px;padding:8px 16px;font-size:13.5px;color:#d4d4d8;background:rgba(255,255,255,.03)}
.pill b{color:var(--a)}
.btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:32px}
.btn{display:inline-flex;align-items:center;gap:8px;border-radius:99px;padding:15px 30px;font-weight:700;font-size:15px;transition:.25s}
.btn.main{background:var(--a);color:#111;box-shadow:0 0 0 color-mix(in srgb,var(--a) 0%,transparent)}
.btn.main:hover{transform:translateY(-2px);box-shadow:0 8px 34px color-mix(in srgb,var(--a) 45%,transparent)}
.btn:not(.main){border:1px solid rgba(255,255,255,.2);color:#fff}
.btn:not(.main):hover{border-color:var(--a);color:var(--a);transform:translateY(-2px)}
.scroll{margin-top:54px;color:#52525b;font-size:22px;animation:bob 1.6s ease-in-out infinite}
@keyframes bob{50%{transform:translateY(8px)}}
.mq{border-block:1px solid rgba(255,255,255,.08);overflow:hidden;padding:14px 0;background:rgba(255,255,255,.02)}
.mq-t{display:flex;gap:26px;width:max-content;animation:mq 30s linear infinite;align-items:center}
.mq-t span{font-size:12.5px;letter-spacing:.18em;text-transform:uppercase;color:#71717a;white-space:nowrap}
.mq-t i{color:var(--a);font-style:normal;font-size:10px}
@keyframes mq{to{transform:translateX(-50%)}}
section{padding:64px 0 8px}
.sec-t{margin-bottom:30px}
.sec-t i{display:block;width:44px;height:2px;background:var(--a);margin-bottom:16px}
.sec-t h2{font-family:"Playfair Display",Georgia,serif;font-size:clamp(28px,4.5vw,42px);letter-spacing:-.01em}
.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}
.feat-c{background:#121214;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:22px;transition:.3s;position:relative;overflow:hidden}
.feat-c::after{content:'';position:absolute;top:-60%;left:-70%;width:50%;height:220%;background:linear-gradient(100deg,transparent,color-mix(in srgb,var(--a) 22%,transparent),transparent);transform:rotate(18deg);transition:left .55s}
.feat-c:hover::after{left:130%}
.feat-c:hover{transform:translateY(-5px);border-color:color-mix(in srgb,var(--a) 45%,transparent)}
.feat-c .e{font-size:26px}
.feat-c h3{font-size:15.5px;margin:12px 0 6px}
.feat-c p{font-size:13.5px;color:#8b8b93}
.stats{display:flex;gap:14px;flex-wrap:wrap;padding-top:10px}
.st{flex:1;min-width:150px;background:linear-gradient(180deg,rgba(255,255,255,.04),transparent);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:24px;text-align:center}
.st b{display:block;font-family:"Playfair Display",Georgia,serif;font-size:clamp(34px,6vw,52px);color:var(--a);font-weight:700}
.st span{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#71717a}
.menu h3{font-family:"Playfair Display",Georgia,serif;font-size:22px;margin:34px 0 16px;color:#e4e4e7}
.item{display:flex;justify-content:space-between;gap:22px;background:#121214;border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:17px 20px;margin-bottom:10px;transition:.3s;position:relative;overflow:hidden}
.item::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--a);transform:scaleY(0);transition:transform .3s;transform-origin:top}
.item:hover::before{transform:scaleY(1)}
.item:hover{transform:translateX(6px);border-color:color-mix(in srgb,var(--a) 40%,transparent)}
.item b{font-size:15.5px}
.item p{font-size:13.5px;color:#8b8b93;margin-top:3px}
.item .price{white-space:nowrap;font-family:"Playfair Display",Georgia,serif;font-style:italic;font-size:17px;color:var(--a);align-self:center}
.quote{background:linear-gradient(160deg,rgba(255,255,255,.05),rgba(255,255,255,.01));border:1px solid rgba(255,255,255,.09);border-radius:24px;padding:clamp(28px,5vw,48px);position:relative}
.quote::before{content:'«';position:absolute;top:6px;left:22px;font-family:"Playfair Display",serif;font-size:90px;color:color-mix(in srgb,var(--a) 35%,transparent);line-height:1}
.quote p{font-family:"Playfair Display",Georgia,serif;font-size:clamp(19px,3vw,26px);font-style:italic;line-height:1.5;padding-top:26px}
.quote small{display:block;margin-top:14px;font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#71717a}
.c-card{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.c-card a{display:flex;flex-direction:column;gap:4px;background:#121214;border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:18px 20px;transition:.3s}
.c-card a:hover{border-color:color-mix(in srgb,var(--a) 50%,transparent);transform:translateY(-4px)}
.c-card span{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#71717a}
.c-card b{font-size:15px;font-weight:600;word-break:break-word}
footer{margin-top:70px;border-top:1px solid rgba(255,255,255,.07);padding:34px 0 110px;text-align:center;color:#52525b;font-size:13px}
.stick{position:fixed;left:50%;bottom:14px;transform:translate(-50%,140%);z-index:70;display:flex;gap:8px;width:min(560px,calc(100% - 24px));padding:8px;background:rgba(18,18,20,.85);border:1px solid rgba(255,255,255,.12);border-radius:18px;backdrop-filter:blur(14px);transition:transform .45s cubic-bezier(.22,1,.36,1)}
.stick.show{transform:translate(-50%,0)}
.stick a{flex:1;text-align:center;border-radius:12px;padding:13px 10px;font-weight:700;font-size:14.5px;transition:.2s}
.s-main{background:var(--a);color:#111}
.s-sec{background:rgba(255,255,255,.07);color:#fff;border:1px solid rgba(255,255,255,.12)}
.stick a:active{transform:scale(.97)}`;
  const html = `${head(p, 'noir', css)}${badge}
<div class="orb o1"></div><div class="orb o2"></div>
<header class="hero"><div class="wrap">
  ${p.rating ? `<div class="eyebrow rv">★ <b>${p.rating}</b> · ${p.reviews} ${plural(p.reviews, 'отзыв', 'отзыва', 'отзывов')}</div>` : `<div class="eyebrow rv">${esc(p.niche)}</div>`}
  <h1 class="rv" style="--d:.1s">${esc(p.name)}</h1>
  ${p.tagline ? `<p class="tag rv" style="--d:.2s">${esc(p.tagline)}</p>` : ''}
  ${p.address ? `<div class="pills rv" style="--d:.3s"><span class="pill">📍 ${esc(p.address)}</span></div>` : ''}
  <div class="btns rv" style="--d:.4s">${ctaBtns(p, 'btn')}</div>
  <div class="scroll rv" style="--d:.6s">↓</div>
</div></header>
${mqHtml(p)}
<main class="wrap">
  <section><div class="sec-t rv"><i></i><h2>Почему выбирают нас</h2></div>
    <div class="fgrid">${p.features.map(([e, t, d], i) => `<div class="feat-c rv" style="--d:${i * .08}s"><div class="e">${e}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div></section>
  ${statsHtml(p)}
  <section class="menu"><div class="sec-t rv"><i></i><h2>${esc(p.sectionsTitle)}</h2></div>
    ${p.sections.map(s => `<h3 class="rv">${esc(s.title)}</h3>${s.items.map((i, k) => `<div class="item rv" style="--d:${Math.min(k, 5) * .06}s"><div><b>${esc(i.name)}</b>${i.desc ? `<p>${esc(i.desc)}</p>` : ''}</div><span class="price">${esc(i.price)}</span></div>`).join('')}`).join('')}</section>
  ${p.about ? `<section><div class="quote rv"><p>${esc(p.about)}</p><small>${esc(p.name)}</small></div></section>` : ''}
  <section><div class="sec-t rv"><i></i><h2>Контакты</h2></div>${contactsHtml(p, '')}</section>
</main>
<footer>${esc(p.name)}${p.city ? ' · ' + esc(p.city) : ''}<br>Демо-сайт · позиции и цены примерные</footer>
${stick(p)}${JS}</body></html>`;
  return html;
}

// ================= МОДЕЛЬ 2 · SPLASH =================
function splash(p) {
  const css = `
body{background:linear-gradient(135deg,var(--a),var(--b));background-size:280% 280%;animation:pan 18s ease infinite;color:#fff;overflow-x:hidden}
@keyframes pan{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
.badge{background:#111;color:#fff;border:2px solid #111;font-weight:700;transform:translateX(-50%) rotate(-1.5deg)}
.blob{position:absolute;border-radius:50%;filter:blur(60px);pointer-events:none;background:rgba(255,255,255,.28)}
.b1{width:380px;height:380px;top:-100px;left:-80px;animation:bm 12s ease-in-out infinite alternate}
.b2{width:300px;height:300px;bottom:60px;right:-70px;background:rgba(0,0,0,.22);animation:bm 10s ease-in-out infinite alternate-reverse}
@keyframes bm{to{transform:translate(50px,40px) scale(1.15);border-radius:42% 58% 55% 45%/48% 44% 56% 52%}}
.hero{position:relative;min-height:90svh;display:flex;align-items:center;justify-content:center;text-align:center;padding:110px 0 70px;overflow:hidden}
.hero::before{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.34),rgba(0,0,0,.12) 55%,rgba(0,0,0,.3))}
.hero .wrap{position:relative;z-index:1}
.eyebrow{display:inline-block;background:#111;color:#fff;font-weight:800;font-size:12.5px;letter-spacing:.12em;text-transform:uppercase;padding:8px 16px;border-radius:99px;transform:rotate(-1.5deg);box-shadow:4px 4px 0 rgba(0,0,0,.35)}
h1{font-family:Unbounded,Manrope,sans-serif;font-weight:900;font-size:clamp(34px,7.5vw,76px);line-height:1.05;text-transform:uppercase;letter-spacing:-.02em;margin-top:26px;text-shadow:0 3px 0 rgba(0,0,0,.25)}
.tag{font-size:clamp(16px,2.4vw,21px);font-weight:600;margin-top:16px;max-width:640px;margin-inline:auto;color:rgba(255,255,255,.94);text-shadow:0 1px 2px rgba(0,0,0,.3)}
.pills{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:24px}
.pill{background:rgba(255,255,255,.16);border:1.5px solid rgba(255,255,255,.5);border-radius:99px;padding:8px 16px;font-size:13.5px;font-weight:600;backdrop-filter:blur(6px)}
.btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:34px}
.btn{display:inline-flex;align-items:center;gap:8px;border-radius:14px;padding:16px 30px;font-weight:800;font-size:15px;transition:.2s;border:2.5px solid #111}
.btn.main{background:#111;color:#fff;box-shadow:5px 5px 0 rgba(0,0,0,.35)}
.btn:not(.main){background:#fff;color:#111;box-shadow:5px 5px 0 rgba(0,0,0,.35)}
.btn:hover{transform:translate(-2px,-2px);box-shadow:8px 8px 0 rgba(0,0,0,.4)}
.btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 rgba(0,0,0,.4)}
.scroll{margin-top:54px;font-size:24px;animation:bob 1.6s ease-in-out infinite;text-shadow:0 2px 0 rgba(0,0,0,.3)}
@keyframes bob{50%{transform:translateY(8px)}}
.mq{background:#111;color:var(--a);overflow:hidden;padding:15px 0;border-block:3px solid #111}
.mq-t{display:flex;gap:26px;width:max-content;animation:mq 26s linear infinite;align-items:center}
.mq-t span{font-family:Unbounded,Manrope,sans-serif;font-weight:700;font-size:13px;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap}
.mq-t i{color:#fff;font-style:normal;font-size:11px}
@keyframes mq{to{transform:translateX(-50%)}}
main.wrap{padding-top:14px}
section{padding:56px 0 8px}
.sec-t{margin-bottom:26px}
.sec-t h2{display:inline-block;font-family:Unbounded,Manrope,sans-serif;font-weight:900;text-transform:uppercase;font-size:clamp(22px,4vw,36px);background:#111;color:#fff;padding:10px 20px;border-radius:14px;box-shadow:6px 6px 0 rgba(0,0,0,.3);transform:rotate(-1deg)}
.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}
.feat-c{background:#fff;color:#111;border:2.5px solid #111;border-radius:18px;padding:22px;box-shadow:5px 5px 0 rgba(0,0,0,.3);transition:.2s}
.feat-c:hover{transform:translate(-3px,-3px) rotate(-.5deg);box-shadow:9px 9px 0 rgba(0,0,0,.35)}
.feat-c .e{font-size:28px}
.feat-c h3{font-size:15.5px;font-weight:800;margin:12px 0 6px}
.feat-c p{font-size:13.5px;color:#52525b}
.stats{display:flex;gap:14px;flex-wrap:wrap}
.st{flex:1;min-width:150px;background:#111;border:2.5px solid #111;border-radius:18px;padding:24px;text-align:center;box-shadow:5px 5px 0 rgba(0,0,0,.3)}
.st b{display:block;font-family:Unbounded,Manrope,sans-serif;font-weight:900;font-size:clamp(30px,5.5vw,46px);color:var(--a)}
.st span{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#a1a1aa}
.menu h3{display:inline-block;background:rgba(255,255,255,.2);border:2px solid #fff;border-radius:99px;font-weight:800;font-size:15px;padding:8px 18px;margin:34px 0 16px;text-transform:uppercase;letter-spacing:.04em}
.item{display:flex;justify-content:space-between;gap:22px;background:#fff;color:#111;border:2.5px solid #111;border-radius:16px;padding:16px 20px;margin-bottom:10px;box-shadow:4px 4px 0 rgba(0,0,0,.28);transition:.2s}
.item:hover{transform:translate(-2px,-2px);box-shadow:7px 7px 0 rgba(0,0,0,.32)}
.item b{font-size:15.5px;font-weight:800}
.item p{font-size:13.5px;color:#52525b;margin-top:3px}
.item .price{white-space:nowrap;font-weight:900;background:var(--a);color:#111;border:2px solid #111;border-radius:99px;padding:7px 14px;font-size:14.5px;align-self:center;transform:rotate(1.5deg)}
.quote{background:#fff;color:#111;border:2.5px solid #111;border-radius:24px;padding:clamp(28px,5vw,48px);box-shadow:8px 8px 0 rgba(0,0,0,.32);transform:rotate(-.5deg)}
.quote p{font-size:clamp(18px,3vw,25px);font-weight:700;line-height:1.45}
.quote small{display:block;margin-top:14px;font-size:12.5px;letter-spacing:.1em;text-transform:uppercase;color:#71717a}
.c-card{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.c-card a{display:flex;flex-direction:column;gap:4px;background:#fff;color:#111;border:2.5px solid #111;border-radius:16px;padding:18px 20px;box-shadow:4px 4px 0 rgba(0,0,0,.28);transition:.2s}
.c-card a:hover{transform:translate(-2px,-2px);box-shadow:7px 7px 0 rgba(0,0,0,.32)}
.c-card span{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#71717a}
.c-card b{font-size:15px;font-weight:800;word-break:break-word}
footer{margin-top:70px;background:#111;padding:30px 0 110px;text-align:center;color:#a1a1aa;font-size:13px;border-top:3px solid #111}
.stick{position:fixed;left:50%;bottom:14px;transform:translate(-50%,140%);z-index:70;display:flex;gap:8px;width:min(560px,calc(100% - 24px));padding:8px;background:#111;border:2.5px solid #111;border-radius:18px;box-shadow:6px 6px 0 rgba(0,0,0,.35);transition:transform .45s cubic-bezier(.22,1,.36,1)}
.stick.show{transform:translate(-50%,0)}
.stick a{flex:1;text-align:center;border-radius:11px;padding:13px 10px;font-weight:800;font-size:14.5px;transition:.2s;border:2px solid #111}
.s-main{background:var(--a);color:#111}
.s-sec{background:#fff;color:#111}
.stick a:active{transform:scale(.96)}`;
  const html = `${head(p, 'splash', css)}${badge}
<div class="blob b1"></div><div class="blob b2"></div>
<header class="hero"><div class="wrap">
  ${p.rating ? `<div class="eyebrow rv">★ ${p.rating} · ${p.reviews} ${plural(p.reviews, 'отзыв', 'отзыва', 'отзывов')}</div>` : `<div class="eyebrow rv">${esc(p.niche)}</div>`}
  <h1 class="rv" style="--d:.1s">${esc(p.name)}</h1>
  ${p.tagline ? `<p class="tag rv" style="--d:.2s">${esc(p.tagline)}</p>` : ''}
  ${p.address ? `<div class="pills rv" style="--d:.3s"><span class="pill">📍 ${esc(p.address)}</span></div>` : ''}
  <div class="btns rv" style="--d:.4s">${ctaBtns(p, 'btn')}</div>
  <div class="scroll rv" style="--d:.6s">↓</div>
</div></header>
${mqHtml(p)}
<main class="wrap">
  <section><div class="sec-t rv"><h2>Почему мы</h2></div>
    <div class="fgrid">${p.features.map(([e, t, d], i) => `<div class="feat-c rv" style="--d:${i * .08}s"><div class="e">${e}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div></section>
  ${statsHtml(p)}
  <section class="menu"><div class="sec-t rv"><h2>${esc(p.sectionsTitle)}</h2></div>
    ${p.sections.map(s => `<h3 class="rv">${esc(s.title)}</h3>${s.items.map((i, k) => `<div class="item rv" style="--d:${Math.min(k, 5) * .06}s"><div><b>${esc(i.name)}</b>${i.desc ? `<p>${esc(i.desc)}</p>` : ''}</div><span class="price">${esc(i.price)}</span></div>`).join('')}`).join('')}</section>
  ${p.about ? `<section><div class="quote rv"><p>${esc(p.about)}</p><small>${esc(p.name)}</small></div></section>` : ''}
  <section><div class="sec-t rv"><h2>Контакты</h2></div>${contactsHtml(p, '')}</section>
</main>
<footer>${esc(p.name)}${p.city ? ' · ' + esc(p.city) : ''}<br>Демо-сайт · позиции и цены примерные</footer>
${stick(p)}${JS}</body></html>`;
  return html;
}

// ================= МОДЕЛЬ 3 · CLEAN =================
function clean(p) {
  const css = `
body{background:#faf9f7;color:#1c1c1e}
.badge{background:rgba(255,255,255,.85);border:1px solid #e7e5e4;color:#78716c}
#hd{position:fixed;top:0;left:0;right:0;z-index:55;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 20px;background:transparent;transition:.35s;border-bottom:1px solid transparent}
#hd.on{background:rgba(255,255,255,.9);backdrop-filter:blur(12px);border-bottom-color:#e7e5e4;box-shadow:0 4px 24px rgba(0,0,0,.05)}
#hd b{font-size:15px;font-weight:800;letter-spacing:-.01em;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hd a{background:var(--a);color:#111;font-weight:700;font-size:13.5px;padding:10px 18px;border-radius:99px;transition:.2s;white-space:nowrap}
#hd a:hover{transform:translateY(-1px);box-shadow:0 6px 18px color-mix(in srgb,var(--a) 55%,transparent)}
.hero{min-height:88svh;display:flex;align-items:center;justify-content:center;text-align:center;padding:120px 0 70px;position:relative;overflow:hidden}
.hero::before{content:'';position:absolute;width:560px;height:560px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--a) 26%,transparent),transparent 70%);top:-200px;right:-160px;animation:fl 14s ease-in-out infinite alternate}
.hero::after{content:'';position:absolute;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--b) 20%,transparent),transparent 70%);bottom:-160px;left:-120px;animation:fl 16s ease-in-out infinite alternate-reverse}
@keyframes fl{to{transform:translate(36px,26px) scale(1.1)}}
.hero .wrap{position:relative;z-index:1}
.rule{width:56px;height:1.5px;background:var(--a);margin:0 auto 26px}
.eyebrow{font-size:12.5px;letter-spacing:.2em;text-transform:uppercase;color:#a8a29e}
h1{font-size:clamp(36px,7vw,72px);font-weight:800;letter-spacing:-.03em;line-height:1.06;margin-top:18px}
h1 em{font-family:"Playfair Display",Georgia,serif;font-style:italic;font-weight:500;color:color-mix(in srgb,var(--a) 75%,#111)}
.tag{font-size:clamp(16px,2.3vw,20px);color:#78716c;margin-top:18px;max-width:620px;margin-inline:auto}
.pills{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:26px}
.pill{border:1px solid #e7e5e4;background:#fff;border-radius:99px;padding:8px 16px;font-size:13.5px;color:#57534e}
.pill b{color:#1c1c1e}
.btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:34px}
.btn{display:inline-flex;align-items:center;gap:8px;border-radius:99px;padding:15px 30px;font-weight:700;font-size:15px;transition:.25s;border:1.5px solid transparent}
.btn.main{background:var(--a);color:#111}
.btn.main:hover{transform:translateY(-2px);box-shadow:0 10px 26px color-mix(in srgb,var(--a) 55%,transparent)}
.btn:not(.main){border-color:#d6d3d1;color:#1c1c1e;background:#fff}
.btn:not(.main):hover{border-color:var(--a);transform:translateY(-2px)}
.scroll{margin-top:54px;color:#d6d3d1;font-size:22px;animation:bob 1.6s ease-in-out infinite}
@keyframes bob{50%{transform:translateY(8px)}}
.mq{border-block:1px solid #e7e5e4;overflow:hidden;padding:13px 0;background:#fff}
.mq-t{display:flex;gap:28px;width:max-content;animation:mq 34s linear infinite;align-items:center}
.mq-t span{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#a8a29e;white-space:nowrap}
.mq-t i{color:var(--a);font-style:normal;font-size:9px}
@keyframes mq{to{transform:translateX(-50%)}}
section{padding:64px 0 8px}
.sec-t{margin-bottom:30px;text-align:center}
.sec-t i{display:block;width:40px;height:1.5px;background:var(--a);margin:0 auto 16px}
.sec-t h2{font-size:clamp(26px,4.2vw,40px);font-weight:800;letter-spacing:-.02em}
.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}
.feat-c{background:#fff;border:1px solid #e7e5e4;border-radius:18px;padding:24px 22px;transition:.3s}
.feat-c:hover{border-color:var(--a);transform:translateY(-5px);box-shadow:0 14px 30px rgba(0,0,0,.06)}
.feat-c .e{font-size:26px}
.feat-c h3{font-size:15.5px;font-weight:800;margin:12px 0 6px}
.feat-c p{font-size:13.5px;color:#78716c}
.stats{display:flex;gap:0;flex-wrap:wrap;background:#fff;border:1px solid #e7e5e4;border-radius:20px;overflow:hidden}
.st{flex:1;min-width:150px;padding:30px 18px;text-align:center;border-right:1px solid #e7e5e4}
.st:last-child{border-right:0}
.st b{display:block;font-size:clamp(32px,5.5vw,48px);font-weight:800;letter-spacing:-.03em;color:color-mix(in srgb,var(--a) 80%,#111)}
.st span{font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;color:#a8a29e}
.menu h3{font-size:14px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#a8a29e;margin:38px 0 14px}
.row{background:#fff;border:1px solid #e7e5e4;border-radius:16px;padding:16px 20px;margin-bottom:10px;transition:.25s}
.row:hover{border-color:var(--a);box-shadow:0 10px 24px rgba(0,0,0,.05)}
.row .top{display:flex;align-items:baseline;gap:10px}
.row b{font-size:15.5px;font-weight:700}
.row .dots{flex:1;border-bottom:1.5px dotted #d6d3d1;transform:translateY(-4px)}
.row .price{white-space:nowrap;font-weight:800;font-size:15.5px;color:color-mix(in srgb,var(--a) 78%,#111)}
.row p{font-size:13.5px;color:#78716c;margin-top:4px}
.quote{text-align:center;max-width:720px;margin:0 auto;position:relative;padding-top:20px}
.quote::before{content:'“';position:absolute;top:-30px;left:50%;transform:translateX(-50%);font-family:"Playfair Display",serif;font-size:110px;line-height:1;color:color-mix(in srgb,var(--a) 45%,transparent)}
.quote p{font-family:"Playfair Display",Georgia,serif;font-style:italic;font-size:clamp(19px,3vw,27px);line-height:1.5;color:#292524}
.quote small{display:block;margin-top:16px;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#a8a29e}
.c-card{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.c-card a{display:flex;flex-direction:column;gap:4px;background:#fff;border:1px solid #e7e5e4;border-radius:16px;padding:18px 20px;transition:.25s}
.c-card a:hover{border-color:var(--a);transform:translateY(-4px);box-shadow:0 12px 26px rgba(0,0,0,.06)}
.c-card span{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#a8a29e}
.c-card b{font-size:15px;font-weight:700;word-break:break-word}
footer{margin-top:74px;border-top:1px solid #e7e5e4;padding:34px 0 110px;text-align:center;color:#a8a29e;font-size:13px}
.stick{position:fixed;left:50%;bottom:14px;transform:translate(-50%,140%);z-index:70;display:flex;gap:8px;width:min(560px,calc(100% - 24px));padding:8px;background:rgba(255,255,255,.92);border:1px solid #e7e5e4;border-radius:18px;backdrop-filter:blur(14px);box-shadow:0 12px 34px rgba(0,0,0,.12);transition:transform .45s cubic-bezier(.22,1,.36,1)}
.stick.show{transform:translate(-50%,0)}
.stick a{flex:1;text-align:center;border-radius:12px;padding:13px 10px;font-weight:700;font-size:14.5px;transition:.2s}
.s-main{background:var(--a);color:#111}
.s-sec{background:#f4f4f5;color:#1c1c1e;border:1px solid #e7e5e4}
.stick a:active{transform:scale(.97)}`;
  const html = `${head(p, 'clean', css)}
<div id="hd"><b>${esc(p.name)}</b>${p.phone ? `<a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.cta)}</a>` : ''}</div>
${badge}
<header class="hero"><div class="wrap">
  <div class="rule rv"></div>
  ${p.rating ? `<div class="eyebrow rv">★ ${p.rating} · ${p.reviews} ${plural(p.reviews, 'отзыв', 'отзыва', 'отзывов')}</div>` : `<div class="eyebrow rv">${esc(p.niche)}</div>`}
  <h1 class="rv" style="--d:.1s">${esc(p.name)}</h1>
  ${p.tagline ? `<p class="tag rv" style="--d:.2s">${esc(p.tagline)}</p>` : ''}
  ${p.address ? `<div class="pills rv" style="--d:.3s"><span class="pill">📍 ${esc(p.address)}</span></div>` : ''}
  <div class="btns rv" style="--d:.4s">${ctaBtns(p, 'btn')}</div>
  <div class="scroll rv" style="--d:.6s">↓</div>
</div></header>
${mqHtml(p)}
<main class="wrap">
  <section><div class="sec-t rv"><i></i><h2>Почему выбирают нас</h2></div>
    <div class="fgrid">${p.features.map(([e, t, d], i) => `<div class="feat-c rv" style="--d:${i * .08}s"><div class="e">${e}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div></section>
  ${statsHtml(p)}
  <section class="menu"><div class="sec-t rv"><i></i><h2>${esc(p.sectionsTitle)}</h2></div>
    ${p.sections.map(s => `<h3 class="rv">${esc(s.title)}</h3>${s.items.map((i, k) => `<div class="row rv" style="--d:${Math.min(k, 5) * .06}s"><div class="top"><b>${esc(i.name)}</b><span class="dots"></span><span class="price">${esc(i.price)}</span></div>${i.desc ? `<p>${esc(i.desc)}</p>` : ''}</div>`).join('')}`).join('')}</section>
  ${p.about ? `<section><div class="quote rv"><p>${esc(p.about)}</p><small>${esc(p.name)}</small></div></section>` : ''}
  <section><div class="sec-t rv"><i></i><h2>Контакты</h2></div>${contactsHtml(p, '')}</section>
</main>
<footer>${esc(p.name)}${p.city ? ' · ' + esc(p.city) : ''}<br>Демо-сайт · позиции и цены примерные</footer>
${stick(p)}${JS}</body></html>`;
  return html;
}

// ================= МОДЕЛЬ 4 · RESTO (по мотивам Ember & Oak) =================
function resto(p) {
  const css = `
:root{--ink:#14100c;--soft:#1c1611;--lift:#251d16;--cream:#f6f1e7;--e3:#fbbf6b;--e4:#f59e4c;--e5:#e8842c;--e6:#cf6a17}
body{background:var(--ink);color:var(--cream);font-family:Inter,-apple-system,"Segoe UI",sans-serif}
.badge{top:14px;background:rgba(20,16,12,.78);border:1px solid rgba(255,255,255,.15);color:var(--e3);backdrop-filter:blur(10px)}
#hd{position:fixed;inset:0 0 auto;z-index:50;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(20,16,12,.82);backdrop-filter:blur(14px);transform:translateY(-102%);transition:transform .45s cubic-bezier(.22,1,.36,1)}
#hd.on{transform:none}
.hdin{max-width:1080px;margin:0 auto;height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 20px}
.brand{display:flex;align-items:center;gap:11px;font-family:"Playfair Display",Georgia,serif;font-size:19px;letter-spacing:.01em}
.flame{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(232,132,44,.15);border:1px solid rgba(232,132,44,.45);font-size:15px;animation:fl 2.6s ease-in-out infinite}
@keyframes fl{50%{box-shadow:0 0 20px rgba(232,132,44,.6);transform:translateY(-2px)}}
.hnav{display:flex;gap:26px;font-size:13.5px;color:rgba(246,241,231,.75)}
.hnav a{transition:.2s}.hnav a:hover{color:var(--e3)}
.hcta{background:var(--e5);color:var(--ink);font-weight:700;font-size:13px;padding:9px 18px;border-radius:99px;transition:.25s}
.hcta:hover{background:var(--e4);transform:translateY(-1px)}
@media(max-width:720px){.hnav{display:none}}
.hero{min-height:94vh;display:flex;align-items:center;position:relative;overflow:hidden;padding:118px 0 76px;background:#14100c url("/resto/hero.jpg") center 34%/cover no-repeat}
.hero:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,16,12,.86) 0%,rgba(20,16,12,.46) 48%,#14100c 100%)}
.hwrap{max-width:1080px;margin:0 auto;padding:0 20px;position:relative;z-index:1}
.pill{display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);backdrop-filter:blur(8px);padding:8px 16px;border-radius:99px;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--e3);animation:fu .9s .05s both}
.hero h1{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:clamp(42px,7.2vw,82px);line-height:1.05;margin:26px 0 0;max-width:860px;animation:fu .9s .15s both}
.hero h1 i{color:var(--e4)}
.hero .sub{margin-top:22px;max-width:580px;font-size:17px;line-height:1.75;color:rgba(246,241,231,.82);animation:fu .9s .25s both;text-shadow:0 2px 18px rgba(0,0,0,.5)}
.btns{display:flex;flex-wrap:wrap;gap:14px;margin-top:36px;animation:fu .9s .35s both}
@keyframes fu{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
.b{border-radius:99px;padding:15px 30px;font-weight:700;font-size:15px;transition:.25s;display:inline-block}
.b.main{background:var(--e5);color:var(--ink)}
.b.main:hover{background:var(--e4);transform:translateY(-3px);box-shadow:0 14px 36px rgba(232,132,44,.35)}
.b:not(.main){border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.07);color:var(--cream);backdrop-filter:blur(6px)}
.b:not(.main):hover{background:rgba(255,255,255,.16);transform:translateY(-3px)}
.meta{display:flex;flex-wrap:wrap;gap:12px 34px;margin-top:52px;font-size:13.5px;color:rgba(246,241,231,.75);animation:fu .9s .45s both;text-shadow:0 1px 12px rgba(0,0,0,.6)}
.meta b{color:var(--e3);font-weight:600}
.mq{overflow:hidden;border-top:1px solid rgba(255,255,255,.09);border-bottom:1px solid rgba(255,255,255,.09);background:var(--soft);padding:16px 0}
.mq-t{display:flex;gap:36px;width:max-content;animation:mqm 32s linear infinite;font-family:"Playfair Display",Georgia,serif;font-size:19px;color:rgba(251,191,107,.85);white-space:nowrap}
.mq-t i{font-style:normal;color:var(--e5)}
@keyframes mqm{to{transform:translateX(-50%)}}
.sec{padding:96px 0}
.inner{max-width:1080px;margin:0 auto;padding:0 20px}
.alt{background:var(--soft);border-top:1px solid rgba(255,255,255,.08);border-bottom:1px solid rgba(255,255,255,.08)}
.head{text-align:center;max-width:660px;margin:0 auto 54px}
.eyebrow{font-size:11px;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:var(--e4)}
.head h2{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:clamp(30px,4.5vw,46px);margin-top:14px;line-height:1.15}
.head h2 i{color:var(--e4)}
.head p{margin-top:16px;color:rgba(246,241,231,.7);line-height:1.7}
.dgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(225px,1fr));gap:20px}
.dish{border:1px solid rgba(255,255,255,.1);border-radius:18px;overflow:hidden;background:rgba(255,255,255,.03);transition:.35s}
.dish:hover{border-color:rgba(232,132,44,.45);transform:translateY(-6px);box-shadow:0 24px 52px rgba(0,0,0,.45)}
.dish .ph{height:178px;position:relative;overflow:hidden;background:var(--lift)}
.dish .ph img{width:100%;height:100%;object-fit:cover;transition:transform .6s ease}
.dish:hover .ph img{transform:scale(1.07)}
.dish .pr{position:absolute;top:12px;right:12px;background:rgba(20,16,12,.88);color:var(--e3);font-weight:700;font-size:13.5px;padding:5px 13px;border-radius:99px;border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px)}
.dish .bd{padding:18px}
.dish h3{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:20px;line-height:1.25}
.dish p{margin-top:8px;font-size:13.5px;line-height:1.65;color:rgba(246,241,231,.65)}
.story{display:grid;grid-template-columns:1fr 1fr;gap:56px;align-items:center}
@media(max-width:840px){.story{grid-template-columns:1fr;gap:44px}}
.sphoto{position:relative;border-radius:24px;overflow:visible;margin-bottom:26px}
.sphoto>img{width:100%;height:430px;object-fit:cover;border-radius:24px;display:block}
.fcard{position:absolute;left:24px;bottom:-24px;background:var(--ink);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:18px 26px;box-shadow:0 26px 60px rgba(0,0,0,.55)}
.fcard b{display:block;font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:38px;color:var(--e3);line-height:1.1}
.fcard span{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:rgba(246,241,231,.55)}
.story .txt p{color:rgba(246,241,231,.72);line-height:1.8;margin-top:16px;font-size:15.5px}
.feat{display:grid;gap:16px;margin-top:28px}
.f{display:flex;gap:14px;align-items:flex-start}
.fi{width:42px;height:42px;flex:none;border-radius:13px;display:grid;place-items:center;background:rgba(232,132,44,.13);border:1px solid rgba(232,132,44,.35);font-size:17px}
.f b{font-size:15px}
.f p{font-size:13.5px;color:rgba(246,241,231,.62);margin-top:3px;line-height:1.6}
.menu{display:grid;grid-template-columns:1fr 1fr;gap:46px 66px}
@media(max-width:760px){.menu{grid-template-columns:1fr}}
.mcat h3{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:27px;color:var(--e3)}
.mrow{margin-top:18px}
.mtop{display:flex;align-items:baseline;gap:6px}
.mtop b{font-weight:600;font-size:15.5px}
.mtop .dots{flex:1;border-bottom:1px dotted rgba(246,241,231,.3);transform:translateY(-5px);min-width:24px}
.mtop .price{color:var(--e3);font-weight:700;font-size:15px;white-space:nowrap}
.mrow .dsc{font-size:13px;color:rgba(246,241,231,.55);margin-top:3px;line-height:1.6;max-width:92%}
.gal{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
@media(max-width:840px){.gal{grid-template-columns:repeat(2,1fr)}}
.gal img{width:100%;height:270px;object-fit:cover;border-radius:18px;transition:transform .5s ease,box-shadow .5s ease;display:block}
.gal img:hover{transform:scale(1.035);box-shadow:0 24px 56px rgba(0,0,0,.45)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:18px;margin-top:30px;position:relative}
.st{border-top:1px solid rgba(255,255,255,.14);padding-top:15px}
.st b{display:block;font-family:"Playfair Display",Georgia,serif;font-size:40px;color:var(--e3);font-weight:500;line-height:1.1;font-variant-numeric:tabular-nums}
.st span{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:rgba(246,241,231,.5)}
.contacts{max-width:620px;margin:0 auto}
.c-card{border:1px solid rgba(255,255,255,.1);border-radius:24px;background:var(--soft);padding:8px 30px}
.c-row{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:17px 0;border-bottom:1px dotted rgba(246,241,231,.25);font-size:15px;transition:.2s}
.c-row:last-child{border-bottom:0}
.c-row span{color:rgba(246,241,231,.6)}
.c-row b{font-weight:600;text-align:right}
.c-row:hover b{color:var(--e3)}
.cta{position:relative;overflow:hidden;text-align:center;padding:120px 20px;background:#14100c url("/resto/cta.jpg") center/cover no-repeat}
.cta:before{content:"";position:absolute;inset:0;background:rgba(20,16,12,.76)}
.cta h2{font-family:"Playfair Display",Georgia,serif;font-weight:500;font-size:clamp(34px,6vw,62px);line-height:1.1;position:relative}
.cta h2 i{color:var(--e4)}
.cta p{max-width:520px;margin:20px auto 0;color:rgba(246,241,231,.8);line-height:1.7;position:relative;text-shadow:0 1px 14px rgba(0,0,0,.6)}
.cta .btns{justify-content:center;animation:none;position:relative}
footer{border-top:1px solid rgba(255,255,255,.08);padding:26px 20px;text-align:center;font-size:12.5px;color:rgba(246,241,231,.45)}
.stick{position:fixed;left:0;right:0;bottom:0;z-index:55;display:flex;gap:10px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:rgba(20,16,12,.93);border-top:1px solid rgba(255,255,255,.12);backdrop-filter:blur(14px);transform:translateY(115%);transition:transform .45s cubic-bezier(.22,1,.36,1)}
.stick.show{transform:none}
.stick a{flex:1;text-align:center;border-radius:99px;padding:14px 10px;font-weight:700;font-size:15px;transition:.2s}
.s-main{background:var(--e5);color:var(--ink)}
.s-main:hover{background:var(--e4)}
.s-sec{border:1px solid rgba(255,255,255,.22);color:var(--cream)}
.s-sec:hover{background:rgba(255,255,255,.1)}`;
  const mq = p.marquee.map(w => `<span>${esc(w)}\u00A0\u00A0🔥</span>`).join('');
  const feat = (p.sections[0]?.items || []).slice(0, 4);
  const dishImg = k => '/resto/dish' + (k % 3 + 1) + '.jpg';
  const cards = feat.length ? `<div class="dgrid">${feat.map((i, k) => `<div class="dish rv" style="--d:${k * .07}s"><div class="ph"><img src="${dishImg(k)}" alt="${esc(i.name)}" loading="lazy"><em class="pr">${esc(i.price)}</em></div><div class="bd"><h3>${esc(i.name)}</h3>${i.desc ? `<p>${esc(i.desc)}</p>` : ''}</div></div>`).join('')}</div>` : '';
  const menu = `<div class="menu">${p.sections.map(s => `<div class="mcat rv"><h3>${esc(s.title)}</h3>${s.items.map(i => `<div class="mrow"><div class="mtop"><b>${esc(i.name)}</b><span class="dots"></span><span class="price">${esc(i.price)}</span></div>${i.desc ? `<div class="dsc">${esc(i.desc)}</div>` : ''}</div>`).join('')}</div>`).join('')}</div>`;
  const hasR = p.rating > 0;
  const fStat = p.stats.find(s => s[1] === (hasR ? 'Рейтинг' : 'Позиций')) || null;
  const fcard = fStat ? `<div class="fcard"><b data-to="${fStat[0]}" data-dec="${fStat[2]}">0</b><span>${hasR ? '★ рейтинг гостей' : 'позиций в меню'}</span></div>` : '';
  const restStats = p.stats.filter(s => s !== fStat);
  const statsRow = restStats.length >= 2 ? `<div class="stats">${restStats.map(([v, t, d], i) => `<div class="st rv" style="--d:${i * .08}s"><b data-to="${v}" data-dec="${d}">0</b><span>${t}</span></div>`).join('')}</div>` : '';
  const html = `${head(p, 'resto', css)}
<div id="hd"><div class="hdin"><a class="brand" href="#top"><span class="flame">🔥</span><span>${esc(p.name)}</span></a><nav class="hnav"><a href="#menu-full">Меню</a><a href="#story">О нас</a><a href="#contacts">Контакты</a></nav>${p.phone ? `<a class="hcta" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.cta)}</a>` : ''}</div></div>
${badge}
<section class="hero" id="top"><div class="hwrap">
<div class="pill">🔥 ${esc(p.niche)}${p.city ? ' · ' + esc(p.city) : ''}</div>
<h1>Приготовлено на огне.<br>Подаётся с <i>душой</i>.</h1>
${p.tagline ? `<p class="sub">${esc(p.tagline)}</p>` : ''}
<div class="btns">${ctaBtns(p, 'b')}<a class="b" href="#menu-full">Изучить меню</a></div>
<div class="meta">${p.address ? `<span>📍 ${esc(p.address)}</span>` : ''}${p.rating ? `<span><b>★ ${esc(p.rating)}</b> · ${p.reviews} ${plural(p.reviews, 'отзыв', 'отзыва', 'отзывов')}</span>` : ''}${p.city ? `<span>${esc(p.city)}</span>` : ''}</div>
</div></section>
<div class="mq"><div class="mq-t">${mq}${mq}</div></div>
${cards ? `<section class="sec" id="menu"><div class="inner"><div class="head rv"><div class="eyebrow">От очага</div><h2>Сегодняшние хиты</h2><p>Несколько блюд, о которых не перестают говорить гости — прямо с кухни.</p></div>${cards}</div></section>` : ''}
<section class="sec alt" id="story"><div class="inner story">
<div class="sphoto rv"><img src="/resto/story.jpg" alt="Кухня на открытом огне" loading="lazy">${fcard}</div>
<div class="txt rv"><div class="eyebrow">Наша история</div><h2 style="font-family:'Playfair Display',Georgia,serif;font-weight:500;font-size:clamp(28px,4vw,42px);margin-top:12px;line-height:1.2">Всё начинается с <i style="color:var(--e4)">огня</i> и свежих продуктов.</h2>${p.about ? `<p>${esc(p.about)}</p>` : ''}
<div class="feat">${p.features.map(f => `<div class="f"><span class="fi">${f[0]}</span><div><b>${esc(f[1])}</b><p>${esc(f[2])}</p></div></div>`).join('')}</div>${statsRow}</div>
</div></section>
<section class="sec" id="menu-full"><div class="inner"><div class="head rv"><div class="eyebrow">Меню</div><h2>${esc(p.sectionsTitle)}</h2><p>Цены и наличие уточняйте при визите — меню меняется каждый день.</p></div>${menu}</div></section>
<section class="sec alt" id="gallery"><div class="inner"><div class="head rv"><div class="eyebrow">Внутри зала</div><h2>Тёплый свет, тёплые тарелки</h2><p>Атмосфера, ради которой возвращаются — зал, кухня и блюда.</p></div>
<div class="gal rv"><img src="/resto/story.jpg" alt="Кухня" loading="lazy"><img src="/resto/dish2.jpg" alt="Блюдо" loading="lazy"><img src="/resto/hero.jpg" alt="Зал" loading="lazy"><img src="/resto/cta.jpg" alt="Огонь" loading="lazy"></div></div></section>
<section class="sec" id="contacts"><div class="inner"><div class="head rv"><div class="eyebrow">Нас найти</div><h2>Заходите <i>в гости</i>.</h2></div>${contactsHtml(p, 'c-row')}</div></section>
<section class="cta"><h2>Голодны? <i>Огонь горит.</i></h2><p>Столик можно забронировать заранее по телефону — или просто загляните, мы всегда рады гостям.</p><div class="btns">${ctaBtns(p, 'b')}</div></section>
<footer>© ${esc(p.name)}${p.city ? ' · ' + esc(p.city) : ''} · Демо-страница, собрана автоматически</footer>
${stick(p)}${JS}</body></html>`;
  return html;
}

const MODELS = { noir, splash, clean, resto };
function render(l, data, niche, model) {
  const p = prep(l, data, niche);
  return (MODELS[model] || noir)(p);
}
module.exports = { render, MODELS: Object.keys(MODELS) };
