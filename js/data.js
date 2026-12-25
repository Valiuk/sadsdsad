'use strict';
// Дані гри: предмети, герої, вороги, острови. Баланс міняється тут.

// Рідкість: 0 — звичайний, 1 — незвичайний, 2 — легендарний
const RARITY = [
  { name: 'Звичайний', color: '#fff3d6' },
  { name: 'Незвичайний', color: '#6fc7b2' },
  { name: 'Легендарний', color: '#ef6a5a' },
];

// icon — вміст SVG 24×24
const ITEMS = {
  wick:    { r: 0, name: 'Сухий ґніт', desc: '+13% швидкості атаки', icon: '<path d="M11 22V9h2v13zM12 1c4 4 3 8 0 8s-4-4 0-8z"/>' },
  pot:     { r: 0, name: 'Мідний казанок', desc: '+28 до здоров’я', icon: '<path d="M3 8h18v2h-1c0 8-3 11-8 11S4 18 4 10H3zM7 4h10v2H7z"/>' },
  boots:   { r: 0, name: 'Вітряні чоботи', desc: '+10% швидкості бігу', icon: '<path d="M8 2h7v11l6 4v4H8zM2 6h4v2H2zM1 11h5v2H1zM3 16h3v2H3z"/>' },
  lens:    { r: 0, name: 'Скалка лінзи', desc: '+9% шансу критичного удару', icon: '<path d="M12 2l8 7-4 13H8L4 9zM12 6l-4 4 4 8z" fill-rule="evenodd"/>' },
  wax:     { r: 0, name: 'Бджолиний віск', desc: '+1,4 здоров’я за секунду', icon: '<path d="M7 2h10l5 10-5 10H7L2 12zm2 5l-3 5 3 5h6l3-5-3-5z" fill-rule="evenodd"/>' },
  resin:   { r: 0, name: 'Смоляний кіготь', desc: '12% шансу підпалити ворога', icon: '<path d="M4 21C3 10 9 3 21 2c-6 4-7 8-8 12-1 5-5 7-9 7z"/>' },
  button:  { r: 0, name: 'Залізний ґудзик', desc: '+7 до броні', icon: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zM8 8h3v3H8zm5 0h3v3h-3zm-5 5h3v3H8zm5 0h3v3h-3z" fill-rule="evenodd"/>' },
  needle:  { r: 0, name: 'Перша голка', desc: '+45% шкоди цілям, які мають понад 85% здоров’я', icon: '<path d="M21 2L8 18l-5 4 3-6L19 1zM3 5h6v2H3zM5 9h3v2H5z"/>' },
  coin:    { r: 0, name: 'Щербата монета', desc: '+14% золота з ворогів', icon: '<path d="M12 2a10 10 0 109 14l-4-1 2-3-3-2 4-3a10 10 0 00-8-5zM10 7h3v10h-3z" fill-rule="evenodd"/>' },
  feather: { r: 1, name: 'Перо чаплі', desc: '+1 стрибок у повітрі', icon: '<path d="M3 22C5 10 11 3 21 2c0 9-5 15-13 16l9-10L5 22z"/>' },
  storm:   { r: 1, name: 'Гроза в пляшці', desc: '18% шансу: блискавка б’є ще 3 цілі', icon: '<path d="M9 1h6v5l4 5v11H5V11l4-5zm4 8l-5 6h3l-1 5 5-7h-3z" fill-rule="evenodd"/>' },
  leech:   { r: 1, name: 'Нитка життя', desc: 'Кожне влучання лікує на 1', icon: '<path d="M12 21C3 15 2 10 3 7c2-5 7-4 9 0 2-4 7-5 9 0 1 3 0 8-9 14z"/>' },
  bloom:   { r: 1, name: 'Порохова квітка', desc: 'Убитий ворог вибухає на 180% шкоди', icon: '<path d="M12 1l3 6 7-2-3 7 3 7-7-2-3 6-3-6-7 2 3-7-3-7 7 2zm0 8a3 3 0 100 6 3 3 0 000-6z" fill-rule="evenodd"/>' },
  glass:   { r: 1, name: 'Поспішний годинник', desc: '−12% перезарядки вмінь', icon: '<path d="M4 1h16v3h-2c0 4-2 6-4 8 2 2 4 4 4 8h2v3H4v-3h2c0-4 2-6 4-8-2-2-4-4-4-8H4z"/>' },
  mirror:  { r: 1, name: 'Дзеркальний щиток', desc: '+32 щита, що відновлюється поза боєм', icon: '<path d="M12 1l9 3v8c0 6-4 9-9 11-5-2-9-5-9-11V4zm0 4L7 7v5l9-6z" fill-rule="evenodd"/>' },
  swarm:   { r: 1, name: 'Рій світляків', desc: '11% шансу випустити самонавідного світляка', icon: '<path d="M7 3a4 4 0 110 8 4 4 0 010-8zm10 4a3 3 0 110 6 3 3 0 010-6zm-6 7a4 4 0 110 8 4 4 0 010-8z"/>' },
  heart:   { r: 2, name: 'Серце маяка', desc: 'Повертає до життя. Згорає після використання', icon: '<path d="M9 2h6l1 5h-1l2 13h2v2H5v-2h2L9 7H8zM1 5l5-1v2zm22 0l-5-1v2z"/>' },
  moon:    { r: 2, name: 'Уламок місяця', desc: 'Влучання вибухають, 45% шкоди довкола', icon: '<path d="M15 1a11 11 0 100 22C8 19 8 5 15 1zm3 6l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>' },
  twin:    { r: 2, name: 'Друга тінь', desc: 'Основна атака повторюється на 60% шкоди', icon: '<path d="M8 2a4 4 0 110 8 4 4 0 010-8zM1 22c0-7 3-10 7-10s7 3 7 10zM16 4a3 3 0 110 6zM17 22c0-4-1-7-2-9 5 0 8 3 8 9z"/>' },
  eclipse: { r: 2, name: 'Затемнення', desc: '+100% критичної шкоди та +10% шансу', icon: '<path d="M12 5a7 7 0 100 14 7 7 0 000-14zM11 0h2v3h-2zm0 21h2v3h-2zM0 11h3v2H0zm21 0h3v2h-3zM3 4l1-1 3 2-2 2zm14 15l2-2 2 3-1 1z"/>' },
};

const HERO = {
  hp: 110, dmg: 12, speed: 8.6, armor: 0, regen: 1, rate: 5.2,
  skills: [
    { key: 'ЛКМ', cd: 0, name: 'Іскра', desc: 'Швидкі постріли світлом' },
    { key: 'ПКМ', cd: 4.5, name: 'Гасова пляшка', desc: 'Вибух на 380% шкоди, що підпалює' },
    { key: 'Q', cd: 4, name: 'Ривок', desc: 'Ривок із невразливістю' },
    { key: 'R', cd: 13, name: 'Зорепад', desc: '14 самонавідних зірок' },
  ],
};

// size — розмір малюнка, y — висота центра тіла над землею, fly — висота польоту
const FOES = {
  beetle: { name: 'Короїд', hp: 62, dmg: 12, speed: 6.6, r: 1.1, cost: 8, y: 1.2, size: 3.4 },
  moth: { name: 'Попільна міль', hp: 38, dmg: 8, speed: 6, r: 1.1, cost: 9, fly: 5, y: 0, size: 3.8 },
  snail: { name: 'Мортирний слимак', hp: 105, dmg: 16, speed: 2.6, r: 1.4, cost: 14, y: 1.6, size: 4.6 },
  stag: { name: 'Рогач', hp: 400, dmg: 26, speed: 5.2, r: 2, cost: 42, y: 2.4, size: 6.6, min: 2 },
  queen: { name: 'Попільна Матка', sub: 'володарка гардеробів', hp: 1900, dmg: 15, speed: 9, r: 3, cost: 160, fly: 9, y: 0, size: 12, boss: 1 },
  elder: { name: 'Дід-Рогач', sub: 'сторож трухлявого пня', hp: 2300, dmg: 22, speed: 6, r: 3.4, cost: 170, y: 4.4, size: 13, boss: 1 },
  snuffer: { name: 'Пан Гасильник', sub: 'той, хто гасить усе', hp: 3100, dmg: 22, speed: 5, r: 3, cost: 220, y: 5.4, size: 15, boss: 1 },
};
const BOSSES = ['queen', 'elder', 'snuffer'];

const ELITES = {
  ember: { name: 'Жаринний', color: 0xff8a5a },
  frost: { name: 'Крижаний', color: 0x8fd8ff },
};

// Єдина карта. Острів поступово переходить від передвечір’я до ночі.
const MAP = {
  name: 'Острів Трьох Маяків', seed: 41,
  ground: [0x7f9f62, 0xb9b765, 0xdfa962], rock: 0xa56d56,
  day: { top: 0x5fa6a2, mid: 0xf2cc92, low: 0xfcebc8, tint: 0xffffff, sun: 0xffefd0, light: 1 },
  night: { top: 0x1c2850, mid: 0x6f4a7c, low: 0xdf8c70, tint: 0xa79cce, sun: 0xb9b0f0, light: .62 },
};

const NIGHT = ['Присмерк', 'Вечір', 'Пізній вечір', 'Північ', 'Глупа ніч', 'Чорна година', 'Темрява дивиться', 'Без світанку'];
