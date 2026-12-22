import { createHash, randomBytes, randomInt } from 'node:crypto';

export class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

/** +79991234567 или null. Российские номера понимаем в любом виде, остальные — в международном. */
export function normalizePhone(raw) {
  const s = String(raw ?? '').trim();
  if (s.length > 32 || /[^\d\s()+.\-]/.test(s)) return null;
  let d = s.replace(/\D/g, '');
  const intl = s.startsWith('+');
  if (!intl && d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  if (!intl && d.length === 10 && d[0] === '9') d = '7' + d;
  if (d[0] === '7' ? !/^7[3-9]\d{9}$/.test(d) : !(d.length >= 10 && d.length <= 15 && d[0] !== '0')) return null;
  if (/^\d?(\d)\1{8,}$/.test(d)) return null;
  return '+' + d;
}
export const maskPhone = (p) => p.slice(0, 2) + ' ••• ••• ' + p.slice(-4, -2) + '-' + p.slice(-2);

const clean = (v, n) => (v == null ? null : String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) || null);
const sha = (t) => createHash('sha256').update(t).digest('hex');
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RUN_TTL = 60 * 60 * 1000, UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'yclid', 'gclid'];

export function createCore(db, cfg, now = () => Date.now()) {
  const q = (s) => db.prepare(s);
  const iso = () => new Date(now()).toISOString();
  const byId = (id) => q('SELECT * FROM players WHERE id = ?').get(id);

  const enqueue = (kind, playerId, delay = 0) => q(`INSERT INTO outbox (kind, player_id, next_at) VALUES (?, ?, ?)
      ON CONFLICT(kind, player_id) DO UPDATE SET next_at = excluded.next_at, tries = 0`).run(kind, playerId, now() + delay);

  const view = (p) => ({
    phone: maskPhone(p.phone), name: p.name, coins: p.coins, best: p.best, runs: p.runs, max: cfg.maxCoins,
    discount: Math.floor(p.coins * cfg.coinRate), promo: p.promo, claimed: !!p.claimed_at,
  });
  const publicConfig = () => ({ max: cfg.maxCoins, rate: cfg.coinRate, policyUrl: cfg.policyUrl, managerUrl: cfg.managerUrl });

  function promo() {
    for (;;) {
      const c = 'DI-' + Array.from({ length: 6 }, () => ABC[randomInt(ABC.length)]).join('');
      if (!q('SELECT 1 FROM players WHERE promo = ?').get(c)) return c;
    }
  }
  function issueToken(playerId) {
    const token = randomBytes(24).toString('base64url');
    q('INSERT INTO sessions VALUES (?, ?, ?)').run(sha(token), playerId, now());
    return token;
  }
  function auth(token) {
    const row = typeof token === 'string' && token.length < 100 && q('SELECT player_id FROM sessions WHERE token_hash = ?').get(sha(token));
    if (!row) throw new ApiError(401, 'auth', 'Введите номер телефона ещё раз');
    return byId(row.player_id);
  }

  /** Создаёт лид или находит существующий по номеру. */
  function upsertLead({ phone, consent, channel, source, utm, name, tg, verified }) {
    const ph = normalizePhone(phone);
    if (!ph) throw new ApiError(400, 'phone', 'Проверьте номер телефона');
    if (consent !== true) throw new ApiError(400, 'consent', 'Нужно согласие на обработку данных');
    const u = {}; for (const k of UTM) { const v = clean(utm?.[k], 120); if (v) u[k] = v; }
    let p = q('SELECT * FROM players WHERE phone = ?').get(ph), isNew = false;
    if (tg) q('UPDATE players SET tg_id = NULL WHERE tg_id = ? AND phone <> ?').run(tg.id, ph);
    if (!p) {
      isNew = true;
      const r = q(`INSERT INTO players (phone, verified, name, tg_id, tg_username, channel, source, utm, consent_at, promo, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(ph, verified ? 1 : 0, clean(name, 80), tg?.id ?? null, clean(tg?.username, 40), channel, clean(source, 80), JSON.stringify(u), iso(), promo(), iso());
      p = byId(r.lastInsertRowid); enqueue('lead', p.id);
    } else if (tg) {
      q('UPDATE players SET tg_id = ?, tg_username = ?, name = COALESCE(?, name), verified = MAX(verified, ?) WHERE id = ?')
        .run(tg.id, clean(tg.username, 40), clean(name, 80), verified ? 1 : 0, p.id);
      p = byId(p.id); enqueue('update', p.id);
    }
    return { player: p, isNew };
  }

  function startRun(player) {
    if (player.coins >= cfg.maxCoins) throw new ApiError(409, 'max', 'Максимальная скидка уже собрана');
    const id = randomBytes(16).toString('base64url');
    q('INSERT INTO runs (id, player_id, started_at) VALUES (?,?,?)').run(id, player.id, now());
    return id;
  }

  /** Монеты считает игра, но сервер принимает не больше, чем реально собрать за прошедшее время. */
  function finishRun(player, runId, coins) {
    const run = typeof runId === 'string' && q('SELECT * FROM runs WHERE id = ? AND player_id = ?').get(runId, player.id);
    if (!run) throw new ApiError(404, 'run', 'Заезд не найден');
    if (run.finished_at) return { player, credited: run.credited };
    const n = Number(coins);
    if (!Number.isInteger(n) || n < 0 || n % 10 !== 0) throw new ApiError(400, 'coins', 'Некорректный результат');
    const ms = now() - run.started_at;
    const possible = ms > RUN_TTL ? 0 : Math.floor((ms / 1000) * 7) * 10;
    // игра стартует после отсчёта, поэтому честный результат всегда ниже этого потолка
    const credited = Math.min(n, possible, cfg.maxCoins - player.coins);
    db.exec('BEGIN');
    try {
      q('UPDATE runs SET finished_at = ?, credited = ? WHERE id = ?').run(now(), credited, runId);
      q('UPDATE players SET coins = coins + ?, best = MAX(best, ?), runs = runs + 1 WHERE id = ?').run(credited, credited, player.id);
      enqueue('update', player.id, 5000);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { player: byId(player.id), credited };
  }

  function claim(player) {
    if (!player.coins) throw new ApiError(400, 'empty', 'Сначала соберите монеты');
    if (!player.claimed_at) { q('UPDATE players SET claimed_at = ? WHERE id = ?').run(iso(), player.id); enqueue('claim', player.id); }
    return byId(player.id);
  }

  return {
    db, cfg, now, byId, view, publicConfig, issueToken, auth, upsertLead, startRun, finishRun, claim, enqueue,
    byTg: (id) => q('SELECT * FROM players WHERE tg_id = ?').get(id),
    saveStart: (id, src) => q('INSERT INTO tg_starts VALUES (?, ?) ON CONFLICT(tg_id) DO UPDATE SET source = excluded.source').run(id, clean(src, 80)),
    startSource: (id) => q('SELECT source FROM tg_starts WHERE tg_id = ?').get(id)?.source ?? null,
    all: () => q('SELECT * FROM players ORDER BY id DESC').all(),
    dueJobs: () => q('SELECT * FROM outbox WHERE next_at <= ? ORDER BY id LIMIT 20').all(now()),
    // задание удаляем, только если его не перепланировали, пока оно отправлялось
    doneJob: (j) => q('DELETE FROM outbox WHERE id = ? AND next_at = ?').run(j.id, j.next_at),
    retryJob: (j, wait) => q('UPDATE outbox SET tries = tries + 1, next_at = ? WHERE id = ? AND next_at = ?').run(now() + wait, j.id, j.next_at),
    setLeadMessage: (id, mid) => q('UPDATE players SET lead_message_id = ? WHERE id = ?').run(mid, id),
  };
}
