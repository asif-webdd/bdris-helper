// ডকুমেন্ট সংযুক্তি, লেবেল-ভিত্তিক পূরণ (সংশোধন/মৃত্যু ফর্ম), E-verify শনাক্তকরণ
(function () {
  const BH = window.__BH;
  if (BH.extra) return;
  const X = (BH.extra = {});

  // ফাইল ইনপুটে ফাইল বসানো (ব্যবহারকারী নিজে দেখে "সাবমিট" করবেন)
  // ডক-টাইপ → সাইটের "File Type" অপশনের লেখা (বাংলা/ইংরেজি)
  const TYPE_RE = {
    doctorCert: /চিকিৎসক কর্তৃক প্রত্যায়ন/,
    addrDecl: /ঘোষিত আবাস স্থল/,
    explanation: /ইস্যু সম্পর্কিত|Issue Related/i,
    birthcert: /হাতে লি?খে?া সনদ|Hand-?written Birth/i,
    fatherNid: /পিতার জাতীয় পরিচয়|Father.?s? Nid/i,
    motherNid: /মাতার জাতীয় পরিচয়|Mother.?s? Nid/i,
    parentBrn: /^\s*পিতার জন্ম নিবন্ধন সনদ|Father.?s? (Birth Registration|BR)/i,
    school: /প্রাথমিক স্কুল সার্টিফিকেট|জুনিয়র স্কুল সার্টিফিকেট|এস এস সি|PSC|JSC|SSC/i,
    death: /মৃত্যুর প্রমাণ|proof of death/i,
    affidavit: /অঙ্গীকারনামা/,
    vaccine: /^\s*ই\s*পি\s*আই কার্ড|^\s*ইপিআই|EPI Card/i,
    hospital: /^\s*চিকিৎসা প্রতিষ্ঠানের ছাড়পত্র|Release letter/i,
  };
  const FALLBACK = /ইস্যু সম্পর্কিত|Issue Related/i;
  // সাইট ড়/ঢ়/য় একক অক্ষর (U+09DC/DD/DF) ব্যবহার করে; এখানে ভাঙা রূপে মিলিয়ে নেওয়া হয়
  const dec = (t) => t.replace(/\u09DC/g, '\u09A1\u09BC').replace(/\u09DD/g, '\u09A2\u09BC').replace(/\u09DF/g, '\u09AF\u09BC');
  const pickOpt = (sel, re) => [...sel.options].find((o) => o.value !== '-1' && o.value !== '' && re.test(dec(o.textContent || '')));
  const setSel = (sel, o) => { sel.value = o.value; BH.fire(sel, ['input', 'change']); try { if (window.jQuery) window.jQuery(sel).trigger('change'); } catch (e) { /* ignore */ } };

  // ফাইল ইনপুটে ফাইল বসানো; সাইট ফাইল-টাইপ/সাব-টাইপ সিলেক্ট দেখালে ঠিক টাইপ বেছে "Start" (আপলোড) চাপা। ফর্ম জমা ব্যবহারকারীই দেবেন
  X.attach = async (files, opts = {}) => {
    const input = document.querySelector('#fileupload input[type=file][name=files]') || document.querySelector('input[type=file][name=files]') || document.querySelector('input[type=file]');
    if (!input) return { ok: false, msg: 'এই পেজে ফাইল আপলোডের ঘর পাওয়া যায়নি (আপলোড ধাপে যান)' };
    const dt = new DataTransfer();
    for (const f of files) {
      const bin = atob(f.b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      dt.items.add(new File([u8], f.name, { type: f.mime }));
    }
    const rowsNow = () => [...document.querySelectorAll('tr.template-upload')];
    const before = new Set(rowsNow());
    input.files = dt.files;
    BH.fire(input, ['input', 'change']);
    const res = { ok: true, count: dt.files.length, typed: 0, started: 0, untyped: [], done: [] };
    if (opts.auto === false) return res;
    // নতুন সারিগুলো (একাধিক ফাইল হলে সবগুলো) আসা পর্যন্ত অপেক্ষা; ফাইলের ক্রমে সারির ক্রম মেলানো (নাম এক হলেও ঠিক থাকে)
    const fresh = () => rowsNow().filter((r) => !before.has(r));
    await BH.waitFor(() => fresh().length >= files.length, 8000);
    const trimName = (r) => ((r.querySelector('.name') || {}).textContent || '').replace(/\s+/g, ' ').trim();
    const nr = fresh(), used = new Set();
    const rowFor = (f, i) => {
      let r = nr.length === files.length ? nr[i] : null;
      if (!r) r = nr.find((x) => !used.has(x) && trimName(x) === String(f.name).replace(/\s+/g, ' ').trim());
      if (!r) r = nr.find((x) => !used.has(x));
      if (r) used.add(r);
      return r;
    };
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const row = rowFor(f, i);
      if (!row) { res.untyped.push(f.name); continue; }
      const sel = await BH.waitFor(() => row.querySelector('select.attchment-type-upload, select.attachment-type-upload'), 2500);
      if (sel) {
        await BH.waitFor(() => sel.options.length > 1, 3000);
        const sameTxt = (x) => dec(x || '').replace(/\s+/g, ' ').trim();
        let o = null;
        if (f.label) {   // প্যানেলে সাইটের যে নাম বাছা হয়েছে, হুবহু সেই নামের অপশন
          const want = sameTxt(f.label);
          o = [...sel.options].find((x) => x.value !== '-1' && sameTxt(x.textContent) === want);
          if (!o && /^site:\d+$/.test(f.kind)) o = [...sel.options].find((x) => x.value === f.kind.slice(5));
        }
        o = o || pickOpt(sel, TYPE_RE[f.kind] || FALLBACK) || pickOpt(sel, FALLBACK);
        if (o) {
          setSel(sel, o); res.typed++;
          const sub = row.querySelector('select.attachment-sub-type-upload');
          if (sub) {
            await BH.waitFor(() => sub.options.length > 1, 2500);
            const so = [...sub.options].find((x) => x.value !== '-1' && x.value !== '');
            if (so) setSel(sub, so);
          }
        } else res.untyped.push(f.name);
      }
      const st = row.querySelector('button.start');
      if (st && sel && sel.value !== '-1') {
        await BH.waitFor(() => !st.disabled, 2500);
        if (!st.disabled) { st.click(); res.started++; res.done.push(f.name); await BH.sleep(350); }
      }
    }
    return res;
  };

  // লেবেলের লেখা মিলিয়ে ফিল্ড খুঁজে পূরণ। items: [{k, labels:[regex source], value}]
  X.labelFill = async (items, opts = {}) => {
    const rep = [];
    const used = new Set();
    const ctrls = [...document.querySelectorAll('input, select, textarea')].filter((e) => {
      const t = e.type;
      return !['hidden', 'radio', 'checkbox', 'file', 'button', 'submit'].includes(t) && !e.disabled;
    });
    const textOf = (e) => BH.norm([BH.label(e), e.placeholder, e.name, e.id].join(' '));
    for (const it of items) {
      if (it.value === undefined || it.value === null || it.value === '') continue;
      const res = it.labels.map((s) => new RegExp(s, 'i'));
      const el = ctrls.find((e) => !used.has(e) && res.some((r) => r.test(textOf(e))));
      if (!el) { rep.push({ k: it.k, ok: false, msg: 'ফিল্ড খুঁজে পাওয়া যায়নি' }); continue; }
      used.add(el);
      let ok = false;
      if (el.tagName === 'SELECT') ok = (await BH.setSelect(el, { text: String(it.value) }, { timeout: 2000 })).ok;
      else ok = BH.setText(el, it.value);
      rep.push({ k: it.k, ok, msg: ok ? '' : 'মান বসানো যায়নি' });
      if (opts.delay) await BH.sleep(opts.delay);
    }
    return rep;
  };

  // ফর্মের মধ্যে রেডিও/চেকবক্স টেক্সট দিয়ে ক্লিক
  X.clickByText = (re) => {
    const r = new RegExp(re, 'i');
    const el = [...document.querySelectorAll('label, button, a')].find((e) => BH.visible(e) && r.test(BH.norm(e.textContent)));
    if (el) { el.click(); return true; }
    return false;
  };

  // E-verify ফলাফল পেজ থাকলে তথ্য (খরচ কম রাখতে আগে দ্রুত যাচাই)
  // সাইটের ভেতর থেকে নেভিগেট: লিংকে ক্লিক, না পেলে পেজ থেকেই location সেট (Referer থাকে) — সরাসরি URL টাইপ করলে সাইট আটকে দেয়
  X.blocked = () => /please type on browser/i.test((document.body && document.body.innerText || '').slice(0, 400));
  X.blockedLite = () => { const b = document.body; if (!b || b.childElementCount > 25) return false; return /please type on browser/i.test((b.textContent || '').slice(0, 400)); };
  X.siteNav = (path, force) => {
    const want = { '/br/application': /জন্ম\s*নিবন্ধন.*আবেদন|নতুন\s*আবেদন|birth.*regist.*appl|apply/i, '/br/correction': /সংশোধন|correction/i }[path];
    const tail = path.replace(/^\//, '');
    let a = [...document.querySelectorAll('a[href]')].find((x) => (x.getAttribute('href') || '').replace(/[?#].*$/, '').replace(/\/$/, '').endsWith(path));
    if (!a && want) a = [...document.querySelectorAll('a[href]')].find((x) => want.test((x.textContent || '').trim()) && (x.textContent || '').length < 80 && !/^javascript|^#/.test(x.getAttribute('href') || '#'));
    if (a && force !== 'assign') { a.removeAttribute('target'); setTimeout(() => a.click(), 30); return { via: 'link', href: a.getAttribute('href') }; }
    setTimeout(() => location.assign(path), 30);
    return { via: 'assign', tail };
  };
  X.verifyIfPresent = () => {
    if (BH.birth.isBirthForm()) return null;
    const t = document.body ? document.body.innerText : '';
    if (!/(পিতার নাম|মাতার নাম|Father'?s? Name|Mother'?s? Name)/i.test(t)) return null;
    const d = BH.scrape.verify();
    const p = d.parsed;
    if (!(p.father.nameBn || p.father.nameEn || p.mother.nameBn || p.mother.nameEn)) return null;
    return p;
  };
})();
