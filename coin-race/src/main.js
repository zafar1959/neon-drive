import { Game, STAGES } from './game.js';
import { Sound } from './audio.js';
import { api, DEMO } from './api.js';
import { formatPhone, phoneOk } from './phone.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const state = { token: null, player: null, config: { max: 10000, rate: 1 }, runId: null, pending: null, tg: null, initData: '' };
let game;

// ── Telegram Mini App: скрипт грузим, только если игра открыта внутри Telegram ──
const hash = new URLSearchParams(location.hash.slice(1));
state.initData = hash.get('tgWebAppData') || '';
const inTelegram = hash.has('tgWebAppVersion') || !!state.initData;
async function loadTelegram() {
  if (!inTelegram) return;
  await new Promise((done) => {
    const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = s.onerror = done; setTimeout(done, 4000); document.head.append(s);
  });
  const w = window.Telegram?.WebApp; if (!w) return;
  state.tg = w; state.initData = w.initData || state.initData;
  try { w.ready(); w.expand(); if (w.isVersionAtLeast('7.7')) w.disableVerticalSwipes(); w.setHeaderColor('#17181b'); w.setBackgroundColor('#17181b'); } catch {}
}
const canContact = () => { try { return !!(state.initData && state.tg?.requestContact && state.tg.isVersionAtLeast('6.9')); } catch { return false; } };

// ── Экраны ──
function show(name) {
  document.body.dataset.screen = name;
  for (const el of document.querySelectorAll('[data-view]')) el.hidden = el.dataset.view !== name;
}
const error = (id, msg) => { const e = $(id); e.textContent = msg || ''; e.hidden = !msg; };
async function busy(btn, fn) { if (btn.disabled) return; btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } }

function setSession(r) { state.token = r.token; state.player = r.player; if (!DEMO && !inTelegram) store.set('di-token', r.token); renderHome(); }

function renderHome() {
  const p = state.player; if (!p) return;
  $('homeSum').textContent = `${fmt(p.discount)} ₽`; $('homeMax').textContent = `из ${fmt(p.max * state.config.rate)} ₽`;
  $('homeHint').textContent = p.coins >= p.max ? 'Максимум собран. Осталось забрать скидку.' : p.runs ? `Лучший заезд: ${fmt(p.best)} монет` : 'Одна монета на дороге даёт 10 к счёту. Три столкновения, и заезд окончен.';
  $('playBtn').hidden = p.coins >= p.max; $('homeClaim').hidden = !p.coins;
  route($('homeRoute'), p.coins / p.max); show('home');
}
function route(el, k) {
  if (!el.children.length) el.innerHTML = '<i class="line"><b></b></i>' + STAGES.map((s) => `<span style="left:${s.at / 100}%"${s.at ? ' class="mid"' : ''}>${s.name}</span>`).join('') + '<span class="end">Москва</span>';
  el.querySelector('b').style.width = `${Math.min(100, k * 100)}%`;
  [...el.querySelectorAll('span')].forEach((s, i) => s.classList.toggle('on', k * 10000 >= (STAGES[i]?.at ?? 10000)));
}

// ── Форма номера ──
const phone = $('phone');
phone.addEventListener('input', (e) => { if (e.inputType?.startsWith('delete') || phone.selectionStart < phone.value.length) return; phone.value = formatPhone(phone.value); error('formErr'); });
phone.addEventListener('blur', () => { phone.value = formatPhone(phone.value); });
$('consent').addEventListener('change', () => error('formErr'));
const source = () => {
  const q = new URLSearchParams(location.search), utm = {};
  for (const [k, v] of q) if (/^utm_|^yclid$|^gclid$/.test(k)) utm[k] = v;
  return { utm, source: q.get('from') || (window.top !== window ? refHost() : '') };
};
const refHost = () => { try { return new URL(document.referrer).hostname; } catch { return ''; } };
const needConsent = () => { if ($('consent').checked) return false; error('formErr', 'Отметьте согласие, чтобы начать'); $('consent').focus(); return true; };

$('leadForm').addEventListener('submit', (e) => {
  e.preventDefault(); state.sound.start();
  phone.value = formatPhone(phone.value);
  if (!phoneOk(phone.value)) { error('formErr', 'Введите номер полностью, например +7 999 123-45-67'); phone.focus(); return; }
  if (needConsent()) return;
  busy($('leadBtn'), async () => {
    try { setSession(await api('lead', { phone: phone.value, consent: true, website: $('website').value, initData: state.initData, ...source() })); phone.blur(); await play(); }
    catch (err) { error('formErr', err.message); }
  });
});
$('contactBtn').addEventListener('click', () => {
  if (needConsent()) return; state.sound.start();
  try {
    state.tg.requestContact((ok, r) => {
      if (!ok) { error('formErr', 'Без номера не получится закрепить скидку. Можно ввести его вручную'); return; }
      const raw = r?.response || (typeof r === 'string' ? r : '');
      busy($('contactBtn'), async () => {
        try { setSession(await api('lead-contact', { initData: state.initData, contact: raw, consent: true })); await play(); }
        catch (err) { error('formErr', err.message); }
      });
    });
  } catch { error('formErr', 'Введите номер вручную'); }
});

// ── Заезд ──
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function play() {
  state.sound.start();
  const { runId } = await api('start', { token: state.token });
  state.runId = runId; error('homeErr');
  game.start(state.player.coins, state.player.max); hud(game); show('game');
  $('help').hidden = false;
  for (const n of ['3', '2', '1']) { $('count').textContent = n; $('count').hidden = false; $('count').getAnimations().forEach((a) => { a.cancel(); a.play(); }); state.sound.beep(); await wait(650); }
  $('count').hidden = true; state.sound.beep(true); game.go(); setTimeout(() => { $('help').hidden = true; }, 2600);
  if (document.hidden) pause(true);
}
const startAgain = (btn, errId) => busy(btn, async () => {
  try { await play(); }
  catch (e) { if (e.code === 'auth') { store.set('di-token', null); state.player = null; show('lead'); error('formErr', e.message); } else error(errId, e.message); }
});
$('playBtn').onclick = () => startAgain($('playBtn'), 'homeErr');
$('againBtn').onclick = () => startAgain($('againBtn'), 'overErr');

let lastRun = -1;
function hud(g) {
  if (g.run !== lastRun) { $('coins').textContent = fmt(g.run); lastRun = g.run; }
  const total = g.wallet + g.run;
  $('hudSum').textContent = `Скидка ${fmt(total * state.config.rate)} ₽`; $('hudBar').style.width = `${Math.min(100, total / g.cap * 100)}%`;
  [...$('lives').children].forEach((el, i) => el.classList.toggle('off', i >= g.lives));
  $('lives').setAttribute('aria-label', `Осталось попыток: ${g.lives}`);
}
let toastT;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1700); }

async function save() {
  const f = state.pending; if (!f) return;
  const r = await api('finish', f); state.pending = null; state.player = r.player; return r;
}
async function over({ coins, why }) {
  state.pending = { token: state.token, runId: state.runId, coins }; state.runId = null;
  await wait(why === 'max' ? 700 : 1100);
  $('overTitle').textContent = why === 'max' ? 'Максимум собран!' : coins ? 'Заезд окончен' : 'Бывает. Ещё раз?';
  $('overCoins').textContent = `+${fmt(coins)}`;
  $('overSum').textContent = '…'; error('overErr'); $('retryBtn').hidden = true; $('overClaim').hidden = $('againBtn').hidden = true;
  show('over'); await settle();
}
async function settle() {
  try {
    const r = await save(), p = state.player;
    if (r) $('overCoins').textContent = `+${fmt(r.credited)}`;
    $('overSum').textContent = `${fmt(p.discount)} ₽`; route($('overRoute'), p.coins / p.max);
    $('overLeft').textContent = p.coins >= p.max ? 'Вы доехали до Москвы с максимальной скидкой.' : `До максимума осталось ${fmt(p.max - p.coins)} монет`;
    $('againBtn').hidden = p.coins >= p.max; $('overClaim').hidden = !p.coins; $('retryBtn').hidden = true; error('overErr');
  } catch (e) { error('overErr', `${e.message}. Монеты не потеряны, отправьте результат ещё раз`); $('retryBtn').hidden = false; }
}
$('retryBtn').onclick = () => busy($('retryBtn'), settle);

// ── Забрать скидку ──
const claim = (btn, errId) => busy(btn, async () => {
  try {
    state.player = (await api('claim', { token: state.token })).player;
    $('promo').textContent = state.player.promo; game.mode = 'show'; $('claimSum').textContent = `Скидка ${fmt(state.player.discount)} ₽`;
    const m = state.config.managerUrl; $('managerLink').hidden = !m; if (m) $('managerLink').href = m;
    $('claimBack').textContent = state.player.coins >= state.player.max ? 'Назад' : 'Собрать больше'; show('claim');
  } catch (e) { error(errId, e.message); }
});
$('homeClaim').onclick = () => claim($('homeClaim'), 'homeErr'); $('overClaim').onclick = () => claim($('overClaim'), 'overErr');
$('claimBack').onclick = renderHome;
$('managerLink').onclick = (e) => { const u = $('managerLink').href; if (state.tg && /^https:\/\/t\.me\//.test(u)) { e.preventDefault(); state.tg.openTelegramLink(u); } };
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(state.player.promo); $('copyBtn').textContent = 'Скопировано'; }
  catch { getSelection().selectAllChildren($('promo')); $('copyBtn').textContent = 'Код выделен'; }
  setTimeout(() => { $('copyBtn').textContent = 'Скопировать'; }, 1800);
};

// ── Пауза, звук, управление ──
function pause(v) { game.pause(v); const on = game.mode === 'pause'; $('pause').hidden = !on; if (on) state.sound.engine(0, false); }
$('pauseBtn').onclick = () => pause(true); $('resumeBtn').onclick = () => pause(false);
document.addEventListener('visibilitychange', () => { if (document.hidden && game?.mode === 'run') pause(true); });
addEventListener('pagehide', () => {           // закрыли посреди заезда: собранное сохраняем
  if (DEMO || !state.runId || !game?.run) return;
  const f = { token: state.token, runId: state.runId, coins: game.run }; state.runId = null;
  navigator.sendBeacon?.('api/finish', JSON.stringify(f));
});
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
const muteIcon = () => { $('muteBtn').classList.toggle('muted', state.sound.muted); $('muteBtn').setAttribute('aria-pressed', state.sound.muted); };
$('muteBtn').onclick = () => { state.sound.toggle(); muteIcon(); };

let touch = null;
const cv = $('scene');
cv.addEventListener('pointerdown', (e) => { if (game.mode === 'run') touch = { id: e.pointerId, x: e.clientX, done: false }; });
addEventListener('pointermove', (e) => { if (!touch || e.pointerId !== touch.id) return; const d = e.clientX - touch.x; if (Math.abs(d) > 26) { game.move(Math.sign(d)); touch.x = e.clientX; touch.done = true; } });
addEventListener('pointerup', (e) => { if (!touch || e.pointerId !== touch.id) return; if (!touch.done) game.move(e.clientX < innerWidth / 2 ? -1 : 1); touch = null; });
addEventListener('pointercancel', () => { touch = null; });
addEventListener('keydown', (e) => {
  if (document.body.dataset.screen !== 'game') return;
  const c = e.code;
  if (c === 'ArrowLeft' || c === 'KeyA') { e.preventDefault(); if (!e.repeat) game.move(-1); }
  else if (c === 'ArrowRight' || c === 'KeyD') { e.preventDefault(); if (!e.repeat) game.move(1); }
  else if (c === 'Escape' || c === 'KeyP') pause(game.mode === 'run');
});

// ── Старт ──
async function boot() {
  state.sound = new Sound(); muteIcon();
  show('loading');
  const fonts = Promise.race([Promise.all([document.fonts?.load('700 20px "Inter Tight Variable"', 'DI'), document.fonts?.load('700 20px "Unbounded Variable"', 'Я1')]).catch(() => {}), wait(1500)]);
  const tg = loadTelegram(); await fonts;
  try {
    game = new Game(cv, state.sound, {
      hud, over, toast, stage: (n) => toast(n),
      hurt: () => { $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); },
      haptic: (k) => { try { state.tg?.HapticFeedback.impactOccurred(k); } catch {} },
    });
    if (window.DI_TEST) window.game = game;
  } catch (e) { console.error(e); $('loadText').textContent = 'Для игры нужен браузер с поддержкой 3D-графики. Откройте страницу в Chrome или Safari.'; return; }
  await tg;
  $('contactBtn').hidden = !canContact(); $('leadBtn').classList.toggle('ghost', canContact()); $('demoNote').hidden = !DEMO;
  try {
    const r = await api('session', state.initData ? { initData: state.initData } : { token: store.get('di-token') });
    state.config = r.config;
    $('maxSum').textContent = fmt(r.config.max * r.config.rate);
    if (r.config.policyUrl) { const a = document.createElement('a'); a.href = r.config.policyUrl; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'обработкой персональных данных'; $('policy').replaceChildren(a); }
    if (r.player) return setSession(r);
  } catch (e) { if (e.code !== 'net') state.initData = e.code === 'telegram' ? '' : state.initData; error('formErr', e.message); $('contactBtn').hidden = !canContact(); }
  show('lead');
}
boot();
