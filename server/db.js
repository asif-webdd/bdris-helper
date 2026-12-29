'use strict';
// ফাইল-ভিত্তিক ডেটাবেস (কোনো এক্সটার্নাল ডিপেন্ডেন্সি নেই)।
// db.json = ইউজার/স্টাফ/অর্ডার/প্যাকেজ/সেটিংস, ledger.jsonl ও audit.jsonl = শুধু যোগ হয় (append-only)।
// একটাই প্রসেসে চালাতে হবে (সিঙ্ক্রোনাস অপারেশনের কারণে ব্যালেন্সের হিসাব নিরাপদ থাকে)।
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
fs.mkdirSync(DIR, { recursive: true });
const F = path.join(DIR, 'db.json'), LEDGER = path.join(DIR, 'ledger.jsonl'), AUDIT = path.join(DIR, 'audit.jsonl');

const fresh = () => ({ users: [], staff: [], packages: [], orders: [], outbox: [], sessions: [], extTokens: [], settings: null, seq: { order: 0 } });
let db = fresh();
let ledger = [];

function readJsonFile(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function load() {
  const j = readJsonFile(F) || readJsonFile(F + '.bak');
  db = Object.assign(fresh(), j || {});
  ledger = [];
  try { fs.readFileSync(LEDGER, 'utf8').split('\n').forEach((l) => { if (l.trim()) { try { ledger.push(JSON.parse(l)); } catch { /* ভাঙা লাইন বাদ */ } } }); } catch { /* নতুন */ }
}
let timer = null, dirty = false;
function writeNow() {
  if (!dirty) return;
  dirty = false;
  const tmp = F + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  try { if (fs.existsSync(F)) fs.copyFileSync(F, F + '.bak'); } catch { /* ignore */ }
  fs.renameSync(tmp, F);
}
// commit(true) = অর্থ-সংক্রান্ত কাজ, সাথে সাথে ডিস্কে
function commit(now) { dirty = true; if (now) { clearTimeout(timer); timer = null; writeNow(); } else if (!timer) timer = setTimeout(() => { timer = null; writeNow(); }, 200); }
function flush() { clearTimeout(timer); timer = null; writeNow(); }
process.on('exit', flush);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });

function addLedger(e) { fs.appendFileSync(LEDGER, JSON.stringify(e) + '\n'); ledger.push(e); }
function audit(e) { try { fs.appendFileSync(AUDIT, JSON.stringify({ at: Date.now(), ...e }) + '\n'); } catch { /* ignore */ } }
function readAudit(limit = 300) { try { return fs.readFileSync(AUDIT, 'utf8').split('\n').filter(Boolean).slice(-limit).map((l) => JSON.parse(l)).reverse(); } catch { return []; } }

load();
module.exports = { DIR, get db() { return db; }, get ledger() { return ledger; }, commit, flush, addLedger, audit, readAudit, reload: load };
