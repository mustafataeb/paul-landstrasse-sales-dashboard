import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { simulate, toPayload } from '../src/generate.mjs'; import * as C from '../src/config.mjs';
const sim = simulate(), file = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), near = (a, b, e = .01) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test('the committed data comes from the committed generator', () => assert.equal(JSON.stringify(toPayload(sim)), file('site/data.json')));
test('another seed gives another year', () => assert.notDeepEqual(simulate(7).lines, sim.lines));
test('covers 761 consecutive days with no gaps', () => { assert.equal(sim.days.length, 761); assert.equal(sim.days[0].date, '2025-12-01'); assert.equal(sim.days.at(-1).date, '2027-12-31'); sim.days.forEach((d, i) => i && assert.equal(Date.parse(d.date) - Date.parse(sim.days[i - 1].date), 864e5)); });
test('weekdays match the calendar', () => sim.days.forEach(d => assert.equal(d.dow, (new Date(d.date).getUTCDay() + 6) % 7)));
test('closed days have no sales, open days have every product', () => {
  const per = Object.values(C.MIX).reduce((a, m) => a + Object.keys(m).length, 0), n = new Map(); for (const l of sim.lines) n.set(l[0], (n.get(l[0]) || 0) + 1);
  sim.days.forEach((d, i) => assert.equal(n.get(i) || 0, d.closed ? 0 : per)); assert.equal(sim.days.filter(d => d.closed).length, 5);
});
test('nobody sells more than was baked (pastries can sell out before the 11:00 bake and still have leftovers), and no value is negative or missing', () => { for (const l of sim.lines) { assert.ok(l.every(v => Number.isFinite(v) && v >= 0), String(l)); assert.ok(l[4] <= l[3]); if (l[5] > 0) { assert.ok(l[6] >= 6); if (C.PRODUCTS[l[2]].cat !== 'Viennoiserie') assert.equal(l[4], l[3]); } } });
test('hourly and product sales agree for every day and counter', () => { const a = {}, b = {}; for (const l of sim.lines) a[l[0] + '|' + l[1]] = (a[l[0] + '|' + l[1]] || 0) + l[7]; for (const h of sim.hours) b[h[0] + '|' + h[1]] = (b[h[0] + '|' + h[1]] || 0) + h[5]; assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort()); for (const k in a) near(a[k], b[k], .2); });
test('product-by-hour pieces agree with daily pieces', () => { const s = (r, k, v) => r.reduce((m, x) => (m[x[k]] = (m[x[k]] || 0) + x[v], m), {}); assert.deepEqual(s(sim.productHours, 2, 4), s(sim.lines.filter(l => sim.days[l[0]].date <= C.FILES_TO), 2, 4)); });
test('sales equal price times quantity minus discount', () => { for (const l of sim.lines) near(l[7] + l[8], l[4] * C.PRODUCTS[l[2]].price, .011); });
test('discounts appear only during offers', () => { for (const l of sim.lines) if (l[8] > 0) { const d = sim.days[l[0]].date; assert.ok(C.EVENTS.some(e => e.discount && d >= e.from && d <= e.to && e.counters.includes(C.COUNTERS[l[1]].id) && e.discount.cat === C.PRODUCTS[l[2]].cat)); } });
test('never more customers served than arrived, and always staff on duty', () => { for (const h of sim.hours) { assert.ok(h[4] <= h[3] && h[6] >= 1); if (h[3] === h[4]) assert.equal(h[7], 0); } });
test('CSV files match the data and carry the right number of rows', () => { const past = sim.lines.filter(l => l[0] < 396), rows = file('data/daily_product_sales.csv').trim().split('\n'); assert.equal(rows.length, past.length + 1); near(rows.slice(1).reduce((a, r) => a + +r.split(',').at(-3), 0), past.reduce((a, l) => a + l[7], 0), .5); assert.equal(file('data/hourly_counter_sales.csv').trim().split('\n').length, sim.hours.filter(h => h[0] < 396).length + 1); });
test('the data is marked as simulated', () => assert.equal(JSON.parse(file('site/data.json')).simulated, true));
