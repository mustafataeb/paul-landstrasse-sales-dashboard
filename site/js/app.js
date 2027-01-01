import { createModel, upTo, extend, latestDay, CLOSING, eur, eurK, pct, sign } from './model.js';
import { toBook, toDayBook, fromBook, FileProblem, MAX_DAYS } from './book.js';
import { esc, hbars, columns, line, waterfall, heatmap, year, scatter } from './charts.js';

const $ = s => document.querySelector(s), DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], DOWL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PAGES = [['today', 'Today'], ['year', 'Against last year'], ['overview', 'Overview'], ['why', 'Why'], ['products', 'Products'], ['counters', 'Counters'], ['time', 'Time'], ['losses', 'Money lost'], ['shift', 'Shift plan'], ['import', 'Import data'], ['data', 'About the data']];
const num = v => Math.round(v).toLocaleString('en-GB');
const dfmt = (iso, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const mfmt = (k, o = { month: 'short' }) => dfmt(k + '-01', o);
const LV = { good: ['✓', 'Good'], watch: ['▲', 'Watch'], act: ['✕', 'Act now'] };

let M, source = { kind: 'sample' }, notice = '', S = { page: 'overview', from: 0, to: 0, counter: null, preset: 'year' }, figs = [], sort = { key: 'sales', dir: -1 }, shift = { counter: 1, dow: 0 }, heatKey = 'sales';

// ---------- helpers ----------
const F = () => ({ from: S.from, to: S.to, counter: S.counter });
const fig = (title, sub, draw, table, key = '') => { figs.push({ draw, table, open: false }); const i = figs.length - 1; return `<figure class="fig"><header><div><h3>${esc(title)}</h3>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div><button type="button" class="plain" data-table="${i}" aria-pressed="false" aria-label="Show ${esc(title)} as a table">Table</button></header>${key ? `<div class="key">${key}</div>` : ''}<div class="plot" data-fig="${i}"></div></figure>`; };
const table = (head, rows) => `<div class="tw" tabindex="0" role="region" aria-label="Data table"><table><thead><tr>${head.map((h, i) => `<th scope="col" class="${rows[0] && typeof rows[0][i] === 'object' ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => typeof c === 'object' ? `<td class="n">${esc(c.n)}</td>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const n = v => ({ n: v });
const PLANKEY = '<span><i style="background:var(--sales)"></i>Net sales</span><span><i class="dash"></i>Plan</span>';
const PLANBAR = '<span><i style="background:var(--sales)"></i>Net sales</span><span><i style="background:var(--ink);height:2px;vertical-align:middle"></i>Plan</span>';
function paint(root = document) {
  root.querySelectorAll('[data-fig]').forEach(el => { const f = figs[el.dataset.fig]; if (!f) return; const w = Math.max(260, Math.floor(el.clientWidth)); el.innerHTML = f.open ? table(...f.table()) : f.draw(w); });
}

const monthLabel = (k, y) => mfmt(k) + (y ? ' ’' + k.slice(2, 4) : '');
// Daily for short periods, weekly or monthly for long ones.
function series(f) {
  const len = f.to - f.from + 1;
  if (len <= 62) return { unit: 'day', rows: M.daily(f).filter(x => !M.days[x.d].closed).map(x => ({ label: dfmt(x.date, { day: 'numeric', month: 'short' }), value: x.sales, plan: x.plan, t: x, attr: `data-day="${x.d}"` })) };
  if (len < 120) { const r = []; for (let a = f.from; a + 6 <= f.to; a += 7) { const t = M.totals({ ...f, from: a, to: a + 6 }); r.push({ label: dfmt(M.days[a].date, { day: 'numeric', month: 'short' }), value: t.sales, plan: t.plan, t }); } return { unit: 'week', rows: r }; }
  const ms = M.byMonth(f).filter(t => t.sales || t.plan); return { unit: 'month', rows: ms.map(t => ({ label: monthLabel(t.key, ms.length > 12), value: t.sales, plan: t.plan, t })) };
}
const withTip = s => s.rows.map(r => ({ ...r, tip: `${s.unit === 'week' ? 'Week from ' : ''}${r.label}\nNet sales ${eur(r.value)}\nPlan ${eur(r.plan)}\n${sign(r.value / r.plan - 1)} against plan` }));
function salesFig(f, title = 'Net sales against plan') {
  const s = series(f), rows = withTip(s), sub = { day: 'Each day. Select a day to see why.', week: 'Each full week', month: 'Each month' }[s.unit];
  return fig(title, sub, w => s.unit === 'day' ? line(w, rows, { fmt: eurK, label: title }) : columns(w, rows, { fmt: eurK, label: title, height: 260 }), () => [[s.unit[0].toUpperCase() + s.unit.slice(1), 'Net sales', 'Plan', 'Difference'], rows.map(r => [r.label, n(eur(r.value)), n(eur(r.plan)), n(sign(r.value / r.plan - 1))])], s.unit === 'day' ? PLANKEY : PLANBAR);
}
function yearFig() {
  const cs = S.counter == null ? null : S.counter, at = d => M.months.findIndex(m => m.from <= d && m.to >= d), last = at(S.to), first = Math.max(0, Math.min(at(S.from), last - 11)), rows = M.months.slice(first, last + 1), all = M.daily({ from: rows[0].from, to: rows.at(-1).to, counter: cs });
  const cells = all.map(x => {
    const day = M.days[x.d], evs = M.events.filter(e => x.d >= e.a && x.d <= e.b && e.kind !== 'cost' && (cs == null || e.cs.includes(cs))), v = x.vsPlan, k = Math.min(1, Math.abs(v) / .2);
    const fill = day.closed ? 'none' : Math.abs(v) < .02 ? 'var(--mid)' : `color-mix(in oklab, var(${v > 0 ? '--sales' : '--loss'}) ${Math.round(18 + 82 * k)}%, var(--mid))`;
    return { d: x.d, day: +x.date.slice(8), row: at(x.d) - first, fill, dim: x.d < S.from || x.d > S.to, mark: evs.length > 0, tip: `${dfmt(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}\n${day.closed ? 'Closed' : `${eur(x.sales)}, ${sign(v)} against plan`}${evs.length ? '\n' + evs.map(e => e.name).join(', ') : ''}${day.holiday ? '\n' + day.holiday : ''}` };
  });
  return fig('Day by day', 'Blue days beat the plan and red days missed it. Select any day to see why.', w => year(w, rows.map((m, i) => !i || m.key.endsWith('-01') ? mfmt(m.key, { month: 'short', year: 'numeric' }) : mfmt(m.key)), cells, { label: 'Sales against plan for each day' }),
    () => [['Date', 'Net sales', 'Plan', 'Difference'], all.filter(x => !M.days[x.d].closed).map(x => [dfmt(x.date), n(eur(x.sales)), n(eur(x.plan)), n(sign(x.vsPlan))])],
    '<span><i style="background:var(--loss)"></i>20% or more under plan</span><span><i style="background:var(--mid)"></i>Within 2%</span><span><i style="background:var(--sales)"></i>20% or more over plan</span><span><i style="background:var(--ink);width:6px;height:6px;border-radius:50%;vertical-align:middle"></i>Something in the branch diary</span>');
}
const actionList = (f, k = 5) => { const a = M.actions(f).filter(x => x.value >= 1).slice(0, k); return a.length ? `<ul class="acts">${a.map(x => `<li><b>${eur(x.value)}</b><div><h3>${esc(x.title)}</h3><p>${esc(x.why)}</p><small>For the ${x.who.toLowerCase()}</small></div></li>`).join('')}</ul>` : '<p class="note gap">Nothing stands out in this period. Choose a longer period to see patterns.</p>'; };
const lossFig = f => { const l = M.losses(f), tot = l.reduce((a, x) => a + x.value, 0); return fig('Where money was lost', `${eur(tot)} in total, by cause`, w => hbars(w, l.map(x => ({ label: x.name, value: x.value, tip: `${x.name}\n${eur(x.value)}, ${pct(tot ? x.value / tot : 0, 0)} of the loss\n${x.how}` })), { fmt: eurK, color: 'var(--loss)', label: 'Money lost by cause' }), () => [['Cause', 'Lost', 'How it is measured'], l.map(x => [x.name, n(eur(x.value)), x.how])]); };

// ---------- the daily page ----------
const ROLES = [['director', 'Director'], ['manager', 'Manager'], ['staff', 'Staff']], long = (iso, y) => dfmt(iso, { weekday: 'long', day: 'numeric', month: 'long', ...(y ? { year: 'numeric' } : {}) }), clock = h => `${h}:00`;
const stored = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } }, store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage can be blocked */ } };
// Tick boxes are remembered per date in this browser, for the last 14 dates used.
const ticks = date => stored('ticks', {})[date] || [], setTick = (date, id, on) => { const t = stored('ticks', {}); t[date] = (t[date] || []).filter(x => x !== id).concat(on ? id : []); store('ticks', Object.fromEntries(Object.entries(t).sort().slice(-14))); };
const tick = (date, id, html) => `<label class="tick"><input type="checkbox" data-tick="${esc(id)}" data-date="${date}" ${ticks(date).includes(id) ? 'checked' : ''}><span>${html}</span></label>`;
const spans = l => l.reduce((a, h) => { const p = a.at(-1); p && p.to === h.h && p.n === Math.abs(h.need - h.staff) ? p.to++ : a.push({ from: h.h, to: h.h + 1, n: Math.abs(h.need - h.staff) }); return a; }, []);
const people = k => k === 1 ? 'one person' : `${k} people`;
const cmp = (v, o, up = true) => { const x = v / o - 1; return !isFinite(x) ? '' : `<span class="${Math.abs(x) < .005 ? '' : (x > 0) === up ? 'up' : 'down'}">${sign(x)}</span> on usual`; };

function todayDirector(d) {
  const x = M.days[d], { t, reasons } = M.dayReasons(d), u = M.usual(d), st = M.standing(d), mtd = M.monthToDate(d), hrs = M.dayHours(d), acts = M.actions({ from: Math.max(0, d - 27), to: d, counter: null }).filter(a => a.value >= 1).slice(0, 3), wd = DOWL[x.dow];
  const same = st.same.map(y => ({ label: dfmt(y.date, { day: 'numeric', month: 'short' }), value: y.sales, plan: y.plan, attr: `data-day="${y.d}"`, tip: `${dfmt(y.date)}\nNet sales ${eur(y.sales)}\nPlan ${eur(y.plan)}` })), gap = mtd.sales - mtd.plan;
  return `<section><dl class="kpis">${[['Net sales', eur(t.sales), `${sign(t.vsPlan)} against plan${u ? '<br>' + cmp(t.sales, u.sales) : ''}`], ['Operating profit', eur(t.profit), `${pct(t.margin)} of sales`], ['Customers served', num(t.served), u ? cmp(t.served, u.served) : ''], ['Average spend', eur(t.basket, 2), u ? cmp(t.basket, u.basket) : ''], ['Food waste', eur(t.waste), u ? cmp(t.waste, u.waste, false) : ''], ['Profit lost', eur(t.lost), 'waste, sell-outs, queues, idle staff']].map(([l, v, s]) => `<div><dt>${l}</dt><dd class="v">${v}</dd><dd class="d">${s}</dd></div>`).join('')}</dl>${u ? `<p class="note gap">Usual is the average of the ${u.n} ${DOWL[u.dow]}s before this day${x.holiday ? ', because public holidays behave like Sundays' : ''}.</p>` : ''}</section>
  <section class="two"><div><h2>Why the day went like this</h2><p class="sub">Compared with the plan</p>${reasonList(reasons)}</div>
  ${fig('Sales through the day', u ? 'Each hour against the usual level' : 'Net sales by hour', w => columns(w, M.hours.map((h, i) => ({ label: h + '', value: hrs[i], ...(u ? { plan: u.hours[i] } : {}), tip: `${clock(h)} to ${clock(h + 1)}\nNet sales ${eur(hrs[i])}${u ? `\nUsual ${eur(u.hours[i])}` : ''}` })), { fmt: eurK, height: 240, label: 'Sales by hour' }), () => [['Hour', 'Net sales', ...(u ? ['Usual'] : [])], M.hours.map((h, i) => [clock(h), n(eur(hrs[i])), ...(u ? [n(eur(u.hours[i]))] : [])])], u ? PLANBAR.replace('Plan', 'Usual') : '')}</section>
  ${dayAgainstYear(d)}
  <section class="two"><div><h2>Where this day stands</h2><p class="sub">Within 12 months of days</p><ul class="reasons"><li><span>Against all of them</span><b>Better than ${pct(st.better, 0)}</b></li><li><span>Among the ${wd}s</span><b>${st.rank} of ${st.of}</b></li><li><span>${mfmt(mtd.key, { month: 'long' })} so far, ${mtd.days} ${mtd.days === 1 ? 'day' : 'days'}</span><b>${eur(mtd.sales)}</b></li><li><span>${mfmt(mtd.key, { month: 'long' })} against plan so far</span><b class="${gap < 0 ? 'down' : 'up'}">${gap > 0 ? '+' : ''}${eur(gap)}</b></li></ul></div>
  ${fig(`Every ${wd} in 12 months`, 'Net sales and plan. Select one to see why.', w => line(w, same, { fmt: eurK, height: 220, label: `Sales on every ${wd}` }), () => [['Date', 'Net sales', 'Plan'], same.map(y => [y.label, n(eur(y.value)), n(eur(y.plan))])], PLANKEY)}</section>
  <section><h2>Fix first</h2><p class="sub">The costliest problems of the last ${Math.min(28, d + 1)} days</p>${acts.length ? `<ul class="acts">${acts.map(a => `<li><b>${eur(a.value)}</b><div><h3>${esc(a.title)}</h3><p>${esc(a.why)}</p></div></li>`).join('')}</ul>` : '<p class="note gap">Nothing stands out yet.</p>'}</section>`;
}
// ---------- against last year ----------
const range = f => f.from === f.to ? dfmt(M.days[f.from].date) : `${dfmt(M.days[f.from].date, M.days[f.from].date.slice(0, 4) === M.days[f.to].date.slice(0, 4) ? { day: 'numeric', month: 'short' } : undefined)} to ${dfmt(M.days[f.to].date)}`;
const plus = v => (Math.round(v) > 0 ? '+' : '') + eur(v), tone = (v, up = true) => Math.round(v * 1000) === 0 ? '' : (v > 0) === up ? 'up' : 'down', listed = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0];
const change = (v, o, up = true) => o ? `<span class="${tone(v / o - 1, up)}">${sign(v / o - 1)}</span>` : 'New';
const yearKey = '<span><i style="background:var(--sales)"></i>This year</span><span><i class="dash"></i>A year before</span>', yearBar = PLANBAR.replace('Net sales', 'This year').replace('Plan', 'A year before');
// The periods that can be compared, each with the one a year earlier.
function yearPeriods() {
  const end = M.N - 1, iso = M.days[end].date, y = iso.slice(0, 4), mo = M.months.at(-1), out = [], put = (id, label, from, to, weeks) => { if (from < 0) return; const a = { from, to, counter: S.counter }, b = weeks ? M.weeksAgo(a) : M.lastYear(a); if (b && M.openIn(a) && M.openIn(b)) out.push({ id, label, a, b, weeks }); };
  put('year', iso.endsWith('-12-31') ? y : `${y} so far`, M.yearStart(), end); put('month', `${mfmt(mo.key, { month: 'long', year: 'numeric' })} so far`, mo.from, end);
  put('28', 'Last 28 days', end - 27, end, true); put('7', 'Last 7 days', end - 6, end, true);
  for (const m of M.months.slice(0, -1).reverse()) { if (m.key.endsWith('-12') && m.key.slice(0, 4) !== y) put(m.key.slice(0, 4), m.key.slice(0, 4), M.yearStart(m.to), m.to); put(m.key, mfmt(m.key, { month: 'long', year: 'numeric' }), m.from, m.to); }
  return out;
}
const yearPeriod = () => { const l = yearPeriods(); return l.find(x => x.id === S.cmp) || l[0]; };
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function weekdayText(w) {
  const t = (n, i) => `${WORDS[Math.abs(n)] || Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} ${DOWL[i]}${Math.abs(n) > 1 ? 's' : ''}`, l = w.flatMap((n, i) => n ? [t(n, i)] : []);
  return l.length ? `${listed(l)}, counting public holidays as Sundays` : 'the same weekdays';
}
// One step of the comparison as a short label and as a sentence.
function yearStep(x, c) {
  const more = x.value > 0, e = x.event, gone = e && x.then && !x.now;
  return { value: x.value, ...({
    calendar: () => ({ label: 'Weekdays and holidays', text: c.a.from === c.a.to ? 'A different kind of day, so the usual level differs.' : `Different opening days: ${weekdayText(c.weekdays)}.` }),
    demand: () => ({ label: 'Everyday demand', text: `Customers wanted ${more ? 'more' : 'less'} on ordinary days than a year before.` }),
    rain: () => ({ label: 'Rainy days', text: `Rain cost ${more ? 'less' : 'more'} than a year before.` }), hot: () => ({ label: 'Days above 30 °C', text: `Heat cost ${more ? 'less' : 'more'} than a year before.` }),
    event: () => ({ label: gone ? `${e.name}, year before` : e.name, text: gone ? `${e.name} happened the year before and not this time.` : x.then ? `${e.name}, in both periods.` : `${e.name}. ${e.note}` }),
    soldOut: () => ({ label: 'Sold out', text: `${more ? 'Less' : 'More'} was missed because shelves were empty.` }), queue: () => ({ label: 'Customers left the queue', text: `${more ? 'Less' : 'More'} was lost to queues.` }), discount: () => ({ label: 'Discounts given', text: `${more ? 'Less' : 'More'} was given away in discounts.` }),
  })[x.id]() };
}
const yearReasons = (c, k = 5) => reasonList(c.steps.map(x => yearStep(x, c)).filter(x => Math.abs(x.value) >= .5).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, k));
// Each day next to its match a year earlier, as rows for a chart.
const dayPairs = f => { const r = []; for (let d = f.from; d <= f.to; d++) { const y = M.yearAgo(d); if (y == null) continue; const v = M.totals({ ...f, from: d, to: d }).sales, o = M.totals({ ...f, from: y, to: y }).sales; r.push({ label: dfmt(M.days[d].date, { day: 'numeric', month: 'short' }), value: v, plan: o, attr: `data-day="${d}"`, date: M.days[d].date, other: M.days[y].date, tip: `${long(M.days[d].date, 1)}\n${eur(v)}\n${long(M.days[y].date, 1)}\n${eur(o)}\n${sign(v / o - 1)} on the year before` }); } return r; };
function pairFig(title, sub, rows, head = 'Day') { return fig(title, sub, w => head === 'Day' && rows.length > 7 ? line(w, rows, { fmt: eurK, label: title }) : columns(w, rows, { fmt: eurK, label: title, height: 260 }), () => [head === 'Day' ? ['Day', 'Net sales', 'Compared with', 'Net sales then', 'Change'] : [head, 'Net sales', 'A year before', 'Change'], rows.map(r => head === 'Day' ? [dfmt(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), n(eur(r.value)), dfmt(r.other, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), n(eur(r.plan)), n(sign(r.value / r.plan - 1))] : [r.label, n(eur(r.value)), n(eur(r.plan)), n(sign(r.value / r.plan - 1))])], head === 'Day' && rows.length > 7 ? yearKey : yearBar); }
// The part of the daily page that looks one year back.
function dayAgainstYear(d) {
  const y = M.yearAgo(d); if (y == null) return '';
  const one = i => ({ from: i, to: i, counter: null }), c = M.compare(one(d), one(y)), x = M.days[d], key = x.date.slice(0, 7), ytd = { from: M.yearStart(d), to: d, counter: null }, mtd = { from: M.months.find(m => m.key === key).from, to: d, counter: null };
  const row = (l, a, b) => { if (!b || !M.openIn(b)) return ''; const t = M.totals(a).sales, o = M.totals(b).sales; return `<li><span>${l}<br><span class="note">${eur(t)}, was ${eur(o)}</span></span><b>${change(t, o)}</b></li>`; };
  return `<section class="two"><div><h2>Against last year</h2><ul class="reasons">${row(`This day against ${esc(long(M.days[y].date, 1))}`, one(d), one(y))}${row(`${mfmt(key, { month: 'long' })} up to this day, same dates`, mtd, M.lastYear(mtd))}${row(`${x.date.slice(0, 4)} up to this day, same dates`, ytd, M.lastYear(ytd))}</ul><p class="gap noprint"><a href="${hash({ page: 'year' })}">See the whole comparison</a></p></div>
  <div><h2>Why the day differs from last year</h2><p class="sub">Compared with ${esc(long(M.days[y].date, 1))}</p>${yearReasons(c, 4)}</div></section>`;
}

function todayManager(d) {
  const f = { from: d, to: d, counter: null }, cs = M.byCounter(f), ya = M.yearAgo(d), old = ya == null ? null : M.byCounter({ from: ya, to: ya, counter: null }), pt = M.patterns(f), pr = M.prepare(d), nx = pr.next, out = pt.soldout.slice(0, 6), q = pt.queue.slice(0, 5), w = pt.waste.slice(0, 5), P = M.products, C = M.counters, nd = long(nx.date);
  const jobs = [...pr.counters.flatMap(c => spans(c.short).map(s => ({ id: `add-${M.counters[c.c].id}-${s.from}`, html: `<strong>Add ${people(s.n)}</strong> at ${esc(M.at(c.c))}, ${clock(s.from)} to ${clock(s.to)}` }))), ...pr.counters.flatMap(c => spans(c.spare).map(s => ({ id: `free-${M.counters[c.c].id}-${s.from}`, html: `<strong>Free ${people(s.n)}</strong> at ${esc(M.at(c.c))}, ${clock(s.from)} to ${clock(s.to)}` })))];
  const list = (l, m) => l.length ? `<ul class="reasons">${l.map(m).join('')}</ul>` : '<p class="note gap">None on this day.</p>';
  return `<section><h2>How each counter did</h2><div class="tw gap" tabindex="0" role="region" aria-label="Counters on this day"><table><thead><tr><th>Counter</th><th class="n">Net sales</th><th class="n">Against plan</th>${old ? '<th class="n">Against last year</th>' : ''}<th class="n">Customers</th><th class="n">Left the queue</th><th class="n">Waste</th><th class="n">Missed when sold out</th></tr></thead><tbody>${cs.filter(c => c.sales).map(c => `<tr><td>${esc(c.name)}</td><td class="n">${eur(c.sales)}</td><td class="n"><span class="${Math.abs(c.vsPlan) < .02 ? '' : c.vsPlan < 0 ? 'down' : 'up'}">${sign(c.vsPlan)}</span></td>${old ? `<td class="n">${change(c.sales, old[c.c].sales)}</td>` : ''}<td class="n">${num(c.served)}</td><td class="n">${num(c.arrivals - c.served)}</td><td class="n">${eur(c.waste)}</td><td class="n">${eur(c.missedProfit)}</td></tr>`).join('')}</tbody></table></div>${old ? `<p class="note gap">Last year is ${esc(long(M.days[ya].date, 1))}.</p>` : ''}</section>
  <section class="two"><div><h2>Staffing for ${esc(nd)}</h2><p class="sub">Compared with the usual schedule${nx.holiday ? ` on Sundays, because it is ${esc(nx.holiday)}` : ''}. Tick what is arranged.</p>${jobs.length ? `<div class="ticks">${jobs.map(j => tick(nx.date, j.id, j.html)).join('')}</div>` : '<p class="note gap">The usual schedule fits.</p>'}</div>
  <div><h2>What went wrong on this day</h2><h3 class="gap">Sold out</h3>${list(out, s => `<li><span>${esc(P[s.p].name)}, ${esc(C[s.c].name)}, from ${Object.keys(s.hours)[0]}:00</span><b>${eur(s.value)}</b></li>`)}<h3 class="gap">Customers left the queue</h3>${list(q, s => `<li><span>${esc(C[s.c].name)}, ${clock(s.h)} to ${clock(s.h + 1)}</span><b>${eur(s.value)}</b></li>`)}<h3 class="gap">Most thrown away</h3>${list(w, s => `<li><span>${esc(P[s.p].name)}, ${esc(C[s.c].name)}</span><b>${eur(s.value)}</b></li>`)}</div></section>`;
}
function todayStaff(d) {
  const pr = M.prepare(d), nx = pr.next, c = pr.counters[S.at], f = { from: d, to: d, counter: S.at }, out = M.patterns(f).soldout.slice(0, 5), t = M.totals(f), cats = [...new Set(c.bake.map(b => b.cat))];
  return `<section><h2>${esc(M.counters[S.at].name)}</h2><div class="sel noprint" style="margin-bottom:0"><label>Your counter <select id="tat">${M.counters.map((x, i) => `<option value="${i}" ${i === S.at ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><button type="button" class="plain" id="print">Print</button></div></section>
  <section class="two"><div><h2>Bake list</h2><p class="sub">Tick each item when it is done.</p>${c.bake.length ? `<div class="ticks">${cats.map(k => `<h3>${esc(k)}</h3>${c.bake.filter(b => b.cat === k).map(b => tick(nx.date, `bake-${M.counters[S.at].id}-${M.products[b.p].id}`, `<strong class="qty">${b.suggest}</strong> ${esc(b.name)}`)).join('')}`).join('')}</div>` : '<p class="note gap">Nothing is baked for this counter, or there is too little history.</p>'}</div>
  <div><h2>What to expect</h2>${c.peak ? `<p class="gap">About <strong>${num(c.customers)} customers</strong>. The busiest hour starts at <strong>${clock(c.peak.h)}</strong>, with about ${num(c.peak.arrivals)} customers.</p>` : '<p class="note gap">There is too little history for this weekday.</p>'}${nx.holiday ? `<p class="gap">It is ${esc(nx.holiday)}, so the list follows Sundays.</p>` : ''}
  ${c.staff.length ? fig('Customers by hour', 'Expected', w => columns(w, c.staff.map(h => ({ label: h.h + '', value: h.arrivals, tip: `${clock(h.h)} to ${clock(h.h + 1)}\nAbout ${num(h.arrivals)} customers` })), { fmt: v => num(v), height: 180, label: 'Expected customers by hour' }), () => [['Hour', 'Customers'], c.staff.map(h => [clock(h.h), n(num(h.arrivals))])]).replace('class="fig"', 'class="fig gap"') : ''}
  <h2 style="margin-top:36px">From ${esc(long(M.days[d].date))}</h2><p class="gap">You served ${num(t.served)} customers.</p>${out.length ? `<p class="gap">These sold out, so watch them:</p><ul class="reasons">${out.map(s => `<li><span>${esc(M.products[s.p].name)}</span><b>empty from ${Object.keys(s.hours)[0]}:00</b></li>`).join('')}</ul>` : '<p class="gap">Nothing sold out.</p>'}</div></section>`;
}
const reasonList = rs => `<ul class="reasons">${rs.map(r => `<li><span>${esc(r.text)}</span><b class="${r.value == null ? '' : r.value < 0 ? 'down' : 'up'}">${r.value == null ? 'Shown below' : (r.value > 0 ? '+' : '') + eur(r.value)}</b></li>`).join('')}</ul>`;

// ---------- pages ----------
const V = {
  today() {
    const d = S.day, x = M.days[d], a = M.days[0].date, b = M.days[M.N - 1].date, role = S.role, nx = M.nextDay(d);
    const bar = `<div class="daybar"><div class="role" role="group" aria-label="View for">${ROLES.map(([id, l]) => `<button type="button" data-role="${id}" aria-pressed="${id === role}">${l}</button>`).join('')}</div><div class="pick"><button type="button" class="plain" data-go="-1" ${d <= 0 ? 'disabled' : ''}>Day before</button><label><span>Day</span> <input type="date" id="tday" aria-label="Day" min="${a}" max="${b}" value="${x.date}"></label><button type="button" class="plain" data-go="1" ${d >= M.N - 1 ? 'disabled' : ''}>Day after</button></div></div>`;
    const shut = M.days.slice(d + 1).map(y => y.date), more = M.raw.ahead?.length, own = M.raw.own?.includes(x.date) ? 'These are the figures you imported. ' : '';
    const add = d < M.lastOpen() ? (own ? `<p class="note gap">${own}</p>` : '') : `<p class="note noprint gap">${own}${!isLive() ? `This is the latest day in the dashboard. <a href="#/import">Add the sales of ${dfmt(M.dayTemplate().day.date, { day: 'numeric', month: 'long' })}</a>` : `This is the latest day with sales.${shut.length ? ` The branch was closed on ${listed(shut.map(z => dfmt(z, { day: 'numeric', month: 'long' })))}.` : ''} ${more ? `The sales of ${esc(long(nx.date))} appear after ${clock(CLOSING)} that evening.` : 'The simulated data ends here.'} <a href="#/import">Import your own figures for a day</a>`}</p>`;
    if (x.closed) return `<section>${bar}<h1>The branch was closed on ${esc(long(x.date))}</h1><p class="gap">Choose another day above.</p></section>`;
    const t = M.totals({ from: d, to: d, counter: null }), near = Math.abs(t.vsPlan) < .01;
    const h = role === 'director' ? `${long(x.date)}: ${eur(t.sales)}, ${near ? 'as planned' : `${pct(Math.abs(t.vsPlan))} ${t.vsPlan < 0 ? 'under' : 'over'} plan`}` : `Get ready for ${long(nx.date)}`;
    return `<section>${bar}<h1>${esc(h)}</h1><p class="sub gap">${role === 'director' ? `${x.temp == null ? '' : x.temp + ' °C, '}${x.rain ? x.rain + ' mm rain' : 'dry'}${x.holiday ? ', ' + esc(x.holiday) : ''}${x.break ? ', school break' : ''}` : `Based on the days up to ${esc(long(x.date))}.${nx.closed.length ? ` The branch is closed on ${nx.closed.map(c => dfmt(c, { day: 'numeric', month: 'long' })).join(' and ')}.` : ''}${nx.known ? '' : ' If it is a public holiday, use a Sunday plan from the Shift plan page.'}`}</p>${add}</section>${{ director: todayDirector, manager: todayManager, staff: todayStaff }[role](d)}`;
  },

  year() {
    const P = yearPeriod(), Y = M.days[M.N - 1].date.slice(0, 4), T0 = M.days[M.N - 1].date;
    if (!P) return `<section><h1>There is no earlier year to compare with yet</h1><p class="gap">The data starts on ${dfmt(M.days[0].date)}. Import a full Excel file with up to two years, or keep adding days. The comparison appears once the same dates exist twice.</p></section>`;
    const { a, b } = P, c = M.compare(a, b), t = c.now, o = c.then, g = t.sales / o.sales - 1, near = Math.abs(g) < .005, whole = S.counter == null, steps = c.steps.map(x => yearStep(x, c)), who = whole ? '' : ` at ${M.at(S.counter)}`, fresh = !M.openIn({ from: M.yearStart(), to: M.N - 1 });
    const kp = (l, f, k, up = true) => [l, f(t[k]), `${change(t[k], o[k], up)}, was ${f(o[k])}`], pf = whole ? 'profit' : 'contribution', len = a.to - a.from + 1;
    const money = [['Net sales', t.sales - o.sales], ['Ingredients of sold items', o.cogs - t.cogs], ['Waste', o.waste - t.waste], ['Counter staff', o.labour - t.labour], ...(whole && Math.abs(o.fixed - t.fixed) >= 1 ? [['Fixed costs', o.fixed - t.fixed]] : [])];
    const monthly = M.byMonth(a).flatMap(m => { const l = M.lastYear({ from: m.from, to: m.to, counter: S.counter }); if (!l || !m.sales) return []; const v = M.totals(l).sales; return v ? [{ label: monthLabel(m.key), value: m.sales, plan: v, tip: `${mfmt(m.key, { month: 'long', year: 'numeric' })}\n${eur(m.sales)}\nSame dates a year before\n${eur(v)}\n${sign(m.sales / v - 1)}` }] : []; });
    const ps = M.compareProducts(a, b), prod = (l, none) => l.length ? `<div class="tw gap"><table><thead><tr><th>Product</th><th class="n">Net sales</th><th class="n">Change</th><th class="n">Change in %</th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(x.name)}</td><td class="n">${eur(x.now)}</td><td class="n"><span class="${x.diff < 0 ? 'down' : 'up'}">${plus(x.diff)}</span></td><td class="n">${x.then ? sign(x.now / x.then - 1) : 'New'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="note gap">${none}</p>`;
    const cn = M.byCounter(a), co = M.byCounter(b), recent = { from: Math.max(a.from, a.to - 27), to: a.to, counter: S.counter };
    return `<section><h1>${esc(P.label)}: sales${esc(who)} ${near ? 'level with' : `${pct(Math.abs(g))} ${g > 0 ? 'ahead of' : 'behind'}`} the year before</h1><p class="sub gap">${range(a)} against ${range(b)}${P.weeks ? ', so the weekdays match' : ''}. ${eur(t.sales)} against ${eur(o.sales)}, a difference of ${plus(t.sales - o.sales)}.</p>${fresh && isLive() ? `<p class="gap"><strong>${Y} has just begun.</strong> The branch was closed on ${dfmt(T0, { day: 'numeric', month: 'long' })}. The first sales of ${Y}, from ${esc(long(M.nextDay(M.N - 1).date))}, appear after ${clock(CLOSING)} that evening. Until then you see the last 28 days.</p>` : ''}</section>
    <section><dl class="kpis">${[kp('Net sales', eurK, 'sales'), [whole ? 'Operating profit' : 'Counter contribution', eurK(t[pf]), `<span class="${tone((t[pf] - o[pf]) / 1000)}">${plus(t[pf] - o[pf])}</span>, was ${eurK(o[pf])}`], kp('Customers served', num, 'served'), kp('Average spend', v => eur(v, 2), 'basket'), kp('Food waste', eurK, 'waste', false), kp('Profit lost', eurK, 'lost', false)].map(([l, v, d]) => `<div><dt>${l}</dt><dd class="v">${v}</dd><dd class="d">${d}</dd></div>`).join('')}</dl></section>
    <section class="two">${fig('Why sales differ', 'From the year before to now. The steps add up exactly.', w => waterfall(w, [{ label: 'Year before', value: o.sales, total: 1 }, ...steps.map(x => ({ label: x.label, value: x.value, note: x.text })), { label: 'Now', value: t.sales, total: 1 }], { fmt: eurK, label: 'Steps from last year to this year' }), () => [['Step', 'Amount'], [['Year before', n(eur(o.sales))], ...steps.map(x => [x.label, n(plus(x.value))]), ['Now', n(eur(t.sales))]]], '<span><i style="background:var(--sales)"></i>Added sales</span><span><i style="background:var(--loss)"></i>Removed sales</span>')}
    <div><h2>The main reasons</h2><p class="sub">Largest first, in net sales</p>${yearReasons(c)}<h2 style="margin-top:36px">What it did to profit</h2><ul class="reasons">${money.map(([l, v]) => `<li><span>${l}</span><b class="${v < 0 ? 'down' : 'up'}">${plus(v)}</b></li>`).join('')}<li><span><strong>${whole ? 'Operating profit' : 'Counter contribution'}</strong></span><b class="${t[pf] < o[pf] ? 'down' : 'up'}">${plus(t[pf] - o[pf])}</b></li></ul></div></section>
    ${len > 62 ? `<section>${pairFig('Month by month', 'The same dates in both years', monthly, 'Month')}</section>` : ''}
    <section>${pairFig(len > 62 ? 'The last 28 days, day by day' : 'Day by day', 'Each day against the same weekday a year before. Public holidays and 24 December to 6 January are matched by date. Select a day to see why.', dayPairs(len > 62 ? recent : a))}</section>
    ${whole ? `<section><h2>Counters</h2><div class="tw gap" tabindex="0" role="region" aria-label="Counters against the year before"><table><thead><tr><th>Counter</th><th class="n">Net sales</th><th class="n">Year before</th><th class="n">Change</th><th class="n">Change in %</th><th class="n">Customers</th></tr></thead><tbody>${cn.filter(x => x.sales || co[x.c].sales).map(x => `<tr><td>${esc(x.name)}</td><td class="n">${eur(x.sales)}</td><td class="n">${eur(co[x.c].sales)}</td><td class="n"><span class="${x.sales < co[x.c].sales ? 'down' : 'up'}">${plus(x.sales - co[x.c].sales)}</span></td><td class="n">${change(x.sales, co[x.c].sales)}</td><td class="n">${change(x.served, co[x.c].served)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="two"><div><h2>Products that gained most</h2>${prod(ps.filter(x => x.diff >= .5).slice(0, 6), 'No product gained.')}</div><div><h2>Products that fell most</h2>${prod(ps.filter(x => x.diff <= -.5).slice(-6).reverse(), 'No product fell.')}</div></section>`;
  },

  overview() {
    const f = F(), t = M.totals(f), h = M.health(f), hd = M.headline(f), ly = M.lastYear(f), yoy = ly && M.openIn(ly) ? ly : null, pv = yoy || M.previous(f), p = pv && M.openIn(pv) ? M.totals(pv) : null, b = M.bridge(f);
    const whole = S.counter == null, delta = (v, o, up = true) => { if (o == null || !isFinite(v / o)) return ''; const d = v / o - 1; return ` <span class="${Math.abs(d) < .005 ? '' : (d > 0) === up ? 'up' : 'down'}">${sign(d)}</span> on ${yoy ? 'the year before' : `the ${S.to - S.from + 1} days before`}`; };
    const drags = [['rain', b.rain, 'rainy days'], ['hot', b.hot, 'days above 30 °C'], ...Object.entries(b.events).map(([id, v]) => [id, v, M.eventById[id].name.toLowerCase()]), ['out', b.soldOut, 'empty shelves'], ['q', b.queue, 'queues'], ['disc', b.discount, 'discounts']].filter(x => x[1] < 0).sort((a, b) => a[1] - b[1]).slice(0, 3);
    const bits = drags.map(x => `${x[2]} (${eur(x[1])})`), list = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits.at(-1) : bits[0];
    return `<section class="lead"><div><h1>${esc(hd.title)}</h1><div class="say">
      ${list ? `<p>What held sales back most: ${esc(list)}.</p>` : ''}
      <p>Another view of the same period: ${eur(hd.lost)} of profit was lost inside the branch, equal to ${pct(hd.share)} of sales. The largest part is ${esc({ waste: 'food that was baked but thrown away', idle: 'counter staff beyond what the customer count needed', soldout: 'items that sold out too early', queue: 'customers who left the queue' }[hd.top.id])}, at ${eur(hd.top.value)}.</p>
      <p>${hd.act ? `${hd.act} of ${h.length} health checks need action now.` : hd.watch ? `Nothing is critical, but ${hd.watch} of ${h.length} health checks need watching.` : 'All health checks are good.'}</p></div></div>
      <div class="health"><h2>${whole ? 'Branch health' : 'Counter health'}</h2><ul>${h.map(x => `<li><span class="st ${x.level}">${LV[x.level][0]} ${LV[x.level][1]}</span><span>${x.name}</span><strong>${x.value}</strong><small>${x.rule}</small></li>`).join('')}</ul></div></section>
    <section><dl class="kpis">${[
      ['Net sales', eurK(t.sales), `${sign(t.vsPlan)} against plan${p ? '<br>' + delta(t.sales, p.sales) : ''}`],
      whole ? ['Operating profit', eurK(t.profit), `${pct(t.margin)} of sales${yoy ? `<br>was ${eurK(p.profit)} the year before` : ''}`] : ['Counter contribution', eurK(t.contribution), 'before rent, bakers and energy'],
      ['Customers served', num(t.served), p ? delta(t.served, p.served) : `${num(t.served / M.daily(f).filter(x => x.served).length || 0)} a day`],
      ['Average spend', eur(t.basket, 2), p ? delta(t.basket, p.basket) : 'per customer'],
      ['Food waste', eurK(t.waste), `${pct(t.thrown / (t.made || 1))} of items baked${yoy ? '<br>' + delta(t.waste, p.waste, false) : ''}`],
      ['Profit lost', eurK(t.lost), 'waste, sell-outs, queues, idle staff'],
    ].map(([l, v, d]) => `<div><dt>${l}</dt><dd class="v">${v}</dd><dd class="d">${d}</dd></div>`).join('')}</dl></section>
    <section>${yearFig()}</section>
    <section class="two"><div>${lossFig(f)}<p class="note gap">Some waste is normal in a bakery, so not all of this can be recovered.</p><div style="margin-top:44px">${salesFig(f)}</div></div>
      <div><h2>What to do next</h2><p class="sub">Largest first. Each amount is what the problem cost in this period, so it is the most the fix could have saved.</p>${actionList(f)}</div></section>`;
  },

  why() {
    const f = F(), b = M.bridge(f), rows = [{ label: 'Plan', value: b.plan, total: 1 }, { label: 'Everyday demand', value: b.underlying, note: 'The plan already allows for typical losses,\nso normal demand sits above it' }];
    if (b.rain) rows.push({ label: 'Rainy days', value: b.rain }); if (b.hot) rows.push({ label: 'Days above 30 °C', value: b.hot });
    for (const [id, v] of Object.entries(b.events)) rows.push({ label: M.eventById[id].name, value: v, note: M.eventById[id].note });
    rows.push({ label: 'Sold out', value: b.soldOut }, { label: 'Customers left the queue', value: b.queue }); if (b.discount) rows.push({ label: 'Discounts given', value: b.discount });
    rows.push({ label: 'Net sales', value: b.sales, total: 1 });
    const evs = M.events.filter(e => e.a <= S.to && e.b >= S.from && (S.counter == null || e.cs.includes(S.counter))).map(M.eventImpact);
    const ds = M.daily(f).filter(x => !M.days[x.d].closed), worst = [...ds].sort((a, b) => (a.sales - a.plan) - (b.sales - b.plan)).slice(0, 8), best = [...ds].sort((a, b) => (b.sales - b.plan) - (a.sales - a.plan)).slice(0, 5);
    const dayT = l => `<div class="tw"><table><thead><tr><th>Day</th><th class="n">Against plan</th><th>Main reason</th></tr></thead><tbody>${l.map(x => { const under = x.sales < x.plan, r = M.dayReasons(x.d, S.counter).reasons.filter(q => q.value === null || (q.value < 0) === under); return `<tr><td><button type="button" data-day="${x.d}">${dfmt(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}</button></td><td class="n">${eur(x.sales - x.plan)}</td><td>${esc((r[0] || { text: 'Ordinary change in demand.' }).text)}</td></tr>`; }).join('')}</tbody></table></div>`;
    const gap = b.sales - b.plan;
    return `<section><h1>${gap < 0 ? `Why sales ended ${eur(-gap)} under plan` : `Why sales ended ${eur(gap)} over plan`}</h1><p class="sub gap">Each step adds or removes sales, and together they lead exactly from the plan to the result.</p></section>
    <section class="two">${fig('From plan to actual sales', 'Bars start above zero so that the steps are visible', w => waterfall(w, rows, { fmt: eurK, label: 'Steps from plan to net sales' }), () => [['Step', 'Amount'], rows.map(r => [r.label, n(eur(r.value))])], '<span><i style="background:var(--sales)"></i>Added sales</span><span><i style="background:var(--loss)"></i>Removed sales</span>')}
    <div><h2>What happened in the branch</h2><p class="sub">Effect on profit over each event's full length, compared with normal days.</p>${evs.length ? `<ul class="reasons">${evs.sort((a, b) => a.profit - b.profit).map(e => `<li><div><strong>${esc(e.name)}</strong>, ${dfmt(e.from, { day: 'numeric', month: 'short' })} to ${dfmt(e.to, { day: 'numeric', month: 'short' })}<br><span class="note">${esc(e.note)}${e.discount ? ` ${e.profit < 0 ? `The offer lost money: ${eur(e.discount)} in discounts brought only ${eur(e.demand)} of extra demand.` : `The offer paid off: ${eur(e.discount)} in discounts brought ${eur(e.demand)} of extra demand.`}` : ''}</span></div><b class="${e.profit < 0 ? 'down' : 'up'}">${e.profit > 0 ? '+' : ''}${eur(e.profit)}</b></li>`).join('')}</ul>` : '<p class="note gap">The diary has no entries in this period.</p>'}</div></section>
    <section class="two"><div><h2>Days that missed the plan most</h2><p class="sub">Select a day for the full explanation.</p>${dayT(worst)}</div><div><h2>Days that beat the plan most</h2><p class="sub">Worth repeating where possible.</p>${dayT(best)}</div></section>`;
  },

  products() {
    const f = F(), ps = M.byProduct(f), tot = ps.reduce((a, x) => a + x.sales, 0), top = ps[0], low = ps.at(-1), n5 = ps.slice(0, 5).reduce((a, x) => a + x.sales, 0) / tot;
    const cols = [['name', 'Product'], ['sales', 'Net sales'], ['units', 'Sold'], ['unitMargin', 'Earned per item'], ['profit', 'Profit after waste'], ['wasteShare', 'Thrown away'], ['soldOutRate', 'Days sold out'], ['lost', 'Cost of waste and sell-outs']];
    const sorted = [...ps].sort((a, b) => (sort.key === 'name' ? a.name.localeCompare(b.name) : a[sort.key] - b[sort.key]) * sort.dir);
    const names = new Set([...ps.slice(0, 7), ...ps.slice(-3), ...[...ps].sort((a, b) => b.unitMargin - a.unitMargin).slice(0, 4)].map(x => x.p));
    const bars = (l, t, s) => fig(t, s, w => hbars(w, l.map(x => ({ label: x.name, value: x.sales, attr: `data-p="${x.p}"`, tip: `${x.name}\nNet sales ${eur(x.sales)}\n${num(x.units)} sold\nSelect to see why` })), { fmt: eurK, label: t, max: ps[0].sales }), () => [['Product', 'Net sales', 'Sold'], l.map(x => [x.name, n(eur(x.sales)), n(num(x.units))])]);
    return `<section><h1>${esc(top.name)} sells most, ${esc(low.name)} least</h1><p class="sub gap">The top five products bring ${pct(n5, 0)} of sales. Select any product to see why it sells much or little.</p></section>
    <section class="two">${bars(ps.slice(0, 8), 'Best sellers', 'Net sales')}${bars(ps.slice(-8).reverse(), 'Slowest sellers', 'Net sales, on the same scale as the best sellers')}</section>
    <section>${fig('Popular or profitable?', 'Products at the top right sell often and earn well. Those at the bottom left do neither.', w => scatter(w, ps.map(x => ({ p: x.p, name: x.name, x: x.units, y: x.unitMargin, tip: `${x.name}\n${num(x.units)} sold\n${eur(x.unitMargin, 2)} earned per item` })), { xf: v => num(v), yf: v => eur(v, v % 1 ? 1 : 0), xl: 'Items sold', yl: 'Earned per item after ingredients', named: p => names.has(p.p), label: 'Items sold and earnings per item for each product' }), () => [['Product', 'Sold', 'Earned per item'], ps.map(x => [x.name, n(num(x.units)), n(eur(x.unitMargin, 2))])])}</section>
    <section><h2>All products</h2><p class="sub">Select a column title to sort.</p><div class="tw gap" tabindex="0" role="region" aria-label="All products"><table id="ptable"><thead><tr>${cols.map(([k, l], i) => `<th class="${i ? 'n' : ''}" aria-sort="${sort.key === k ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${l}${sort.key === k ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr></thead><tbody>${sorted.map(x => `<tr><td><button type="button" data-p="${x.p}">${esc(x.name)}</button><br><span class="note">${x.cat}</span></td><td class="n">${eur(x.sales)}</td><td class="n">${num(x.units)}</td><td class="n">${eur(x.unitMargin, 2)}</td><td class="n">${eur(x.profit)}</td><td class="n">${x.fresh ? pct(x.wasteShare) : 'Made to order'}</td><td class="n">${x.fresh ? pct(x.soldOutRate, 0) : 'Made to order'}</td><td class="n">${eur(x.lost)}</td></tr>`).join('')}</tbody></table></div></section>`;
  },

  counters() {
    const f = F(), cs = M.byCounter(f), best = [...cs].sort((x, y) => y.contribution / y.sales - x.contribution / x.sales), viaRow = c => { const l = M.byProduct({ ...f, counter: c }).filter(x => x.cat === 'Viennoiserie'); return { waste: l.reduce((s, x) => s + x.waste, 0), missed: l.reduce((s, x) => s + x.missedProfit, 0), rate: l.reduce((s, x) => s + x.thrown, 0) / l.reduce((s, x) => s + x.made, 0) }; }, [i0, i1] = M.bars, two = i1 !== undefined, va = two && viaRow(i0), vb = two && viaRow(i1), A = two && M.at(i0), B = two && M.at(i1), Cap = t => t[0].toUpperCase() + t.slice(1);
    const rows = [['Net sales', x => eur(x.sales)], ['Against plan', x => sign(x.vsPlan)], ['Customers served', x => num(x.served)], ['Average spend', x => eur(x.basket, 2)], ['Contribution', x => eur(x.contribution)], ['Contribution, share of sales', x => pct(x.contribution / (x.sales || 1))], ['Staff cost, share of sales', x => pct(x.labourRate)], ['Waste, share of sales', x => pct(x.wasteRate)], ['Demand served from stock', x => pct(x.available)], ['Customers lost to queues', x => pct(x.queueRate)], ['Money lost', x => eur(x.lost)]];
    const mx = Math.max(...cs.flatMap(c => series({ ...f, counter: c.c }).rows.map(r => Math.max(r.value, r.plan))));
    return `<section><h1>${esc('T' + M.at(best[0].c).slice(1))} keeps the most of each euro, ${esc(M.at(best.at(-1).c))} the least</h1><p class="sub gap">Contribution is what a counter leaves after ingredients, waste and its own staff. This page always shows every counter.</p></section>
    <section class="two">${fig('Contribution by counter', 'Euros left after ingredients, waste and counter staff', w => hbars(w, [...cs].sort((x, y) => y.contribution - x.contribution).map(x => ({ label: x.name, value: Math.max(0, x.contribution), tip: `${x.name}\nContribution ${eur(x.contribution)}\n${pct(x.contribution / x.sales)} of its sales` })), { fmt: eurK, label: 'Contribution by counter' }), () => [['Counter', 'Contribution'], cs.map(x => [x.name, n(eur(x.contribution))])])}
    ${two ? `<div><h2>The two croissant bars</h2><p class="gap">${esc(Cap(A))} threw away ${pct(va.rate || 0, 0)} of its pastries, worth ${eur(va.waste)}. ${esc(Cap(B))} threw away ${pct(vb.rate || 0, 0)}.</p><p class="gap">Empty shelves cost ${esc(B)} ${eur(vb.missed)} in profit, against ${eur(va.missed)} at ${esc(A)}.</p><p class="gap">${va.rate > vb.rate && vb.missed > va.missed ? `The reason is the bake plan. ${esc(Cap(A))} gets more than it can sell, while ${esc(B)} gets less than its customers want.` : 'In this period the usual imbalance between the two bars is not visible.'}</p></div>` : ''}</section>
    <section><h2>Side by side</h2><div class="tw gap" tabindex="0" role="region" aria-label="Counter comparison"><table><thead><tr><th></th>${cs.map(c => `<th class="n">${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(([l, g]) => `<tr><td>${l}</td>${cs.map(c => `<td class="n">${g(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
    <section><h2>Sales of each counter against plan</h2><p class="sub">All on the same scale</p><div class="three gap">${cs.map(c => { const s = series({ ...f, counter: c.c }), r = withTip(s); return fig(c.name, `${sign(c.vsPlan)} against plan`, w => s.unit === 'day' ? line(w, r.map(x => ({ ...x, attr: '' })), { fmt: eurK, height: 180, max: mx, label: c.name }) : columns(w, r, { fmt: eurK, height: 180, max: mx, label: c.name }), () => [['Period', 'Net sales', 'Plan'], r.map(x => [x.label, n(eur(x.value)), n(eur(x.plan))])]); }).join('')}</div></section>`;
  },

  time() {
    const f = F(), H = M.hours.map(h => h + ''), g = M.heat(f, heatKey), nm = { sales: 'Net sales', customers: 'Customers arriving', walkaways: 'Customers who left the queue' }[heatKey], ft = heatKey === 'sales' ? v => eur(v) : v => v.toFixed(1), color = heatKey === 'walkaways' ? '220, 60, 61' : undefined;
    let bd = 0, bh = 0; g.forEach((r, i) => r.forEach((v, j) => { if (v > g[bd][bh]) { bd = i; bh = j; } }));
    const cnt = Array(7).fill(0); for (let d = f.from; d <= f.to; d++) if (!M.days[d].closed) cnt[M.days[d].dow]++;
    const wd = DOW.map((l, i) => { const t = { s: 0, p: 0, w: 0, m: 0 }; for (const x of M.daily(f)) if (M.days[x.d].dow === i) { t.s += x.sales; t.p += x.plan; t.w += x.waste; t.m += x.missedProfit + x.queueProfit; } const k = cnt[i] || 1; return { label: l, s: t.s / k, p: t.p / k, w: t.w / k, m: t.m / k }; }).filter((_, i) => cnt[i]);
    const small = (k, t, s) => fig(t, s, w => columns(w, wd.map(x => ({ label: x.label, value: x[k] })), { fmt: eurK, color: 'var(--loss)', height: 210, label: t, max: Math.max(...wd.flatMap(x => [x.w, x.m])) }), () => [['Weekday', 'Average'], wd.map(x => [x.label, n(eur(x[k]))])]);
    return `<section><h1>${g[bd][bh] ? (heatKey === 'sales' ? 'Sales peak' : heatKey === 'customers' ? 'Most customers come' : 'Queues cost the most customers') + ` on ${DOWL[bd]}s from ${H[bh]}:00` : 'No customers were lost to queues in this period'}</h1></section>
    <section><div class="sel noprint" style="margin:0 0 18px"><label>Show <select id="heatkey"><option value="sales">Net sales</option><option value="customers">Customers arriving</option><option value="walkaways">Customers who left the queue</option></select></label></div>
    ${fig(nm + ' by weekday and hour', 'Average per hour. Darker means more.', w => heatmap(w, g, DOW, H, { fmt: ft, color, label: nm, tipFor: (i, j, v) => `${DOWL[i]}, ${H[j]}:00 to ${+H[j] + 1}:00\n${ft(v)} on average` }), () => [['Weekday', ...H.map(h => h + ':00')], g.map((r, i) => [DOWL[i], ...r.map(v => n(ft(v)))])])}</section>
    <section class="three">${fig('Average day', 'Net sales and plan', w => columns(w, wd.map(x => ({ label: x.label, value: x.s, plan: x.p, tip: `${x.label}\nNet sales ${eur(x.s)}\nPlan ${eur(x.p)}` })), { fmt: eurK, height: 210, label: 'Sales by weekday' }), () => [['Weekday', 'Net sales', 'Plan'], wd.map(x => [x.label, n(eur(x.s)), n(eur(x.p))])], PLANBAR)}${small('w', 'Waste per day', 'Ingredient cost of items thrown away')}${small('m', 'Profit missed per day', 'Sell-outs and queues, same scale as waste')}</section>
    <section>${yearFig()}</section>`;
  },

  losses() {
    const f = F(), l = M.losses(f), t = M.totals(f), pt = M.patterns(f), open = M.daily(f).filter(x => !M.days[x.d].closed).length, ser = series(f), mk = { waste: x => x.waste, idle: x => x.idle, soldout: x => x.missedProfit, queue: x => x.queueProfit }, mx = Math.max(...ser.rows.flatMap(r => l.map(x => mk[x.id](r.t))));
    const cs = M.byCounter(f).map(c => ({ ...c, lost: c.lost })).filter(c => S.counter == null || c.c === S.counter), P = M.products, C = M.counters;
    const top = (rows, head, map) => rows.length ? `<div class="tw"><table><thead><tr>${head.map((h, i) => `<th class="${i ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 6).map(r => `<tr>${map(r).map((c, i) => `<td class="${i ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="note gap">None in this period.</p>';
    const pc = x => `<button type="button" data-p="${x.p}">${esc(P[x.p].name)}</button><br><span class="note">${esc(C[x.c].name)}</span>`, hc = x => `${esc(C[x.c].name)}<br><span class="note">${x.h}:00 to ${x.h + 1}:00</span>`;
    return `<section><h1>${eur(t.lost)} of profit was lost, the largest part to ${({ waste: 'waste', idle: 'quiet hours', soldout: 'empty shelves', queue: 'queues' })[l[0].id]}</h1><p class="sub gap">That is ${pct(t.lost / (t.sales || 1))} of sales. Rent, wages for needed staff and ingredients of sold items are not counted here.</p></section>
    <section class="two">${lossFig(f)}${fig('Money lost by counter', 'All four causes together', w => hbars(w, [...cs].sort((a, b) => b.lost - a.lost).map(c => ({ label: c.name, value: c.lost, tip: `${c.name}\nWaste ${eur(c.waste)}\nIdle staff ${eur(c.idle)}\nSold out ${eur(c.missedProfit)}\nQueues ${eur(c.queueProfit)}` })), { fmt: eurK, color: 'var(--loss)', label: 'Money lost by counter' }), () => [['Counter', 'Waste', 'Idle staff', 'Sold out', 'Queues', 'Total'], cs.map(c => [c.name, n(eur(c.waste)), n(eur(c.idle)), n(eur(c.missedProfit)), n(eur(c.queueProfit)), n(eur(c.lost))])])}</section>
    <section><h2>When each loss happened</h2><p class="sub">All four on the same scale</p><div class="two gap">${l.map(x => fig(x.name, x.how, w => columns(w, ser.rows.map(r => ({ label: r.label, value: mk[x.id](r.t), attr: r.attr })), { fmt: eurK, color: 'var(--loss)', height: 180, max: mx, label: x.name }), () => [['Period', 'Lost'], ser.rows.map(r => [r.label, n(eur(mk[x.id](r.t)))])])).join('')}</div></section>
    <section class="two"><div><h2>Most thrown away</h2>${top(pt.waste, ['Product and counter', 'Cost'], x => [pc(x), eur(x.value)])}</div><div><h2>Most missed when sold out</h2>${top(pt.soldout, ['Product and counter', 'Days', 'Usually empty from', 'Lost profit'], x => [pc(x), `${x.days} of ${open}`, Object.entries(x.hours).sort((a, b) => b[1] - a[1])[0][0] + ':00', eur(x.value)])}</div>
    <div><h2>Hours with too few staff</h2>${top(pt.queue, ['Counter and hour', 'Days', 'Lost profit'], x => [hc(x), `${x.days} of ${open}`, eur(x.value)])}</div><div><h2>Hours with too many staff</h2>${top(pt.idle, ['Counter and hour', 'Days', 'Extra cost'], x => [hc(x), `${x.days} of ${open}`, eur(x.value)])}</div></section>`;
  },

  shift() {
    const c = shift.counter, bp = M.bakePlan(c, shift.dow), sp = M.staffPlan(c, shift.dow), ch = v => v > 0 ? `<span class="st">Bake ${v} more</span>` : v < 0 ? `<span class="st">Bake ${-v} fewer</span>` : 'Keep', cats = [...new Set(bp.map(x => x.cat))];
    return `<section><h1>What to bake and who to schedule</h1><p class="sub gap">For the next ordinary ${DOWL[shift.dow]}, based on the last eight at this counter up to ${dfmt(M.days[M.N - 1].date)}.</p>
    <div class="sel noprint"><label>Counter <select id="shc">${M.counters.map((x, i) => `<option value="${i}" ${i === c ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label>Weekday <select id="shd">${DOWL.map((x, i) => `<option value="${i}" ${i === shift.dow ? 'selected' : ''}>${x}</option>`).join('')}</select></label><button type="button" class="plain" id="print">Print this plan</button></div></section>
    <section><h2>Bake plan for ${esc(M.at(c))}</h2><p class="sub">The suggestion weighs the cost of one leftover against the profit of one missed sale.</p><div class="tw gap"><table id="bake"><thead><tr><th>Product</th><th class="n">Suggested</th><th>Change</th><th class="n">Baked now</th><th class="n">Customers wanted</th><th class="n">Sold out</th></tr></thead><tbody>${cats.map(k => bp.filter(x => x.cat === k).map(x => `<tr><td>${esc(x.name)}</td><td class="n"><strong>${x.suggest}</strong></td><td class="nw">${ch(x.change)}</td><td class="n">${x.baked}</td><td class="n">${x.demand}</td><td class="n">${x.soldOut} of ${x.n} days</td></tr>`).join('')).join('')}</tbody></table></div></section>
    <section><h2>Staff by hour</h2><p class="sub">One person here serves about ${M.counters[c].cap} customers an hour.</p><div class="tw gap"><table id="staff"><thead><tr><th>Hour</th><th>Change</th><th class="n">Scheduled</th><th class="n">Needed</th><th class="n">Customers</th></tr></thead><tbody>${sp.map(x => `<tr><td class="nw">${x.h}:00 to ${x.h + 1}:00</td><td>${x.need > x.staff ? `<span class="st act">Add ${x.need - x.staff}</span>` : x.need < x.staff ? `<span class="st">Free ${x.staff - x.need} for another counter</span>` : 'Keep'}</td><td class="n">${x.staff}</td><td class="n">${x.need}</td><td class="n">${num(x.arrivals)}</td></tr>`).join('')}</tbody></table></div></section>`;
  },

  import() {
    const full = { from: 0, to: M.N - 1, counter: null }, none = source.kind === 'empty';
    return `<section><h1>${none ? 'No data yet. Import an Excel file to begin' : 'Import your sales data'}</h1><p class="sub gap">Choose an Excel file. A full file with up to two years replaces the data, and a day file adds or replaces single days.</p></section>
    <section><div id="drop" class="drop"><p><strong>Drop the Excel file here</strong>, or choose it from your computer.</p><label class="btn">Choose Excel file<input type="file" id="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div><div id="result" role="status" tabindex="-1">${notice}</div><p class="note gap">The file stays in this browser on this device and is not sent anywhere. Each colleague imports it on their own device.</p></section>
    ${none ? '' : `<section><h2>Every day after closing</h2><ol class="steps"><li>Choose the day and download its file. Counters, products and hours are already filled in.<br><span class="sel" style="margin:8px 0 0;align-items:center"><label>Day <input type="date" id="dfd" min="${M.days[Math.max(0, M.N - 60)].date}" max="${M.dayTemplate().day.date}" value="${isLive() ? M.days[M.lastOpen()].date : M.dayTemplate().day.date}"></label><button type="button" class="plain" style="margin:0" data-daybook>Download the day file</button></span></li><li>Type in what was baked and sold, the customers served, and the staff.</li><li>Save it and choose it above. The Today page then shows that day, and the comparison with last year uses it.</li></ol><p class="note gap">${isLive() ? 'A day you import takes the place of the simulated one. Days you do not import stay simulated, and the whole dashboard keeps its simulated label. ' : ''}The dashboard keeps the latest ${MAX_DAYS} days, a little over two years. To correct a day, import its file again.</p></section>`}
    <section class="two"><div><h2>Get the Excel file</h2><p class="gap">${none ? 'Download the simulated sample data, look at how it is laid out, and import it to fill the dashboard.' : 'Download the data now in the dashboard as an Excel file. It has the right layout, so you can import it as it is or replace the rows with other data.'}</p><p class="gap"><button type="button" class="plain" data-book>Download the Excel file</button></p><p class="note gap">The “Read me” sheet explains each sheet and column.</p></div>
    <div><h2>Data in use</h2>${none ? '<p class="gap">Nothing is loaded.</p>' : `<p class="gap"><strong>${source.kind === 'file' ? esc(source.name) : SAMPLE}</strong>${source.added ? `, with ${source.added} ${source.added === 1 ? 'day' : 'days'} imported` : ''}${isLive() ? ', growing by one day every evening' : ''}<br>${dfmt(M.days[0].date)} to ${dfmt(M.days[M.N - 1].date)}, ${num(M.raw.lines.length)} product rows, ${num(M.raw.hourly.length)} hourly rows, ${eur(M.totals(full).sales)} net sales.</p>`}<p class="gap" style="display:flex;gap:10px;flex-wrap:wrap">${source.kind !== 'sample' ? '<button type="button" class="plain" data-sample>Load the simulated sample data</button>' : ''}${none ? '' : '<button type="button" class="plain" data-empty>Clear the data</button>'}</p>${none ? '' : '<p class="note gap">Clearing affects only this browser. Your Excel file is not touched.</p>'}</div></section>`;
  },

  data() {
    const defs = [['Net sales', 'What customers paid, without VAT and after discounts.'], ['Against last year', 'A month or a year is compared with the same dates one year earlier. A single day is compared with the same weekday 52 weeks earlier. Public holidays are compared with the same holiday, and the days from 24 December to 6 January with the same date.'], ['Weekdays and holidays', 'The part of the difference from last year that comes from having other opening days, such as one more Saturday.'], ['Plan', "The target for each counter and day. It follows season, weekday, public holidays and school breaks, and already allows for typical losses. It doesn't know about weather or events."], ['Operating profit', `Net sales minus ingredients, waste, counter staff at €${M.raw.branch.labourRate} an hour, and ${eur(M.raw.branch.fixedPerMonth)} a month for rent, energy, bakers, administration and brand fees.`], ['Contribution', 'Net sales minus ingredients, waste and counter staff. Used when one counter is selected.'], ['Baked but thrown away', 'Ingredient cost of unsold fresh items. Nothing is carried over to the next day.'], ['Sold out too early', 'Price minus ingredients for each item customers wanted after the shelf was empty. In a real shop this must be estimated, because a till does not record it.'], ['Customers left the queue', 'Expected spend of customers who walked away, minus ingredients. A real shop would need a door counter for this.'], ['More staff than needed', 'Counter hours above the number needed to serve the customers who came, with 15% spare time. At least one person always stays.'], ['Everyday demand', 'Demand on days with no diary entry and no rain of 4 mm or more or heat of 30 °C or more. On a day with a diary entry, the whole difference is assigned to that entry. Against last year, it is the change in demand that weekdays, weather and diary entries do not explain.']];
    const from = `The data covers ${dfmt(M.days[0].date)} to ${dfmt(M.days[M.N - 1].date)}, with ${M.counters.length} counters, ${M.products.length} products and ${num(M.totals({ from: 0, to: M.N - 1 }).served)} customers.`;
    return `${source.kind === 'file' ? `<section><h1>${M.raw.simulated ? 'Your imported data is marked as simulated' : 'You are looking at your own data'}</h1><p class="gap">It comes from ${esc(source.name)}${source.added ? `, with ${source.added} imported ${source.added === 1 ? 'day' : 'days'}` : ''}. ${from}</p></section>` : `<section><h1>Every number here is simulated</h1><div class="say" style="display:grid;gap:12px;margin-top:16px"><p>A computer program invented these sales for a branch in Landstraße, the 3rd district of Vienna. Prices, costs, weather, events and results are made up. Nothing comes from Paul, and none of it should be used to judge the real company.</p><p>${from}</p><p>The dashboard follows the calendar in Vienna. Each evening after ${clock(CLOSING)} it adds the day that just ended. The simulated days up to 31 December 2027 are already in the file, and later ones stay hidden until then.</p></div></section>`}
    <section><h2>Download the data you see</h2><p class="sub">CSV files for the selected period and counter. They open in Excel.</p><div class="sel"><button type="button" class="plain" data-csv="days">Sales by day</button><button type="button" class="plain" data-csv="products">Sales by product</button><button type="button" class="plain" data-csv="counters">Results by counter</button></div></section>
    <section><h2>What the terms mean</h2><dl class="defs">${defs.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></section>`;
  },
};

// ---------- drawers ----------
function openDrawer(html) { const d = $('#drawer'); d.innerHTML = `<button type="button" class="plain close" data-close>Close</button>${html}`; if (!d.open) d.showModal(); d.scrollTop = 0; paint(d); }
function dayDrawer(d) {
  const x = M.days[d], { t, reasons } = M.dayReasons(d, S.counter), who = S.counter == null ? '' : `, ${M.counters[S.counter].name}`, ly = M.yearAgo(d), lt = ly == null ? null : M.totals({ from: ly, to: ly, counter: S.counter });
  if (x.closed) return openDrawer(`<h2 id="dtitle">${dfmt(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2><p class="gap">The branch was closed.</p>`);
  const hrs = M.hours.map(h => ({ label: h + '', value: 0 })); for (const r of M.raw.hourly) if (r[0] === d && (S.counter == null || r[1] === S.counter)) hrs[r[2] - M.hours[0]].value += r[5];
  openDrawer(`<h2 id="dtitle">${dfmt(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${esc(who)}</h2>
  <p class="gap"><strong>${eur(t.sales)}</strong> net sales, <strong class="${t.vsPlan < 0 ? 'down' : 'up'}">${sign(t.vsPlan)}</strong> against a plan of ${eur(t.plan)}.</p><p class="note">${x.temp == null ? '' : x.temp + ' °C, '}${x.rain ? x.rain + ' mm rain' : 'dry'}${x.holiday ? ', ' + x.holiday : ''}${x.break ? ', school break' : ''}. ${num(t.served)} customers.</p>${ly == null ? '' : `<p class="note">${change(t.sales, lt.sales)} on ${esc(long(M.days[ly].date, 1))}, which brought ${eur(lt.sales)}.</p>`}
  <section><h3>Why</h3>${reasonList(reasons)}</section>
  <section>${fig('Sales through the day', 'Net sales by hour', w => columns(w, hrs.map(h => ({ ...h, tip: `${h.label}:00 to ${+h.label + 1}:00\n${eur(h.value)}` })), { fmt: eurK, height: 200, label: 'Sales by hour' }), () => [['Hour', 'Net sales'], hrs.map(h => [h.label + ':00', n(eur(h.value))])])}</section>
  <section>${lossFig({ from: d, to: d, counter: S.counter })}</section>`);
}
function productDrawer(p) {
  const f = F(), x = M.productWhy(p, f); if (!x) return; const hrs = M.productHours(p), cnt = Array(7).fill(0); for (let d = f.from; d <= f.to; d++) if (!M.days[d].closed) cnt[M.days[d].dow]++;
  const ms = S.to - S.from > 62 ? M.byMonth(f).map(m => ({ label: monthLabel(m.key, S.to - S.from > 370), value: (M.byProduct({ ...f, from: m.from, to: m.to }).find(y => y.p === p) || { units: 0 }).units })) : null;
  const c = (t, s, rows) => fig(t, s, w => columns(w, rows, { fmt: v => num(v), height: 180, label: t }), () => [['', 'Pieces'], rows.map(r => [r.label, n(num(r.value))])]);
  openDrawer(`<h2 id="dtitle">${esc(x.name)}</h2><p class="gap"><strong>${eur(x.sales)}</strong> net sales from ${num(x.units)} pieces at a list price of ${eur(x.price, 2)}.</p>
  <section><h3>Why it sells like this</h3><ul class="reasons">${x.reasons.map(r => `<li><span>${esc(r)}</span></li>`).join('')}</ul></section>
  ${ms ? `<section>${c('Pieces sold each month', '', ms)}</section>` : ''}<section>${c('Average pieces by weekday', '', DOW.map((l, i) => ({ label: l, value: cnt[i] ? x.dow[i] / cnt[i] : 0 })))}</section>${hrs.some(Boolean) ? `<section>${c('Pieces sold by hour', 'Typical pattern, all counters', M.hours.map((h, i) => ({ label: h + '', value: hrs[i] })))}</section>` : ''}`);
}

// ---------- state and events ----------
// The period shown first: the running year once it has four weeks of sales, before that the year that just ended.
function firstPeriod() {
  if (M.N <= 366) return [0, M.N - 1];
  const a = M.yearStart(); return a === 0 || M.openIn({ from: a, to: M.N - 1 }) >= 28 ? [a, M.N - 1] : [M.yearStart(a - 1), a - 1];
}
function presets() {
  const end = M.N - 1, years = []; if (M.N > 366) for (let a = M.yearStart(), b = end; ; b = a - 1, a = M.yearStart(b)) { const y = M.days[b].date.slice(0, 4); if (M.openIn({ from: a, to: b }) && (b === end || b - a >= 300)) years.push([y, M.days[b].date.endsWith('-12-31') ? y : `${y} so far`, a, b]); if (a === 0) break; }
  return [...years, ...(M.N > 366 ? [] : [['all', M.N > 360 ? 'Full year' : 'All dates', 0, end]]), ['7', 'Last 7 days', M.N - 7, end], ['28', 'Last 28 days', M.N - 28, end], ['91', 'Last 13 weeks', M.N - 91, end], ...(M.N > 366 ? [['365', 'Last 365 days', M.N - 365, end], ['all', 'All dates', 0, end]] : []), ...M.months.map(m => [m.key, mfmt(m.key, { month: 'long', year: 'numeric' }), m.from, m.to]).reverse()].filter(p => p[2] >= 0);
}
function readHash() {
  const [pg, q] = location.hash.replace(/^#\/?/, '').split('?'), u = new URLSearchParams(q || ''); S.page = source.kind === 'empty' ? 'import' : V[pg] ? pg : 'today';
  const d = (k, def) => { const v = u.get(k); const i = v && /^\d{4}-\d\d-\d\d$/.test(v) ? M.dayOf(v) : def; return Number.isFinite(i) ? Math.min(M.N - 1, Math.max(0, i)) : def; };
  const [f0, f1] = firstPeriod(); S.from = d('from', f0); S.to = d('to', f1); S.cmp = u.get('period'); if (S.from > S.to) [S.from, S.to] = [S.to, S.from];
  const c = M.counters.findIndex(x => x.id === u.get('counter')); S.counter = c < 0 ? null : c;
  const dd = d('day', M.lastOpen()); S.day = dd; const rl = u.get('role') || stored('role', 'director'); S.role = ROLES.some(x => x[0] === rl) ? rl : 'director';
  const at = M.counters.findIndex(x => x.id === (u.get('at') || stored('at', ''))); S.at = Math.max(0, at);
  S.preset = (presets().find(p => p[2] === S.from && p[3] === S.to) || ['custom'])[0];
}
const hash = (o = {}) => { const s = { ...S, ...o }, u = new URLSearchParams(); const [f0, f1] = firstPeriod(); if (s.from !== f0 || s.to !== f1) { u.set('from', M.days[s.from].date); u.set('to', M.days[s.to].date); } if (s.counter != null) u.set('counter', M.counters[s.counter].id); if (s.page === 'today' && S.page === 'today' && ('day' in o || 'role' in o || 'at' in o)) { u.set('role', s.role); if (s.day !== M.lastOpen()) u.set('day', M.days[s.day].date); if (s.role === 'staff') u.set('at', M.counters[s.at].id); }
  if (s.page === 'year' && s.cmp) u.set('period', s.cmp);
  return `#/${s.page}${u.size ? '?' + u : ''}`; };
const go = o => { const h = hash(o); if (h === location.hash) return render(); history.pushState(null, '', h); route(); };
let custom = false;
function chrome() {
  $('#nav').innerHTML = PAGES.map(([id, l]) => `<a href="${hash({ page: id })}" ${id === S.page ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  const showC = custom || S.preset === 'custom', a = M.days[0].date, b = M.days[M.N - 1].date;
  $('#filters').hidden = ['today', 'shift', 'import'].includes(S.page);
  $('#sim').textContent = source.kind === 'empty' ? 'No data loaded' : M.raw.simulated ? "Simulated data. These are not Paul's real figures." : `Imported data: ${source.name}`;
  const byCounter = `<label>Counter <select id="fc"><option value="">Whole branch</option>${M.counters.map((c, i) => `<option value="${i}" ${i === S.counter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
  if (S.page === 'year') { const now = yearPeriod(); $('#filters').hidden = !now; $('#filters').innerHTML = now ? `<label>Period <select id="cp">${yearPeriods().map(x => `<option value="${x.id}" ${x.id === now.id ? 'selected' : ''}>${x.label}</option>`).join('')}</select></label>${byCounter}<output>${range(now.a)}, against ${range(now.b)}</output>` : ''; return; }
  $('#filters').innerHTML = `<label>Period <select id="fp">${presets().map(p => `<option value="${p[0]}" ${!showC && p[0] === S.preset ? 'selected' : ''}>${p[1]}</option>`).join('')}<option value="custom" ${showC ? 'selected' : ''}>Choose dates</option></select></label>${showC ? `<label>From <input type="date" id="fa" min="${a}" max="${b}" value="${M.days[S.from].date}"></label><label>to <input type="date" id="fb" min="${a}" max="${b}" value="${M.days[S.to].date}"></label>` : ''}${byCounter}<output>${dfmt(M.days[S.from].date)} to ${dfmt(M.days[S.to].date)}</output>`;
}
function render(keepScroll) {
  const y = scrollY, id = document.activeElement?.id; figs = []; chrome();
  const open = M.daily(F()).some(x => !M.days[x.d].closed);
  $('#main').innerHTML = open || ['today', 'year', 'shift', 'data', 'import'].includes(S.page) ? V[S.page]() : '<section><h1>The branch was closed</h1><p class="gap">There are no sales on the chosen dates. Choose a longer period above.</p></section>';
  const hk = $('#heatkey'); if (hk) hk.value = heatKey;
  $('#main').insertAdjacentHTML('beforeend', '<footer style="margin-top:56px;padding-inline:0">' + (M.raw.simulated ? 'Simulated data for demonstration. ' : '') + 'An independent project, not made or approved by Paul. The Paul name and logo belong to their owner.</footer>');
  paint(); document.title = `${PAGES.find(p => p[0] === S.page)[1]}, bakery sales Landstraße${M.raw.simulated ? ' (simulated data)' : ''}`;
  if (id) document.getElementById(id)?.focus({ preventScroll: true }); if (keepScroll) scrollTo(0, y);
}
let page;
function route() { readHash(); if ($('#drawer').open) $('#drawer').close(); const same = page === S.page; page = S.page; hideTip(); render(same); if (!same) scrollTo(0, 0); }

const tipEl = $('#tip'), hideTip = () => { tipEl.hidden = true; };
function showTip(el, x, y) { tipEl.textContent = el.dataset.tip; tipEl.hidden = false; const host = $('#drawer').open ? $('#drawer') : document.body; if (tipEl.parentNode !== host) host.append(tipEl); const r = tipEl.getBoundingClientRect(); tipEl.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, x + 14)) + 'px'; tipEl.style.top = (y - r.height - 12 < 6 ? y + 18 : y - r.height - 12) + 'px'; }
document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); el ? showTip(el, e.clientX, e.clientY) : hideTip(); });
document.addEventListener('focusin', e => { if (e.target.dataset?.tip && e.target.matches(':focus-visible')) { const r = e.target.getBoundingClientRect(); showTip(e.target, r.left + r.width / 2, r.top); } else hideTip(); });
document.addEventListener('scroll', hideTip, { passive: true, capture: true });

function activate(e) {
  const el = e.target.closest?.('[data-day],[data-p],[data-table],[data-sort],[data-close],[data-csv],[data-book],[data-daybook],[data-role],[data-go],[data-sample],[data-empty],#print,#theme'); if (!el) { if (e.target === $('#drawer')) $('#drawer').close(); return false; }
  hideTip(); const d = el.dataset;
  if (d.day !== undefined) dayDrawer(+d.day); else if (d.p !== undefined) productDrawer(+d.p);
  else if (d.table !== undefined) { const f = figs[d.table]; f.open = !f.open; el.textContent = f.open ? 'Chart' : 'Table'; el.setAttribute('aria-pressed', f.open); paint(el.closest('.fig')); }
  else if (d.sort) { sort = { key: d.sort, dir: sort.key === d.sort ? -sort.dir : d.sort === 'name' ? 1 : -1 }; render(true); $(`[data-sort="${d.sort}"]`).focus({ preventScroll: true }); }
  else if (d.close !== undefined) $('#drawer').close(); else if (d.csv) download(d.csv); else if (d.book !== undefined) saveBook(el); else if (d.daybook !== undefined) saveBook(el, true); else if (d.role) { store('role', d.role); go({ role: d.role }); $(`[data-role="${d.role}"]`)?.focus(); } else if (d.go) { go({ day: Math.max(0, Math.min(M.N - 1, S.day + +d.go)) }); } else if (d.sample !== undefined) useSample(); else if (d.empty !== undefined) clearData(); else if (el.id === 'print') window.print(); else if (el.id === 'theme') setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  return true;
}
document.addEventListener('click', activate);
// The close event arrives a moment late, so leave the panel alone if it was opened again in between.
$('#drawer').addEventListener('close', () => { if ($('#drawer').open) return; hideTip(); document.body.append(tipEl); $('#drawer').innerHTML = ''; });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('svg') && activate(e)) e.preventDefault(); });
document.addEventListener('change', e => {
  const t = e.target, v = t.value;
  if (t.id === 'fp') { if (v === 'custom') { custom = true; chrome(); $('#fa').focus(); } else { custom = false; const p = presets().find(x => x[0] === v); go({ from: p[2], to: p[3] }); } }
  if ((t.id === 'fa' || t.id === 'fb') && v) { let a = M.dayOf($('#fa').value), b = M.dayOf($('#fb').value); if (![a, b].every(x => x >= 0 && x < M.N)) return; if (a > b) t.id === 'fa' ? b = a : a = b; custom = true; go({ from: a, to: b }); }
  if (t.dataset.tick) setTick(t.dataset.date, t.dataset.tick, t.checked);
  if (t.id === 'tday' && v) { const i = M.dayOf(v); if (i >= 0 && i < M.N) go({ day: i }); }
  if (t.id === 'tat') { store('at', M.counters[+v].id); go({ at: +v }); }
  if (t.id === 'file' && t.files[0]) importFile(t.files[0]);
  if (t.id === 'cp') go({ cmp: v });
  if (t.id === 'fc') go({ counter: v === '' ? null : +v });
  if (t.id === 'heatkey') { heatKey = v; render(true); } if (t.id === 'shc') { shift.counter = +v; render(true); } if (t.id === 'shd') { shift.dow = +v; render(true); }
});
function csvText(kind) {
  const f = F(), q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v, r2 = v => Math.round(v * 100) / 100;
  const rows = kind === 'days' ? [['date', 'net_sales_eur', 'plan_eur', 'customers', 'waste_eur', 'missed_profit_soldout_eur', 'missed_profit_queue_eur', 'idle_staff_eur'], ...M.daily(f).map(x => [x.date, r2(x.sales), r2(x.plan), x.served, r2(x.waste), r2(x.missedProfit), r2(x.queueProfit), r2(x.idle)])]
    : kind === 'products' ? [['product', 'category', 'net_sales_eur', 'units_sold', 'units_thrown_away', 'waste_eur', 'missed_units', 'missed_profit_eur'], ...M.byProduct(f).map(x => [x.name, x.cat, r2(x.sales), x.units, x.thrown, r2(x.waste), x.missed, r2(x.missedProfit)])]
      : [['counter', 'net_sales_eur', 'plan_eur', 'customers', 'contribution_eur', 'money_lost_eur'], ...M.byCounter(f).filter(c => S.counter == null || c.c === S.counter).map(c => [c.name, r2(c.sales), r2(c.plan), c.served, r2(c.contribution), r2(c.lost)])];
  return [M.raw.simulated ? 'Simulated data' : 'Imported data', ...rows.map(r => r.map(q).join(','))].join('\r\n');
}
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
const download = kind => save(new Blob(['\ufeff' + csvText(kind)], { type: 'text/csv' }), `${M.raw.simulated ? 'simulated' : 'imported'}-${kind}-${M.days[S.from].date}-to-${M.days[S.to].date}.csv`);

// ---------- import ----------
// The sample holds simulated days up to the end of 2027. Only the days that have passed are shown.
const SAMPLE = 'Simulated sample data', FIRST = '2026-12-31'; let whole, shownTo = '';
const wholeSample = async () => whole ??= $('#payload') ? JSON.parse($('#payload').textContent) : await (await fetch('data.json')).json();
const sample = async () => { const d = latestDay().latest; shownTo = d; return upTo(await wholeSample(), d < FIRST ? FIRST : d); };
const isLive = () => source.kind === 'sample' || !!source.live;
// Days imported on top of the sample are kept, and the sample goes on after them.
const ids = r => JSON.stringify([r.counters, r.products].map(l => l.map(x => x.name)));
async function revive(kept) { const live = kept.live || kept.name === 'Simulated sample year', s = live && await sample(); return live && ids(s) === ids(kept.raw) ? { raw: extend(kept.raw, s), source: { kind: 'file', name: SAMPLE, added: kept.added, live: true } } : { raw: kept.raw, source: { kind: 'file', name: kept.name, added: kept.added } }; }
// A page that stays open moves on by itself when a day ends.
async function moveOn() {
  if (!M || busy || !isLive() || latestDay().latest === shownTo || $('#drawer').open || document.activeElement?.type === 'date') return;
  const s = await sample(); M = createModel(source.kind === 'sample' ? s : extend(M.raw, s)); route();
}
const db = (mode, fn) => new Promise((ok, no) => { const o = indexedDB.open('bakery-dashboard', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; }; });
const remember = v => db('readwrite', k => v ? k.put(v, 'data') : k.delete('data')).then(() => true, () => false);
function show(raw, src, msg) { M = createModel(raw); source = src; notice = msg; shift = { counter: Math.min(shift.counter, M.counters.length - 1), dow: shift.dow }; custom = false; history.replaceState(null, '', '#/import'); route(); notice = ''; const r = $('#result'); if (msg) { r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); } }
async function saveBook(el, day) { const t = el.textContent, want = day && M.dayOf($('#dfd').value), tp = day && M.dayTemplate(want >= Math.max(0, M.N - 60) && want <= M.N ? want : M.N); el.disabled = true; el.textContent = 'Preparing the file'; try { save(new Blob([await (day ? toDayBook(M.raw, tp.day, tp.rows) : toBook(M.raw))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), day ? `day-file-${tp.day.date}.xlsx` : `${M.raw.simulated ? 'simulated-' : ''}bakery-data-${M.days[0].date}-to-${M.days[M.N - 1].date}.xlsx`); } finally { el.disabled = false; el.textContent = t; } }
let busy = false;
async function importFile(file) {
  if (busy) return; busy = true; const r = $('#result'); r.innerHTML = '<p class="gap">Reading the file. A full year takes a few seconds.</p>'; await new Promise(k => setTimeout(k, 40));
  try {
    if (file.size > 60e6) throw new FileProblem('The file is larger than 60 MB. Use up to two years of data.');
    const raw = await fromBook(new Uint8Array(await file.arrayBuffer()), source.kind === 'empty' ? null : M.raw), add = raw.added; if (add) raw.own = [...new Set([...(M.raw.own || []), ...add.dates])].sort(); createModel(raw);
    const src = add ? { kind: 'file', name: source.kind === 'file' ? source.name : SAMPLE, added: raw.own.length, live: isLive() } : { kind: 'file', name: file.name };
    const kept = await remember({ raw, name: src.name, added: src.added, live: src.live }), note = kept ? '' : ' This browser could not store the data, so import the file again after you close the page.', sales = raw.lines.reduce((a, l) => a + l[7], 0), span = add && (add.dates.length > 1 ? `${dfmt(add.dates[0])} to ${dfmt(add.dates.at(-1))}` : dfmt(add.dates[0]));
    show(raw, src, add ? `<div class="msg ok"><h2>✓ ${span} ${add.replaced === add.dates.length ? 'replaced' : 'added'}</h2><p>The dashboard now covers ${dfmt(raw.start)} to ${dfmt(raw.days.at(-1).date)}.${note}</p><p><a class="btn" href="#/today?day=${add.dates.at(-1)}">See the day</a></p></div>`
      : `<div class="msg ok"><h2>✓ Import finished</h2><p>${num(raw.lines.length)} product rows and ${num(raw.hourly.length)} hourly rows for ${num(raw.days.length)} days, with ${eur(sales)} net sales.${note}</p><p><a class="btn" href="#/overview">Open the overview</a></p></div>`);
  } catch (e) {
    if (!(e instanceof FileProblem)) console.warn(e);
    $('#result').innerHTML = `<div class="msg bad"><h2>✕ ${esc(e instanceof FileProblem ? e.message : 'The file could not be imported. Download the Excel file below and compare the layout.')}</h2>${e.list ? `<ul>${e.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p>The dashboard still shows ${source.kind === 'empty' ? 'no data' : 'the data from before'}.</p></div>`; $('#result').focus({ preventScroll: true }); if ($('#file')) $('#file').value = '';
  } finally { busy = false; }
}
async function useSample() { await remember(null); show(await sample(), { kind: 'sample' }, '<div class="msg ok"><h2>✓ The simulated sample data is loaded</h2></div>'); }
async function clearData() { await remember({ empty: true }); show(await sample(), { kind: 'empty' }, ''); $('#main').focus(); }
for (const t of ['dragover', 'drop', 'dragleave']) document.addEventListener(t, e => { const z = e.target.closest?.('#drop'), file = e.dataTransfer?.types.includes('Files'); if (file) e.preventDefault(); $('#drop')?.classList.toggle('over', !!z && t === 'dragover'); if (z && t === 'drop' && e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]); });
function setTheme(t) { document.documentElement.dataset.theme = t; $('#theme').textContent = t === 'dark' ? 'Light mode' : 'Dark mode'; try { localStorage.setItem('theme', t); } catch { /* storage can be blocked */ } }

async function start() {
  let t = null; try { t = localStorage.getItem('theme'); } catch { /* storage can be blocked */ } setTheme(t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  try { const kept = await db('readonly', k => k.get('data')).catch(() => null);
    if (kept?.raw) try { const k = await revive(kept); M = createModel(k.raw); source = k.source; } catch { M = null; }
    if (!M) { M = createModel(await sample()); if (kept?.empty) source = { kind: 'empty' }; } } catch { $('#main').innerHTML = '<h1>The sales data did not load</h1><p class="gap">Reload the page. If you opened a downloaded copy, use the single-file version, docs/index.html.</p>'; return; }
  addEventListener('hashchange', route); let w = innerWidth, k; addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(k); k = setTimeout(() => paint(), 120); }); route();
  setInterval(moveOn, 60e3); document.addEventListener('visibilitychange', () => document.hidden || moveOn());
}
start();
