// The Excel layout of the dashboard: turns the data into a workbook, and a workbook back into checked data.
import { writeXlsx, readXlsx, fromSerial, FileProblem } from './xlsx.js';
export { FileProblem };
const iso = (start, d) => new Date(Date.parse(start) + d * 864e5).toISOString().slice(0, 10), yes = v => v ? 'Yes' : 'No';
const KIND = { demand: 'Demand', operations: 'Operations', cost: 'Cost' };

export const toBook = raw => writeXlsx(toSheets(raw));
export function toSheets(raw) {
  const C = raw.counters.map(c => c.name), P = raw.products.map(p => p.name), D = d => raw.days[d].date, months = [...new Set(raw.days.map(d => +d.date.slice(5, 7)))];
  return [
    { name: 'Read me', plain: true, widths: [28, 92], rows: [
      [raw.simulated ? 'Bakery sales, one year of simulated data' : 'Bakery sales data'],
      raw.simulated ? ['Important', "Every number in this file is invented. These are not Paul's real figures."] : ['Contents', 'Data exported from the bakery sales dashboard.'],
      ['How to import', 'Open the dashboard, choose “Import data”, and select this file. The whole dashboard is calculated again from it.'],
      ['How to use other data', 'Keep the sheet names and the column titles in the first row. Replace the rows below them. Then save as .xlsx and import the file.'],
      ['Settings', 'Staff cost, monthly fixed costs, and whether the data is Simulated or Real. The dashboard shows a warning label unless this says Real.'],
      ['Counters', 'One row per counter, with the customers one person can serve in an hour.'],
      ['Products', 'Price and ingredient cost per piece, without VAT. “Baked fresh” is Yes for items that are thrown away when unsold.'],
      ['Days', 'One row for every calendar day, with no gaps, and the sales plan for each counter. Between 7 and 366 days.'],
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

const key = s => String(s ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
const slug = s => key(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

// Reads a workbook. Throws FileProblem with a plain message; its `list` names each wrong cell.
const unreadable = e => { throw e instanceof FileProblem ? e : new FileProblem('The Excel file could not be read. Open it in Excel, save it again as .xlsx, and retry.'); };
export async function fromBook(bytes) {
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

  const sc = await sheet('Counters', col('Counter', 'Customers per person per hour')), sp = await sheet('Products', col('Product', 'Category', 'Price', 'Ingredient cost', 'Baked fresh')); stop();
  const cN = names(sc, 'Counter'), pN = names(sp, 'Product'), CN = sc.rows.map(r => String(sc.get(r, 'Counter')).trim()), used = new Set();
  const uniq = s => { let x = slug(s), i = 2; while (used.has(x)) x = `${slug(s)}-${i++}`; used.add(x); return x; };
  const counters = sc.rows.map((r, i) => ({ id: uniq(CN[i]), name: CN[i], cap: num(sc, r, 'Customers per person per hour', { min: .1 }) }));
  const products = sp.rows.map(r => ({ id: uniq(sp.get(r, 'Product')), name: String(sp.get(r, 'Product')).trim(), cat: String(sp.get(r, 'Category') ?? 'Other').trim(), price: num(sp, r, 'Price', { min: .001 }), cost: num(sp, r, 'Ingredient cost'), fresh: flag(sp, r, 'Baked fresh') ? 1 : 0 }));
  if (counters.length > 12) bad('Counters', 0, 'the dashboard can show up to 12 counters.');

  const sd = await sheet('Days', [...col('Date', '?Closed', '?Public holiday', '?School break', '?Max temperature', '?Rain mm'), ...CN.map(c => ({ t: 'Plan ' + c }))]); stop();
  const days = sd.rows.map(r => { const date = day(sd, r, 'Date'); return { n: r.n, date, dow: date ? (new Date(date).getUTCDay() + 6) % 7 : 0, holiday: String(sd.get(r, 'Public holiday') ?? '').trim() || null, closed: flag(sd, r, 'Closed'), break: flag(sd, r, 'School break'), temp: num(sd, r, 'Max temperature', { min: -60, blank: null }), rain: num(sd, r, 'Rain mm', { blank: 0 }), plan: CN.map(c => num(sd, r, 'Plan ' + c, { blank: 0 })) }; }); stop();
  days.sort((a, b) => a.date < b.date ? -1 : 1); days.forEach((d, i) => { if (i && Date.parse(d.date) - Date.parse(days[i - 1].date) !== 864e5) bad('Days', d.n, d.date === days[i - 1].date ? `${d.date} appears twice.` : `days are missing between ${days[i - 1].date} and ${d.date}.`); });
  if (days.length < 7 || days.length > 366) bad('Days', 0, `it has ${days.length} days. Use between 7 and 366.`); stop();
  const dN = new Map(days.map((d, i) => [d.date, i])), dref = (s, r) => { const x = day(s, r, 'Date'); if (x === null) return 0; const k = dN.get(x); if (k === undefined) bad(s.name, r.n, `${x} is not on the Days sheet.`); else if (days[k].closed) bad(s.name, r.n, `${x} is marked as closed on the Days sheet.`); return k ?? 0; };

  const sl = await sheet('Daily sales', col('Date', 'Counter', 'Product', 'Baked', 'Sold', '?Missed', '?Sold out from hour', 'Net sales', '?Discount', '?Ingredient cost per piece')), sh = await sheet('Hourly', col('Date', 'Counter', 'Hour', 'Customers arrived', 'Customers served', 'Net sales', 'Staff', '?Sales lost to queue')); stop();
  const hourOk = (s, r, v, t) => { if (v > 23) bad(s.name, r.n, `“${t}” must be between 0 and 23.`); return v; }, dup = (s, r, set, k) => { if (set.has(k)) bad(s.name, r.n, 'this row repeats an earlier one.'); set.add(k); };
  const s1 = new Set(), lines = sl.rows.map(r => {
    const d = dref(sl, r), c = ref(sl, r, 'Counter', cN), p = ref(sl, r, 'Product', pN), sold = num(sl, r, 'Sold', { int: true }), made = num(sl, r, 'Baked', { int: true, blank: sold }), missed = num(sl, r, 'Missed', { int: true, blank: 0 });
    if (products[p].fresh && made < sold) bad('Daily sales', r.n, `more was sold (${sold}) than baked (${made}).`); dup(sl, r, s1, d * 1e6 + c * 1e4 + p);
    return [d, c, p, made, sold, missed, hourOk(sl, r, num(sl, r, 'Sold out from hour', { int: true, blank: 0 }), 'Sold out from hour'), num(sl, r, 'Net sales'), num(sl, r, 'Discount', { blank: 0 }), num(sl, r, 'Ingredient cost per piece', { blank: products[p].cost })];
  }).sort((a, b) => a[0] - b[0]);
  const s2 = new Set(), hourly = sh.rows.map(r => {
    const d = dref(sh, r), c = ref(sh, r, 'Counter', cN), h = hourOk(sh, r, num(sh, r, 'Hour', { int: true }), 'Hour'), served = num(sh, r, 'Customers served', { int: true }), arr = num(sh, r, 'Customers arrived', { int: true, blank: served });
    if (served > arr) bad('Hourly', r.n, `more customers were served (${served}) than arrived (${arr}).`); dup(sh, r, s2, d * 1e6 + c * 1e4 + h);
    return [d, c, h, arr, served, num(sh, r, 'Net sales'), num(sh, r, 'Staff'), num(sh, r, 'Sales lost to queue', { blank: 0 })];
  }).sort((a, b) => a[0] - b[0]); stop();

  // Every open day with sales needs a plan, and the two sales sheets must tell the same story.
  const a = new Map(), b = new Map(), addTo = (m, k, v) => m.set(k, (m.get(k) || 0) + v); for (const l of lines) addTo(a, l[0] * 100 + l[1], l[7]); for (const h of hourly) addTo(b, h[0] * 100 + h[1], h[5]);
  for (const [k, v] of a) { const d = days[k / 100 | 0], c = k % 100, w = b.get(k); if (v > 0 && !d.plan[c]) bad('Days', d.n, `the plan for ${CN[c]} is empty, but there are sales on ${d.date}.`); if (w === undefined) bad('Hourly', 0, `there are no rows for ${CN[c]} on ${d.date}.`); else if (Math.abs(v - w) > Math.max(1, v * .01)) bad('Hourly', 0, `sales of ${CN[c]} on ${d.date} are €${w.toFixed(2)}, but Daily sales adds up to €${v.toFixed(2)}.`); }
  for (const k of b.keys()) if (!a.has(k)) bad('Daily sales', 0, `there are no rows for ${CN[k % 100]} on ${days[k / 100 | 0].date}.`);

  const se = await sheet('Diary', col('Event', 'Type', 'From', 'To', '?Counters', '?Note'), true), first = days[0].date, last = days.at(-1).date, events = [];
  for (const r of se?.rows || []) {
    const name = String(se.get(r, 'Event') ?? '').trim(), kind = key(se.get(r, 'Type')), from = day(se, r, 'From'), to = day(se, r, 'To'), list = String(se.get(r, 'Counters') ?? '').split(';').map(x => x.trim()).filter(Boolean);
    if (!name) bad('Diary', r.n, '“Event” is empty.'); if (!KIND[kind]) bad('Diary', r.n, '“Type” must be Demand, Operations or Cost.'); if (from && to && from > to) bad('Diary', r.n, '“From” is later than “To”.');
    const cs = list.map(x => { const k = cN.get(key(x)); if (k === undefined) bad('Diary', r.n, `“${x}” is not on the Counters sheet.`); return k; });
    if (from && to && to >= first && from <= last) events.push({ id: uniq(name || 'event'), kind, from: from < first ? first : from, to: to > last ? last : to, counters: cs.length ? cs.map(k => counters[k]?.id) : null, name, note: String(se.get(r, 'Note') ?? '').trim() });
  }
  const sph = await sheet('Hours by product', col('Month', 'Counter', 'Product', 'Hour', 'Pieces sold'), true);
  const productHours = (sph?.rows || []).map(r => { const m = num(sph, r, 'Month', { int: true }); if (m < 1 || m > 12) bad(sph.name, r.n, '“Month” must be between 1 and 12.'); return [m - 1, ref(sph, r, 'Counter', cN), ref(sph, r, 'Product', pN), hourOk(sph, r, num(sph, r, 'Hour', { int: true }), 'Hour'), num(sph, r, 'Pieces sold', { int: true })]; });
  const ss = await sheet('Settings', col('Setting', 'Value'), true), set = new Map((ss?.rows || []).map(r => [key(ss.get(r, 'Setting')), r]));
  const setting = (t, def) => { const r = set.get(key(t)); return r ? num(ss, r, 'Value', { blank: def }) : def; }, kindRow = set.get(key('Data is Simulated or Real'));
  const branch = { labourRate: setting('Counter staff cost per hour', 0), fixedPerMonth: setting('Fixed costs per month', 0) }; stop();
  return { simulated: !(kindRow && key(ss.get(kindRow, 'Value')) === 'real'), branch, start: first, counters, products, events, days: days.map(({ n, ...d }) => d), lines, hourly, productHours };
}
