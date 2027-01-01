// The Excel layout of the dashboard: turns the data into a workbook, and a workbook back into checked data.
import { writeXlsx, readXlsx, fromSerial, FileProblem } from './xlsx.js';
export { FileProblem };
const iso = (start, d) => new Date(Date.parse(start) + d * 864e5).toISOString().slice(0, 10), yes = v => v ? 'Yes' : 'No';
export const MAX_DAYS = 800; // a little over two years, so a whole year can always be compared with the one before
const KIND = { demand: 'Demand', operations: 'Operations', cost: 'Cost' };

export const toBook = raw => writeXlsx(toSheets(raw));
export function toSheets(raw) {
  const C = raw.counters.map(c => c.name), P = raw.products.map(p => p.name), D = d => raw.days[d].date, months = [...new Set(raw.days.map(d => +d.date.slice(5, 7)))];
  return [
    { name: 'Read me', plain: true, widths: [28, 92], rows: [
      [raw.simulated ? 'Bakery sales, simulated data' : 'Bakery sales data'],
      raw.simulated ? ['Important', "Every number in this file is invented. These are not Paul's real figures."] : ['Contents', 'Data exported from the bakery sales dashboard.'],
      ['How to import', 'Open the dashboard, choose “Import data”, and select this file. The whole dashboard is calculated again from it.'],
      ['How to use other data', 'Keep the sheet names and the column titles in the first row. Replace the rows below them. Then save as .xlsx and import the file.'],
      ['Settings', 'Staff cost, monthly fixed costs, and whether the data is Simulated or Real. The dashboard shows a warning label unless this says Real.'],
      ['Counters', 'One row per counter, with the customers one person can serve in an hour.'],
      ['Products', 'Price and ingredient cost per piece, without VAT. “Baked fresh” is Yes for items that are thrown away when unsold.'],
      ['Days', `One row for every calendar day, with no gaps, and the sales plan for each counter. Between 7 and ${MAX_DAYS} days. With two years, each day can be compared with the year before.`],
      ['Daily sales', 'One row per day, counter and product. “Missed” is the number of pieces customers wanted after the item sold out. Leave it empty if you do not know.'],
      ['Hourly', 'One row per day, counter and hour. “Hour” is the starting hour, so 8 means 8:00 to 9:00.'],
      ['Diary', 'Optional. Events that explain results. Type is Demand, Operations or Cost. Separate several counters with a semicolon, or leave empty for the whole branch.'],
      ['Hours by product', 'Optional. Pieces sold by month and hour, used for the busiest hour of each product.'],
    ] },
    { name: 'Settings', head: ['Setting', 'Value'], types: ['text', 'num'], widths: [44, 18], rows: [['Data is Simulated or Real', raw.simulated ? 'Simulated' : 'Real'], ['Counter staff cost per hour', raw.branch.labourRate], ['Fixed costs per month', raw.branch.fixedPerMonth]] },
    { name: 'Counters', head: ['Counter', 'Customers per person per hour'], types: ['text', 'int'], widths: [30, 32], rows: raw.counters.map(c => [c.name, c.cap]) },
    { name: 'Products', head: ['Product', 'Category', 'Price', 'Ingredient cost', 'Baked fresh'], types: ['text', 'text', 'eur', 'eur', 'text'], widths: [26, 18, 12, 17, 14], rows: raw.products.map(p => [p.name, p.cat, p.price, p.cost, yes(p.fresh)]) },
    { name: 'Days', head: ['Date', 'Closed', 'Public holiday', 'School break', 'Max temperature', 'Rain mm', ...C.map(c => 'Plan ' + c)], types: ['date', 'text', 'text', 'text', 'num', 'num', ...C.map(() => 'eur')], rows: raw.days.map(d => [d.date, yes(d.closed), d.holiday, yes(d.break), d.temp, d.rain, ...d.plan]) },
    { name: 'Daily sales', head: ['Date', 'Counter', 'Product', 'Baked', 'Sold', 'Missed', 'Sold out from hour', 'Net sales', 'Discount', 'Ingredient cost per piece'], types: ['date', 'text', 'text', 'int', 'int', 'int', 'int', 'eur', 'eur', 'num'], widths: [12, 24, 24, 10, 10, 10, 20, 13, 12, 27], rows: raw.lines.map(l => [D(l[0]), C[l[1]], P[l[2]], l[3], l[4], l[5], l[6] || null, l[7], l[8], l[9]]) },
    { name: 'Hourly', head: ['Date', 'Counter', 'Hour', 'Customers arrived', 'Customers served', 'Net sales', 'Staff', 'Sales lost to queue'], types: ['date', 'text', 'int', 'int', 'int', 'eur', 'int', 'eur'], widths: [12, 24, 8, 20, 19, 13, 8, 21], rows: raw.hourly.map(h => [D(h[0]), C[h[1]], ...h.slice(2)]) },
    { name: 'Diary', head: ['Event', 'Type', 'From', 'To', 'Counters', 'Note'], types: ['text', 'text', 'date', 'date', 'text', 'text'], widths: [28, 13, 12, 12, 52, 90], rows: raw.events.map(e => [e.name, KIND[e.kind], e.from, e.to, e.counters ? e.counters.map(id => raw.counters.find(c => c.id === id).name).join('; ') : null, e.note]) },
    { name: 'Hours by product', head: ['Month', 'Counter', 'Product', 'Hour', 'Pieces sold'], types: ['int', 'text', 'text', 'int', 'int'], widths: [9, 24, 24, 8, 14], rows: raw.productHours.map(r => [r[0] + 1, C[r[1]], P[r[2]], r[3], r[4]]).sort((a, b) => months.indexOf(a[0]) - months.indexOf(b[0])) },
  ];
}

// A small file for one new day. With `filled` it holds that day's results, otherwise blank cells to type into.
export const toDayBook = (raw, day, rows, filled) => writeXlsx(toDaySheets(raw, day, rows, filled));
export function toDaySheets(raw, day, { lines, hourly }, filled = false) {
  const days = [day].flat(), row = r => [days.length > 1 ? r[0] : 0, ...r.slice(1)]; day = days.at(-1);
  const all = Object.fromEntries(toSheets({ ...raw, days, lines: lines.map(row), hourly: hourly.map(row), events: [], productHours: [] }).map(s => [s.name, s]));
  if (!filled) { for (const r of all['Daily sales'].rows) for (const i of [3, 4, 5, 6, 7, 8]) r[i] = null; for (const r of all.Hourly.rows) for (const i of [3, 4, 5, 6, 7]) r[i] = null; all.Days.rows[0][4] = all.Days.rows[0][5] = null; }
  all.Settings.rows.length = 1;
  return [{ name: 'Read me', plain: true, widths: [28, 92], rows: [
    [filled ? `Sales of ${days.map(d => d.date).join(' and ')}` : `Day file for ${day.date}`],
    ...(raw.simulated ? [['Important', filled ? "Every number in this file is invented. These are not Paul's real figures." : 'This day is added to simulated data, so the dashboard keeps its simulated label.']] : []),
    ['How to use it', 'Fill in the empty cells after closing time, save the file, and choose it on the “Import data” page. The day is added to the data already there.'],
    ['Daily sales', 'Fill in “Baked” for fresh items and “Sold” for every item. Type 0 if nothing was sold. “Net sales” may stay empty: it is then sold pieces times the price, minus the discount.'],
    ['Missed', 'Pieces that customers asked for after the item sold out, and the hour it ran out. Leave empty if nothing ran out or nobody counted.'],
    ['Hourly', 'Fill in “Customers served” and “Staff”. Everything else may stay empty. Empty sales are divided over the hours by customers served.'],
    ['Days', 'Check the plan, and add the weather. If the branch was closed, write Yes under “Closed” and leave the other sheets as they are.'],
    ['Diary', 'Optional. Anything unusual, such as a fault or an offer. Type is Demand, Operations or Cost. Repeat the name of an event that is still going on.'],
    ['Corrections', 'Import a day again to replace it.'],
  ] }, all.Settings, all.Days, all['Daily sales'], all.Hourly, all.Diary];
}

const key = s => String(s ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
const slug = s => key(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

// Reads a workbook. A file without the Counters and Products sheets is a day file: its days are added to `base`,
// the data already in the dashboard. Throws FileProblem with a plain message; its `list` names each wrong cell.
const unreadable = e => { throw e instanceof FileProblem ? e : new FileProblem('The Excel file could not be read. Open it in Excel, save it again as .xlsx, and retry.'); };
export async function fromBook(bytes, base = null) {
  const book = await readXlsx(bytes).catch(unreadable);
  const problems = []; let more = 0; const bad = (sheet, row, msg) => { problems.length < 12 ? problems.push(`${sheet}${row ? `, row ${row}` : ''}: ${msg}`) : more++; };
  const stop = () => { if (problems.length) { const e = new FileProblem('The file was not imported, because some cells need fixing first.'); e.list = more ? [...problems, `And ${more} more.`] : problems; throw e; } };
  const find = n => [...book.sheets].find(([k]) => key(k) === key(n))?.[1];
  async function sheet(name, cols, optional) {
    const get = find(name); if (!get) { if (!optional) bad(name, 0, 'this sheet is missing.'); return null; }
    const [h, ...rows] = (await get().catch(unreadable)).filter(r => r.v.some(v => v !== null && v !== undefined && v !== '')); if (!h) { if (!optional) bad(name, 0, 'the sheet is empty.'); return null; }
    const at = {}, head = h.v.map(key); for (const c of cols) { at[c.t] = head.indexOf(key(c.t)); if (at[c.t] < 0 && !c.opt) bad(name, h.n, `the column “${c.t}” is missing.`); }
    if (!optional && !rows.length) bad(name, 0, 'there are no rows below the titles.');
    return { name, head, rows, get: (r, t) => at[t] < 0 ? null : r.v[at[t]] ?? null };
  }
  const col = (...a) => a.map(t => t.startsWith('?') ? { t: t.slice(1), opt: true } : { t });
  const num = (s, r, t, { min = 0, int = false, blank } = {}) => { let v = s.get(r, t); if (v === null || v === '') { if (blank !== undefined) return blank; bad(s.name, r.n, `“${t}” is empty.`); return 0; } if (typeof v === 'string') v = +v.replace(/[€\s\u00a0]/g, '').replace(/,(?=\d{3}\b)/g, ''); if (!Number.isFinite(v) || v < min || (int && Math.abs(v - Math.round(v)) > 1e-6)) { bad(s.name, r.n, `“${t}” must be ${int ? 'a whole number' : 'a number'}${min === 0 ? ', zero or more' : min > 0 ? ' above zero' : ''}.`); return 0; } return int ? Math.round(v) : v; };
  const day = (s, r, t) => { const v = s.get(r, t); if (typeof v === 'number' && v > 20000 && v < 80000) return fromSerial(v + (book.d1904 ? 1462 : 0)); const m = String(v ?? '').trim().match(/^(\d{4})-(\d\d?)-(\d\d?)(?:T.*)?$|^(\d\d?)\.(\d\d?)\.(\d{4})$/); if (m) { const [y, mo, d] = m[1] ? [m[1], m[2], m[3]] : [m[6], m[5], m[4]], x = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`, k = Date.parse(x); if (k && new Date(k).toISOString().startsWith(x)) return x; } bad(s.name, r.n, `“${t}” must be a date such as 2026-03-18.`); return null; };
  const flag = (s, r, t) => { const v = s.get(r, t); if (v === null || v === '' || v === false || v === 0 || /^(no|n|nein|false|falsch)$/i.test(v)) return false; if (v === true || v === 1 || /^(yes|y|ja|true|wahr)$/i.test(v)) return true; bad(s.name, r.n, `“${t}” must be Yes or No.`); return false; };
  const names = (s, t) => { const m = new Map(); s.rows.forEach(r => { const k = key(s.get(r, t)); if (!k) bad(s.name, r.n, `“${t}” is empty.`); else if (m.has(k)) bad(s.name, r.n, `“${s.get(r, t)}” appears twice.`); else m.set(k, m.size); }); return m; };
  const ref = (s, r, t, m) => { const k = m.get(key(s.get(r, t))); if (k === undefined) bad(s.name, r.n, `“${s.get(r, t) ?? ''}” is not on the ${t === 'Counter' ? 'Counters' : 'Products'} sheet.`); return k ?? 0; };

  const used = new Set(), hourOk = (s, r, v, t) => { if (v > 23) bad(s.name, r.n, `“${t}” must be between 0 and 23.`); return v; };
  const uniq = s => { let x = slug(s), i = 2; while (used.has(x)) x = `${slug(s)}-${i++}`; used.add(x); return x; };

  async function sales({ counters, products, cN, pN, CN }, add = false) {
    const sd = await sheet('Days', [...col('Date', '?Closed', '?Public holiday', '?School break', '?Max temperature', '?Rain mm'), ...CN.map(c => ({ t: 'Plan ' + c }))]); stop();
    const days = sd.rows.map(r => { const date = day(sd, r, 'Date'); return { n: r.n, date, dow: date ? (new Date(date).getUTCDay() + 6) % 7 : 0, holiday: String(sd.get(r, 'Public holiday') ?? '').trim() || null, closed: flag(sd, r, 'Closed'), break: flag(sd, r, 'School break'), temp: num(sd, r, 'Max temperature', { min: -60, blank: null }), rain: num(sd, r, 'Rain mm', { blank: 0 }), plan: CN.map(c => num(sd, r, 'Plan ' + c, { blank: 0 })) }; }); stop();
    days.sort((a, b) => a.date < b.date ? -1 : 1); days.forEach((d, i) => { if (i && Date.parse(d.date) - Date.parse(days[i - 1].date) !== 864e5) bad('Days', d.n, d.date === days[i - 1].date ? `${d.date} appears twice.` : `days are missing between ${days[i - 1].date} and ${d.date}.`); });
    if (add ? days.length > 60 : days.length < 7 || days.length > MAX_DAYS) bad('Days', 0, `it has ${days.length} days. ${add ? 'A day file can hold up to 60.' : `Use between 7 and ${MAX_DAYS}.`}`); stop();
    const dN = new Map(days.map((d, i) => [d.date, i])), dref = (s, r) => { const x = day(s, r, 'Date'); if (x === null) return 0; const k = dN.get(x); if (k === undefined) bad(s.name, r.n, `${x} is not on the Days sheet.`); else if (days[k].closed) bad(s.name, r.n, `${x} is marked as closed on the Days sheet.`); return k ?? 0; };
    const sl = await sheet('Daily sales', col('Date', 'Counter', 'Product', 'Baked', 'Sold', '?Missed', '?Sold out from hour', 'Net sales', '?Discount', '?Ingredient cost per piece')), sh = await sheet('Hourly', col('Date', 'Counter', 'Hour', 'Customers arrived', 'Customers served', 'Net sales', 'Staff', '?Sales lost to queue')); stop();
    const dup = (s, r, set, k) => { if (set.has(k)) bad(s.name, r.n, 'this row repeats an earlier one.'); set.add(k); };
    if (add) for (const [s, cols] of [[sl, ['Baked', 'Sold', 'Net sales']], [sh, ['Customers arrived', 'Customers served', 'Net sales', 'Staff']]]) s.rows = s.rows.filter(r => { const k = dN.get(day(s, r, 'Date')); return !(k !== undefined && days[k].closed && cols.every(c => s.get(r, c) === null || s.get(r, c) === '')); });
    const s1 = new Set(), lines = sl.rows.map(r => {
      const d = dref(sl, r), c = ref(sl, r, 'Counter', cN), p = ref(sl, r, 'Product', pN), sold = num(sl, r, 'Sold', { int: true }), made = num(sl, r, 'Baked', { int: true, blank: add && products[p].fresh ? undefined : sold }), missed = num(sl, r, 'Missed', { int: true, blank: 0 });
      if (products[p].fresh && made < sold) bad('Daily sales', r.n, `more was sold (${sold}) than baked (${made}).`); dup(sl, r, s1, d * 1e6 + c * 1e4 + p);
      return [d, c, p, made, sold, missed, hourOk(sl, r, num(sl, r, 'Sold out from hour', { int: true, blank: 0 }), 'Sold out from hour'), num(sl, r, 'Net sales', { blank: Math.round((sold * products[p].price - num(sl, r, 'Discount', { blank: 0 })) * 100) / 100 }), num(sl, r, 'Discount', { blank: 0 }), num(sl, r, 'Ingredient cost per piece', { blank: products[p].cost })];
    }).sort((a, b) => a[0] - b[0]);
    const s2 = new Set(), hourly = sh.rows.map(r => {
      const d = dref(sh, r), c = ref(sh, r, 'Counter', cN), h = hourOk(sh, r, num(sh, r, 'Hour', { int: true }), 'Hour'), served = num(sh, r, 'Customers served', { int: true }), arr = num(sh, r, 'Customers arrived', { int: true, blank: served });
      if (served > arr) bad('Hourly', r.n, `more customers were served (${served}) than arrived (${arr}).`); dup(sh, r, s2, d * 1e6 + c * 1e4 + h);
      return [d, c, h, arr, served, num(sh, r, 'Net sales', { blank: null }), num(sh, r, 'Staff'), num(sh, r, 'Sales lost to queue', { blank: 0 })];
    }).sort((a, b) => a[0] - b[0]); stop();
    // Hours without sales figures share the counter's sales of that day by customers served.
    const perDay = new Map(); for (const h of hourly) { const k = h[0] * 100 + h[1]; perDay.set(k, [...(perDay.get(k) || []), h]); }
    for (const [k, hs] of perDay) { const n = hs.reduce((x, h) => x + h[4], 0); if (hs.every(h => h[5] === null)) { const total = lines.reduce((x, l) => x + (l[0] * 100 + l[1] === k ? l[7] : 0), 0); for (const h of hs) h[5] = n ? Math.round(total * h[4] / n * 100) / 100 : 0; } else for (const h of hs) h[5] ??= 0; }
    // Every open day with sales needs a plan, and the two sales sheets must tell the same story.
    const a = new Map(), b = new Map(), addTo = (m, k, v) => m.set(k, (m.get(k) || 0) + v); for (const l of lines) addTo(a, l[0] * 100 + l[1], l[7]); for (const h of hourly) addTo(b, h[0] * 100 + h[1], h[5]);
    for (const [k, v] of a) { const d = days[k / 100 | 0], c = k % 100, w = b.get(k); if (v > 0 && !d.plan[c]) bad('Days', d.n, `the plan for ${CN[c]} is empty, but there are sales on ${d.date}.`); if (w === undefined) bad('Hourly', 0, `there are no rows for ${CN[c]} on ${d.date}.`); else if (Math.abs(v - w) > Math.max(1, v * .01)) bad('Hourly', 0, `sales of ${CN[c]} on ${d.date} are €${w.toFixed(2)}, but Daily sales adds up to €${v.toFixed(2)}.`); }
    if (add) days.forEach((d, i) => { if (!d.closed && !lines.some(l => l[0] === i)) bad('Daily sales', 0, `there are no rows for ${d.date}.`); });
    for (const k of b.keys()) if (!a.has(k)) bad('Daily sales', 0, `there are no rows for ${CN[k % 100]} on ${days[k / 100 | 0].date}.`);
    return { days: days.map(({ n, ...d }) => d), lines, hourly };
  }
  async function diary({ counters, cN }, first, last) {
    const se = await sheet('Diary', col('Event', 'Type', 'From', 'To', '?Counters', '?Note'), true), events = [];
    for (const r of se?.rows || []) {
      const name = String(se.get(r, 'Event') ?? '').trim(), kind = key(se.get(r, 'Type')), from = day(se, r, 'From'), to = day(se, r, 'To'), list = String(se.get(r, 'Counters') ?? '').split(';').map(x => x.trim()).filter(Boolean);
      if (!name) bad('Diary', r.n, '“Event” is empty.'); if (!KIND[kind]) bad('Diary', r.n, '“Type” must be Demand, Operations or Cost.'); if (from && to && from > to) bad('Diary', r.n, '“From” is later than “To”.');
      const cs = list.map(x => { const k = cN.get(key(x)); if (k === undefined) bad('Diary', r.n, `“${x}” is not on the Counters sheet.`); return k; });
      if (from && to && to >= first && from <= last) events.push({ id: uniq(name || 'event'), kind, from: from < first ? first : from, to: to > last ? last : to, counters: cs.length ? cs.map(k => counters[k]?.id) : null, name, note: String(se.get(r, 'Note') ?? '').trim() });
    }
    return events;
  }

  async function addDays() {
    const lists = { counters: base.counters, products: base.products, CN: base.counters.map(c => c.name), cN: new Map(base.counters.map((c, i) => [key(c.name), i])), pN: new Map(base.products.map((p, i) => [key(p.name), i])) };
    for (const x of base.events) used.add(x.id);
    const { days, lines, hourly } = await sales(lists, true), n0 = Math.round((Date.parse(days[0].date) - Date.parse(base.start)) / 864e5), next = iso(base.start, base.days.length);
    if (n0 > base.days.length) bad('Days', 0, `the next day needed is ${next}, but this file starts on ${days[0].date}.`);
    if (n0 < 0) bad('Days', 0, `${days[0].date} is before the first day in the dashboard, ${base.start}.`);
    const events = await diary(lists, days[0].date, days.at(-1).date), ss = await sheet('Settings', col('Setting', 'Value'), true), kind = ss?.rows.find(r => key(ss.get(r, 'Setting')) === 'data is simulated or real'); stop();
    const has = d => d >= n0 && d < n0 + days.length, shift = r => [r[0] + n0, ...r.slice(1)], join = (old, add) => [...old.filter(r => !has(r[0])), ...add.map(shift)].sort((a, b) => a[0] - b[0]);
    const all = base.days.slice(); days.forEach((d, i) => { all[n0 + i] = d; });
    const cut = Math.max(0, all.length - MAX_DAYS), start = iso(base.start, cut), drop = rows => rows.filter(r => r[0] >= cut).map(r => [r[0] - cut, ...r.slice(1)]), ev = base.events.map(e => ({ ...e }));
    for (const e of events) { const old = ev.find(o => key(o.name) === key(e.name) && o.kind === e.kind && Date.parse(e.from) <= Date.parse(o.to) + 864e5 && e.to >= o.from); if (old) { if (e.to > old.to) old.to = e.to; if (e.from < old.from) old.from = e.from; } else ev.push(e); }
    const raw = { ...base, simulated: base.simulated || !!(kind && key(ss.get(kind, 'Value')) === 'simulated'), start, days: all.slice(cut), lines: drop(join(base.lines, lines)), hourly: drop(join(base.hourly, hourly)), events: ev.filter(e => e.to >= start).map(e => ({ ...e, from: e.from < start ? start : e.from })) };
    return Object.defineProperty(raw, 'added', { value: { dates: days.map(d => d.date), replaced: days.filter((_, i) => n0 + i < base.days.length).length } });
  }

  if (base && !find('Counters') && !find('Products') && find('Days')) return addDays();
  const sc = await sheet('Counters', col('Counter', 'Customers per person per hour')), sp = await sheet('Products', col('Product', 'Category', 'Price', 'Ingredient cost', 'Baked fresh')); stop();
  const cN = names(sc, 'Counter'), pN = names(sp, 'Product'), CN = sc.rows.map(r => String(sc.get(r, 'Counter')).trim());
  const counters = sc.rows.map((r, i) => ({ id: uniq(CN[i]), name: CN[i], cap: num(sc, r, 'Customers per person per hour', { min: .1 }) }));
  const products = sp.rows.map(r => ({ id: uniq(sp.get(r, 'Product')), name: String(sp.get(r, 'Product')).trim(), cat: String(sp.get(r, 'Category') ?? 'Other').trim(), price: num(sp, r, 'Price', { min: .001 }), cost: num(sp, r, 'Ingredient cost'), fresh: flag(sp, r, 'Baked fresh') ? 1 : 0 }));
  if (counters.length > 12) bad('Counters', 0, 'the dashboard can show up to 12 counters.');

  const { days, lines, hourly } = await sales({ counters, products, cN, pN, CN });
  const events = await diary({ counters, cN }, days[0].date, days.at(-1).date);
  const sph = await sheet('Hours by product', col('Month', 'Counter', 'Product', 'Hour', 'Pieces sold'), true);
  const productHours = (sph?.rows || []).map(r => { const m = num(sph, r, 'Month', { int: true }); if (m < 1 || m > 12) bad(sph.name, r.n, '“Month” must be between 1 and 12.'); return [m - 1, ref(sph, r, 'Counter', cN), ref(sph, r, 'Product', pN), hourOk(sph, r, num(sph, r, 'Hour', { int: true }), 'Hour'), num(sph, r, 'Pieces sold', { int: true })]; });
  const ss = await sheet('Settings', col('Setting', 'Value'), true), set = new Map((ss?.rows || []).map(r => [key(ss.get(r, 'Setting')), r]));
  const setting = (t, def) => { const r = set.get(key(t)); return r ? num(ss, r, 'Value', { blank: def }) : def; }, kindRow = set.get(key('Data is Simulated or Real'));
  const branch = { labourRate: setting('Counter staff cost per hour', 0), fixedPerMonth: setting('Fixed costs per month', 0) }; stop();
  return { simulated: !(kindRow && key(ss.get(kindRow, 'Value')) === 'real'), branch, start: days[0].date, counters, products, events, days, lines, hourly, productHours };
}
