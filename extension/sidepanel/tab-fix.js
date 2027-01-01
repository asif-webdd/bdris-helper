// সংশোধন ও মৃত্যু ট্যাব। এই দুই ফর্মের আসল HTML না দেখে লেবেলের লেখা মিলিয়ে পূরণ করা হয়
import * as S from './store.js';
import { readAndExtract, readFile } from './reader.js';
import { state, h, ico, put, toast, busy, send, findTab, findVerifyTab, openCamera, onCameraShot, F, card, footer, repList, openForm, docsCard, resolveVillage, fillAddressTo, ADDR_TYPES, goSite, ensureGemini, addDocFile, textToImages } from './ui.js';

const L = {
  nameBn: ['নাম.*বাংলা', 'name.*bangla|name.*bn'], nameEn: ['নাম.*ইংরেজি', 'name.*english|name.*en'],
  fatherBn: ['পিতা.*বাংলা', 'পিতার নাম'], fatherEn: ['পিতা.*ইংরেজি', "father.*english|father.*en"],
  motherBn: ['মাতা.*বাংলা', 'মাতার নাম'], motherEn: ['মাতা.*ইংরেজি', 'mother.*english|mother.*en'],
  dob: ['জন্ম\\s*তারিখ', 'date of birth'], dod: ['মৃত্যু.*তারিখ', 'date of death'], gender: ['লিঙ্গ', 'gender|sex'],
  nid: ['জাতীয় পরিচয়|nid'], brn: ['জন্ম\\s*নিবন্ধন\\s*(নম্বর|নং)', 'brn|ubrn'], spouse: ['স্বামী|স্ত্রী|স্ত্রী/স্বামী', 'spouse'],
  subject: ['বিষয়', 'subject'], reason: ['কারণ', 'reason'],
};
const GENDER_TXT = { MALE: 'পুরুষ', FEMALE: 'মহিলা', THIRD_GENDER: 'তৃতীয় লিঙ্গ' };

async function labelFill(items) {
  const r = await send({ type: 'labelFill', items: items.map((i) => ({ k: i.k, labels: L[i.k] || i.labels, value: i.value })), opts: { delay: state.data.settings.delay } });
  return r.report;
}

// ঠিকানা বাছাই (দুই ট্যাবেই): নাম লিখে/ক্লিক করে গ্রাম বাছুন → বসান
import { startLookup, lookupBox } from './lookup.js';
import { applicantCard, contactCard } from './applicant.js';
import { newGeo, geoSync, geoFields, savedPicker } from './geoui.js';

function addrCard(defaultKeys, pickKey) {
  const types = state.data.settings.targets && state.data.settings.targets.length ? state.data.settings.targets : defaultKeys;
  const sel = state[pickKey] || (state[pickKey] = { vid: '', keys: new Set() });
  const q = S.norm(sel.q || '');
  const vs = state.data.villages.filter((x) => !q || S.norm([x.villageBn, x.villageEn, x.union, x.ward].join(' ')).includes(q)).slice(0, 8);
  return card('ঠিকানা (গ্রামের নামে ক্লিক করে বাছুন)',
    h('div', { class: 'types' }, ADDR_TYPES.map(([k, t]) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: sel.keys.has(k), onchange: (e) => { e.target.checked ? sel.keys.add(k) : sel.keys.delete(k); } }), t))),
    h('input', { class: 'search', placeholder: 'গ্রামের নাম খুঁজুন…', value: sel.q || '', oninput: (e) => { sel.q = e.target.value; clearTimeout(addrCard.t); addrCard.t = setTimeout(() => { state.render(); const i = document.querySelector('#view .search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); } }),
    vs.length ? vs.map((x) => h('div', { class: 'acc' + (sel.vid === x.id ? ' sel' : ''), onclick: () => { sel.vid = x.id; state.render(); } },
      h('div', { class: 'ai' }, h('div', { class: 't' }, [x.villageBn, x.villageEn].filter(Boolean).join(' · ')), h('div', { class: 'm' }, [x.ward && 'ওয়ার্ড ' + x.ward, x.union].filter(Boolean).join(', '))), sel.vid === x.id ? h('span', { class: 'chev' }, '✔') : null))
      : h('div', { class: 'mu' }, 'কোনো গ্রাম নেই। ঠিকানা ট্যাবে তালিকা যোগ করুন।'),
    h('button', { class: 'full', onclick: (e) => busy(e.target, async () => {
      const x = state.data.villages.find((y) => y.id === sel.vid);
      if (!x) throw new Error('আগে একটি গ্রাম বাছুন');
      await fillAddressTo(ADDR_TYPES.map(([k]) => k).filter((k) => sel.keys.has(k)), resolveVillage(x)); }) }, '▶ ঠিকানা বসান'));
}

// সাইটের সংশোধন ফর্মে ব্যক্তির বর্তমান ঠিকানা পড়ে ড্রপডাউন-কার্ডে বসানো (যতটুকু পাওয়া যায়); ফর্ম ধীরে ভরলে কয়েকবার দেখে
let fxAddrRun = 0;
async function loadFxAddress(tries = 1) {
  const gs = state.fxGeo; if (!gs) return 0;
  const me = ++fxAddrRun;
  for (let i = 0; i < tries && me === fxAddrRun; i++) {
    try {
      let data = null;
      for (const k of ['birth']) {
        let r = null; try { r = await send({ type: 'readAddress', key: k }); } catch { /* পরেরটি */ }
        if (r && r.data && r.data.division) { data = r.data; if (!gs.keys.size) gs.keys.add(k); break; }
      }
      if (data && data.division) {
        delete data.ids;
        for (const k of Object.keys(gs.a)) delete gs.a[k];
        Object.assign(gs.a, data); gs.g.sig = ''; state.render();
        return Object.keys(data).length;
      }
    } catch { /* এখনও তৈরি নয় */ }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return 0;
}

// ঠিকানা (ড্রপডাউন থেকে বাছুন): দেশ+বিভাগ আগে, বাছলে পরেরটি; সাইটের সংশোধন ফর্মের নির্বাচিত ঠিকানায় বসে
const GEO_TARGETS = [['birth', 'জন্মস্থানের ঠিকানা সংশোধন'], ['perm', 'স্থায়ী ঠিকানা সংশোধন'], ['prsnt', 'বর্তমান ঠিকানা সংশোধন']];
const BP = 'copyBirthPlaceToPermAddr', PP = 'copyPermAddrToPrsntAddr';
const sameChk = (lab, on, fn) => h('label', { class: 'chk sub' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => fn(e.target.checked) }), ' ' + lab);
async function fillGeo(gs, a) {
  const keys = new Set(gs.keys), ids = [];
  const village = Object.assign({ country: 'বাংলাদেশ' }, Object.fromEntries(Object.entries(a).filter(([, v]) => v)));
  // "একই ঠিকানা": উৎস আগে বসে, শেষে সাইটের টিকবক্স চাপা হয় (ঠিকানা বদলালে সাইট টিক তুলে দেয়)
  if (gs.sameBP && keys.has('perm')) { keys.add('birth'); keys.delete('perm'); ids.push(BP); }
  if (gs.samePP && keys.has('prsnt') && gs.keys.has('perm')) { keys.delete('prsnt'); ids.push(PP); }
  await fillAddressTo([...keys], village);
  if (ids.length) {
    const r = await send({ type: 'copyAddr', ids });
    const bad = (r.report || []).filter((y) => !y.ok);
    toast(bad.length ? 'সাইটের "একই ঠিকানা" টিকবক্স: ' + bad[0].msg : '✔ "একই ঠিকানা" টিক হয়েছে', 4000);
  }
}
function geoCard() {
  const gs = state.fxGeo = state.fxGeo || { g: newGeo(), a: {}, keys: new Set() };
  const a = gs.a; S.mergePost(a);
  const key = [...gs.keys][0] || 'birth';
  geoSync(gs.g, a, key, !gs.keys.size);
  const rest = [['postOfcBn', 'ডাকঘর (বাংলায়)'], ['postOfcEn', 'ডাকঘর (ইংরেজি)'], ['villageBn', 'গ্রাম/পাড়া/মহল্লা (বাংলায়)'], ['villageEn', 'গ্রাম/পাড়া/মহল্লা (ইংরেজি)'], ['houseBn', 'বাসা ও সড়ক (নাম, নম্বর) (বাংলায়)'], ['houseEn', 'বাসা ও সড়ক (নাম, নম্বর) (ইংরেজি)']];
  return card('ঠিকানা (ড্রপডাউন থেকে বাছুন)',
    h('div', { class: 'tgcol' }, GEO_TARGETS.map(([k, t]) => [
      h('label', { class: 'chk' },
        h('input', { type: 'checkbox', checked: gs.keys.has(k), onchange: async (e) => {
          const on = e.target.checked; on ? gs.keys.add(k) : gs.keys.delete(k);
          try { await send({ type: 'corrToggle', key: k, on }); } catch { /* সাইটে ফর্ম নেই */ }
          if (!on) {   // সংশোধন বন্ধ হলে সংশ্লিষ্ট "একই ঠিকানা"ও বন্ধ
            if (k === 'perm' && gs.sameBP) { gs.sameBP = false; try { await send({ type: 'copyAddr', ids: [BP], off: true }); } catch { /* */ } }
            if (k === 'prsnt' && gs.samePP) { gs.samePP = false; try { await send({ type: 'copyAddr', ids: [PP], off: true }); } catch { /* */ } }
          }
          gs.g.sig = ''; state.render();
        } }), ' ' + t),
      // উপ-টিকবক্স: মূল টিকবক্সের নিচে, একটু ভেতরে; টিক দিলে সাইটের টিকবক্সও সঙ্গে সঙ্গে টিক হয়
      k === 'perm' && gs.keys.has('perm') ? sameChk('জন্মস্থানের ঠিকানা ও স্থায়ী ঠিকানা একই', gs.sameBP, async (v) => { gs.sameBP = v; try { await send({ type: 'copyAddr', ids: [BP], off: !v }); } catch { /* */ } state.render(); }) : null,
      k === 'prsnt' && gs.keys.has('prsnt') ? sameChk('স্থায়ী ঠিকানা ও বর্তমান ঠিকানা একই', gs.samePP, async (v) => { gs.samePP = v; try { await send({ type: 'copyAddr', ids: [PP], off: !v }); } catch { /* */ } state.render(); }) : null,
    ])),
    h('div', { class: 'grid' }, savedPicker(a, gs.g), geoFields(gs.g, a), rest.map(([k, lab]) => F(a, lab, k, { wide: /^(houseBn|houseEn)$/.test(k) }))),
    h('div', { class: 'row2' },
      h('button', { onclick: (e) => busy(e.target, () => fillGeo(gs, a)) }, '▶ ঠিকানা বসান'),
      h('button', { class: 'sec', onclick: (e) => busy(e.target, async () => { if (!(await loadFxAddress(1))) throw new Error('সাইটের ফর্মে ঠিকানা পাওয়া যায়নি'); toast('✔ সাইট থেকে ঠিকানা এসেছে'); }) }, '⟳ সাইট থেকে আনুন')),
    h('button', { class: 'dan full', onclick: () => { for (const k of Object.keys(a)) delete a[k]; gs.g.sig = ''; state.render(); } }, '⟲ খালি'));
}

// ---- মৃত্যু ট্যাব: ঠিকানা (সাইটের মতো দুই অংশ + "একই ঠিকানা" টিকবক্স) ----
const DGEO_TARGETS = [['death', 'মৃত্যু স্থানের ঠিকানা'], ['deathRes', 'মৃত্যুর সময় বসবাসের ঠিকানা']];
const DCP = 'copyDeathPlaceToDeathResidence';
async function fillDeathGeo(gs, a) {
  const keys = new Set(gs.keys), ids = [];
  if (!keys.size) throw new Error('কোন ঠিকানায় বসাবেন তা টিক দিন');
  const village = Object.assign({ country: 'বাংলাদেশ' }, Object.fromEntries(Object.entries(a).filter(([, v]) => v)));
  if (gs.sameDR && keys.has('deathRes')) { keys.add('death'); keys.delete('deathRes'); ids.push(DCP); }
  await fillAddressTo([...keys], village);
  if (ids.length) {
    const r = await send({ type: 'copyAddr', ids });
    const bad = (r.report || []).filter((y) => !y.ok);
    toast(bad.length ? 'সাইটের "একই ঠিকানা" টিকবক্স: ' + bad[0].msg : '✔ "একই ঠিকানা" টিক হয়েছে', 4000);
  }
}
function deathGeoCard() {
  const gs = state.dxGeo = state.dxGeo || { g: newGeo(), a: {}, keys: new Set(['death']) };
  const a = gs.a; S.mergePost(a);
  geoSync(gs.g, a, [...gs.keys][0] || 'death', true);
  const rest = [['postOfcBn', 'ডাকঘর (বাংলায়)'], ['postOfcEn', 'ডাকঘর (ইংরেজি)'], ['villageBn', 'গ্রাম/পাড়া/মহল্লা (বাংলায়)'], ['villageEn', 'গ্রাম/পাড়া/মহল্লা (ইংরেজি)'], ['houseBn', 'বাসা ও সড়ক (নাম, নম্বর) (বাংলায়)'], ['houseEn', 'বাসা ও সড়ক (নাম, নম্বর) (ইংরেজি)']];
  return card('মৃত্যু স্থানের বিবরণ / মৃত্যুর সময় বসবাসের ঠিকানা',
    h('div', { class: 'tgcol' }, DGEO_TARGETS.map(([k, t]) => [
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: gs.keys.has(k), onchange: (e) => {
        e.target.checked ? gs.keys.add(k) : gs.keys.delete(k);
        if (k === 'deathRes' && !e.target.checked && gs.sameDR) { gs.sameDR = false; send({ type: 'copyAddr', ids: [DCP], off: true }).catch(() => {}); }
        gs.g.sig = ''; state.render(); } }), ' ' + t),
      k === 'deathRes' && gs.keys.has('deathRes') ? sameChk('মৃত্যু স্থানের ঠিকানা ও মৃত্যুর সময় বসবাসের ঠিকানা একই', gs.sameDR, async (v) => { gs.sameDR = v; try { await send({ type: 'copyAddr', ids: [DCP], off: !v }); } catch { /* */ } state.render(); }) : null,
    ])),
    h('div', { class: 'grid' }, savedPicker(a, gs.g), geoFields(gs.g, a), rest.map(([k, lab]) => F(a, lab, k, { wide: /^(houseBn|houseEn)$/.test(k) }))),
    h('button', { class: 'full', onclick: (e) => busy(e.target, () => fillDeathGeo(gs, a)) }, '▶ ঠিকানা বসান'),
    h('button', { class: 'dan full', onclick: () => { for (const k of Object.keys(a)) delete a[k]; gs.g.sig = ''; state.render(); } }, '⟲ খালি'));
}

// সাইটের পেজ থেকে File Type তালিকা (attachmentType) সরাসরি পড়া — সাইট বদলালেও মিলে যায়
let typesTried = '';
async function loadSiteTypes() {
  try {
    const t = await findTab(); if (!t || typesTried === t.url) return; typesTried = t.url;
    const [res] = await chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: () => {
      try { return (window.attachmentType || []).map((x) => [String(x.id), String(x.attachmentNameBn || '')]); } catch (e) { return null; } } });
    const list = res && res.result; if (!list || !list.length) return;
    const seen = new Set(), out = [];
    for (const [id, t] of list) { const n = t.replace(/\s+/g, ' ').trim(); if (n && !seen.has(n)) { seen.add(n); out.push([id, n]); } }
    S.setLiveTypes(out); if (['fix', 'death'].includes(state.tab)) state.render();
  } catch { /* সাইট না খোলা থাকলে সংরক্ষিত তালিকা */ }
}

function dumpBtn() {
  return h('button', { class: 'sec full', onclick: (e) => busy(e.target, async () => {
    const { data } = await send({ type: 'dumpFields' });
    S.download('bdris-fields-' + (new URL(data.url).pathname.replace(/\W+/g, '_') || 'page') + '.json', JSON.stringify(data, null, 1));
    toast(`ফিল্ড বিশ্লেষণ: ${data.fieldCount}টি ফিল্ড, JSON নামানো হয়েছে`);
  }) }, 'ফিল্ড বিশ্লেষণ (JSON): ফর্ম মেলাতে পাঠান');
}

// ================= সংশোধন (আসল ফর্ম অনুযায়ী) =================
// key = সাইটের বিষয়-ড্রপডাউনের মান = ইনপুটের id
export const FIX = [
  ['personFirstNameBn', 'নামের প্রথম অংশ (বাংলা)'], ['personLastNameBn', 'নামের শেষ অংশ (বাংলা)'],
  ['personFirstNameEn', 'নামের প্রথম অংশ (ইংরেজি)'], ['personLastNameEn', 'নামের শেষ অংশ (ইংরেজি)'],
  ['personBirthDate', 'জন্ম তারিখ (DD/MM/YYYY)'], ['gender', 'লিঙ্গ'], ['thChild', 'কততম সন্তান'],
  ['fatherNameBn', 'পিতার নাম (বাংলা)'], ['fatherNameEn', 'পিতার নাম (ইংরেজি)'],
  ['motherNameBn', 'মাতার নাম (বাংলা)'], ['motherNameEn', 'মাতার নাম (ইংরেজি)'],
  ['personNationality', 'জাতীয়তা'], ['fatherNationality', 'পিতার জাতীয়তা'], ['motherNationality', 'মাতার জাতীয়তা'],
  ['personNid', 'NID নম্বর'], ['passportNumber', 'পাসপোর্ট নম্বর'],
];
const splitName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? [p.slice(0, -1).join(' '), p[p.length - 1]] : [p[0] || '', '']; };
const GENDER_OPTS = [['', '—'], ['MALE', 'Male (পুরুষ)'], ['FEMALE', 'Female (মহিলা)'], ['THIRD_GENDER', 'Third Gender']];

async function openCorrection() {
  await goSite('/br/correction', /\/br\/correction/);
  toast('সংশোধন ফর্ম খোলা হয়েছে। এবার নম্বর দিয়ে খুঁজুন');
}

// স্ক্যান করা সঠিক তথ্য বনাম ফর্মে থাকা বর্তমান তথ্য মিলিয়ে বিষয় নিজে বাছাই
async function autoPick(silent) {
  const fx = state.fx;
  const keys = FIX.map(([k]) => k).filter((k) => fx.vals[k]);
  if (!keys.length) return;
  let cur;
  try { cur = (await send({ type: 'corrCurrent', keys })).data; } catch (e) { if (!silent) throw e; return; }
  let diff = 0, known = 0;
  for (const k of keys) {
    const c = cur[k]; if (!c) continue;
    known++;
    const want = k === 'personBirthDate' ? S.normDate(fx.vals[k]) : fx.vals[k];
    const same = [c.v, c.t].some((x) => S.norm(k === 'personBirthDate' ? S.normDate(x) : x) === S.norm(want));
    fx.pick[k] = !same; if (!same) diff++;
  }
  if (!silent || known) toast(known ? `${diff}টি বিষয়ে পার্থক্য পাওয়া গেছে: টিক দেওয়া হয়েছে` : 'ফর্মে বর্তমান তথ্য দেখা যায়নি: নিজে টিক দিন', 5000);
  state.render();
}

const OCR_HINT = (s) => ((s.geminiKey || s.claudeKey || s.openaiKey) ? null : h('div', { class: 'mu' }, 'AI key নেই: সেটিংসে দিন, অফলাইন OCR ইনস্টল করুন, অথবা নিচের ঘরে নিজে লিখুন।'));
async function scan() {
  const s = state.data.settings;
  const g = await ensureGemini();
  if (g === 'granted') return toast('অনুমতি দেওয়া হয়েছে ✔ এবার আবার স্ক্যান বাটন চাপুন', 6000);
  if (g === 'denied') toast('অনুমতি ছাড়া AI স্ক্যান হবে না; অফলাইন OCR/Excel/Word চলবে', 6000);
  const inp = document.querySelector('#filePick'); inp.value = ''; inp.accept = 'image/*,.pdf,.docx,.xlsx,.csv,.txt';
  await new Promise((resolve) => {
    inp.onchange = async () => { const f = inp.files[0]; if (f) await scanFile(f); resolve(); };
    inp.click();
  });
}
async function scanFile(f, cb) {
  const s = state.data.settings;
  try {
    toast('স্ক্যান চলছে…', 60000);
    const rr = await readAndExtract(f, { cfg: s, onStatus: (m) => { toast(m, 60000); if (cb) cb('⏳ ' + m); } });
    const r = rr.ex; state.ocr = r;
    const fx = state.fx, v = fx.vals = {};
    [v.personFirstNameBn, v.personLastNameBn] = splitName(r.nameBn);
    [v.personFirstNameEn, v.personLastNameEn] = splitName(String(r.nameEn || '').toUpperCase());
    v.personBirthDate = r.dob || ''; v.gender = r.gender || '';
    v.fatherNameBn = r.fatherNameBn || ''; v.fatherNameEn = String(r.fatherNameEn || '').toUpperCase();
    v.motherNameBn = r.motherNameBn || ''; v.motherNameEn = String(r.motherNameEn || '').toUpperCase();
    v.personNid = r.nid || '';
    if (r.brn) fx.brn = r.brn; if (r.dob && !fx.dob) fx.dob = r.dob;
    fx.pick = {};
    toast('স্ক্যান সম্পন্ন (' + rr.note + '): নিচের তথ্য যাচাই করুন', 6000); if (cb) cb('✔ স্ক্যান সম্পন্ন (' + rr.note + ') — ঘরের তথ্য যাচাই করুন');
    await autoPick(true); state.render();
  } catch (e) { toast('স্ক্যান ব্যর্থ: ' + e.message, 9000); if (cb) cb('✕ স্ক্যান ব্যর্থ: ' + e.message); }
}
state.fxCam = '';
onCameraShot(['fix'], async (f) => { state.fxCam = '📷 ছবি পাওয়া গেছে — স্ক্যান চলছে…'; state.render(); await scanFile(f, (m) => { state.fxCam = m; state.render(); }); });

// সাইটের Captcha ছবি প্যানেলে দেখানো; কোড ব্যবহারকারী নিজে লেখেন
async function loadCaptcha(force) {
  const fx = state.fx;
  if (!(state.ping && state.ping.isCorr)) { fx.capTried = false; fx.capSrc = ''; return; }
  if (fx.capTried && !force) return;
  fx.capTried = true;
  try {
    const r = await send({ type: 'corrCaptcha' });
    const src = r.has ? r.src : '';
    if (src !== fx.capSrc) { fx.capSrc = src; fx.capNo = !r.has; if (state.tab === 'fix') state.render(); }
  } catch { fx.capTried = false; }
}

const MAIN = ['personFirstNameBn', 'personLastNameBn', 'personFirstNameEn', 'personLastNameEn', 'fatherNameBn', 'fatherNameEn', 'motherNameBn', 'motherNameEn', 'thChild', 'gender', 'personNationality'];
const FXT = Object.fromEntries(FIX);
const cmp = (k, x) => S.norm(k === 'personBirthDate' ? S.normDate(x) : x);
// সংশোধনের বিষয় = যে ঘরের মান সাইট থেকে আনা আসল মানের থেকে বদলেছে (আসল মান আনা না থাকলে: যে ঘরে তথ্য আছে)
const isPicked = (fx, k) => !!fx.vals[k] && !(fx.defNat && fx.defNat[k] && fx.vals[k] === 'বাংলাদেশী') && fx.pick[k] !== false && (!fx.orig || !(k in fx.orig) || cmp(k, fx.vals[k]) !== cmp(k, fx.orig[k]));
// সাইটের ফর্ম থেকে ব্যক্তির বর্তমান তথ্য এনে এক্সটেনশনের ঘরে বসানো
// পেজের নিজস্ব (MAIN) জগৎ থেকে DataTable-এর সারির তথ্য — অন্য সব উৎসে না মিললে
async function mainWorldPerson() {
  try {
    const t = await findTab(); if (!t) return null;
    const [res] = await chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: () => {
      try {
        const $ = window.jQuery; if (!$ || !$.fn.dataTable) return null;
        for (const tb of $.fn.dataTable.tables()) { const d = $(tb).DataTable().rows().data().toArray(); if (d[0] && (d[0].personNameBn || d[0].personNameEn)) return d[0]; }
      } catch (e) { /* ignore */ }
      return null; } });
    const r = res && res.result; if (!r) return null;
    return { nameBn: r.personNameBn || '', nameEn: r.personNameEn || '', fatherNameBn: r.fatherNameBn || '', fatherNameEn: r.fatherNameEn || '', motherNameBn: r.motherNameBn || '', motherNameEn: r.motherNameEn || '' };
  } catch { return null; }
}
export async function pullPerson(person) {
  const fx = state.fx, keys = FIX.map(([k]) => k);
  let pr = person || {};
  if (!pr.nameBn && !pr.nameEn) { try { pr = (await send({ type: 'corrPerson' })).person || {}; } catch { /* ignore */ } }
  const orig = {};
  const [fb, lb] = splitName(pr.nameBn), [fe, le] = splitName(pr.nameEn);
  Object.assign(orig, { personFirstNameBn: fb, personLastNameBn: lb, personFirstNameEn: fe, personLastNameEn: le,
    fatherNameBn: pr.fatherNameBn, fatherNameEn: pr.fatherNameEn, motherNameBn: pr.motherNameBn, motherNameEn: pr.motherNameEn });
  try { // ফর্মে অন্য যা আগে থেকে বসানো আছে (একবারই, অপেক্ষা ছাড়া)
    const cur = (await send({ type: 'corrCurrent', keys })).data || {};
    for (const k of keys) { const c = cur[k]; if (c && !orig[k]) orig[k] = /Nationality$/.test(k) ? c.t : c.v; }
  } catch { /* ignore */ }
  if (!orig.personFirstNameBn && !orig.personFirstNameEn) {
    const m = await mainWorldPerson();
    if (m) { const [a1, a2] = splitName(m.nameBn), [b1, b2] = splitName(m.nameEn); Object.assign(orig, { personFirstNameBn: a1, personLastNameBn: a2, personFirstNameEn: b1, personLastNameEn: b2, fatherNameBn: m.fatherNameBn, fatherNameEn: m.fatherNameEn, motherNameBn: m.motherNameBn, motherNameEn: m.motherNameEn }); }
  }
  for (const k of Object.keys(orig)) if (!orig[k]) delete orig[k];
  if (!Object.keys(orig).length) return 0;
  fx.orig = orig; fx.vals = Object.assign({}, orig); fx.pick = {};
  state.fxGeo = state.fxGeo || { g: newGeo(), a: {}, keys: new Set() };
  state.render(); loadFxAddress(8);
  return Object.keys(orig).length;
}
// সাইট ব্যক্তি পেলেই (নিশ্চিতকরণ/পরবর্তী ধাপের অপেক্ষা ছাড়া) তথ্য ঘরে বসে
chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'personFound' && m.person && (m.person.nameBn || m.person.nameEn)) pullPerson(m.person); });
let prefTimer;
const prefillSite = () => { clearTimeout(prefTimer); prefTimer = setTimeout(async () => {
  const fx = state.fx; if (!(state.ping && state.ping.isCorr)) return;
  try { await send({ type: 'corrPrefill', brn: S.digits(fx.brn || '').trim(), dob: S.normDate(fx.dob || '') }); } catch {}
}, 500); };
// বিষয় নিজে ঠিক হয়: যে ঘরে তথ্য আছে সেটিই সংশোধনের বিষয়; কারণও বিষয় দেখে বাছা হয়
function autoReason(fx, s) {
  const rs = s.reasons || []; if (!rs.length) return '';
  const ks = FIX.map(([k]) => k).filter((k) => isPicked(fx, k));
  const want = ks.some((k) => /Name/.test(k)) ? /বানান|নাম/ : ks.includes('personBirthDate') ? /তারিখ/ : null;
  return (want && rs.find((r) => want.test(r))) || rs[0];
}
async function fixVerify() {
  const fx = state.fx, brn = S.digits(fx.brn || '').replace(/\D/g, ''), dob = S.normDate(fx.dob || '');
  if (!/^\d{17}$/.test(brn)) throw new Error('আগে ১৭ ডিজিটের জন্ম নিবন্ধন নম্বর দিন');
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dob || '')) throw new Error('জন্ম তারিখ DD/MM/YYYY আকারে দিন');
  await chrome.storage.local.set({ pendingVerify: { role: 'fix', brn, dob, ts: Date.now() } });
  const ex = await findVerifyTab();
  if (ex) await chrome.tabs.update(ex.id, { url: 'https://everify.bdris.gov.bd/', active: true });
  else await chrome.tabs.create({ url: 'https://everify.bdris.gov.bd/' });
  toast('E-verify পেজ খুলেছে — BRN ও জন্ম তারিখ বসবে; Captcha দিয়ে Search চাপুন', 8000);
}
// E-verify ফল থেকে সংশোধনের ঘরে (যাচাইকৃত বর্তমান তথ্য) বসানো
export function fixFromVerify(p) {
  const fx = state.fx, c = p.child || {}, f = p.father || {}, m = p.mother || {};
  const set = (k, v) => { if (v) { fx.vals[k] = v; fx.pick[k] = true; } };
  [fx.vals.personFirstNameBn, fx.vals.personLastNameBn] = splitName(c.nameBn);
  [fx.vals.personFirstNameEn, fx.vals.personLastNameEn] = splitName(String(c.nameEn || '').toUpperCase());
  set('fatherNameBn', f.nameBn); set('fatherNameEn', String(f.nameEn || '').toUpperCase());
  set('motherNameBn', m.nameBn); set('motherNameEn', String(m.nameEn || '').toUpperCase());
  if (c.brn) fx.brn = c.brn; if (c.dob) fx.dob = c.dob;
  fx.orig = Object.assign({}, fx.vals); fx.pick = {};   // যাচাইকৃত তথ্যই বর্তমান মান; যা বদলাবেন শুধু তা সংশোধন
}
const copyBtn = (get) => h('button', { class: 'sec sm', onclick: async () => { try { await navigator.clipboard.writeText(get() || ''); toast('কপি হয়েছে', 1500); } catch { toast('কপি করা যায়নি'); } } }, 'কপি');
// "যোগ": এই একটি ঘরের মান সাইটের সংশোধন প্যানেলে যোগ (বিষয় বাছা + মান + কারণ)
const reasonFor = (k) => { const rs = state.data.settings.reasons || []; const want = /Name/.test(k) ? /বানান|নাম/ : k === 'personBirthDate' ? /তারিখ/ : null; return (want && rs.find((r) => want.test(r))) || rs[0] || ''; };
const addBtn = (k, label) => h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => {
  const fx = state.fx, raw = fx.vals[k];
  if (!raw) throw new Error('"' + label + '" ঘরটি ফাঁকা');
  const value = k === 'personBirthDate' ? S.normDate(raw) : /NameEn$/.test(k) ? String(raw).toUpperCase() : raw;
  const r = await send({ type: 'corrFill', items: [{ key: k, label, cause: reasonFor(k), value }], opts: { delay: 0 } });
  const bad = r.report.filter((x) => !x.ok);
  if (bad.length) throw new Error(label + ': ' + (bad[0].msg || 'যোগ হয়নি'));
  fx.pick[k] = true; updBtn();
  fx.added = fx.added || {}; fx.added[k] = String(raw);   // যোগ হলে ঘরের বর্ডার ও বাটন সবুজ (মান বদলালে আবার স্বাভাবিক)
  const row = e.target.closest('.cprow'); if (row) { markAdded(row, true); setTimeout(() => markAdded(row, true), 150); }
  toast('✔ যোগ হয়েছে: ' + label);
}) }, 'যোগ');
const markAdded = (row, on) => { row.classList.toggle('added', on); const b = row.querySelector('button'); if (b) b.textContent = on ? '✔ যোগ' : 'যোগ'; };
const SEL_OPT = (k) => (k === 'gender' ? { tag: 'select', options: GENDER_OPTS } : k === 'thChild' ? { tag: 'select', options: [['', '—'], ...Array.from({ length: 11 }, (_, i) => [String(i + 1), String(i + 1)])] } : {});
const FRow = (fx, k, label) => {
  const isAdded = !!(fx.added && fx.added[k] !== undefined && fx.added[k] === String(fx.vals[k] || ''));
  const row = h('div', { class: 'cprow' + (isAdded ? ' added' : '') }, F(fx.vals, label, k, { ...SEL_OPT(k), on: (val) => { if (fx.defNat) delete fx.defNat[k]; fx.pick[k] = !!val; updBtn(); if (fx.added && fx.added[k] !== undefined && fx.added[k] !== String(val || '')) { delete fx.added[k]; markAdded(row, false); } } }), addBtn(k, label));
  if (isAdded) { const b = row.querySelector('button'); if (b) b.textContent = '✔ যোগ'; }
  return row;
};
let updBtn = () => {};

export function viewFix(v) {
  const s = state.data.settings, fx = state.fx;
  fx.reason = autoReason(fx, s);
  fx.vals = fx.vals || {};
  for (const k of ['personNationality', 'fatherNationality', 'motherNationality']) if (!fx.vals[k] && !(fx.orig && fx.orig[k])) { fx.vals[k] = 'বাংলাদেশী'; (fx.defNat = fx.defNat || {})[k] = true; }   // ডিফল্ট জাতীয়তা
  loadCaptcha(); loadSiteTypes();
  if (state.ping && state.ping.isCorr && !fx.orig && !state.pulling) { state.pulling = true; pullPerson().finally(() => { setTimeout(() => { state.pulling = false; }, 4000); }); }
  const fixApplicantFill = async () => {
        const r = await send({ type: 'fillBirth', app: { declare: !fx.noDeclare, relation: fx.relation, phone: fx.phone || s.phone, email: fx.email || s.email, applicant: { brn: S.digits(fx.appBrn || ''), dob: fx.appDob ? S.normDate(fx.appDob) : '', name: fx.appName } }, sections: ['applicant', 'contact'], opts: {} });
        state.report = r.report; toast('আবেদনকারীর তথ্য বসানো হয়েছে'); state.render();
  };
  const picked = FIX.filter(([k]) => isPicked(fx, k));
  const btn = h('button', { class: 'full', onclick: (e) => busy(e.target, async () => {
    const list = FIX.filter(([k]) => isPicked(fx, k));
    if (!list.length) throw new Error('সংশোধিত তথ্যের কোনো ঘর পূরণ করা হয়নি');
    fx.reason = autoReason(fx, s);
    const items = list.map(([k, t]) => ({ key: k, label: t, cause: fx.reason, value: k === 'personBirthDate' ? S.normDate(fx.vals[k]) : /NameEn$/.test(k) ? String(fx.vals[k]).toUpperCase() : fx.vals[k] }));
    const r = await send({ type: 'corrFill', items, opts: { delay: s.delay } });
    state.report = r.report; const bad = r.report.filter((x) => !x.ok).length;
    toast(bad ? `${bad}টি ঘর মেলেনি: নিচে দেখুন` : `${list.length}টি সংশোধন বসেছে ✔`); state.render(); }) }, `▶ সংশোধিত তথ্য বসান (${picked.length} টি বিষয়)`);
  updBtn = () => { btn.textContent = `▶ সংশোধিত তথ্য বসান (${FIX.filter(([k]) => isPicked(fx, k)).length} টি বিষয়)`; };
  const more = FIX.map(([k]) => k).filter((k) => !MAIN.includes(k));

  put(v,
    card('জন্ম নিবন্ধন সংশোধন',
      h('div', { class: 'grid' }, F(fx, 'জন্ম নিবন্ধন নম্বর (BRN)', 'brn', { on: prefillSite }), F(fx, 'জন্ম তারিখ', 'dob', { ph: 'DD/MM/YYYY', on: prefillSite })),
      fx.capSrc ? h('div', { class: 'vbox' },
        h('img', { src: fx.capSrc, alt: 'captcha', style: 'max-width:100%;background:#fff;border:1px solid var(--bd);border-radius:6px' }),
        h('div', { class: 'row' }, F(fx, 'Captcha', 'cap', { ph: 'ছবির লেখা' }),
          h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => { await loadCaptcha(true); state.render(); }) }, '↻ আবার দেখান'))) : null,
      h('button', { class: 'full big ok', onclick: (e) => busy(e.target, async () => {
        if (!(state.ping && state.ping.isCorr)) { await openCorrection(); await new Promise((r) => setTimeout(r, 1500)); state.ping = Object.assign({}, state.ping, { isCorr: true }); try { await send({ type: 'corrPrefill', brn: S.digits(fx.brn || '').trim(), dob: S.normDate(fx.dob || '') }); } catch {} await loadCaptcha(true); state.render(); throw new Error('ফর্ম খোলা হয়েছে: Captcha লিখে আবার বাটন চাপুন'); }
        try {
          const r = await send({ type: 'corrSearch', brn: S.digits(fx.brn).trim(), dob: S.normDate(fx.dob), captcha: fx.cap || '' });
          const n = r.advanced ? await pullPerson(r.person) : 0;
          toast(r.advanced ? `পরবর্তী ধাপে যাওয়া হয়েছে ✔ ${n ? n + 'টি তথ্য এখানে এসেছে — যা বদলাবেন সেটি শুধু সংশোধন হবে' : 'ব্যক্তির তথ্য ঘরে আনা যায়নি; নিজে লিখুন'}` : 'নির্বাচন হয়েছে; "পরবর্তী" নিজে চাপুন', 7000);
        } finally { fx.cap = ''; setTimeout(() => loadCaptcha(true), 1200); } }) }, 'সংশোধনের জন্য আবেদন করুন'),
      h('div', { class: 'row2' },
        h('button', { class: 'sec', onclick: (e) => busy(e.target, fixVerify) }, 'E-verify / অনলাইন যাচাই'),
        h('button', { class: 'dan', onclick: () => { fx.brn = ''; fx.dob = ''; fx.cap = ''; fx.orig = null; fx.vals = {}; fx.pick = {}; state.render(); } }, 'খালি'))),

    card('সংশোধিত (সঠিক) তথ্য',
      state.ping && state.ping.isCorr && !fx.orig ? h('button', { class: 'sec full', onclick: (e) => busy(e.target, async () => { const n = await pullPerson(); toast(n ? `${n}টি তথ্য এসেছে` : 'সাইটের এই পেজ থেকে ব্যক্তির তথ্য পাওয়া যায়নি — "E-verify / অনলাইন যাচাই" বাটন ব্যবহার করুন', 6000); }) }, '⟳ সাইট থেকে ব্যক্তির তথ্য আনুন') : null,
      MAIN.map((k) => FRow(fx, k, FXT[k])),
      h('details', {}, h('summary', {}, 'আরও বিষয় (জন্ম তারিখ, লিঙ্গ, NID…)'),
        more.map((k) => {
          const o = k === 'gender' ? { tag: 'select', options: GENDER_OPTS } : k === 'thChild' ? { tag: 'select', options: [['', '—'], ...Array.from({ length: 11 }, (_, i) => [String(i + 1), String(i + 1)])] } : {};
          return h('div', { class: 'cprow' }, F(fx.vals, FXT[k], k, Object.assign(o, { on: (val) => { fx.pick[k] = !!val; updBtn(); } })), addBtn(k, FXT[k]));
        })),
      btn,
      h('button', { class: 'dan full', onclick: () => { fx.vals = fx.orig ? Object.assign({}, fx.orig) : {}; fx.pick = {}; state.render(); } }, 'সব খালি')),

    card('সঠিক ডকুমেন্ট স্ক্যান (ঐচ্ছিক)',
      h('div', { class: 'split' }, h('button', { class: 'main', onclick: (e) => busy(e.target, scan) }, '↑ ডকুমেন্ট বাছুন ও স্ক্যান করুন'),
        h('button', { class: 'sec cam', title: 'ক্যামেরা দিয়ে ছবি তুলুন', 'aria-label': 'ক্যামেরা', onclick: (e) => busy(e.target, () => openCamera('fix')) }, ico('camera'))),
      state.fxCam ? h('div', { class: 'vbox' }, h('div', { class: /^✕/.test(state.fxCam) ? 'mu bad' : 'mu' }, state.fxCam)) : null,
      OCR_HINT(s)),

    geoCard(),
    h('div', { class: 'mu c' }, 'ঠিকানা বসানোর সময় সংশোধন ফর্মের "ঠিকানা সংশোধন" টিকবক্স নিজে চালু হয়।'),

    applicantCard({ id: 'fix-app', between: docsCard('সংশোধনের ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)', 'fix'), title: 'আবেদনকারী ও যোগাযোগ', o: fx,
      selfName: () => { const v = Object.assign({}, fx.orig || {}, fx.vals || {}); return [v.personFirstNameEn, v.personLastNameEn].filter(Boolean).join(' '); },
      keys: { relation: 'relation', name: 'appName', brn: 'appBrn', dob: 'appDob', phone: 'phone', otp: 'otp', email: 'email' },
      onFillAll: async () => {
        const list = FIX.filter(([k]) => isPicked(fx, k));
        if (list.length) {
          fx.reason = autoReason(fx, s);
          const items = list.map(([k, t]) => ({ key: k, label: t, cause: fx.reason, value: k === 'personBirthDate' ? S.normDate(fx.vals[k]) : /NameEn$/.test(k) ? String(fx.vals[k]).toUpperCase() : fx.vals[k] }));
          await send({ type: 'corrFill', items, opts: { delay: s.delay } });
        }
        if (state.fxGeo && state.fxGeo.keys.size && Object.values(state.fxGeo.a).some(Boolean)) await fillGeo(state.fxGeo, state.fxGeo.a);
        await fixApplicantFill();
      },
      live: () => send({ type: 'fillBirth', app: { phone: fx.phone || s.phone, email: fx.email || s.email }, sections: ['contact'], opts: {} }),
      onFillContact: async () => {
        const r = await send({ type: 'fillBirth', app: { phone: fx.phone || s.phone, email: fx.email || s.email }, sections: ['contact'], opts: {} });
        state.report = r.report; toast('মোবাইল/ইমেইল বসানো হয়েছে'); state.render();
      },
      onFill: () => fixApplicantFill(),
      onFromMain: async () => {
        if (!fx.orig && !Object.values(fx.vals || {}).some(Boolean) && state.ping && state.ping.isCorr) { try { await pullPerson(); } catch { /* ignore */ } }
        const v = Object.assign({}, fx.orig || {}, fx.vals || {});
        const nameEn = [v.personFirstNameEn, v.personLastNameEn].filter(Boolean).join(' ').toUpperCase();
        let n = 0; const set = (k, val) => { if (val) { fx[k] = String(val); n++; } };
        set('appName', nameEn); set('appBrn', S.digits(fx.brn || '')); set('appDob', v.personBirthDate || fx.dob);
        if (!n) throw new Error('সংশোধন ট্যাবে ব্যক্তির তথ্য নেই — আগে BRN + জন্ম তারিখ দিয়ে খুঁজুন');
        state.render(); toast(`সংশোধন ট্যাব থেকে ${n}টি তথ্য এসেছে ✔`);
      } }),

    state.report.length ? card('ফলাফল', repList(state.report)) : null,
    card(null, dumpBtn()),
    h('button', { class: 'dan clr-fab', onclick: async () => { await S.docsClear('fix'); state.fx = { brn: '', dob: '', vals: {}, pick: {}, reason: '', relation: 'OTHERS', phone: '', email: '', orig: {} }; state.fxGeo = null; state.fxCam = ''; state.report = []; state.render(); } }, '⟲ সব খালি'),
    footer());
}

// ================= মৃত্যু =================
// মৃত্যু নিবন্ধন আবেদন (https://bdris.gov.bd/admin/dr/add): ধাপ ১ মৃতের BRN+DOB+Captcha, ধাপ ৩ মৃত্যুর তথ্য,
// ধাপ ৪ ঠিকানা (মৃত্যুস্থান/বাসস্থান), ধাপ ৫ আবেদনকারী। OTP/Captcha ব্যবহারকারী নিজে দেন।
const REL_OPTS = [['', '—'], ['father', 'পিতা'], ['mother', 'মাতা'], ['spouse', 'স্বামী/স্ত্রী'], ['son', 'পুত্র'], ['daughter', 'কন্যা'], ['others', 'অন্যান্য']];
const CAUSES = ['বার্ধক্য ও শ্বাসজনিত', 'স্বাভাবিক অবস্থায় মৃত্যুবরন', 'হৃদক্রিয়া বন্ধ হয়ে', 'স্ট্রোক', 'ডায়াবেটিস', 'উচ্চ রক্তচাপ', 'ক্যান্সারে আক্রান্ত হয়ে মৃত্যুবরণ', 'সিকেডি - কিডনি জনিত রোগ', 'ক্রনিক লিভার রোগ।', 'নিউমোনিয়া', 'সিওপিডি', 'প্যারালাইসিস', 'সড়ক দূর্ঘটনা জনিত কারন', 'দুর্ঘটনায় মৃত্যু ', 'পানিতে ডুবে', 'আগুনে পুড়ে মৃত্যু ', 'বৈদ্যুতিক শক', 'বজ্রপাতে মৃত্যু', 'সর্পদংশন ', 'কোভিড ১৯', 'শারীরিক অসুস্থতা', 'মাতৃমৃত্যু', 'হত্যা', 'আত্মহত্যা'];

async function loadDxCaptcha(force) {
  const dx = state.dx;
  if (!(state.ping && state.ping.isDeath)) { dx.capTried = false; dx.capSrc = ''; return; }
  if (dx.capTried && !force) return;
  dx.capTried = true;
  try {
    const r = await send({ type: 'corrCaptcha' }); const src = r.has ? r.src : '';
    if (src !== dx.capSrc) { dx.capSrc = src; if (state.tab === 'death') state.render(); }
  } catch { dx.capTried = false; }
}
// মৃত্যু পেজ খোলার পর ফর্ম তৈরি হওয়া পর্যন্ত অপেক্ষা → BRN/DOB বসানো → Captcha আনা (কয়েকবার চেষ্টা)
async function afterDeathOpen() {
  const dx = state.dx;
  state.ping = Object.assign({}, state.ping, { isDeath: true });
  let ready = false;
  for (let i = 0; i < 40 && !ready; i++) {
    try { const r = await send({ type: 'corrPrefill', brn: S.digits(dx.brn || '').trim(), dob: S.normDate(dx.dob || '') }); ready = !!r.ok; } catch { /* এখনও তৈরি নয় */ }
    if (!ready) await new Promise((r) => setTimeout(r, 250));
  }
  for (let i = 0; i < 6; i++) { await loadDxCaptcha(true); if (dx.capSrc) break; await new Promise((r) => setTimeout(r, 600)); }
  loadCauses(); state.render();
  return ready;
}
let dPrefTimer;
const dPrefill = () => { clearTimeout(dPrefTimer); dPrefTimer = setTimeout(async () => {
  const dx = state.dx; if (!(state.ping && state.ping.isDeath)) return;
  try { await send({ type: 'corrPrefill', brn: S.digits(dx.brn || '').trim(), dob: S.normDate(dx.dob || '') }); } catch { /* ignore */ }
}, 500); };
async function loadCauses() {
  const dx = state.dx; if (dx.causes || dx.causesTried || !(state.ping && state.ping.isDeath)) return;
  dx.causesTried = true;
  try { const r = await send({ type: 'deathCauses' }); if (r.causes && r.causes.length) { dx.causes = r.causes; if (state.tab === 'death') state.render(); } } catch { /* ignore */ }
}
const dData = (extra = {}) => {
  const dx = state.dx;
  return Object.assign({
    deathDate: S.normDate(dx.deathDate || ''), cause: dx.cause, spouseBrn: S.digits(dx.spouseBrn || '').replace(/\D/g, ''), spouseNid: S.digits(dx.spouseNid || '').replace(/\D/g, ''),
    spouseName: dx.spouseName, spouseNameEn: String(dx.spouseNameEn || '').toUpperCase(),
    appNameEn: String(dx.appNameEn || '').toUpperCase(), relation: dx.relation, appBrn: S.digits(dx.appBrn || '').replace(/\D/g, ''), appDob: S.normDate(dx.appDob || ''), phone: S.digits(dx.phone || ''), email: dx.email, declare: dx.declare !== false,
  }, extra);
};
const dFill = async (sections, extra = {}) => {
  const s = state.data.settings, d = dData(extra);
  const r = await send({ type: 'deathFill', d, sections, opts: { delay: s.delay } });
  state.report = r.report; const bad = r.report.filter((x) => !x.ok).length;
  toast(bad ? `${bad}টি ঘর মেলেনি: নিচে দেখুন` : 'বসানো সম্পন্ন ✔'); state.render();
};

const dAll = async () => { await dFill('all'); const g = state.dxGeo; if (g && g.keys.size && Object.values(g.a).some(Boolean)) await fillDeathGeo(g, g.a); };

// সংশোধন ট্যাবে থাকা ব্যক্তির তথ্য মৃত্যু ট্যাবের ঘরে আনা (স্বামী/স্ত্রী বা আবেদনকারী হিসেবে)
async function dFromFix(kind) {
  const fx = state.fx, dx = state.dx;
  if (kind === 'person' && dx.spouseBrn && dx.spouseDob) {   // BRN+জন্ম তারিখ থাকলে: Captcha → স্বামী/স্ত্রীর নাম (ও NID/পেলে)
    return startLookup('death-spouse', dx.spouseBrn, dx.spouseDob, async (person) => {
      let n = 0; const put = (k, v) => { if (v) { dx[k] = String(v); n++; } };
      put('spouseName', person.nameBn); put('spouseNameEn', String(person.nameEn || '').toUpperCase()); put('spouseNid', person.nid);
      if (!n) throw new Error('তথ্য পাওয়া যায়নি'); toast(`✔ স্বামী/স্ত্রীর ${n}টি তথ্য এসেছে`);
    });
  }
  if (kind !== 'person' && dx.appBrn && dx.appDob) {   // BRN+জন্ম তারিখ থাকলে: Captcha → আবেদনকারীর নাম
    return startLookup('death-app', dx.appBrn, dx.appDob, async (person) => {
      if (!person.nameEn) throw new Error('এই ব্যক্তির ইংরেজি নাম পাওয়া যায়নি');
      dx.appNameEn = String(person.nameEn).toUpperCase(); toast('✔ আবেদনকারীর নাম এসেছে: ' + dx.appNameEn);
    });
  }
  if (!fx.orig && !Object.values(fx.vals || {}).some(Boolean) && state.ping && state.ping.isCorr) { try { await pullPerson(); } catch { /* ignore */ } }
  const v = Object.assign({}, fx.orig || {}, fx.vals || {});
  const full = (a, b) => [v[a], v[b]].filter(Boolean).join(' ');
  const nameBn = full('personFirstNameBn', 'personLastNameBn'), nameEn = full('personFirstNameEn', 'personLastNameEn').toUpperCase();
  const brn = S.digits(fx.brn || ''), dob = v.personBirthDate || fx.dob || '';
  let n = 0; const set = (k, val) => { if (val) { dx[k] = String(val); n++; } };
  if (kind === 'person') { set('spouseBrn', brn); set('spouseNid', v.personNid); set('spouseName', nameBn); set('spouseNameEn', nameEn); }
  else { set('appBrn', brn); set('appDob', dob); set('appNameEn', nameEn); }
  if (!n) throw new Error('সংশোধন ট্যাবে ব্যক্তির তথ্য নেই — আগে সংশোধন ট্যাবে BRN + জন্ম তারিখ দিয়ে খুঁজুন');
  state.render(); toast(`সংশোধন ট্যাব থেকে ${n}টি তথ্য এসেছে ✔`);
}
const fromFixBtn = (kind) => h('button', { class: 'sec', onclick: (e) => busy(e.target, () => dFromFix(kind)) }, '🔎 E-verify তথ্য');

export function viewDeath(v) {
  const dx = state.dx;
  loadDxCaptcha(); loadCauses(); loadSiteTypes();
  const onDeathPage = !!(state.ping && state.ping.isDeath);
  const causeOpts = [['', '—'], ...(dx.causes || CAUSES).map((c) => [c, c])];
  put(v,
    card('মৃত ব্যক্তির জন্ম নিবন্ধন',
      h('div', { class: 'grid' }, F(dx, 'জন্ম নিবন্ধন নম্বর (BRN)', 'brn', { on: dPrefill }), F(dx, 'জন্ম তারিখ', 'dob', { ph: 'DD/MM/YYYY', on: dPrefill })),
      dx.capSrc ? h('div', { class: 'vbox' },
        h('img', { src: dx.capSrc, alt: 'captcha', style: 'max-width:100%;background:#fff;border:1px solid var(--bd);border-radius:6px' }),
        h('div', { class: 'row' }, F(dx, 'Captcha', 'cap', { ph: 'ছবির লেখা' }),
          h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => { await loadDxCaptcha(true); state.render(); }) }, '↻ আবার দেখান'))) : null,
      h('button', { class: 'full ok', onclick: (e) => busy(e.target, async () => {
        if (!onDeathPage) {
          await goSite('/admin/dr/add', /\/admin\/dr\/add/);
          await afterDeathOpen(); throw new Error('মৃত্যু আবেদন ফর্ম খোলা হয়েছে: Captcha লিখে আবার বাটন চাপুন');
        }
        try {
          const r = await send({ type: 'corrSearch', brn: S.digits(dx.brn || '').trim(), dob: S.normDate(dx.dob || ''), captcha: dx.cap || '' });
          toast(r.advanced ? 'নির্বাচন হয়েছে — পরবর্তী ধাপে যাওয়া হয়েছে ✔' : 'নির্বাচন হয়েছে; "পরবর্তী" নিজে চাপুন', 5000);
        } finally { dx.cap = ''; setTimeout(() => loadDxCaptcha(true), 1200); } }) }, onDeathPage ? 'অনুসন্ধান করে নির্বাচন করুন' : '📄 মৃত্যু নিবন্ধন আবেদন ফর্ম খুলুন')),

    card('মৃত ব্যক্তির বিবরণ',
      h('div', { class: 'grid' },
        F(dx, 'মৃত্যুর তারিখ (খ্রিঃ)', 'deathDate', { ph: 'DD/MM/YYYY' }),
        F(dx, 'মৃত্যুর কারন', 'cause', { tag: 'select', options: causeOpts })),
      h('div', { style: 'font-weight:700;margin-top:22px' }, 'মৃত ব্যক্তির স্বামী/স্ত্রীর তথ্যাবলী:'),
      h('div', { class: 'grid' }, F(dx, 'স্বামী/স্ত্রীর জন্ম নিবন্ধন নম্বর', 'spouseBrn'), F(dx, 'স্বামী/স্ত্রীর জন্ম তারিখ', 'spouseDob', { ph: 'DD/MM/YYYY' }),
        F(dx, 'স্বামী/স্ত্রীর জাতীয় পরিচয়পত্র নম্বর', 'spouseNid', { wide: true }),
        F(dx, 'স্বামী/স্ত্রীর নাম (বাংলায়)', 'spouseName'), F(dx, 'স্বামী/স্ত্রীর নাম (ইংরেজি)', 'spouseNameEn')),
      h('div', { class: 'row2' }, h('button', { onclick: (e) => busy(e.target, () => dFill('person')) }, '▶ মৃত্যুর তথ্য বসান'), fromFixBtn('person')),
      lookupBox('death-spouse')),

    deathGeoCard(),

    card('আবেদনকারীর তথ্য',
      h('div', { class: 'grid' },
        F(dx, 'আবেদনাধীন ব্যক্তির সহিত সম্পর্ক', 'relation', { tag: 'select', options: REL_OPTS, on: () => state.render() }),
        ...(['father', 'mother'].includes(dx.relation) ? [] : [h('div', { class: 'wide', style: 'font-weight:700' }, 'পিতা,মাতা ব্যতিরেকে অন্য কেহ হইলে'),
          F(dx, 'জন্ম নিবন্ধন নম্বর', 'appBrn'), F(dx, 'জন্ম তারিখ', 'appDob', { ph: 'DD/MM/YYYY' }),
          F(dx, 'আবেদনকারীর নাম', 'appNameEn', { ph: 'নাম ইংরেজি', wide: true })]),
        ),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: dx.declare !== false, onchange: (e) => { dx.declare = e.target.checked; } }),
        ' আমি সজ্ঞানে শপথপূর্বক ঘোষণা করিতেছি যে, উপরোক্ত যাবতীয় তথ্য সঠিক এবং নিবন্ধনাধীন ব্যক্তির অন্য কোথাও মৃত্যু নিবন্ধন হয় নাই।'),
      h('div', { class: 'row2' }, h('button', { onclick: (e) => busy(e.target, () => dFill('applicant')) }, '▶ আবেদনকারীর তথ্য বসান'), fromFixBtn('applicant')),
      lookupBox('death-app'),
      null),

    docsCard('মৃত্যু নিবন্ধনের ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)', 'death'),

    contactCard({ o: dx, keys: { phone: 'phone', otp: 'otp', email: 'email' }, live: () => send({ type: 'deathFill', d: dData(), sections: ['applicant'], opts: { delay: 0 } }), onFillAll: () => dAll(), onFillContact: () => dFill('applicant') }),

    h('button', { class: 'full', onclick: (e) => busy(e.target, () => dAll()) }, '▶ সব তথ্য একসাথে বসান (বিবরণ, ঠিকানা, আবেদনকারী)'),
    state.report.length ? card('ফলাফল', repList(state.report)) : null,
    h('button', { class: 'dan clr-fab', onclick: async () => { await S.docsClear('death'); state.dx = {}; state.dxGeo = null; state.report = []; state.render(); } }, '⟲ সব খালি'),
    footer());
}
