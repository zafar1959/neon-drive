import { createHmac, timingSafeEqual } from 'node:crypto';

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const num = (n) => Number(n).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ');

/** Проверка подписи данных Mini App (initData и ответа requestContact). */
export function verifyWebAppData(raw, botToken, nowMs, maxAgeSec = 86400) {
  if (!botToken || typeof raw !== 'string' || raw.length > 8192) return null;
  const params = new URLSearchParams(raw), hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete('hash');
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const mine = createHmac('sha256', key).update(check).digest();
  if (!timingSafeEqual(mine, Buffer.from(hash, 'hex'))) return null;
  const age = nowMs / 1000 - Number(params.get('auth_date'));
  if (!(age < maxAgeSec && age > -300)) return null;
  const out = Object.fromEntries(params);
  for (const k of ['user', 'contact']) if (out[k]) try { out[k] = JSON.parse(out[k]); } catch { return null; }
  return out;
}

export function leadText(p, cfg) {
  const utm = JSON.parse(p.utm || '{}');
  const lines = [
    p.claimed_at ? '🔥 <b>Лид из игры: хочет забрать скидку</b>' : '🏁 <b>Новый лид из игры</b>', '',
    `Телефон: <b>${esc(p.phone)}</b>${p.verified ? ' (подтверждён Telegram)' : ''}`,
  ];
  if (p.name) lines.push(`Имя: ${esc(p.name)}`);
  if (p.tg_username) lines.push(`Telegram: @${esc(p.tg_username)}`);
  lines.push(`Откуда: ${p.channel === 'telegram' ? 'Telegram-бот' : 'сайт'}${p.source ? `, ${esc(p.source)}` : ''}`);
  for (const [k, v] of Object.entries(utm)) lines.push(`${k}: ${esc(v)}`);
  lines.push('', p.runs ? `Монеты: <b>${num(p.coins)}</b> из ${num(cfg.maxCoins)}, заездов: ${p.runs}` : 'Ещё не играл(а)',
    `Скидка: <b>${num(Math.floor(p.coins * cfg.coinRate))} ₽</b>`, `Промокод: <code>${p.promo}</code>`);
  return lines.join('\n');
}

export function createTelegram(core, log = console) {
  const { cfg } = core;
  let stopped = false, offset = 0, abort = null;

  async function call(method, body, { signal, form } = {}) {
    const res = await fetch(`${cfg.telegramApi}/bot${cfg.botToken}/${method}`, {
      method: 'POST', signal: signal ?? AbortSignal.timeout(15000),
      ...(form ? { body: form } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
    const j = await res.json();
    if (!j.ok) { const e = new Error(`${method}: ${j.description}`); e.code = j.error_code; e.retryAfter = j.parameters?.retry_after; throw e; }
    return j.result;
  }
  const say = (chat_id, text, extra = {}) => call('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
  const safeErr = (e) => String(e?.message ?? e).replaceAll(cfg.botToken, '***');

  // ── Очередь уведомлений: лид уже в базе, поэтому сбой Telegram его не теряет ──
  async function deliver(job) {
    const p = core.byId(job.player_id), chat = cfg.leadsChatId, text = leadText(p, cfg);
    if (job.kind === 'claim') {
      await say(chat, text, p.lead_message_id ? { reply_parameters: { message_id: p.lead_message_id, allow_sending_without_reply: true } } : {});
    } else if (job.kind === 'update' && p.lead_message_id) {
      try { await call('editMessageText', { chat_id: chat, message_id: p.lead_message_id, text, parse_mode: 'HTML' }); }
      catch (e) { if (e.code !== 400) throw e; }        // «текст не изменился» или сообщение удалено
    } else if (!p.lead_message_id) {
      core.setLeadMessage(p.id, (await say(chat, text)).message_id);
    }
  }
  let flushing = null;
  function flush() {
    if (!cfg.botToken || !cfg.leadsChatId) return Promise.resolve();
    return flushing ||= (async () => {
      for (const job of core.dueJobs()) {
        try { await deliver(job); core.doneJob(job); }
        catch (e) {
          log.error('Telegram, уведомление:', safeErr(e));
          core.retryJob(job, e.retryAfter ? e.retryAfter * 1000 : Math.min(3600e3, 5000 * 2 ** job.tries));
        }
      }
    })().finally(() => { flushing = null; });
  }

  // ── Бот ──
  const canPlay = cfg.publicUrl.startsWith('https://');
  const playKb = () => (canPlay ? { reply_markup: { inline_keyboard: [[{ text: 'Играть', web_app: { url: cfg.publicUrl } }]] } } : {});
  const max = num(Math.floor(cfg.maxCoins * cfg.coinRate));

  async function askContact(chat) {
    const pol = cfg.policyUrl ? `<a href="${esc(cfg.policyUrl).replace(/"/g, '&quot;')}">обработку персональных данных</a>` : 'обработку персональных данных';
    await say(chat, `<b>Заезд за скидкой до ${max} ₽</b>\n\nСобирайте монеты на дороге из Сеула в Москву. Чем больше монет, тем больше скидка на авто.\n\nЧтобы закрепить скидку за вами, отправьте номер кнопкой ниже. Отправляя номер, вы соглашаетесь на ${pol}.`, {
      reply_markup: { keyboard: [[{ text: 'Отправить номер и начать', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }
  const askPlay = (chat, p) => say(chat, p.runs
    ? `Ваша скидка: <b>${num(Math.floor(p.coins * cfg.coinRate))} ₽</b> из ${max} ₽\nПромокод: <code>${p.promo}</code>`
    : `Номер принят. Ваш промокод: <code>${p.promo}</code>\nВперёд за монетами!`, playKb());

  const csv = () => {
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const rows = core.all().map((p) => [p.created_at, p.phone, p.verified ? 'да' : 'нет', p.name, p.tg_username, p.channel, p.source, ...['utm_source', 'utm_medium', 'utm_campaign'].map((k) => JSON.parse(p.utm || '{}')[k]), p.coins, Math.floor(p.coins * cfg.coinRate), p.runs, p.promo, p.claimed_at]);
    return '\ufeff' + [['Дата', 'Телефон', 'Подтверждён', 'Имя', 'Telegram', 'Канал', 'Источник', 'utm_source', 'utm_medium', 'utm_campaign', 'Монеты', 'Скидка, ₽', 'Заезды', 'Промокод', 'Запросил скидку'], ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  };

  async function handle(update) {
    const m = update.message; if (!m) return;
    const chat = m.chat.id, text = m.text || '', cmd = text.match(/^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/);
    if (cmd?.[1] === 'id') return void await say(chat, `ID этого чата: <code>${chat}</code>`);
    if (String(chat) === String(cfg.leadsChatId) && cmd) {
      if (cmd[1] === 'stats') {
        const a = core.all(), day = new Date(core.now() - 86400e3).toISOString(), n = (f) => a.filter(f).length;
        return void await say(chat, `<b>Игра: статистика</b>\n\nЛидов всего: <b>${a.length}</b>\nЗа 24 часа: <b>${n((p) => p.created_at > day)}</b>\nИз Telegram: ${n((p) => p.channel === 'telegram')}, с сайта: ${n((p) => p.channel === 'web')}\nСыграли: ${n((p) => p.runs)}\nСобрали максимум: ${n((p) => p.coins >= cfg.maxCoins)}\nЗапросили скидку: ${n((p) => p.claimed_at)}`);
      }
      if (cmd[1] === 'leads') {
        const f = new FormData(); f.set('chat_id', String(chat)); f.set('document', new Blob([csv()], { type: 'text/csv' }), 'leads.csv');
        return void await call('sendDocument', null, { form: f });
      }
    }
    if (m.chat.type !== 'private') return;
    if (m.contact) {
      if (m.contact.user_id !== m.from.id) return void await say(chat, 'Нужен именно ваш номер. Нажмите кнопку «Отправить номер и начать».');
      const { player } = core.upsertLead({
        phone: '+' + String(m.contact.phone_number).replace(/\D/g, ''), consent: true, channel: 'telegram', verified: true, source: core.startSource(m.from.id),
        name: [m.from.first_name, m.from.last_name].filter(Boolean).join(' '), tg: { id: m.from.id, username: m.from.username },
      });
      await say(chat, 'Спасибо!', { reply_markup: { remove_keyboard: true } });
      await askPlay(chat, player); flush(); return;
    }
    if (cmd?.[1] === 'start' && cmd[2]) core.saveStart(m.from.id, cmd[2]);
    const p = core.byTg(m.from.id);
    await (p ? askPlay(chat, p) : askContact(chat));
  }

  async function poll() {
    while (!stopped) {
      try {
        abort = new AbortController();
        const ups = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(40000)]) });
        for (const u of ups) { offset = u.update_id + 1; try { await handle(u); } catch (e) { log.error('Telegram, сообщение:', safeErr(e)); } }
      } catch (e) { if (!stopped) { log.error('Telegram, опрос:', safeErr(e)); await new Promise((r) => setTimeout(r, 4000)); } }
    }
  }

  let timer;
  return {
    flush, handle,
    async start() {
      if (!cfg.botToken) { log.warn('BOT_TOKEN не задан: лиды сохраняются в базу, но в Telegram не уходят.'); return; }
      if (!cfg.leadsChatId) log.warn('LEADS_CHAT_ID не задан: напишите боту /id в нужном чате и добавьте значение в настройки.');
      timer = setInterval(flush, 3000);
      poll();
      try {
        await call('deleteWebhook');
        await call('setMyCommands', { commands: [{ command: 'start', description: 'Играть и собирать скидку' }] });
        if (canPlay) await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Играть', web_app: { url: cfg.publicUrl } } });
      } catch (e) { log.error('Telegram, настройка бота:', safeErr(e)); }
    },
    stop() { stopped = true; clearInterval(timer); abort?.abort(); },
  };
}
