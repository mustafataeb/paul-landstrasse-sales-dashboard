// Small SVG chart kit. Each function returns markup for a given width.
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nice = (max, n = 4) => { if (max <= 0) return 1; const r = max / n, m = 10 ** Math.floor(Math.log10(r)), k = r / m; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * m; };
const svg = (w, h, label, body) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="${esc(label)}">${body}</svg>`;
const f1 = v => v.toFixed(1);
const tip = t => `data-tip="${esc(t)}" tabindex="0" role="img" aria-label="${esc(t.replace(/\n/g, ', '))}"`;
const barPath = (x, y, w, h, side) => { // rounded only at the data end
  if (w <= 0 || h <= 0) return ''; const r = Math.min(4, side === 'right' || side === 'left' ? w : h, (side === 'right' || side === 'left' ? h : w) / 2);
  if (side === 'right') return `M${f1(x)} ${f1(y)}h${f1(w - r)}q${r} 0 ${r} ${r}v${f1(h - 2 * r)}q0 ${r} ${-r} ${r}h${f1(r - w)}z`;
  if (side === 'left') return `M${f1(x + w)} ${f1(y)}h${f1(r - w)}q${-r} 0 ${-r} ${r}v${f1(h - 2 * r)}q0 ${r} ${r} ${r}h${f1(w - r)}z`;
  if (side === 'down') return `M${f1(x)} ${f1(y)}v${f1(h - r)}q0 ${r} ${r} ${r}h${f1(w - 2 * r)}q${r} 0 ${r} ${-r}v${f1(r - h)}z`;
  return `M${f1(x)} ${f1(y + h)}v${f1(r - h)}q0 ${-r} ${r} ${-r}h${f1(w - 2 * r)}q${r} 0 ${r} ${r}v${f1(h - r)}z`;
};
const measure = s => String(s).length * 6.7;

// rows: {label, value, tip, attr, color}
export function hbars(w, rows, { fmt, color = 'var(--sales)', label = '', max } = {}) {
  const lw = Math.min(w * .44, Math.max(...rows.map(r => measure(r.label))) + 14), vw = 68, H = 31, m = max || Math.max(...rows.map(r => r.value), 1e-9), pw = Math.max(20, w - lw - vw);
  return svg(w, rows.length * H, label, rows.map((r, i) => {
    const y = i * H, b = Math.max(2, r.value / m * pw), chars = Math.floor((lw - 10) / 6.5), lab = r.label.length > chars ? r.label.slice(0, chars - 1) + '…' : r.label;
    return `<text class="lab" x="0" y="${y + 20}">${esc(lab)}</text><path d="${barPath(lw, y + 7, b, 17, 'right')}" fill="${r.color || color}"/><text class="val" x="${f1(lw + b + 7)}" y="${y + 20}">${esc(fmt(r.value))}</text><rect class="hit" x="0" y="${y}" width="${w}" height="${H - 1}" ${r.attr || ''} ${tip(r.tip || `${r.label}\n${fmt(r.value)}`)}/>`;
  }).join(''));
}

// Columns with an optional dashed plan marker per column.
export function columns(w, rows, { fmt, color = 'var(--sales)', height = 230, label = '', max, every = 1 } = {}) {
  const top = 12, bot = 26, left = 52, pw = w - left, ph = height - top - bot, hi = max || Math.max(...rows.map(r => Math.max(r.value, r.plan || 0)), 1e-9), st = nice(hi), m = Math.ceil(hi / st - 1e-9) * st, band = pw / rows.length, bw = Math.min(24, Math.max(1.5, band - 2)), Y = v => top + ph - v / m * ph;
  let g = ''; for (let v = 0; v <= m + 1e-9; v += st) g += `<line x1="${left}" x2="${w}" y1="${f1(Y(v))}" y2="${f1(Y(v))}" stroke="var(${v ? '--grid' : '--axis'})"/><text x="${left - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${esc(fmt(v))}</text>`;
  const step = Math.max(every, Math.ceil(Math.max(...rows.map(r => measure(r.label))) * 1.25 / band));
  return svg(w, height, label, g + rows.map((r, i) => { const x = left + i * band; return `<path d="${barPath(x + (band - bw) / 2, Y(r.value), bw, Y(0) - Y(r.value), 'up')}" fill="${color}"/>${r.plan ? `<line x1="${f1(x + Math.max(0, band / 2 - bw / 2 - 4))}" x2="${f1(x + Math.min(band, band / 2 + bw / 2 + 4))}" y1="${f1(Y(r.plan))}" y2="${f1(Y(r.plan))}" stroke="var(--ink)" stroke-width="2"/>` : ''}${i % step ? '' : `<text x="${f1(x + band / 2)}" y="${height - 7}" text-anchor="middle">${esc(r.label)}</text>`}<rect class="hit" x="${f1(x)}" y="${top}" width="${f1(band)}" height="${ph}" ${r.attr || ''} ${tip(r.tip || `${r.label}\n${fmt(r.value)}`)}/>`; }).join(''));
}

// rows: {label, value, plan, tip}
export function line(w, rows, { fmt, height = 260, label = '', color = 'var(--sales)', max } = {}) {
  const top = 12, bot = 26, left = 52, right = 8, pw = w - left - right, ph = height - top - bot, all = rows.flatMap(r => r.plan === undefined ? [r.value] : [r.value, r.plan]), hi = max || Math.max(...all, 1e-9), st = nice(hi), m = Math.ceil(hi / st - 1e-9) * st, X = i => left + (rows.length === 1 ? pw / 2 : i / (rows.length - 1) * pw), Y = v => top + ph - v / m * ph;
  let g = ''; for (let v = 0; v <= m + 1e-9; v += st) g += `<line x1="${left}" x2="${w - right}" y1="${f1(Y(v))}" y2="${f1(Y(v))}" stroke="var(${v ? '--grid' : '--axis'})"/><text x="${left - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${esc(fmt(v))}</text>`;
  const path = k => rows.map((r, i) => `${i ? 'L' : 'M'}${f1(X(i))} ${f1(Y(r[k]))}`).join(''), step = Math.ceil(Math.max(...rows.map(r => measure(r.label))) * 1.35 / (pw / rows.length)), band = pw / Math.max(1, rows.length - 1);
  g += `<path d="${path('value')}L${f1(X(rows.length - 1))} ${Y(0)}L${f1(X(0))} ${Y(0)}Z" fill="${color}" opacity=".1"/>`;
  if (rows[0].plan !== undefined) g += `<path d="${path('plan')}" fill="none" stroke="var(--ink2)" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  g += `<path d="${path('value')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (rows.length === 1) g += `<circle cx="${X(0)}" cy="${Y(rows[0].value)}" r="5" fill="${color}"/>`;
  return svg(w, height, label, g + rows.map((r, i) => `${i % step ? '' : `<text x="${f1(X(i))}" y="${height - 7}" text-anchor="${i ? 'middle' : 'start'}">${esc(r.label)}</text>`}<rect class="hit" x="${f1(X(i) - band / 2)}" y="${top}" width="${f1(band)}" height="${ph}" ${r.attr || ''} ${tip(r.tip || `${r.label}\n${fmt(r.value)}`)}/>`).join(''));
}

// Waterfall. rows: {label, value, total?}
export function waterfall(w, rows, { fmt, label = '' } = {}) {
  let run = 0; const s = rows.map(r => { const a = r.total ? 0 : run, b = r.total ? r.value : run + r.value; run = b; return { ...r, a, b }; });
  const steps = s.filter(r => !r.total).flatMap(r => [r.a, r.b]), lo0 = Math.min(...steps, ...s.filter(r => r.total).map(r => r.b)), hi = Math.max(...s.map(r => Math.max(r.a, r.b))), pad = (hi - lo0) * .25 || hi * .1, lo = Math.max(0, lo0 - pad);
  const lw = Math.min(w * .42, Math.max(...rows.map(r => measure(r.label))) + 14), vw = 84, H = 34, pw = w - lw - vw, X = v => lw + (Math.max(v, lo) - lo) / (hi - lo || 1) * pw;
  return svg(w, s.length * H, label, s.map((r, i) => { const y = i * H, x0 = r.total ? lw : X(Math.min(r.a, r.b)), x1 = r.total ? X(r.b) : X(Math.max(r.a, r.b)), up = r.b >= r.a, col = r.total ? 'var(--ink2)' : up ? 'var(--sales)' : 'var(--loss)';
    const chars = Math.floor((lw - 10) / 6.5), lab = r.label.length > chars ? r.label.slice(0, chars - 1) + '…' : r.label;
    return `<text class="lab" x="0" y="${y + 21}" ${r.total ? 'font-weight="600"' : ''}>${esc(lab)}</text><path d="${barPath(x0, y + 8, Math.max(2, x1 - x0), 18, up ? 'right' : 'left')}" fill="${col}"/>${i < s.length - 1 ? `<line x1="${f1(X(r.b))}" x2="${f1(X(r.b))}" y1="${y + 26}" y2="${y + H + 8}" stroke="var(--axis)"/>` : ''}<text class="val" x="${f1(x1 + 7)}" y="${y + 21}">${esc((r.total || r.value < 0 ? '' : '+') + fmt(r.value))}</text><rect class="hit" x="0" y="${y}" width="${w}" height="${H - 1}" ${tip(`${r.label}\n${(r.total || r.value < 0 ? '' : '+') + fmt(r.value)}${r.note ? '\n' + r.note : ''}`)}/>`; }).join(''));
}

export function heatmap(w, grid, rowNames, colNames, { fmt, label = '', color = 'var(--ramp)', tipFor } = {}) {
  const lw = 42, top = 22, H = 30, cw = (w - lw) / colNames.length, max = Math.max(...grid.flat(), 1e-9), step = Math.ceil(34 / cw);
  return svg(w, top + H * grid.length, label, colNames.map((c, j) => j % step ? '' : `<text x="${f1(lw + (j + .5) * cw)}" y="14" text-anchor="middle">${c}</text>`).join('') + grid.map((r, i) => `<text class="lab" x="0" y="${top + i * H + 19}">${rowNames[i]}</text>` + r.map((v, j) => `<rect class="cellr" x="${f1(lw + j * cw + 1)}" y="${top + i * H + 1}" width="${f1(cw - 2)}" height="${H - 2}" rx="2" fill="${v ? `rgba(${color},${(.07 + .93 * v / max).toFixed(3)})` : 'var(--mid)'}" ${tip(tipFor ? tipFor(i, j, v) : fmt(v))}/>`).join('')).join(''));
}

// One strip of days per month, coloured by distance from plan.
export function year(w, months, cells, { label = '' } = {}) {
  const lw = Math.max(40, ...months.map(m => measure(m) + 10)), cw = (w - lw) / 31, H = Math.max(15, Math.min(25, cw)), top = 20;
  let out = ''; for (const d of [1, 5, 10, 15, 20, 25, 30]) out += `<text x="${f1(lw + (d - .5) * cw)}" y="13" text-anchor="middle">${d}</text>`;
  months.forEach((m, i) => { out += `<text class="lab" x="0" y="${f1(top + i * H + H / 2 + 4)}">${m}</text>`; });
  for (const c of cells) out += `<rect class="cellr" x="${f1(lw + (c.day - 1) * cw + 1)}" y="${f1(top + c.row * H + 1)}" width="${f1(cw - 2)}" height="${f1(H - 2)}" rx="2" fill="${c.fill}" opacity="${c.dim ? .22 : 1}" data-day="${c.d}" ${tip(c.tip)}/>${c.mark && !c.dim ? `<circle cx="${f1(lw + (c.day - .5) * cw)}" cy="${f1(top + c.row * H + H / 2)}" r="2.2" fill="var(--ink)" stroke="var(--bg)" stroke-width="1" pointer-events="none"/>` : ''}`;
  return svg(w, top + H * months.length, label, out);
}

export function scatter(w, pts, { xf, yf, xl, yl, label = '', named, height = 400 } = {}) {
  const left = 52, bot = 44, top = 22, right = 14, mx = Math.max(...pts.map(p => p.x)), my = Math.max(...pts.map(p => p.y)), sx = nice(mx, 6), sy = nice(my), MX = Math.ceil(mx / sx) * sx, MY = Math.ceil(my / sy) * sy, X = v => left + v / MX * (w - left - right), Y = v => top + (height - top - bot) * (1 - v / MY);
  let g = ''; for (let v = 0; v <= MY + 1e-9; v += sy) g += `<line x1="${left}" x2="${w - right}" y1="${f1(Y(v))}" y2="${f1(Y(v))}" stroke="var(${v ? '--grid' : '--axis'})"/><text x="${left - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${esc(yf(v))}</text>`;
  for (let v = 0; v <= MX + 1e-9; v += sx) g += `<text x="${f1(X(v))}" y="${height - bot + 18}" text-anchor="middle">${esc(xf(v))}</text>`;
  g += `<text x="0" y="11">${esc(yl)}</text><text x="${w - right}" y="${height - 6}" text-anchor="end">${esc(xl)}</text>`;
  const used = pts.map(p => [X(p.x) - 7, Y(p.y) - 7, X(p.x) + 7, Y(p.y) + 7]);
  const dots = [...pts].sort((a, b) => b.y - a.y).map(p => { const x = X(p.x), y = Y(p.y); let t = ''; if (named(p)) { const tw = measure(p.name), end = x + 12 + tw > w; const bx = end ? x - 12 - tw : x + 11; const box = [bx, y - 9, bx + tw, y + 9]; if (bx > left && !used.some(u => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1])) { used.push(box); t = `<text class="lab" x="${f1(end ? x - 11 : x + 11)}" y="${f1(y + 4)}" text-anchor="${end ? 'end' : 'start'}">${esc(p.name)}</text>`; } }
    return `<circle cx="${f1(x)}" cy="${f1(y)}" r="6" fill="${p.color || 'var(--sales)'}" stroke="var(--bg)" stroke-width="2"/>${t}<circle class="hit" cx="${f1(x)}" cy="${f1(y)}" r="13" data-p="${p.p}" ${tip(p.tip)}/>`; }).join('');
  return svg(w, height, label, g + dots);
}
