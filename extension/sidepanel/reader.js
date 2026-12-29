// ফাইল (jpg/png/pdf/xlsx/docx/csv/txt) থেকে তথ্য পড়া → আবেদনের ফিল্ড
// টেক্সটভিত্তিক ফাইল: নিজেই পড়ে (লেবেল → মান)। ছবি/স্ক্যান PDF: Gemini key লাগে (অফলাইন OCR নেই)।
import * as S from './store.js';
import * as OCR from './ocr.js';
import * as Offline from './offline.js';
import { parseCSV, parseXLSX, unzip, xml } from './importers.js';
import { pdfToImages } from './ui.js';

const BN = /[ঀ-৿]/;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const BN_MONTHS = { 'জানুয়ারি': 1, 'ফেব্রুয়ারি': 2, 'মার্চ': 3, 'এপ্রিল': 4, 'মে': 5, 'জুন': 6, 'জুলাই': 7, 'আগস্ট': 8, 'সেপ্টেম্বর': 9, 'অক্টোবর': 10, 'নভেম্বর': 11, 'ডিসেম্বর': 12 };

export function parseDate(s) {
  const t = S.digits(String(s || '')).trim();
  let m = t.match(/(\d{1,2})[\s\-,.]*([A-Za-z]{3,9})[\s\-,.]*(\d{4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return `${m[1].padStart(2, '0')}/${String(MONTHS[m[2].slice(0, 3).toLowerCase()]).padStart(2, '0')}/${m[3]}`;
  m = t.match(/(\d{1,2})\s*([ঀ-৿]+)\s*,?\s*(\d{4})/);
  if (m && BN_MONTHS[m[2]]) return `${m[1].padStart(2, '0')}/${String(BN_MONTHS[m[2]]).padStart(2, '0')}/${m[3]}`;
  m = t.match(/\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}/);
  return m ? S.normDate(m[0]) : '';
}

// ---------- লেবেল শনাক্ত ----------
export function resolveLabel(raw) {
  const l = String(raw || '').trim().replace(/[:：]+$/, '').trim();
  if (!l || l.length > 60) return null;
  let who = 'child';
  if (/পিতা|বাবা|আব্বু|father/i.test(l)) who = 'father';
  else if (/মাতা|(^|[\s(])মা([\s)]|$)|আম্মু|mother/i.test(l)) who = 'mother';
  const T = (f, extra = {}) => Object.assign({ who, f }, extra);
  if (/^(পিতা|মাতা|বাবা|father|mother)$/i.test(l)) return T('name');
  if (/কততম|সন্তান|birth\s*order/i.test(l)) return { who: 'child', f: 'thChild' };
  if (/(জন্ম\s*নিবন্ধন|নিবন্ধন\s*(নম্বর|নং)|birth\s*reg|\bubrn\b|\bbrn\b)/i.test(l)) return T('brn');
  if (/(জন্ম\s*তারিখ|জন্মতারিখ|date\s*of\s*birth|\bdob\b|birth\s*date)/i.test(l)) return T('dob');
  if (/(জাতীয়\s*পরিচয়|এনআইডি|\bnid\b|national\s*id|\bid\s*no\b)/i.test(l)) return T('nid');
  if (/(পাসপোর্ট|passport)/i.test(l)) return T('passport');
  if (/(লিঙ্গ|gender|\bsex\b)/i.test(l)) return { who: 'child', f: 'gender' };
  if (/(জাতীয়তা|nationality)/i.test(l)) return T('nat');
  if (/(মোবাইল|ফোন|phone|mobile)/i.test(l)) return { who: 'applicant', f: 'phone' };
  if (/(পোস্ট\s*কোড|post\s*code|postcode)/i.test(l)) return { who: 'addr', f: 'postCode' };
  if (/(ডাকঘর|post\s*office)/i.test(l)) return { who: 'addr', f: 'postOfc' };
  if (/(ওয়ার্ড|ward)/i.test(l)) return { who: 'addr', f: 'ward' };
  if (/(উপজেলা|upazila|upazilla|সিটি\s*কর্পোরেশন|city\s*corporation|ক্যান্টনমেন্ট|cantonment)/i.test(l)) return { who: 'addr', f: 'upazila' };
  if (/(জেলা|district)/i.test(l)) return { who: 'addr', f: 'district' };
  if (/(বিভাগ|division)/i.test(l)) return { who: 'addr', f: 'division' };
  if (/(ইউনিয়ন|union|পৌরসভা)/i.test(l)) return { who: 'addr', f: 'union' };
  if (/(গ্রাম|village|মহল্লা|পাড়া)/i.test(l)) return { who: 'addr', f: 'village' };
  if (/(বাসা|সড়ক|house|road|holding)/i.test(l)) return { who: 'addr', f: 'house' };
  if (/(নাম|name)/i.test(l)) return T('name', { hint: /ইংরেজি|english/i.test(l) ? 'en' : /বাংলা|bangla|bengali/i.test(l) ? 'bn' : null });
  return null;
}

// ---------- সারি/লাইন থেকে (লেবেল, মান) জোড়া ----------
const LEAD = /^(নিবন্ধিত\s*ব্যক্তির\s*নাম|পিতার\s*নাম|মাতার\s*নাম|জন্ম\s*নিবন্ধন\s*(?:নম্বর|নং)|জন্ম\s*তারিখ|জাতীয়\s*পরিচয়\s*পত্র\s*(?:নম্বর|নং)?|নাম|লিঙ্গ|ওয়ার্ড|ডাকঘর|গ্রাম|ইউনিয়ন|উপজেলা|জেলা|বিভাগ|মোবাইল|পিতা|মাতা|date\s*of\s*birth|father'?s?\s*name|mother'?s?\s*name|name|dob|(?:nid|id)\s*no\.?|father|mother|gender|sex)\s+(\S.*)$/i;
function pairsFromRows(rows, lead) {
  const pairs = [];
  const clean = rows.map((r) => r.map((c) => String(c ?? '').trim()).filter(Boolean)).filter((r) => r.length);
  for (let i = 0; i < clean.length; i++) {
    const r = clean[i];
    // হেডার + ডেটা সারি (টেবিল)
    if (r.length >= 3 && clean[i + 1] && clean[i + 1].length === r.length && r.filter((c) => resolveLabel(c)).length >= Math.ceil(r.length * 0.6) && !clean[i + 1].some((c) => resolveLabel(c))) {
      r.forEach((c, j) => pairs.push([c, clean[i + 1][j]])); i++; continue;
    }
    const got = [];
    for (const c of r) {
      const m = c.match(/^([^:：]{1,60}?)\s*[:：]\s*(.+)$/);
      if (m && resolveLabel(m[1])) got.push([m[1], m[2]]);
    }
    if (got.length) { pairs.push(...got); continue; }
    if (lead && r.length === 1) { const m = r[0].match(LEAD); if (m && resolveLabel(m[1])) { pairs.push([m[1], m[2]]); continue; } }
    if (r.length === 2 && resolveLabel(r[0])) pairs.push([r[0], r[1]]);
    else if (r.length >= 4 && r.length % 2 === 0 && r.every((c, j) => j % 2 === 1 || resolveLabel(c))) for (let j = 0; j < r.length; j += 2) pairs.push([r[j], r[j + 1]]);
  }
  return pairs;
}

const gender = (v) => {
  const t = String(v);
  if (/তৃতীয়|third|hijra|হিজড়া/i.test(t)) return 'THIRD_GENDER';
  if (/মহিলা|নারী|মেয়ে|female|\bf\b/i.test(t)) return 'FEMALE';
  if (/পুরুষ|ছেলে|male|\bm\b/i.test(t)) return 'MALE';
  return '';
};
const num = (v) => S.digits(String(v)).replace(/\D/g, '');

// ---------- জোড়া → কাঠামোবদ্ধ ফলাফল (Gemini-র মতো আকার) ----------
export function pairsToEx(pairs) {
  const ex = { address: {} };
  const pre = { child: '', father: 'father', mother: 'mother' };
  const put = (who, f, v) => {
    const p = pre[who] ?? '';
    const k = p ? p + f[0].toUpperCase() + f.slice(1) : f;
    if (ex[k] == null || ex[k] === '') ex[k] = v;
  };
  for (const [lab, val0] of pairs) {
    const L = resolveLabel(lab); if (!L) continue;
    const val = String(val0 || '').trim(); if (!val) continue;
    if (L.who === 'addr') {
      const a = ex.address;
      const bn = BN.test(val);
      if (L.f === 'village') a[bn ? 'villageBn' : 'villageEn'] = a[bn ? 'villageBn' : 'villageEn'] || val;
      else if (L.f === 'postOfc') {
        const m = val.match(/^(.*?)\s*[-–,]\s*([0-9০-৯]{4})$/);
        const nm = m ? m[1] : val; if (m) a.postCode = a.postCode || num(m[2]);
        a[bn ? 'postOfcBn' : 'postOfcEn'] = a[bn ? 'postOfcBn' : 'postOfcEn'] || nm;
      } else if (L.f === 'house') a[bn ? 'houseBn' : 'houseEn'] = a[bn ? 'houseBn' : 'houseEn'] || val;
      else if (L.f === 'ward') a.ward = a.ward || (num(val) || val);
      else if (L.f === 'postCode') a.postCode = a.postCode || num(val);
      else a[L.f] = a[L.f] || val;
      continue;
    }
    if (L.who === 'applicant') { if (L.f === 'phone') ex.phone = ex.phone || num(val); continue; }
    switch (L.f) {
      case 'name': { const bn = L.hint ? L.hint === 'bn' : BN.test(val); put(L.who, bn ? 'nameBn' : 'nameEn', val); break; }
      case 'dob': { const d = parseDate(val); if (d) put(L.who, 'dob', d); break; }
      case 'brn': { const n = num(val); if (n.length >= 10) put(L.who, 'brn', n); break; }
      case 'nid': { const n = num(val); if (n.length >= 10) put(L.who, 'nid', n); break; }
      case 'gender': { const g = gender(val); if (g) ex.gender = ex.gender || g; break; }
      case 'thChild': { const n = num(val); if (n) ex.thChild = ex.thChild || n; else { const w = ['প্রথম', 'দ্বিতীয়', 'তৃতীয়', 'চতুর্থ', 'পঞ্চম'].findIndex((x) => val.includes(x)); if (w >= 0) ex.thChild = String(w + 1); } break; }
      case 'passport': put(L.who, 'passport', val); break;
      case 'nat': put(L.who, 'nat', val); break;
    }
  }
  if (!Object.keys(ex.address).length) delete ex.address;
  return ex;
}

// ---------- ফাইল থেকে লেখা ----------
async function docxLines(buf) {
  const z = await unzip(buf);
  if (!z.has('word/document.xml')) throw new Error('বৈধ .docx নয়');
  const d = xml(await z.get('word/document.xml')());
  const tx = (n) => [...n.getElementsByTagName('w:t')].map((t) => t.textContent).join('');
  const rows = [];
  const body = d.getElementsByTagName('w:body')[0];
  const walk = (el) => {
    for (const ch of el.children) {
      if (ch.tagName === 'w:p') { const t = tx(ch).trim(); if (t) rows.push([t]); }
      else if (ch.tagName === 'w:tbl') for (const tr of ch.getElementsByTagName('w:tr')) rows.push([...tr.getElementsByTagName('w:tc')].map((tc) => [...tc.getElementsByTagName('w:p')].map(tx).join(' ').trim()));
      else walk(ch);
    }
  };
  walk(body);
  return rows;
}
async function pdfRows(buf) {
  const pdfjs = await import('../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const rows = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    const byY = new Map();
    for (const it of tc.items) { if (!it.str.trim()) continue; const y = Math.round(it.transform[5] / 3); if (!byY.has(y)) byY.set(y, []); byY.get(y).push({ x: it.transform[4], w: it.width || 0, s: it.str }); }
    [...byY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => {
      items.sort((a, b) => a.x - b.x);
      const cells = []; let end = null;
      for (const it of items) {
        if (end !== null && it.x - end <= 14 && cells.length) cells[cells.length - 1] += (it.x - end > 1 ? ' ' : '') + it.s; else cells.push(it.s);
        end = it.x + it.w;
      }
      rows.push(cells);
    });
  }
  return rows;
}

// ফেরত: { kind: 'text'|'image', rows?, text?, blobs? }
export async function readFile(file) {
  const n = file.name.toLowerCase();
  if (/\.(jpe?g|png|webp|bmp)$/.test(n) || /^image\//.test(file.type)) return { kind: 'image', blobs: [file] };
  const buf = async () => file.arrayBuffer();
  let rows;
  if (/\.(csv|tsv|txt)$/.test(n)) { const t = await file.text(); rows = /\.txt$/.test(n) ? t.split(/\r?\n/).map((l) => [l]) : parseCSV(t); }
  else if (/\.xlsx$/.test(n)) rows = await parseXLSX(await buf());
  else if (/\.docx$/.test(n)) {
    const b = await buf(); rows = await docxLines(b);
    // স্ক্যান/ছবি বসানো .docx: লেখা থেকে তথ্য না মিললে ভেতরের ছবিগুলো OCR/AI-তে যায়
    const z = await unzip(b), images = [];
    for (const [name, get] of [...z.entries()].filter(([k]) => /^word\/media\/.+\.(png|jpe?g)$/i.test(k)).sort()) {
      images.push(new Blob([await get(true)], { type: /png$/i.test(name) ? 'image/png' : 'image/jpeg' }));
    }
    return { kind: 'text', rows, text: rows.map((r) => r.join(' | ')).join('\n'), images };
  }
  else if (/\.doc$/.test(n)) throw new Error('পুরনো .doc ফরম্যাট পড়া যায় না — Word-এ "Save as .docx" করে দিন');
  else if (/\.xls$/.test(n)) throw new Error('পুরনো .xls পড়া যায় না — Excel-এ .xlsx হিসেবে সেভ করে দিন');
  else if (/\.pdf$/.test(n)) {
    rows = await pdfRows(await buf());
    if (rows.flat().join('').replace(/\s/g, '').length < 30) return { kind: 'image', blobs: await pdfToImages(file), scanned: true };
    const joined = rows.flat().join(' ');
    // pdf.js বাংলা যুক্তাক্ষর/কার ভেঙে ফেলে (NUL বা ভাঙা বর্ণ) — এ লেখা বিশ্বাসযোগ্য নয়
    return { kind: 'text', rows, text: rows.map((r) => r.join(' | ')).join('\n'), pdf: true, file, bnPdf: BN.test(joined) || /\u0000/.test(joined) };
  } else throw new Error('সাপোর্টেড: jpg, png, pdf, xlsx, docx, csv, txt');
  return { kind: 'text', rows, text: rows.map((r) => r.join(' | ')).join('\n') };
}

// মূল ফাংশন: ফাইল → { ex, via, note }
// অফলাইন OCR-এর আবর্জনা ছাঁকা: ভুল লিপি/অসম্ভব তারিখ/ভুল দৈর্ঘ্যের নম্বর বাদ
export function cleanOcr(ex) {
  const tokOK = (t) => { const k = t.split(' '); const singles = k.filter((x) => x.replace(/[.\-]/g, '').length < 2).length; return !(k.length > 1 && singles / k.length >= 0.3) && !(k.length === 1 && t.length < 3); };
  const bnOnly = (v) => {
    const raw = String(v || ''); if (/[0-9\u09E6-\u09EF]/.test(raw)) return '';
    const t = raw.replace(/[^\u0980-\u09FF\s.\-]/g, ' ').replace(/\s+/g, ' ').trim();
    const L = (raw.match(/[\u0980-\u09FFA-Za-z]/g) || []).length, B = (t.match(/[\u0980-\u09FF]/g) || []).length;
    return t.length >= 3 && t.length <= 60 && B >= 3 && L && B / L >= 0.8 && tokOK(t) ? t : '';
  };
  const enOnly = (v) => { const raw = String(v || '').trim(); const t = raw.replace(/[^A-Za-z.\s'\-]/g, ' ').replace(/\s+/g, ' ').trim(); return t.length >= 3 && t.length <= 60 && t.replace(/[^A-Za-z]/g, '').length / raw.replace(/\s/g, '').length >= 0.9 && /[A-Za-z]{2,}/.test(t) && tokOK(t) ? t.toUpperCase() : ''; };
  const yr = new Date().getFullYear();
  const date = (v) => { const d = v ? parseDate(v) : ''; const y = d ? +d.slice(6) : 0; return y >= 1900 && y <= yr ? d : ''; };
  const len = (v, ok) => { const n = num(v || ''); return ok.includes(n.length) ? n : ''; };
  const o = {};
  const set = (k, v) => { if (v) o[k] = v; };
  for (const k of ['name', 'fatherName', 'motherName']) { set(k + 'Bn', bnOnly(ex[k + 'Bn'])); set(k + 'En', enOnly(ex[k + 'En'])); }
  set('dob', date(ex.dob)); set('fatherDob', date(ex.fatherDob)); set('motherDob', date(ex.motherDob));
  set('brn', len(ex.brn, [17])); set('fatherBrn', len(ex.fatherBrn, [17])); set('motherBrn', len(ex.motherBrn, [17]));
  set('nid', len(ex.nid, [10, 13, 17]));
  if (ex.gender) set('gender', ex.gender);
  if (ex.thChild && /^[1-9]$/.test(String(ex.thChild))) set('thChild', String(ex.thChild));
  const a = ex.address || {}, ad = {};
  if (bnOnly(a.villageBn)) ad.villageBn = bnOnly(a.villageBn);
  if (bnOnly(a.postOfcBn)) ad.postOfcBn = bnOnly(a.postOfcBn);
  if (a.postCode && /^\d{4}$/.test(String(a.postCode))) ad.postCode = String(a.postCode);
  if (Object.keys(ad).length) o.address = ad;
  return o;
}

const countEx = (ex) => Object.keys(ex).filter((k) => k !== 'address').length + Object.keys(ex.address || {}).length;
const mergeEx = (list) => {
  const out = {};
  for (const e of list) for (const [k, v] of Object.entries(e || {})) {
    if (k === 'address') out.address = Object.assign({}, v || {}, out.address || {});
    else if (v != null && v !== '' && (out[k] == null || out[k] === '')) out[k] = v;
  }
  return out;
};
async function aiConsent(cfg) {
  if (cfg.aiConsent) return;
  const names = OCR.activeProviders(cfg).map((p) => p.name).join(' / ');
  if (!confirm(`ছবি/লেখা পড়ার জন্য ফাইলটি ${names}-এর সার্ভারে পাঠানো হবে (আপনার নিজের API key দিয়ে)। নাগরিকের ব্যক্তিগত তথ্য থাকলে এতে আপনার সম্মতি লাগবে।\n\nসম্মতি দিলে আর জিজ্ঞেস করা হবে না (সেটিংসে "শুধু অফলাইন" বেছে বন্ধ রাখা যায়)। এগোবেন?`)) throw new Error('সম্মতি দেওয়া হয়নি');
  cfg.aiConsent = true; await S.save('settings', cfg);
}

// মূল ফাংশন: ফাইল → { ex, via, note }   (cfg = সেটিংস; ocrMode: auto | offline | ai)
export async function readAndExtract(file, { cfg, onStatus } = {}) {
  const mode = cfg.ocrMode || 'auto';
  const provs = OCR.activeProviders(cfg);
  const aiOK = provs.length > 0 && mode !== 'offline';
  const r = await readFile(file);
  if (r.kind === 'text' && r.bnPdf) {
    // বাংলা PDF: লেখা ভাঙা আসে, তাই পাতাগুলো ছবি করে (OCR/AI) পড়া হয়
    if (!aiOK && !(await Offline.available())) throw new Error('এই PDF-এর বাংলা লেখা সরাসরি পড়লে অক্ষর ভেঙে যায় (PDF-এর সীমাবদ্ধতা)। .docx/.xlsx দিন, অথবা AI key / অফলাইন OCR চালু করুন');
    r.kind = 'image'; r.blobs = await pdfToImages(r.file);
  }
  if (r.kind === 'text') {
    const ex = pairsToEx(pairsFromRows(r.rows));
    const found = countEx(ex);
    if (found >= 2) return { ex, via: 'text', note: `${found}টি তথ্য লেখা থেকে পড়া হয়েছে` };
    if (r.images && r.images.length) { r.kind = 'image'; r.blobs = r.images; }
    else if (!aiOK) throw new Error('এই ফাইলে চেনা লেবেল (নাম, জন্ম তারিখ…) পাওয়া যায়নি। AI key দিলে যেকোনো ছাঁদের লেখা পড়া যাবে');
    if (r.kind === 'text') {
      await aiConsent(cfg);
      return { ex: await OCR.extract({ cfg, text: r.text, onStatus }), via: 'ai-text', note: 'AI দিয়ে লেখা বিশ্লেষণ' };
    }
  }

  // ছবি / স্ক্যান PDF
  const steps = mode === 'offline' ? ['offline'] : mode === 'ai' ? ['ai'] : provs.length ? ['ai', 'offline'] : ['offline'];
  const errs = [];
  for (const step of steps) {
    try {
      if (step === 'ai') {
        if (!provs.length) throw new Error('কোনো AI key দেওয়া নেই');
        const miss = await OCR.missingHosts(cfg);
        if (miss.length) throw new Error('AI-এর অনুমতি নেই — সেটিংসে "AI অনুমতি দিন" চাপুন, অথবা "ফাইল বাছুন" বাটনের প্রথম চাপে অনুমতি চাইবে');
        await aiConsent(cfg);
        const quick = steps.includes('offline') && (await Offline.available());
        const list = await Promise.all(r.blobs.slice(0, 4).map((b) => OCR.extract({ cfg, file: b, onStatus, quick })));
        return { ex: mergeEx(list), via: 'ai', note: 'AI দিয়ে ছবি পড়া হয়েছে' };
      }
      if (!(await Offline.available())) throw new Error('অফলাইন OCR ইনস্টল করা নেই (setup-offline-ocr চালান) এবং কোনো AI-ও পাওয়া যায়নি');
      const text = await Offline.recognize(r.blobs.slice(0, 4), onStatus);
      const prs = pairsFromRows(text.split(/\r?\n/).map((l) => [l.trim()]).filter((x) => x[0]), true);
      const raw = pairsToEx(prs);
      const ex = mergeEx(prs.map((pr) => cleanOcr(pairsToEx([pr]))));   // প্রতি লাইন আলাদা ছেঁকে, প্রথম সঠিকটি নেওয়া
      const found = countEx(ex);
      if (found < 2) throw new Error('অফলাইন OCR ছবি থেকে নির্ভরযোগ্য তথ্য পায়নি (ছবি অস্পষ্ট/ছাঁদ অচেনা)। AI key দিলে ভালো পড়বে');
      return { ex, via: 'offline', lowConf: true, dropped: countEx(raw) - found, note: `অফলাইন OCR: ${found}টি তথ্য${countEx(raw) > found ? ` (${countEx(raw) - found}টি আবর্জনা বাদ)` : ''} — ভুল বেশি হয়, যাচাই করে টিক দিন` };
    } catch (e) { errs.push(e.message); }
  }
  throw new Error(errs.join(' | '));
}
