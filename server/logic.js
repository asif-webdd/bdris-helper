'use strict';
// ব্যবসায়িক নিয়ম: ব্যালেন্স, মেয়াদ, রিচার্জ, প্যাকেজ, সাবমিট চার্জ, বার্তা
const D = require('./db');
const U = require('./util');

const DAY = 864e5;
const BN = '০১২৩৪৫৬৭৮৯';
const bn = (v) => String(v).replace(/\d/g, (d) => BN[d]);
const fmtDate = (t) => (t ? bn(new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' })) : '—');

const PERMS = {
  'orders.view': 'অর্ডার/রিচার্জ দেখা', 'orders.approve': 'অর্ডার অনুমোদন/বাতিল', 'users.view': 'ইউজার তালিকা দেখা', 'users.manage': 'ইউজার তৈরি/সমন্বয়/ব্লক',
  'packages.manage': 'প্যাকেজ ম্যানেজ', 'ledger.view': 'লেনদেন দেখা', 'reports.view': 'রিপোর্ট/ড্যাশবোর্ড', 'messages.manage': 'বার্তা (ইমেইল/এসএমএস)',
  'content.manage': 'সাইট কনটেন্ট', 'settings.manage': 'সেটিংস (পেমেন্ট নম্বর, নিয়ম)', 'staff.manage': 'স্টাফ ও অডিট লগ',
};
const ALL_PERMS = Object.keys(PERMS);
const ROLE_DEFAULTS = {
  admin: ALL_PERMS,
  partner: ['orders.view', 'orders.approve', 'users.view', 'users.manage', 'ledger.view', 'reports.view', 'messages.manage'],
  editor: ['orders.view', 'users.view', 'packages.manage', 'content.manage'],
};
const ROLE_LABEL = { admin: 'অ্যাডমিন', partner: 'পার্টনার', editor: 'এডিটর' };

const DEFAULT_SETTINGS = {
  pay: { bkash: { number: '01XXXXXXXXX', type: 'Personal' }, nagad: { number: '01XXXXXXXXX', type: 'Personal' }, rocket: { number: '01XXXXXXXXX-X', type: 'Personal' } },
  bank: { bank: 'ব্যাংকের নাম', branch: 'শাখা', accName: 'অ্যাকাউন্টের নাম', accNo: '0000000000000', routing: '' },
  wa: '01851706606',
  guard: true,
  lookup: { on: true },
  rc: { min: 50, fee: 5, days: 30, stack: true, quick: [50, 100, 200, 500] },
  emailTpl: 'প্রিয় {name},\nআপনার ৳{amount} রিচার্জ ({order}) অনুমোদিত হয়েছে।\nবর্তমান ব্যালেন্স: ৳{balance} | মেয়াদ: {expiry} পর্যন্ত।\n{login}\nধন্যবাদ — BDRIS Helper',
  smsTpl: 'BDRIS Helper: ৳{amount} রিচার্জ সফল। ব্যালেন্স ৳{balance}, মেয়াদ {expiry}। {login}',
  pkgEmailTpl: 'প্রিয় {name},\nআপনার {package} প্যাকেজের অর্ডার ({order}) অনুমোদিত হয়েছে।\nপ্যাকেজের মেয়াদ: {expiry} পর্যন্ত (এই সময়ে সাবমিটে চার্জ নেই)।\n{login}\nধন্যবাদ — BDRIS Helper',
  pkgSmsTpl: 'BDRIS Helper: {package} প্যাকেজ অনুমোদিত। মেয়াদ {expiry}। {login}',
  welcomeTpl: 'প্রিয় {name}, আপনার BDRIS Helper অ্যাকাউন্ট তৈরি হয়েছে। {login} ব্যালেন্স ৳{balance}, মেয়াদ {expiry}।',
  site: {
    heroTitle: 'জন্ম-মৃত্যু নিবন্ধনের ফর্ম পূরণ হোক', heroAccent: 'মিনিটে, ভুল ছাড়া',
    heroSub: 'BDRIS Helper একটি Chrome এক্সটেনশন — ইউনিয়ন পরিষদ/অফিসের ডেটা-এন্ট্রি দ্রুত ও নির্ভুল করতে ফর্মের ঘর, ঠিকানা ও ডকুমেন্ট এক ক্লিকে বসিয়ে দেয়।',
    announcement: '',
    faq: [
      { q: 'এটি কি সরকারি টুল?', a: 'না। এটি স্বাধীনভাবে তৈরি একটি সহায়ক এক্সটেনশন; কোনো সরকারি দপ্তরের সাথে সম্পর্কিত নয়।' },
      { q: 'ক্যাপচা বা ওটিপি কি স্বয়ংক্রিয়?', a: 'না। ক্যাপচা পড়া ও ওটিপি টাইপ করা আপনার কাজ; এক্সটেনশন কখনো অনুমান বা বাইপাস করে না।' },
      { q: 'রিচার্জের মেয়াদ কীভাবে হিসাব হয়?', a: 'প্রতিটি অনুমোদিত রিচার্জে মেয়াদ বাড়ে। আগের মেয়াদ বাকি থাকলে তার সাথে যোগ হয়।' },
      { q: 'ব্যালেন্স শেষ হলে কী হবে?', a: 'ব্যালেন্স প্রতি সাবমিটের চার্জের চেয়ে কম হলে বা মেয়াদ শেষ হলে এক্সেস বন্ধ থাকবে; রিচার্জ করলে আবার চালু।' },
      { q: 'ভুল ট্রানজেকশন আইডি দিলে?', a: 'রিচার্জ/অর্ডার বাতিল হতে পারে; সঠিক তথ্য দিয়ে আবার অনুরোধ করুন বা হোয়াটসঅ্যাপে যোগাযোগ করুন।' },
    ],
  },
};
const DEFAULT_PACKAGES = [
  { name: 'মাসিক', price: 500, days: 30, features: ['এক্সটেনশনে সব ফর্ম অটো-ফিল', 'মেয়াদের মধ্যে সাবমিটে কোনো চার্জ নেই', 'ঠিকানা ডেটাবেস ও ডকুমেন্ট আপলোড'], popular: false, active: true, order: 1 },
  { name: '৬ মাস', price: 2500, days: 180, features: ['মাসিক প্যাকেজের সব সুবিধা', 'অগ্রাধিকার সাপোর্ট', '১৭% সাশ্রয়'], popular: true, active: true, order: 2 },
  { name: 'বার্ষিক', lookup: true, price: 4500, days: 365, features: ['সব সুবিধা', 'নতুন ফিচার আগেভাগে', '২৫% সাশ্রয়'], popular: false, active: true, order: 3 },
];

function settings() {
  const s = D.db.settings || {};
  const m = (a, b) => Object.assign({}, a, b || {});
  return { ...DEFAULT_SETTINGS, ...s, pay: { bkash: m(DEFAULT_SETTINGS.pay.bkash, (s.pay || {}).bkash), nagad: m(DEFAULT_SETTINGS.pay.nagad, (s.pay || {}).nagad), rocket: m(DEFAULT_SETTINGS.pay.rocket, (s.pay || {}).rocket) },
    bank: m(DEFAULT_SETTINGS.bank, s.bank), rc: m(DEFAULT_SETTINGS.rc, s.rc), site: m(DEFAULT_SETTINGS.site, s.site) };
}
function rc() {
  const r = settings().rc;
  return { min: Math.max(1, Number(r.min) || 50), fee: Math.max(1, Number(r.fee) || 5), days: Math.max(1, Math.floor(Number(r.days) || 30)), stack: r.stack !== false, quick: (r.quick || []).map(Number).filter((x) => x > 0) };
}

// ইউজারের অবস্থা: ওয়ালেট ও প্যাকেজ
function stat(u, now = Date.now()) {
  const r = rc(), bal = Number(u.balance || 0), exp = Number(u.expiresAt || 0), left = exp > now ? Math.ceil((exp - now) / DAY) : 0;
  const pexp = Number(u.pkgExpiresAt || 0), pleft = pexp > now ? Math.ceil((pexp - now) / DAY) : 0, pkgActive = pleft > 0, walletOk = left > 0 && bal >= r.fee;
  const reason = u.blocked ? 'স্থগিত' : pkgActive || walletOk ? '' : left <= 0 && pleft <= 0 ? 'মেয়াদ শেষ' : 'ব্যালেন্স কম';
  return { balance: bal, expiresAt: exp, daysLeft: left, pkgName: u.pkgName || '', pkgExpiresAt: pexp, pkgDaysLeft: pleft, pkgActive, active: !reason, reason, mode: reason ? '' : pkgActive ? 'package' : 'wallet', submits: Math.floor(bal / r.fee), fee: r.fee };
}
const walletAfter = (u, amount) => { const r = rc(), now = Date.now(); const base = r.stack ? Math.max(now, Number(u.expiresAt || 0)) : now; return { balance: Number(u.balance || 0) + amount, expiresAt: base + r.days * DAY }; };
const pkgAfter = (u, days) => Math.max(Date.now(), Number(u.pkgExpiresAt || 0)) + days * DAY;

function ledgerAdd(u, type, amount, after, note, extra) {
  const e = { id: U.rid(6), userId: u.id, name: u.name, type, amount, balanceAfter: after.balance, expiryAfter: after.expiresAt || 0, note: note || '', at: Date.now(), ...(extra || {}) };
  D.addLedger(e); return e;
}

// ---- বার্তা ----
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
const loginText = (a, pass) => (a && a.username ? 'এক্সটেনশন লগইন — ইউজারনেম: ' + a.username + ' | পাসওয়ার্ড: ' + pass : '');
function queueMessages(u, tplKind, vars, subject) {
  const s = settings(), v = { name: u.name, ...vars };
  const email = tplKind === 'package' ? s.pkgEmailTpl : tplKind === 'welcome' ? s.welcomeTpl : s.emailTpl;
  const sms = tplKind === 'package' ? s.pkgSmsTpl : tplKind === 'welcome' ? s.welcomeTpl : s.smsTpl;
  const now = Date.now(), base = { status: 'queued', attempts: 0, createdAt: now, orderNo: v.order || '' };
  D.db.outbox.push({ id: U.rid(6), kind: 'email', to: u.email, subject, body: fill(email, v), ...base });
  D.db.outbox.push({ id: U.rid(6), kind: 'sms', to: u.phone, body: fill(sms, v), ...base });
  if (D.db.outbox.length > 3000) D.db.outbox = D.db.outbox.slice(-2000);
}

// ---- অর্ডার ----
function nextOrderNo(kind) { D.db.seq.order = (D.db.seq.order || 0) + 1; return (kind === 'package' ? 'PK-' : 'RC-') + String(D.db.seq.order).padStart(5, '0'); }

function approveOrder(o, staff, creds) {
  const u = D.db.users.find((x) => x.id === o.userId);
  if (!u) throw Object.assign(new Error('ইউজার পাওয়া যায়নি'), { status: 404 });
  if (o.status !== 'pending') throw Object.assign(new Error('অর্ডারটি আগেই নিষ্পন্ন হয়েছে'), { status: 409 });
  const first = !(u.access && u.access.username);
  let pass = '';
  if (first) {
    const uname = U.clean((creds && creds.username) || u.email, 80).toLowerCase();
    if (D.db.users.some((x) => x.id !== u.id && x.access && x.access.username === uname)) throw Object.assign(new Error('এই এক্সটেনশন ইউজারনেম আগেই ব্যবহৃত'), { status: 409 });
    pass = U.clean((creds && creds.password) || '', 60) || U.randPass(8);
    if (pass.length < 6) throw Object.assign(new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষর'), { status: 400 });
    u.access = { username: uname, passEnc: U.encrypt(pass, D.DIR) };
  } else pass = U.decrypt(u.access.passEnc, D.DIR);
  const now = Date.now();
  let after, vars, kind;
  if (o.kind === 'package') {
    const pe = pkgAfter(u, o.pkg.days); u.pkgExpiresAt = pe; u.pkgName = o.pkg.name;
    after = { balance: Number(u.balance || 0), expiresAt: pe };
    o.balanceAfter = after.balance; o.expiryAfter = pe;
    ledgerAdd(u, 'package', 0, after, o.pkg.name + ' · ৳' + o.amount + ' · ' + o.no, { orderNo: o.no, paid: o.amount });
    vars = { package: o.pkg.name, amount: bn(o.amount), balance: bn(after.balance), expiry: fmtDate(pe), order: o.no, login: first ? loginText(u.access, pass) : '' }; kind = 'package';
  } else {
    const r = rc(); after = walletAfter(u, o.amount); u.balance = after.balance; u.expiresAt = after.expiresAt;
    o.validityAdded = r.days; o.balanceAfter = after.balance; o.expiryAfter = after.expiresAt;
    ledgerAdd(u, 'recharge', o.amount, after, o.no + ' · ' + o.method, { orderNo: o.no });
    vars = { amount: bn(o.amount), balance: bn(after.balance), expiry: fmtDate(after.expiresAt), order: o.no, login: first ? loginText(u.access, pass) : '' }; kind = 'recharge';
  }
  o.status = 'approved'; o.decidedAt = now; o.decidedBy = staff ? staff.name : '';
  queueMessages(u, kind, vars, kind === 'package' ? 'BDRIS Helper — প্যাকেজ অনুমোদিত' : 'BDRIS Helper — রিচার্জ সফল');
  D.commit(true);
  return { first, user: u };
}

// এক্সটেনশনের প্রতিটি সফল সাবমিটে এটি কল হয়; submitId দিয়ে ডবল-চার্জ আটকানো হয়
function chargeSubmit(u, submitId, note) {
  if (submitId) { const prev = D.ledger.find((e) => e.userId === u.id && e.submitId === submitId); if (prev) return { ok: true, duplicate: true, charged: -prev.amount, ...publicStat(u) }; }
  const t = stat(u); if (!t.active) return { ok: false, reason: t.reason, ...publicStat(u) };
  const r = rc();
  if (t.mode === 'package') { ledgerAdd(u, 'submit', 0, { balance: t.balance, expiresAt: u.expiresAt }, (note || 'ফর্ম সাবমিট') + ' · প্যাকেজ', { submitId }); D.commit(); return { ok: true, charged: 0, mode: 'package', ...publicStat(u) }; }
  u.balance = t.balance - r.fee; ledgerAdd(u, 'submit', -r.fee, { balance: u.balance, expiresAt: u.expiresAt }, note || 'ফর্ম সাবমিট', { submitId });
  D.commit(true);
  return { ok: true, charged: r.fee, mode: 'wallet', ...publicStat(u) };
}
function publicStat(u) { const t = stat(u); return { status: { active: t.active, reason: t.reason, mode: t.mode, balance: t.balance, daysLeft: t.daysLeft, expiresAt: t.expiresAt, pkgName: t.pkgName, pkgDaysLeft: t.pkgDaysLeft, pkgExpiresAt: t.pkgExpiresAt, fee: t.fee, submits: t.submits, guard: settings().guard !== false } }; }

// সংশোধনী সার্চ সুবিধা: সক্রিয় বার্ষিক (বা অ্যাডমিন-চিহ্নিত) প্যাকেজ থাকলে; ইউজারভিত্তিক allow/deny ওভাররাইড
const pkgHasLookup = (p) => p && (p.lookup === undefined ? (Number(p.days) >= 365 || /বার্ষিক/.test(p.name || '')) : !!p.lookup);
function lookupState(u) {
  const s = settings();
  const pk = (D.db.packages || []).filter((p) => p.active !== false && pkgHasLookup(p)).map((p) => p.name);
  if (s.lookup && s.lookup.on === false) return { allowed: false, why: 'off', packages: pk };
  if (u.blocked) return { allowed: false, why: 'blocked', packages: pk };
  if (u.lookupAccess === 'deny') return { allowed: false, why: 'denied', packages: pk };
  if (u.lookupAccess === 'allow') return { allowed: true, why: 'allowed', packages: pk };
  // প্যাকেজের শর্ত নেই: সক্রিয় প্যাকেজ অথবা মেয়াদসহ ন্যূনতম রিচার্জ ব্যালেন্স (ডিফল্ট ৳১) থাকলেই
  const t = stat(u), min = Number((s.lookup && s.lookup.minBalance) || 1);
  const ok = t.pkgActive || (t.daysLeft > 0 && t.balance >= min);
  return { allowed: !!ok, why: ok ? 'recharge' : 'need_recharge', min, packages: pk };
}
module.exports = { lookupState, pkgHasLookup, PERMS, ALL_PERMS, ROLE_DEFAULTS, ROLE_LABEL, DEFAULT_SETTINGS, DEFAULT_PACKAGES, settings, rc, stat, walletAfter, pkgAfter, ledgerAdd, queueMessages, nextOrderNo, approveOrder, chargeSubmit, publicStat, bn, fmtDate, fill, loginText, DAY };
