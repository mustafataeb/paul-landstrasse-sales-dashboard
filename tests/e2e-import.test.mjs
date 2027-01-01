// Imports Excel files in a real browser.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, upTo, eurK } from '../site/js/model.js'; import { toBook } from '../site/js/book.js'; import { small } from './small.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4323 + (+process.env.PORT_SHIFT || 0), URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(upTo(JSON.parse(readFileSync(root + 'site/data.json')), '2027-03-09'));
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

const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', put = (name, buffer) => p.setInputFiles('#file', { name, mimeType: mime, buffer: Buffer.from(buffer) }), done = () => p.waitForSelector('.msg.ok', { timeout: 20000 }), sales = m => eurK(m.totals({ from: m.N > 366 ? m.yearStart() : 0, to: m.N - 1, counter: null }).sales), X = createModel(upTo(M.raw, '2026-12-31'));
const clean = async () => { await open('import'); if (await p.locator('[data-sample]').count()) { await p.click('[data-sample]'); await done(); } };

test('clear the dashboard, import the Excel year, and see everything come back', async () => {
  await open('import'); await p.click('[data-empty]'); await p.waitForSelector('h1:has-text("No data yet")'); await p.click('nav >> text=Overview'); await sees('h1', /No data yet/); await p.reload(); await p.waitForSelector('h1:has-text("No data yet")');
  await p.setInputFiles('#file', root + 'data/bakery-landstrasse-simulated-year.xlsx'); await done(); await sees('.msg', new RegExp(`${X.raw.lines.length.toLocaleString('en-GB')} product rows and ${X.raw.hourly.length.toLocaleString('en-GB')} hourly rows for 396 days`));
  await p.click('text=Open the overview'); await p.waitForSelector('.kpis'); await has('.kpis', sales(X)); await sees('#sim', /Simulated data/);
  await p.reload(); await p.waitForSelector('.kpis'); await has('.kpis', sales(X)); await open('data'); await sees('h1', /imported data is marked as simulated/);
});
test('the downloaded Excel file can be imported again', async () => { await clean(); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-book]')]); assert.equal(d.suggestedFilename(), 'simulated-bakery-data-2025-12-01-to-2027-03-09.xlsx'); await p.setInputFiles('#file', await d.path().then(f => ({ name: 'again.xlsx', mimeType: mime, buffer: readFileSync(f) }))); await done(); await sees('main', /again\.xlsx/); });
test('a different, smaller bakery works on every page', async () => {
  const raw = small(), m = createModel(raw); await clean(); await put('small <b>shop</b>.xlsx', await toBook(raw)); await done(); await sees('#sim', /Imported data: small <b>shop<\/b>\.xlsx/);
  for (const pg of pages) { await open(pg); const t = await text('main'); assert.doesNotMatch(t, /undefined|NaN|Infinity|\[object|null/, pg); assert.equal(await p.locator('main img, main b b').count(), 0, 'names must stay text'); assert.equal(await p.$$eval('main svg', l => l.filter(x => /NaN|undefined|Infinity/.test(x.outerHTML)).length), 0, pg); assert.doesNotMatch(t, /[Ss]imulated/.test(t) && !['import', 'data'].includes(pg) ? /./ : /^$/, pg); }
  await open('overview'); await has('.kpis', sales(m)); await p.click('.cellr[data-day="2"]'); await sees('#drawer', /Why/); await p.click('[data-close]'); await open('products'); await p.click('#ptable [data-p="0"]'); assert.doesNotMatch(await text('#drawer'), /undefined|NaN|Infinity/); await p.click('[data-close]');
  for (const id of raw.counters.map(c => c.id)) await open('why?counter=' + id);
});
test('a wrong file explains itself and changes nothing', async () => {
  await clean(); await put('notes.xlsx', Buffer.from('hello')); await p.waitForSelector('.msg.bad'); await sees('.msg.bad', /not an Excel/);
  const raw = small(); raw.lines[2][4] = 99999; await put('wrong.xlsx', await toBook(raw)); await p.waitForSelector('.msg.bad li'); await sees('.msg.bad', /Daily sales, row 4: more was sold \(99999\)/); await open('overview'); await has('.kpis', sales(M));
});
test('dropping a file on the page imports it', async () => { await clean(); const b64 = Buffer.from(await toBook(small())).toString('base64'); const dt = await p.evaluateHandle(b => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'dropped.xlsx')); return d; }, b64); await p.dispatchEvent('#drop', 'drop', { dataTransfer: dt }); await done(); await sees('main', /dropped\.xlsx/); });
test('import works in the downloaded single file too', async () => { await p.goto('file://' + root + 'docs/index.html#/import'); await p.waitForSelector('#file', { state: 'attached' }); await p.setInputFiles('#file', root + 'data/bakery-landstrasse-simulated-year.xlsx'); await done(); });
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
