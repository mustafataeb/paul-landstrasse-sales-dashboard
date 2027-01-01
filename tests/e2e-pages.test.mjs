// Opens the built page in a real browser and uses it as a director would.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, upTo, eurK, eur } from '../site/js/model.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4321 + (+process.env.PORT_SHIFT || 0), URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(upTo(JSON.parse(readFileSync(root + 'site/data.json')), '2027-03-09'));
// The dashboard follows the calendar, so the browser's clock is set to the morning of 10 March 2027.
const NOW = new Date('2027-03-10T09:00:00+01:00');
let b, p, srv; const errors = [], text = s => p.locator(s).innerText();
// The page redraws a moment after a click, so these wait until the text is there instead of reading it once.
const until = async (sel, ok, want) => { let t = ''; for (const end = Date.now() + 10000; Date.now() < end; await p.waitForTimeout(50)) { t = await p.locator(sel).first().innerText({ timeout: 10000 }); if (ok(t)) return; } assert.fail(`${sel} never showed ${want}. It shows: ${t.slice(0, 600)}`); };
const sees = (sel, re) => until(sel, t => re.test(t), re), has = (sel, part) => until(sel, t => t.includes(part), part);
const pages = ['today', 'today?role=manager', 'today?role=staff', 'year', 'year?period=7', 'overview', 'why', 'products', 'counters', 'time', 'losses', 'shift', 'import', 'data'];
const open = async h => { await p.goto('about:blank'); await p.goto(URL_ + '#/' + h); await p.waitForSelector('main h1'); };
before(async () => { if (!process.env.BASE_URL) { srv = spawn(process.execPath, [root + 'scripts/serve.mjs'], { env: { ...process.env, PORT } }); await new Promise(r => srv.stdout.once('data', r)); } b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); p = await b.newPage({ viewport: { width: 1360, height: 900 } }); p.setDefaultTimeout(15000); await p.clock.setFixedTime(NOW); if (process.env.SLOW) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOW }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text())); });
after(async () => { await b?.close(); srv?.kill(); });

test('every page renders for every kind of period and counter without errors or broken values', async () => {
  for (const pg of pages) for (const q of ['', '?from=2026-11-03&to=2026-11-30', '?from=2026-07-01&to=2026-07-31&counter=station', '?from=2026-03-17&to=2026-03-17', '?from=2026-08-10&to=2026-10-20&counter=patisserie', '?from=2025-12-25&to=2025-12-25', '?from=2025-12-01&to=2027-03-09']) {
    await open(pg + (pg.includes('?') ? q.replace('?', '&') : q)); const t = await text('main'); assert.doesNotMatch(t, /undefined|NaN|Infinity|\[object|null/, pg + q); await sees('#sim', /Simulated/); assert.ok(await p.locator('#sim').isVisible());
    const svg = await p.$$eval('main svg', l => l.map(x => x.outerHTML).filter(x => /NaN|undefined|Infinity/.test(x)).length); assert.equal(svg, 0, 'chart in ' + pg + q);
  }
  assert.deepEqual(errors, []);
});
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
