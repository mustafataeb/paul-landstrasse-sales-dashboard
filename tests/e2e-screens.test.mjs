// Opens the built page in a real browser and uses it as a director would.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, upTo, eurK, eur } from '../site/js/model.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4322 + (+process.env.PORT_SHIFT || 0), URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(upTo(JSON.parse(readFileSync(root + 'site/data.json')), '2027-03-09'));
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

test('every chart can be shown as a table', async () => { for (const pg of ['year', 'overview', 'why', 'products', 'counters', 'time', 'losses']) { await open(pg); const n = await p.locator('main [data-table]').count(); assert.ok(n); for (let i = 0; i < n; i++) { const c = p.locator('main [data-table]').nth(i); await c.click(); assert.ok(await p.locator('main .fig').nth(i).locator('table').count(), pg + i); await c.click(); } } });
test('no sideways scrolling on a phone or tablet, in light and dark', async () => { for (const w of [360, 768, 1024]) { await p.setViewportSize({ width: w, height: 800 }); for (const pg of pages) { await open(pg); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 0, `${pg} at ${w}: ${o}`); } } await p.setViewportSize({ width: 1360, height: 900 }); await p.click('#theme'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); await p.reload(); await p.waitForSelector('h1'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); });
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
