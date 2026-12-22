const e = process.env;
const int = (v, d) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d);
export function loadConfig(env = e) {
  return {
    port: int(env.PORT, 3000),
    publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
    dbPath: env.DB_PATH || './data/leads.db',
    botToken: env.BOT_TOKEN || '',
    leadsChatId: env.LEADS_CHAT_ID || '',
    telegramApi: (env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, ''),
    trustProxy: env.TRUST_PROXY === '1',
    maxCoins: int(env.MAX_COINS, 10000),
    coinRate: int(env.COIN_RATE, 1),            // сколько ₽ скидки даёт одна монета
    policyUrl: env.POLICY_URL || '',
    managerUrl: env.MANAGER_URL || '',
  };
}
