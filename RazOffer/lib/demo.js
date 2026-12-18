// Генератор демо-сайта: ниша → палитра, ИИ-меню (или фолбэк) → одна из трёх моделей
const fs = require('fs');
const path = require('path');
const { DIR } = require('./store');
const { detect } = require('./niches');
const tpl = require('./demoTpls');

// Фолбэк-меню по нишам — когда ИИ не настроен или не ответил
const FB = {
  food: { tagline: 'Вкусно, уютно и рядом с вами', sections: [
    { title: 'Горячее', items: [{ name: 'Паста карбонара', desc: 'Бекон, сливки, пармезан', price: '420 ₽' }, { name: 'Куриное филе гриль', desc: 'С овощами и соусом', price: '390 ₽' }, { name: 'Бефстроганов', desc: 'С картофельным пюре', price: '450 ₽' }, { name: 'Том ям', desc: 'Креветки, кокосовое молоко', price: '490 ₽' }] },
    { title: 'Салаты', items: [{ name: 'Цезарь с курицей', desc: 'Романо, сухарики, соус', price: '360 ₽' }, { name: 'Греческий', desc: 'Овощи, фета, оливки', price: '320 ₽' }, { name: 'Тёплый с говядиной', desc: 'Микс салата, кунжут', price: '410 ₽' }] },
    { title: 'Напитки', items: [{ name: 'Капучино', desc: '300 мл', price: '190 ₽' }, { name: 'Лимонад домашний', desc: '400 мл', price: '220 ₽' }, { name: 'Чай листовой', desc: 'Чайник 600 мл', price: '250 ₽' }] }] },
  bar: { tagline: 'Коктейли, крафт и отличная компания', sections: [
    { title: 'Коктейли', items: [{ name: 'Негрони', desc: 'Джин, кампари, вермут', price: '450 ₽' }, { name: 'Пина колада', desc: 'Ром, кокос, ананас', price: '420 ₽' }, { name: 'Мохито', desc: 'Ром, лайм, мята', price: '390 ₽' }] },
    { title: 'Закуски', items: [{ name: 'Крылья BBQ', desc: '350 г, соус на выбор', price: '380 ₽' }, { name: 'Сырные палочки', desc: 'С чесночным соусом', price: '320 ₽' }, { name: 'Снек-ассорти', desc: 'К чаю и пиву', price: '290 ₽' }] }] },
  beauty: { tagline: 'Красота, которой хочется делиться', sections: [
    { title: 'Процедуры', items: [{ name: 'Мужская стрижка', desc: 'С мытьём и укладкой', price: '1 200 ₽' }, { name: 'Оформление бороды', desc: 'Стрижка, контур, уход', price: '700 ₽' }, { name: 'Женская стрижка', desc: 'Консультация, мытьё, укладка', price: '1 800 ₽' }, { name: 'Маникюр с покрытием', desc: 'Классический уход', price: '1 900 ₽' }] },
    { title: 'Пакеты', items: [{ name: 'Стрижка + борода', desc: 'Комплекс для мужчин', price: '1 700 ₽' }, { name: 'Первый визит', desc: 'Скидка новым гостям', price: '−15%' }] }] },
  auto: { tagline: 'Честный ремонт, бережное отношение', sections: [
    { title: 'Работы', items: [{ name: 'Компьютерная диагностика', desc: 'Полный отчёт за 15 минут', price: 'от 800 ₽' }, { name: 'Замена масла и фильтров', desc: 'Работа и расходники', price: 'от 1 200 ₽' }, { name: 'Шиномонтаж (4 колеса)', desc: 'Сбалансировка включена', price: 'от 1 600 ₽' }, { name: 'Замена тормозных колодок', desc: 'Передняя ось', price: 'от 1 500 ₽' }] },
    { title: 'Дополнительно', items: [{ name: 'Мойка после ремонта', desc: 'Кузов и салон', price: 'от 500 ₽' }, { name: 'Проверка АКБ и проводки', desc: 'Профилактика', price: 'бесплатно' }] }] },
  med: { tagline: 'Заботимся о здоровье с первого визита', sections: [
    { title: 'Приём', items: [{ name: 'Первичная консультация', desc: 'Осмотр и план лечения', price: 'от 1 500 ₽' }, { name: 'Диагностика', desc: 'Необходимые исследования', price: 'от 1 000 ₽' }, { name: 'Контрольный приём', desc: 'Для наших пациентов', price: 'бесплатно' }] },
    { title: 'Процедуры', items: [{ name: 'Основная процедура', desc: 'По показаниям врача', price: 'от 3 500 ₽' }, { name: 'Срочный приём', desc: 'В день обращения', price: '+30%' }] }] },
  fit: { tagline: 'Форма начинается с первого занятия', sections: [
    { title: 'Абонементы', items: [{ name: 'Пробное занятие', desc: 'Знакомство с залом', price: 'бесплатно' }, { name: 'Абонемент на месяц', desc: 'Безлимит групповых', price: '3 500 ₽' }, { name: 'Абонемент на 3 месяца', desc: 'Выгоднее на 20%', price: '8 900 ₽' }] },
    { title: 'Тренировки', items: [{ name: 'Персональная тренировка', desc: 'Индивидуальный план', price: 'от 2 500 ₽' }, { name: 'Групповая тренировка', desc: 'До 10 человек', price: 'включено' }] }] },
  kids: { tagline: 'Растём, играем и учимся вместе', sections: [
    { title: 'Программы', items: [{ name: 'Развивающий класс', desc: 'Для детей 3–5 лет', price: 'от 1 200 ₽' }, { name: 'Творческая мастерская', desc: 'Рисование, лепка, поделки', price: 'от 900 ₽' }, { name: 'Подготовка к школе', desc: 'Чтение, счёт, письмо', price: 'от 1 500 ₽' }] },
    { title: 'Дополнительно', items: [{ name: 'День рождения', desc: 'Праздник под ключ', price: 'от 6 000 ₽' }, { name: 'Пробное занятие', desc: 'Приходите познакомиться', price: 'бесплатно' }] }] },
  home: { tagline: 'Чисто, аккуратно и в срок', sections: [
    { title: 'Услуги', items: [{ name: 'Генеральная уборка', desc: 'Полный цикл, 2–3 часа', price: 'от 3 500 ₽' }, { name: 'Поддерживающая уборка', desc: 'Регулярно или разово', price: 'от 1 800 ₽' }, { name: 'Мытьё окон', desc: 'Включая рамы и откосы', price: 'от 400 ₽' }] },
    { title: 'Дополнительно', items: [{ name: 'Химчистка мебели', desc: 'Диван, кресла, ковры', price: 'от 1 200 ₽' }, { name: 'Уборка после ремонта', desc: 'Смываем следы стройки', price: 'от 5 000 ₽' }] }] },
  shop: { tagline: 'Свежесть и красота каждый день', sections: [
    { title: 'Каталог', items: [{ name: 'Сезонный букет', desc: 'Из свежих цветов недели', price: 'от 1 500 ₽' }, { name: 'Авторская композиция', desc: 'В коробке или кашпо', price: 'от 2 800 ₽' }, { name: 'Растение в горшке', desc: 'С уходом и инструкцией', price: 'от 900 ₽' }] },
    { title: 'Услуги', items: [{ name: 'Доставка по городу', desc: 'В день заказа', price: 'от 300 ₽' }, { name: 'Подарочное оформление', desc: 'Лента, открытка, упаковка', price: 'бесплатно' }] }] },
  other: { tagline: 'Качественно, вовремя и с гарантией', sections: [
    { title: 'Основные услуги', items: [{ name: 'Консультация', desc: 'Разберёмся в задаче', price: 'бесплатно' }, { name: 'Базовая услуга', desc: 'Самое популярное', price: 'от 1 500 ₽' }, { name: 'Комплекс', desc: 'Всё и сразу со скидкой', price: 'от 3 900 ₽' }] },
    { title: 'Дополнительно', items: [{ name: 'Срочно', desc: 'В день обращения', price: '+30%' }, { name: 'Выезд', desc: 'По городу', price: 'от 500 ₽' }] }] },
};

const MODELS = ['noir', 'splash', 'clean', 'resto', 'detail'];
// Версия шаблонов: при изменении шаблонов поднять — автоотправка сама пересоберёт устаревшие демо
const VER = 3;

async function build(lead, ai, cfg, opts = {}) {
  const niche = detect(lead);
  let data = null;
  try { data = await ai.demoMenu(cfg, lead, niche); } catch { data = null; }
  if (!data?.sections?.length) data = FB[niche.key] || FB.other;
  const model = MODELS.includes(opts.model) ? opts.model : niche.defaultModel;
  const slug = String(lead.gisId || lead.id).replace(/[^\w-]/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  fs.writeFileSync(path.join(DIR, 'demos', slug + '.html'), tpl.render(lead, data, niche, model));
  return { slug, model };
}

// удаляем прошлую версию демо при пересоздании
function remove(url) {
  try {
    const old = String(url || '').split('/d/')[1]?.replace(/\.html$/, '');
    if (old && /^[\w-]+$/.test(old)) fs.unlinkSync(path.join(DIR, 'demos', old + '.html'));
  } catch {}
}

module.exports = { build, remove, MODELS, VER };
