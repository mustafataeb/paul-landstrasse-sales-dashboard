// All calculations. No DOM access, so the same code runs in the browser and in the tests.
export const HEALTH = { // thresholds: [good, watch]; worse than watch means act
  sales: [0, -.03], profit: [.08, .05], waste: [.03, .04], available: [.975, .955], queue: [.007, .015], labour: [.26, .29],
};
const DAY = 864e5;
export const isoAt = (start, d) => new Date(Date.parse(start) + d * DAY).toISOString().slice(0, 10);

// The data as it stood at the end of one day. Later days stay out, except for what a calendar already tells.
export function upTo(raw, date) {
  const n = Math.max(1, Math.min(raw.days.length, Math.round((Date.parse(date) - Date.parse(raw.start)) / DAY) + 1)), last = raw.days[n - 1].date, cut = rows => rows.filter(r => r[0] < n);
  return { ...raw, days: raw.days.slice(0, n), lines: cut(raw.lines), hourly: cut(raw.hourly), events: raw.events.filter(e => e.from <= last).map(e => ({ ...e, to: e.to > last ? last : e.to })),
    ahead: raw.days.slice(n, n + 14).map(({ date, holiday, closed, break: b }) => ({ date, holiday, closed, break: b })) };
}
// Adds the days of `more` that come after the end of `raw`. Both must have the same counters and products.
export function extend(raw, more) {
  const last = raw.days.at(-1).date, from = Math.round((Date.parse(last) - Date.parse(more.start)) / DAY) + 1, off = Math.round((Date.parse(more.start) - Date.parse(raw.start)) / DAY);
  if (from >= more.days.length) return { ...raw, ahead: more.ahead };
  const late = rows => rows.filter(r => r[0] >= from).map(r => [r[0] + off, ...r.slice(1)]), events = raw.events.map(e => ({ ...e }));
  for (const e of more.events) { const old = events.find(o => o.id === e.id); if (old) { if (e.to > old.to) old.to = e.to; } else if (e.to > last) events.push({ ...e, from: e.from > last ? e.from : isoAt(last, 1) }); }
  return { ...raw, days: [...raw.days, ...more.days.slice(from)], lines: [...raw.lines, ...late(more.lines)], hourly: [...raw.hourly, ...late(more.hourly)], events, ahead: more.ahead };
}
// The latest day whose sales are complete: today after closing time, otherwise yesterday. Always in Vienna time.
export const CLOSING = 20;
export function latestDay(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value])), today = `${p.year}-${p.month}-${p.day}`;
  return { today, latest: +p.hour >= CLOSING ? today : isoAt(today, -1) };
}

export function createModel(raw) {
  const { days, lines, hourly: hours, products, counters, events, branch } = raw;
  const hs = hours.map(h => h[2]), hMin = hs.reduce((a, b) => Math.min(a, b), 23), HOURS = Array.from({ length: Math.max(1, hs.reduce((a, b) => Math.max(a, b), 0) - hMin + 1) }, (_, i) => hMin + i);
  const N = days.length, dayOf = iso => Math.round((Date.parse(iso) - Date.parse(raw.start)) / DAY);
  const ev = events.map(e => ({ ...e, a: dayOf(e.from), b: dayOf(e.to), cs: e.counters ? e.counters.map(id => counters.findIndex(c => c.id === id)) : counters.map((_, i) => i) }));
  const firstRow = (rows) => { const ix = new Int32Array(N + 1); let i = 0; for (let d = 0; d <= N; d++) { while (i < rows.length && rows[i][0] < d) i++; ix[d] = i; } return ix; };
  const lix = firstRow(lines), hix = firstRow(hours);
  const at = c => ({ 'Pâtisserie': 'the pâtisserie counter', 'Bread and sandwiches': 'the bread and sandwich counter' })[counters[c].name] || 'the ' + counters[c].name.toLowerCase();
  // Counters that can lend each other pastries: the first two whose name says croissant bar.
  const bars = counters.flatMap((c, i) => /croissant bar/i.test(c.name) ? [i] : []).slice(0, 2);
  const need = (c, arr) => Math.max(1, Math.ceil(arr / (counters[c].cap * .85)));
  const fixedPerDay = branch.fixedPerMonth * 12 / 365;
  const blank = () => ({ sales: 0, plan: 0, discount: 0, cogs: 0, waste: 0, missedSales: 0, missedProfit: 0, queueSales: 0, queueProfit: 0, labour: 0, idle: 0, arrivals: 0, served: 0, made: 0, thrown: 0 });
  const add = (a, b) => { for (const k in b) a[k] += b[k]; return a; };

  // One total per day and counter; every page is built from these.
  const cell = days.map(() => counters.map(blank));
  days.forEach((x, d) => x.plan.forEach((p, c) => { cell[d][c].plan = p; }));
  for (const [d, c, p, made, sold, missed, , sales, disc, cost] of lines) {
    const x = cell[d][c], price = products[p].price;
    x.sales += sales; x.discount += disc; x.cogs += sold * cost;
    if (products[p].fresh) { x.waste += (made - sold) * cost; x.made += made; x.thrown += made - sold; }
    x.missedSales += missed * price; x.missedProfit += missed * (price - cost);
  }
  for (const [d, c, , arr, served, , staff, q] of hours) {
    const x = cell[d][c]; x.arrivals += arr; x.served += served; x.queueSales += q;
    x.labour += staff * branch.labourRate; x.idle += Math.max(0, staff - need(c, arr)) * branch.labourRate;
  }
  cell.forEach(r => r.forEach(x => { x.queueProfit = x.sales ? x.queueSales * (1 - x.cogs / x.sales) : 0; }));

  const finish = (t, dayCount, whole) => {
    t.fixed = whole ? fixedPerDay * dayCount : 0;
    t.contribution = t.sales - t.cogs - t.waste - t.labour; t.profit = t.contribution - t.fixed;
    const s = t.sales || 1;
    t.vsPlan = t.plan ? t.sales / t.plan - 1 : 0; t.margin = t.profit / s; t.wasteRate = t.waste / s; t.labourRate = t.labour / s;
    t.basket = t.served ? t.sales / t.served : 0;
    t.potential = t.sales + t.discount + t.missedSales + t.queueSales;
    t.available = 1 - t.missedSales / (t.sales + t.discount + t.missedSales || 1);
    t.queueRate = t.arrivals ? 1 - t.served / t.arrivals : 0;
    t.lost = t.waste + t.missedProfit + t.queueProfit + t.idle;
    return t;
  };
  const pick = f => f.counter === null || f.counter === undefined ? counters.map((_, i) => i) : [f.counter];
  const sum = (f, cs = pick(f), keep = () => true) => { const t = blank(); let n = 0; for (let d = f.from; d <= f.to; d++) { if (!keep(d)) continue; n++; for (const c of cs) add(t, cell[d][c]); } return finish(t, n, cs.length === counters.length); };
  const totals = f => sum(f);
  const daily = f => { const out = []; for (let d = f.from; d <= f.to; d++) { const t = blank(); for (const c of pick(f)) add(t, cell[d][c]); out.push({ d, date: days[d].date, ...finish(t, 1, pick(f).length === counters.length) }); } return out; };
  const byCounter = f => counters.map((c, i) => ({ c: i, ...c, ...sum(f, [i]) }));
  const months = [...new Set(days.map(d => d.date.slice(0, 7)))].map(k => { const a = days.findIndex(x => x.date.startsWith(k)); let b = a; while (b + 1 < N && days[b + 1].date.startsWith(k)) b++; return { key: k, from: a, to: b }; });
  const byMonth = f => months.filter(m => m.from <= f.to && m.to >= f.from).map(m => { const g = { ...f, from: Math.max(m.from, f.from), to: Math.min(m.to, f.to) }; return { ...m, ...g, ...totals(g) }; });
  const previous = f => { const n = f.to - f.from + 1; return f.from - n >= 0 ? { ...f, from: f.from - n, to: f.from - 1 } : null; };
  const eachLine = (f, fn) => { for (let i = lix[f.from], e = lix[f.to + 1]; i < e; i++) if (f.counter == null || lines[i][1] === f.counter) fn(lines[i]); };
  const eachHour = (f, fn) => { for (let i = hix[f.from], e = hix[f.to + 1]; i < e; i++) if (f.counter == null || hours[i][1] === f.counter) fn(hours[i]); };

  function byProduct(f) {
    const m = products.map((p, i) => ({ p: i, ...p, sales: 0, units: 0, made: 0, thrown: 0, waste: 0, missed: 0, missedProfit: 0, cogs: 0, discount: 0, soldOutDays: 0, rows: 0, outHours: {}, dow: Array(7).fill(0), counters: {} }));
    eachLine(f, ([d, c, p, made, sold, missed, out, sales, disc, cost]) => {
      const x = m[p]; x.rows++; x.sales += sales; x.units += sold; x.cogs += sold * cost; x.discount += disc; x.dow[days[d].dow] += sold; x.counters[c] = (x.counters[c] || 0) + sales;
      if (x.fresh) { x.made += made; x.thrown += made - sold; x.waste += (made - sold) * cost; }
      if (missed) { x.missed += missed; x.missedProfit += missed * (x.price - cost); x.soldOutDays++; x.outHours[out] = (x.outHours[out] || 0) + 1; }
    });
    return m.filter(x => x.rows).map(x => ({ ...x, profit: x.sales - x.cogs - x.waste, unitMargin: (x.sales - x.cogs) / (x.units || 1), wasteShare: x.made ? x.thrown / x.made : 0, soldOutRate: x.soldOutDays / x.rows, lost: x.waste + x.missedProfit }))
      .sort((a, b) => b.sales - a.sales);
  }

  // Weekday by hour averages.
  function heat(f, key = 'sales') {
    const n = Array(7).fill(0); for (let d = f.from; d <= f.to; d++) if (!days[d].closed) n[days[d].dow]++;
    const v = Array.from({ length: 7 }, () => HOURS.map(() => 0));
    eachHour(f, ([d, c, h, arr, served, sales, staff, q]) => { v[days[d].dow][h - HOURS[0]] += key === 'sales' ? sales : key === 'customers' ? arr : key === 'walkaways' ? arr - served : 0; });
    return v.map((r, i) => r.map(x => n[i] ? x / n[i] : 0));
  }
  const productHours = p => { const r = HOURS.map(() => 0); for (const [, , q, h, u] of raw.productHours) if (q === p && h - HOURS[0] in r) r[h - HOURS[0]] += u; return r; };

  // ---- Why: compare demand with what is normal for each counter ----
  const demandEvents = ev.filter(e => e.kind === 'demand');
  const demandEventOn = (d, c) => demandEvents.find(e => d >= e.a && d <= e.b && e.cs.includes(c));
  const weatherOn = d => days[d].temp >= 30 ? 'hot' : days[d].rain >= 4 ? 'rain' : null;
  const pot = x => x.sales + x.discount + x.missedSales + x.queueSales;
  const normal = counters.map((_, c) => { let a = 0, b = 0; for (let d = 0; d < N; d++) if (!days[d].closed && !demandEventOn(d, c) && !weatherOn(d)) { a += pot(cell[d][c]); b += cell[d][c].plan; } return b && a ? a / b : 1; });

  // Exact split: plan + every step = net sales.
  function bridge(f) {
    const r = { plan: 0, underlying: 0, rain: 0, hot: 0, events: {}, soldOut: 0, queue: 0, discount: 0, sales: 0 };
    for (let d = f.from; d <= f.to; d++) for (const c of pick(f)) {
      const x = cell[d][c]; if (!x.plan) continue;
      const base = x.plan * normal[c], gap = pot(x) - base, e = demandEventOn(d, c), w = weatherOn(d);
      r.plan += x.plan; r.underlying += base - x.plan;
      if (e) r.events[e.id] = (r.events[e.id] || 0) + gap; else if (w) r[w] += gap; else r.underlying += gap;
      r.soldOut -= x.missedSales; r.queue -= x.queueSales; r.discount -= x.discount; r.sales += x.sales;
    }
    return r;
  }
  const eventById = Object.fromEntries(ev.map(e => [e.id, e]));

  // What each diary entry did to profit, compared with normal days at the same counters.
  function eventImpact(e) {
    const f = { from: e.a, to: e.b }, t = sum(f, e.cs), out = { ...e, days: e.b - e.a + 1, demand: 0, profit: 0 };
    if (e.kind === 'demand') {
      for (const c of e.cs) for (let d = e.a; d <= e.b; d++) { const x = cell[d][c]; const gap = pot(x) - x.plan * normal[c]; out.demand += gap; out.profit += gap * (1 - x.cogs / (x.sales + x.discount || 1)); }
      out.discount = t.discount; out.profit -= t.discount;
    } else if (e.kind === 'operations') {
      const quiet = d => !ev.some(o => o.kind === 'operations' && d >= o.a && d <= o.b), all = sum({ from: 0, to: N - 1 }, e.cs, quiet);
      const extra = k => t[k] - (all.plan ? all[k] / all.plan * t.plan : 0);
      out.demand = -(extra('missedSales') + extra('queueSales')); out.profit = -(extra('missedProfit') + extra('queueProfit'));
    } else {
      eachLine(f, ([, c, p, made, sold, , , , , cost]) => { if (e.cs.includes(c)) out.profit -= (products[p].fresh ? made : sold) * (cost - products[p].cost); });
    }
    return out;
  }

  // Profit left on the table, by cause.
  const losses = f => { const t = totals(f); return [
    { id: 'waste', name: 'Baked but thrown away', value: t.waste, how: 'Ingredient cost of unsold items' },
    { id: 'idle', name: 'More staff than needed', value: t.idle, how: 'Paid counter hours above what the customer count required' },
    { id: 'soldout', name: 'Sold out too early', value: t.missedProfit, how: 'Profit on items customers wanted after the shelf was empty' },
    { id: 'queue', name: 'Customers left the queue', value: t.queueProfit, how: 'Profit on customers who walked away at busy hours' },
  ].sort((a, b) => b.value - a.value); };

  // Worst weekday and hour patterns behind sell-outs, waste, queues and idle hours.
  function patterns(f) {
    const g = { waste: new Map(), soldout: new Map(), queue: new Map(), idle: new Map() };
    const put = (m, k, v, info) => { const x = m.get(k) || { value: 0, days: new Set(), hours: {}, ...info }; x.value += v; x.days.add(info.d); if (info.out) x.hours[info.out] = (x.hours[info.out] || 0) + 1; m.set(k, x); };
    eachLine(f, ([d, c, p, made, sold, missed, out, , , cost]) => {
      const we = days[d].dow; if (products[p].fresh && made > sold) put(g.waste, `${c}|${p}`, (made - sold) * cost, { c, p, d });
      if (missed) put(g.soldout, `${c}|${p}`, missed * (products[p].price - cost), { c, p, d, out, we });
    });
    eachHour(f, ([d, c, h, arr, served, sales, staff, q]) => {
      const x = cell[d][c], k = `${c}|${h}`, i = Math.max(0, staff - need(c, arr)) * branch.labourRate;
      if (q) put(g.queue, k, q * (1 - x.cogs / (x.sales || 1)), { c, h, d }); if (i) put(g.idle, k, i, { c, h, d });
    });
    return Object.fromEntries(Object.entries(g).map(([k, m]) => [k, [...m.values()].map(x => ({ ...x, days: x.days.size })).sort((a, b) => b.value - a.value)]));
  }

  // Actions whose value is measured on the selected days, never projected.
  function actions(f) {
    const out = [], openDays = days.slice(f.from, f.to + 1).filter(x => !x.closed).length;
    if (f.counter == null && bars.length === 2) {
      const by = new Map(); eachLine(f, l => { if (bars.includes(l[1]) && products[l[2]].cat === 'Viennoiserie') by.set(`${l[0]}|${l[2]}|${bars.indexOf(l[1])}`, l); });
      const dir = [0, 0], units = [0, 0], dd = [new Set(), new Set()];
      for (const l of by.values()) { const s = bars.indexOf(l[1]), o = by.get(`${l[0]}|${l[2]}|${1 - s}`); if (!o) continue; const n = Math.min(l[3] - l[4], o[5]); if (n > 0) { dir[s] += n * products[l[2]].price; units[s] += n; dd[s].add(l[0]); } }
      const from = dir[0] >= dir[1] ? 0 : 1;
      if (dir[from] > 0) out.push({ id: 'move', value: dir[from], title: `Send pastries from ${at(bars[from])} to ${at(bars[1 - from])}`, why: `On ${dd[from].size} of ${openDays} days, one bar threw away pastries that the other had run out of. That was ${units[from].toLocaleString('en-GB')} pieces.`, who: 'Shift lead' });
    }
    const pt = patterns(f), T = h => `${h}:00`;
    const idle = pt.idle.filter(x => x.days >= openDays * .15), bestIdle = group(idle);
    if (bestIdle) out.push({ id: 'idle', value: bestIdle.value, title: `Move one person off ${at(bestIdle.c)} between ${T(bestIdle.h0)} and ${T(bestIdle.h1 + 1)}`, why: `The team there was larger than the customer count needed on up to ${bestIdle.days} of ${openDays} days.`, who: 'Branch manager' });
    const q = group(pt.queue); if (q) {
      const saved = q.value; const slots = countSlots(f, q); const cost = slots * branch.labourRate;
      out.push({ id: 'queue', value: saved, title: `Add cover at ${at(q.c)} between ${T(q.h0)} and ${T(q.h1 + 1)}`, why: `Customers left the queue in these hours on up to ${q.days} days. Moving someone from a quiet counter costs nothing extra. Hiring for only the ${slots} short-staffed hours would cost ${eur(cost)}.`, who: 'Branch manager' });
    }
    const w = pt.waste.find(x => !(f.counter == null && x.c === bars[0] && products[x.p].cat === 'Viennoiserie')) || pt.waste[0];
    if (w) { const x = byProduct({ ...f, counter: w.c }).find(y => y.p === w.p); out.push({ id: 'bake', value: w.value, title: `Bake fewer ${plural(products[w.p].name)} at ${at(w.c)}`, why: `${pct(x.wasteShare)} of what was baked there was thrown away.`, who: 'Head baker' }); }
    const s = pt.soldout.find(x => !(w && x.c === w.c && x.p === w.p) && !(f.counter == null && x.c === bars[1] && products[x.p].cat === 'Viennoiserie'));
    if (s) { const h = +Object.entries(s.hours).sort((a, b) => b[1] - a[1])[0][0]; out.push({ id: 'more', value: s.value, title: `Bake more ${plural(products[s.p].name)} at ${at(s.c)}`, why: `Sold out on ${s.days} of ${openDays} days, most often in the hour from ${T(h)}.`, who: 'Head baker' }); }
    return out.sort((a, b) => b.value - a.value);
  }
  // Joins the best hour with neighbouring hours at the same counter that are at least a third as costly.
  function group(list) { if (!list.length) return null; const t = list[0], at = h => list.find(x => x.c === t.c && x.h === h && x.value >= t.value / 3); let h0 = t.h, h1 = t.h, value = t.value, dd = t.days; while (at(h0 - 1)) { h0--; value += at(h0).value; dd = Math.max(dd, at(h0).days); } while (at(h1 + 1)) { h1++; value += at(h1).value; dd = Math.max(dd, at(h1).days); } return { c: t.c, h0, h1, value, days: dd }; }
  function countSlots(f, g) { let n = 0; eachHour({ ...f, counter: g.c }, ([, , h, arr, served]) => { if (h >= g.h0 && h <= g.h1 && arr > served) n++; }); return n; }

  function health(f) {
    const t = totals(f), lv = (v, [g, w], up) => (up ? v >= g : v <= g) ? 'good' : (up ? v >= w : v <= w) ? 'watch' : 'act';
    const rows = [
      { id: 'sales', name: 'Sales against plan', value: sign(t.vsPlan), rule: 'Good at plan or above, act below −3%', level: lv(t.vsPlan, HEALTH.sales, true) },
      { id: 'waste', name: 'Waste', value: pct(t.wasteRate) + ' of sales', rule: 'Good up to 3%, act above 4%', level: lv(t.wasteRate, HEALTH.waste) },
      { id: 'available', name: 'Shelves stocked', value: pct(t.available) + ' of demand', rule: 'Good from 97.5%, act below 95.5%', level: lv(t.available, HEALTH.available, true) },
      { id: 'queue', name: 'Customers lost to queues', value: pct(t.queueRate), rule: 'Good up to 0.7%, act above 1.5%', level: lv(t.queueRate, HEALTH.queue) },
      { id: 'labour', name: 'Counter staff cost', value: pct(t.labourRate) + ' of sales', rule: 'Good up to 26%, act above 29%', level: lv(t.labourRate, HEALTH.labour) },
    ];
    if (f.counter == null) rows.splice(1, 0, { id: 'profit', name: 'Operating profit', value: pct(t.margin) + ' of sales', rule: 'Good from 8%, act below 5%', level: lv(t.margin, HEALTH.profit, true) });
    return rows;
  }

  function dayReasons(d, counter = null) {
    const f = { from: d, to: d, counter }, x = days[d], t = totals(f); if (x.closed) return { t, reasons: [{ text: 'The branch was closed.', value: 0 }] };
    const b = bridge(f), r = [];
    for (const [id, v] of Object.entries(b.events)) r.push({ text: `${eventById[id].name}. ${eventById[id].note}`, value: v });
    if (b.rain) r.push({ text: `Rain (${x.rain} mm).`, value: b.rain }); if (b.hot) r.push({ text: `Hot day (${x.temp} °C).`, value: b.hot });
    for (const e of ev) if (e.kind === 'operations' && d >= e.a && d <= e.b && (counter == null || e.cs.includes(counter))) r.push({ text: `${e.name}. ${e.note}`, value: null });
    const pt = patterns(f);
    if (b.soldOut < 0) r.push({ text: `Sold out: ${pt.soldout.slice(0, 3).map(s => `${products[s.p].name} at ${at(s.c)} from ${Object.keys(s.hours)[0]}:00`).join('; ')}.`, value: b.soldOut });
    if (b.queue < 0) r.push({ text: `Customers left the queue, mostly at ${at(pt.queue[0].c)} around ${pt.queue[0].h}:00.`, value: b.queue });
    if (b.discount < 0) r.push({ text: 'Discounts given.', value: b.discount });
    r.push({ text: x.holiday ? `${x.holiday} (public holiday). Demand compared with the plan for such a day.` : 'Ordinary change in demand.', value: b.underlying });
    return { t, reasons: r.sort((p, q) => Math.abs(q.value ?? 1e9) - Math.abs(p.value ?? 1e9)) };
  }

  function productWhy(p, f) {
    const all = byProduct(f), x = all.find(y => y.p === p); if (!x) return null;
    const peers = all.filter(y => y.cat === x.cat), rank = all.indexOf(x) + 1, r = [], avgU = peers.reduce((a, y) => a + y.units, 0) / peers.length;
    const top = Object.entries(x.counters).sort((a, b) => b[1] - a[1])[0], hrs = productHours(p), hmax = hrs.indexOf(Math.max(...hrs)) + HOURS[0], n = Object.keys(x.counters).length;
    r.push(`Ranks ${rank} of ${all.length} by sales. It sells ${x.units >= avgU ? `${(x.units / avgU).toFixed(1)} times` : pct(x.units / avgU, 0) + ' of'} the ${x.cat.toLowerCase()} average in pieces.`);
    r.push(n > 1 ? `It is offered at ${n} counters, and ${at(top[0])} brings ${pct(top[1] / x.sales, 0)} of its sales.` : `It is offered only at ${at(top[0])}, so its reach is limited to that counter's customers.`);
    const perDay = months.map(m => { let u = 0, n = 0; eachLine({ from: m.from, to: m.to, counter: f.counter }, l => { if (l[2] === p) u += l[4]; }); for (let d = m.from; d <= m.to; d++) if (!days[d].closed) n++; return { m, u: n ? u / n : 0, n }; }).filter(x => x.n >= 7).slice(-12).sort((a, b) => b.u - a.u), mn = k => new Date(k + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    if (perDay.length > 5 && perDay[0].u > 1.6 * perDay.at(-1).u) r.push(`It is seasonal. Over the year it sold ${(perDay[0].u / Math.max(perDay.at(-1).u, .1)).toFixed(1)} times as many a day in ${mn(perDay[0].m.key)} as in ${mn(perDay.at(-1).m.key)}.`);
    if (hrs.some(Boolean)) r.push(`The busiest hour usually starts at ${hmax}:00.`);
    if (x.soldOutRate > .15) { const h = Object.entries(x.outHours).sort((a, b) => b[1] - a[1])[0][0]; r.push(`It sold out in ${pct(x.soldOutRate, 0)} of its counter days, most often in the hour from ${h}:00. Real demand is about ${pct(x.missed / x.units)} higher than sales show.`); }
    if (x.fresh) r.push(`${pct(x.wasteShare)} of what was baked was thrown away, costing ${eur(x.waste)}.${x.wasteShare > .2 ? ' It is baked for more demand than there is.' : ''}`);
    else r.push('It is made to order, so nothing is thrown away.');
    r.push(`Each piece leaves ${eur(x.unitMargin, 2)} after ingredients.`);
    return { ...x, rank, count: all.length, reasons: r };
  }

  // Average demand on the last eight same weekdays plus a safety margin. The margin is larger when a missed
  // sale costs more than a leftover: zFor turns that ratio into standard deviations (normal distribution).
  const zFor = q => { const t = Math.sqrt(-2 * Math.log(1 - q)); return t - (2.30753 + .27061 * t) / (1 + .99229 * t + .04481 * t * t); };
  function bakePlan(counter, dow, end = N - 1) {
    const ds = []; for (let d = end; d >= 0 && ds.length < 8; d--) if (days[d].dow === dow && !days[d].closed && !days[d].holiday) ds.push(d);
    const g = {}; for (const d of ds) for (let i = lix[d]; i < lix[d + 1]; i++) { const l = lines[i]; if (l[1] === counter && products[l[2]].fresh) (g[l[2]] ??= []).push(l); }
    return Object.entries(g).map(([p, ls]) => {
      const x = products[p], dem = ls.map(l => l[4] + l[5]), avg = dem.reduce((a, b) => a + b) / dem.length, spread = Math.sqrt(avg + (.07 * avg) ** 2);
      const suggest = Math.max(1, Math.round(avg + zFor((x.price - ls[0][9]) / x.price) * spread)), mean = k => ls.reduce((a, l) => a + l[k], 0) / ls.length;
      return { p: +p, name: x.name, cat: x.cat, baked: Math.round(mean(3)), demand: Math.round(avg), suggest, change: suggest - Math.round(mean(3)), soldOut: ls.filter(l => l[5] > 0).length, n: ls.length };
    });
  }
  function staffPlan(counter, dow, end = N - 1) {
    const ds = new Set(); for (let d = end; d >= 0 && ds.size < 8; d--) if (days[d].dow === dow && !days[d].closed && !days[d].holiday) ds.add(d);
    const g = {}; for (const d of ds) for (let i = hix[d]; i < hix[d + 1]; i++) { const h = hours[i]; if (h[1] === counter) (g[h[2]] ??= []).push(h); }
    return Object.entries(g).map(([h, r]) => { const m = k => r.reduce((a, x) => a + x[k], 0) / r.length, arr = m(3); return { h: +h, arrivals: arr, staff: Math.round(m(6)), need: need(counter, arr), left: m(3) - m(4) }; });
  }

  // ---------- one day at a time ----------
  const lastOpen = (d = N - 1) => { while (d > 0 && days[d].closed) d--; return d; };
  const patternOf = d => days[d].holiday ? 6 : days[d].dow; // public holidays behave like Sundays
  // The last eight comparable days before this one.
  function usual(d, counter = null) {
    const ds = []; for (let i = d - 1; i >= 0 && ds.length < 8; i--) if (!days[i].closed && days[i].dow === patternOf(d) && !days[i].holiday) ds.push(i);
    if (ds.length < 2) return null;
    const ts = ds.map(i => totals({ from: i, to: i, counter })), avg = k => ts.reduce((a, t) => a + t[k], 0) / ts.length, hrs = HOURS.map(() => 0);
    for (const i of ds) eachHour({ from: i, to: i, counter }, h => { hrs[h[2] - HOURS[0]] += h[5] / ds.length; });
    return { n: ds.length, dow: patternOf(d), sales: avg('sales'), served: avg('served'), waste: avg('waste'), lost: avg('lost'), profit: avg('profit'), basket: avg('sales') / (avg('served') || 1), hours: hrs };
  }
  const dayHours = (d, counter = null) => { const r = HOURS.map(() => 0); eachHour({ from: d, to: d, counter }, h => { r[h[2] - HOURS[0]] += h[5]; }); return r; };
  // Where the day stands among the 12 months up to it, and among its own weekday in that time.
  function standing(d) {
    const to = Math.max(d, Math.min(N - 1, 364)), all = daily({ from: Math.max(0, to - 364), to, counter: null }).filter(x => !days[x.d].closed), v = all.find(x => x.d === d).sales, same = all.filter(x => days[x.d].dow === days[d].dow);
    return { better: all.filter(x => x.sales < v).length / Math.max(1, all.length - 1), rank: same.filter(x => x.sales > v).length + 1, of: same.length, same };
  }
  function monthToDate(d) { const m = months.find(x => x.from <= d && x.to >= d), t = totals({ from: m.from, to: d, counter: null }); return { ...m, ...t, days: d - m.from + 1 }; }
  // The next day to prepare for. After the data ends the calendar in `ahead` helps; without it every day counts as open.
  const coming = i => i < N ? days[i] : raw.ahead?.find(x => x.date === isoAt(raw.start, i));
  function nextDay(d) {
    let i = d + 1; const closed = []; while (coming(i)?.closed) closed.push(isoAt(raw.start, i++));
    const x = coming(i), date = isoAt(raw.start, i), dow = (new Date(date).getUTCDay() + 6) % 7;
    return { d: i, date, dow, holiday: x?.holiday ?? null, pattern: x?.holiday ? 6 : dow, known: !!x, closed };
  }
  // Everything the team needs for the next day, using only what was known on day d.
  function prepare(d) {
    const next = nextDay(d);
    return { next, counters: counters.map((c, i) => { const staff = staffPlan(i, next.pattern, d), bake = bakePlan(i, next.pattern, d), peak = staff.reduce((a, h) => h.arrivals > (a?.arrivals ?? -1) ? h : a, null); return { c: i, name: c.name, bake, staff, peak, customers: staff.reduce((a, h) => a + h.arrivals, 0), short: staff.filter(h => h.need > h.staff), spare: staff.filter(h => h.need < h.staff) }; }) };
  }
  // Blank rows for a day file, normally the next day: the products and hours each counter had lately, and a plan from
  // the last four such weekdays. For a day that is already here, its own plan and calendar are used.
  function dayTemplate(i = N) {
    const date = isoAt(raw.start, i), dow = (new Date(date).getUTCDay() + 6) % 7, x = coming(i), from = Math.max(0, i - 28), ls = new Map(), hs = new Map(), same = [];
    for (let d = i - 1; d >= 0 && same.length < 4; d--) if (days[d].dow === dow && !days[d].closed && !days[d].holiday) same.push(d);
    eachLine({ from, to: Math.max(from, i - 1) }, l => ls.set(l[1] * 1e4 + l[2], l)); for (const d of same.length ? same : [lastOpen(Math.max(0, i - 1))]) eachHour({ from: d, to: d }, h => hs.set(h[1] * 100 + h[2], h));
    const sorted = m => [...m].sort((a, b) => a[0] - b[0]).map(x => x[1]), plan = i < N && !x.closed ? days[i].plan : counters.map((_, c) => Math.round(same.reduce((a, d) => a + days[d].plan[c], 0) / (same.length || 1)));
    return { day: { date, dow, holiday: x?.holiday ?? null, closed: false, break: !!x?.break, temp: null, rain: null, plan }, rows: { lines: sorted(ls), hourly: sorted(hs) } };
  }

  // ---------- this year against last year ----------
  const sameDate = (iso, back) => { const y = +iso.slice(0, 4) - back, md = iso.slice(5); return dayOf(`${y}-${md === '02-29' ? '02-28' : md}`); };
  // The day a year earlier that is fairest to compare with: the same public holiday, the same date between 24 December
  // and 6 January, and otherwise the same weekday 52 weeks before (a week earlier or later if that day was unusual).
  const festive = iso => iso.slice(5) >= '12-24' || iso.slice(5) <= '01-06';
  function yearAgo(d) {
    const x = days[d], ok = i => i >= 0 && !days[i].closed; if (x.closed) return null;
    if (x.holiday) { const i = days.findIndex((y, k) => y.holiday === x.holiday && Math.abs(d - k - 365) < 60); if (i >= 0 && ok(i)) return i; }
    if (festive(x.date)) { const i = sameDate(x.date, 1); return ok(i) ? i : null; }
    for (const back of [364, 371, 357]) if (d - back >= 0 && ok(d - back) && !days[d - back].holiday && !festive(days[d - back].date)) return d - back;
    return null;
  }
  // The same dates one year earlier, or null when the data does not reach back that far.
  const lastYear = f => { const a = sameDate(days[f.from].date, 1), b = sameDate(days[f.to].date, 1); return a < 0 ? null : { ...f, from: a, to: b }; };
  const weeksAgo = f => f.from - 364 < 0 ? null : { ...f, from: f.from - 364, to: f.to - 364 };
  const yearStart = (d = N - 1) => Math.max(0, dayOf(days[d].date.slice(0, 4) + '-01-01'));
  const openIn = f => { let n = 0; for (let d = f.from; d <= f.to; d++) if (!days[d].closed) n++; return n; };

  // Why the sales of period a differ from those of period b. The steps add up exactly from b to a.
  function compare(a, b) {
    const ba = bridge(a), bb = bridge(b), count = f => { const n = Array(7).fill(0); for (let d = f.from; d <= f.to; d++) if (!days[d].closed) n[patternOf(d)]++; return n; }, na = count(a), nb = count(b), planOn = Array(7).fill(0);
    for (let d = b.from; d <= b.to; d++) if (!days[d].closed) for (const c of pick(b)) planOn[patternOf(d)] += days[d].plan[c];
    // A weekday that period b did not have takes its usual share of an average day.
    const all = { sum: Array(7).fill(0), n: count({ from: 0, to: N - 1 }) }; for (let d = 0; d < N; d++) if (!days[d].closed) for (const c of pick(b)) all.sum[patternOf(d)] += days[d].plan[c];
    const use = k => all.n[k] ? all.sum[k] / all.n[k] : 0, scale = nb.reduce((x, n, k) => x + n * use(k), 0) ? planOn.reduce((x, y) => x + y) / nb.reduce((x, n, k) => x + n * use(k), 0) : 1;
    const calendar = na.reduce((x, n, k) => x + (n - nb[k]) * (nb[k] ? planOn[k] / nb[k] : use(k) * scale), 0);
    const steps = [{ id: 'calendar', value: calendar }, { id: 'demand', value: ba.plan + ba.underlying - bb.plan - bb.underlying - calendar }, { id: 'rain', value: ba.rain - bb.rain }, { id: 'hot', value: ba.hot - bb.hot }];
    for (const id of new Set([...Object.keys(bb.events), ...Object.keys(ba.events)])) steps.push({ id: 'event', event: eventById[id], now: id in ba.events, then: id in bb.events, value: (ba.events[id] || 0) - (bb.events[id] || 0) });
    steps.push({ id: 'soldOut', value: ba.soldOut - bb.soldOut }, { id: 'queue', value: ba.queue - bb.queue }, { id: 'discount', value: ba.discount - bb.discount });
    return { a, b, now: totals(a), then: totals(b), open: [openIn(a), openIn(b)], weekdays: na.map((n, k) => n - nb[k]), steps: steps.filter(x => Math.abs(x.value) >= .005) };
  }
  // Product sales in both periods, biggest gain first. Products sold in only one period count as zero in the other.
  function compareProducts(a, b) {
    const A = byProduct(a), B = byProduct(b), get = (l, p) => l.find(x => x.p === p);
    return products.map((x, p) => { const n = get(A, p), t = get(B, p); return { p, name: x.name, cat: x.cat, now: n?.sales || 0, then: t?.sales || 0, units: n?.units || 0, unitsThen: t?.units || 0 }; }).filter(x => x.now || x.then).map(x => ({ ...x, diff: x.now - x.then })).sort((x, y) => y.diff - x.diff);
  }

  function headline(f) {
    const t = totals(f), h = health(f), act = h.filter(x => x.level === 'act').length, l = losses(f), who = f.counter == null ? 'The branch' : 'T' + at(f.counter).slice(1);
    const near = Math.abs(t.vsPlan) < .005, verb = near ? 'sold in line with plan' : t.vsPlan > 0 ? `sold ${pct(t.vsPlan)} more than planned` : `sold ${pct(-t.vsPlan)} less than planned`;
    return { title: `${who} ${verb}${f.counter == null ? (t.profit >= 0 ? ` and kept ${eur(t.profit)} profit` : ` and lost ${eur(-t.profit)}`) : ''}.`, act, watch: h.filter(x => x.level === 'watch').length, top: l[0], second: l[1], lost: t.lost, share: t.lost / t.sales };
  }
  return { raw, N, days, products, counters, events: ev, months, totals, daily, byCounter, byMonth, previous, byProduct, heat, productHours, bridge, eventImpact, eventById, losses, patterns, actions, health, dayReasons, productWhy, bakePlan, staffPlan, headline, dayOf, normal, cell, need, at, bars, hours: HOURS, lastOpen, usual, dayHours, standing, monthToDate, nextDay, prepare, dayTemplate, yearAgo, lastYear, weeksAgo, yearStart, openIn, compare, compareProducts };
}

export const eur = (v, dp = 0) => (v < 0 ? '−' : '') + '€' + Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const eurK = v => { const a = Math.abs(v), s = v < 0 ? '−€' : '€'; return a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? s + (a / 1e3).toFixed(a >= 1e5 || a % 1e3 === 0 ? 0 : 1) + 'K' : eur(v); };
export const pct = (v, dp = 1) => (v < 0 ? '−' : '') + (Math.abs(v) * 100).toFixed(dp) + '%';
export const sign = (v, dp = 1) => (+(v * 100).toFixed(dp) === 0 ? '' : v > 0 ? '+' : '−') + (Math.abs(v) * 100).toFixed(dp) + '%';
export const plural = n => ({ 'Jambon-beurre': 'jambon-beurres', 'Pain au chocolat': 'pains au chocolat', 'Pain aux raisins': 'pains aux raisins', 'Chausson aux pommes': 'chaussons aux pommes', 'Six-cereal loaf': 'six-cereal loaves', 'Pain de campagne': 'pains de campagne', 'Chicken crudités': 'chicken crudités', 'Baguette tradition': 'baguettes tradition', 'Flûte ancienne': 'flûtes anciennes', 'Mille-feuille': 'mille-feuilles', 'Paris-Brest': 'Paris-Brests', 'Quiche lorraine': 'quiches lorraines' }[n] || n[0].toLowerCase() + n.slice(1) + 's');
