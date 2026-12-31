// নতুন আবেদন: ধাপে ধাপে (রেফারেন্স স্ক্রিনশট অনুযায়ী)
import * as S from './store.js';
import { state, h, put, toast, busy, send, findTab, findVerifyTab, openCamera, onCameraShot, F, card, footer, repList, openForm, docsCard, addDocFile, fillAddressTo, ADDR_TYPES, goSite, ensureGemini } from './ui.js';
import { readAndExtract, parseDate } from './reader.js';
import { mergeVillages } from './importers.js';
import { pullPerson } from './tab-fix.js';
import { applicantCard } from './applicant.js';
import { startLookup, lookupBox } from './lookup.js';
import { newGeo, geoSync, geoFields, GEO_KEYS, savedPicker } from './geoui.js';

export function blankDraft() {
  const s = state.data.settings;
  return {
    office: s.officeType || 'BIRTHPLACE',
    child: { firstBn: '', lastBn: '', firstEn: '', lastEn: '', dob: '', thChild: '', gender: '', forDeath: false },
    father: { nationality: 'বাংলাদেশী' }, mother: { nationality: 'বাংলাদেশী' }, famId: '',
    relation: 'OTHERS', applicant: {}, phone: s.phone || '', email: s.email || '',
  };
}
const persist = () => S.save('draft', state.d);
const dn = (p) => Object.assign({}, p, p.dob ? { dob: S.normDate(p.dob) } : {});

let addrRun = null;
async function fillAll() {
  applyProps(true);
  await fill(['person', 'parents', 'applicant', 'contact']);
  if (addrRun) await addrRun();
}
async function fill(sections, extra = {}) {
  const s = state.data.settings, d = state.d;
  const app = Object.assign({
    office: d.office, child: Object.assign({}, d.child, { dob: S.normDate(d.child.dob) }),
    father: dn(d.father), mother: dn(d.mother), relation: d.relation,
    applicant: dn(d.applicant), phone: d.phone, email: d.email, declare: !d.noDeclare,
  }, extra);
  const r = await send({ type: 'fillBirth', app, sections, opts: { delay: s.delay, splitName: s.splitName, autoVerify: true } });   // পিতা-মাতা বসানোর পর Verify নিজে চাপা হয়
  state.report = r.report; persist();
  const bad = r.report.filter((x) => !x.ok).length;
  toast(bad ? `${bad}টি ফিল্ড মেলেনি (নিচে দেখুন)` : 'বসানো সম্পন্ন ✔'); state.render();
}

// নতুন ট্যাব/পেজ খুলে ধাপ ১ নিজে সম্পন্ন করা
async function openApplication() {
  const tabId = await goSite('/br/application', /\/br\/application/);
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await new Promise((r) => setTimeout(r, 700));
    const cur = await chrome.tabs.get(tabId);
    if (cur.status !== 'complete' || !/\/br\/application/.test(cur.url || '')) continue;
    try {
      const r = await send({ type: 'openStep1', office: state.d.office });
      if (r.ok) { state.step1 = state.d.office === 'PERMANENT' ? 'স্থায়ী ঠিকানা' : 'জন্মস্থান'; persist(); state.render(); return; }
    } catch (e) { if (/আবেদন ফর্ম লোড হয়নি|ঠিকানা-ধরনের/.test(e.message)) throw e; }
  }
  throw new Error('আবেদন পেজ খোলা যায়নি। bdris.gov.bd-তে লগইন করা আছে কিনা দেখুন');
}

// E-verify পেজ খুলে BRN + জন্ম তারিখ বসানো হয়; Captcha ব্যবহারকারী নিজে দিয়ে Search চাপেন; ফল এই ঘরে আসে
// সংশোধন ট্যাবে থাকা ব্যক্তি/পিতা/মাতার তথ্য (সাইট থেকে আনা বা স্ক্যান/হাতে লেখা) এই ঘরগুলোতে আনা
async function fromFix(role) {
  const fx = state.fx;
  if (!fx.orig && !Object.values(fx.vals || {}).some(Boolean) && state.ping && state.ping.isCorr) { try { await pullPerson(); } catch { /* ignore */ } }
  const v = Object.assign({}, fx.orig || {}, fx.vals || {});
  const d = state.d; let n = 0;
  const set = (o, k, val) => { if (val) { o[k] = String(val); n++; } };
  if (role === 'child') {
    set(d.child, 'firstBn', v.personFirstNameBn); set(d.child, 'lastBn', v.personLastNameBn);
    set(d.child, 'firstEn', up(v.personFirstNameEn)); set(d.child, 'lastEn', up(v.personLastNameEn));
    set(d.child, 'dob', v.personBirthDate || fx.dob); set(d.child, 'gender', v.gender); set(d.child, 'thChild', v.thChild);
  } else if (role === 'applicant') {
    d.applicant = d.applicant || {};
    set(d.applicant, 'name', up([v.personFirstNameEn, v.personLastNameEn].filter(Boolean).join(' '))); set(d.applicant, 'brn', S.digits(fx.brn || '')); set(d.applicant, 'dob', v.personBirthDate || fx.dob);
  } else {
    // পিতা/মাতার ঘরে সংশোধন ফর্মের মূল ব্যক্তির তথ্যই সরাসরি আসে
    const w = role, j = (a, b) => [v[a], v[b]].filter(Boolean).join(' ');
    d[w] = d[w] || {};
    set(d[w], 'brn', S.digits(fx.brn || '')); set(d[w], 'dob', v.personBirthDate || fx.dob);
    set(d[w], 'nameBn', j('personFirstNameBn', 'personLastNameBn')); set(d[w], 'nameEn', up(j('personFirstNameEn', 'personLastNameEn')));
    set(d[w], 'nationality', v.personNationality); set(d[w], 'passport', v.passportNumber);
  }
  if (!n) throw new Error('সংশোধন ট্যাবে এই ব্যক্তির তথ্য নেই — আগে সংশোধন ট্যাবে BRN + জন্ম তারিখ দিয়ে খুঁজুন (বা ঘরে লিখুন)');
  persist(); state.render(); toast(`সংশোধন ট্যাব থেকে ${n}টি তথ্য এসেছে ✔`);
}

// পিতা/মাতার BRN + জন্ম তারিখ থাকলে: Captcha → নাম (বাংলা/ইংরেজি) ও পাসপোর্ট (পেলে) আনে; নইলে সংশোধন ট্যাবের মূল ব্যক্তি থেকে
async function parentLookup(role) {
  const p = state.d[role] || {};
  if (p.brn && p.dob) {
    return startLookup(role, p.brn, p.dob, async (person) => {
      const o = state.d[role] = state.d[role] || {}; let n = 0;
      const put = (k, v) => { if (v) { o[k] = String(v); n++; } };
      put('nameBn', person.nameBn); put('nameEn', up(person.nameEn)); put('passport', person.passport);
      persist(); toast(`✔ ${n}টি তথ্য এসেছে (নাম${person.passport ? ', পাসপোর্ট' : ''})`);
    });
  }
  return fromFix(role);
}
async function verifyFor(role) {
  const t = state.d[role], brn = S.digits(t.brn || '').replace(/\D/g, ''), dob = S.normDate ? S.normDate(t.dob || '') : t.dob;
  if (!/^\d{17}$/.test(brn)) throw new Error('আগে ১৭ ডিজিটের জন্ম নিবন্ধন নম্বর দিন');
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dob || '')) throw new Error('জন্ম তারিখ DD/MM/YYYY আকারে দিন');
  await chrome.storage.local.set({ pendingVerify: { role, brn, dob, ts: Date.now() } });
  const ex = await findVerifyTab();
  if (ex) await chrome.tabs.update(ex.id, { url: 'https://everify.bdris.gov.bd/', active: true });
  else await chrome.tabs.create({ url: 'https://everify.bdris.gov.bd/' });
  toast('E-verify পেজ খুলেছে — BRN ও জন্ম তারিখ বসবে; Captcha দিয়ে Search চাপুন। ফল নিজে এখানে আসবে', 8000);
}
const NAT = (v) => (/bangladesh/i.test(v || '') ? 'বাংলাদেশী' : v || 'বাংলাদেশী');
async function captureVerify() {
  const { data } = await send({ type: 'scrapeVerify' });
  const p = data.parsed;
  if (!p.child.brn && !p.child.nameBn && !p.child.nameEn) throw new Error('এই পেজে ব্যক্তির তথ্য শনাক্ত হয়নি (E-verify ফলাফল পেজ খুলুন)');
  return applyVerify(p);
}
// E-verify-এর ব্যক্তিকে পিতা/মাতা (লিঙ্গ দেখে নিজে) বা আবেদনকারী হিসেবে বসানো। ফেরত: বসানো ভূমিকার নাম
export function applyVerify(p, role) {
  const d = state.d, c = p.child || {};
  state.verify = p;
  role = role || (c.gender === 'MALE' ? 'father' : c.gender === 'FEMALE' ? 'mother' : '');
  if (role === 'father' || role === 'mother') {
    const t = d[role];
    if (c.brn) t.brn = c.brn; if (c.dob) t.dob = c.dob;
    if (c.nameBn) t.nameBn = c.nameBn; if (c.nameEn) t.nameEn = c.nameEn;
    t.nationality = t.nationality || 'বাংলাদেশী';
    persist(); return role === 'father' ? 'পিতা' : 'মাতা';
  }
  if (role === 'child') {
    const sp = (n) => { const x = String(n || '').trim().split(/\s+/).filter(Boolean); return x.length > 1 ? [x.slice(0, -1).join(' '), x[x.length - 1]] : [x[0] || '', '']; };
    [d.child.firstBn, d.child.lastBn] = sp(c.nameBn); [d.child.firstEn, d.child.lastEn] = sp(c.nameEn);
    if (c.dob) d.child.dob = c.dob; if (c.gender) d.child.gender = c.gender;
    for (const w of ['father', 'mother']) {
      if (p[w].nameBn) d[w].nameBn = p[w].nameBn; if (p[w].nameEn) d[w].nameEn = p[w][ 'nameEn'];
      d[w].nationality = NAT(p[w].nationality);
    }
    persist(); return 'আবেদনকারী';
  }
  persist(); return '';
}


// ---------- ফাইল থেকে তথ্য পড়ে পূরণ: ব্যক্তি / পিতা / মাতা — আলাদা আপলোড ঘর ----------
const SLOTS = [
  { role: 'child', title: '১. আবেদনকারী / নিবন্ধনাধীন ব্যক্তির তথ্য', hint: 'জন্ম সনদ, টিকা কার্ড, স্কুল সনদ, NID (প্রাপ্তবয়স্ক হলে) ইত্যাদি। ', own: (p) => /^child\./.test(p.path) || p.path === 'phone' },
  { role: 'father', title: '২. পিতার তথ্য', hint: 'পিতার NID / জন্ম নিবন্ধন। ', own: (p) => /^father\./.test(p.path) },
  { role: 'mother', title: '৩. মাতার তথ্য', hint: 'মাতার NID / জন্ম নিবন্ধন। ', own: (p) => /^mother\./.test(p.path) },
];
const RANK = { father: 0, mother: 1, child: 2 };
const ADDR_FIELDS = [['division', 'বিভাগ'], ['district', 'জেলা'], ['upazila', 'সিটি কর্পোরেশন, ক্যান্টনমেন্ট/উপজেলা'], ['union', 'পৌরসভা/ইউনিয়ন'], ['ward', 'ওয়ার্ড'], ['postOfcBn', 'ডাকঘর (বাংলায়)'], ['postOfcEn', 'ডাকঘর (ইংরেজি)'], ['villageBn', 'গ্রাম/পাড়া/মহল্লা (বাংলায়)'], ['villageEn', 'গ্রাম/পাড়া/মহল্লা (ইংরেজি)'], ['houseBn', 'বাসা ও সড়ক (নাম, নম্বর) (বাংলায়)'], ['houseEn', 'বাসা ও সড়ক (নাম, নম্বর) (ইংরেজি)']];
const ADDR_ALL = [...ADDR_FIELDS, ['postCode', 'পোস্টকোড']];   // পোস্টকোড ঘর দেখানো হয় না; ফাইল থেকে এলে ডাকঘরের সাথে জুড়ে যায়
const splitName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? [p.slice(0, -1).join(' '), p[p.length - 1]] : [p[0] || '', '']; };
const up = (x) => String(x || '').toUpperCase();
const rdState = () => (state.rd = state.rd || { items: [], props: [], addDocs: true });
const docTypeFor = (role, name) => {
  const g = S.guessDocType(name);
  if (role === 'father') return g === 'parentBrn' ? g : 'fatherNid';
  if (role === 'mother') return g === 'parentBrn' ? g : 'motherNid';
  return g === 'fatherNid' || g === 'motherNid' ? 'other' : g;
};

function buildProps() {
  const rd = rdState(), props = [], seen = new Set();
  let cur = {};
  const add = (path, label, value, o) => {
    if (value == null || value === '' || seen.has(path)) return;
    seen.add(path); props.push(Object.assign({ path, label, value: String(value), on: true }, o || {}));
  };
  // প্রতিটি ঘরের ফাইল শুধু নিজের ঘরের ফিল্ডে: ব্যক্তি → ব্যক্তি, পিতা → পিতা, মাতা → মাতা। আগের ফাইল আগে অগ্রাধিকার পায়
  for (const it of rd.items.filter((i) => i.ex)) {
    const e = it.ex; cur = it;
    if (it.role === 'child') {
      const [fb, lb] = splitName(e.nameBn), [fe, le] = splitName(up(e.nameEn));
      add('child.firstBn', 'নামের প্রথম অংশ (বাংলা)', fb); add('child.lastBn', 'নামের শেষ অংশ (বাংলা)', lb);
      add('child.firstEn', 'নামের প্রথম অংশ (ইংরেজি)', fe); add('child.lastEn', 'নামের শেষ অংশ (ইংরেজি)', le);
      add('child.dob', 'জন্ম তারিখ', e.dob ? parseDate(e.dob) : '');
      add('child.gender', 'লিঙ্গ', e.gender, { sel: [['MALE', 'পুরুষ'], ['FEMALE', 'মহিলা'], ['THIRD_GENDER', 'তৃতীয় লিঙ্গ']] });
      add('child.thChild', 'কততম সন্তান', e.thChild); add('child.nid', 'NID/অন্য নম্বর', e.nid);
      add('phone', 'মোবাইল নম্বর', e.phone);
      const a = e.address || {};
      for (const [k, lab] of ADDR_ALL) add('addr.' + k, lab, k === 'upazila' ? a.upazila || a.cityCorp : a[k]);
    } else {
      const w = it.role, L = w === 'father' ? 'পিতার' : 'মাতার';
      add(`${w}.nameBn`, L + ' নাম (বাংলা)', e.nameBn); add(`${w}.nameEn`, L + ' নাম (ইংরেজি)', up(e.nameEn));
      add(`${w}.brn`, L + ' জন্ম নিবন্ধন নং', e.brn); add(`${w}.dob`, L + ' জন্ম তারিখ', e.dob ? parseDate(e.dob) : '');
    }
  }
  rd.props = props;
}

async function readFiles(files, role, cb) {
  const rd = rdState(), cfg = state.data.settings;
  let seq = 0;
  for (const f of files) {
    const it = { name: f.name, role, status: 'পড়া হচ্ছে…', ex: null };
    rd.items.push(it); state.render();
    try {
      const r = await readAndExtract(f, { cfg, onStatus: (m) => { it.status = m; if (cb) cb('⏳ ' + m); state.render(); } });
      it.ex = r.ex; it.lowConf = !!r.lowConf; it.status = '✔ ' + r.note;
      buildProps();
      const n = applyProps();
      if (n) { it.status += ` — ${n}টি তথ্য নিচের ফিল্ডে বসেছে${it.lowConf ? ' (অফলাইন OCR: একবার মিলিয়ে নিন)' : ''}`; toast(`${n}টি তথ্য ফিল্ডে বসেছে ✔${it.lowConf ? ' (অফলাইন OCR — মিলিয়ে নিন)' : ''}`, 6000); }
      else if (it.lowConf) { it.status += ' — ফিল্ডে বসানো হয়নি; নিচে যাচাই করে সঠিকগুলোর টিক দিন'; toast('অফলাইন OCR: তথ্য নিচে দেখানো হয়েছে, যাচাই করে টিক দিন', 6000); }
      state.render();
      if (rd.addDocs && !/\.(xlsx|docx|csv|txt|tsv)$/i.test(f.name)) await addDocFile(f, docTypeFor(role, f.name), seq++ * 10);
    } catch (e) { it.status = '✕ ' + e.message; it.err = true; }
    if (cb) cb((it.err ? '' : '') + it.status);
    buildProps(); state.render();
  }
}

// ফিল্ডে নিজে বসায়: ফাঁকা বা আগে ফাইল থেকে বসানো ঘর হালনাগাদ হয়; আপনার হাতে লেখা মান মুছে না
function applyProps(force) {
  const rd = rdState(), d = state.d; let n = 0;
  rd.applied = rd.applied || {};
  for (const p of rd.props) {
    if (!p.on || p.value === '') continue;
    const cur = S.getPath(d, p.path);
    if (force || cur == null || cur === '' || cur === rd.applied[p.path] || (p.path === 'phone' && cur === state.data.settings.phone)) { S.setPath(d, p.path, p.value); rd.applied[p.path] = p.value; n++; }
  }
  persist(); return n;
}

// অফলাইন OCR (কম নির্ভরযোগ্য) ফল ফিল্ডে নিজে বসে না: যাচাই করে একবারে বসান
function reviewBox(role) {
  const rd = rdState();
  const ps = rd.props.filter((p) => !p.on && p.value !== '' && (role === 'child' ? /^(child\.|phone$|addr\.)/.test(p.path) : p.path.startsWith(role + '.')));
  if (!ps.length) return null;
  return h('div', { class: 'vbox' }, h('div', { class: 'mu' }, 'অফলাইন OCR-এর তথ্য ভুল থাকতে পারে — ঠিক করে "ফিল্ডে বসান" চাপুন:'),
    h('div', { class: 'grid' }, ps.map((p) => F(p, p.label, 'value', p.sel ? { tag: 'select', options: [['', '--'], ...p.sel] } : {}))),
    h('button', { class: 'sec', onclick: () => { ps.forEach((p) => { p.on = true; }); applyProps(true); toast('ফিল্ডে বসানো হয়েছে'); state.render(); } }, '✔ এগুলো ফিল্ডে বসান'));
}

// ধাপ ৩: ঠিকানা — আবেদনকারীর ফাইল থেকে আসা ঠিকানা (সম্পাদনযোগ্য), ফর্মে বসানো ও ঠিকানা ট্যাবে যোগ
function addrCard() {
  const d = state.d, cfg = state.data.settings, n = S.norm;
  d.addr = d.addr || {};
  const a = d.addr; S.mergePost(a);
  const hit = state.data.villages.find((v) => (a.villageBn && n(v.villageBn) === n(a.villageBn)) || (a.villageEn && n(v.villageEn) === n(a.villageEn)));
  d.addrOpt = d.addrOpt || { t: (cfg.targets && cfg.targets.length ? cfg.targets.filter((k) => ['birth', 'perm', 'prsnt'].includes(k)) : ['birth']), sameBP: false, samePP: false };
  const ao = d.addrOpt;
  const TG = [['birth', 'জন্মস্থান']];
  // সাইটের "একই ঠিকানা" টিকবক্স: উৎস ঠিকানা আগে বসে, শেষে টিকবক্স চাপা হয় (সাইট ঠিকানা বদলালে টিক তুলে দেয়, তাই শেষে)
  const runFill = addrRun = async () => {
    if ((!ao.t.length && !ao.sameBP && !ao.samePP) || !Object.values(a).some(Boolean)) return;
    const keys = new Set(ao.t);
    if (ao.sameBP) { keys.add('birth'); keys.delete('perm'); }
    if (ao.samePP) { if (!ao.sameBP) keys.add('perm'); keys.delete('prsnt'); }
    await fillAddressTo([...keys], village());
    const ids = []; if (ao.sameBP) ids.push('copyBirthPlaceToPermAddr'); if (ao.samePP) ids.push('copyPermAddrToPrsntAddr');
    if (ids.length) {
      const r = await send({ type: 'copyAddr', ids });
      const bad = (r.report || []).filter((y) => !y.ok);
      state.report = (state.report || []).concat((r.report || []).map((y) => ({ k: y.k, ok: y.ok, msg: y.msg })));
      toast(bad.length ? 'সাইটের "একই ঠিকানা" টিকবক্স: ' + bad[0].msg : '✔ "একই ঠিকানা" টিক হয়েছে', 4000);
      state.render();
    }
  };
  // ফাইলের ঠিকানার ফাঁকা অংশ ঠিকানা ট্যাবের মিলে যাওয়া গ্রাম, তারপর ডিফল্ট এলাকা থেকে পূরণ হয়
  const village = () => {
    const own = {}; for (const [k] of ADDR_ALL) if (a[k]) own[k] = String(a[k]); if (a.country) own.country = a.country;
    return S.resolveVillage(Object.assign({}, hit || {}, own), cfg.area);
  };
  const hasAny = Object.values(a).some(Boolean);
  state.geo = state.geo || newGeo();
  geoSync(state.geo, a, 'birth');
  const cb = (lab, on, fn, cls = 'chk') => h('label', { class: cls }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => { fn(e.target.checked); persist(); state.render(); } }), ' ' + lab);
  return card('ধাপ ৩: ঠিকানা',
    h('div', { class: 'types' }, TG.map(([k, t]) => cb(t, ao.t.includes(k), (v) => { ao.t = ao.t.filter((x) => x !== k); if (v) ao.t.push(k); }))),
    h('div', { class: 'tgcol' },
      cb('জন্মস্থান ও স্থায়ী ঠিকানা একই', ao.sameBP, (v) => { ao.sameBP = v; send({ type: 'copyAddr', ids: ['copyBirthPlaceToPermAddr'], off: !v }).catch(() => {}); }, 'chk sub'),
      cb('স্থায়ী ও বর্তমান ঠিকানা একই', ao.samePP, (v) => { ao.samePP = v; send({ type: 'copyAddr', ids: ['copyPermAddrToPrsntAddr'], off: !v }).catch(() => {}); }, 'chk sub')),
    h('div', { class: 'grid' },
      savedPicker(a, state.geo, persist),
      geoFields(state.geo, a, persist),
      ADDR_FIELDS.filter(([k]) => !GEO_KEYS.includes(k)).map(([k, lab]) => F(a, lab, k, { wide: /^(houseBn|houseEn)$/.test(k) }))),
    hit ? h('div', { class: 'mu' }, `✓ ঠিকানা ট্যাবের তালিকায় আছে: ${hit.villageBn || hit.villageEn}`) : (hasAny ? h('div', { class: 'mu' }, 'এই গ্রাম ঠিকানা ট্যাবের তালিকায় নেই।') : null),
    h('div', { class: 'row2' },
      h('button', { onclick: (e) => busy(e.target, runFill) }, '▶ ঠিকানা ফর্মে বসান'),
      h('button', { class: 'sec', onclick: async () => {
        if (!(a.villageBn || a.villageEn)) return toast('গ্রামের নাম নেই');
        const v = { id: S.uid() }; for (const [k] of ADDR_ALL) v[k] = String(a[k] || '');
        const m = mergeVillages(state.data.villages, [v]); state.data.villages = m.list; await S.save('villages', m.list);
        toast(m.added ? 'ঠিকানা ট্যাবে যোগ হয়েছে ✔' : 'ঠিকানা ট্যাবের গ্রাম হালনাগাদ হয়েছে ✔'); state.render(); } }, '+ ঠিকানা ট্যাবে যোগ করুন')),
    h('div', { class: 'row' }, h('button', { class: 'dan sm', onclick: () => { for (const k of Object.keys(a)) delete a[k]; persist(); state.render(); toast('ঠিকানার ঘর খালি করা হয়েছে', 2500); } }, '⟲ খালি')),
    null);
}

const camMsg = {};
onCameraShot(['applicant', 'father', 'mother'], (f, role) => { if (state.tab !== 'new') { state.tab = 'new'; try { localStorage.setItem('tab', 'new'); } catch {} state.render(); } camMsg[role] = '📷 ছবি পাওয়া গেছে — স্ক্যান চলছে…'; state.render(); readFiles([f], role, (m) => { camMsg[role] = m; state.render(); }); });
function slotCard(sl) {
  const rd = rdState();
  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*,.pdf,.xlsx,.xls,.docx,.doc,.csv,.txt' });
  pick.onchange = () => { const fs = [...pick.files]; pick.value = ''; readFiles(fs, sl.role); };
  const mine = rd.items.map((it, i) => [it, i]).filter(([it]) => it.role === sl.role);
  const items = mine.map(([it, i]) => h('div', { class: 'doc' }, h('div', { class: 'di' },
    h('div', { class: 'm' }, it.name), h('div', { class: it.err ? 'mu bad' : 'mu' }, it.status)),
    h('button', { class: 'dan sm', onclick: () => { rd.items.splice(i, 1); buildProps(); state.render(); } }, '✕')));
  const c = card(sl.title,
    sl.hint ? h('div', { class: 'mu' }, sl.hint) : null,
    h('div', { class: 'split' }, h('button', { class: 'main', onclick: async () => {
      const g = await ensureGemini();
      if (g === 'granted') return toast('AI-এর অনুমতি দেওয়া হয়েছে ✔ এবার আবার "ফাইল বাছুন" চাপুন', 6000);
      if (g === 'denied') toast('অনুমতি না দিলে ছবি/স্ক্যান PDF পড়া যাবে না; Excel/Word পড়া যাবে', 6000);
      pick.click(); } }, '↑ ফাইল বাছুন ও পড়ুন'),
      h('button', { class: 'sec cam', title: 'ক্যামেরা দিয়ে ছবি তুলুন', onclick: (e) => busy(e.target, () => openCamera(sl.role)) }, '📷')),
    camMsg[sl.role] ? h('div', { class: 'vbox' }, h('div', { class: /^✕/.test(camMsg[sl.role]) ? 'mu bad' : 'mu' }, camMsg[sl.role])) : null,
    items,
    reviewBox(sl.role),
    pick);
  c.dataset.role = sl.role;
  return c;
}

function readSlots() {
  const rd = rdState();
  return [
    ...SLOTS.map(slotCard),
    card(null,
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: rd.addDocs, onchange: (e) => { rd.addDocs = e.target.checked; } }), 'ছবি/PDF ডকুমেন্ট তালিকাতেও যোগ করুন (আপলোডের জন্য)'),
      rd.props.length ? h('div', { class: 'row2' },
        h('button', { class: 'sec', onclick: () => { toast(applyProps(true) + 'টি তথ্য ফিল্ডে আবার বসানো হয়েছে'); state.render(); } }, '↻ ফিল্ডে আবার বসান'),
        h('button', { onclick: (e) => busy(e.target, async () => { applyProps(true); await fill(['person', 'parents', 'contact']); }) }, '▶ সাইটের ফর্মে বসান')) : null,
      rd.items.length ? h('button', { class: 'dan sm', onclick: () => { rd.items = []; rd.props = []; rd.applied = {}; state.render(); } }, 'সব তালিকা খালি করুন') : null),
  ];
}

export function viewNew(v) {
  const d = state.d, s = state.data.settings;
  const fam = h('select', {}, h('option', { value: '' }, '— সংরক্ষিত পিতা-মাতা —'), state.data.families.map((x) => h('option', { value: x.id }, x.label || 'নামহীন')));
  fam.value = d.famId || '';
  fam.onchange = () => {
    const x = state.data.families.find((y) => y.id === fam.value);
    d.famId = fam.value;
    if (x) { d.father = Object.assign({ nationality: 'বাংলাদেশী' }, x.father); d.mother = Object.assign({ nationality: 'বাংলাদেশী' }, x.mother); persist(); state.render(); }
  };
  const radio = (val, label) => h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'office', checked: d.office === val, onchange: () => { d.office = val; persist(); } }), label);
  const vf = state.verify;

  put(v,
    ...readSlots(),
    card('ধাপ ১: আবেদন ফর্ম খুলুন',
      h('div', { class: 'mu' }, 'কোন ঠিকানায় আবেদন করবেন?'),
      h('div', { class: 'row' }, radio('BIRTHPLACE', 'জন্মস্থান'), radio('PERMANENT', 'স্থায়ী ঠিকানা')),
      h('button', { class: 'full', onclick: (e) => busy(e.target, openApplication) }, '📄 নতুন আবেদন ফর্ম খুলুন'),
      state.step1 ? h('div', { class: 'okmsg' }, `✓ '${state.step1}' বাছাই করে পরবর্তী ধাপে যাওয়া হয়েছে ✓ এখন ব্যক্তির তথ্য বসান`) : null),

    card('ধাপ ২: নিবন্ধনাধীন ব্যক্তির পরিচিতি',
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!d.child.forDeath, onchange: (e) => { d.child.forDeath = e.target.checked; persist(); } }), ' মৃত্যু নিবন্ধনের জন্য জন্ম নিবন্ধন আবেদন করা হচ্ছে (ব্যক্তি মৃত — সরকারি ফি কাটবে না)'),
      h('div', { class: 'grid' },
        F(d, 'নামের প্রথম অংশ (বাংলা)', 'child.firstBn'), F(d, 'নামের শেষ অংশ (বাংলা)', 'child.lastBn'),
        F(d, 'নামের প্রথম অংশ (ইংরেজি)', 'child.firstEn'), F(d, 'নামের শেষ অংশ (ইংরেজি)', 'child.lastEn'),
        F(d, 'জন্ম তারিখ', 'child.dob', { ph: 'DD/MM/YYYY' }),
        F(d, 'পিতা-মাতার কততম সন্তান', 'child.thChild', { tag: 'select', options: [['', '-- বাছুন --'], ...Array.from({ length: 11 }, (_, i) => [String(i + 1), String(i + 1)])] }),
        F(d, 'লিঙ্গ', 'child.gender', { tag: 'select', wide: true, options: [['', '-- বাছুন --'], ['MALE', 'পুরুষ'], ['FEMALE', 'মহিলা'], ['THIRD_GENDER', 'তৃতীয় লিঙ্গ']] })),
      h('button', { class: 'full', onclick: (e) => busy(e.target, () => fill(['person'])) }, '▶ ব্যক্তির তথ্য বসান'),
      h('div', { class: 'row2' },
        h('button', { class: 'sec', onclick: (e) => busy(e.target, () => fromFix('child')) }, '🔎 E-verify তথ্য'),
        h('button', { class: 'dan', onclick: () => { d.child = blankDraft().child; persist(); state.render(); } }, '⟲ খালি'))),

    addrCard(),

    card('ধাপ ৪: পিতা-মাতার তথ্য',
      h('div', { class: 'row' }, fam,
        h('button', { class: 'sec sm', onclick: async () => {
          const r = await openForm('পিতা-মাতা সংরক্ষণ', [{ k: 'label', label: 'লেবেল (যেমন: পরিবারের নাম)', wide: true }], { label: [d.father.nameBn, d.mother.nameBn].filter(Boolean).join(' ও ') });
          if (!r) return;
          const x = { id: S.uid(), label: r.label || 'পরিবার', father: dn(d.father), mother: dn(d.mother) };
          state.data.families.push(x); d.famId = x.id; await S.save('families', state.data.families); persist(); state.render(); } }, 'সংরক্ষণ'),
        h('button', { class: 'dan sm', onclick: async () => { if (!d.famId) return; state.data.families = state.data.families.filter((y) => y.id !== d.famId); d.famId = ''; await S.save('families', state.data.families); state.render(); } }, '✕')),
      h('h4', {}, 'পিতার তথ্য'),
      h('div', { class: 'grid' }, F(d, 'জন্ম নিবন্ধন নম্বর', 'father.brn'), F(d, 'জন্ম তারিখ', 'father.dob', { ph: 'DD/MM/YYYY' }),
        F(d, 'নাম (বাংলা)', 'father.nameBn'), F(d, 'নাম (ইংরেজি)', 'father.nameEn'), F(d, 'জাতীয়তা', 'father.nationality'), F(d, 'পাসপোর্ট', 'father.passport')),
      h('button', { class: 'sec full', onclick: (e) => busy(e.target, () => parentLookup('father')) }, '🔎 E-verify তথ্য'),
      lookupBox('father'),
      h('h4', {}, 'মাতার তথ্য'),
      h('div', { class: 'grid' }, F(d, 'জন্ম নিবন্ধন নম্বর', 'mother.brn'), F(d, 'জন্ম তারিখ', 'mother.dob', { ph: 'DD/MM/YYYY' }),
        F(d, 'নাম (বাংলা)', 'mother.nameBn'), F(d, 'নাম (ইংরেজি)', 'mother.nameEn'), F(d, 'জাতীয়তা', 'mother.nationality'), F(d, 'পাসপোর্ট', 'mother.passport')),
      h('button', { class: 'sec full', onclick: (e) => busy(e.target, () => parentLookup('mother')) }, '🔎 E-verify তথ্য'),
      lookupBox('mother'),
      h('button', { class: 'full', onclick: (e) => busy(e.target, () => fill(['parents'])) }, '▶ পিতা-মাতার তথ্য বসান'),
      h('button', { class: 'dan full', onclick: () => { d.father = { nationality: 'বাংলাদেশী' }; d.mother = { nationality: 'বাংলাদেশী' }; d.famId = ''; state.verify = null; persist(); state.render(); } }, '⟲ খালি')),

    applicantCard({ id: 'new-app', between: docsCard('ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)', 'new'), title: 'ধাপ ৫: আবেদনকারী ও যোগাযোগ', o: d, save: persist,
      selfName: () => [d.child.firstEn, d.child.lastEn].filter(Boolean).join(' '),
      keys: { relation: 'relation', name: 'applicant.name', brn: 'applicant.brn', dob: 'applicant.dob', phone: 'phone', otp: 'otp', email: 'email' },
      onFillAll: fillAll, onFillContact: () => fill(['contact']), onFill: () => fill(['applicant', 'contact']), onFromMain: () => fromFix('applicant') }),

    state.report.length ? card('ফলাফল', repList(state.report)) : null,
    h('button', { class: 'dan full', onclick: async () => { await S.docsClear('new'); const nd = blankDraft(); for (const k of Object.keys(d)) delete d[k]; Object.assign(d, nd); state.rd = null; state.verify = null; persist(); state.report = []; state.render(); } }, '⟲ সব খালি'),
    footer());
}
