'use strict';
// BDRIS Helper — প্রোডাকশন সার্ভার (শূন্য ডিপেন্ডেন্সি; Node >= 18)
const http = require('http');
const fs = require('fs');
const path = require('path');
const D = require('./db');
const U = require('./util');
const L = require('./logic');
const N = require('./notify');
const LK = require('./lookup');

const PORT = Number(process.env.PORT) || 3000;
const PUB = path.join(__dirname, '..', 'public');
const SESSION_DAYS = 14, ADMIN_HOURS = 12, EXT_DAYS = 30;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };

const err = (status, message, extra) => Object.assign(new Error(message), { status, extra });
const isSecure = (req) => process.env.COOKIE_SECURE === 'true' || (process.env.COOKIE_SECURE !== 'false' && (req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https');
const ip = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

// ---------- ডেটা বুটস্ট্র্যাপ ----------
async function bootstrap() {
  const db = D.db;
  if (!db.settings) db.settings = {};
  if (!db.packages.length) L.DEFAULT_PACKAGES.forEach((p) => db.packages.push({ id: U.rid(4), ...p }));
  if (!db.staff.some((s) => s.role === 'admin')) {
    const username = (process.env.ADMIN_USER || 'admin').toLowerCase();
    let pw = process.env.ADMIN_PASSWORD, generated = false;
    if (!pw) { pw = U.randPass(12); generated = true; }
    const h = await U.hashPassword(pw);
    db.staff.push({ id: U.rid(4), username, name: 'অ্যাডমিন', email: process.env.ADMIN_EMAIL || '', role: 'admin', perms: L.ALL_PERMS.slice(), active: true, passHash: h, createdAt: Date.now() });
    console.log('[setup] প্রথম অ্যাডমিন তৈরি হয়েছে: ' + username + (generated ? ' | পাসওয়ার্ড (একবারই দেখানো হচ্ছে): ' + pw : ''));
  }
  D.commit(true);
}

// ---------- সেশন ----------
function newSession(res, req, kind, id, name, hours) {
  const tok = U.token();
  D.db.sessions = D.db.sessions.filter((s) => s.exp > Date.now());
  D.db.sessions.push({ h: U.sha256(tok), kind, id, exp: Date.now() + hours * 36e5 });
  U.setCookie(res, name, tok, { maxAge: hours * 3600, secure: isSecure(req) });
  D.commit();
}
function sessionOf(req, cookie, kind) {
  const t = U.parseCookies(req)[cookie]; if (!t) return null;
  const h = U.sha256(t), s = D.db.sessions.find((x) => x.h === h && x.kind === kind && x.exp > Date.now());
  return s || null;
}
function endSession(req, res, cookie) {
  const t = U.parseCookies(req)[cookie];
  if (t) { const h = U.sha256(t); D.db.sessions = D.db.sessions.filter((s) => s.h !== h); D.commit(); }
  U.setCookie(res, cookie, '', { maxAge: 0, secure: isSecure(req) });
}
function authUser(req) { const s = sessionOf(req, 'bh_sid', 'user'); const u = s && D.db.users.find((x) => x.id === s.id); if (!u) throw err(401, 'লগইন প্রয়োজন'); if (u.blocked) throw err(403, 'অ্যাকাউন্ট স্থগিত'); return u; }
function authStaff(req, perm) {
  const s = sessionOf(req, 'bh_admin', 'staff'); const st = s && D.db.staff.find((x) => x.id === s.id);
  if (!st || !st.active) throw err(401, 'লগইন প্রয়োজন');
  if (perm && !can(st, perm)) throw err(403, 'এই কাজের অনুমতি নেই');
  return st;
}
const can = (st, perm) => st.role === 'admin' || (st.perms || []).includes(perm);
function authExt(req) {
  const m = /^Bearer\s+(\S+)/.exec(req.headers.authorization || ''); if (!m) throw err(401, 'টোকেন নেই');
  const h = U.sha256(m[1]), t = D.db.extTokens.find((x) => x.h === h && x.exp > Date.now());
  const u = t && D.db.users.find((x) => x.id === t.userId);
  if (!u || !u.access) throw err(401, 'সেশন শেষ — আবার লগইন করুন');
  return u;
}

// ---------- ভিউ/সিরিয়ালাইজার ----------
const userView = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, createdAt: u.createdAt, blocked: !!u.blocked, ...L.stat(u), lookupAccess: u.lookupAccess || '', hasAccess: !!(u.access && u.access.username), accessUser: u.access ? u.access.username : '', accessOff: !!u.accessOff });
const orderView = (o) => ({ id: o.id, no: o.no, kind: o.kind, userId: o.userId, userName: o.userName, amount: o.amount, method: o.method, trx: o.trx, sender: o.sender, pkg: o.pkg, status: o.status, createdAt: o.createdAt, decidedAt: o.decidedAt, decidedBy: o.decidedBy, note: o.note, validityAdded: o.validityAdded, expiryAfter: o.expiryAfter });
const staffView = (s) => ({ id: s.id, username: s.username, name: s.name, email: s.email, role: s.role, perms: s.role === 'admin' ? L.ALL_PERMS : s.perms, active: s.active, createdAt: s.createdAt, lastLogin: s.lastLogin || 0 });
const pkgView = (p) => ({ id: p.id, name: p.name, price: p.price, days: p.days, features: p.features, popular: !!p.popular, active: p.active !== false, order: p.order || 0, lookup: L.pkgHasLookup(p) });
const publicSettings = () => { const s = L.settings(); return { pay: s.pay, bank: s.bank, wa: s.wa, rc: L.rc(), site: s.site }; };

// ---------- রাউটার ----------
const routes = [];
const route = (method, p, fn) => routes.push({ method, p, fn });

// পাবলিক
route('GET', '/api/public', async () => ({ packages: D.db.packages.filter((p) => p.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).map(pkgView), ...publicSettings() }));

// সংশোধনী সার্চ (শুধু যোগ্য প্যাকেজধারী)
const lkHits = new Map();
function lkGate(req) {
  const u = authUser(req), st = L.lookupState(u); if (!st.allowed) throw err(403, 'এই সুবিধা পেতে কমপক্ষে ন্যূনতম রিচার্জ (মেয়াদসহ) প্রয়োজন', { lookup: st });
  const now = Date.now(), a = (lkHits.get(u.id) || []).filter((t) => now - t < 10 * 60e3); if (a.length >= 30) throw err(429, 'অনেক বেশি অনুরোধ — কিছুক্ষণ পরে চেষ্টা করুন');
  a.push(now); lkHits.set(u.id, a); return u;
}
route('POST', '/api/lookup/start', async (req) => { lkGate(req); return await LK.start(); });
route('POST', '/api/lookup/search', async (req, res, b) => { lkGate(req); return { person: await LK.search(String(b.sid || ''), b.ubrn, b.dob, b.captcha) }; });

// কাস্টমার অথ
route('POST', '/api/auth/register', async (req, res, b) => {
  if (U.limited('reg:' + ip(req), 10, 36e5)) throw err(429, 'অনেকবার চেষ্টা — পরে আবার করুন');
  const name = U.clean(b.name, 80), email = U.clean(b.email, 120).toLowerCase(), phone = U.normPhone(b.phone), pw = String(b.password || '');
  if (name.length < 2) throw err(400, 'নাম লিখুন');
  if (!U.validEmail(email)) throw err(400, 'সঠিক ইমেইল দিন');
  if (!U.validPhone(phone)) throw err(400, 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)');
  if (pw.length < 6 || pw.length > 100) throw err(400, 'পাসওয়ার্ড ৬-১০০ অক্ষর');
  if (D.db.users.some((u) => u.email === email)) throw err(409, 'এই ইমেইল আগেই নিবন্ধিত');
  if (D.db.users.some((u) => u.phone === phone)) throw err(409, 'এই মোবাইল নম্বর আগেই নিবন্ধিত');
  const u = { id: U.rid(5), name, email, phone, passHash: await U.hashPassword(pw), balance: 0, expiresAt: 0, pkgExpiresAt: 0, pkgName: '', access: null, blocked: false, createdAt: Date.now() };
  D.db.users.push(u); D.commit(true);
  newSession(res, req, 'user', u.id, 'bh_sid', SESSION_DAYS * 24);
  return { user: userView(u) };
});
route('POST', '/api/auth/login', async (req, res, b) => {
  const id = U.clean(b.email, 120).toLowerCase(), key = 'login:' + ip(req) + ':' + id;
  if (U.limited(key, 8, 15 * 6e4)) throw err(429, 'অনেকবার ভুল — ১৫ মিনিট পরে চেষ্টা করুন');
  const u = D.db.users.find((x) => x.email === id || x.phone === U.normPhone(id));
  if (!u || !(await U.verifyPassword(b.password, u.passHash))) throw err(401, 'ইমেইল/মোবাইল বা পাসওয়ার্ড ভুল');
  if (u.blocked) throw err(403, 'অ্যাকাউন্ট স্থগিত — সাপোর্টে যোগাযোগ করুন');
  U.clearLimit(key); newSession(res, req, 'user', u.id, 'bh_sid', SESSION_DAYS * 24);
  return { user: userView(u) };
});
route('POST', '/api/auth/logout', async (req, res) => { endSession(req, res, 'bh_sid'); return { ok: true }; });
route('GET', '/api/me', async (req) => {
  const u = authUser(req), s = L.settings();
  const access = u.access && !u.accessOff ? { username: u.access.username, password: U.decrypt(u.access.passEnc, D.DIR) } : null;
  return { user: userView(u), lookup: L.lookupState(u), access, orders: D.db.orders.filter((o) => o.userId === u.id).sort((a, b) => b.createdAt - a.createdAt).map(orderView), ledger: D.ledger.filter((e) => e.userId === u.id).slice(-100).reverse(), pay: s.pay, bank: s.bank, rc: L.rc() };
});
route('POST', '/api/me/password', async (req, res, b) => {
  const u = authUser(req);
  if (!(await U.verifyPassword(b.old, u.passHash))) throw err(400, 'বর্তমান পাসওয়ার্ড ভুল');
  if (String(b.password || '').length < 6) throw err(400, 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষর');
  u.passHash = await U.hashPassword(b.password); D.commit(true); return { ok: true };
});
route('POST', '/api/me/ext-reset', async (req) => {
  const u = authUser(req); if (!u.access) throw err(400, 'এক্সটেনশন এক্সেস এখনো চালু হয়নি');
  const p = U.randPass(8); u.access.passEnc = U.encrypt(p, D.DIR); D.db.extTokens = D.db.extTokens.filter((t) => t.userId !== u.id); D.commit(true);
  return { password: p };
});

// অর্ডার (প্যাকেজ বা রিচার্জ) — ম্যানুয়াল পেমেন্ট, ট্রানজেকশন আইডি দিয়ে
route('POST', '/api/orders', async (req, res, b) => {
  const u = authUser(req);
  if (U.limited('ord:' + u.id, 20, 36e5)) throw err(429, 'অনেক অনুরোধ — পরে চেষ্টা করুন');
  const kind = b.kind === 'package' ? 'package' : b.kind === 'recharge' ? 'recharge' : null; if (!kind) throw err(400, 'অর্ডারের ধরন ভুল');
  const method = ['bkash', 'nagad', 'rocket', 'bank'].includes(b.method) ? b.method : null; if (!method) throw err(400, 'পেমেন্ট মেথড বাছাই করুন');
  const trx = U.clean(b.trx, 40).toUpperCase().replace(/\s+/g, ''); if (!/^[A-Z0-9\-]{6,40}$/.test(trx)) throw err(400, 'ট্রানজেকশন আইডি সঠিক নয়');
  const sender = U.clean(b.sender, 40); if (sender.length < 4) throw err(400, 'প্রেরকের নম্বর/অ্যাকাউন্ট লিখুন');
  if (D.db.orders.some((o) => o.trx === trx && o.status !== 'rejected')) throw err(409, 'এই ট্রানজেকশন আইডি দিয়ে আগেই অর্ডার করা হয়েছে');
  let amount, pkg = null;
  if (kind === 'package') {
    const p = D.db.packages.find((x) => x.id === b.pkgId && x.active !== false); if (!p) throw err(400, 'প্যাকেজ পাওয়া যায়নি');
    amount = p.price; pkg = { id: p.id, name: p.name, days: p.days, price: p.price };
  } else {
    amount = Math.floor(Number(b.amount)); const r = L.rc();
    if (!(amount >= r.min)) throw err(400, 'ন্যূনতম রিচার্জ ৳' + r.min); if (amount > 200000) throw err(400, 'সর্বোচ্চ ৳২,০০,০০০');
  }
  const o = { id: U.rid(5), no: L.nextOrderNo(kind), kind, userId: u.id, userName: u.name, amount, method, trx, sender, pkg, status: 'pending', createdAt: Date.now() };
  D.db.orders.push(o); D.commit(true); return { order: orderView(o) };
});

// ---------- এক্সটেনশন API ----------
route('POST', '/api/ext/login', async (req, res, b) => {
  const uname = U.clean(b.username, 120).toLowerCase(), key = 'ext:' + ip(req) + ':' + uname;
  if (U.limited(key, 10, 15 * 6e4)) throw err(429, 'অনেকবার ভুল — ১৫ মিনিট পরে চেষ্টা করুন');
  const u = D.db.users.find((x) => x.access && x.access.username === uname);
  const ok = u && U.safeEq(U.decrypt(u.access.passEnc, D.DIR), String(b.password || '')) && U.decrypt(u.access.passEnc, D.DIR) !== '';
  if (!ok) throw err(401, 'ইউজারনেম বা পাসওয়ার্ড ভুল');
  if (u.blocked || u.accessOff) throw err(403, 'এক্সেস বন্ধ আছে — সাপোর্টে যোগাযোগ করুন');
  const st0 = L.stat(u);
  if (!st0.active) throw err(403, 'এক্সটেনশন ব্যবহার করতে ওয়েবসাইট অ্যাকাউন্টে কমপক্ষে একটি সক্রিয় প্যাকেজ অথবা ন্যূনতম ৳' + L.bn(L.rc().fee) + ' রিচার্জ (মেয়াদসহ) থাকতে হবে। ওয়েবসাইটে গিয়ে রিচার্জ করুন।');
  U.clearLimit(key);
  const tok = U.token(); D.db.extTokens = D.db.extTokens.filter((t) => t.exp > Date.now()).slice(-5000);
  D.db.extTokens.push({ h: U.sha256(tok), userId: u.id, exp: Date.now() + EXT_DAYS * 864e5, at: Date.now() }); D.commit();
  return { token: tok, name: u.name, ...L.publicStat(u) };
});
route('GET', '/api/ext/status', async (req) => { const u = authExt(req); if (u.blocked || u.accessOff) throw err(403, 'এক্সেস বন্ধ'); return { name: u.name, ...L.publicStat(u) }; });
route('POST', '/api/ext/charge', async (req, res, b) => {
  const u = authExt(req); if (u.blocked || u.accessOff) throw err(403, 'এক্সেস বন্ধ');
  const sid = U.clean(b.submitId, 64); if (!/^[\w\-]{8,64}$/.test(sid)) throw err(400, 'submitId প্রয়োজন');
  const r = L.chargeSubmit(u, sid, U.clean(b.note, 80));
  if (!r.ok) throw err(402, r.reason === 'ব্যালেন্স কম' ? 'ব্যালেন্স কম — রিচার্জ করুন' : 'মেয়াদ শেষ — রিচার্জ/প্যাকেজ নিন', r);
  return r;
});
route('POST', '/api/ext/logout', async (req) => { const m = /^Bearer\s+(\S+)/.exec(req.headers.authorization || ''); if (m) { const h = U.sha256(m[1]); D.db.extTokens = D.db.extTokens.filter((t) => t.h !== h); D.commit(); } return { ok: true }; });

// ---------- অ্যাডমিন ----------
const aud = (st, action, detail) => D.audit({ staff: st.username, role: st.role, action, detail: detail || '' });
route('POST', '/api/admin/login', async (req, res, b) => {
  const uname = U.clean(b.username, 60).toLowerCase(), key = 'adm:' + ip(req) + ':' + uname;
  if (U.limited(key, 6, 15 * 6e4)) throw err(429, 'অনেকবার ভুল — ১৫ মিনিট পরে চেষ্টা করুন');
  const st = D.db.staff.find((s) => s.username === uname);
  if (!st || !(await U.verifyPassword(b.password, st.passHash))) { D.audit({ action: 'login_fail', staff: uname, ip: ip(req) }); throw err(401, 'ইউজারনেম বা পাসওয়ার্ড ভুল'); }
  if (!st.active) throw err(403, 'এই অ্যাকাউন্ট নিষ্ক্রিয়');
  U.clearLimit(key); st.lastLogin = Date.now(); newSession(res, req, 'staff', st.id, 'bh_admin', ADMIN_HOURS); D.commit(); aud(st, 'login', ip(req));
  return { staff: staffView(st), perms: L.PERMS };
});
route('POST', '/api/admin/logout', async (req, res) => { endSession(req, res, 'bh_admin'); return { ok: true }; });
route('GET', '/api/admin/me', async (req) => ({ staff: staffView(authStaff(req)), perms: L.PERMS, roles: L.ROLE_LABEL, roleDefaults: L.ROLE_DEFAULTS, notify: N.info(), storage: D.mode }));

route('GET', '/api/admin/dashboard', async (req) => {
  authStaff(req, 'reports.view'); const now = Date.now(), day = 864e5;
  const users = D.db.users, ords = D.db.orders, appr = ords.filter((o) => o.status === 'approved');
  const sum = (a) => a.reduce((s, o) => s + o.amount, 0), since = (t) => appr.filter((o) => o.decidedAt >= t);
  const days = []; for (let i = 13; i >= 0; i--) { const t0 = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }) + 'T00:00:00+06:00').getTime() - i * day; days.push({ t: t0, amount: sum(appr.filter((o) => o.decidedAt >= t0 && o.decidedAt < t0 + day)) }); }
  return { users: users.length, active: users.filter((u) => L.stat(u).active).length, pending: ords.filter((o) => o.status === 'pending').length, revenue: sum(appr), revenue30: sum(since(now - 30 * day)), revenue7: sum(since(now - 7 * day)), submits30: D.ledger.filter((e) => e.type === 'submit' && e.at > now - 30 * day).length, days, balances: users.reduce((s, u) => s + (u.balance || 0), 0), outboxQueued: D.db.outbox.filter((m) => m.status === 'queued').length };
});
route('GET', '/api/admin/orders', async (req, res, b, q) => { authStaff(req, 'orders.view'); const st = q.get('status'); return { orders: D.db.orders.filter((o) => !st || o.status === st).sort((a, b) => b.createdAt - a.createdAt).slice(0, 500).map(orderView) }; });
route('POST', '/api/admin/orders/:id/approve', async (req, res, b, q, p) => {
  const st = authStaff(req, 'orders.approve'); const o = D.db.orders.find((x) => x.id === p.id); if (!o) throw err(404, 'অর্ডার নেই');
  const r = L.approveOrder(o, st, { username: b.username, password: b.password }); aud(st, 'order_approve', o.no + ' ৳' + o.amount); N.kick();
  return { order: orderView(o), firstAccess: r.first };
});
route('POST', '/api/admin/orders/:id/reject', async (req, res, b, q, p) => {
  const st = authStaff(req, 'orders.approve'); const o = D.db.orders.find((x) => x.id === p.id); if (!o) throw err(404, 'অর্ডার নেই'); if (o.status !== 'pending') throw err(409, 'আগেই নিষ্পন্ন');
  o.status = 'rejected'; o.decidedAt = Date.now(); o.decidedBy = st.name; o.note = U.clean(b.note, 200); D.commit(true); aud(st, 'order_reject', o.no); return { order: orderView(o) };
});

route('GET', '/api/admin/packages', async (req) => { authStaff(req, 'orders.view'); return { packages: D.db.packages.slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map(pkgView) }; });
function pkgFrom(b, p) {
  const name = U.clean(b.name, 60), price = Math.floor(Number(b.price)), days = Math.floor(Number(b.days));
  if (!name) throw err(400, 'নাম দিন'); if (!(price > 0)) throw err(400, 'মূল্য সঠিক নয়'); if (!(days > 0 && days <= 3650)) throw err(400, 'মেয়াদ (দিন) সঠিক নয়');
  Object.assign(p, { name, price, days, features: (Array.isArray(b.features) ? b.features : String(b.features || '').split('\n')).map((x) => U.clean(x, 120)).filter(Boolean).slice(0, 12), popular: !!b.popular, lookup: !!b.lookup, active: b.active !== false, order: Math.floor(Number(b.order)) || p.order || 99 });
  return p;
}
route('POST', '/api/admin/packages', async (req, res, b) => { const st = authStaff(req, 'packages.manage'); const p = pkgFrom(b, { id: U.rid(4) }); D.db.packages.push(p); D.commit(true); aud(st, 'package_create', p.name); return { package: pkgView(p) }; });
route('PUT', '/api/admin/packages/:id', async (req, res, b, q, pa) => { const st = authStaff(req, 'packages.manage'); const p = D.db.packages.find((x) => x.id === pa.id); if (!p) throw err(404, 'প্যাকেজ নেই'); pkgFrom(b, p); D.commit(true); aud(st, 'package_update', p.name); return { package: pkgView(p) }; });
route('DELETE', '/api/admin/packages/:id', async (req, res, b, q, pa) => { const st = authStaff(req, 'packages.manage'); const p = D.db.packages.find((x) => x.id === pa.id); if (!p) throw err(404, 'প্যাকেজ নেই'); D.db.packages = D.db.packages.filter((x) => x !== p); D.commit(true); aud(st, 'package_delete', p.name); return { ok: true }; });

route('GET', '/api/admin/users', async (req, res, b, q) => {
  authStaff(req, 'users.view'); const s = U.clean(q.get('q'), 60).toLowerCase();
  return { users: D.db.users.filter((u) => !s || [u.name, u.email, u.phone, u.access && u.access.username].some((x) => String(x || '').toLowerCase().includes(s))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 500).map(userView) };
});
route('POST', '/api/admin/users', async (req, res, b) => {
  const st = authStaff(req, 'users.manage'); const name = U.clean(b.name, 80), email = U.clean(b.email, 120).toLowerCase(), phone = U.normPhone(b.phone);
  if (name.length < 2) throw err(400, 'নাম লিখুন'); if (!U.validEmail(email)) throw err(400, 'ইমেইল সঠিক নয়'); if (!U.validPhone(phone)) throw err(400, 'মোবাইল সঠিক নয়');
  if (D.db.users.some((u) => u.email === email || u.phone === phone)) throw err(409, 'ইমেইল/মোবাইল আগেই আছে');
  const uname = U.clean(b.username || email, 80).toLowerCase(); if (D.db.users.some((u) => u.access && u.access.username === uname)) throw err(409, 'এক্সটেনশন ইউজারনেম ব্যবহৃত');
  const sitePw = U.randPass(8), extPw = U.clean(b.extPassword, 60) || U.randPass(8);
  const u = { id: U.rid(5), name, email, phone, passHash: await U.hashPassword(sitePw), balance: 0, expiresAt: 0, pkgExpiresAt: 0, pkgName: '', access: { username: uname, passEnc: U.encrypt(extPw, D.DIR) }, blocked: false, createdAt: Date.now(), createdBy: st.username };
  D.db.users.push(u);
  const amt = Math.floor(Number(b.amount) || 0);
  if (amt > 0) { const a = L.walletAfter(u, amt); u.balance = a.balance; u.expiresAt = a.expiresAt; L.ledgerAdd(u, 'recharge', amt, a, 'অ্যাডমিন যোগ — ' + st.username); }
  const stt = L.stat(u);
  L.queueMessages(u, 'welcome', { balance: L.bn(stt.balance), expiry: L.fmtDate(stt.expiresAt), login: 'ওয়েবসাইট পাসওয়ার্ড: ' + sitePw + ' | ' + L.loginText(u.access, extPw) }, 'BDRIS Helper — অ্যাকাউন্ট তৈরি');
  D.commit(true); aud(st, 'user_create', email); N.kick();
  return { user: userView(u), sitePassword: sitePw, extPassword: extPw };
});
route('POST', '/api/admin/users/:id/adjust', async (req, res, b, q, p) => {
  const st = authStaff(req, 'users.manage'); const u = D.db.users.find((x) => x.id === p.id); if (!u) throw err(404, 'ইউজার নেই');
  const amount = Math.trunc(Number(b.amount) || 0), days = Math.trunc(Number(b.days) || 0), note = U.clean(b.note, 120);
  if (!amount && !days) throw err(400, 'পরিমাণ বা দিন দিন');
  if (Number(u.balance || 0) + amount < 0) throw err(400, 'ব্যালেন্স ঋণাত্মক হবে');
  u.balance = Number(u.balance || 0) + amount; if (days) u.expiresAt = Math.max(Date.now(), Number(u.expiresAt || 0)) + days * L.DAY;
  L.ledgerAdd(u, 'adjust', amount, { balance: u.balance, expiresAt: u.expiresAt }, (days ? days + ' দিন · ' : '') + (note || 'অ্যাডমিন সমন্বয়') + ' — ' + st.username); D.commit(true); aud(st, 'user_adjust', u.email + ' ' + amount + '/' + days);
  return { user: userView(u) };
});
route('POST', '/api/admin/users/:id/access', async (req, res, b, q, p) => {
  const st = authStaff(req, 'users.manage'); const u = D.db.users.find((x) => x.id === p.id); if (!u) throw err(404, 'ইউজার নেই');
  if ('blocked' in b) u.blocked = !!b.blocked;
  if ('accessOff' in b) u.accessOff = !!b.accessOff;
  if ('lookupAccess' in b) u.lookupAccess = ['allow', 'deny'].includes(b.lookupAccess) ? b.lookupAccess : '';
  let pw;
  if (b.resetExt) { const un = U.clean(b.username, 80).toLowerCase() || (u.access && u.access.username) || u.email; if (D.db.users.some((x) => x.id !== u.id && x.access && x.access.username === un)) throw err(409, 'ইউজারনেম ব্যবহৃত'); pw = U.clean(b.password, 60) || U.randPass(8); u.access = { username: un, passEnc: U.encrypt(pw, D.DIR) }; }
  if (u.blocked || u.accessOff || b.resetExt) D.db.extTokens = D.db.extTokens.filter((t) => t.userId !== u.id);
  if (u.blocked) D.db.sessions = D.db.sessions.filter((s) => !(s.kind === 'user' && s.id === u.id));
  D.commit(true); aud(st, 'user_access', u.email + ' ' + JSON.stringify({ blocked: u.blocked, off: u.accessOff, reset: !!b.resetExt }));
  return { user: userView(u), extPassword: pw };
});
route('GET', '/api/admin/users/:id/ledger', async (req, res, b, q, p) => { authStaff(req, 'ledger.view'); return { ledger: D.ledger.filter((e) => e.userId === p.id).slice(-200).reverse() }; });
route('GET', '/api/admin/ledger', async (req, res, b, q) => { authStaff(req, 'ledger.view'); const t = q.get('type'); return { ledger: D.ledger.filter((e) => !t || e.type === t).slice(-500).reverse() }; });

route('GET', '/api/admin/outbox', async (req) => { authStaff(req, 'messages.manage'); return { outbox: D.db.outbox.slice(-300).reverse(), notify: N.info() }; });
route('POST', '/api/admin/outbox/:id/sent', async (req, res, b, q, p) => { const st = authStaff(req, 'messages.manage'); const m = D.db.outbox.find((x) => x.id === p.id); if (!m) throw err(404, 'বার্তা নেই'); m.status = 'sent'; m.sentAt = Date.now(); m.manual = true; m.body = N.redact(m.body); D.commit(true); aud(st, 'outbox_manual_sent', m.id); return { ok: true }; });
route('POST', '/api/admin/outbox/:id/resend', async (req, res, b, q, p) => { const st = authStaff(req, 'messages.manage'); const m = D.db.outbox.find((x) => x.id === p.id); if (!m) throw err(404, 'বার্তা নেই'); m.status = 'queued'; m.attempts = 0; m.lastError = ''; D.commit(true); aud(st, 'outbox_resend', m.id); N.kick(); return { ok: true }; });

route('GET', '/api/admin/settings', async (req) => { authStaff(req, 'settings.manage'); const s = L.settings(); return { pay: s.pay, bank: s.bank, wa: s.wa, rc: L.rc(), guard: s.guard !== false, lookupOn: !(s.lookup && s.lookup.on === false), emailTpl: s.emailTpl, smsTpl: s.smsTpl, pkgEmailTpl: s.pkgEmailTpl, pkgSmsTpl: s.pkgSmsTpl, welcomeTpl: s.welcomeTpl, notify: N.info() }; });
route('PUT', '/api/admin/settings', async (req, res, b) => {
  const st = authStaff(req, 'settings.manage'), s = D.db.settings;
  for (const m of ['bkash', 'nagad', 'rocket']) if (b.pay && b.pay[m]) { s.pay = s.pay || {}; s.pay[m] = { number: U.clean(b.pay[m].number, 30), type: U.clean(b.pay[m].type, 20) }; }
  if (b.bank) s.bank = { bank: U.clean(b.bank.bank, 80), branch: U.clean(b.bank.branch, 80), accName: U.clean(b.bank.accName, 80), accNo: U.clean(b.bank.accNo, 40), routing: U.clean(b.bank.routing, 20) };
  if ('wa' in b) s.wa = U.clean(b.wa, 20);
  if ('guard' in b) s.guard = !!b.guard;
  if ('lookupOn' in b) s.lookup = { on: !!b.lookupOn };
  if (b.rc) { const r = b.rc; const min = Math.floor(Number(r.min)), fee = Math.floor(Number(r.fee)), days = Math.floor(Number(r.days)); if (!(min > 0 && fee > 0 && days > 0 && days <= 3650)) throw err(400, 'রিচার্জ নিয়মের মান সঠিক নয়'); if (fee > min) throw err(400, 'সাবমিট চার্জ ন্যূনতম রিচার্জের বেশি হতে পারে না'); s.rc = { min, fee, days, stack: !!r.stack, quick: (Array.isArray(r.quick) ? r.quick : String(r.quick || '').split(/[,\s]+/)).map(Number).filter((x) => x >= min).slice(0, 8) }; }
  for (const k of ['emailTpl', 'smsTpl', 'pkgEmailTpl', 'pkgSmsTpl', 'welcomeTpl']) if (typeof b[k] === 'string') s[k] = b[k].slice(0, 1000);
  D.commit(true); aud(st, 'settings_update'); return { ok: true };
});
route('GET', '/api/admin/site', async (req) => { authStaff(req, 'content.manage'); return { site: L.settings().site }; });
route('PUT', '/api/admin/site', async (req, res, b) => {
  const st = authStaff(req, 'content.manage'); const x = b.site || {};
  D.db.settings.site = { heroTitle: U.clean(x.heroTitle, 120), heroAccent: U.clean(x.heroAccent, 80), heroSub: U.clean(x.heroSub, 400), announcement: U.clean(x.announcement, 200), faq: (Array.isArray(x.faq) ? x.faq : []).slice(0, 20).map((f) => ({ q: U.clean(f.q, 160), a: U.clean(f.a, 500) })).filter((f) => f.q && f.a) };
  D.commit(true); aud(st, 'site_update'); return { ok: true };
});

// স্টাফ (পার্টনার/এডিটর) ম্যানেজমেন্ট — শুধু staff.manage (ডিফল্টে অ্যাডমিন)
const activeAdmins = () => D.db.staff.filter((s) => s.role === 'admin' && s.active).length;
route('GET', '/api/admin/staff', async (req) => { authStaff(req, 'staff.manage'); return { staff: D.db.staff.map(staffView), perms: L.PERMS, roleDefaults: L.ROLE_DEFAULTS, roles: L.ROLE_LABEL }; });
route('POST', '/api/admin/staff', async (req, res, b) => {
  const st = authStaff(req, 'staff.manage'); const username = U.clean(b.username, 40).toLowerCase(), role = ['admin', 'partner', 'editor'].includes(b.role) ? b.role : null;
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw err(400, 'ইউজারনেম ৩-৪০ অক্ষর (a-z 0-9 . _ -)'); if (!role) throw err(400, 'রোল বাছাই করুন');
  if (role === 'admin' && st.role !== 'admin') throw err(403, 'শুধু অ্যাডমিন অ্যাডমিন বানাতে পারে');
  if (D.db.staff.some((s) => s.username === username)) throw err(409, 'ইউজারনেম আছে');
  const pw = U.clean(b.password, 100) || U.randPass(10); if (pw.length < 8) throw err(400, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষর');
  const perms = role === 'admin' ? L.ALL_PERMS.slice() : (Array.isArray(b.perms) ? b.perms : L.ROLE_DEFAULTS[role]).filter((x) => L.ALL_PERMS.includes(x) && (x !== 'staff.manage' || st.role === 'admin'));
  const s = { id: U.rid(4), username, name: U.clean(b.name, 60) || username, email: U.clean(b.email, 120), role, perms, active: true, passHash: await U.hashPassword(pw), createdAt: Date.now() };
  D.db.staff.push(s); D.commit(true); aud(st, 'staff_create', username + ' ' + role); return { staff: staffView(s), password: pw };
});
route('PUT', '/api/admin/staff/:id', async (req, res, b, q, p) => {
  const st = authStaff(req, 'staff.manage'); const s = D.db.staff.find((x) => x.id === p.id); if (!s) throw err(404, 'স্টাফ নেই');
  if (s.role === 'admin' && st.role !== 'admin') throw err(403, 'অ্যাডমিন বদলানো যাবে না');
  if (s.id === st.id && (b.active === false || (b.role && b.role !== s.role))) throw err(400, 'নিজের রোল/স্ট্যাটাস বদলানো যাবে না');
  if ('name' in b) s.name = U.clean(b.name, 60) || s.name; if ('email' in b) s.email = U.clean(b.email, 120);
  if (b.role && ['admin', 'partner', 'editor'].includes(b.role) && b.role !== s.role) { if (s.role === 'admin' && activeAdmins() < 2) throw err(400, 'কমপক্ষে একজন অ্যাডমিন থাকতে হবে'); if (b.role === 'admin' && st.role !== 'admin') throw err(403, 'অনুমতি নেই'); s.role = b.role; if (!Array.isArray(b.perms)) s.perms = L.ROLE_DEFAULTS[b.role].slice(); }
  if (Array.isArray(b.perms) && s.role !== 'admin') s.perms = b.perms.filter((x) => L.ALL_PERMS.includes(x) && (x !== 'staff.manage' || st.role === 'admin'));
  if (s.role === 'admin') s.perms = L.ALL_PERMS.slice();
  if ('active' in b) { if (!b.active && s.role === 'admin' && activeAdmins() < 2) throw err(400, 'কমপক্ষে একজন সক্রিয় অ্যাডমিন থাকতে হবে'); s.active = !!b.active; if (!s.active) D.db.sessions = D.db.sessions.filter((x) => !(x.kind === 'staff' && x.id === s.id)); }
  D.commit(true); aud(st, 'staff_update', s.username + ' ' + s.role); return { staff: staffView(s) };
});
route('POST', '/api/admin/staff/:id/password', async (req, res, b, q, p) => {
  const st = authStaff(req, 'staff.manage'); const s = D.db.staff.find((x) => x.id === p.id); if (!s) throw err(404, 'স্টাফ নেই'); if (s.role === 'admin' && st.role !== 'admin') throw err(403, 'অনুমতি নেই');
  const pw = U.clean(b.password, 100) || U.randPass(10); if (pw.length < 8) throw err(400, 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষর');
  s.passHash = await U.hashPassword(pw); D.db.sessions = D.db.sessions.filter((x) => !(x.kind === 'staff' && x.id === s.id)); D.commit(true); aud(st, 'staff_password', s.username); return { password: pw };
});
route('DELETE', '/api/admin/staff/:id', async (req, res, b, q, p) => {
  const st = authStaff(req, 'staff.manage'); const s = D.db.staff.find((x) => x.id === p.id); if (!s) throw err(404, 'স্টাফ নেই');
  if (s.id === st.id) throw err(400, 'নিজেকে মোছা যাবে না'); if (s.role === 'admin' && (st.role !== 'admin' || activeAdmins() < 2)) throw err(400, 'এই অ্যাডমিন মোছা যাবে না');
  D.db.staff = D.db.staff.filter((x) => x !== s); D.db.sessions = D.db.sessions.filter((x) => !(x.kind === 'staff' && x.id === s.id)); D.commit(true); aud(st, 'staff_delete', s.username); return { ok: true };
});
route('POST', '/api/admin/password', async (req, res, b) => {
  const st = authStaff(req); if (!(await U.verifyPassword(b.old, st.passHash))) throw err(400, 'বর্তমান পাসওয়ার্ড ভুল'); if (String(b.password || '').length < 8) throw err(400, 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষর');
  st.passHash = await U.hashPassword(b.password); D.commit(true); aud(st, 'password_change'); return { ok: true };
});
route('GET', '/api/admin/audit', async (req) => { authStaff(req, 'staff.manage'); return { audit: D.readAudit(300) }; });

// রুট ম্যাচিং
function match(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const a = r.p.split('/'), b = pathname.split('/'); if (a.length !== b.length) continue;
    const params = {}; let ok = true;
    for (let i = 0; i < a.length; i++) { if (a[i][0] === ':') params[a[i].slice(1)] = decodeURIComponent(b[i]); else if (a[i] !== b[i]) { ok = false; break; } }
    if (ok) return { r, params };
  }
  return null;
}

// ---------- নিরাপত্তা হেডার ----------
function secHeaders(res, req, pathname) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (isSecure(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/')) { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('Cache-Control', 'no-store'); }
}

function sendJson(res, status, obj) { const s = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(s) }); res.end(s); }

function serveStatic(req, res, pathname) {
  let rel = pathname;
  if (rel === '/admin' || rel === '/admin/') rel = '/admin/index.html'; else if (rel === '/') rel = '/index.html';
  else if (rel.startsWith('/admin/') && !path.extname(rel)) rel = '/admin/index.html';
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) {
      if (!path.extname(pathname)) { return fs.readFile(path.join(PUB, 'index.html'), (e2, d) => { if (e2) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }); res.end(d); }); }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found');
    }
    const ext = path.extname(file).toLowerCase(), asset = rel.startsWith('/assets/');
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': asset ? 'public, max-age=300' : 'no-cache' });
    if (req.method === 'HEAD') return res.end(); fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), pathname = u.pathname.replace(/\/{2,}/g, '/');
  try {
    secHeaders(res, req, pathname);
    if (pathname === '/healthz') return sendJson(res, 200, { ok: true, storage: D.mode, users: D.db.users.length });
    if (pathname.startsWith('/api/')) {
      const isExt = pathname.startsWith('/api/ext/');
      if (isExt) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Max-Age', '86400'); if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); } }
      const m = match(req.method, pathname);
      if (!m) return sendJson(res, 404, { error: 'পাওয়া যায়নি' });
      if (req.method !== 'GET' && !isExt && req.headers['x-csrf'] !== '1') return sendJson(res, 403, { error: 'অনুরোধ বাতিল (CSRF)' });
      if (req.method !== 'GET' && !isExt) { const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) return sendJson(res, 403, { error: 'অনুরোধ বাতিল (origin)' }); }
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await U.readJson(req, 2e5);
      const out = await m.r.fn(req, res, body, u.searchParams, m.params);
      if (req.method !== 'GET') await D.settle();   // MySQL-এ সংরক্ষণ নিশ্চিত হওয়ার পর রেসপন্স
      return sendJson(res, 200, out);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, pathname);
  } catch (e) {
    const status = e.status || 500; if (status === 500) console.error('[error]', req.method, pathname, e);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'সার্ভারে সমস্যা হয়েছে' : e.message, ...(e.extra ? { detail: e.extra } : {}) });
  }
});

// ডেটাবেস প্রস্তুত না হওয়া পর্যন্ত সার্ভার চালু থাকে ও কারণ দেখায় (Bad Gateway এড়াতে); নিজে নিজে আবার চেষ্টা করে
let dbReady = false, dbError = '';
const origHandler = server.listeners('request')[0];
server.removeAllListeners('request');
server.on('request', (req, res) => {
  if (dbReady) return origHandler(req, res);
  const p = new URL(req.url, 'http://x').pathname;
  const body = { ok: false, ready: false, storage: D.mode, error: dbError || 'ডেটাবেস চালু হচ্ছে…' };
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(body)); }
  res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' });
  res.end('সার্ভার চালু হচ্ছে — ডেটাবেস: ' + body.error);
});
if (require.main === module) {
  server.requestTimeout = 30000; server.headersTimeout = 15000;
  server.listen(PORT, '0.0.0.0', () => console.log('[BDRIS Helper] পোর্ট ' + PORT + '-এ শুনছে | স্টোরেজ: ' + (D.mode === 'mysql' ? 'MySQL' : 'ফাইল ' + D.DIR) + ' | অ্যাডমিন: /admin'));
  (async () => {
    for (let i = 1; ; i++) {
      try { await D.init(); await bootstrap(); await D.settle(); dbReady = true; dbError = ''; console.log('[BDRIS Helper] ডেটাবেস প্রস্তুত'); N.kick(); return; }
      catch (e) { dbError = String((e && (e.code ? e.code + ': ' : '') + e.message) || e).replace(/:[^:@/\s]+@/g, ':***@').slice(0, 300); console.error('[db] চালু হয়নি (চেষ্টা ' + i + '): ' + dbError); await new Promise((r) => setTimeout(r, Math.min(30000, 3000 * i))); }
    }
  })();
}
module.exports = { server };
