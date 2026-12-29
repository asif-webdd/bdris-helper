'use strict';
// ছোট সহায়ক: পাসওয়ার্ড হ্যাশ, এনক্রিপশন, কুকি, বডি পড়া, রেট-লিমিট
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const token = () => crypto.randomBytes(32).toString('base64url');

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(String(pw), salt, 64);
  return 's1$' + salt.toString('hex') + '$' + h.toString('hex');
}
async function verifyPassword(pw, stored) {
  try {
    const [v, salt, hash] = String(stored || '').split('$');
    if (v !== 's1') return false;
    const h = await scrypt(String(pw), Buffer.from(salt, 'hex'), 64);
    const b = Buffer.from(hash, 'hex');
    return b.length === h.length && crypto.timingSafeEqual(b, h);
  } catch { return false; }
}
const safeEq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

// এক্সটেনশন পাসওয়ার্ড দেখানো/পাঠানোর জন্য এনক্রিপ্ট করে রাখা (APP_SECRET ছাড়া পড়া যায় না)
let KEY = null;
function secretKey(dataDir) {
  if (KEY) return KEY;
  let s = process.env.APP_SECRET;
  if (!s) {
    const f = path.join(dataDir, 'secret.key');
    try { s = fs.readFileSync(f, 'utf8').trim(); } catch { s = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, s, { mode: 0o600 }); console.warn('[warn] APP_SECRET সেট নেই — data/secret.key তৈরি হয়েছে। প্রোডাকশনে APP_SECRET এনভ ভেরিয়েবল দিন।'); }
  }
  KEY = crypto.createHash('sha256').update(s).digest();
  return KEY;
}
function encrypt(text, dataDir) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secretKey(dataDir), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return 'e1.' + iv.toString('base64url') + '.' + c.getAuthTag().toString('base64url') + '.' + enc.toString('base64url');
}
function decrypt(blob, dataDir) {
  try {
    const [v, iv, tag, enc] = String(blob || '').split('.');
    if (v !== 'e1') return '';
    const d = crypto.createDecipheriv('aes-256-gcm', secretKey(dataDir), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(enc, 'base64url')), d.final()]).toString('utf8');
  } catch { return ''; }
}

function parseCookies(req) {
  const o = {};
  String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return o;
}
function setCookie(res, name, value, opts = {}) {
  const parts = [name + '=' + encodeURIComponent(value), 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (opts.maxAge != null) parts.push('Max-Age=' + opts.maxAge);
  if (opts.secure) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', (Array.isArray(prev) ? prev : prev ? [prev] : []).concat(parts.join('; ')));
}

function readJson(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const s = Buffer.concat(chunks).toString('utf8'); resolve(s ? JSON.parse(s) : {}); } catch { reject(Object.assign(new Error('invalid json'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// সাধারণ ইন-মেমোরি রেট লিমিট
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || b.reset < now) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n += 1; return b.n > max;
}
function clearLimit(key) { buckets.delete(key); }
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k); }, 60000).unref();

const normPhone = (p) => String(p || '').replace(/\D/g, '').replace(/^880/, '0').replace(/^1(\d{9})$/, '01$1');
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '')) && String(e).length <= 120;
const validPhone = (p) => /^01\d{9}$/.test(normPhone(p));
const randPass = (n = 8) => Array.from(crypto.randomBytes(n), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const clean = (s, max = 200) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

module.exports = { sha256, rid, token, hashPassword, verifyPassword, safeEq, encrypt, decrypt, parseCookies, setCookie, readJson, limited, clearLimit, normPhone, validEmail, validPhone, randPass, clean };
