// এক্সটেনশন এক্সেস: ওয়েবসাইটের সার্ভারে লগইন, মেয়াদ/ব্যালেন্স যাচাই, সাবমিট চার্জ।
// ক্যাপচা/ওটিপি এখানে কখনো স্পর্শ করা হয় না। আসল নিয়ন্ত্রণ সার্ভারে — ক্লায়েন্ট-সাইড চেক শুধু UX।
import { DEFAULT_SERVER } from './config.js';

export const AUTH = { logo: '../icons/128.png', title: 'BDRIS Helper-এ লগইন করুন' };
const KEY = 'auth', SKEY = 'serverUrl', PKEY = 'pendingCharges';

export async function getServer() {
  try { const s = (await chrome.storage.local.get(SKEY))[SKEY]; if (s) return s; } catch { /* ignore */ }
  return DEFAULT_SERVER;
}
export async function setServer(u) { await chrome.storage.local.set({ [SKEY]: String(u || '').trim().replace(/\/+$/, '') }); }

async function call(path, { method = 'GET', body, token } = {}) {
  const base = await getServer();
  if (!/^https?:\/\//.test(base) || /NEVER/.test(base)) throw new Error('সার্ভারের ঠিকানা সেট করা নেই — লগইন পর্দার "সার্ভার" লিংকে দিন');
  let r;
  try { r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw Object.assign(new Error('সার্ভারে সংযোগ হয়নি — ইন্টারনেট/সার্ভার ঠিকানা দেখুন'), { network: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'সমস্যা হয়েছে'), { status: r.status, detail: j.detail });
  return j;
}

export async function getSession() {
  try { const s = (await chrome.storage.local.get(KEY))[KEY]; if (s && s.token && s.exp > Date.now()) return s; } catch { /* ignore */ }
  return null;
}
export async function logout() {
  try { const s = await getSession(); if (s) await call('/api/ext/logout', { method: 'POST', body: {}, token: s.token }).catch(() => {}); await chrome.storage.local.remove(KEY); } catch { /* ignore */ }
}
export async function login(username, password) {
  const u = String(username || '').trim(), p = String(password || '');
  if (!u || !p) throw new Error('ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিন');
  const j = await call('/api/ext/login', { method: 'POST', body: { username: u, password: p } });
  const s = { user: j.name || u, token: j.token, exp: Date.now() + 29 * 864e5, status: j.status };
  await chrome.storage.local.set({ [KEY]: s });
  return s;
}

// সর্বশেষ স্ট্যাটাস (সার্ভার থেকে); টোকেন অবৈধ হলে সেশন মুছে null
export async function refreshStatus() {
  const s = await getSession(); if (!s) return null;
  try {
    const j = await call('/api/ext/status', { token: s.token });
    s.status = j.status; await chrome.storage.local.set({ [KEY]: s }); return { ...j.status, name: j.name };
  } catch (e) {
    if (e.status === 401) { await chrome.storage.local.remove(KEY); return null; }
    if (e.status === 403) return { active: false, reason: e.message };
    throw e;
  }
}

// সাবমিটের আগে: এক্সেস সক্রিয় কিনা (ব্যর্থ হলে Error)
export async function ensureActive() {
  const st = await refreshStatus();
  if (!st) throw new Error('সেশন শেষ — আবার লগইন করুন');
  if (!st.active) throw new Error((st.reason || 'এক্সেস বন্ধ') + ' — ওয়েবসাইটে রিচার্জ/প্যাকেজ নিন');
  return st;
}
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
export { newId };

// সফল সাবমিট-ক্লিকের পর চার্জ; নেটওয়ার্ক সমস্যায় কিউতে রেখে পরে আবার চেষ্টা (submitId দিয়ে ডবল-চার্জ হয় না)
export async function chargeSubmit(submitId, note) {
  const s = await getSession(); if (!s) throw new Error('সেশন শেষ');
  try { return await call('/api/ext/charge', { method: 'POST', body: { submitId, note }, token: s.token }); }
  catch (e) {
    if (e.network) { const q = (await chrome.storage.local.get(PKEY))[PKEY] || []; q.push({ submitId, note, at: Date.now() }); await chrome.storage.local.set({ [PKEY]: q.slice(-50) }); return { queued: true }; }
    throw e;
  }
}
export async function flushPending() {
  const s = await getSession(); if (!s) return;
  const q = (await chrome.storage.local.get(PKEY))[PKEY] || []; if (!q.length) return;
  const keep = [];
  for (const c of q) { try { await call('/api/ext/charge', { method: 'POST', body: { submitId: c.submitId, note: c.note }, token: s.token }); } catch (e) { if (e.network) keep.push(c); } }
  await chrome.storage.local.set({ [PKEY]: keep });
}

// লগইন পর্দা
export function showLogin(msg) {
  return new Promise((res) => {
    document.body.classList.add('locked');
    const box = document.createElement('div'); box.id = 'login';
    box.innerHTML = `
      <form class="lg" autocomplete="on">
        <img class="lgi" alt="">
        <div class="lgt"></div>
        <label>ইউজারনেম / ইমেইল<input name="username" type="text" autocomplete="username" autofocus></label>
        <label>পাসওয়ার্ড<span class="pw"><input name="password" type="password" autocomplete="current-password"><button type="button" class="eye" tabindex="-1" aria-label="দেখান">👁</button></span></label>
        <div class="lge" role="alert"></div>
        <button type="submit" class="lgb">লগইন</button>
        <div class="lgn" hidden></div>
        <div class="lgf"><a href="#" class="srv">সার্ভার</a> · <a href="#" class="site">ওয়েবসাইট (রেজিস্ট্রেশন/রিচার্জ)</a><br>সরকারি কোনো দপ্তরের সাথে সম্পর্কিত নয়</div>
      </form>`;
    box.querySelector('.lgi').src = AUTH.logo; box.querySelector('.lgt').textContent = AUTH.title;
    const f = box.querySelector('form'), err = box.querySelector('.lge'), note = box.querySelector('.lgn'), btn = box.querySelector('.lgb');
    if (msg) err.textContent = msg;
    box.querySelector('.eye').onclick = () => { const i = f.password; i.type = i.type === 'password' ? 'text' : 'password'; };
    box.querySelector('.srv').onclick = async (e) => { e.preventDefault(); const v = prompt('সার্ভারের ঠিকানা (যেমন https://your-domain.com):', await getServer()); if (v != null) { await setServer(v); err.textContent = 'সার্ভার সেভ হয়েছে'; } };
    box.querySelector('.site').onclick = async (e) => { e.preventDefault(); chrome.tabs.create({ url: await getServer() }); };
    f.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = ''; note.hidden = true; btn.disabled = true; btn.textContent = 'যাচাই হচ্ছে…';
      try { const s = await login(f.username.value, f.password.value); box.remove(); document.body.classList.remove('locked'); res(s); }
      catch (x) { if (x.status === 403) { note.textContent = x.message; note.hidden = false; } else err.textContent = x.message || 'লগইন হয়নি'; btn.disabled = false; btn.textContent = 'লগইন'; }
    };
    document.body.append(box);
  });
}

// এক্সেস বন্ধ থাকলে লক পর্দা
export function showLocked(reason) {
  return new Promise((res) => {
    document.body.classList.add('locked');
    const box = document.createElement('div'); box.id = 'login';
    box.innerHTML = `<div class="lg"><img class="lgi" alt=""><div class="lgt">এক্সেস বন্ধ</div><div class="lge" style="display:block;text-align:center"></div>
      <button class="lgb open">ওয়েবসাইটে যান (রিচার্জ/প্যাকেজ)</button><button class="lgb re" style="margin-top:8px;background:transparent;color:inherit;border:1px solid currentColor">আবার যাচাই করুন</button><button class="lgb out" style="margin-top:8px;background:transparent;color:inherit;border:1px solid currentColor">লগআউট</button></div>`;
    box.querySelector('.lgi').src = AUTH.logo; box.querySelector('.lge').textContent = (reason || 'মেয়াদ/ব্যালেন্স নেই') + ' — রিচার্জ বা প্যাকেজ নিন।';
    box.querySelector('.open').onclick = async () => chrome.tabs.create({ url: await getServer() + '/#/account' });
    box.querySelector('.re').onclick = () => { box.remove(); document.body.classList.remove('locked'); res('retry'); };
    box.querySelector('.out').onclick = async () => { await logout(); location.reload(); };
    document.body.append(box);
  });
}
