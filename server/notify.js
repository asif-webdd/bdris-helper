'use strict';
// ইমেইল (SMTP) ও এসএমএস (HTTP গেটওয়ে) পাঠানো। কনফিগ না থাকলে বার্তা "queued" থাকে (অ্যাডমিন হাতে পাঠাবে)।
const net = require('net');
const tls = require('tls');
const http = require('http');
const https = require('https');
const D = require('./db');

const env = (k, d = '') => process.env[k] || d;
const emailEnabled = () => !!env('SMTP_HOST');
const smsEnabled = () => !!env('SMS_PROVIDER');
const info = () => ({ email: emailEnabled(), sms: smsEnabled(), smsProvider: env('SMS_PROVIDER') });

// ---------- SMTP (ন্যূনতম, UTF-8) ----------
function smtpSend({ to, subject, body }) {
  const host = env('SMTP_HOST'), port = Number(env('SMTP_PORT', '587')), user = env('SMTP_USER'), pass = env('SMTP_PASS');
  const from = env('SMTP_FROM', user), secure = env('SMTP_SECURE', port === 465 ? 'true' : 'false') === 'true', startTls = env('SMTP_STARTTLS', 'true') !== 'false' && !secure;
  const fromAddr = (from.match(/<([^>]+)>/) || [null, from])[1];
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  const msg = ['From: ' + from, 'To: ' + to, 'Subject: =?UTF-8?B?' + b64(subject) + '?=', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', 'Date: ' + new Date().toUTCString(), '', (b64(body).match(/.{1,76}/g) || []).join('\r\n')].join('\r\n');
  return new Promise((resolve, reject) => {
    let sock = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
    let buf = '', step = 0, ended = false, upgraded = false;
    const done = (err) => { if (ended) return; ended = true; try { sock.destroy(); } catch { /* ignore */ } err ? reject(err) : resolve(); };
    sock.setTimeout(20000, () => done(new Error('SMTP timeout')));
    sock.on('error', done);
    const send = (l) => sock.write(l + '\r\n');
    const queue = [];
    const plan = () => {
      queue.length = 0;
      queue.push(['EHLO bdris-helper', 250]);
      if (startTls && !upgraded) { queue.push(['STARTTLS', 220, 'tls']); return; }
      if (user) queue.push(['AUTH LOGIN', 334], [b64(user), 334], [b64(pass), 235]);
      queue.push(['MAIL FROM:<' + fromAddr + '>', 250], ['RCPT TO:<' + to + '>', 250], ['DATA', 354], [msg.replace(/\r\n\./g, '\r\n..') + '\r\n.', 250], ['QUIT', 221]);
    };
    let expect = 220, first = true;
    const onLine = (code, last) => {
      if (!last) return;
      if (code !== expect && !(first && code === 220)) return done(new Error('SMTP ' + code + ' (' + expect + ' প্রত্যাশিত)'));
      first = false;
      if (!queue.length) plan();
      const next = queue.shift();
      if (!next) return done();
      if (next[0] === 'QUIT') { send('QUIT'); return done(); }
      expect = next[1];
      send(next[0]);
      if (next[2] === 'tls') {
        // STARTTLS: 220 পেলে সংযোগ আপগ্রেড
        const onTls = (d) => { if (/^220/.test(String(d))) { sock.removeListener('data', onTls); sock.removeAllListeners('data'); const plain = sock; sock = tls.connect({ socket: plain, servername: host }, () => { upgraded = true; queue.length = 0; first = false; expect = 250; buf = ''; sock.on('data', onData); plan(); const n = queue.shift(); send(n[0]); }); sock.on('error', done); } };
        sock.removeAllListeners('data'); sock.on('data', onTls);
      }
    };
    const onData = (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); const m = /^(\d{3})([ -])/.exec(line); if (m) onLine(Number(m[1]), m[2] === ' '); }
    };
    sock.on('data', onData);
  });
}

// ---------- এসএমএস ----------
const intl = (p) => '88' + String(p).replace(/\D/g, '').replace(/^88/, '');
function httpReq(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), lib = u.protocol === 'https:' ? https : http;
    const r = lib.request(u, { method, headers, timeout: 20000 }, (res) => { let t = ''; res.on('data', (c) => { t += c; if (t.length > 20000) res.destroy(); }); res.on('end', () => resolve({ status: res.statusCode, text: t })); });
    r.on('timeout', () => r.destroy(new Error('SMS timeout'))); r.on('error', reject); if (body) r.write(body); r.end();
  });
}
async function smsSend({ to, body }) {
  const p = env('SMS_PROVIDER');
  if (p === 'bulksmsbd') {
    const url = env('SMS_URL', 'http://bulksmsbd.net/api/smsapi') + '?api_key=' + encodeURIComponent(env('SMS_API_KEY')) + '&type=text&number=' + encodeURIComponent(intl(to)) + '&senderid=' + encodeURIComponent(env('SMS_SENDER_ID')) + '&message=' + encodeURIComponent(body);
    const r = await httpReq(url);
    let j = null; try { j = JSON.parse(r.text); } catch { /* ignore */ }
    if (r.status >= 300 || (j && j.response_code && Number(j.response_code) !== 202)) throw new Error('SMS গেটওয়ে: ' + r.status + ' ' + r.text.slice(0, 120));
    return;
  }
  if (p === 'custom') {
    // SMS_URL (+ঐচ্ছিক SMS_BODY JSON টেমপ্লেট) — প্লেসহোল্ডার {to} {text}। SMS_METHOD=GET|POST
    const enc = (s) => encodeURIComponent(s), method = env('SMS_METHOD', 'GET').toUpperCase();
    const url = env('SMS_URL').replace('{to}', enc(intl(to))).replace('{text}', enc(body));
    const tpl = env('SMS_BODY');
    const payload = tpl ? tpl.replace('{to}', JSON.stringify(intl(to)).slice(1, -1)).replace('{text}', JSON.stringify(body).slice(1, -1)) : undefined;
    const headers = tpl ? { 'content-type': 'application/json' } : {};
    if (env('SMS_AUTH')) headers.authorization = env('SMS_AUTH');
    const r = await httpReq(url, { method, headers: { ...headers, ...(payload ? { 'content-length': Buffer.byteLength(payload) } : {}) }, body: payload });
    if (r.status >= 300) throw new Error('SMS গেটওয়ে: ' + r.status + ' ' + r.text.slice(0, 120));
    return;
  }
  throw new Error('অজানা SMS_PROVIDER');
}

const redact = (b) => String(b).replace(/(পাসওয়ার্ড|পাস):\s*\S+/g, '$1: ••••••');
let running = false;
// queued বার্তাগুলো পাঠানোর চেষ্টা (সর্বোচ্চ ৫ বার)
async function flushQueue() {
  if (running) return; running = true;
  try {
    for (const m of D.db.outbox.filter((x) => x.status === 'queued' || (x.status === 'failed' && x.attempts < 5 && x.retry))) {
      const enabled = m.kind === 'email' ? emailEnabled() : smsEnabled();
      if (!enabled) continue;
      m.attempts = (m.attempts || 0) + 1;
      try { await (m.kind === 'email' ? smtpSend(m) : smsSend(m)); m.status = 'sent'; m.sentAt = Date.now(); m.body = redact(m.body); m.lastError = ''; delete m.retry; }
      catch (e) { m.lastError = String(e.message || e).slice(0, 200); m.status = m.attempts >= 5 ? 'failed' : 'queued'; if (m.status === 'failed') m.retry = false; }
      D.commit();
    }
  } finally { running = false; }
}
function kick() { setImmediate(() => flushQueue().catch(() => {})); }
const retryTimer = setInterval(() => flushQueue().catch(() => {}), 60000); retryTimer.unref();

module.exports = { info, flushQueue, kick, redact, smtpSend, smsSend };
