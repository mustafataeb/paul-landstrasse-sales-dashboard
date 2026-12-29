// Packs the site into one file, docs/index.html. It works on GitHub Pages and by double-click.
import { readFileSync as R, writeFileSync as W, mkdirSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname, r = p => R(root + 'site/' + p, 'utf8'), b64 = p => R(root + 'site/' + p).toString('base64');
const css = r('styles.css').replace(/url\((fonts\/[^)]+)\)/g, (_, p) => `url(data:font/woff2;base64,${b64(p)})`);
const strip = s => s.replace(/^import .*$/gm, '').replace(/^export \{.*$/gm, '').replace(/^export /gm, '');
const js = ['js/model.js', 'js/charts.js', 'js/xlsx.js', 'js/book.js', 'js/app.js'].map(p => strip(r(p))).join('\n');
const data = r('data.json').replace(/</g, '\\u003c');
const html = r('index.html').replace('<link rel="stylesheet" href="styles.css">', () => `<style>${css}</style>`)
  .replace('src="paul-logo.png"', () => `src="data:image/png;base64,${b64('paul-logo.png')}"`)
  .replace('<script type="module" src="js/app.js"></script>', () => `<script type="application/json" id="payload">${data}</script>\n<script type="module">${js}</script>`);
mkdirSync(root + 'docs', { recursive: true }); W(root + 'docs/index.html', html); W(root + 'docs/.nojekyll', '');
console.log(`docs/index.html ${(html.length / 1e6).toFixed(2)} MB`);
