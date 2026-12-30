// Opens the built page in a real browser and uses it as a director would.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, eurK, eur } from '../site/js/model.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4322, URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(JSON.parse(readFileSync(root + 'site/data.json')));
let b, p, srv; const errors = [], text = s => p.locator(s).innerText();
const pages = ['today', 'today?role=manager', 'today?role=staff', 'overview', 'why', 'products', 'counters', 'time', 'losses', 'shift', 'import', 'data'];
const open = async h => { await p.goto('about:blank'); await p.goto(URL_ + '#/' + h); await p.waitForSelector('main h1'); };
before(async () => { if (!process.env.BASE_URL) { srv = spawn(process.execPath, [root + 'scripts/serve.mjs'], { env: { ...process.env, PORT } }); await new Promise(r => srv.stdout.once('data', r)); } b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); p = await b.newPage({ viewport: { width: 1360, height: 900 } }); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text())); });
after(async () => { await b?.close(); srv?.kill(); });

test('every chart can be shown as a table', async () => { for (const pg of ['overview', 'why', 'products', 'counters', 'time', 'losses']) { await open(pg); const n = await p.locator('main [data-table]').count(); assert.ok(n); for (let i = 0; i < n; i++) { const c = p.locator('main [data-table]').nth(i); await c.click(); assert.ok(await p.locator('main .fig').nth(i).locator('table').count(), pg + i); await c.click(); } } });
test('no sideways scrolling on a phone or tablet, in light and dark', async () => { for (const w of [360, 768, 1024]) { await p.setViewportSize({ width: w, height: 800 }); for (const pg of pages) { await open(pg); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 0, `${pg} at ${w}: ${o}`); } } await p.setViewportSize({ width: 1360, height: 900 }); await p.click('#theme'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); await p.reload(); await p.waitForSelector('h1'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark'); });
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
