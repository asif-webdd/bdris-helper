// E-verify পেজ থেকে তথ্য সংগ্রহ এবং যেকোনো পেজের ফিল্ড ডাম্প
(function () {
  const BH = window.__BH;
  if (BH.scrape) return;
  const S = (BH.scrape = {});
  const hasBn = (s) => /[ঀ-৿]/.test(s);
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // টেবিল/ডিএল থেকে (লেবেল, মান) জোড়া
  function pairs() {
    const out = [];
    document.querySelectorAll('tr').forEach((tr) => {
      const t = [...tr.children].map((c) => clean(c.textContent));
      for (let i = 0; i + 1 < t.length; i += 2) if (t[i] && t[i + 1]) out.push([t[i], t[i + 1]]);
      if (t.length === 2 && t[0] && t[1]) { /* already handled */ }
    });
    document.querySelectorAll('dl').forEach((dl) => {
      const dts = dl.querySelectorAll('dt');
      dts.forEach((dt) => {
        const dd = dt.nextElementSibling;
        if (dd) out.push([clean(dt.textContent), clean(dd.textContent)]);
      });
    });
    // "লেবেল: মান" লাইন
    document.querySelectorAll('p, li, div, span').forEach((el) => {
      if (el.children.length) return;
      const m = clean(el.textContent).match(/^([^:：]{2,40})[:：]\s*(.{1,120})$/);
      if (m) out.push([clean(m[1]), clean(m[2])]);
    });
    return out;
  }

  const has = (label, ...keys) => {
    const n = BH.norm(label);
    return keys.some((k) => n.includes(BH.norm(k)));
  };

  const MON = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  // "01 January 1996" / "০১/০২/২০২০" / "1996-01-01" → DD/MM/YYYY
  const toDate = (v) => {
    const t = BH.digits(String(v || '')).trim();
    let m = t.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (m && MON[m[2].toLowerCase()]) return String(m[1]).padStart(2, '0') + '/' + String(MON[m[2].toLowerCase()]).padStart(2, '0') + '/' + m[3];
    m = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) return m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + '/' + m[3];
    m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
  };
  const SEX = (v) => { const t = String(v || '').toLowerCase(); return /female|মহিলা|নারী/.test(t) ? 'FEMALE' : /male|পুরুষ/.test(t) ? 'MALE' : /third|hijra|তৃতীয়/.test(t) ? 'THIRD_GENDER' : ''; };
  // হেডার-সারি (লেবেল) + পরের সারি (মান) ধরনের টেবিল: Date of Birth | BRN | Sex ইত্যাদি
  const HEAD = [
    [/registration date|নিবন্ধন তারিখ/i, 'regDate'], [/registration office|নিবন্ধন অফিস/i, 'regOffice'], [/issuance date|issue date|প্রদানের তারিখ/i, 'issueDate'],
    [/date of birth|জন্ম তারিখ/i, 'dob'], [/birth registration number|জন্ম নিবন্ধন নম্বর/i, 'brn'], [/^sex$|^gender$|লিঙ্গ/i, 'gender'],
  ];
  function headerTables() {
    const out = {};
    const rows = [...document.querySelectorAll('tr')];
    rows.forEach((tr, i) => {
      const cells = [...tr.children].map((c) => clean(c.textContent));
      if (cells.length < 2 || cells.length > 6) return;
      const keys = cells.map((c) => { const h = HEAD.find(([re]) => re.test(c) && c.length < 40); return h ? h[1] : null; });
      if (!keys.every(Boolean)) return;
      const nx = rows[i + 1]; if (!nx) return;
      const vals = [...nx.children].map((c) => clean(c.textContent));
      if (vals.length !== cells.length) return;
      keys.forEach((k, j) => { if (vals[j]) out[k] = vals[j]; });
    });
    return out;
  }

  S.verify = () => {
    const ps = pairs();
    const parsed = { child: {}, father: {}, mother: {} };
    const ht = headerTables();
    if (ht.brn) { const m = BH.digits(ht.brn).match(/\d{17}/); if (m) parsed.child.brn = m[0]; }
    if (ht.dob) parsed.child.dob = toDate(ht.dob);
    if (ht.gender) parsed.child.gender = SEX(ht.gender);
    if (ht.regOffice) parsed.child.regOffice = ht.regOffice;
    if (ht.regDate) parsed.child.regDate = toDate(ht.regDate);
    const set = (o, k, v) => { if (v && !o[k]) o[k] = v; };
    for (const [l, v] of ps) {
      const L = BH.norm(l);
      const isEn = /[a-z]/i.test(l) && !hasBn(l);
      if (/father|পিতার/i.test(l)) {
        if (/nationality|জাতীয়তা/i.test(l)) set(parsed.father, 'nationality', v);
        else if (/name|নাম/i.test(l)) set(parsed.father, 'name' + (isEn ? 'En' : 'Bn'), v);
      } else if (/mother|মাতার/i.test(l)) {
        if (/nationality|জাতীয়তা/i.test(l)) set(parsed.mother, 'nationality', v);
        else if (/name|নাম/i.test(l)) set(parsed.mother, 'name' + (isEn ? 'En' : 'Bn'), v);
      } else if (/place of birth|জন্মস্থান/i.test(l)) set(parsed.child, 'place' + (isEn ? 'En' : 'Bn'), v);
      else if (/registered person|নিবন্ধিত ব্যক্তির নাম/i.test(l) || /^name$|^নাম$/i.test(l.trim())) set(parsed.child, 'name' + (isEn ? 'En' : 'Bn'), v);
      else if (/birth registration number|জন্ম নিবন্ধন নম্বর/i.test(l) && !parsed.child.brn) { const m = BH.digits(v).match(/\d{17}/); if (m) parsed.child.brn = m[0]; }
      else if (/date of birth|জন্ম তারিখ/i.test(l) && !parsed.child.dob) set(parsed.child, 'dob', toDate(v));
      else if (/^(sex|gender)$|লিঙ্গ/i.test(l.trim()) && !parsed.child.gender) set(parsed.child, 'gender', SEX(v));
    }
    // ইংরেজি নাম বড় হাতের
    for (const w of ['child', 'father', 'mother']) if (parsed[w].nameEn) parsed[w].nameEn = parsed[w].nameEn.toUpperCase();
    if (!parsed.child.brn) {
      const m = BH.digits(document.body.innerText).match(/\b\d{17}\b/);
      if (m) parsed.child.brn = m[0];
    }
    return { url: location.href, pairs: ps.slice(0, 80), parsed };
  };


  // ---- E-verify সার্চ ফর্ম: পিতা/মাতার ঘর থেকে আসা BRN ও জন্ম তারিখ বসানো (Captcha ব্যবহারকারী নিজে দেন) ----
  const visibleInputs = () => [...document.querySelectorAll('input, select')].filter((e) => !['hidden', 'submit', 'button', 'checkbox', 'radio', 'image'].includes((e.type || '').toLowerCase()) && e.offsetParent !== null && !e.disabled);
  const hint = (e) => {
    const lab = (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)) || e.closest('label') || e.closest('.form-group');
    return [e.name, e.id, e.placeholder, e.getAttribute('aria-label'), lab && lab.textContent].join(' ').toLowerCase();
  };
  S.prefillVerify = async (brn, dob) => {
    const ins = visibleInputs();
    if (!ins.length) return { ok: false, msg: 'সার্চ ফর্ম পাওয়া যায়নি' };
    const cap = ins.find((e) => /captcha|ক্যাপচা/.test(hint(e)));
    const rest = ins.filter((e) => e !== cap);
    let bi = rest.find((e) => /ubrn|brn|registration|নিবন্ধন|certificate/.test(hint(e)) && !/date|তারিখ/.test(hint(e)));
    let di = rest.find((e) => e !== bi && (e.type === 'date' || /dob|birth.?date|date|তারিখ/.test(hint(e))));
    if (!bi) bi = rest.find((e) => /text|number|tel|^$/.test(e.type || 'text') && e !== di);
    if (!di) di = rest.find((e) => e !== bi && /text|date|^$/.test(e.type || 'text'));
    const out = { brn: false, dob: false };
    if (bi && brn) { BH.setText(bi, String(brn)); out.brn = true; }
    if (di && dob) {
      const m = String(dob).match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const ph = (di.placeholder || '').toLowerCase();
      let val = dob;
      if (m) val = /dd[\/.-]mm|dd\/mm/.test(ph + ' ' + hint(di)) && !/yyyy-mm-dd/.test(hint(di)) ? `${m[1]}/${m[2]}/${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;   // সাইটের নিয়ম yyyy-MM-dd; শুধু স্পষ্ট dd/mm দেখলে বদলায়
      try { di.removeAttribute('readonly'); } catch {}
      BH.setText(di, val); out.dob = true;
    }
    if (cap) { try { cap.focus(); } catch {} }
    return Object.assign({ ok: true, hasCaptcha: !!cap }, out);
  };
  // পেজ লোডের পর: অপেক্ষায় থাকা অনুরোধ থাকলে নিজে বসিয়ে ব্যানার দেখানো
  S.autoPrefill = async () => {
    if (location.host !== 'everify.bdris.gov.bd' || /UBRNVerification\/Search/i.test(location.pathname)) return;
    let p; try { p = (await chrome.storage.local.get('pendingVerify')).pendingVerify; } catch { return; }
    if (!p || Date.now() - p.ts > 30 * 60 * 1000) return;
    await new Promise((r) => setTimeout(r, 700));
    const r = await S.prefillVerify(p.brn, p.dob);
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#00694a;color:#fff;padding:8px 12px;font:14px sans-serif;text-align:center';
    bar.textContent = r.ok ? `BDRIS Helper: ${r.brn ? 'BRN' : ''}${r.brn && r.dob ? ' ও ' : ''}${r.dob ? 'জন্ম তারিখ' : ''} বসানো হয়েছে — Captcha আপনি লিখে Search চাপুন।` : 'BDRIS Helper: ফর্মে নিজে বসাতে পারেনি — ' + (r.msg || '') + ' (BRN: ' + p.brn + ', জন্ম তারিখ: ' + p.dob + ')';
    document.body.appendChild(bar); setTimeout(() => bar.remove(), 12000);
  };

  // যেকোনো পেজের ফর্ম ফিল্ড (নতুন ফর্ম সাপোর্ট যোগ করতে)
  S.dump = () => {
    const fields = [];
    document.querySelectorAll('input, select, textarea').forEach((el) => {
      const type = el.type || el.tagName.toLowerCase();
      if (type === 'hidden' && el.name === '_csrf') return;
      const f = {
        tag: el.tagName.toLowerCase(), type, id: el.id || null, name: el.name || null,
        label: BH.label(el).slice(0, 80), geoGroup: el.getAttribute('data-geo-group'),
        geoOrder: el.getAttribute('data-geo-order'), required: el.required || /required/.test(el.className),
        visible: BH.visible(el), readonly: el.readOnly || false,
      };
      if (el.tagName === 'SELECT') {
        f.optionCount = el.options.length;
        f.sampleOptions = [...el.options].slice(0, 6).map((o) => [o.value, o.text.trim()]);
      }
      if (type === 'radio' || type === 'checkbox') f.value = el.value;
      fields.push(f);
    });
    const buttons = [...document.querySelectorAll('button, input[type=submit], a.btn')].map((b) => ({
      id: b.id || null, text: clean(b.textContent || b.value).slice(0, 40), cls: b.className.toString().slice(0, 80),
    }));
    return {
      url: location.href, title: document.title, fieldCount: fields.length, fields, buttons,
      forms: [...document.forms].map((f) => ({ id: f.id, action: f.action, method: f.method })),
    };
  };
})();
