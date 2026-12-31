// সাইড প্যানেল ↔ পেজ বার্তা
(function () {
  const BH = window.__BH;
  if (BH.ready) return;
  BH.ready = true;

  const FILLERS = new Set(['fillBirth', 'deathFill', 'corrFill', 'fillAddress', 'labelFill', 'otpSet']);
  // ── সাইটের ধাপে-ধাপে (wizard) ফর্ম: বর্তমান ধাপ পূরণ হলে নিজে "পরবর্তী" চাপে ──
  const vis = (e) => e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length);
  const AUTO_TYPES = new Set(['fillBirth', 'deathFill', 'corrFill', 'fillAddress']);
  function sameAddrOn() {   // "ঠিকানা একই" টিক থাকলে অটো-পরবর্তী বন্ধ (এটি সাইটে ৩ ধাপ জুড়ে)
    return ['copyBirthPlaceToPermAddr', 'copyPermAddrToPrsntAddr'].some((id) => { const c = document.getElementById(id); return c && c.checked; });
  }
  function stepMissing(fs) {   // বর্তমান ধাপের দৃশ্যমান আবশ্যিক ঘর ফাঁকা কি না
    const miss = [];
    fs.querySelectorAll('label.required-field[for]').forEach((l) => {
      const el = document.getElementById(l.getAttribute('for'));
      if (!el || !vis(el) || el.disabled) return;
      if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'file') return;
      if (!String(el.value || '').trim()) miss.push(el.id);
    });
    return miss;
  }
  async function autoNext(o = {}) {
    const log = [];
    for (let i = 0; i < 6; i++) {
      const fs = document.querySelector('form.multi-step-form fieldset.active');
      if (!fs || sameAddrOn() || BH.noAuto) break;
      if (!o.upload && fs.querySelector('input[type=file]')) break;   // ফাইল-আপলোড ধাপ: ফাইল সংযুক্তির আগে এগোয় না
      const nb = fs.querySelector('.next-btn');
      if (!nb || !vis(nb)) break;                                // শেষ ধাপ: সাবমিট ব্যবহারকারীর
      if (stepMissing(fs).length) break;
      const before = fs.id;
      nb.click();
      await new Promise((r) => setTimeout(r, 900));
      const now = document.querySelector('form.multi-step-form fieldset.active');
      if (!now || now.id === before) break;                      // সাইটের ভ্যালিডেশনে আটকালে থামে
      log.push(before + '→' + now.id);
      window.scrollTo(0, 0);
    }
    return log;
  }
  BH.autoNext = autoNext;
  // ফাইল সংযুক্ত + আপলোড "স্টার্ট" শেষ হলে (সব সারি আপলোড সম্পন্ন) পরের ধাপে যায়
  async function afterUpload(started) {
    const st = (await chrome.storage.local.get('settings')).settings || {};
    if (st.autoNext === false || !started) return [];
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      await new Promise((r) => setTimeout(r, 800));
      const pend = document.querySelectorAll('tr.template-upload').length, done = document.querySelectorAll('tr.template-download').length;
      if (!pend && done >= 1) break;
    }
    if (document.querySelectorAll('tr.template-upload').length) return [];   // আপলোড শেষ হয়নি/আটকে — নিজে এগোয় না
    await new Promise((r) => setTimeout(r, 600));
    return autoNext({ upload: true });
  }
  async function handle(m) {
    const r = await handle0(m);
    if (m.type === 'attach' && r && r.ok !== false && r.started) { afterUpload(r.started).catch(() => {}); r.autoNext = 'আপলোড শেষে পরের ধাপে যাবে'; }
    try {
      if (AUTO_TYPES.has(m.type) && r && r.ok !== false && !m.noAuto) {
        const st = (await chrome.storage.local.get('settings')).settings || {};
        if (st.autoNext !== false) { const log = await autoNext(); if (log.length) r.autoNext = log; }
      }
    } catch { /* ignore */ }
    return r;
  }
  async function handle0(m) {
    if (FILLERS.has(m.type) && BH.guard) BH.guard.markFilled();
    switch (m.type) {
      case 'guardPing': if (BH.guard) BH.guard.set(m.on); return { ok: true };
      case 'siteNav': return Object.assign({ ok: true }, BH.extra.siteNav(m.path, m.force));
      case 'hello':   // হালকা: লোডের সময় বারবার ডাকলেও পেজ ধীর হয় না (ping ভারী: লেআউট + স্ক্যান)
        return { ok: true, url: location.href, blocked: BH.extra.blockedLite() };
      case 'ping':
        return {
          ok: true, url: location.href, title: document.title, isBirth: BH.birth.isBirthForm(), isCorr: BH.corr.isForm() && !BH.death.isForm(), isDeath: BH.death.isForm(),
          step: BH.birth.activeStep(), groups: BH.geo.groups(), verify: BH.extra.verifyIfPresent(),
          hasFile: !!document.querySelector('input[type=file]'), blocked: BH.extra.blocked(),
        };
      case 'fillBirth':
        return { ok: true, report: await BH.birth.fill(m.app, m.sections || 'all', m.opts || {}) };
      case 'readBirth':
        return { ok: true, data: BH.birth.read() };
      case 'openStep1':
        return Object.assign({ ok: true }, await BH.birth.openStep1(m.office));
      case 'otpSet': {   // ব্যবহারকারীর নিজের টাইপ করা OTP সাইটের OTP ঘরে বসানো (OTP নিজে আনা/পাঠানো হয় না)
        const el = document.getElementById('otp');
        if (!el) return { ok: false, msg: 'সাইটে OTP ঘর পাওয়া যায়নি' };
        return { ok: !!BH.setText(el, String(m.code || '').trim()) || true };
      }
      case 'sendOtpClick': {   // সাইটের "ওটিপি পাঠান" বাটন (ব্যবহারকারীর চাপা বোতাম থেকে)
        const b = document.getElementById('sendOtp');
        if (!b || !(b.offsetWidth || b.offsetHeight)) return { ok: false, msg: 'সাইটে "ওটিপি পাঠান" বাটন দেখা যাচ্ছে না — ফর্মের শেষ ধাপে যান' };
        const errCount = () => document.querySelectorAll('label.error:not(:empty), .has-error, input.error, select.error').length;
        const was = errCount();
        b.click();
        // সাইট আগে ফর্ম যাচাই করে (jQuery validate): ব্যর্থ হলে লাল ত্রুটি দেখায়, OTP যায় না
        await BH.sleep(900);
        const bad = [...document.querySelectorAll('label.error, input.error, select.error')].filter((e) => BH.visible(e) || e.tagName !== 'LABEL');
        if (bad.length && errCount() >= was) {
          const first = bad.find((e) => BH.visible(e)) || bad[0];
          try { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
          const names = [...new Set(bad.filter((e) => e.tagName === 'LABEL').map((e) => (e.getAttribute('for') || '').replace(/^.*\./, '')).filter(Boolean))].slice(0, 4).join(', ');
          return { ok: false, msg: 'সাইটের ফর্মে ' + bad.length + 'টি ঘর ঠিক নেই (লাল চিহ্নিত)' + (names ? ': ' + names : '') + ' — ঠিক করে আবার চাপুন' };
        }
        return { ok: true };
      }
      case 'corrToggle': {   // সংশোধন ফর্মের "…ঠিকানা সংশোধন" টিকবক্স প্যানেল থেকে চালু/বন্ধ (সাইটের নিজের ইভেন্টে প্যানেল খোলে/বন্ধ হয়)
        const grp = (BH.geo.resolve(m.key) || [])[0] || m.key;
        const cb = document.getElementById(String(grp) + 'CorrectionCheckbox');
        if (!cb) return { ok: false, msg: 'সাইটে এই টিকবক্স নেই' };
        if (!!cb.checked !== !!m.on) cb.click();
        return { ok: true, checked: !!cb.checked };
      }
      case 'copyAddr': {
        const ID_PREFIX = ['birthPlace', 'permAddr', 'prsntAddr'];   // সাইটের "ঠিকানা একই" টিকবক্স (উৎস ঠিকানা বসানোর পরে ক্রমানুসারে)
        const rep = [];
        for (const id of (m.ids || [])) {
          const cb = document.getElementById(id);
          if (!cb) { rep.push({ k: id, ok: false, msg: 'সাইটে এই টিকবক্স নেই' }); continue; }
          if (m.off) {   // টিক তুলে দেওয়া — সাইট ঘর খালি করলে আগের লেখা ফিরিয়ে দেওয়া হয়
            const pre = ID_PREFIX.map((p) => Array.from(document.querySelectorAll(`input[type=text][id^="${p}"],textarea[id^="${p}"]`))).flat().filter((e) => String(e.value || '').trim()).map((e) => [e, e.value]);
            if (cb.checked) cb.click();
            await new Promise((r) => setTimeout(r, 500));
            for (const [e, v] of pre) if (!String(e.value || '').trim() && !e.readOnly) BH.setText(e, v);
            rep.push({ k: id, ok: !cb.checked, msg: '' }); continue;
          }
          BH.noAuto = false;
          if (!cb.checked) cb.click();
          await new Promise((r) => setTimeout(r, 1300));
          rep.push({ k: id, ok: !!cb.checked, msg: cb.checked ? '' : 'টিক থাকেনি' });
        }
        return { ok: true, report: rep };
      }
      case 'submitForm': {   // সাইটের নিজের চূড়ান্ত বাটন চাপে (ব্যবহারকারীর নিশ্চিতকরণের পরে); OTP ব্যবহারকারীর টাইপ করা
        if (m.code) { const o = document.getElementById('otp'); if (o) BH.setText(o, String(m.code).trim()); }
        const cands = ['verifyOtp', 'brPreviewPageSubmitButton', 'drPreviewPageSubmitButton'];
        const vis = (e) => e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length);
        const btn = cands.map((i) => document.getElementById(i)).find(vis);
        if (!btn) return { ok: false, msg: 'সাইটে এখন সাবমিট বাটন দেখা যাচ্ছে না — ফর্মের শেষ ধাপে (আবেদনকারী ও যোগাযোগ) যান' };
        if (BH.guard) BH.guard.allowOnce();   // এক্সটেনশনের নিজের সাবমিট — ব্লক নয়
        btn.click();
        return { ok: true, id: btn.id };
      }
      case 'geoChain': return await BH.geo.chain(m.key || 'birth', m.values || {}, { noEnable: !!m.noEnable });
      case 'fillAddress': {
        const groups = m.key ? BH.geo.resolve(m.key) : [m.group];
        if (!groups.length) return { ok: true, report: [{ k: m.key, ok: false, msg: 'এই পেজে এই ধরনের ঠিকানা নেই' }] };
        let report = [];
        for (const g of groups) {
          const r = await BH.geo.fill(g, m.village, m.opts || {});
          report = report.concat(r.map((x) => Object.assign({}, x, { k: (m.key || g) + ':' + x.k })));
        }
        return { ok: true, report };
      }
      case 'corrSearch':
        return Object.assign({ ok: true }, await BH.corr.search(m.brn, m.dob, m.captcha, m.quiet));
      case 'corrPrefill':
        return Object.assign({ ok: true }, BH.corr.prefill(m.brn, m.dob));
      case 'corrPerson':
        return { ok: true, person: BH.corr.person() };
      case 'deathFill':
        return { ok: true, report: await BH.death.fill(m.d, m.sections || 'all', m.opts || {}) };
      case 'deathCauses':
        return { ok: true, causes: BH.death.causes() };
      case 'corrCaptcha':
        return Object.assign({ ok: true }, await BH.corr.captcha());
      case 'corrFill':
        return { ok: true, report: await BH.corr.fill(m.items, m.opts || {}) };
      case 'corrCurrent':
        return { ok: true, data: BH.corr.current(m.keys) };
      case 'attach':
        return Object.assign({ ok: true }, await BH.extra.attach(m.files, m.opts || {}));
      case 'labelFill':
        return { ok: true, report: await BH.extra.labelFill(m.items, m.opts || {}) };
      case 'clickText':
        return { ok: true, clicked: BH.extra.clickByText(m.re) };
      case 'readAddress': {
        const g = m.key ? BH.geo.resolve(m.key)[0] : m.group;
        if (!g) return { ok: false, error: 'এই পেজে এই ধরনের ঠিকানা নেই' };
        return { ok: true, data: BH.geo.read(g) };
      }
      case 'prefillVerify':
        return Object.assign({ ok: true }, await BH.scrape.prefillVerify(m.brn, m.dob));
      case 'scrapeVerify':
        return { ok: true, data: BH.scrape.verify() };
      case 'dumpFields':
        return { ok: true, data: BH.scrape.dump() };
      default:
        return { ok: false, error: 'অজানা বার্তা: ' + m.type };
    }
  }

  try { BH.scrape.autoPrefill(); } catch {}
  chrome.runtime.onMessage.addListener((m, _s, send) => {
    handle(m).then(send).catch((e) => send({ ok: false, error: String(e && e.message || e) }));
    return true;
  });
})();
