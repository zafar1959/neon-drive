// npm run build → public/game.js; npm run demo → dist/demo.html (один файл, без сервера)
import { build } from 'esbuild';
import { mkdirSync, readFileSync as rd, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', outfile: 'public/game.js', legalComments: 'none' });
for (const f of ['game.js', 'style.css']) writeFileSync(`public/${f}.gz`, gzipSync(rd(`public/${f}`), { level: 9 }));
if (process.argv.includes('--demo')) {
  const b64 = (f) => rd(`public/${f}`).toString('base64');
  const css = rd('public/style.css', 'utf8').replace(/url\((fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(f)})`);
  const js = rd('public/game.js', 'utf8').replace(/<\/script/gi, '<\\/script');
  const put = (s, a, b) => { if (!s.includes(a)) throw new Error(`demo: нет ${a}`); return s.replace(a, () => b); };
  let h = rd('public/index.html', 'utf8');
  h = put(h, '<link rel="stylesheet" href="style.css">', `<style>${css}</style>`);
  h = put(h, '<link rel="icon" href="favicon.svg" type="image/svg+xml">', '<meta name="claude:search" content="Браузерная 3D-гонка: серебристо-синее спортивное купе едет по трёхполосной трассе, игрок собирает монеты и объезжает машины. Монеты превращаются в скидку. Демоверсия без отправки данных.">');
  h = put(h, 'src="logo.svg"', `src="data:image/svg+xml;base64,${b64('logo.svg')}"`);
  h = put(h, '<script src="game.js"></script>', `<script>window.DI_DEMO=true</script><script>${js}</script>`);
  mkdirSync('dist', { recursive: true }); writeFileSync('dist/demo.html', h);
}
