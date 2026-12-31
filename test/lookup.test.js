'use strict';
// সংশোধনী সার্চ: মক bdris সার্ভারের বিরুদ্ধে (আসল সাইটে নয়) — সেশন/CSRF/ক্যাপচা প্রবাহ ও বার্ষিক-প্যাকেজ গেট
const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('child_process'), net = require('net'), http = require('http'), os = require('os'), fs = require('fs'), path = require('path');
let proc, B, dir, mock, seen = [];
const jar = {};
async function call(who, method, p, body) {
  const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json', 'x-csrf': '1', ...(jar[who] ? { cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0];
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
const free = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
test.before(async () => {
  mock = http.createServer((q, r) => {
    if (q.method === 'GET' && q.url === '/br/correction') { r.setHeader('Set-Cookie', 'JSESSIONID=S1; Path=/; HttpOnly'); r.setHeader('Content-Type', 'text/html'); return r.end('<meta name="_csrf" content="TOK123"><img alt="captcha" id="captcha" src="' + PNG + '">'); }
    let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
      seen.push({ url: q.url, cookie: q.headers.cookie, csrf: q.headers['x-csrf-token'], body: b });
      const f = new URLSearchParams(b); r.setHeader('Content-Type', 'application/json');
      if (q.headers.cookie !== 'JSESSIONID=S1' || q.headers['x-csrf-token'] !== 'TOK123' || f.get('captchaAns') !== 'ab12') { r.statusCode = 400; return r.end('{"message":"Invalid captcha"}'); }
      if (f.get('ubrn') === '20001234567890000') return r.end('[]');
      r.end(JSON.stringify([{ birthRegisterId: f.get('ubrn'), personDob: f.get('personBirthDate'), personNameBn: 'রহিম', personNameEn: 'RAHIM', fatherNameBn: 'করিম', fatherNameEn: 'KARIM', motherNameBn: 'সালমা', motherNameEn: 'SALMA', phone: null }]));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bhl-')); const port = await free(); B = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: port, DATA_DIR: dir, ADMIN_PASSWORD: 'Admin#12345', BDRIS_BASE: 'http://127.0.0.1:' + mock.address().port }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 150)); }
});
test.after(() => { proc.kill(); mock.close(); });
const reg = (n, e, p) => call(n, 'POST', '/api/auth/register', { name: n, email: e, phone: p, password: 'secret12' });

test('বার্ষিক ছাড়া ব্লক; বার্ষিক কিনলে সার্চ চলে; অ্যাডমিন ওভাররাইড', async () => {
  await reg('U1', 'u1@x.com', '01711111111');
  assert.equal((await call('U1', 'POST', '/api/lookup/start', {})).s, 403);
  assert.equal((await call('U1', 'GET', '/api/me')).j.lookup.allowed, false);
  await call('admin', 'POST', '/api/admin/login', { username: 'admin', password: 'Admin#12345' });
  const pk = (await call('U1', 'GET', '/api/public')).j.packages;
  const annual = pk.find((p) => p.name === 'বার্ষিক'), monthly = pk.find((p) => p.name === 'মাসিক');
  assert.equal(annual.lookup, true); assert.equal(monthly.lookup, false);
  // মাসিক কিনলে এখনো ব্লক
  let o = await call('U1', 'POST', '/api/orders', { kind: 'package', pkgId: monthly.id, amount: monthly.price, method: 'bkash', trx: 'TRXMONTH1', sender: '01700000000' });
  await call('admin', 'POST', '/api/admin/orders/' + o.j.order.id + '/approve', { username: 'u1-ext', password: 'u1extpass1' });
  assert.equal((await call('U1', 'POST', '/api/lookup/start', {})).s, 403);
  // বার্ষিক কিনলে চালু
  o = await call('U1', 'POST', '/api/orders', { kind: 'package', pkgId: annual.id, amount: annual.price, method: 'bkash', trx: 'TRXANNUAL1', sender: '01700000000' });
  await call('admin', 'POST', '/api/admin/orders/' + o.j.order.id + '/approve', {});
  const st = await call('U1', 'POST', '/api/lookup/start', {}); assert.equal(st.s, 200); assert.match(st.j.captcha, /^data:image\/png;base64,/);
  // ভুল ক্যাপচা → ত্রুটি, নতুন ক্যাপচা লাগবে
  let r = await call('U1', 'POST', '/api/lookup/search', { sid: st.j.sid, ubrn: '20011234567890123', dob: '01/02/2001', captcha: 'zzzz' }); assert.equal(r.s, 422); assert.match(r.j.error, /Invalid captcha/);
  assert.equal((await call('U1', 'POST', '/api/lookup/search', { sid: st.j.sid, ubrn: '20011234567890123', dob: '01/02/2001', captcha: 'ab12' })).s, 410);
  // সঠিক
  const s2 = await call('U1', 'POST', '/api/lookup/start', {});
  r = await call('U1', 'POST', '/api/lookup/search', { sid: s2.j.sid, ubrn: '20011234567890123', dob: '01/02/2001', captcha: 'ab12' });
  assert.equal(r.s, 200); assert.equal(r.j.person.nameBn, 'রহিম'); assert.equal(r.j.person.fatherNameEn, 'KARIM'); assert.equal(r.j.person.phone, '');
  const last = seen[seen.length - 1]; assert.match(last.body, /officeAddressType=BANGLADESH/); assert.match(last.body, /personBirthDate=01%2F02%2F2001/);
  // ফলাফল না থাকলে ৪০৪; ইনপুট যাচাই
  const s3 = await call('U1', 'POST', '/api/lookup/start', {}); assert.equal((await call('U1', 'POST', '/api/lookup/search', { sid: s3.j.sid, ubrn: '123', dob: '01/02/2001', captcha: 'ab12' })).s, 400);
  assert.equal((await call('U1', 'POST', '/api/lookup/search', { sid: s3.j.sid, ubrn: '20001234567890000', dob: '01/02/2001', captcha: 'ab12' })).s, 404);
  // অ্যাডমিন deny
  const uid = (await call('admin', 'GET', '/api/admin/users')).j.users.find((u) => u.email === 'u1@x.com').id;
  await call('admin', 'POST', '/api/admin/users/' + uid + '/access', { lookupAccess: 'deny' });
  assert.equal((await call('U1', 'POST', '/api/lookup/start', {})).s, 403);
  await call('admin', 'POST', '/api/admin/users/' + uid + '/access', { lookupAccess: '' });
  // গ্লোবাল বন্ধ
  await call('admin', 'PUT', '/api/admin/settings', { lookupOn: false });
  assert.equal((await call('U1', 'POST', '/api/lookup/start', {})).s, 403);
  await call('admin', 'PUT', '/api/admin/settings', { lookupOn: true });
  assert.equal((await call('U1', 'POST', '/api/lookup/start', {})).s, 200);
  // মাসিক-ইউজারকে allow ওভাররাইড
  await reg('U2', 'u2@x.com', '01722222222'); const u2 = (await call('admin', 'GET', '/api/admin/users')).j.users.find((u) => u.email === 'u2@x.com').id;
  await call('admin', 'POST', '/api/admin/users/' + u2 + '/access', { lookupAccess: 'allow' });
  assert.equal((await call('U2', 'POST', '/api/lookup/start', {})).s, 200);
});
