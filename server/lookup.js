'use strict';
// সংশোধনী তথ্য-অনুসন্ধান: bdris-এর "জন্ম তথ্য সংশোধন" পেজের সেশনে ব্যবহারকারীর টাইপ করা ক্যাপচা দিয়ে সার্চ।
// ক্যাপচা সার্ভার অনুমান/বাইপাস করে না; ব্যক্তির তথ্য ডিস্কে/লগে রাখা হয় না — শুধু মেমরিতে সেশন (৮ মিনিট)।
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const BASE = () => (process.env.BDRIS_BASE || 'https://bdris.gov.bd').replace(/\/$/, '');
const BROWSER = { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', 'Accept-Encoding': 'identity', 'Upgrade-Insecure-Requests': '1', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-User': '?1', 'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"', 'Sec-Ch-Ua-Mobile': '?0', 'Sec-Ch-Ua-Platform': '"Windows"', 'Cache-Control': 'max-age=0' };
const TTL = 8 * 60 * 1000, MAX = 400, UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const sess = new Map();
const sweep = () => { const n = Date.now(); for (const [k, v] of sess) if (v.exp < n) sess.delete(k); };

function req(method, url, { headers = {}, body, jar } = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), lib = u.protocol === 'http:' ? http : https;
    const h = { 'User-Agent': UA, 'Accept-Language': 'bn,en;q=0.8', ...headers };
    if (jar && jar.c.size) h.Cookie = [...jar.c].map(([k, v]) => k + '=' + v).join('; ');
    if (body) { h['Content-Length'] = Buffer.byteLength(body); }
    const r = lib.request({ method, hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, headers: h, timeout: 20000 }, (res) => {
      if (jar) for (const sc of res.headers['set-cookie'] || []) { const m = /^([^=;\s]+)=([^;]*)/.exec(sc); if (m) { if (/;\s*max-age=0/i.test(sc) || m[2] === '') jar.c.delete(m[1]); else jar.c.set(m[1], m[2]); } }
      const chunks = []; let n = 0;
      res.on('data', (d) => { n += d.length; if (n > 4e6) { r.destroy(new Error('too large')); return; } chunks.push(d); });
      res.on('end', async () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 4 && method === 'GET') {
          try { return resolve(await req('GET', new URL(res.headers.location, url).href, { headers, jar }, hops + 1)); } catch (e) { return reject(e); }
        }
        resolve({ status: res.statusCode, text, headers: res.headers });
      });
    });
    r.on('timeout', () => r.destroy(new Error('timeout')));
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

const fail = (status, message) => Object.assign(new Error(message), { status });

async function start() {
  sweep(); if (sess.size >= MAX) throw fail(503, 'এখন অনেক অনুরোধ চলছে — কিছুক্ষণ পরে চেষ্টা করুন');
  const jar = { c: new Map() };
  let r;
  try {
    await req('GET', BASE() + '/', { jar, headers: BROWSER }).catch(() => null);   // প্রথমে হোম পেজ: সাইটের নিরাপত্তা-কুকি নেওয়া
    r = await req('GET', BASE() + '/br/correction', { jar, headers: { ...BROWSER, 'Sec-Fetch-Site': 'same-origin', Referer: BASE() + '/' } });
  } catch (e) { console.error('[lookup] সংযোগ ব্যর্থ:', e.code || e.message); throw fail(502, 'সরকারি সাইটে সংযোগ করা যাচ্ছে না — একটু পরে আবার চেষ্টা করুন'); }
  if (r.status !== 200) {
    console.error('[lookup] bdris GET /br/correction →', r.status, '| server:', r.headers.server || '-', '| body:', String(r.text).replace(/\s+/g, ' ').slice(0, 160));
    throw fail(502, r.status === 403 ? 'সরকারি সাইট এই সার্ভারের সংযোগ আটকে দিচ্ছে (403) — সার্ভারের IP ব্লক হতে পারে' : 'সরকারি সাইট সাড়া দিচ্ছে না (' + r.status + ')');
  }
  const csrf = (/<meta\s+name=["']_csrf["']\s+content=["']([^"']+)["']/i.exec(r.text) || [])[1];
  const cap = (/<img[^>]*id=["']captcha["'][^>]*src=["'](data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+)["']/i.exec(r.text) || /<img[^>]*src=["'](data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+)["'][^>]*id=["']captcha["']/i.exec(r.text) || [])[1];
  if (!csrf || !cap) throw fail(502, 'সরকারি পেজ থেকে ক্যাপচা পাওয়া যায়নি — পেজের কাঠামো বদলে থাকতে পারে');
  const id = crypto.randomBytes(18).toString('base64url');
  sess.set(id, { jar, csrf, exp: Date.now() + TTL });
  return { sid: id, captcha: cap };
}

const USED = new Set(['personNameBn','personNameEn','fatherNameBn','fatherNameEn','motherNameBn','motherNameEn','birthRegisterId','personDob','registrationOfficeNameBn','registrationOfficeNameEn','officeAddressBn','officeAddressEn','phone','email']);
const cl = (x) => (x == null || x === 'null' || x === 'undefined' ? '' : String(x).trim());
function person(row) {
  return {
    nameBn: cl(row.personNameBn), nameEn: cl(row.personNameEn), fatherNameBn: cl(row.fatherNameBn), fatherNameEn: cl(row.fatherNameEn),
    motherNameBn: cl(row.motherNameBn), motherNameEn: cl(row.motherNameEn), brn: cl(row.birthRegisterId), dob: cl(row.personDob),
    officeBn: cl(row.registrationOfficeNameBn), officeEn: cl(row.registrationOfficeNameEn), officeAddressBn: cl(row.officeAddressBn), officeAddressEn: cl(row.officeAddressEn),
    phone: cl(row.phone), email: cl(row.email),
    extra: Object.entries(row).filter(([k, v]) => v != null && typeof v !== 'object' && cl(v) && !USED.has(k) && !/pass|token|csrf|secret|LocationId$/i.test(k)).slice(0, 60).map(([k, v]) => [k, cl(v)]),
  };
}

async function search(sid, ubrn, dob, captcha) {
  const s = sess.get(sid); if (!s || s.exp < Date.now()) { sess.delete(sid); throw fail(410, 'ক্যাপচার মেয়াদ শেষ — নতুন ক্যাপচা নিন'); }
  ubrn = String(ubrn || '').replace(/\D/g, ''); dob = String(dob || '').trim(); captcha = String(captcha || '').trim();
  if (!/^\d{17}$/.test(ubrn)) throw fail(400, 'জন্ম নিবন্ধন নম্বর ১৭ সংখ্যার হতে হবে');
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dob)) throw fail(400, 'জন্ম তারিখ DD/MM/YYYY আকারে দিন');
  if (!captcha || captcha.length > 20) throw fail(400, 'ক্যাপচা লিখুন');
  s.exp = Date.now() + TTL;
  const form = new URLSearchParams({ draw: '1', 'order[0][column]': '0', 'order[0][dir]': 'asc', 'order[0][name]': '', start: '0', length: '-1', 'search[value]': '', 'search[regex]': 'false', officeAddressType: ubrn.slice(4, 7) === '000' ? 'MISSION' : 'BANGLADESH', ubrn, personBirthDate: dob, captchaAns: captcha }).toString();
  let r;
  try {
    r = await req('POST', BASE() + '/api/br/search-by-ubrn-and-dob', { jar: s.jar, body: form, headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-TOKEN': s.csrf, Origin: BASE(), Referer: BASE() + '/br/correction' } });
  } catch { sess.delete(sid); throw fail(502, 'সরকারি সাইটে সংযোগ করা যাচ্ছে না'); }
  sess.delete(sid);   // ক্যাপচা একবারই ব্যবহারযোগ্য ধরা হয়; ব্যর্থ হলে নতুন ক্যাপচা নিতে হবে
  let data = null; try { data = JSON.parse(r.text); } catch { /* html বা ফাঁকা */ }
  if (r.status >= 400 || data == null || (typeof r.text === 'string' && /!DOCTYPE/i.test(r.text))) {
    const m = data && data.message ? String(data.message).slice(0, 200) : '';
    throw fail(422, m || 'অনুসন্ধান ব্যর্থ — ক্যাপচা, নম্বর ও জন্ম তারিখ মিলিয়ে দেখুন');
  }
  const rows = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : [];
  if (!rows.length) throw fail(404, 'এই নম্বর ও জন্ম তারিখে কোনো তথ্য পাওয়া যায়নি');
  return person(rows[0]);
}

module.exports = { start, search, _sess: sess };
