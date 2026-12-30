'use strict';
// ডেটা স্টোর: মেমরিতে সিঙ্ক্রোনাস কাজ (ব্যালেন্সের হিসাব নিরাপদ), স্থায়ী সংরক্ষণ দুই মোডে:
//  1) MySQL  — MYSQL_URL (বা DATABASE_URL=mysql://...) অথবা MYSQL_HOST/USER/PASSWORD/DATABASE সেট থাকলে
//  2) ফাইল   — না থাকলে DATA_DIR-এ db.json (ডেভেলপমেন্ট/ছোট ব্যবহার)
// MySQL-এ প্রতিটি রেকর্ড (ইউজার, অর্ডার, ইত্যাদি) আলাদা সারি; শুধু বদলানো রেকর্ড লেখা হয়। ledger/audit শুধু যোগ হয়।
// একটাই প্রসেসে চালাতে হবে।
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
fs.mkdirSync(DIR, { recursive: true });
const F = path.join(DIR, 'db.json'), LEDGER = path.join(DIR, 'ledger.jsonl'), AUDIT = path.join(DIR, 'audit.jsonl');

const urlEnv = process.env.MYSQL_URL || (/^mysql/i.test(process.env.DATABASE_URL || '') ? process.env.DATABASE_URL : '');
const useMysql = !!(urlEnv || process.env.MYSQL_HOST);
const mode = useMysql ? 'mysql' : 'file';

const COLS = { users: 'id', staff: 'id', packages: 'id', orders: 'id', outbox: 'id', sessions: 'h', extTokens: 'h' };
const fresh = () => ({ users: [], staff: [], packages: [], orders: [], outbox: [], sessions: [], extTokens: [], settings: null, seq: { order: 0 } });
let db = fresh();
let ledger = [];
let auditMem = [];

// ---------------- ফাইল মোড ----------------
function readJsonFile(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function loadFile() {
  const j = readJsonFile(F) || readJsonFile(F + '.bak');
  db = Object.assign(fresh(), j || {});
  ledger = [];
  try { fs.readFileSync(LEDGER, 'utf8').split('\n').forEach((l) => { if (l.trim()) { try { ledger.push(JSON.parse(l)); } catch { /* ভাঙা লাইন বাদ */ } } }); } catch { /* নতুন */ }
}
function writeFileNow() {
  const tmp = F + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  try { if (fs.existsSync(F)) fs.copyFileSync(F, F + '.bak'); } catch { /* ignore */ }
  fs.renameSync(tmp, F);
}

// ---------------- MySQL মোড ----------------
let pool = null;
const saved = new Map();           // 'col\0id' -> json (সর্বশেষ সংরক্ষিত)
let ledgerQ = [], auditQ = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function poolConfig() {
  const o = { charset: 'utf8mb4', waitForConnections: true, connectionLimit: 5, connectTimeout: 15000, enableKeepAlive: true };
  if (urlEnv) {
    const u = new URL(urlEnv);
    Object.assign(o, { host: u.hostname, port: Number(u.port) || 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: decodeURIComponent(u.pathname.replace(/^\//, '')) });
  } else {
    Object.assign(o, { host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT) || 3306, user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD || '', database: process.env.MYSQL_DATABASE });
  }
  if (process.env.MYSQL_SSL === 'true') o.ssl = { rejectUnauthorized: false };
  return o;
}
const DDL = [
  'CREATE TABLE IF NOT EXISTS bh_docs (doc_col VARCHAR(24) NOT NULL, doc_id VARCHAR(96) NOT NULL, body LONGTEXT NOT NULL, PRIMARY KEY (doc_col, doc_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
  'CREATE TABLE IF NOT EXISTS bh_ledger (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(48) NOT NULL, at_ms BIGINT NOT NULL, body LONGTEXT NOT NULL, KEY ix_user (user_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
  'CREATE TABLE IF NOT EXISTS bh_audit (id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, at_ms BIGINT NOT NULL, body LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
];
async function initMysql() {
  const mysql = require(process.env.BH_MYSQL_MODULE || 'mysql2/promise');
  pool = mysql.createPool(poolConfig());
  let last;
  for (let i = 0; i < 10; i++) { try { for (const q of DDL) await pool.query(q); last = null; break; } catch (e) { last = e; console.error('[mysql] সংযোগ হয়নি (' + (i + 1) + '/10): ' + e.message); await sleep(3000); } }
  if (last) throw last;
  const [docs] = await pool.query('SELECT doc_col, doc_id, body FROM bh_docs');
  db = fresh();
  for (const r of docs) {
    const v = JSON.parse(r.body);
    if (COLS[r.doc_col]) db[r.doc_col].push(v); else if (r.doc_col === 'single') db[r.doc_id] = v;
    saved.set(r.doc_col + '\0' + r.doc_id, r.body);
  }
  const [led] = await pool.query('SELECT body FROM bh_ledger ORDER BY id');
  ledger = led.map((r) => JSON.parse(r.body));
  const [au] = await pool.query('SELECT body FROM bh_audit ORDER BY id DESC LIMIT 300');
  auditMem = au.map((r) => JSON.parse(r.body));
  // ফাঁকা MySQL + পুরনো ফাইল ডেটা থাকলে একবার ইমপোর্ট
  if (!docs.length && fs.existsSync(F)) { const keep = ledger; loadFile(); ledger = keep.length ? keep : ledger; dirty = true; console.log('[mysql] ফাইল ডেটা MySQL-এ ইমপোর্ট হচ্ছে'); await flushMysql(); }
}
function snapshot() {
  const ups = [], seen = new Set();
  const add = (col, id, val) => { const j = JSON.stringify(val), k = col + '\0' + id; seen.add(k); if (saved.get(k) !== j) ups.push([col, String(id), j]); };
  for (const [col, key] of Object.entries(COLS)) for (const e of db[col]) add(col, e[key], e);
  add('single', 'settings', db.settings); add('single', 'seq', db.seq);
  const dels = []; for (const k of saved.keys()) if (!seen.has(k)) dels.push(k.split('\0'));
  return { ups, dels };
}
async function flushMysql() {
  const { ups, dels } = snapshot(), lq = ledgerQ, aq = auditQ;
  if (!ups.length && !dels.length && !lq.length && !aq.length) { dirty = false; return; }
  ledgerQ = []; auditQ = []; dirty = false;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < ups.length; i += 100) await conn.query('INSERT INTO bh_docs (doc_col, doc_id, body) VALUES ? ON DUPLICATE KEY UPDATE body = VALUES(body)', [ups.slice(i, i + 100)]);
    for (const [c, id] of dels) await conn.query('DELETE FROM bh_docs WHERE doc_col = ? AND doc_id = ?', [c, id]);
    if (lq.length) await conn.query('INSERT INTO bh_ledger (user_id, at_ms, body) VALUES ?', [lq.map((e) => [String(e.userId), e.at || Date.now(), JSON.stringify(e)])]);
    if (aq.length) await conn.query('INSERT INTO bh_audit (at_ms, body) VALUES ?', [aq.map((e) => [e.at, JSON.stringify(e)])]);
    await conn.commit();
    for (const [c, id, j] of ups) saved.set(c + '\0' + id, j);
    for (const [c, id] of dels) saved.delete(c + '\0' + id);
  } catch (e) {
    try { await conn.rollback(); } catch { /* ignore */ }
    ledgerQ = lq.concat(ledgerQ); auditQ = aq.concat(auditQ); dirty = true;
    throw e;
  } finally { conn.release(); }
}

// ---------------- সাধারণ ----------------
let timer = null, dirty = false, chain = Promise.resolve();
function runFlush() {
  if (mode === 'file') { if (!dirty) return Promise.resolve(); dirty = false; try { writeFileNow(); } catch (e) { console.error('[db] লেখা যায়নি', e.message); } return Promise.resolve(); }
  chain = chain.then(flushMysql).catch((e) => { console.error('[mysql] সংরক্ষণ ব্যর্থ (আবার চেষ্টা হবে): ' + e.message); dirty = true; setTimeout(() => { runFlush(); }, 2000).unref(); });
  return chain;
}
// commit(true) = অর্থ-সংক্রান্ত কাজ, সাথে সাথে সংরক্ষণ
function commit(now) { dirty = true; if (now) { clearTimeout(timer); timer = null; runFlush(); } else if (!timer) timer = setTimeout(() => { timer = null; runFlush(); }, 200); }
// সংরক্ষণ শেষ হওয়া পর্যন্ত অপেক্ষা (রেসপন্স পাঠানোর আগে ডাকা হয়)
function settle() { if (dirty || ledgerQ.length || auditQ.length) { clearTimeout(timer); timer = null; runFlush(); } return chain; }
async function flush() { clearTimeout(timer); timer = null; if (mode === 'file') { if (dirty) { dirty = false; writeFileNow(); } return; } dirty = true; await runFlush(); }

function addLedger(e) { ledger.push(e); if (mode === 'file') fs.appendFileSync(LEDGER, JSON.stringify(e) + '\n'); else { ledgerQ.push(e); dirty = true; } }
function audit(e) {
  const rec = { at: Date.now(), ...e };
  if (mode === 'file') { try { fs.appendFileSync(AUDIT, JSON.stringify(rec) + '\n'); } catch { /* ignore */ } } else { auditQ.push(rec); auditMem.unshift(rec); auditMem.length = Math.min(auditMem.length, 300); dirty = true; commit(); }
}
function readAudit(limit = 300) {
  if (mode === 'mysql') return auditMem.slice(0, limit);
  try { return fs.readFileSync(AUDIT, 'utf8').split('\n').filter(Boolean).slice(-limit).map((l) => JSON.parse(l)).reverse(); } catch { return []; }
}

async function init() { if (mode === 'mysql') await initMysql(); else loadFile(); }
async function close() { try { await flush(); if (pool) await pool.end(); } catch (e) { console.error('[db] বন্ধ করতে সমস্যা', e.message); } }

process.on('exit', () => { if (mode === 'file') { try { if (dirty) writeFileNow(); } catch { /* ignore */ } } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { close().finally(() => process.exit(0)); });

module.exports = { DIR, mode, init, close, settle, get db() { return db; }, get ledger() { return ledger; }, commit, flush, addLedger, audit, readAudit };
