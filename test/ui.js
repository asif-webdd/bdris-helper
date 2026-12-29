// Playwright UI smoke (manual): node test/ui.js  (সার্ভার চালু থাকতে হবে, BASE env)
const { chromium } = require(process.env.PW || '/opt/npm-tools/node_modules/playwright');
const BASE = process.env.BASE || 'http://localhost:3112';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); 
  for (const [name, vp] of [['desktop', { width: 1200, height: 800 }], ['mobile', { width: 375, height: 700 }]]) {
    const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_|403|connect|401|400/.test(m.text())) errs.push(m.text()); });
    const tag = name + Date.now() % 100000;
    await p.goto(BASE + '/'); await p.waitForSelector('.hero');
    ok(!(await p.content()).includes('/admin'), name + ': হোমে admin লিংক নেই');
    // theme toggle
    const t0 = await p.getAttribute('html', 'data-theme'); await p.click('.nav .icon-btn:not(.burger)'); const t1 = await p.getAttribute('html', 'data-theme'); ok(t0 !== t1, name + ': থিম টগল ' + t0 + '→' + t1);
    ok(await p.locator('.pkg').count() >= 3, name + ': প্যাকেজ দেখা যাচ্ছে');
    if (name === 'mobile') ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile: অনুভূমিক ওভারফ্লো নেই');
    await p.goto(BASE + '/#/register'); await p.fill('[name=name]', 'টেস্ট ' + tag); await p.fill('[name=email]', tag + '@t.com'); await p.fill('[name=phone]', '017' + String(Date.now()).slice(-8)); await p.fill('[name=password]', 'secret12'); await p.click('button[type=submit]');
    await p.waitForSelector('h2:has-text("আমার অ্যাকাউন্ট")'); ok(true, name + ': রেজিস্ট্রেশন → অ্যাকাউন্ট');
    await p.click('main .btn.pri:has-text("রিচার্জ")');
    await p.fill('input[name=amount]', '30'); await p.fill('input[name=trx]', 'TRX' + tag.toUpperCase()); await p.fill('input[name=sender]', '01711111111'); await p.click('.modal button[type=submit]');
    await p.waitForSelector('.err'); ok((await p.textContent('.err')).includes('ন্যূনতম'), name + ': ন্যূনতম ৫০ ভ্যালিডেশন');
    await p.fill('input[name=amount]', '100'); await p.click('.modal button[type=submit]'); await p.waitForSelector('.tbl'); ok(true, name + ': অর্ডার জমা');
    // admin in same browser context but separate page
    const a = await ctx.newPage(); await a.goto(BASE + '/admin'); await a.fill('input >> nth=0', 'admin'); await a.fill('input[type=password]', 'Admin#12345'); await a.click('button[type=submit]'); await a.waitForSelector('.adm');
    if (name === 'mobile') await a.click('.mtop');
    await a.click('.side a.it:has-text("অর্ডার")'); await a.waitForSelector('button:has-text("অনুমোদন")'); await a.click('button:has-text("অনুমোদন") >> nth=0'); await a.click('.modal button:has-text("নিশ্চিত")'); await a.waitForSelector('.toast');
    ok(true, name + ': অ্যাডমিন অনুমোদন');
    await p.reload(); await p.waitForSelector('.mono'); ok((await p.content()).includes('এক্সটেনশন লগইন তথ্য'), name + ': ইউজার অ্যাকাউন্টে এক্সটেনশন লগইন তথ্য');
    // staff create (partner) and login
    if (name === 'desktop') {
      await a.click('.side a.it:has-text("স্টাফ")'); await a.click('button:has-text("নতুন পার্টনার")'); await a.fill('.modal input >> nth=0', 'partner1'); await a.fill('.modal input >> nth=1', 'পার্টনার'); await a.fill('.modal input[placeholder*="খালি"]', 'Partner#1234'); await a.click('.modal button:has-text("সংরক্ষণ")'); await a.waitForSelector('text=তৈরি হয়েছে'); await a.click('.modal button:has-text("ঠিক আছে")');
      const c2 = await b.newContext({ viewport: vp }); const q = await c2.newPage(); await q.goto(BASE + '/admin'); await q.fill('input >> nth=0', 'partner1'); await q.fill('input[type=password]', 'Partner#1234'); await q.click('button[type=submit]'); await q.waitForSelector('.adm');
      const tabs = await q.locator('.side a.it').allTextContents(); ok(!tabs.join().includes('স্টাফ') && !tabs.join().includes('সেটিংস') && tabs.join().includes('অর্ডার'), 'পার্টনারের সীমিত মেনু: ' + tabs.join('|'));
      const r = await q.evaluate(async () => (await fetch('/api/admin/staff', { headers: { 'X-CSRF': '1' } })).status); ok(r === 403, 'পার্টনার /api/admin/staff = 403');
    }
    await p.screenshot({ path: '/tmp/ui-' + name + '.png' }); ok(errs.length === 0, name + ': কনসোল ত্রুটি নেই ' + errs.join(';'));
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
