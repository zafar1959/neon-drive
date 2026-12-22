import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createCore } from './core.js';
import { createTelegram } from './telegram.js';
import { createApp } from './app.js';

const cfg = loadConfig(), db = openDb(cfg.dbPath), core = createCore(db, cfg), telegram = createTelegram(core);
const server = createApp(core, telegram).listen(cfg.port, () => console.log(`Игра запущена: http://localhost:${cfg.port}`));
telegram.start();
if (!cfg.policyUrl) console.warn('POLICY_URL не задан: добавьте ссылку на политику обработки персональных данных.');
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { telegram.stop(); server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections(); });
