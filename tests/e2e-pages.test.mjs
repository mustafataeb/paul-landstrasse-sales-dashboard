// Opens the built page in a real browser and uses it as a director would.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, eurK, eur } from '../site/js/model.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4321, URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(JSON.parse(readFileSync(root + 'site/data.json')));
let b, p, srv; const errors = [], text = s => p.locator(s).innerText();
const pages = ['today', 'today?role=manager', 'today?role=staff', 'overview', 'why', 'products', 'counters', 'time', 'losses', 'shift', 'import', 'data'];
const open = async h => { await p.goto('about:blank'); await p.goto(URL_ + '#/' + h); await p.waitForSelector('main h1'); };
before(async () => { if (!process.env.BASE_URL) { srv = spawn(process.execPath, [root + 'scripts/serve.mjs'], { env: { ...process.env, PORT } }); await new Promise(r => srv.stdout.once('data', r)); } b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); p = await b.newPage({ viewport: { width: 1360, height: 900 } }); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text())); });
after(async () => { await b?.close(); srv?.kill(); });

test('every page renders for every kind of period and counter without errors or broken values', async () => {
  for (const pg of pages) for (const q of ['', '?from=2026-11-03&to=2026-11-30', '?from=2026-07-01&to=2026-07-31&counter=station', '?from=2026-03-17&to=2026-03-17', '?from=2026-08-10&to=2026-10-20&counter=patisserie', '?from=2025-12-25&to=2025-12-25']) {
    await open(pg + (pg.includes('?') ? q.replace('?', '&') : q)); const t = await text('main'); assert.doesNotMatch(t, /undefined|NaN|Infinity|\[object|null/, pg + q); assert.match(await text('#sim'), /Simulated/); assert.ok(await p.locator('#sim').isVisible());
    const svg = await p.$$eval('main svg', l => l.map(x => x.outerHTML).filter(x => /NaN|undefined|Infinity/.test(x)).length); assert.equal(svg, 0, 'chart in ' + pg + q);
  }
  assert.deepEqual(errors, []);
});
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
