const post = async (name, body) => {
  let r;
  try { r = await fetch(`api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }); }
  catch { throw Object.assign(new Error('Нет связи. Проверьте интернет и попробуйте ещё раз'), { code: 'net' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || 'Ошибка сервера. Попробуйте ещё раз'), { code: j.error });
  return j;
};
// Демо без сервера: та же логика в памяти, номер никуда не отправляется.
function demo() {
  const p = { phone: '', coins: 0, best: 0, runs: 0, max: 10000, discount: 0, promo: 'DI-DEMO26', claimed: false };
  return async (name, b) => {
    if (name === 'session') return { config: { max: 10000, rate: 1, policyUrl: '', managerUrl: '' }, player: null };
    if (name.startsWith('lead')) return { token: 'demo', player: { ...p } };
    if (name === 'start') return { runId: 'demo' };
    if (name === 'finish') { p.coins = Math.min(p.max, p.coins + b.coins); p.discount = p.coins; p.runs++; p.best = Math.max(p.best, b.coins); return { credited: b.coins, player: { ...p } }; }
    p.claimed = true; return { player: { ...p } };
  };
}
export const DEMO = !!window.DI_DEMO;
export const api = DEMO ? demo() : post;
