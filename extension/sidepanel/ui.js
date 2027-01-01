// সব ট্যাবের সাধারণ সহায়ক: state, DOM, পেজ-যোগাযোগ, ডায়ালগ, ডকুমেন্ট কার্ড
import * as S from './store.js';
import * as OCR from './ocr.js';

export const $ = (s, r = document) => r.querySelector(s);
export const FILES = ['content/dom.js', 'content/geo.js', 'content/birth.js', 'content/scrape.js', 'content/extra.js', 'content/correction.js', 'content/death.js', 'content/main.js'];
export const state = { data: null, tab: 'new', ping: null, report: [], q: '', open: null, render: () => {}, ocr: null, verify: null, vsig: '', newDraft: null };

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
export const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));

let toastT;
const ICO = {
  camera: '<path d="M14.5 4h-5L7.5 6.5H5A2.5 2.5 0 0 0 2.5 9v8.5A2.5 2.5 0 0 0 5 20h14a2.5 2.5 0 0 0 2.5-2.5V9A2.5 2.5 0 0 0 19 6.5h-2.5z"/><circle cx="12" cy="13" r="3.6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  fold: '<path d="M7 9l5-5 5 5"/><path d="M7 15l5 5 5-5"/>',
  unfold: '<path d="M7 4l5 5 5-5"/><path d="M7 20l5-5 5 5"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
};
export function ico(name, cls = '') {
  const s = document.createElement('span'); s.className = 'ic ' + cls;
  s.innerHTML = `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[name] || ''}</svg>`;
  return s;
}
export function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}
export async function busy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } catch (e) { toast('ত্রুটি: ' + (e.message || e), 6500); } finally { btn.disabled = false; }
}

// ---------- পেজ যোগাযোগ ----------
export async function findTab() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (t && /^https:\/\/bdris\.gov\.bd\//.test(t.url || '')) return t;
  const all = await chrome.tabs.query({ url: 'https://bdris.gov.bd/*' });
  all.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return all[0] || null;
}
// E-verify (everify.bdris.gov.bd) ট্যাব: সক্রিয় হলে সেটি, নইলে সর্বশেষ খোলা
export async function findVerifyTab() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (t && /^https:\/\/everify\.bdris\.gov\.bd\//.test(t.url || '')) return t;
  const all = await chrome.tabs.query({ url: 'https://everify.bdris.gov.bd/*' });
  all.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return all[0] || null;
}
export async function send(msg, tabId) {
  const verify = msg.type === 'scrapeVerify' || msg.type === 'pingVerify';
  const t = tabId ? { id: tabId } : verify ? await findVerifyTab() : await findTab();
  if (!t) throw new Error(verify ? 'E-verify (everify.bdris.gov.bd) এর কোনো ট্যাব খোলা নেই — আগে সেখানে ফলাফল পেজ খুলুন' : 'bdris.gov.bd এর কোনো ট্যাব খোলা নেই');
  if (msg.type === 'pingVerify') msg = { type: 'ping' };
  let r;
  try { r = await chrome.tabs.sendMessage(t.id, msg); }
  catch (e) {
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: FILES });
    r = await chrome.tabs.sendMessage(t.id, msg);
  }
  if (!r || r.ok === false) throw new Error((r && (r.error || r.msg)) || 'পেজ থেকে উত্তর আসেনি');
  return r;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// ট্যাব লোড শেষ হওয়ামাত্র (ইভেন্টে) ফেরে; পোলিং-এর অপেক্ষা নেই
function waitTab(id, test, ms = 30000) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; chrome.tabs.onUpdated.removeListener(on); clearTimeout(to); resolve(v); };
    const on = (tid, info, tab) => { if (tid === id && info.status === 'complete' && test(tab.url || '')) fin(tab); };
    chrome.tabs.onUpdated.addListener(on);
    const to = setTimeout(() => fin(null), ms);
    chrome.tabs.get(id).then((c) => { if (c.status === 'complete' && test(c.url || '')) fin(c); }).catch(() => {});
  });
}
// কনটেন্ট স্ক্রিপ্ট সাড়া দেওয়ামাত্র এগোনো (স্থির sleep নয়)
async function waitContent(ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const p = await send({ type: 'ping' }); if (p) return p; } catch (e) { /* এখনও তৈরি নয় */ } await sleep(80); }
  return null;
}
// ===== সহায়ক ট্যাব: ব্যবহারকারীর ফর্ম-পেজ না ছেড়ে, পেছনে আলাদা ট্যাবে সংশোধন পেজ খুলে BRN+DOB+Captcha দিয়ে ব্যক্তির তথ্য আনা =====
export async function openHelper() {
  if (state.helperId) { try { const t = await chrome.tabs.get(state.helperId); if (/bdris\.gov\.bd\/br\/correction/.test(t.url || '')) return state.helperId; } catch { /* বন্ধ হয়ে গেছে */ } state.helperId = null; }
  const t = await chrome.tabs.create({ url: 'https://bdris.gov.bd/', active: !!state.helperActive });
  state.helperId = t.id;
  const fail = async (msg) => { await closeHelper(); throw new Error(msg); };
  let loaded = null;
  for (let i = 0; i < 4 && !loaded; i++) {   // ক্ষণিক নেটওয়ার্ক ত্রুটিতে (chrome-error) আবার চেষ্টা
    loaded = await waitTab(t.id, (u) => /^https:\/\/bdris\.gov\.bd\//.test(u), i === 3 ? 20000 : 6000);
    if (!loaded) { try { const c = await chrome.tabs.get(t.id); if (!/^https:\/\/bdris\.gov\.bd\//.test(c.url || c.pendingUrl || '')) await chrome.tabs.update(t.id, { url: 'https://bdris.gov.bd/' }); } catch { break; } }
  }
  if (!loaded) await fail('bdris.gov.bd খুলতে দেরি হচ্ছে — ইন্টারনেট দেখে আবার চেষ্টা করুন');
  const go = async (force) => {
    const w = waitTab(t.id, (u) => /\/br\/correction/.test(u), force ? 15000 : 20000);
    for (let i = 0; i < 25; i++) { try { await send({ type: 'siteNav', path: '/br/correction', force }, t.id); break; } catch { await sleep(300); } }
    return w;
  };
  let c = await go(); if (!c) c = await go('assign');
  if (!c) await fail('সংশোধন পেজ খোলা যায়নি — bdris-এ লগইন লাগতে পারে');
  for (let i = 0; i < 40; i++) { try { const r = await send({ type: 'corrCaptcha' }, t.id); if (r) return t.id; } catch { /* ফর্ম তৈরি হয়নি */ } await sleep(300); }
  return t.id;
}
export async function closeHelper() { const id = state.helperId; state.helperId = null; if (id) { try { await chrome.tabs.remove(id); } catch { /* ignore */ } } }

// সাইটের ভেতরের পেজ খোলা: হোমপেজ → লিংক/মেনু (Referer সহ)। সরাসরি URL-এ সাইট "Please type on browser" দেখায়
export async function goSite(path, re) {
  let t = await findTab();
  if (!t) { t = await chrome.tabs.create({ url: 'https://bdris.gov.bd/', active: true }); await waitTab(t.id, () => true); await waitContent(); }
  else await chrome.tabs.update(t.id, { active: true });
  let st = null; try { st = await send({ type: 'ping' }); } catch (e) { /* কনটেন্ট স্ক্রিপ্ট নেই */ }
  if (st && re.test(st.url) && !st.blocked) return t.id;
  const onSite = (x) => x && !x.blocked && /^https:\/\/bdris\.gov\.bd\//.test(x.url);
  const home = async () => { await chrome.tabs.update(t.id, { url: 'https://bdris.gov.bd/' }); await waitTab(t.id, (u) => /^https:\/\/bdris\.gov\.bd\//.test(u)); st = await waitContent(); };
  // সাইটের যেকোনো পেজে থাকলে হোমপেজ হয়ে ঘোরা লাগে না: সরাসরি এখান থেকেই মেনু/লিংকে যাওয়া (১টি লোড)
  if (!onSite(st)) await home();
  const go = async (force) => {
    const w = waitTab(t.id, (u) => re.test(u), force ? 15000 : 20000);
    try { await send({ type: 'siteNav', path, force }); } catch (e) { /* নেভিগেশনে পেজ বদলালে উত্তর আসে না */ }
    return w;
  };
  let c = await go();
  let p = c ? await waitContent() : null;
  if (c && p && p.blocked) { await home(); c = await go(); p = c ? await waitContent() : null; }   // আটকালে শুধু তখনই হোমপেজ হয়ে আবার
  if (!c) {   // লিংকে না গেলে: নতুন ট্যাবে খুলে থাকলে সেটি নেওয়া, নইলে পেজ থেকেই location সেট করে আবার চেষ্টা
    const other = (await chrome.tabs.query({ url: 'https://bdris.gov.bd/*' })).find((x) => re.test(x.url || ''));
    if (other) { await chrome.tabs.update(other.id, { active: true }); await waitTab(other.id, () => true); await waitContent(); return other.id; }
    if (!(await send({ type: 'hello' }).then((x) => x && x.blocked).catch(() => false))) { c = await go('assign'); p = c ? await waitContent() : null; }
  }
  if (!c) {
    let now = ''; try { now = (await chrome.tabs.get(t.id)).url || ''; } catch (e) { /* ignore */ }
    throw new Error('পেজ খোলা যায়নি (এখন: ' + now.replace(/^https?:\/\//, '').slice(0, 60) + ')। bdris-এ লগইন লাগতে পারে — হোমপেজের মেনু থেকে নিজে খুলুন, তারপর আবার চেষ্টা করুন');
  }
  if (p && p.blocked) throw new Error('সাইট এই লিংক আটকে দিচ্ছে ("Please type on browser")। হোমপেজের মেনু থেকে নিজে এই ফর্মটি এ'+'ক্সটেনশনে খুলুন, তারপর আবার চেষ্টা করুন');
  return t.id;
}

// AI কোম্পানির অনুমতি অবশ্যই সরাসরি বাটন-ক্লিকে চাইতে হয় (ফাইল বাছাইয়ের পরে চাইলে Chrome ত্রুটি দেয়)
export async function ensureGemini() {
  const cfg = state.data.settings;
  if (!OCR.activeProviders(cfg).length) return 'nokey';
  const miss = await OCR.missingHosts(cfg);
  if (!miss.length) return 'ok';
  return (await chrome.permissions.request({ origins: miss })) ? 'granted' : 'denied';
}

// লেখা → A4 আকারের JPEG পাতা (সাইট শুধু ছবি নেয়)। বাংলা লেখা ব্রাউজারের ফন্টে আঁকা হয়
export async function textToImages(text, title = '') {
  const W = 1240, H = 1754, M = 110, FS = 30, LH = 46;
  const fam = '"Noto Sans Bengali","Kalpurush","Nirmala UI",system-ui,sans-serif';
  try { await document.fonts.load(`${FS}px ${fam}`, 'অআকখ'); } catch (e) { /* ignore */ }
  const pages = []; let c, x, y;
  const newPage = () => { c = document.createElement('canvas'); c.width = W; c.height = H; x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000'; x.textBaseline = 'top'; x.font = `${FS}px ${fam}`; y = M; pages.push(c); };
  newPage();
  if (title) { x.font = `bold ${FS + 8}px ${fam}`; x.fillText(title, M, y); y += LH * 1.7; x.font = `${FS}px ${fam}`; }
  const lines = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    let line = '';
    for (const tok of para.split(' ')) {
      const t = line ? line + ' ' + tok : tok;
      if (x.measureText(t).width <= W - 2 * M) { line = t; continue; }
      if (line) lines.push(line);
      line = tok;
      while (x.measureText(line).width > W - 2 * M && line.length > 1) { let k = line.length; while (k > 1 && x.measureText(line.slice(0, k)).width > W - 2 * M) k--; lines.push(line.slice(0, k)); line = line.slice(k); }
    }
    lines.push(line);
  }
  for (const ln of lines) { if (y + LH > H - M) newPage(); if (ln) x.fillText(ln, M, y); y += LH; }
  return Promise.all(pages.map((cv) => new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85))));
}

export function applyTheme(t) {
  const r = document.documentElement;
  if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
}

export const KEYBN = {
  div: 'বিভাগ', dist: 'জেলা', upazila: 'উপজেলা', union: 'ইউনিয়ন', ward: 'ওয়ার্ড', area: 'অঞ্চল', country: 'দেশ',
  villageBn: 'গ্রাম/পাড়া/মহল্লা (বাংলায়)', villageEn: 'গ্রাম (En)', postOfcBn: 'ডাকঘর', postOfcEn: 'ডাকঘর (En)', postCode: 'পোস্টকোড', houseBn: 'বাসা/সড়ক', houseEn: 'House/Road',
  birth: 'জন্মস্থান', perm: 'স্থায়ী', prsnt: 'বর্তমান', death: 'মৃত্যু স্থানের ঠিকানা', deathRes: 'মৃত্যুর সময় বসবাসের ঠিকানা',
  father: 'পিতা', mother: 'মাতা', office: 'অফিস', relation: 'সম্পর্ক', phone: 'ফোন', email: 'ইমেইল', gender: 'লিঙ্গ', thChild: 'কততম সন্তান',
  personFirstNameBn: 'নাম (বাংলা-প্রথম)', personLastNameBn: 'নাম (বাংলা-শেষ)', personFirstNameEn: 'Name (first)', personLastNameEn: 'Name (last)', personBirthDate: 'জন্ম তারিখ', personNid: 'NID',
  nationality: 'জাতীয়তা', verify: 'Verify', fatherBrn: 'পিতার জন্ম নিবন্ধন', motherBrn: 'মাতার জন্ম নিবন্ধন',
};
export function repList(rep) {
  if (!rep || !rep.length) return null;
  const okN = rep.filter((r) => r.ok).length;
  return h('div', { class: 'rep-wrap' }, h('div', { class: 'mu' }, `সফল ${okN} / ${rep.length}`),
    h('ul', { class: 'rep' }, rep.map((r) => {
      const label = String(r.k).split(':').map((p) => KEYBN[p] || p).join(' › ');
      return h('li', { class: r.ok ? 'ok' : 'bad' }, (r.ok ? '✔ ' : '✘ ') + label + (r.msg ? ' — ' + r.msg : ''));
    })));
}

// obj-এর path-এ বাঁধা ইনপুট
export function F(obj, label, path, o = {}) {
  const el = h(o.tag || 'input', { type: o.type || 'text', placeholder: o.ph || '' });
  if (o.options) o.options.forEach(([v, t]) => el.append(h('option', { value: v }, t)));
  el.value = S.getPath(obj, path) ?? '';
  // শুধু ব্যক্তির নামের ইংরেজি ঘর: ছোট হাতের লিখলেও বড় হাতের (UPPERCASE) হবে; অন্য ঘর যেমন লেখা তেমনই
  const en = /(name|first|last|father|mother)En$/i.test(String(path)) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.type === 'text';
  if (en && el.value) { el.value = el.value.toUpperCase(); S.setPath(obj, path, el.value); }
  el.oninput = el.onchange = () => {
    if (en) { const u = el.value.toUpperCase(); if (u !== el.value) { const a = el.selectionStart, b = el.selectionEnd; el.value = u; try { el.setSelectionRange(a, b); } catch { /* ignore */ } } }
    S.setPath(obj, path, el.value); if (o.on) o.on(el.value);
  };
  return h('label', { class: 'f' + (o.wide ? ' wide' : '') }, label, el);
}

// অ্যাকর্ডিয়ন কার্ড: শিরোনাম থাকলে ক্লিকে খোলে/বন্ধ হয়; একাধিক একসাথে খোলা থাকতে পারে; অবস্থা মনে রাখে।
// বন্ধ থাকলেও ভেতরের ইনপুট DOM-এ থাকে (শুধু লুকানো), তাই তথ্য পড়া/বসানো বিঘ্নিত হয় না।
const accGet = () => { try { return JSON.parse(localStorage.getItem('acc') || '{}'); } catch { return {}; } };
const accSet = (k, v) => { try { const a = accGet(); a[k] = v ? 1 : 0; localStorage.setItem('acc', JSON.stringify(a)); } catch { /* ignore */ } };
export function card(title, ...kids) {
  const off = (() => { try { return localStorage.getItem('accOff') === '1'; } catch { return false; } })();
  if (!title || off) return h('section', { class: 'card' }, title ? h('div', { class: 'ct' }, title) : null, ...kids);
  const label = typeof title === 'string' ? title : (title.textContent || '');
  const key = state.tab + '|' + label;
  const saved = accGet()[key];
  const open = saved === 1;
  const sec = h('section', { class: 'card fold' + (open ? ' open' : '') + (saved === undefined ? ' auto' : '') });
  sec.dataset.k = key;
  const head = h('button', { type: 'button', class: 'ct acc-h', 'aria-expanded': String(open) }, ico('chev', 'chev'), h('span', { class: 'at' }, title));
  head.onclick = () => { const o = !sec.classList.contains('open'); sec.classList.toggle('open', o); sec.classList.remove('auto'); head.setAttribute('aria-expanded', String(o)); accSet(key, o); };
  sec.append(head, h('div', { class: 'cb' }, ...kids));
  return sec;
}
// ভিউ আঁকার পর: প্রথম কার্ড (ও ভেতরের কার্ড) ডিফল্টে খোলা, উপরে "সব খুলুন/বন্ধ" বার
export function enhanceAccordion(view) {
  const all = [...view.querySelectorAll('.card.fold')];
  const fb = document.getElementById('accFab'); if (!all.length) { if (fb) fb.hidden = true; return; }
  const top = all.filter((c) => !c.parentElement.closest('.card.fold'));
  const openIt = (c, o) => { c.classList.toggle('open', o); const b = c.querySelector(':scope > .acc-h'); if (b) b.setAttribute('aria-expanded', String(o)); };
  all.forEach((c) => { if (c.classList.contains('auto') && (state.tab === 'fix' || c.parentElement.closest('.card.fold'))) openIt(c, true); });
  if (top[0] && top[0].classList.contains('auto')) openIt(top[0], true);
  let fab = document.getElementById('accFab');
  if (!fab) {
    fab = h('button', { type: 'button', id: 'accFab', class: 'fab fab-top' });
    document.body.appendChild(fab);
    fab.onclick = () => { const L = fab._all || []; const anyClosed = L.some((c) => !c.classList.contains('open')); L.forEach((c) => { openIt(c, anyClosed); accSet(c.dataset.k, anyClosed); c.classList.remove('auto'); }); syncFab(); };
  }
  fab._all = all;
  const syncFab = () => { const anyClosed = all.some((c) => !c.classList.contains('open')); fab.replaceChildren(ico(anyClosed ? 'unfold' : 'fold')); fab.title = anyClosed ? 'সব খুলুন' : 'সব বন্ধ'; fab.setAttribute('aria-label', fab.title); };
  fab.hidden = top.length < 2; syncFab();
  view.querySelectorAll('.acc-h').forEach((b) => b.addEventListener('click', () => setTimeout(syncFab, 0)));
}

export function footer() {
  return h('div', { class: 'foot' }, h('div', { class: 'fb' }, 'জরুরী যোগাযোগ'),
    h('a', { href: 'https://wa.me/8801851706606', target: '_blank', rel: 'noopener' }, 'WhatsApp: 01851706606'));
}

// ---------- ডায়ালগ ফর্ম ----------
export function openForm(title, fields, init) {
  return new Promise((res) => {
    const dlg = $('#dlg'), f = $('#dlgForm');
    f.innerHTML = '';
    const vals = JSON.parse(JSON.stringify(init || {}));
    f.append(h('h3', {}, title));
    const g = h('div', { class: 'grid' });
    for (const fd of fields) {
      if (fd.sep) { g.append(h('h3', { class: 'wide' }, fd.sep)); continue; }
      const inp = h(fd.tag || 'input', { type: fd.type || 'text' });
      inp.value = S.getPath(vals, fd.k) ?? '';
      inp.oninput = () => S.setPath(vals, fd.k, inp.value);
      g.append(h('label', { class: 'f' + (fd.wide ? ' wide' : '') }, fd.label, inp));
    }
    f.append(g, h('div', { class: 'row end' },
      h('button', { class: 'sec', type: 'button', onclick: () => { dlg.close(); res(null); } }, 'বাতিল'),
      h('button', { type: 'button', onclick: () => { dlg.close(); res(vals); } }, 'সংরক্ষণ')));
    dlg.onclose = () => res(null);
    dlg.showModal();
  });
}

// ---------- ঠিকানা: বসানোর জন্য গ্রাম তৈরি ----------
export const resolveVillage = (v, extra) => S.resolveVillage(v, state.data.settings.area, extra);
export const ADDR_TYPES = [['birth', 'জন্মস্থান'], ['perm', 'স্থায়ী'], ['prsnt', 'বর্তমান'], ['death', 'মৃত্যু স্থানের ঠিকানা'], ['deathRes', 'মৃত্যুর সময় বসবাসের ঠিকানা']];

export async function fillAddressTo(keys, village, opts = {}) {
  const s = state.data.settings;
  if (!keys.length) throw new Error('কোন ঠিকানায় বসাবেন তা টিক দিন');
  let all = [];
  for (const k of keys) {
    const r = await send({ type: 'fillAddress', key: k, village: Object.assign({ country: 'বাংলাদেশ' }, village), opts: Object.assign({ delay: s.delay }, opts) });
    all = all.concat(r.report.map((y) => ({ k: y.k, ok: y.ok, msg: y.ok ? '' : `${y.want || ''}${y.want && y.msg ? ' — ' : ''}${y.msg || ''}` })));
  }
  state.report = all;
  const bad = all.filter((y) => !y.ok).length;
  toast(bad ? `${bad}টি ফিল্ড মেলেনি` : 'ঠিকানা পূরণ সম্পন্ন ✔');
  state.render();
}

// ---------- ডকুমেন্ট কার্ড ----------
const MAX = 1900000;
export async function shrink(blob) {
  if (blob.size <= MAX && /image\/(jpeg|png)/.test(blob.type)) return blob;
  const bmp = await createImageBitmap(blob);
  let scale = Math.min(1, 2600 / Math.max(bmp.width, bmp.height)), q = 0.88, out;
  for (let i = 0; i < 8; i++) {
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    out = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (out.size <= MAX) break;
    q = Math.max(0.5, q - 0.08); scale *= 0.85;
  }
  return out;
}
export async function pdfToImages(file) {
  const pdfjs = await import('../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), vp = page.getViewport({ scale: 1.8 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)));
  }
  return out;
}
const b64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

export async function addDocFile(f, type, seq = 0) {
  const blobs = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? await pdfToImages(f) : [f];
  for (let i = 0; i < blobs.length; i++) {
    const b = await shrink(blobs[i]);
    const base = f.name.replace(/\.[^.]+$/, '') + (blobs.length > 1 ? `-p${i + 1}` : '');
    await S.docsPut({ id: S.uid(), name: base + (b.type === 'image/png' ? '.png' : '.jpg'), type: type || S.guessDocType(f.name), blob: b, created: Date.now() + seq + i });
  }
  return blobs.length;
}

export function docsCard(title = 'ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)', scope = 'fix') {
  const list = h('div', {});
  const TYPES = S.docTypesFor(scope);
  const order = (t) => TYPES.findIndex((x) => x[0] === S.typeFor(scope, t));
  async function refresh() {
    const docs = (await S.docsAll(scope)).sort((a, b) => order(a.type) - order(b.type) || a.created - b.created);
    put(list, docs.length ? null : null,
      docs.map((d, i) => {
        const sel = h('select', { class: 'sm' }, TYPES.map(([k, t]) => h('option', { value: k }, t)));
        sel.value = S.typeFor(scope, d.type);
        sel.onchange = async () => { d.type = sel.value; await S.docsPut(d); refresh(); };
        return h('div', { class: 'doc' }, h('img', { src: URL.createObjectURL(d.blob), alt: '' }),
          h('div', { class: 'di' }, h('div', { class: 'm' }, `${i + 1}. ${d.name} · ${(d.blob.size / 1024).toFixed(0)} KB`, d.sent ? h('span', { style: 'color:#1f6b45;font-weight:700' }, ' · ✔ আপলোড হয়েছে ') : null, d.sent ? h('a', { href: '#', onclick: async (ev) => { ev.preventDefault(); d.sent = 0; await S.docsPut(d); refresh(); } }, 'আবার পাঠাতে') : null), sel),
          h('button', { class: 'dan sm', onclick: async () => { await S.docsDel(d.id); refresh(); } }, '✕'));
      }));
  }
  const pick = h('input', { type: 'file', multiple: true, accept: 'image/*,application/pdf,.docx,.txt', hidden: true });
  pick.onchange = async () => {
    try {
      let n = 0, fi = 0;
      const many = pick.files.length > 1, TL = S.docTypesFor(scope);
      for (const f of pick.files) {
        const fidx = fi++;
        if (/\.(docx|txt)$/i.test(f.name)) { // ব্যাখ্যা/আবেদনপত্র: লেখা ছবি হয়ে "সংশোধনের ব্যাখ্যা" টাইপে যায়
          const { readFile } = await import('./reader.js');
          const r = await readFile(f), text = r.rows.map((x) => x.join('  ')).join('\n');
          if (!text.trim()) throw new Error('ফাইলে কোনো লেখা পাওয়া যায়নি');
          const imgs = await textToImages(text, 'সংশোধনের ব্যাখ্যা');
          for (let i = 0; i < imgs.length; i++) await S.docsPut({ id: S.uid(), name: f.name.replace(/\.[^.]+$/, '') + (imgs.length > 1 ? `-p${i + 1}` : '') + '.jpg', type: S.typeFor(scope, 'explanation'), scope, blob: imgs[i], created: Date.now() + n++ });
          continue;
        }
        const blobs = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? await pdfToImages(f) : [f];
        for (let i = 0; i < blobs.length; i++) {
          const b = await shrink(blobs[i]);
          const base = f.name.replace(/\.[^.]+$/, '') + (blobs.length > 1 ? `-p${i + 1}` : '');
          await S.docsPut({ id: S.uid(), name: base + (b.type === 'image/png' ? '.png' : '.jpg'), type: (scope === 'new' && many) ? TL[Math.min(fidx, TL.length - 1)][0] : S.typeFor(scope, S.guessDocType(f.name)), scope, blob: b, created: Date.now() + n++ });
        }
      }
      toast(`${n}টি ডকুমেন্ট যোগ হয়েছে`); pick.value = ''; refresh();
    } catch (e) { toast('ডকুমেন্ট যোগ ব্যর্থ: ' + e.message, 6000); }
  };
  async function attach(btn) {
    await busy(btn, async () => {
      const all = (await S.docsAll(scope)).sort((a, b) => order(a.type) - order(b.type) || a.created - b.created);
      if (!all.length) throw new Error('আগে ডকুমেন্ট যোগ করুন');
      const docs = all.filter((d) => !d.sent);                      // আগেই আপলোড হওয়া ফাইল আবার পাঠানো হয় না
      if (!docs.length) throw new Error('সব ফাইল আগেই আপলোড হয়েছে। নতুন ফাইল যোগ করুন (বা "আবার পাঠাতে" চাপুন)');
      const labelOf = (ty) => (TYPES.find(([k]) => k === ty) || [])[1] || '';
      const items = [], byName = {};
      for (const d of docs) {
        const ty = S.typeFor(scope, d.type), ext = d.blob.type === 'image/png' ? 'png' : 'jpg', nm = `doc${d.id}-${ty.replace(/\W+/g, '_')}.${ext}`;
        byName[nm] = d;
        items.push({ name: nm, kind: ty, label: /^site:/.test(ty) ? labelOf(ty) : '', mime: d.blob.type, size: d.blob.size, d });
      }
      // কোনো সীমা নেই: অনেক ফাইল হলে ব্যাচে (প্রতি ব্যাচে প্রায় ৬ MB) পাঠানো হয়, নইলে মেসেজ-সাইজে আটকে যেত
      const batches = []; let cur = [], sz = 0;
      for (const it of items) { if (cur.length && sz + it.size > 6e6) { batches.push(cur); cur = []; sz = 0; } cur.push(it); sz += it.size; }
      if (cur.length) batches.push(cur);
      let count = 0, typed = 0, started = 0; const untyped = [];
      for (let bi = 0; bi < batches.length; bi++) {
        const files = [];
        for (const it of batches[bi]) files.push({ name: it.name, kind: it.kind, label: it.label, mime: it.d.blob.type, b64: await b64(it.d.blob) });
        const r = await send({ type: 'attach', files });
        count += r.count || 0; typed += r.typed || 0; started += r.started || 0; untyped.push(...(r.untyped || []));
        for (const nm of (r.done || [])) { const d = byName[nm]; if (d) { d.sent = Date.now(); await S.docsPut(d); } }
        if (batches.length > 1) toast(`আপলোড চলছে: ${bi + 1}/${batches.length} ব্যাচ`, 3000);
      }
      const r = { count, typed, started, untyped };
      refresh();
      const extra = r.typed !== undefined ? ` (টাইপ বাছাই ${r.typed}, আপলোড শুরু ${r.started}${r.untyped && r.untyped.length ? '; টাইপ মেলেনি: ' + r.untyped.length + 'টি — সাইটে নিজে বেছে নিন' : ''})` : '';
      toast(`${r.count}টি ডকুমেন্ট ফর্মে সংযুক্ত হয়েছে${extra}। দেখে নিয়ে নিজে জমা দিন ✔`, 7000);
    });
  }
  refresh();
  return card(title, list,
    h('div', { class: 'row' }, h('button', { class: 'sec', onclick: () => pick.click() }, '+ ফাইল যোগ করুন'),
      h('button', { class: 'dan sm', onclick: async () => { if (confirm('সব ডকুমেন্ট মুছবেন?')) { await S.docsClear(scope); refresh(); } } }, 'সব মুছুন')),
    h('button', { class: 'full', onclick: (e) => attach(e.target) }, '▶ ফর্মে ডকুমেন্ট সংযুক্ত করুন'),
    pick);
}

// ক্যামেরা: আলাদা ছোট পপআপে (সাইড প্যানেলে ক্যামেরার অনুমতি-প্রম্পট আসে না; ঠিকানা-বারসহ ছোট উইন্ডো, যাতে Allow দেওয়া যায়)। ছবি এলে handler(File) চলে
export async function openCamera(slot) {
  const g = await ensureGemini();                       // AI-র অনুমতি (বাটন-ক্লিকের মধ্যেই চাইতে হয়)
  if (g === 'granted') toast('AI-এর অনুমতি দেওয়া হয়েছে ✔', 3000);
  await chrome.windows.create({ url: chrome.runtime.getURL('sidepanel/camera.html?slot=' + encodeURIComponent(slot)), type: 'normal', width: 680, height: 820 });
}
const camHandlers = [];
export function onCameraShot(slots, handler) { camHandlers.push([slots, handler]); }
let lastShot = 0;
async function takeShot(shot) {
  if (!shot || !shot.dataUrl || Date.now() - shot.ts > 10 * 60 * 1000 || shot.ts === lastShot) return;
  lastShot = shot.ts;
  const h = camHandlers.find(([slots]) => slots.includes(shot.slot)); if (!h) return;
  await chrome.storage.local.remove('cameraShot');
  const b = await (await fetch(shot.dataUrl)).blob();
  h[1](new File([b], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' }), shot.slot);
}
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.cameraShot && ch.cameraShot.newValue) takeShot(ch.cameraShot.newValue); });
chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m && m.type === 'cameraShot' && m.dataUrl) { takeShot(m); reply({ ok: true }); } });
export async function checkPendingShot() { try { takeShot((await chrome.storage.local.get('cameraShot')).cameraShot); } catch (e) { /* ignore */ } }
