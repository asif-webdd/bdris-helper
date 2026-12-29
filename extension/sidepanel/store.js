// সংরক্ষণ: সব তথ্য শুধু এই ব্রাউজারের chrome.storage.local-এ থাকে (সার্ভারে যায় না)
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const DEFAULTS = () => ({
  villages: [],
  families: [],
  draft: null,
  settings: {
    area: { division: '', district: '', upazila: '', union: '' },
    officeType: 'BIRTHPLACE',
    delay: 0,
    splitName: true,
    autoVerify: false,
    phone: '',
    email: '',
    targets: ['birth'],
    reasons: ['ভুল লিপিবদ্ধ করা হয়েছিল'],
    geminiKey: '',
    geminiModel: 'gemini-flash-latest',
    claudeKey: '',
    claudeModel: 'claude-sonnet-5-5',
    openaiKey: '',
    openaiModel: 'gpt-4o',
    ocrMode: 'auto',
    theme: 'light',
    aiConsent: false,
  },
});

export async function load() {
  const d = DEFAULTS();
  const s = await chrome.storage.local.get(Object.keys(d));
  const st = s.settings || {};
  if (/^gemini-(1\.|2\.)/.test(st.geminiModel || '')) st.geminiModel = d.settings.geminiModel;   // বন্ধ হওয়া পুরনো মডেল
  if (st.theme === 'auto' && !st.themeV2) { st.theme = 'light'; st.themeV2 = true; }              // ডিফল্ট সাদা
  return {
    villages: s.villages || d.villages,
    families: s.families || d.families,
    draft: s.draft || d.draft,
    settings: Object.assign(d.settings, st, {
      area: Object.assign(d.settings.area, (s.settings || {}).area || {}),
    }),
  };
}
export const save = (key, value) => chrome.storage.local.set({ [key]: value });

const BN = '০১২৩৪৫৬৭৮৯';
export const digits = (s) => String(s ?? '').replace(/[০-৯]/g, (d) => BN.indexOf(d));
export const norm = (s) =>
  digits(s).replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// তারিখ → DD/MM/YYYY
export function normDate(s) {
  const t = digits(s).trim().replace(/[.\-]/g, '/');
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  const y = t.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (y) return `${y[3].padStart(2, '0')}/${y[2].padStart(2, '0')}/${y[1]}`;
  return t;
}

export const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
export function setPath(o, p, v) {
  const ks = p.split('.');
  let a = o;
  ks.slice(0, -1).forEach((k) => { if (a[k] == null || typeof a[k] !== 'object') a[k] = {}; a = a[k]; });
  a[ks[ks.length - 1]] = v;
}

export const villageLabel = (v) =>
  [v.villageBn || v.villageEn, v.ward ? `ওয়ার্ড ${v.ward}` : '', v.union || ''].filter(Boolean).join(' · ');

export const villageKey = (v) =>
  [norm(v.villageBn || v.villageEn), norm(v.ward), norm(v.union), norm(v.upazila), norm(v.houseBn || v.houseEn)].join('|');

// ডিফল্ট এলাকা মিলিয়ে পূর্ণ ঠিকানা
export function resolveVillage(v, area, overrides = {}) {
  if (!v) return null;
  const r = Object.assign({}, v, overrides);
  for (const k of ['division', 'district', 'upazila', 'union']) if (!r[k] && area[k]) r[k] = area[k];
  Object.keys(r).forEach((k) => (r[k] === '' || r[k] == null) && delete r[k]);
  return r;
}

export function download(name, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- ডকুমেন্ট (IndexedDB): ছবি/স্ক্যান ফাইল, শুধু এই ব্রাউজারে ----------
const dbp = () => new Promise((res, rej) => {
  const r = indexedDB.open('bdris-helper', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => {
  const db = await dbp();
  return new Promise((res, rej) => {
    const t = db.transaction('docs', mode), st = t.objectStore('docs');
    const out = fn(st);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  });
};
export const docsAll = (scope) => tx('readonly', (st) => st.getAll()).then((all) => (scope ? all.filter((d) => (d.scope || 'fix') === scope) : all));
export const docsPut = (rec) => tx('readwrite', (st) => st.put(rec));
export const docsDel = (id) => tx('readwrite', (st) => st.delete(id));
export const docsClear = async (scope) => { if (!scope) return tx('readwrite', (st) => st.clear()); for (const d of await docsAll(scope)) await docsDel(d.id); };

export const DOC_TYPES = [
  ['doctorCert', 'চিকিৎসক কর্তৃক প্রত্যায়ন পত্র (বাংলাদেশ মেডিক্যাল এন্ড ডেন্টাল কাউন্সিল কর্তৃক স্বীকৃত এমবিবিএস বা তদূর্ধ্ব ডিগ্রিধারী) বা সরকার কর্তৃক পরিচালিত প্রথমিক শিক্ষা সমাপনী, জুনিয়র স্কুল সার্টিফিকেট এবং শিক্ষা বোর্ড কর্তৃক পরিচালিত মাধ্যমিক স্কুল সার্টিফিকেট'],
  ['addrDecl', 'পিতা / মাতা / পিতামহ / পিতামহীর দ্বারা স্বনামে স্থায়ী ঠিকানা হিসেবে ঘোষিত আবাস স্থলের বিপরীতে হালনাগাদ কর পরিশোধের প্রমানপত্র বা জাতীয় পরিচয়পত্র বা পাসপোর্ট বা জমি/বাড়ি ক্রয়ের দলিল, খাজনা ও কর পরিশোধ রশিদ'],
  ['explanation', 'সংশোধনের ব্যাখ্যা / আবেদনপত্র'], ['birthcert', 'জন্ম সনদ / পূর্ববর্তী নিবন্ধন'], ['hospital', 'হাসপাতাল/ক্লিনিকের জন্ম প্রমাণ'], ['vaccine', 'টিকা / ইপিআই কার্ড'],
  ['fatherNid', 'পিতার NID'], ['motherNid', 'মাতার NID'], ['parentBrn', 'পিতা-মাতার জন্ম নিবন্ধন'],
  ['school', 'স্কুল/মাদ্রাসার সনদ ও প্রত্যয়ন'], ['marriage', 'বিবাহ নিবন্ধন / কাবিননামা'],
  ['death', 'মৃত্যু সনদ / ডাক্তারের প্রত্যয়ন'], ['affidavit', 'হলফনামা / প্রত্যয়ন'], ['other', 'অন্যান্য'],
];
export function guessDocType(name) {
  const n = String(name).toLowerCase();
  if (/explan|ব্যাখ্যা|বিবরণ/.test(n)) return 'explanation';
  const father = /father|pita|পিতা|baba/.test(n), mother = /mother|mata|মাতা|ma\b/.test(n);
  if (/nid|national|এনআইডি|পরিচয়/.test(n)) return mother && !father ? 'motherNid' : 'fatherNid';
  if (/doctor|mbbs|চিকিৎসক|ডাক্তার/.test(n)) return 'doctorCert';
  if (/tax|dolil|দলিল|খাজনা|কর\b|ঠিকানা|address/.test(n)) return 'addrDecl';
  if (/vaccine|vaccin|epi|টিকা/.test(n)) return 'vaccine';
  if (/hospital|clinic|হাসপাতাল|ক্লিনিক/.test(n)) return 'hospital';
  if (/school|ssc|hsc|madrasa|স্কুল|মাদ্রাসা|প্রত্যয়ন/.test(n)) return 'school';
  if (/marriage|kabin|বিবাহ|কাবিন/.test(n)) return 'marriage';
  if (/death|মৃত্যু/.test(n)) return 'death';
  if (/affidavit|hol|হলফ/.test(n)) return 'affidavit';
  if (/parent.*(brn|birth)|পিতা.*জন্ম/.test(n)) return 'parentBrn';
  if (/birth|brn|জন্ম/.test(n)) return 'birthcert';
  return 'other';
}

// ডাকঘর ও পোস্টকোড এক ঘরে ("দুলারহাট-৮৩৪১"): পুরোনো আলাদা postCode থাকলে ডাকঘরের ঘরে জুড়ে দেয়
const BNDIG = '০১২৩৪৫৬৭৮৯';
export const toBnDigits = (x) => String(x).replace(/\d/g, (d) => BNDIG[d]);
export function mergePost(a) {
  if (!a) return a;
  const code = String(a.postCode || '').trim();
  if (code && (a.postOfcBn || a.postOfcEn)) {   // নাম না আসা পর্যন্ত কোড আলাদা থাকে, পরে নাম এলে জুড়ে যায়
    const en = String(code).replace(/[০-৯]/g, (d) => String(BNDIG.indexOf(d)));
    const has = (n) => /[0-9০-৯]{4}\s*$/.test(n);
    const bn = String(a.postOfcBn || '').trim(), e = String(a.postOfcEn || '').trim();
    if (bn && !has(bn)) a.postOfcBn = bn + '-' + toBnDigits(en);
    if (e && !has(e)) a.postOfcEn = e + '-' + en;
    delete a.postCode;
  }
  return a;
}

// সাইটের File Type তালিকা (সংশোধন/আবেদন ফর্মের আপলোড সারি থেকে; নাম হুবহু এক)
export const SITE_TYPES = [["1","পিতার জন্ম নিবন্ধন সনদ"],["2","মাতার জন্ম নিবন্ধন সনদ"],["3","পিতার জাতীয় পরিচয়পত্র"],["4","মাতার জাতীয় পরিচয়পত্র"],["5","ই পি আই কার্ড"],["6","স্থায়ী ঠিকানার প্রমাণ"],["7","বর্তমান ঠিকানার প্রমাণ"],["8","পিতার পাসপোর্টের স্ক্যান করা কপি"],["9","মাতার পাসপোর্টের স্ক্যান করা কপি"],["10","পিতার পাসপোর্ট সাইজের ছবি"],["11","মাতার পাসপোর্ট সাইজের ছবি"],["12","নিবন্ধনাধীন ব্যক্তির পাসপোর্ট সাইজের ছবি"],["13","নিবন্ধনাধীন ব্যক্তির এস এস সি সার্টিফিকেটের স্ক্যান করা কপি"],["14","পিতার মৃত্যুর প্রমাণ"],["15","মাতার মৃত্যুর প্রমাণ"],["16","নিবন্ধনাধীন ব্যাক্তির জাতীয় পরিচয়পত্র"],["44","ইস্যু সম্পর্কিত ফাইল"],["17","প্রাথমিক স্কুল সার্টিফিকেট (পিএসসি)"],["45","অঙ্গীকারনামা"],["46","নিবন্ধকের প্রত্যয়নপত্র"],["47","হাতে লিখা বইয়ের সংশ্লিষ্ট পৃষ্ঠার সত্যায়িত কপি"],["18","জুনিয়র স্কুল সার্টিফিকেট (জেএসসি)"],["48","হাতে লিখা সনদের কপি"],["20","চিকিৎসা প্রতিষ্ঠানের ছাড়পত্র বা চিকিৎসা প্রতিষ্ঠান প্রদত্ত জন্ম সংক্রান্ত সনদের সত্যায়িত কপি বা পূরণকৃ্ত আবেদনপত্রে বার্থ এটেন্ডের এর প্রত্যায়ন বা ইপিআই কার্ডের সত্যায়িত অনুলিপি"],["21","পিতা / মাতা/ পিতামহ / পিতামহীর দ্বারা স্বনামে স্থায়ী ঠিকানা হিসেবে ঘোষিত আবাস স্থলের বিপরীতে হালনাগাদ কর পরিশোধের প্রমানপত্র বা পিতা / মাতা/ পিতামহ / পিতামহীর জাতীয় পরিচয়পত্র বা পাসপোর্ট ঘোষিত স্থায়ী ঠিকানা বা জমি অথবা বাড়ি ক্রয়ের দলিল , খাজনা ও কর পরিশোধ রশিদ। (নদীভাঙ্গন অন্য কোন কারনে স্থায়ী ঠিকানা বিলুপ্ত হলে)"],["22","জন্ম নিবন্ধনাধীন ব্যক্তির পিতার জন্ম নিবন্ধন নম্বরসহ সনদ"],["23","জন্ম নিবন্ধনাধীন ব্যক্তির মাতার জন্ম নিবন্ধন নম্বরসহ সনদ"],["30","চিকিৎসা প্রতিষ্ঠানের ছাড়পত্র বা চিকিৎসা প্রতিষ্ঠান প্রদত্ত জন্ম সংক্রান্ত সনদের সত্যায়িত কপি বা পূরণকৃ্ত আবেদনপত্রে বার্থ এটেন্ডের এর প্রত্যায়ন বা ইপিআই কার্ডের সত্যায়িত অনুলিপি ।"],["40","চিকিৎসক কর্তৃক প্রত্যায়ন পত্র (বাংলাদেশ মেডিক্যাল এন্ড ডেন্টাল কাউন্সিল কর্তৃক স্বীকৃত এমবিবিএস বা তদূর্ধ্ব ডিগ্রিধারী) বা সরকার কর্তৃক পরিচালিত প্রথমিক শিক্ষা সমাপনী, জুনিয়র স্কুল সার্টিফিকেট এবং শিক্ষা বোর্ড কর্তৃক পরিচালিত মাধ্যমিক স্কুল সার্টিফিকেট"]];
export const KIND_TO_SITE = { explanation: '44', birthcert: '48', fatherNid: '3', motherNid: '4', parentBrn: '1', school: '13', death: '14', affidavit: '45', vaccine: '5', hospital: '20', doctorCert: '40', addrDecl: '21', marriage: '44', other: '44' };
// ট্যাব অনুযায়ী ডকুমেন্টের ধরনের তালিকা: new = প্রথম ২টি, fix = সাইটের সব, death = বাকিগুলো
// সাইট থেকে সরাসরি পড়া তালিকা (পেজের attachmentType) থাকলে সেটি, না থাকলে সংরক্ষিত তালিকা
let LIVE_TYPES = null;
export function setLiveTypes(list) { if (Array.isArray(list) && list.length > 5) LIVE_TYPES = list; }
export function docTypesFor(scope) {
  if (scope === 'new') return DOC_TYPES.slice(0, 2);
  return (LIVE_TYPES || SITE_TYPES).map(([id, t]) => ['site:' + id, t]);   // সংশোধনী ও মৃত্যু: সাইটের সব ধরন, একই নাম
}
// পুরোনো ধরন (explanation/fatherNid…) থেকে এই ট্যাবের তালিকার মান
export function typeFor(scope, t) {
  const list = docTypesFor(scope);
  if (list.some(([k]) => k === t)) return t;
  if (scope !== 'new' && KIND_TO_SITE[t]) { const k = 'site:' + KIND_TO_SITE[t]; if (list.some(([x]) => x === k)) return k; }
  return list[0][0];
}
