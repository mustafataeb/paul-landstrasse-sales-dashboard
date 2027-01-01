// Opens the built page in a real browser and uses it as a director would.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { createModel, upTo, eurK, eur } from '../site/js/model.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('..', import.meta.url).pathname, PORT = 4319 + (+process.env.PORT_SHIFT || 0), URL_ = process.env.BASE_URL || `http://localhost:${PORT}/`, M = createModel(upTo(JSON.parse(readFileSync(root + 'site/data.json')), '2027-03-09'));
// The dashboard follows the calendar, so the browser's clock is set to the morning of 10 March 2027.
const NOW = new Date('2027-03-10T09:00:00+01:00');
let b, p, srv; const errors = [], text = s => p.locator(s).innerText();
// The page redraws a moment after a click, so these wait until the text is there instead of reading it once.
const until = async (sel, ok, want) => { let t = ''; for (const end = Date.now() + 10000; Date.now() < end; await p.waitForTimeout(50)) { t = await p.locator(sel).first().innerText({ timeout: 10000 }); if (ok(t)) return; } assert.fail(`${sel} never showed ${want}. It shows: ${t.slice(0, 600)}`); };
const sees = (sel, re) => until(sel, t => re.test(t), re), has = (sel, part) => until(sel, t => t.includes(part), part);
const pages = ['year', 'overview', 'why', 'products', 'counters', 'time', 'losses', 'shift', 'import', 'data'];
const open = async h => { await p.goto('about:blank'); await p.goto(URL_ + '#/' + h); await p.waitForSelector('main h1'); };
before(async () => { if (!process.env.BASE_URL) { srv = spawn(process.execPath, [root + 'scripts/serve.mjs'], { env: { ...process.env, PORT } }); await new Promise(r => srv.stdout.once('data', r)); } b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); p = await b.newPage({ viewport: { width: 1360, height: 900 } }); p.setDefaultTimeout(15000); await p.clock.setFixedTime(NOW); if (process.env.SLOW) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOW }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text())); });
after(async () => { await b?.close(); srv?.kill(); });

test('overview figures equal the calculated ones', async () => { await open('overview'); const t = M.totals({ from: M.yearStart(), to: M.N - 1, counter: null }), k = await text('.kpis'); for (const v of [t.sales, t.profit, t.waste, t.lost]) assert.ok(k.includes(eurK(v)), eurK(v)); assert.equal(await p.locator('[data-day]').count(), 343); await sees('.kpis', /on the year before/); });
test('filters change the figures, survive navigation and reload', async () => {
  await open('overview'); await p.selectOption('#fp', '2026-07'); await p.selectOption('#fc', { label: 'Station croissant bar' }); const v = eurK(M.totals({ from: 212, to: 242, counter: 1 }).sales);
  await has('.kpis', v); await p.reload(); await p.waitForSelector('.kpis'); await has('.kpis', v);
  await p.click('nav >> text=Why'); await sees('main', /Station passage works/); assert.equal(await p.inputValue('#fp'), '2026-07'); await p.goBack(); await p.waitForSelector('.kpis');
});
test('custom dates work, including reversed ones', async () => { await open('overview'); await p.selectOption('#fp', 'custom'); await p.fill('#fa', '2026-03-10'); await p.dispatchEvent('#fa', 'change'); await p.fill('#fb', '2026-03-20'); await p.dispatchEvent('#fb', 'change'); await sees('.filters output', /10 Mar 2026 to 20 Mar 2026/); await p.goto(URL_ + '#/overview?from=2026-03-20&to=2026-03-10'); await sees('.filters output', /10 Mar 2026 to 20 Mar 2026/); });
test('the logo is shown', async () => { await open('overview'); assert.ok(await p.$eval('.logo', i => i.complete && i.naturalWidth > 0)); });
test('a bad link falls back to the overview', async () => { await open('nothing?from=x&to=2099-99-99&counter=zzz'); await sees('h1', /9 March/); });
test('selecting a day explains it', async () => { await open('overview?from=2026-03-01&to=2026-03-31'); await p.click('[data-day="107"]'); const t = await text('#drawer'); assert.match(t, /18 March 2026/); assert.match(t, /Oven fault/); assert.match(t, /Sold out/); await p.keyboard.press('Escape'); assert.equal(await p.locator('#drawer').isVisible(), false); });
test('a day opened again right after closing is not blank', async () => { await open('overview?from=2026-01-01&to=2026-01-31'); await p.evaluate(async () => { const c = document.querySelector('[data-day="50"]'), hit = () => c.dispatchEvent(new MouseEvent('click', { bubbles: true })); hit(); document.querySelector('#drawer').close(); hit(); await new Promise(r => setTimeout(r, 200)); }); await sees('#drawer', /20 January 2026[\s\S]*Why/); await p.click('[data-close]'); });
test('keyboard users can open a day and read its tooltip', async () => { await open('overview?from=2026-01-01&to=2026-01-31'); await p.focus('[data-day="50"]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Tab'); assert.ok(await p.locator('#tip').isVisible()); await p.keyboard.press('Enter'); assert.ok(await p.locator('#drawer').isVisible()); await p.click('[data-close]'); });
test('selecting a product explains it, and the table sorts', async () => {
  await open('products'); await p.click('#ptable [data-p="0"]'); await sees('#drawer', /Butter croissant[\s\S]*Why it sells like this[\s\S]*sold out in/); await p.click('[data-close]');
  await p.click('[data-sort="wasteShare"]'); await sees('#ptable tbody tr:first-child', /Paris-Brest/); await p.click('[data-sort="name"]'); await sees('#ptable tbody tr:first-child', /Almond/);
});
test('hovering shows exact values', async () => { await open('overview'); await p.hover('[data-tip^="Baked but thrown away"]'); await sees('#tip', new RegExp(eur(M.totals({ from: M.yearStart(), to: M.N - 1, counter: null }).waste))); });
test('the shift plan follows its own choices', async () => { await open('shift'); assert.equal(await p.locator('#filters').isVisible(), false); await p.selectOption('#shc', '0'); await p.selectOption('#shd', '5'); const x = M.bakePlan(0, 5)[0]; const r = await text('#bake tbody tr:first-child'); assert.ok(r.includes(x.name) && r.includes(String(x.suggest))); assert.equal(await p.locator('#staff tbody tr').count(), 14); });
test('downloads contain the filtered data and say it is simulated', async () => { await open('data?from=2026-05-01&to=2026-05-31'); for (const k of ['days', 'products', 'counters']) { const [d] = await Promise.all([p.waitForEvent('download'), p.click(`[data-csv=${k}]`)]); const t = readFileSync(await d.path(), 'utf8'); assert.match(d.suggestedFilename(), /^simulated-/); assert.match(t, /Simulated data/); if (k === 'days') assert.equal(t.split('\r\n').length, 33); } });
test('works as a downloaded file, without a server', async () => { await p.goto('file://' + root + 'docs/index.html'); await p.waitForSelector('.kpis'); });
test('no errors were logged during the whole visit', () => assert.deepEqual(errors, []));
