import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { createModel, eur, eurK, pct, sign, plural } from '../site/js/model.js';
const raw = JSON.parse(readFileSync(new URL('../site/data.json', import.meta.url))), M = createModel(raw), Y = { from: 0, to: 364, counter: null };
const near = (a, b, e = .5) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`), add = (l, k) => l.reduce((a, x) => a + x[k], 0);
const periods = [Y, { from: 337, to: 364, counter: null }, { from: 200, to: 230, counter: 1 }, { from: 40, to: 40, counter: 3 }, { from: 100, to: 190, counter: 2 }];

test('totals match an independent sum of the raw rows', () => {
  const t = M.totals(Y); let s = 0, w = 0, c = 0; for (const l of raw.lines) { s += l[7]; c += l[4] * l[9]; w += (l[3] - l[4]) * l[9]; }
  const lab = raw.hourly.reduce((a, h) => a + h[6] * raw.branch.labourRate, 0); near(t.sales, s); near(t.waste, w); near(t.labour, lab); near(t.profit, s - c - w - lab - 12 * raw.branch.fixedPerMonth);
});
test('counters, days, months and products each add up to the total', () => { for (const f of periods) { const t = M.totals(f); near(add(M.daily(f), 'sales'), t.sales); near(add(M.byMonth(f), 'sales'), t.sales); near(add(M.byProduct(f), 'sales'), t.sales); near(add(M.byProduct(f), 'waste'), t.waste); near(add(M.byProduct(f), 'missedProfit'), t.missedProfit); if (f.counter === null) near(add(M.byCounter(f), 'lost'), t.lost); } });
test('the steps from plan to sales add up exactly', () => { for (const f of periods) { const b = M.bridge(f), t = M.totals(f), sum = b.plan + b.underlying + b.rain + b.hot + b.soldOut + b.queue + b.discount + Object.values(b.events).reduce((a, x) => a + x, 0); near(sum, t.sales, .01); near(b.sales, t.sales, .01); near(b.plan, t.plan, .01); } });
test('loss causes add up to the total loss and are sorted', () => { for (const f of periods) { const l = M.losses(f); near(add(l, 'value'), M.totals(f).lost); l.forEach((x, i) => i && assert.ok(l[i - 1].value >= x.value)); const p = M.patterns(f); for (const x of l) near(p[x.id].reduce((a, y) => a + y.value, 0), x.value); } });
test('the explanations recover what was built into the simulation', () => {
  const e = Object.fromEntries(M.events.map(x => [x.id, M.eventImpact(x)]));
  for (const id of ['snow', 'works', 'kiosk', 'flu', 'oven', 'espresso', 'butter', 'cake']) assert.ok(e[id].profit < 0, id); assert.ok(e.lunch.profit > 0);
  // Station works cut traffic by 32%; the estimate from sales should land close to that.
  let pot = 0, base = 0; for (let d = e.works.a; d <= e.works.b; d++) { const x = M.cell[d][1]; pot += x.sales + x.missedSales + x.queueSales; base += x.plan * M.normal[1]; } assert.ok(Math.abs(pot / base - .68) < .04, String(pot / base));
});
test('the croissant bars show the opposite problems', () => { const [a, b] = M.byCounter(Y); assert.ok(a.wasteRate > 2 * b.wasteRate); assert.ok(b.missedProfit > 4 * a.missedProfit); });
test('health levels follow their thresholds', () => { for (const f of periods) for (const x of M.health(f)) assert.ok(['good', 'watch', 'act'].includes(x.level)); assert.equal(M.health({ from: 212, to: 242, counter: null }).find(x => x.id === 'sales').level, 'act'); assert.equal(M.health({ ...Y, counter: 0 }).some(x => x.id === 'profit'), false); });
test('every day has a reason, and its amounts add up to the gap', () => { for (let d = 0; d < M.N; d++) { const { t, reasons } = M.dayReasons(d); assert.ok(reasons.length); if (!M.days[d].closed) near(reasons.reduce((a, r) => a + (r.value || 0), 0), t.sales - t.plan, .01); } });
test('actions never claim more than was lost', () => { for (const f of periods) { const t = M.totals(f), a = M.actions(f); for (const x of a) { assert.ok(x.value >= 0 && Number.isFinite(x.value)); assert.doesNotMatch(x.title + x.why, /undefined|NaN/); } const v = id => (a.find(x => x.id === id) || { value: 0 }).value; assert.ok(v('idle') <= t.idle + 1 && v('queue') <= t.queueProfit + 1 && v('bake') <= t.waste + 1 && v('more') <= t.missedProfit + 1 && v('move') <= t.missedSales + 1); } });
test('bake suggestions are sensible and beat the current plan on past days', () => {
  let now = 0, then = 0;
  for (const end of [364, 300, 180]) for (let c = 0; c < 5; c++) for (let w = 0; w < 7; w++) for (const x of M.bakePlan(c, w, end)) { assert.ok(x.suggest > 0 && x.suggest < 3 * x.demand + 5, JSON.stringify(x)); }
  for (let d = 200; d < 365; d++) { if (M.days[d].closed || M.days[d].holiday) continue; for (let c = 0; c < 5; c++) { const plan = Object.fromEntries(M.bakePlan(c, M.days[d].dow, d - 1).map(x => [x.p, x.suggest])); for (const l of raw.lines) { if (l[0] !== d || l[1] !== c || !(l[2] in plan)) continue; const p = raw.products[l[2]].price, cost = q => { const dem = l[4] + l[5]; return Math.max(0, q - dem) * l[9] + Math.max(0, dem - q) * (p - l[9]); }; now += cost(l[3]); then += cost(plan[l[2]]); } } }
  console.log(`bake plan replay, loss now ${eur(now)}, with suggestions ${eur(then)}`); assert.ok(then < now, `${then} vs ${now}`);
});
test('product explanations and staff plans are complete', () => { for (const f of [Y, periods[1]]) for (let p = 0; p < raw.products.length; p++) { const x = M.productWhy(p, f); assert.ok(x.reasons.length >= 4); assert.doesNotMatch(x.reasons.join(), /undefined|NaN|Infinity/); } for (let c = 0; c < 5; c++) for (let w = 0; w < 7; w++) for (const h of M.staffPlan(c, w)) assert.ok(h.staff >= 1 && h.need >= 1); });
test('previous period exists only when there is enough history', () => { assert.equal(M.previous(Y), null); assert.deepEqual(M.previous({ from: 337, to: 364, counter: null }), { from: 309, to: 336, counter: null }); });
test('number formats', () => { assert.equal(eur(-1234.5, 2), '−€1,234.50'); assert.equal(eurK(2621085), '€2.62M'); assert.equal(eurK(80000), '€80K'); assert.equal(eurK(83378), '€83.4K'); assert.equal(pct(.0831), '8.3%'); assert.equal(sign(-.008), '−0.8%'); assert.equal(sign(-.0001), '0.0%'); assert.equal(plural('Six-cereal loaf'), 'six-cereal loaves'); });
test('the plan for the next day uses only what was known that day', () => {
  for (const d of [60, 200, 331]) { const cut = { ...raw, days: raw.days.slice(0, d + 1), lines: raw.lines.filter(l => l[0] <= d), hourly: raw.hourly.filter(h => h[0] <= d), events: raw.events.filter(e => e.from <= raw.days[d].date).map(e => ({ ...e, to: e.to < raw.days[d].date ? e.to : raw.days[d].date })) }, a = M.prepare(d), b = createModel(cut).prepare(d); if (!a.next.holiday) assert.deepEqual(a.counters, b.counters, 'day ' + d); }
});
test('usual, standing and month to date are right', () => { const d = 364, u = M.usual(d), want = []; for (let i = d - 7; want.length < 8; i -= 7) if (!M.days[i].closed && !M.days[i].holiday) want.push(M.totals({ from: i, to: i, counter: null }).sales); near(u.sales, want.reduce((a, b) => a + b) / 8, .01); near(u.hours.reduce((a, b) => a + b), u.sales, 1); assert.equal(M.usual(0), null); const s = M.standing(d); assert.ok(s.rank >= 1 && s.rank <= s.of); near(M.monthToDate(d).sales, M.byMonth(Y).at(-1).sales, .01); assert.equal(M.nextDay(23).date, '2025-12-26'); assert.equal(M.nextDay(23).pattern, 6); });
