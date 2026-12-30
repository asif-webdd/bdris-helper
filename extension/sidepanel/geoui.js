// ঠিকানার ধাপে-ধাপে ড্রপডাউন: অপশন সাইটের ফর্ম থেকে আসে; দেশ+বিভাগ আগে, একটি বাছলেই পরেরটি দেখা যায়।
// প্যানেলে বাছলে সাইটের ফর্মেও একই মান বসে (দেশ ডিফল্ট বাংলাদেশ)।
import { state, h, send, F, resolveVillage } from './ui.js';
import * as S from './store.js';

export const GEO_KEYS = ['division', 'district', 'upazila', 'union', 'ward'];
export const GEO_LABELS = { division: 'বিভাগ', district: 'জেলা', upazila: 'সিটি কর্পোরেশন, ক্যান্টনমেন্ট/উপজেলা', union: 'পৌরসভা/ইউনিয়ন', ward: 'ওয়ার্ড' };
export const newGeo = () => ({ levels: null, sig: '', busy: false, failAt: 0 });
const isBd = (c) => !c || /বাংলাদেশ|bangladesh/i.test(c);
const sigOf = (a) => JSON.stringify(['country', ...GEO_KEYS].map((k) => a[k] || ''));

// key = ঠিকানার ধরন (birth/perm/prsnt/death/deathRes); a = ঠিকানার ডেটা অবজেক্ট
export async function geoSync(g, a, key, noEnable) {
  const values = { country: a.country || 'বাংলাদেশ' }; for (const k of GEO_KEYS) values[k] = a[k] || '';
  const sig = sigOf(a);
  if (g.busy || g.sig === sig || Date.now() - g.failAt < 6000) return;
  if (g.lastSig !== sig) { g.lastSig = sig; g.tries = 0; }
  g.busy = true;
  try {
    const r = await send({ type: 'geoChain', key: key || 'birth', values, noEnable: !!noEnable });
    if (r && r.ok && r.levels && ((r.levels.division && r.levels.division.length) || (r.levels.country && r.levels.country.length))) {
      g.levels = r.levels; g.err = r.err; g.sig = sig;
      // বিভাগ/জেলা বাছা কিন্তু পরের স্তরের তালিকা আসেনি (সাইট ধীর) — নিজে থেকে কয়েকবার আবার চেষ্টা
      const L = r.levels, miss = (a.division && !(L.district && L.district.length)) || (a.district && !(L.upazila && L.upazila.length));
      if (miss && (g.tries || 0) < 3) { g.tries = (g.tries || 0) + 1; g.sig = ''; g.failAt = 0; setTimeout(() => state.render(), 1800); }
    }
    else { g.levels = null; g.failAt = Date.now(); }
  } catch { g.levels = null; g.failAt = Date.now(); }
  finally { g.busy = false; state.render(); }
}

export function geoFields(g, a, persist) {
  const L = g.levels, n = S.norm;
  const reset = () => { g.sig = ''; persist && persist(); state.render(); };
  if (!L) return [h('label', { class: 'f wide' }, 'দেশ', h('select', { disabled: true }, h('option', {}, 'বাংলাদেশ'))),
    ...GEO_KEYS.map((k) => F(a, GEO_LABELS[k], k, { type: k === 'ward' ? 'number' : 'text', wide: k === 'upazila' }))];   // সাইটের ফর্ম না পেলে সাধারণ ঘর
  const out = [];
  // দেশ
  const copts = L.country || [], ccur = a.country || 'বাংলাদেশ';
  const cel = h('select', {}, ...(copts.length ? copts : [{ text: 'বাংলাদেশ' }]).map((o) => h('option', { value: o.text }, o.text)));
  const chit = copts.find((o) => n(o.text) === n(ccur)) || copts.find((o) => isBd(o.text) && isBd(ccur));
  cel.value = chit ? chit.text : (copts[0] ? copts[0].text : 'বাংলাদেশ');
  cel.disabled = !copts.length;
  cel.onchange = () => { a.country = cel.value; for (const k of GEO_KEYS) delete a[k]; reset(); };
  out.push(h('label', { class: 'f wide' }, 'দেশ', cel));
  if (!isBd(a.country)) return out;
  const same = (k, x, y) => (k === 'ward' ? S.digits(x) === S.digits(y) : n(x) === n(y));
  const hasOpts = (k) => !!(L[k] && L[k].length);
  const unionSkipped = !!a.upazila && g.sig === sigOf(a) && !hasOpts('union') && hasOpts('ward');
  const shown = { division: true, district: !!a.division, upazila: !!a.district, union: !!a.upazila && !unionSkipped, ward: !!a.union || unionSkipped || (!!a.upazila && hasOpts('ward')) };
  for (const k of GEO_KEYS.filter((x) => shown[x])) {
    const cur = a[k] || '', opts = L[k] || [];
    const el = h('select', {}, h('option', { value: '' }, '— বাছুন —'));
    const hit = opts.find((o) => cur && same(k, o.text, cur));
    for (const o of opts) el.append(h('option', { value: o.text }, o.text));
    if (cur && !hit) el.append(h('option', { value: cur }, cur));
    el.value = hit ? hit.text : cur;
    el.onchange = () => {
      a[k] = k === 'ward' ? (S.digits(el.value) || el.value) : el.value;
      for (const d of GEO_KEYS.slice(GEO_KEYS.indexOf(k) + 1)) delete a[d];
      reset();
    };
    out.push(h('label', { class: 'f' + (k === 'upazila' ? ' wide' : '') }, GEO_LABELS[k], el));
  }
  if (g.busy || (g.tries && g.sig === '')) out.push(h('div', { class: 'mu wide' }, '⏳ সাইট থেকে তালিকা আসছে…'));
  return out;
}

// ঠিকানা ট্যাবে সংরক্ষিত ঠিকানা থেকে বেছে এই কার্ডের ঘরগুলোতে আনা (যেকোনো ট্যাবে ব্যবহারযোগ্য)
export function savedPicker(a, g, persist) {
  const vs = state.data.villages || [];
  if (!vs.length) return h('div', { class: 'mu' }, 'ঠিকানা ট্যাবে কোনো ঠিকানা সংরক্ষিত নেই।');
  const el = h('select', {}, h('option', { value: '' }, '📍 ঠিকানা ট্যাব থেকে বাছুন…'),
    ...vs.map((x) => h('option', { value: x.id }, [x.villageBn || x.villageEn, x.union, x.upazila].filter(Boolean).join(' · '))));
  el.onchange = () => {
    const x = vs.find((y) => y.id === el.value); if (!x) return;
    const r = resolveVillage(x); delete r.id; delete r.ids;
    for (const k of Object.keys(a)) delete a[k];
    Object.assign(a, { country: 'বাংলাদেশ' }, r);
    g.sig = ''; persist && persist(); state.render();
  };
  return h('label', { class: 'f wide' }, 'সংরক্ষিত ঠিকানা ব্যবহার', el);
}
