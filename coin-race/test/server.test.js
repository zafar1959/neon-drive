import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { createCore, normalizePhone } from '../server/core.js';
import { createTelegram, verifyWebAppData } from '../server/telegram.js';
import { createApp } from '../server/app.js';

const TOKEN = '123:TEST', LEADS = '-100500', quiet = { log() {}, warn() {}, error() {} };
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
function sign(o) {
  const p = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]));
  const key = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.hash = createHmac('sha256', key).update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('\n')).digest('hex');
  return new URLSearchParams(p).toString();
}

async function setup(t) {
  const sent = [], net = { down: false }; let mid = 0;
  const tgServer = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c;
    const method = q.url.split('/').pop();
    if (net.down) { r.statusCode = 502; return r.end('{"ok":false,"error_code":502,"description":"down"}'); }
    sent.push({ method, body: q.headers['content-type'].includes('json') ? JSON.parse(b) : b });
    r.end(JSON.stringify({ ok: true, result: { message_id: ++mid } }));
  });
  const telegramApi = await listen(tgServer), clock = { t: Date.parse('2026-12-22T10:00:00Z') };
  const cfg = { ...loadConfig({}), botToken: TOKEN, leadsChatId: LEADS, telegramApi, publicUrl: 'https://game.example', maxCoins: 10000 };
  const core = createCore(openDb(':memory:'), cfg, () => clock.t), tg = createTelegram(core, quiet), app = createApp(core, tg, quiet), base = await listen(app);
  t.after(() => { app.close(); tgServer.close(); app.closeAllConnections(); tgServer.closeAllConnections(); });
  const api = async (n, b) => { const r = await fetch(`${base}/api/${n}`, { method: 'POST', body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
  const flush = async (ms = 0) => { await tg.flush(); clock.t += ms; await tg.flush(); };
  return { sent, net, clock, core, tg, api, base, flush, auth: () => Math.floor(clock.t / 1000) };
}

test('номера приводятся к единому виду, мусор отсекается', () => {
  for (const v of ['+7 999 123-45-67', '89991234567', '9991234567', '7 (999) 123 45 67']) assert.equal(normalizePhone(v), '+79991234567');
  assert.equal(normalizePhone('+82 10 1234 5678'), '+821012345678');
  for (const v of ['', '123', '+7 999 123', 'abc', '+7 000 000-00-00', '77777777777', null, {}]) assert.equal(normalizePhone(v), null, String(v));
});

test('сайт: лид уходит в Telegram до старта, монеты обновляют то же сообщение', async (t) => {
  const s = await setup(t);
  assert.equal((await s.api('start', { token: 'нет' })).status, 401);
  assert.equal((await s.api('lead', { phone: '89991234567' })).error, 'consent');
  assert.equal((await s.api('lead', { phone: '8999', consent: true })).error, 'phone');
  const l = await s.api('lead', { phone: '8 999 123-45-67', consent: true, utm: { utm_source: 'vk<b>', evil: 'x' } });
  await s.flush();
  const m = s.sent.find((x) => x.method === 'sendMessage').body;
  assert.equal(m.chat_id, LEADS); assert.match(m.text, /\+79991234567/); assert.match(m.text, /vk&lt;b&gt;/); assert.doesNotMatch(m.text, /evil/);
  const { runId } = await s.api('start', { token: l.token }); s.clock.t += 60000;
  const f = await s.api('finish', { token: l.token, runId, coins: 1200 });
  assert.equal(f.player.coins, 1200); assert.equal(f.player.discount, 1200);
  assert.equal((await s.api('finish', { token: l.token, runId, coins: 1200 })).player.coins, 1200, 'повтор не начисляет второй раз');
  await s.flush(6000);
  assert.match(s.sent.find((x) => x.method === 'editMessageText').body.text, /1 200/);
  const again = await s.api('lead', { phone: '+79991234567', consent: true });
  assert.equal(again.player.coins, 1200); await s.flush();
  assert.equal(s.sent.filter((x) => x.method === 'sendMessage').length, 1, 'дубля лида нет');
  await s.api('claim', { token: l.token }); await s.flush();
  assert.match(s.sent.at(-1).body.text, /хочет забрать скидку/);
});

test('накрутка ограничена временем заезда и потолком 10 000', async (t) => {
  const s = await setup(t), { token } = await s.api('lead', { phone: '89991234567', consent: true });
  let r = await s.api('start', { token }); s.clock.t += 10000;
  assert.equal((await s.api('finish', { token, runId: r.runId, coins: 10000 })).credited, 700);
  r = await s.api('start', { token });
  for (const coins of [-10, 1.5, 'x', 15]) assert.equal((await s.api('finish', { token, runId: r.runId, coins })).status, 400);
  s.clock.t += 30 * 60000;
  assert.equal((await s.api('finish', { token, runId: r.runId, coins: 90000 })).player.coins, 10000);
  assert.equal((await s.api('start', { token })).error, 'max');
  const other = await s.api('lead', { phone: '89991234568', consent: true });
  assert.equal((await s.api('finish', { token: other.token, runId: r.runId, coins: 10 })).status, 404);
});

test('сбой Telegram не теряет лид', async (t) => {
  const s = await setup(t); s.net.down = true;
  assert.equal((await s.api('lead', { phone: '89991234567', consent: true })).status, 200);
  await s.flush(); assert.equal(s.sent.length, 0);
  s.net.down = false; await s.flush(6000);
  assert.match(s.sent[0].body.text, /Новый лид/);
});

test('Mini App: подпись проверяется, номер берётся из подписанного ответа', async (t) => {
  const s = await setup(t), user = { id: 42, first_name: 'Анна', username: 'anna' };
  const initData = sign({ user, auth_date: s.auth(), start_param: 'post1' });
  assert.ok(verifyWebAppData(initData, TOKEN, s.clock.t));
  assert.equal(verifyWebAppData(initData.replace('anna', 'eva'), TOKEN, s.clock.t), null);
  assert.equal(verifyWebAppData(initData, TOKEN, s.clock.t + 2 * 86400e3), null);
  assert.equal((await s.api('session', { initData: 'hash=1' })).status, 401);
  assert.equal((await s.api('session', { initData })).player, null);
  const c = (id) => sign({ contact: { user_id: id, phone_number: '79990001122', first_name: 'Анна' }, auth_date: s.auth() });
  assert.equal((await s.api('lead-contact', { initData, contact: c(7), consent: true })).error, 'contact');
  assert.equal((await s.api('lead-contact', { initData, contact: c(42), consent: true })).status, 200);
  await s.flush(); assert.match(s.sent.at(-1).body.text, /подтверждён Telegram[\s\S]*@anna[\s\S]*post1/);
  assert.equal((await s.api('session', { initData })).player.coins, 0, 'при повторном входе номер не спрашиваем');
});

test('бот: сначала номер, потом кнопка игры', async (t) => {
  const s = await setup(t), msg = (o) => s.tg.handle({ message: { chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Олег' }, ...o } });
  await msg({ text: '/start vk_ads' });
  assert.equal(s.sent.at(-1).body.reply_markup.keyboard[0][0].request_contact, true);
  await msg({ contact: { user_id: 99, phone_number: '79990001122' } });
  assert.equal(s.core.all().length, 0, 'чужой контакт не принимаем');
  await msg({ contact: { user_id: 42, phone_number: '79990001122' } }); await s.flush();
  assert.ok(s.sent.some((x) => x.body.reply_markup?.inline_keyboard?.[0][0].web_app.url === 'https://game.example'));
  assert.ok(s.sent.some((x) => x.body.chat_id === LEADS && /vk_ads/.test(x.body.text)));
  await msg({ text: '/leads' }); assert.ok(!s.sent.some((x) => x.method === 'sendDocument'), 'посторонним выгрузка недоступна');
  await s.tg.handle({ message: { chat: { id: Number(LEADS), type: 'supergroup' }, from: { id: 1 }, text: '/leads' } });
  assert.match(s.sent.at(-1).body, /79990001122/);
});

test('статика отдаётся, файлы сервера наружу не попадают', async (t) => {
  const s = await setup(t);
  assert.equal((await fetch(s.base)).status, 200);
  for (const p of ['/..%2fserver%2fdb.js', '/%2e%2e/package.json', '/.env']) assert.equal((await fetch(s.base + p)).status, 404, p);
  assert.equal((await fetch(`${s.base}/%`)).status, 400);
  assert.equal((await fetch(`${s.base}/api/constructor`, { method: 'POST' })).status, 404);
});
