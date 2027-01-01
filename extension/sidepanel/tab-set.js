import * as S from './store.js';
import * as Imp from './importers.js';
import { state, h, put, toast, card, footer, $, ensureGemini, applyTheme } from './ui.js';
import * as Offline from './offline.js';

export function viewSet(v) {
  const offStatus = h('div', { class: 'vbox' }, 'অফলাইন OCR: যাচাই হচ্ছে…');
  Offline.resetAvailability(); Offline.available().then((ok) => { offStatus.textContent = ok ? 'অফলাইন OCR: ইনস্টল আছে ✔ (বাংলা + ইংরেজি)' : 'অফলাইন OCR: ইনস্টল নেই — এক্সটেনশন ফোল্ডারের setup-offline-ocr.bat একবার চালান, তারপর Reload করুন'; offStatus.style.color = ok ? 'var(--ok)' : 'var(--mu)'; });
  const s = state.data.settings;
  const I = (label, get, set, o = {}) => {
    const el = h(o.tag || 'input', { type: o.type || 'text', placeholder: o.ph || '' });
    if (o.options) o.options.forEach(([a, b]) => el.append(h('option', { value: a }, b)));
    if (o.type === 'checkbox') el.checked = !!get(); else el.value = get() ?? '';
    el.onchange = () => set(o.type === 'checkbox' ? el.checked : o.type === 'number' ? +el.value : el.value);
    return o.type === 'checkbox' ? h('label', { class: 'chk wide' }, el, label) : h('label', { class: 'f' + (o.wide ? ' wide' : '') }, label, el);
  };
  put(v,
    card('ডিফল্ট এলাকা (আপনার ইউনিয়ন পরিষদ)',
      h('div', { class: 'grid' },
        I('বিভাগ', () => s.area.division, (x) => (s.area.division = x), { ph: 'যেমন: রাজশাহী' }), I('জেলা', () => s.area.district, (x) => (s.area.district = x)),
        I('উপজেলা', () => s.area.upazila, (x) => (s.area.upazila = x)), I('পৌরসভা/ইউনিয়ন', () => s.area.union, (x) => (s.area.union = x))),
      h('div', { class: 'mu' }, 'গ্রামের তালিকায় এই ঘরগুলো খালি থাকলে এখান থেকে নেওয়া হবে।')),
    card('আবেদন',
      h('div', { class: 'grid' },
        I('ডিফল্ট মোবাইল (OTP)', () => s.phone, (x) => (s.phone = x), { type: 'tel' }), I('ডিফল্ট ইমেইল', () => s.email, (x) => (s.email = x)),
        I('ফিল্ডের মাঝে বিরতি (ms), ০ = দ্রুত', () => s.delay, (x) => (s.delay = x), { type: 'number' }),
        I('পুরো নাম ভেঙে প্রথম/শেষ অংশ (শুধু পূর্ণ নাম দিলে)', () => s.splitName, (x) => (s.splitName = x), { type: 'checkbox' }),
        I('পিতা-মাতা বসানোর পর Verify বাটন চাপা', () => s.autoVerify, (x) => (s.autoVerify = x), { type: 'checkbox' }),
        I('ছবি/PDF ডকুমেন্ট তালিকাতেও যোগ করুন (আপলোডের জন্য)', () => s.addDocs !== false, (x) => { s.addDocs = x; S.save('settings', s); }, { type: 'checkbox' })),
      h('label', { class: 'f' }, 'সংশোধনের কারণের তালিকা (প্রতি লাইনে একটি)',
        (() => { const t = h('textarea', { rows: 4 }); t.value = s.reasons.join('\n'); t.onchange = () => (s.reasons = t.value.split('\n').map((x) => x.trim()).filter(Boolean)); return t; })())),
    card('ভাষা (Language)',
      h('div', { class: 'thm two' }, [['bn', 'বাংলা'], ['en', 'English']].map(([k, t]) => h('button', { class: (s.lang || 'bn') === k ? 'on' : '', onclick: async () => { s.lang = k; await S.save('settings', s); location.reload(); } }, t))),
      h('div', { class: 'mu' }, 'ফর্মের ঘরের নাম ও সাইটের সাথে সম্পর্কিত মান বাদে বাকি লেখা বদলাবে। ডিফল্ট: বাংলা।')),
    card('থিম (রং)',
      h('div', { class: 'thm' }, [['auto', '🖥 অটো'], ['light', '☀ লাইট'], ['dark', '🌙 ডার্ক']].map(([k, t]) => h('button', { class: (s.theme || 'auto') === k ? 'on' : '', onclick: async () => { s.theme = k; applyTheme(k); await S.save('settings', s); state.render(); } }, t))),
      h('div', { class: 'mu' }, 'অটো = কম্পিউটারের/ব্রাউজারের থিম অনুসরণ করে। পছন্দ সাথে সাথে সেভ হয়।')),
    card('সাইটের ধাপ (পরবর্তী/পূর্ববর্তী)',
      h('label', { class: 'chk' }, (() => { const c = h('input', { type: 'checkbox' }); c.checked = s.autoNext !== false; c.onchange = () => { s.autoNext = c.checked; }; return c; })(), ' ধাপ পূরণ হলে সাইটের "পরবর্তী" নিজে চাপো'),
      h('div', { class: 'mu' }, 'এক্সটেনশন ডেটা বসানোর পর সাইটের বর্তমান ধাপের আবশ্যিক ঘর পূর্ণ থাকলে স্বয়ংক্রিয়ভাবে পরের ধাপে যায়; "পূর্ববর্তী" নিজে চেপে পিছনে যেতে পারবেন। "ঠিকানা একই" টিক দিলে এটি কাজ করে না। ফাইল-আপলোড ও শেষ (সাবমিট) ধাপে থামে।')),
    card('ভাঁজ (অ্যাকর্ডিয়ন)',
      h('label', { class: 'chk' }, (() => { const c = h('input', { type: 'checkbox' }); let on = true; try { on = localStorage.getItem('accOff') !== '1'; } catch { /* ignore */ } c.checked = on; c.onchange = () => { try { localStorage.setItem('accOff', c.checked ? '0' : '1'); } catch { /* ignore */ } state.render(); }; return c; })(), ' প্রতিটি অংশ ভাঁজ করা (ক্লিকে খোলে) — বন্ধ করলে সব অংশ খোলা দেখাবে'),
      h('div', { class: 'mu' }, 'একাধিক অংশ একসাথে খোলা রাখা যায়; কোনটা খোলা তা মনে রাখা হয়। উপরের "সব খুলুন/সব বন্ধ" বাটনও আছে।')),
    card('ছবি / স্ক্যান PDF পড়া',
      h('label', { class: 'f' }, 'পড়ার পদ্ধতি', (() => {
        const sel = h('select', {}, [['auto', 'স্বয়ংক্রিয়: AI আগে, না পারলে অফলাইন'], ['offline', 'শুধু অফলাইন (ছবি বাইরে যাবে না)'], ['ai', 'শুধু AI']].map(([v, t]) => h('option', { value: v }, t)));
        sel.value = s.ocrMode || 'auto'; sel.onchange = () => (s.ocrMode = sel.value); return sel; })()),
      offStatus,
      h('div', { class: 'mu' }, 'AI key এক বা একাধিক দিন। ক্রম: Gemini → Claude → OpenAI; একটি ব্যস্ত/বন্ধ থাকলে পরেরটি চলে। key ফাঁকা রাখলে সেটি বাদ।'),
      h('div', { class: 'grid' },
        I('Gemini API key', () => s.geminiKey, (x) => (s.geminiKey = x), { type: 'password', wide: true }), I('Gemini মডেল', () => s.geminiModel, (x) => (s.geminiModel = x), { wide: true }),
        I('Claude API key', () => s.claudeKey, (x) => (s.claudeKey = x), { type: 'password', wide: true }), I('Claude মডেল', () => s.claudeModel, (x) => (s.claudeModel = x), { wide: true }),
        I('OpenAI API key', () => s.openaiKey, (x) => (s.openaiKey = x), { type: 'password', wide: true }), I('OpenAI মডেল', () => s.openaiModel, (x) => (s.openaiModel = x), { wide: true })),
      h('button', { class: 'sec', onclick: async () => { const g = await ensureGemini(); toast(g === 'nokey' ? 'আগে key লিখে "সেটিংস সেভ করুন" চাপুন' : g === 'denied' ? 'অনুমতি দেওয়া হয়নি' : 'AI-এর অনুমতি আছে ✔'); } }, 'AI অনুমতি দিন (একবার)'),
      h('div', { class: 'mu' }, 'key লিখে আগে "সেটিংস সেভ করুন" চাপুন, তারপর এই বাটন। ছবি পাঠানোর আগে প্রথমবার সম্মতি চাওয়া হবে।')),
    h('button', { class: 'full', onclick: async () => { await S.save('settings', s); toast('সেটিংস সেভ হয়েছে'); } }, 'সেটিংস সেভ করুন'),
    card('ব্যাকআপ',
      h('div', { class: 'row3' },
        h('button', { class: 'sec', onclick: () => S.download('bdris-helper-backup.json', JSON.stringify({ v: 2, villages: state.data.villages, families: state.data.families, settings: Object.assign({}, s, { geminiKey: '', claudeKey: '', openaiKey: '' }) }, null, 1)) }, 'ব্যাকআপ'),
        h('button', { class: 'sec', onclick: restore }, 'রিস্টোর'),
        h('button', { class: 'dan', onclick: async () => { if (!confirm('সব সংরক্ষিত তথ্য মুছে যাবে। নিশ্চিত?')) return; await chrome.storage.local.clear(); await S.docsClear(); state.data = await S.load(); state.render(); location.reload(); } }, 'সব মুছুন')),
      h('div', { class: 'mu' }, 'গোপনীয়তা: সব তথ্য শুধু আপনার ব্রাউজারে থাকে। স্ক্যান ব্যবহার না করলে কোনো তথ্য কোথাও যায় না। এটি স্বতন্ত্র সহায়ক টুল; সরকারি কোনো দপ্তরের সাথে সম্পর্কিত নয়।')),
    footer());
}
function restore() {
  const inp = $('#filePick'); inp.value = ''; inp.accept = '.json';
  inp.onchange = async () => {
    try {
      const j = JSON.parse(await inp.files[0].text());
      const m = Imp.mergeVillages(state.data.villages, j.villages || []);
      state.data.villages = m.list;
      const ids = new Set(state.data.families.map((x) => x.id));
      state.data.families = state.data.families.concat((j.families || []).filter((x) => !ids.has(x.id)));
      await Promise.all([S.save('villages', state.data.villages), S.save('families', state.data.families)]);
      toast('রিস্টোর সম্পন্ন'); state.render();
    } catch (e) { toast('রিস্টোর ব্যর্থ: ' + e.message); }
  };
  inp.click();
}
