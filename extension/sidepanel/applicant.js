// "আবেদনকারী ও যোগাযোগ" কার্ড — নতুন আবেদন ও সংশোধন ট্যাবে একই।
// keys: ঘরগুলোর কী (o এর ভেতরে; 'a.b' ধরনের পথও চলে)। otp শুধু ব্যবহারকারীর টাইপ করা কোড সাইটের ঘরে বসায়।
import { state, h, send, toast, busy, F, card } from './ui.js';
import * as S from './store.js';
import { startLookup, lookupBox } from './lookup.js';
import { ensureActive, chargeSubmit, newId } from './auth.js';

export const RELATIONS = [['FATHER', 'পিতা'], ['MOTHER', 'মাতা'], ['SELF', 'নিজ'], ['GRANDFATHER', 'পিতামহ'], ['GRANDMOTHER', 'পিতামহী'], ['MATERNALGRANDFATHER', 'মাতামহ'], ['MATERNALGRANDMOTHER', 'মাতামহী'], ['GUARDIAN', 'অভিভাবক'], ['OTHERS', 'অন্যান্য']];
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((x, k) => (x[k] = x[k] || {}), o); t[last] = v; };

const autoName = {};   // id → শেষ স্বয়ংক্রিয় নাম (ব্যবহারকারী বদলালে আর ওভাররাইট হবে না)

// OTP ঘর + "যোগ" (ব্যবহারকারীর টাইপ করা কোড সাইটের ঘরে)
export function otpField(o, key) {
  return h('label', { class: 'f wide' }, 'মোবাইল নম্বর (OTP)',
    h('div', { class: 'cprow' },
      h('input', { value: get(o, key) || '', placeholder: 'মোবাইলে আসা OTP', inputmode: 'numeric', oninput: (e) => set(o, key, e.target.value) }),
      h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => {
        const code = String(get(o, key) || '').trim();
        if (!code) throw new Error('আগে OTP লিখুন');
        const r = await send({ type: 'otpSet', code });
        if (!r.ok) throw new Error(r.msg || 'OTP ঘর পাওয়া যায়নি');
        toast('✔ OTP সাইটের ঘরে বসেছে');
      }) }, 'যোগ')));
}

// সাইটের নিজস্ব সাবমিট বাটন (যে ধাপে যেটি দেখা যায়: সাবমিট / প্রিভিউ-সাবমিট) চাপে
export function submitBtn(o, otpKey, fillAll) {
  return h('button', { class: 'full', style: 'margin-top:10px', onclick: (e) => busy(e.target, async () => {
    if (!String(get(o, otpKey) || '').trim()) throw new Error('আগে "ওটিপি পাঠান" চেপে আসা OTP লিখুন');
    if (!confirm('প্যানেলের সব তথ্য সাইটে বসিয়ে এখনই সাবমিট করবেন? তথ্য, ঘোষণা ও OTP ঠিক আছে কি দেখে নিন।')) return;
    await ensureActive();           // মেয়াদ/ব্যালেন্স না থাকলে সাবমিট নয়
    if (fillAll) await fillAll();   // সব তথ্য সাইটে বসিয়ে তারপর সাবমিট
    const sid = newId();
    const r = await send({ type: 'submitForm', code: String(get(o, otpKey) || '').trim() });
    if (!r.ok) throw new Error(r.msg || 'সাবমিট বাটন পাওয়া যায়নি');   // ক্লিক না হলে চার্জ নেই
    let note = '';
    try { const c = await chargeSubmit(sid, 'ফর্ম সাবমিট'); if (c.queued) note = ' (চার্জ পরে কাটবে — ইন্টারনেট নেই)'; else { if (window.__accUpdate) window.__accUpdate(c.status); if (c.charged) note = ' — ৳' + c.charged + ' কাটা হয়েছে'; } }
    catch (e) { note = ' — চার্জ ব্যর্থ: ' + e.message; }
    toast('সাইটের সাবমিট বাটন চাপা হয়েছে ✔' + note + ' — সাইটের বার্তা দেখুন', 7000);
  }) }, '✔ সাবমিট');
}

const CONTACT_TITLE = 'বাংলাদেশের ক্ষেত্রে মোবাইল নম্বরে ও বিদেশে অবস্থিত বাংলাদেশ দুতাবাসের ক্ষেত্রে ইমেইলে যাচাইকরন ওটিপি যাবে।';

// মোবাইল / OTP / ইমেইল / সাবমিট — আলাদা কার্ড (সব ট্যাবে একই)
export function contactCard(cfg) {
  const { o, keys: K } = cfg;
  let t = 0;
  const live = () => { clearTimeout(t); if (cfg.live) t = setTimeout(() => { Promise.resolve(cfg.live()).catch(() => {}); }, 700); };   // টাইপ থামলে সাইটের ঘরে নিঃশব্দে বসে
  const c = card(null,
    h('div', { class: 'ct', style: 'font-size:12.5px;line-height:1.5;font-weight:600' }, CONTACT_TITLE),
    h('div', { class: 'grid' },
      h('label', { class: 'f wide' }, 'মোবাইল নম্বর',
        h('div', { class: 'cprow' },
          h('input', { type: 'tel', value: get(o, K.phone) || '', oninput: (e) => { set(o, K.phone, e.target.value); live(); } }),
          h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => {
            if (cfg.onFillAll) await cfg.onFillAll();      // সাইট আগে সব তথ্য যাচাই করে, তাই সব বসিয়ে নেওয়া হয়
            else if (cfg.onFillContact) await cfg.onFillContact();
            const r = await send({ type: 'sendOtpClick' });
            if (!r.ok) throw new Error(r.msg || 'ওটিপি পাঠানো যায়নি');
            toast('সাইটের "ওটিপি পাঠান" চাপা হয়েছে — সাইটের বার্তা দেখুন, আসা OTP নিচে লিখুন', 7000);
          }) }, 'ওটিপি পাঠান'))),
      otpField(o, K.otp),
      h('label', { class: 'f wide' }, 'ইমেইল', h('input', { type: 'email', value: get(o, K.email) || '', oninput: (e) => { set(o, K.email, e.target.value); live(); } }))),
    submitBtn(o, K.otp, cfg.onFillAll));
  c.classList.add('subcard');
  return c;
}

// cfg: { id, title, o, keys:{relation,name,brn,dob,phone,otp,email}, onFill(), onFromMain() → মূল ব্যক্তি থেকে, selfName() → মূল ব্যক্তির ইংরেজি নাম, onFillContact() }
// ফেরত: [আবেদনকারী কার্ড, যোগাযোগ কার্ড]
export function applicantCard(cfg) {
  const { o, keys: K, id } = cfg;
  if (!get(o, K.relation)) set(o, K.relation, 'OTHERS');   // ডিফল্ট: অন্যান্য
  const self = get(o, K.relation) === 'SELF';
  if (self && cfg.selfName) {                                // নিজ হলে মূল ব্যক্তির নামই আবেদনকারীর নাম
    const nm = String(cfg.selfName() || '').toUpperCase(), cur = get(o, K.name) || '';
    if (nm && (!cur || cur === autoName[id])) { set(o, K.name, nm); autoName[id] = nm; cfg.save && cfg.save(); }
  }
  const fromLookup = async (person) => {
    const en = String(person.nameEn || '').toUpperCase();
    if (!en) throw new Error('এই ব্যক্তির ইংরেজি নাম পাওয়া যায়নি');
    set(o, K.name, en); cfg.save && cfg.save();
    toast('✔ আবেদনকারীর নাম এসেছে: ' + en);
  };
  const first = card(cfg.title,
    h('div', { class: 'grid' },
      F(o, 'আবেদনাধীন ব্যক্তির সহিত সম্পর্ক', K.relation, { tag: 'select', options: RELATIONS, on: () => { cfg.save && cfg.save(); state.render(); } }),
      F(o, 'আবেদনকারীর নাম (ইংরেজি)', K.name, { ph: 'NAME IN ENGLISH' }),
      self ? null : F(o, '(অন্য হলে) আবেদনকারীর জন্ম নিবন্ধন নং', K.brn),
      self ? null : F(o, 'আবেদনকারীর জন্ম তারিখ', K.dob, { ph: 'DD/MM/YYYY' })),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !o.noDeclare, onchange: (e) => { o.noDeclare = !e.target.checked; cfg.save && cfg.save(); } }),
      ' "আমি সজ্ঞানে ঘোষণা করিতেছি…" চেকবক্স নিজে টিক হবে'),
    h('div', { class: 'row2' },
      h('button', { onclick: (e) => busy(e.target, () => cfg.onFill()) }, '▶ আবেদনকারীর তথ্য বসান'),
      self ? null : h('button', { class: 'sec', onclick: (e) => busy(e.target, async () => {
        const brn = get(o, K.brn), dob = get(o, K.dob);
        if (brn && dob) return startLookup(id, brn, dob, fromLookup);   // BRN+DOB থাকলে: Captcha → নাম
        return cfg.onFromMain();                                         // নইলে সংশোধন ট্যাবের মূল ব্যক্তি থেকে
      }) }, '🔎 E-verify তথ্য')),
    self ? null : lookupBox(id));
  return [first, cfg.between || null, contactCard(cfg)];
}
