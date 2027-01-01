// Simulates the branch hour by hour and writes data/*.csv and site/data.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import * as C from './config.mjs';
import { toBook, toDayBook } from '../site/js/book.js';
import { upTo } from '../site/js/model.js';

export function simulate(seed = C.SEED, dayCount = C.DAYS) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const poisson = m => {
    if (m <= 0) return 0;
    if (m > 40) return Math.max(0, Math.round(m + Math.sqrt(m) * gauss()));
    const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1;
  };
  const t0 = Date.parse(C.START);
  const iso = d => new Date(t0 + d * 864e5).toISOString().slice(0, 10);
  const inRange = (x, a, b) => x >= a && x <= b;
  const P = C.PRODUCTS, pIdx = Object.fromEntries(P.map((p, i) => [p.id, i]));

  // How a product's popularity moves through the day and the year.
  const hourLift = (p, h) => {
    if (p.cat === 'Viennoiserie') return h < 11 ? 1.18 : h < 15 ? .72 : .9;
    if (p.cat === 'Savoury') return h < 10 ? .25 : h < 15 ? 1.75 : .7;
    if (p.cat === 'Bread') return h < 11 ? 1.15 : h < 15 ? .65 : 1.3;
    if (p.id === 'iced' || p.id === 'water') return h < 10 ? .5 : 1.3;
    return 1;
  };
  const tempLift = (p, t) => p.id === 'iced' ? Math.max(.15, Math.min(4, 1 + (t - 14) / 7)) : p.id === 'water' ? 1 + Math.max(0, t - 18) / 14
    : p.id === 'hotchoc' ? Math.max(.2, 1.3 - (t - 5) / 22) : p.cat === 'Drinks' && p.id !== 'juice' ? 1 - Math.max(0, t - 24) / 60 : 1;
  const monthLift = (p, m) => p.id === 'strawberry' ? [.6, .65, .85, 1.1, 1.45, 1.5, 1.25, 1, .85, .75, .65, .6][m] : 1;
  const normalTemp = d => { const doy = (Date.parse(iso(d)) - Date.parse(iso(d).slice(0, 4) + '-01-01')) / 864e5; return 14.5 - 12.5 * Math.cos(2 * Math.PI * (doy - 18) / 365); };

  // Bake plans follow the average weekday; these factors are the habits that go wrong.
  const bakeHabit = (c, p, dow) => {
    let k = 1.09;
    if (c.id === 'station' && p.cat === 'Viennoiserie') k = dow < 5 ? .9 : 1.12;
    if (c.id === 'street' && p.cat === 'Viennoiserie') k = 1.24;
    if (c.id === 'street' && p.id === 'chausson') k = 1.5;
    if (c.id === 'bread' && p.cat === 'Bread') k = dow === 5 ? .92 : dow === 6 ? 1.3 : 1.1;
    if (c.id === 'bread' && p.cat === 'Savoury') k = dow === 5 ? 1.32 : 1.1;
    if (c.id === 'patisserie') k = dow === 0 ? 1.45 : dow === 5 ? 1.0 : 1.14;
    if (p.id === 'parisbrest') k = 1.6;
    return k;
  };
  const curve = (c, weekend) => { const w = (weekend ? c.end : c.week).map((v, i) => C.HOURS[i] < c.open ? 0 : v); const t = w.reduce((a, b) => a + b); return w.map(v => v / t); };
  const curves = C.COUNTERS.map(c => [curve(c, false), curve(c, true)]);
  const staffPlan = (c, ci, dow, h) => {
    const we = dow >= 5, hi = h - 6, mean = c.base * c.dow[dow] * curves[ci][we ? 1 : 0][hi];
    if (h < c.open) return 0;
    let n = Math.max(1, Math.ceil(mean / (c.cap * .84)));
    if (c.id === 'station' && !we && (h === 7 || h === 8)) n = Math.max(1, n - 1);
    if (c.id === 'cafe' && we && h >= 10 && h <= 12) n -= 1;
    if (c.id === 'bread' && !we && h >= 14 && h <= 16) n += 1;
    if (c.id === 'street' && h >= 13 && h <= 15) n += 1;
    return n;
  };

  const days = [], lines = [], hours = [], ph = new Map();
  let ar = 0;
  for (let d = 0; d < dayCount; d++) {
    const date = iso(d), month = +date.slice(5, 7) - 1, realDow = (new Date(date).getUTCDay() + 6) % 7;
    const holiday = C.HOLIDAYS[date] || null, closed = C.CLOSED.includes(date);
    const dow = holiday ? 6 : realDow, we = dow >= 5;
    const brk = C.SCHOOL_BREAKS.some(([a, b]) => inRange(date, a, b));
    ar = .72 * ar + 2.6 * gauss();
    let temp = normalTemp(d) + 4 + ar, rain = rnd() < .3 ? Math.round((1 + 9 * rnd() * rnd() * 1.6) * 10) / 10 : 0;
    for (const [a, b, low, extra, mm] of C.WEATHER) if (inRange(date, a, b)) { temp = low + (extra && extra * rnd()); rain = mm; }
    const grown = date >= C.GROWTH.from, md = date.slice(5);
    temp = Math.round(Math.min(36, temp) * 10) / 10;
    const active = C.EVENTS.filter(e => inRange(date, e.from, e.to));
    const dayNoise = 1 + .035 * gauss(), plan = C.COUNTERS.map(() => 0);
    days.push({ date, dow: realDow, holiday, closed, break: brk, temp, rain, plan });
    if (closed) continue;

    C.COUNTERS.forEach((c, ci) => {
      const ev = active.filter(e => !e.counters || e.counters.includes(c.id));
      const xmas = month === 11 ? (md >= '12-24' ? .82 : 1.13) : 1;
      const season = 1 + c.season[0] * Math.cos(2 * Math.PI * (month - 11.5) / 12);
      const school = brk ? (c.id === 'station' ? .84 : c.id === 'cafe' ? 1.04 : .95) : 1;
      const expected = c.base * c.dow[dow] * xmas * season * school * (grown ? 1 + C.GROWTH.plan : 1);
      const isSnow = ev.some(e => e.id === 'snow');
      const wx = isSnow ? 1 : 1 + (rain >= 4 ? c.rain : 0) + (temp >= 30 ? c.hot : 0);
      const traffic = ev.reduce((a, e) => a * (1 + (e.traffic || 0)), grown ? 1 + (C.GROWTH.demand[c.id] || 0) : 1);
      const cv = curves[ci][we ? 1 : 0], mix = Object.entries(C.MIX[c.id]).map(([id, q]) => ({ p: P[pIdx[id]], pi: pIdx[id], q }));
      // Normalise so the hourly shape does not change the day's units per customer.
      for (const m of mix) m.norm = cv.reduce((a, v, i) => a + v * hourLift(m.p, C.HOURS[i]), 0);
      const unitsPer = (m, h, t) => m.q * hourLift(m.p, h) / m.norm * tempLift(m.p, t) * monthLift(m.p, month);
      const nT = normalTemp(d) + 4;
      const planDay = mix.reduce((a, m) => a + expected * m.q * tempLift(m.p, nT) * monthLift(m.p, month) * m.p.price, 0) * .955;
      plan[ci] = Math.round(planDay * 100) / 100;

      const bakeF = ev.reduce((a, e) => a * (e.bake || 1), 1);
      const st = mix.map(m => {
        const mean = expected * m.q * monthLift(m.p, month);
        const made = m.p.fresh ? Math.max(1, Math.round(mean * bakeHabit(c, m.p, dow) * (1 + .03 * gauss()) * (m.p.cat === 'Viennoiserie' || m.p.cat === 'Bread' ? bakeF : 1))) : null;
        const second = made !== null && m.p.cat === 'Viennoiserie' ? Math.round(made * .28) : 0;
        const costUp = ev.reduce((a, e) => a + ((e.cost || {})[m.p.cat] || 0), 0), dis = ev.reduce((a, e) => a + (e.discount && e.discount.cat === m.p.cat ? e.discount.rate : 0), 0);
        return { ...m, made, stock: made === null ? Infinity : made - second, second, sold: 0, lost: 0, out: null, cost: m.p.cost * (1 + costUp), dis };
      });
      C.HOURS.forEach((h, hi) => {
        if (h < c.open) return;
        if (h === 11) for (const x of st) x.stock += x.second; // late-morning bake
        const arr = poisson(expected * wx * traffic * dayNoise * 1.0 * cv[hi]);
        let staff = staffPlan(c, ci, dow, h);
        const cut = ev.reduce((a, e) => a + (e.staff || 0), 0); if (cut && staff > 1) staff += cut;
        const cap = staff * c.cap * ev.reduce((a, e) => a * (e.capacity || 1), 1) * (1 + .05 * gauss());
        const served = arr > cap ? Math.round(cap + (arr - cap) * .4) : arr;
        let rev = 0;
        for (const x of st) {
          const want = poisson(served * unitsPer(x, h, temp)), got = Math.min(want, x.stock);
          x.stock -= got; x.sold += got;
          if (want > got) { x.lost += want - got; if (x.out === null) x.out = h; }
          rev += got * x.p.price * (1 - x.dis);
          if (got && date <= C.FILES_TO) { const k = `${month},${ci},${x.pi},${h}`; ph.set(k, (ph.get(k) || 0) + got); }
        }
        const avg = st.reduce((a, x) => a + unitsPer(x, h, temp) * x.p.price * (1 - x.dis), 0);
        hours.push([d, ci, h, arr, served, r2(rev), staff, r2((arr - served) * avg)]);
      });
      for (const x of st) {
        const gross = x.sold * x.p.price;
        lines.push([d, ci, x.pi, x.made === null ? x.sold : x.made, x.sold, x.lost, x.out ?? 0, r2(gross * (1 - x.dis)), r2(gross * x.dis), Math.round(x.cost * 1e4) / 1e4]);
      }
    });
  }
  const productHours = [...ph].map(([k, v]) => [...k.split(',').map(Number), v]);
  return { days, lines, hours, productHours };
}
const r2 = v => Math.round(v * 100) / 100;

export const EXCEL = 'bakery-landstrasse-simulated-year.xlsx';
export const DAY_EXCEL = 'simulated-day-file.xlsx';
export const LINE_COLS = ['day', 'counter', 'product', 'made', 'sold', 'missed', 'sold_out_hour', 'net_sales', 'discount', 'unit_cost'];
export const HOUR_COLS = ['day', 'counter', 'hour', 'arrivals', 'served', 'net_sales', 'staff', 'walkaway_sales'];

export function toPayload(sim) {
  return {
    simulated: true, branch: C.BRANCH, start: C.START,
    counters: C.COUNTERS.map(({ id, name, cap, open }) => ({ id, name, cap, open })), products: C.PRODUCTS,
    events: C.EVENTS.map(({ id, kind, from, to, counters, name, note }) => ({ id, kind, from, to, counters, name, note })),
    ...sim, hourly: sim.hours, hours: undefined,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const whole = JSON.parse(JSON.stringify(toPayload(simulate()))), past = upTo(whole, C.FILES_TO), root = new URL('..', import.meta.url).pathname;
  mkdirSync(root + 'data', { recursive: true });
  const csv = (name, head, rows) => writeFileSync(`${root}data/${name}.csv`, [head.join(','), ...rows.map(r => r.map(v => typeof v === 'string' && /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(','))].join('\n') + '\n');
  const D = i => past.days[i].date, K = i => C.COUNTERS[i].name, N = i => C.PRODUCTS[i].name;
  csv('daily_product_sales', ['date', 'counter', 'product', 'category', 'made', 'sold', 'missed_units', 'sold_out_from_hour', 'net_sales_eur', 'discount_eur', 'unit_cost_eur'],
    past.lines.map(l => [D(l[0]), K(l[1]), N(l[2]), C.PRODUCTS[l[2]].cat, l[3], l[4], l[5], l[6] || '', l[7], l[8], l[9]]));
  csv('hourly_counter_sales', ['date', 'counter', 'hour', 'arrivals', 'served', 'net_sales_eur', 'staff', 'walkaway_sales_eur'], past.hourly.map(l => [D(l[0]), K(l[1]), ...l.slice(2)]));
  csv('days', ['date', 'weekday', 'public_holiday', 'closed', 'school_break', 'max_temp_c', 'rain_mm', ...C.COUNTERS.map(c => 'plan_eur ' + c.name)],
    past.days.map(x => [x.date, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][x.dow], x.holiday || '', +x.closed, +x.break, x.temp, x.rain, ...x.plan]));
  csv('events', ['name', 'kind', 'from', 'to', 'counters', 'note'], past.events.map(e => [e.name, e.kind, e.from, e.to, e.counters ? e.counters.join(' ') : 'all', e.note]));
  writeFileSync(root + 'site/data.json', JSON.stringify(whole));
  writeFileSync(root + 'data/' + EXCEL, await toBook(past));
  // The first two days of 2027 (one closed, one open) as an example of a day file.
  const n = past.days.length, mine = r => r[0] >= n && r[0] < n + 2, shift = r => [r[0] - n, ...r.slice(1)];
  writeFileSync(root + 'data/' + DAY_EXCEL, await toDayBook(past, whole.days.slice(n, n + 2), { lines: whole.lines.filter(mine).map(shift), hourly: whole.hourly.filter(mine).map(shift) }, true));
  console.log(`${whole.days.length} days, ${whole.lines.length} product rows, ${whole.hourly.length} hourly rows; files stop after ${n} days`);
}
