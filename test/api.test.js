'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('child_process'), net = require('net'), http = require('http'), os = require('os'), fs = require('fs'), path = require('path');

let proc, B, dir, smtpMsgs = [], smsReqs = [], smtpSrv, smsSrv;
const jar = {};
async function call(who, method, p, body, hdr) {
  const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json', 'x-csrf': '1', ...(jar[who] ? { cookie: jar[who] } : {}), ...(hdr || {}) }, body: body ? JSON.stringify(body) : undefined });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
const free = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

// ন্যূনতম মক SMTP
function mockSmtp(port) {
  return new Promise((res) => {
    smtpSrv = net.createServer((sock) => {
      let data = false, buf = '', mail = '';
      sock.on('error', () => {}); sock.write('220 mock\r\n');
      sock.on('data', (d) => {
        buf += d.toString();
        let i; while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (data) { if (line === '.') { data = false; smtpMsgs.push(mail); mail = ''; sock.write('250 ok\r\n'); } else mail += line + '\n'; continue; }
          if (/^EHLO/.test(line)) sock.write('250-mock\r\n250 AUTH LOGIN\r\n'); else if (/^AUTH LOGIN/.test(line)) sock.write('334 VXNlcg==\r\n'); else if (/^[A-Za-z0-9+/=]+$/.test(line) && !/^(DATA|QUIT)$/.test(line)) sock.write(line === Buffer.from('pw').toString('base64') ? '235 ok\r\n' : '334 UGFzcw==\r\n');
          else if (/^(MAIL|RCPT)/.test(line)) sock.write('250 ok\r\n'); else if (/^DATA/.test(line)) { data = true; sock.write('354 go\r\n'); } else if (/^QUIT/.test(line)) { sock.write('221 bye\r\n'); sock.end(); }
        }
      });
    }).listen(port, res);
  });
}
function mockSms(port) { return new Promise((res) => { smsSrv = http.createServer((q, r) => { smsReqs.push(q.url); r.end('{"ok":1}'); }).listen(port, res); }); }

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-')); const port = await free(), sp = await free(), mp = await free();
  await mockSmtp(sp); await mockSms(mp); B = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: port, DATA_DIR: dir, ADMIN_PASSWORD: 'Admin#12345', SMTP_HOST: '127.0.0.1', SMTP_PORT: sp, SMTP_USER: 'u', SMTP_PASS: 'pw', SMTP_SECURE: 'false', SMTP_STARTTLS: 'false', SMTP_FROM: 'x@y.com', SMS_PROVIDER: 'custom', SMS_URL: 'http://127.0.0.1:' + mp + '/send?to={to}&text={text}' }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 150)); }
});
test.after(() => { proc.kill(); smtpSrv.close(); smsSrv.close(); smtpSrv.unref?.(); });

const reg = (n, e, p) => call(n, 'POST', '/api/auth/register', { name: n, email: e, phone: p, password: 'secret12' });
const order = (who, body) => call(who, 'POST', '/api/orders', { method: 'bkash', sender: '01700000000', ...body });
const approve = (id, b) => call('admin', 'POST', '/api/admin/orders/' + id + '/approve', b || {});

test('নিরাপত্তা: CSRF হেডার ছাড়া POST বাতিল; /admin pageগুলো noindex', async () => {
  const r = await fetch(B + '/api/auth/login', { method: 'POST', body: '{}' }); assert.equal(r.status, 403);
  const a = await fetch(B + '/admin'); assert.equal(a.status, 200); assert.match(a.headers.get('x-robots-tag'), /noindex/);
  assert.match(a.headers.get('content-security-policy'), /script-src 'self'/);
});
test('রেজিস্ট্রেশন ভ্যালিডেশন ও ডুপ্লিকেট', async () => {
  assert.equal((await reg('A', 'bad', '017')).s, 400);
  assert.equal((await reg('Rahim', 'rahim@t.com', '01711111111')).s, 200);
  assert.equal((await reg('Rahim2', 'rahim@t.com', '01722222222')).s, 409);
});
test('রিচার্জ: ন্যূনতম ৫০, ডুপ্লিকেট TrxID, অনুমোদনে ৩০ দিন, ইমেইল+এসএমএস ডেলিভারি', async () => {
  assert.equal((await order('Rahim', { kind: 'recharge', amount: 49, trx: 'TRX0001AA' })).s, 400);
  const o = await order('Rahim', { kind: 'recharge', amount: 100, trx: 'TRX0001AA' }); assert.equal(o.s, 200);
  assert.equal((await order('Rahim', { kind: 'recharge', amount: 100, trx: 'trx0001aa' })).s, 409);
  assert.equal((await call('admin', 'POST', '/api/admin/login', { username: 'admin', password: 'Admin#12345' })).s, 200);
  const r = await approve(o.j.order.id); assert.equal(r.s, 200); assert.equal(r.j.firstAccess, true);
  assert.equal((await approve(o.j.order.id)).s, 409);
  const me = await call('Rahim', 'GET', '/api/me'); assert.equal(me.j.user.balance, 100); assert.equal(me.j.user.daysLeft, 30); assert.ok(me.j.access.password);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(smtpMsgs.length, 1); assert.ok(smtpMsgs[0].includes('Subject:')); assert.ok(smsReqs.length >= 1 && smsReqs[0].includes('to=8801711111111'));
  const out = await call('admin', 'GET', '/api/admin/outbox'); assert.ok(out.j.outbox.every((m) => m.status === 'sent')); assert.ok(out.j.outbox.every((m) => !/পাসওয়ার্ড: [a-z0-9]{8}/.test(m.body)), 'পাঠানোর পর পাসওয়ার্ড মুছে ফেলা');
});
test('এক্সটেনশন: লগইন, চার্জ ৫, idempotent, ব্যালেন্স শেষে 402', async () => {
  const me = await call('Rahim', 'GET', '/api/me'); const lg = await call('x', 'POST', '/api/ext/login', { username: me.j.access.username, password: me.j.access.password }); assert.equal(lg.s, 200);
  const H = { authorization: 'Bearer ' + lg.j.token };
  assert.equal((await call('x', 'POST', '/api/ext/login', { username: me.j.access.username, password: 'no' })).s, 401);
  const c1 = await call('x', 'POST', '/api/ext/charge', { submitId: 'sid-aaaaaaaa' }, H); assert.equal(c1.j.status.balance, 95);
  const c2 = await call('x', 'POST', '/api/ext/charge', { submitId: 'sid-aaaaaaaa' }, H); assert.equal(c2.j.duplicate, true); assert.equal(c2.j.status.balance, 95);
  assert.equal((await call('x', 'GET', '/api/ext/status', null, { authorization: 'Bearer bad' })).s, 401);
  // ব্যালেন্স ৩ করে দিলে ৪০২
  const us = await call('admin', 'GET', '/api/admin/users?q=rahim'); await call('admin', 'POST', '/api/admin/users/' + us.j.users[0].id + '/adjust', { amount: -92, note: 't' });
  const c3 = await call('x', 'POST', '/api/ext/charge', { submitId: 'sid-bbbbbbbb' }, H); assert.equal(c3.s, 402);
  assert.equal((await call('x', 'GET', '/api/ext/status', null, H)).j.status.active, false);
});
test('প্যাকেজ: মেয়াদে চার্জ ০, ওয়ালেট অপরিবর্তিত; রিচার্জের মেয়াদ স্ট্যাক (১০+৩০=৪০)', async () => {
  await reg('Karim', 'karim@t.com', '01733333333');
  const pk = (await call('Karim', 'GET', '/api/public')).j.packages[0];
  const o = await order('Karim', { kind: 'package', pkgId: pk.id, trx: 'TRXPKG001' }); assert.equal(o.j.order.amount, pk.price);
  await approve(o.j.order.id, { username: 'karim-ext', password: 'karimpass1' });
  const lg = await call('k', 'POST', '/api/ext/login', { username: 'karim-ext', password: 'karimpass1' }); const H = { authorization: 'Bearer ' + lg.j.token };
  const c = await call('k', 'POST', '/api/ext/charge', { submitId: 'sid-pkg00001' }, H); assert.equal(c.j.charged, 0); assert.equal(c.j.status.mode, 'package'); assert.equal(c.j.status.balance, 0);
  // স্ট্যাকিং: অ্যাডজাস্টে ১০ দিন, তারপর ৫০ রিচার্জ → ৪০
  await reg('Salma', 'salma@t.com', '01744444444'); const us = await call('admin', 'GET', '/api/admin/users?q=salma');
  await call('admin', 'POST', '/api/admin/users/' + us.j.users[0].id + '/adjust', { amount: 5, days: 10, note: 'seed' });
  const ro = await order('Salma', { kind: 'recharge', amount: 50, trx: 'TRXSTACK1' }); await approve(ro.j.order.id);
  assert.equal((await call('Salma', 'GET', '/api/me')).j.user.daysLeft, 40);
});
test('ডাইনামিক রিচার্জ নিয়ম: সেটিংস বদলালে কার্যকর', async () => {
  const s = await call('admin', 'PUT', '/api/admin/settings', { rc: { min: 100, fee: 7, days: 15, stack: true, quick: '100,200' } }); assert.equal(s.s, 200);
  assert.equal((await call('Salma', 'POST', '/api/orders', { kind: 'recharge', amount: 99, method: 'bkash', trx: 'TRXMIN99', sender: '01700000000' })).s, 400);
  assert.equal((await call('admin', 'PUT', '/api/admin/settings', { rc: { min: 50, fee: 80, days: 30 } })).s, 400);
  await call('admin', 'PUT', '/api/admin/settings', { rc: { min: 50, fee: 5, days: 30, stack: true, quick: '50,100' } });
});
test('স্টাফ: পার্টনার/এডিটর তৈরি, অনুমতি সীমা, শেষ অ্যাডমিন সুরক্ষা', async () => {
  const p = await call('admin', 'POST', '/api/admin/staff', { username: 'partner1', role: 'partner', password: 'Partner#123' }); assert.equal(p.s, 200);
  const e = await call('admin', 'POST', '/api/admin/staff', { username: 'editor1', role: 'editor', password: 'Editor#1234' }); assert.equal(e.s, 200);
  assert.equal((await call('pt', 'POST', '/api/admin/login', { username: 'partner1', password: 'Partner#123' })).s, 200);
  assert.equal((await call('ed', 'POST', '/api/admin/login', { username: 'editor1', password: 'Editor#1234' })).s, 200);
  assert.equal((await call('pt', 'GET', '/api/admin/staff')).s, 403);
  assert.equal((await call('pt', 'GET', '/api/admin/settings')).s, 403);
  assert.equal((await call('pt', 'GET', '/api/admin/orders')).s, 200);
  assert.equal((await call('ed', 'POST', '/api/admin/orders/x/approve', {})).s, 403);
  assert.equal((await call('ed', 'PUT', '/api/admin/site', { site: { heroTitle: 'নতুন শিরোনাম', heroAccent: 'x', heroSub: 'y', faq: [] } })).s, 200);
  assert.equal((await call('x', 'GET', '/api/public')).j.site.heroTitle, 'নতুন শিরোনাম');
  assert.equal((await call('pt', 'POST', '/api/admin/staff', { username: 'x1234', role: 'admin', password: 'Xxxxxxxx1' })).s, 403);
  const list = await call('admin', 'GET', '/api/admin/staff'); const me = list.j.staff.find((s) => s.username === 'admin');
  assert.equal((await call('admin', 'DELETE', '/api/admin/staff/' + me.id)).s, 400);
  assert.equal((await call('admin', 'PUT', '/api/admin/staff/' + me.id, { active: false })).s, 400);
  // নিষ্ক্রিয় করলে সাথে সাথে সেশন বাতিল
  const pt = list.j.staff.find((s) => s.username === 'partner1'); await call('admin', 'PUT', '/api/admin/staff/' + pt.id, { active: false });
  assert.equal((await call('pt', 'GET', '/api/admin/orders')).s, 401);
});
test('ডেটা পার্সিস্ট: রিস্টার্টের পর ব্যালেন্স থাকে', async () => {
  const before = (await call('Salma', 'GET', '/api/me')).j.user.balance; assert.ok(before > 0);
  const port = new URL(B).port; proc.kill(); await new Promise((r) => setTimeout(r, 500));
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: port, DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch { /* */ } await new Promise((r) => setTimeout(r, 150)); }
  const lg = await call('Salma', 'POST', '/api/auth/login', { email: 'salma@t.com', password: 'secret12' }); assert.equal(lg.s, 200); assert.equal(lg.j.user.balance, before);
});

// ---- MySQL মোড (নকল mysql2 দিয়ে): রিস্টার্টের পর ইউজার/ব্যালেন্স/লেজার/অ্যাডমিন পাসওয়ার্ড টিকে থাকে ----
test('MySQL মোড: রিস্টার্টে সব ডেটা থাকে, ব্যালেন্স অক্ষত', async () => {
  const port = await free(), f = path.join(os.tmpdir(), 'fakemysql-' + Date.now() + '.json'), base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, PORT: port, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'bh2-')), MYSQL_URL: 'mysql://u:p@127.0.0.1:3306/bh', BH_MYSQL_MODULE: path.join(__dirname, 'fake-mysql2.js'), BH_FAKE_MYSQL_FILE: f, ADMIN_PASSWORD: 'Admin#12345' };
  const start = async () => { const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env, stdio: 'ignore' }); for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { /* */ } await new Promise((r) => setTimeout(r, 150)); } return p; };
  const J = async (ck, m, u, b) => { const r = await fetch(base + u, { method: m, headers: { 'content-type': 'application/json', 'x-csrf': '1', ...(ck.v ? { cookie: ck.v } : {}) }, body: b ? JSON.stringify(b) : undefined }); const c = r.headers.get('set-cookie'); if (c) ck.v = c.split(';')[0]; return { s: r.status, j: await r.json() }; };
  let p = await start(); const adm = {}, usr = {};
  assert.equal((await (await fetch(base + '/healthz')).json()).storage, 'mysql');
  await J(adm, 'POST', '/api/admin/login', { username: 'admin', password: 'Admin#12345' });
  await J(usr, 'POST', '/api/auth/register', { name: 'Mysql User', email: 'm@t.com', phone: '01755555555', password: 'secret12' });
  const o = await J(usr, 'POST', '/api/orders', { kind: 'recharge', amount: 200, method: 'bkash', trx: 'MYSQLTRX1', sender: '01700000000' });
  await J(adm, 'POST', '/api/admin/orders/' + o.j.order.id + '/approve', {});
  await J(adm, 'POST', '/api/admin/password', { old: 'Admin#12345', password: 'NewAdmin#9999' });
  p.kill(); await new Promise((r) => setTimeout(r, 400));
  const saved = JSON.parse(fs.readFileSync(f, 'utf8')); assert.ok(Object.keys(saved.docs).some((k) => k.startsWith('users')), 'users সারি আছে'); assert.equal(saved.ledger.length, 1);
  p = await start();
  const a2 = {}, u2 = {};
  assert.equal((await J(a2, 'POST', '/api/admin/login', { username: 'admin', password: 'NewAdmin#9999' })).s, 200, 'বদলানো অ্যাডমিন পাসওয়ার্ড রিডিপ্লয়ের পরও থাকে');
  assert.equal((await J(a2, 'POST', '/api/admin/login', { username: 'admin', password: 'Admin#12345' })).s, 401);
  const lg = await J(u2, 'POST', '/api/auth/login', { email: 'm@t.com', password: 'secret12' }); assert.equal(lg.s, 200); assert.equal(lg.j.user.balance, 200);
  assert.equal((await J(u2, 'GET', '/api/me')).j.ledger.length, 1);
  // সেশনও টিকে (কুকি সহ)
  assert.equal((await J(adm, 'GET', '/api/admin/me')).s, 200);
  p.kill();
});
