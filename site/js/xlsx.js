// Reads and writes .xlsx files without a library. An .xlsx file is a zip archive of XML files.
const enc = new TextEncoder(), dec = new TextDecoder();
const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const unxml = s => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) => n ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n.toLowerCase()] : String.fromCodePoint(h ? parseInt(h, 16) : +d));
const col = i => { let s = ''; for (i++; i; i = (i - 1) / 26 | 0) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const serial = iso => Date.parse(iso) / 864e5 + 25569;
export const fromSerial = n => new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10);
export class FileProblem extends Error {}

async function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const raw = enc.encode(text), data = await pump(raw, new CompressionStream('deflate-raw')), n = enc.encode(name), h = new DataView(new ArrayBuffer(26)), sum = crc(raw);
    h.setUint16(0, 20, true); h.setUint16(2, 0x800, true); h.setUint16(4, 8, true); h.setUint16(8, 0x5C21, true); h.setUint32(10, sum, true); h.setUint32(14, data.length, true); h.setUint32(18, raw.length, true); h.setUint16(22, n.length, true);
    const head = new Uint8Array(h.buffer), c = new Uint8Array(46 + n.length), v = new DataView(c.buffer);
    parts.push(new Uint8Array([80, 75, 3, 4]), head, n, data);
    v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); c.set(head, 6); v.setUint32(42, at, true); c.set(n, 46); dir.push(c); at += 30 + n.length + data.length;
  }
  const size = dir.reduce((a, d) => a + d.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, dir.length, true); e.setUint16(10, dir.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of all) { out.set(p, o); o += p.length; } return out;
}
const MAX = 200e6; // largest unpacked size we accept, so a broken or hostile file cannot fill the memory
function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new FileProblem('This is not an Excel .xlsx file. In Excel, choose Save as and pick “Excel Workbook (.xlsx)”.');
  const files = new Map(); let p = v.getUint32(e + 16, true), total = 0;
  for (let i = v.getUint16(e + 10, true); i--;) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new FileProblem('The Excel file is damaged. Save it again and retry.');
    const nl = v.getUint16(p + 28, true); total += v.getUint32(p + 24, true); if (total > MAX) throw new FileProblem('The Excel file is too large.');
    files.set(dec.decode(b.subarray(p + 46, p + 46 + nl)), { m: v.getUint16(p + 10, true), z: v.getUint32(p + 20, true), n: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) }); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return { has: n => files.has(n), names: [...files.keys()], text: async n => { const f = files.get(n); if (!f) return ''; const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), d = b.subarray(s, s + f.z); return dec.decode(f.m ? await pump(d, capped(f.n)) : d); } };
}
// Stops unpacking once a file grows past the size it declared.
function capped(limit) { const d = new DecompressionStream('deflate-raw'); let n = 0; const t = new TransformStream({ transform(c, k) { n += c.length; n > limit ? k.error(new Error('size')) : k.enqueue(c); } }); d.readable.pipeTo(t.writable).catch(() => {}); return { writable: d.writable, readable: t.readable }; }

// sheets: [{ name, head, rows, widths, types, plain }]; type per column: text, int, eur, num, date. Blank cells are null or ''.
export async function writeXlsx(sheets) {
  const S = { text: 0, int: 2, eur: 3, num: 4, date: 5, wrap: 6, title: 7 };
  const cell = (r, c, v, t) => v === null || v === undefined || v === '' ? '' : t === 'date' ? `<c r="${col(c)}${r}" s="5"><v>${serial(v)}</v></c>` : typeof v === 'number' ? `<c r="${col(c)}${r}" s="${S[t] ?? 0}"><v>${v}</v></c>` : `<c r="${col(c)}${r}" s="${S[t] ?? 0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
  const body = s => {
    const w = s.widths || s.head.map(h => Math.max(11, h.length + 3)), cols = `<cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols>`;
    if (s.plain) return `<worksheet xmlns="${NS}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>${cols}<sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(i + 1, c, v, i ? 'wrap' : 'title')).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const last = `${col(s.head.length - 1)}${s.rows.length + 1}`;
    return `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData><row r="1">${s.head.map((h, c) => `<c r="${col(c)}1" s="1" t="inlineStr"><is><t>${xml(h)}</t></is></c>`).join('')}</row>${s.rows.map((r, i) => `<row r="${i + 2}">${r.map((v, c) => cell(i + 2, c, v, s.types[c])).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
  };
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${NS}"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;€&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1C4AA8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, X + body(s)]),
  ]);
}

// Returns Map(sheet name -> function that reads its rows as arrays). Works with files saved by Excel, LibreOffice and Google Sheets.
export async function readXlsx(bytes) {
  const z = unzip(bytes), attr = (s, k) => { const m = s.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return m ? unxml(m[1] ?? m[2]) : undefined; };
  // Office may prefix every element (x:row); dropping the prefixes keeps the patterns below simple.
  const read = async n => (await z.text(n)).replace(/<(\/?)(?:x|ss|main):/g, '<$1');
  const wb = await read('xl/workbook.xml'); if (!wb) throw new FileProblem('This file is not an Excel workbook, or it is protected with a password.');
  const rels = Object.fromEntries([...(await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s([^>]*)>/g)].map(m => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const text = s => { let t = ''; for (const m of s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) t += unxml(m[1]); return t; };
  const strings = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => text(m[1] || '')), d1904 = /date1904="(1|true)"/.test(wb), out = new Map();
  for (const m of wb.matchAll(/<sheet\s([^>]*)>/g)) {
    const target = rels[attr(m[1], 'r:id') ?? attr(m[1], '[a-z0-9]+:id')]; if (!target) continue;
    out.set(attr(m[1], 'name').trim(), async () => {
      const s = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target), rows = []; let rn = 0;
      for (const r of s.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        rn = +(attr(r[1], 'r') || rn + 1); const row = []; let ci = -1;
        for (const c of (r[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = attr(c[1], 'r'); if (ref) { ci = 0; for (const ch of ref.replace(/\d/g, '')) ci = ci * 26 + ch.charCodeAt(0) - 64; ci--; } else ci++;
          if (!c[2]) continue; const t = attr(c[1], 't'), v = (c[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/) || [])[1];
          row[ci] = t === 'inlineStr' ? text(c[2]) : v === undefined ? null : t === 's' ? strings[+v] : t === 'str' || t === 'e' || t === 'd' ? unxml(v) : t === 'b' ? v === '1' : +v;
        }
        rows.push({ n: rn, v: row });
      }
      return rows;
    });
  }
  return { sheets: out, d1904 };
}
