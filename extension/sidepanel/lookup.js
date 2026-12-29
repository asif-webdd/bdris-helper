// BRN + জন্ম তারিখ + Captcha দিয়ে ব্যক্তির তথ্য আনা — ব্যবহারকারীর ফর্ম-পেজ না ছেড়ে, পেছনের আলাদা ট্যাবে।
// Captcha সবসময় ব্যবহারকারী নিজে পড়ে লেখেন; এক্সটেনশন শুধু ছবিটি দেখায়।
import { state, h, send, toast, busy, openHelper, closeHelper } from './ui.js';
import * as S from './store.js';

state.lk = state.lk || {};   // id → { phase:'loading'|'captcha', src, cap, brn, dob, onPerson, msg }

export function lookupActive(id) { return !!state.lk[id]; }

async function loadCap(id) {
  const st = state.lk[id]; if (!st) return;
  const r = await send({ type: 'corrCaptcha' }, state.helperId);
  st.src = r.has ? r.src : ''; st.phase = 'captcha'; st.cap = '';
  state.render();
}

// BRN+DOB দিয়ে শুরু: সহায়ক ট্যাব খুলে Captcha এনে বক্সে দেখায়
export async function startLookup(id, brn, dob, onPerson) {
  brn = S.digits(brn || '').trim(); dob = S.normDate(dob || '');
  if (!brn || !dob) throw new Error('জন্ম নিবন্ধন নম্বর ও জন্ম তারিখ দুটোই দিন');
  state.lk[id] = { phase: 'loading', brn, dob, onPerson, msg: '' }; state.render();
  try {
    await openHelper();
    await send({ type: 'corrPrefill', brn, dob }, state.helperId);
    await loadCap(id);
  } catch (e) { delete state.lk[id]; state.render(); throw e; }
}

// Captcha দেওয়ার পর: অনুসন্ধান → ব্যক্তির তথ্য ঘরে বসানো → সহায়ক ট্যাব বন্ধ
async function submit(id) {
  const st = state.lk[id]; if (!st) return;
  if (!String(st.cap || '').trim()) throw new Error('Captcha লিখুন (ছবিতে যা দেখছেন)');
  try {
    const r = await send({ type: 'corrSearch', brn: st.brn, dob: st.dob, captcha: st.cap, quiet: true }, state.helperId);
    const person = r.person || {};
    if (!person.nameBn && !person.nameEn) throw new Error('ব্যক্তির তথ্য পাওয়া যায়নি');
    await st.onPerson(person);
    delete state.lk[id]; await closeHelper(); state.render();
  } catch (e) {
    st.msg = e.message || String(e);
    try { await send({ type: 'corrPrefill', brn: st.brn, dob: st.dob }, state.helperId); await loadCap(id); } catch { /* ignore */ }
    state.render(); throw e;
  }
}

// কার্ডের ভেতরে বসানোর বক্স (শুরু না হলে কিছুই দেখায় না)
export function lookupBox(id) {
  const st = state.lk[id]; if (!st) return null;
  if (st.phase === 'loading') return h('div', { class: 'vbox' }, '⏳ সাইট থেকে Captcha আনা হচ্ছে… (আপনার ফর্ম-পেজ যেমন আছে তেমনই থাকবে)');
  return h('div', { class: 'capbox' },
    st.msg ? h('div', { class: 'err' }, st.msg) : null,
    h('div', { class: 'caprow' },
      st.src ? h('img', { alt: 'captcha', src: st.src, class: 'cap' }) : h('span', { class: 'mu' }, 'Captcha ছবি আসেনি — ↻ চাপুন'),
      h('button', { class: 'sec sm', onclick: (e) => busy(e.target, async () => { st.msg = ''; await loadCap(id); }) }, '↻')),
    h('div', { class: 'cprow' },
      h('input', { value: st.cap || '', placeholder: 'ছবির কোডটি লিখুন', autocomplete: 'off',
        oninput: (e) => { st.cap = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') busy(e.target, () => submit(id)); } }),
      h('button', { onclick: (e) => busy(e.target, () => submit(id)) }, 'অনুসন্ধান')),
    h('button', { class: 'dan sm', onclick: async () => { delete state.lk[id]; await closeHelper(); state.render(); } }, '✕ বাতিল'));
}
