import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError } from './core.js';
import { verifyWebAppData } from './telegram.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

function limiter(max, windowMs, now) {
  const hits = new Map();
  return (key) => {
    const t = now(); if (hits.size > 5000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    let h = hits.get(key); if (!h || h.until < t) hits.set(key, h = { n: 0, until: t + windowMs });
    if (++h.n > max) throw new ApiError(429, 'rate', 'Слишком много попыток. Попробуйте позже');
  };
}

export function createApp(core, telegram, log = console) {
  const { cfg } = core, leadLimit = limiter(20, 3600e3, core.now), apiLimit = limiter(240, 60e3, core.now);
  const session = (p) => ({ token: core.issueToken(p.id), player: core.view(p) });
  const tgData = (raw) => {
    const d = verifyWebAppData(raw, cfg.botToken, core.now());
    if (!d?.user?.id) throw new ApiError(401, 'telegram', 'Откройте игру из Telegram заново');
    return d;
  };
  const tgName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ');

  const routes = {
    session(b) {
      let player = null, token;
      if (b.initData) { const p = core.byTg(tgData(b.initData).user.id); if (p) ({ player, token } = session(p)); }
      else if (b.token) try { player = core.view(core.auth(b.token)); token = b.token; } catch {}
      return { config: core.publicConfig(), player, token };
    },
    lead(b, ip) {
      leadLimit(ip);
      if (b.website) throw new ApiError(400, 'bot', 'Не удалось отправить');      // поле-ловушка для ботов
      const d = b.initData ? tgData(b.initData) : null;
      const { player } = core.upsertLead({
        phone: b.phone, consent: b.consent, utm: b.utm, channel: d ? 'telegram' : 'web', source: d ? d.start_param || core.startSource(d.user.id) : b.source,
        ...(d && { name: tgName(d.user), tg: { id: d.user.id, username: d.user.username } }),
      });
      telegram.flush(); return session(player);
    },
    'lead-contact'(b, ip) {
      leadLimit(ip);
      const d = tgData(b.initData), c = verifyWebAppData(b.contact, cfg.botToken, core.now())?.contact;
      if (!c || c.user_id !== d.user.id) throw new ApiError(400, 'contact', 'Не удалось получить номер. Введите его вручную');
      const { player } = core.upsertLead({
        phone: '+' + String(c.phone_number).replace(/\D/g, ''), consent: b.consent, channel: 'telegram', verified: true,
        source: d.start_param || core.startSource(d.user.id), name: tgName(d.user), tg: { id: d.user.id, username: d.user.username },
      });
      telegram.flush(); return session(player);
    },
    start: (b) => ({ runId: core.startRun(core.auth(b.token)) }),
    finish(b) { const { player, credited } = core.finishRun(core.auth(b.token), b.runId, b.coins); return { credited, player: core.view(player) }; },
    claim(b) { const p = core.claim(core.auth(b.token)); telegram.flush(); return { player: core.view(p) }; },
  };

  async function body(req) {
    let s = ''; req.setEncoding('utf8');
    for await (const c of req) { s += c; if (s.length > 20000) throw new ApiError(413, 'size', 'Слишком большой запрос'); }
    try { const j = JSON.parse(s || '{}'); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch {}
    throw new ApiError(400, 'json', 'Некорректный запрос');
  }
  const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

  return http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/health') return json(res, 200, { ok: true });
      if (path.startsWith('/api/')) {
        const name = path.slice(5);
        if (req.method !== 'POST' || !Object.hasOwn(routes, name)) throw new ApiError(404, 'route', 'Не найдено');
        const ip = (cfg.trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
        apiLimit(ip);
        return json(res, 200, routes[name](await body(req), ip));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'method', 'Не поддерживается');
      const rel = normalize(decodeURIComponent(path === '/' ? '/index.html' : path)), file = join(PUBLIC, rel);
      if (!file.startsWith(PUBLIC.endsWith(sep) ? PUBLIC : PUBLIC + sep)) throw new ApiError(404, 'file', 'Не найдено');
      let st; try { st = statSync(file); } catch {} if (!st?.isFile()) throw new ApiError(404, 'file', 'Не найдено');
      const tag = `"${st.size}-${Math.floor(st.mtimeMs)}"`;
      const h = { 'content-type': TYPES[extname(file)] || 'application/octet-stream', etag: tag, 'cache-control': extname(file) === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' };
      if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
      const gz = `${file}.gz`; let gs; if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) try { gs = statSync(gz); } catch {}
      if (gs) { h['content-encoding'] = 'gzip'; h.vary = 'accept-encoding'; }
      h['content-length'] = (gs || st).size; res.writeHead(200, h);
      if (req.method === 'HEAD') return res.end();
      createReadStream(gs ? gz : file).pipe(res);
    } catch (e) {
      if (e instanceof URIError) e = new ApiError(400, 'url', 'Некорректный адрес');
      if (!(e instanceof ApiError)) log.error(e);
      if (!res.headersSent) json(res, e.status || 500, { error: e.code && e.status ? e.code : 'server', message: e.status ? e.message : 'Ошибка сервера. Попробуйте ещё раз' }); else res.end();
    }
  });
}
