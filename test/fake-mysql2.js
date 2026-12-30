'use strict';
// টেস্টের জন্য নকল mysql2/promise (শুধু db.js-এর SQL চেনে; ফাইলে সংরক্ষণ করে যাতে রিস্টার্ট টেস্ট করা যায়)।
// আসল MySQL সিনট্যাক্স যাচাই করে না — সেটা আসল MySQL সার্ভারে চালিয়ে দেখতে হবে।
const fs = require('fs');
const FILE = process.env.BH_FAKE_MYSQL_FILE;
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { docs: {}, ledger: [], audit: [] }; } };
const save = (s) => fs.writeFileSync(FILE, JSON.stringify(s));
async function run(sql, params, st) {
  sql = sql.replace(/\s+/g, ' ').trim();
  if (/^CREATE TABLE/.test(sql)) { if (!/AUTO_INCREMENT|PRIMARY KEY/.test(sql) || !/ENGINE=InnoDB/.test(sql)) throw new Error('bad ddl'); return [[]]; }
  if (/^SELECT doc_col, doc_id, body FROM bh_docs/.test(sql)) return [Object.entries(st.docs).map(([k, body]) => { const [doc_col, doc_id] = k.split('\0'); return { doc_col, doc_id, body }; })];
  if (/^SELECT body FROM bh_ledger ORDER BY id$/.test(sql)) return [st.ledger.map((body) => ({ body }))];
  if (/^SELECT body FROM bh_audit ORDER BY id DESC LIMIT 300$/.test(sql)) return [st.audit.slice().reverse().slice(0, 300).map((body) => ({ body }))];
  if (/^INSERT INTO bh_docs \(doc_col, doc_id, body\) VALUES \? ON DUPLICATE KEY UPDATE body = VALUES\(body\)$/.test(sql)) { for (const [c, i, b] of params[0]) st.docs[c + '\0' + i] = b; return [{}]; }
  if (/^DELETE FROM bh_docs WHERE doc_col = \? AND doc_id = \?$/.test(sql)) { delete st.docs[params[0] + '\0' + params[1]]; return [{}]; }
  if (/^INSERT INTO bh_ledger \(user_id, at_ms, body\) VALUES \?$/.test(sql)) { params[0].forEach((r) => st.ledger.push(r[2])); return [{}]; }
  if (/^INSERT INTO bh_audit \(at_ms, body\) VALUES \?$/.test(sql)) { params[0].forEach((r) => st.audit.push(r[1])); return [{}]; }
  throw new Error('অজানা SQL: ' + sql);
}
exports.createPool = () => ({
  query: async (sql, p) => { const st = load(); const r = await run(sql, p, st); save(st); return r; },
  getConnection: async () => { let st = null; return { beginTransaction: async () => { st = load(); }, query: (sql, p) => run(sql, p, st), commit: async () => { save(st); }, rollback: async () => {}, release() {} }; },
  end: async () => {},
});
