/* Игра на вашем сайте: карточка в углу и/или блок на странице.
   <script src="https://АДРЕС-ИГРЫ/widget.js" async></script>
   data-delay="12"  через сколько секунд показать карточку; "off" отключает её
   data-days="7"    на сколько дней скрыть карточку после закрытия
   data-side="left" сторона экрана (по умолчанию right)
   Блок: <div data-di-race></div> в любом месте. Открыть своей кнопкой: ссылка на #race */
(function () {
  var me = document.currentScript; if (!me || window.DIRace) return;
  var base = new URL('.', me.src).href, d = me.dataset, KEY = 'di-race-hidden';
  var delay = d.delay === undefined ? 12 : parseFloat(d.delay), days = parseFloat(d.days) || 7;
  var host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), layer = null, last = null;

  var css = '*{box-sizing:border-box;margin:0}:host{all:initial}button{font:inherit;cursor:pointer}'
    + '.card,.block{background:#323137;border:1px solid #4a484f;color:#f4f3f0;font:16px/1.4 "Inter Tight",Arial,sans-serif}'
    + '.card{position:fixed;z-index:2147483000;bottom:calc(16px + env(safe-area-inset-bottom,0px));width:min(340px,calc(100vw - 32px));border-radius:20px;padding:0 18px 18px;box-shadow:0 14px 44px rgba(0,0,0,.45);animation:in .5s cubic-bezier(.2,.8,.2,1)}'
    + '.card.right{right:16px}.card.left{left:16px}@keyframes in{from{transform:translateY(30px);opacity:0}}'
    + 'img{display:block;width:100%;height:auto;aspect-ratio:960/520}.card img{width:280px;margin:-58px auto 4px}'
    + 'h3{font-size:21px;line-height:1.2;font-weight:700;letter-spacing:-.01em;text-wrap:balance}h3 b{color:#ffd89e;white-space:nowrap}p{margin-top:6px;color:#b9b7b3;font-size:15px}'
    + '.go{display:block;width:100%;min-height:50px;margin-top:14px;border:0;border-radius:12px;background:#d41320;color:#fff;font-size:16px;font-weight:600}.go:hover{background:#ec2532}'
    + '.x{position:absolute;top:6px;right:6px;width:44px;height:44px;border:0;background:none;color:#b9b7b3;padding:12px}.x svg{display:block;width:20px;height:20px;stroke:currentColor;stroke-width:2;stroke-linecap:round}'
    + '.block{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:24px;border-radius:24px;padding:36px 40px;max-width:1160px;margin:0 auto}.block h3{font-size:clamp(26px,3.4vw,42px);line-height:1.1}.block p{font-size:17px;margin-top:12px}.block .go{width:auto;padding:0 36px;margin-top:22px;min-height:56px}'
    + '@media(max-width:700px){.block{grid-template-columns:1fr;gap:8px;padding:16px 20px 22px}.block img{order:-1}.block .go{width:100%}}'
    + '.layer{position:fixed;inset:0;z-index:2147483001;display:flex;flex-direction:column;background:#17181b}.bar{flex:none;height:calc(44px + env(safe-area-inset-top,0px));position:relative}.bar .x{top:auto;bottom:0;color:#f4f3f0}iframe{flex:1;width:100%;border:0;display:block}'
    + ':focus-visible{outline:3px solid #ffd89e;outline-offset:2px}@media(prefers-reduced-motion:reduce){.card{animation:none}}';
  var X = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16"/></svg>';
  var IMG = '<img src="' + base + 'teaser.webp" alt="" width="960" height="520">';
  var TITLE = '<h3>Соберите скидку до <b>10&nbsp;000&nbsp;₽</b> в гонке</h3>';
  var style = function (r) { var s = document.createElement('style'); s.textContent = css; r.appendChild(s); };
  var hidden = function () { try { return +localStorage.getItem(KEY) > Date.now(); } catch (e) { return false; } };
  var hide = function () { try { localStorage.setItem(KEY, Date.now() + days * 864e5); } catch (e) {} var c = root.querySelector('.card'); if (c) c.remove(); };

  function open() {
    if (layer) return;
    hide(); last = document.activeElement;
    var q = new URLSearchParams(location.search); if (!q.get('from')) q.set('from', location.hostname);
    layer = document.createElement('div'); layer.className = 'layer'; layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', 'Игра');
    layer.innerHTML = '<div class="bar"><button class="x" type="button" aria-label="Закрыть игру">' + X + '</button></div>';
    var f = document.createElement('iframe'); f.allow = 'autoplay; clipboard-write'; f.title = 'Заезд за скидкой'; f.src = base + '?' + q;
    layer.appendChild(f); root.appendChild(layer); layer.querySelector('.x').onclick = close; f.onload = function () { f.focus(); };
    layer.dataset.o = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
  }
  function close() {
    if (!layer) return;
    document.documentElement.style.overflow = layer.dataset.o; layer.remove(); layer = null;
    if (last && last.focus) last.focus();
  }
  function card() {
    if (hidden() || layer || root.querySelector('.card')) return;
    var c = document.createElement('div'); c.className = 'card ' + (d.side === 'left' ? 'left' : 'right');
    c.innerHTML = IMG + TITLE + '<p>Пара минут за рулём, и скидка на авто закреплена за вами.</p><button class="go" type="button">Играть</button><button class="x" type="button" aria-label="Закрыть предложение">' + X + '</button>';
    c.querySelector('.go').onclick = open; c.querySelector('.x').onclick = hide; root.appendChild(c);
  }
  function init() {
    style(root); document.body.appendChild(host);
    document.querySelectorAll('[data-di-race]').forEach(function (el) {
      var r = el.attachShadow({ mode: 'open' }); style(r);
      var b = document.createElement('div'); b.className = 'block';
      b.innerHTML = '<div>' + TITLE + '<p>Объезжайте машины и собирайте монеты на трассе Сеул — Москва. Одна монета на счету равна одному рублю скидки.</p><button class="go" type="button">Играть</button></div>' + IMG;
      b.querySelector('.go').onclick = open; r.appendChild(b);
    });
    document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href$="#race"]'); if (a) { e.preventDefault(); open(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    if (delay >= 0) setTimeout(card, delay * 1000);
  }
  window.DIRace = { open: open, close: close };
  document.body ? init() : document.addEventListener('DOMContentLoaded', init);
})();
