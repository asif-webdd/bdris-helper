// ফাইল থেকে গ্রামের তালিকা: CSV / Excel(.xlsx) / Word(.docx) / PDF
import { digits, norm, villageKey, uid } from './store.js';

// ---------- CSV ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

export function toCSV(rows) {
  const esc = (v) => { v = String(v ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

// ---------- ZIP (xlsx/docx এর জন্য) ----------
export async function unzip(buf) {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('বৈধ ZIP/Office ফাইল নয়');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    files.set(name, async (raw) => {
      const ln = dv.getUint16(off + 26, true), lx = dv.getUint16(off + 28, true);
      const start = off + 30 + ln + lx;
      const data = u8.subarray(start, start + csize);
      if (method === 0) return raw ? data.slice().buffer : dec.decode(data);
      const ds = new DecompressionStream('deflate-raw');
      const out = await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer();
      return raw ? out : dec.decode(out);
    });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}
export const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');

// ---------- XLSX ----------
export async function parseXLSX(buf) {
  const z = await unzip(buf);
  const shared = [];
  if (z.has('xl/sharedStrings.xml')) {
    const d = xml(await z.get('xl/sharedStrings.xml')());
    for (const si of d.getElementsByTagName('si')) {
      shared.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join(''));
    }
  }
  let sheetPath = 'xl/worksheets/sheet1.xml';
  if (z.has('xl/workbook.xml') && z.has('xl/_rels/workbook.xml.rels')) {
    const wb = xml(await z.get('xl/workbook.xml')());
    const rels = xml(await z.get('xl/_rels/workbook.xml.rels')());
    const sh = wb.getElementsByTagName('sheet')[0];
    const rid = sh && (sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    for (const r of rels.getElementsByTagName('Relationship')) {
      if (r.getAttribute('Id') === rid) {
        const t = r.getAttribute('Target').replace(/^\//, '');
        sheetPath = t.startsWith('xl/') ? t : 'xl/' + t;
      }
    }
  }
  if (!z.has(sheetPath)) throw new Error('শীট পাওয়া যায়নি');
  const d = xml(await z.get(sheetPath)());
  const colIdx = (ref) => {
    let n = 0;
    for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  };
  const rows = [];
  for (const row of d.getElementsByTagName('row')) {
    const arr = [];
    for (const c of row.getElementsByTagName('c')) {
      const i = colIdx(c.getAttribute('r') || 'A1');
      const t = c.getAttribute('t');
      let v = '';
      if (t === 's') v = shared[+(c.getElementsByTagName('v')[0]?.textContent || 0)] ?? '';
      else if (t === 'inlineStr') v = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
      else v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      arr[i] = v;
    }
    for (let i = 0; i < arr.length; i++) if (arr[i] === undefined) arr[i] = '';
    rows.push(arr);
  }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

// ---------- DOCX ----------
export async function parseDOCX(buf) {
  const z = await unzip(buf);
  if (!z.has('word/document.xml')) throw new Error('বৈধ .docx নয়');
  const d = xml(await z.get('word/document.xml')());
  const cellText = (tc) =>
    [...tc.getElementsByTagName('w:p')].map((p) => [...p.getElementsByTagName('w:t')].map((t) => t.textContent).join('')).join(' ').trim();
  const tbl = d.getElementsByTagName('w:tbl')[0];
  if (tbl) {
    const rows = [];
    for (const tr of tbl.getElementsByTagName('w:tr')) rows.push([...tr.getElementsByTagName('w:tc')].map(cellText));
    return rows.filter((r) => r.some((x) => x));
  }
  const lines = [...d.getElementsByTagName('w:p')].map((p) => [...p.getElementsByTagName('w:t')].map((t) => t.textContent).join('')).filter(Boolean);
  return lines.map((l) => l.split(/\t|\s*\|\s*|,/).map((x) => x.trim()));
}

// ---------- PDF (সেরা-প্রচেষ্টা) ----------
// হেডার সারির x-অবস্থান ধরে কলামে ভাগ করা হয়; স্ক্যান করা (ছবির) PDF-এ কাজ করে না
export async function parsePDF(buf) {
  const pdfjs = await import('../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const lines = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    const byY = new Map();
    for (const it of tc.items) {
      if (!it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 4);
      if (!byY.has(y)) byY.set(y, []);
      byY.get(y).push({ x: it.transform[4], w: it.width || it.str.length * 5, s: it.str });
    }
    [...byY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => {
      items.sort((a, b) => a.x - b.x);
      const cells = [];
      for (const it of items) {
        const last = cells[cells.length - 1];
        if (last && it.x - last.end <= 6) { last.s += (it.x - last.end > 1 ? ' ' : '') + it.s; last.end = it.x + it.w; }
        else cells.push({ x: it.x, end: it.x + it.w, s: it.s });
      }
      lines.push(cells);
    });
  }
  const hi = lines.findIndex((l) => l.length >= 3);
  if (hi < 0) return lines.map((l) => l.map((c) => c.s.trim()));
  const xs = lines[hi].map((c) => c.x);
  const rows = [lines[hi].map((c) => c.s.trim())];
  for (const l of lines.slice(hi + 1)) {
    const row = xs.map(() => '');
    for (const c of l) {
      let col = 0;
      for (let i = 0; i < xs.length; i++) if (xs[i] <= c.x + 6) col = i;
      row[col] = (row[col] ? row[col] + ' ' : '') + c.s.trim();
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x));
}

export async function readRows(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt') || name.endsWith('.tsv')) return parseCSV(await file.text());
  const buf = await file.arrayBuffer();
  if (name.endsWith('.xlsx')) return parseXLSX(buf);
  if (name.endsWith('.docx')) return parseDOCX(buf);
  if (name.endsWith('.pdf')) return parsePDF(buf);
  throw new Error('সাপোর্টেড ফাইল: .xlsx, .docx, .csv, .pdf');
}

// ---------- কলাম ম্যাপিং ----------
// ফরম্যাট: ক্রম | গ্রামের নাম (বাংলা) | গ্রামের নাম (ইংরেজি) | ওয়ার্ড নং | ডাকঘর (বাংলা) | ডাকঘর (ইংরেজি)
//          | বাসা ও সড়ক (বাংলা) | বাসা ও সড়ক (ইংরেজি) | বিভাগ | জেলা | উপজেলা | পৌরসভা/ইউনিয়ন
const EN = '(ইংরেজি|english|\\ben\\b|_en|\\(en)';
const COLS = [
  ['serial', /^\s*(ক্রম|ক্র\.?|sl\.?|serial|no\.?)\s*$/i],
  ['houseEn', new RegExp('(বাসা|সড়ক|house|road).*' + EN, 'i')],
  ['houseBn', /(বাসা|সড়ক|house|road)/i],
  ['villageEn', new RegExp('(গ্রাম|village).*' + EN, 'i')],
  ['postOfcEn', new RegExp('(ডাকঘর|post ?office).*' + EN, 'i')],
  ['villageBn', /(গ্রাম|village|পাড়া|মহল্লা)/i],
  ['postOfcBn', /(ডাকঘর|post ?office)/i],
  ['postCode', /(পোস্ট ?কোড|post ?code|postcode)/i],
  ['ward', /(ওয়ার্ড|ward)/i],
  ['division', /(বিভাগ|division)/i],
  ['upazila', /(উপজেলা|upazila|upazilla)/i],
  ['district', /(জেলা|district)/i],
  ['union', /(ইউনিয়ন|union|পৌরসভা)/i],
];

// "আলতাদিঘী-৫৮৪০" → { name: "আলতাদিঘী", code: "5840" }
export function splitPost(s) {
  const t = digits(String(s || '')).trim();
  const m = t.match(/^(.*?)[\s\-–—_,]*(\d{4})\s*$/);
  return m && m[1] ? { name: m[1].trim(), code: m[2] } : { name: t, code: '' };
}

export function rowsToVillages(rows, area = {}) {
  if (!rows.length) return [];
  // হেডার সারি খোঁজা (প্রথম ৫ সারির মধ্যে সর্বোচ্চ ম্যাচ)
  let hi = 0, best = -1, map = null;
  for (let r = 0; r < Math.min(5, rows.length); r++) {
    const m = {};
    rows[r].forEach((cell, i) => {
      const h = String(cell || '');
      for (const [k, re] of COLS) if (!(k in m) && re.test(h)) { m[k] = i; break; }
    });
    const score = Object.keys(m).filter((k) => k !== 'serial').length;
    if (score > best) { best = score; hi = r; map = m; }
  }
  if (!map || !('villageBn' in map || 'villageEn' in map)) throw new Error('হেডারে "গ্রামের নাম" কলাম পাওয়া যায়নি। নমুনা ফাইলের ফরম্যাট ব্যবহার করুন।');
  const out = [];
  for (const row of rows.slice(hi + 1)) {
    const v = { id: uid() };
    for (const [k, i] of Object.entries(map)) if (k !== 'serial') v[k] = String(row[i] ?? '').trim();
    if (!v.villageBn && !v.villageEn) continue;
    if (/example/i.test(v.villageEn) || /^উদাহরণ/.test(v.villageBn)) continue;
    v.ward = digits(v.ward).replace(/\D+/g, '') || digits(v.ward);
    // ডাকঘরের নামের শেষে পোস্টকোড থাকলে আলাদা করা
    const pb = splitPost(v.postOfcBn), pe = splitPost(v.postOfcEn);
    v.postOfcBn = pb.name; v.postOfcEn = pe.name;
    v.postCode = digits(v.postCode) || pb.code || pe.code || '';
    for (const k of ['division', 'district', 'upazila', 'union']) if (!v[k] && area[k]) v[k] = area[k];
    out.push(v);
  }
  return out;
}

// বিদ্যমান তালিকার সাথে মার্জ
export function mergeVillages(existing, incoming) {
  const list = existing.slice();
  const idx = new Map(list.map((v, i) => [villageKey(v), i]));
  let added = 0, updated = 0;
  for (const v of incoming) {
    const k = villageKey(v);
    if (idx.has(k)) { list[idx.get(k)] = Object.assign({}, list[idx.get(k)], v, { id: list[idx.get(k)].id }); updated++; }
    else { idx.set(k, list.length); list.push(v); added++; }
  }
  return { list, added, updated };
}

export const VILLAGE_HEADERS = ['ক্রম', 'গ্রামের নাম (বাংলা)', 'গ্রামের নাম (ইংরেজি)', 'ওয়ার্ড নং', 'ডাকঘর (বাংলা)', 'ডাকঘর (ইংরেজি)', 'বাসা ও সড়ক (বাংলা)', 'বাসা ও সড়ক (ইংরেজি)', 'বিভাগ', 'জেলা', 'উপজেলা', 'পৌরসভা/ইউনিয়ন'];
export const villagesToRows = (vs) => [
  VILLAGE_HEADERS,
  ...vs.map((v, i) => [i + 1, v.villageBn, v.villageEn, v.ward,
    v.postOfcBn ? v.postOfcBn + (v.postCode ? '-' + v.postCode : '') : '',
    v.postOfcEn ? v.postOfcEn + (v.postCode ? '-' + v.postCode : '') : '',
    v.houseBn, v.houseEn, v.division, v.district, v.upazila, v.union].map((x) => x ?? '')),
];
