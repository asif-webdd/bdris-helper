#!/usr/bin/env node
// অফলাইন OCR ফাইল বসানোর স্ক্রিপ্ট (একবার চালান)। দরকার: Node.js 18+ এবং ইন্টারনেট।
// (বেশি নির্ভুল tessdata_best মডেল; ফাইল বড় — ben ~১৫MB)
// কাজ: tesseract.js ও তার ইঞ্জিন নামিয়ে lib/ocr/-এ রাখা + বাংলা (ben) ও ইংরেজি (eng) ডেটা নামানো।
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = __dirname, out = path.join(root, 'lib', 'ocr'), tmp = path.join(root, '.ocr-tmp');
const log = (m) => console.log('[offline-ocr] ' + m);

(async () => {
  fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
  log('tesseract.js নামানো হচ্ছে (npm)…');
  fs.writeFileSync(path.join(tmp, 'package.json'), '{"name":"t","version":"1.0.0"}');
  // পথে স্পেস/ব্র্যাকেট থাকলেও চলে: পথ আর্গুমেন্টে নয়, cwd হিসেবে দেওয়া হয়
  try { cp.execSync('npm install --no-audit --no-fund tesseract.js@5', { cwd: tmp, stdio: 'inherit' }); }
  catch (e) { throw new Error('npm install ব্যর্থ (ইন্টারনেট দেখুন)'); }
  const nm = path.join(tmp, 'node_modules');
  const copy = (src, name) => { fs.copyFileSync(src, path.join(out, name || path.basename(src))); log('✓ ' + (name || path.basename(src))); };
  copy(path.join(nm, 'tesseract.js', 'dist', 'tesseract.min.js'));
  copy(path.join(nm, 'tesseract.js', 'dist', 'worker.min.js'));
  const core = path.join(nm, 'tesseract.js-core');
  let n = 0;
  for (const f of fs.readdirSync(core)) if (/^tesseract-core.*lstm.*\.(js|wasm)$/.test(f)) { copy(path.join(core, f)); n++; }
  if (!n) throw new Error('tesseract.js-core ইঞ্জিন ফাইল পাওয়া যায়নি');
  for (const lang of ['ben', 'eng']) {
    log(`${lang}.traineddata নামানো হচ্ছে…`);
    const res = await fetch(`https://github.com/tesseract-ocr/tessdata_best/raw/main/${lang}.traineddata`);
    if (!res.ok) throw new Error(`${lang} ডেটা নামানো যায়নি (HTTP ${res.status})`);
    fs.writeFileSync(path.join(out, `${lang}.traineddata`), Buffer.from(await res.arrayBuffer()));
    log('✓ ' + lang + '.traineddata');
  }
  fs.writeFileSync(path.join(out, 'status.json'), '{"installed":true}');
  fs.rmSync(tmp, { recursive: true, force: true });
  log('সম্পন্ন! chrome://extensions থেকে এক্সটেনশনটি Reload করুন। সেটিংসে "অফলাইন OCR: ইনস্টল আছে ✔" দেখাবে।');
})().catch((e) => { console.error('[offline-ocr] ব্যর্থ: ' + e.message); process.exit(1); });
