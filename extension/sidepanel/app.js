import * as S from './store.js';
import { initLang } from './i18n.js';
initLang();
import { ico, state, h, put, $, send, applyTheme, toast, checkPendingShot, enhanceAccordion } from './ui.js';
import { viewAddr } from './tab-addr.js';
import { viewNew, blankDraft, applyVerify } from './tab-new.js';
import { viewFix, viewDeath, fixFromVerify } from './tab-fix.js';
import { viewSet } from './tab-set.js';
import { getSession, showLogin, showLocked, logout, refreshStatus as accessStatus, flushPending } from './auth.js';

const TABS = [['fix', 'সংশোধন'], ['new', 'নতুন আবেদন'], ['death', 'মৃত্যু'], ['addr', 'ঠিকানা'], ['set', 'সেটিংস']];
const VIEWS = { fix: viewFix, new: viewNew, death: viewDeath, addr: viewAddr, set: viewSet };

function render() {
  const nav = $('#tabs');
  nav.replaceChildren(...TABS.map(([k, t]) => h('button', { class: state.tab === k ? 'act' : '', onclick: () => { state.tab = k; try { localStorage.setItem('tab', k); } catch {} render(); } }, t)));
  VIEWS[state.tab]($('#view'));
  enhanceAccordion($('#view'));
}
state.render = render;

async function refreshStatus() {
  const el = $('#status');
  try {
    const p = await send({ type: 'ping' });
    state.ping = p;
    const kind = p.isDeath ? 'মৃত্যু নিবন্ধন আবেদন ফর্ম' : p.isCorr ? 'জন্ম তথ্য সংশোধন ফর্ম' : p.isBirth ? 'জন্ম নিবন্ধন ফর্ম' + (p.step ? ' (' + p.step.replace('signup-step-', 'ধাপ ') + ')' : '') : (p.title || 'bdris পেজ');
    el.className = 'status on'; document.querySelector('.brand').classList.add('on'); el.textContent = '● সংযুক্ত: ' + kind;
  } catch (e) {
    state.ping = null; document.querySelector('.brand').classList.remove('on'); el.className = 'status off'; el.textContent = 'bdris.gov.bd পেজ খুলুন (সংযুক্ত নয়)';
  }
  // E-verify ফলাফল পেজ (আলাদা ডোমেইন) খোলা থাকলে নিজে থেকে তথ্য নেওয়া
  try {
    const vp = await send({ type: 'pingVerify' });
    if (vp.verify) {
      const sig2 = JSON.stringify(vp.verify);
      if (sig2 !== state.vsig) {
        state.vsig = sig2;
        let role, pend; try { pend = (await chrome.storage.local.get('pendingVerify')).pendingVerify; } catch {}
        if (pend && pend.brn === vp.verify.child.brn && Date.now() - pend.ts < 60 * 60 * 1000) { role = pend.role; await chrome.storage.local.remove('pendingVerify'); }
        if (role === 'fix') { fixFromVerify(vp.verify); toast('E-verify থেকে তথ্য নেওয়া হয়েছে (সংশোধন ট্যাবে বসেছে)', 7000); if (state.tab === 'fix') render(); return; }
        const who = applyVerify(vp.verify, role);
        toast('E-verify থেকে তথ্য নেওয়া হয়েছে' + (who ? ' (' + who + 'র ঘরে বসেছে)' : ''), 7000);
        if (state.tab === 'new') render();
      }
    }
  } catch {}
  const sig = JSON.stringify((state.ping && state.ping.groups) || []);
  if (sig !== state.gsig) { state.gsig = sig; if (state.tab === 'addr') render(); }
}

(async function init() {
  state.data = await S.load();
  applyTheme(state.data.settings.theme);
  let gate = null;
  for (let msg = ''; ;) {   // লগইন → সার্ভারে মেয়াদ/ব্যালেন্স যাচাই; বন্ধ থাকলে লক পর্দা
    if (!(await getSession())) await showLogin(msg);
    try { gate = await accessStatus(); } catch (e) { await showLocked(e.message); continue; }
    if (!gate) { msg = 'সেশন শেষ — আবার লগইন করুন'; continue; }
    if (gate.active) break;
    await showLocked(gate.reason);
  }
  state.access = gate; flushPending().catch(() => {});
  // সাইটের নিজস্ব সাবমিট ব্লকের জন্য হার্টবিট: প্যানেল খোলা থাকলে পেজে জানানো হয় (সার্ভার সেটিং অনুযায়ী)
  const pingGuard = () => { accessStatus().then((st) => { if (st) { state.access = st; if (window.__accUpdate) window.__accUpdate(st); } return st; }).catch(() => state.access).then((st) => send({ type: 'guardPing', on: !!st && st.guard !== false && st.active !== false }).catch(() => {})); };
  setInterval(() => send({ type: 'guardPing', on: !!state.access && state.access.guard !== false }).catch(() => {}), 8000);
  setInterval(pingGuard, 120000); send({ type: 'guardPing', on: gate.guard !== false }).catch(() => {});
  applyTheme(state.data.settings.theme);
  setTimeout(checkPendingShot, 900);
  try { const port = chrome.runtime.connect({ name: 'panel' }); chrome.windows.getCurrent().then((w) => port.postMessage({ windowId: w && w.id != null ? w.id : -1 })).catch(() => port.postMessage({ windowId: -1 })); } catch (e) { /* ignore */ }   // ভাসমান ট্যাবের টগলের জন্য: প্যানেল খোলা আছে জানানো
  try { const b = document.querySelector('.brand'); if (b && !b.querySelector('.ver')) { const sp = document.createElement('span'); sp.className = 'ver'; sp.textContent = ' v' + chrome.runtime.getManifest().version; b.append(sp); } } catch (e) { /* ignore */ }
  try { const b = document.querySelector('.brand'); if (b && !b.querySelector('#accInfo')) { const a = document.createElement('span'); a.className = 'ver'; a.id = 'accInfo'; b.append(a); window.__accUpdate = (st) => { a.textContent = st ? (st.mode === 'package' ? ' · প্যাকেজ ' + st.pkgDaysLeft + 'দিন' : ' · ৳' + st.balance + ' · ' + st.daysLeft + 'দিন') : ''; }; window.__accUpdate(gate); } } catch (e) { /* ignore */ }
  try { const b = document.querySelector('.brand'); if (b && !b.querySelector('.lo')) { const lo = document.createElement('button'); lo.className = 'sec lo'; lo.title = 'লগআউট'; lo.setAttribute('aria-label', 'লগআউট'); lo.appendChild(ico('logout')); lo.onclick = async () => { await logout(); location.reload(); }; b.append(lo); } } catch (e) { /* ignore */ }
  state.d = state.data.draft || blankDraft();
  state.fx = { brn: '', dob: '', vals: {}, pick: {}, reason: '', relation: 'OTHERS', phone: '', email: '' };
  state.dx = {};
  try { state.tab = localStorage.getItem('tab') || 'new'; } catch {}
  if (!TABS.some(([k]) => k === state.tab)) state.tab = 'new';
  render();
  await refreshStatus();
  setInterval(refreshStatus, 3000);
  chrome.tabs.onActivated.addListener(refreshStatus);
  chrome.tabs.onUpdated.addListener((_i, c) => { if (c.status === 'complete') refreshStatus(); });
  window.__state = state; window.__S = S; window.__applyVerify = applyVerify; // টেস্টের জন্য
})();
