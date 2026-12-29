// জন্ম তথ্য সংশোধন আবেদন ফর্ম (https://bdris.gov.bd/br/correction)
(function () {
  const BH = window.__BH;
  if (BH.corr) return;
  const C = (BH.corr = {});
  const $ = (id) => document.getElementById(id);

  C.isForm = () => !!($('birth_info_correction_application_form') || $('death_application_form'));   // মৃত্যু ফর্মের ধাপ ১ একই অনুসন্ধান

  // ধাপ ১: জন্ম নিবন্ধন নম্বর + জন্ম তারিখ দিয়ে অনুসন্ধান, ফলাফল নির্বাচন, পরবর্তী
  // সাইটের Captcha ছবি (প্যানেলে দেখানোর জন্য); উত্তর ব্যবহারকারী নিজে লেখেন — এক্সটেনশন সমাধান করে না
  C.captcha = async () => {
    const img = $('captcha'), inp = $('captchaAns');
    if (!img) return { has: false };
    if (!img.complete || !img.naturalWidth) await BH.waitFor(() => img.complete && img.naturalWidth, 4000);
    let src = img.currentSrc || img.src || '';
    try {
      const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      cv.getContext('2d').drawImage(img, 0, 0); src = cv.toDataURL('image/png');
    } catch { /* cross-origin হলে মূল src */ }
    return { has: true, src, needed: !!inp };
  };

  // শুধু BRN ও জন্ম তারিখ সাইটের ঘরে বসানো (Captcha/সার্চ নয়)
  C.prefill = (brn, dob) => {
    if (!C.isForm()) return { ok: false };
    const a = $('brSearchBrn'), b = $('brSearchDob');
    if (a && brn) BH.setText(a, brn);
    if (b && dob) { try { b.removeAttribute('readonly'); } catch {} BH.setText(b, dob); }
    return { ok: !!a };
  };
  // সার্চ ফলাফলের নির্বাচন-বাটনের data-* থেকে ব্যক্তির বর্তমান তথ্য
  C.person = (el) => {
    const sel = el || document.querySelector('.br_selection');
    const c = (x) => (x == null || x === 'null' || x === 'undefined' ? '' : String(x).trim());
    let r = { nameBn: '', nameEn: '', fatherNameBn: '', fatherNameEn: '', motherNameBn: '', motherNameEn: '' };
    if (sel) { const d = sel.dataset || {}; r = { nameBn: c(d.personNameBn), nameEn: c(d.personNameEn), fatherNameBn: c(d.fatherNameBn), fatherNameEn: c(d.fatherNameEn), motherNameBn: c(d.motherNameBn), motherNameEn: c(d.motherNameEn) }; }
    if (sel) { const d = sel.dataset || {}; const pk = Object.keys(d).find((k) => /passport/i.test(k) && c(d[k])); if (pk) r.passport = c(d[pk]); const nk = Object.keys(d).find((k) => /^(person)?nid/i.test(k) && c(d[k])); if (nk) r.nid = c(d[nk]); }
    if (!r.nameBn && !r.nameEn) {   // ফলাফল টেবিলের লেখা থেকে ("সালমান মাল (SALMAN MAL)" আকারের ঘর)
      const rows = [...document.querySelectorAll('table tbody tr')];
      for (const tr of rows) {
        const cells = [...tr.children].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()).filter((t) => /\([^)]*[A-Za-z][^)]*\)\s*$/.test(t) && !/^\d/.test(t));
        if (cells.length >= 3) {
          const sp = (t) => { const m = t.match(/^(.*?)\s*\(([^)]*)\)\s*$/); return m ? [m[1].trim(), m[2].trim()] : [t, '']; };
          [r.nameBn, r.nameEn] = sp(cells[0]); [r.fatherNameBn, r.fatherNameEn] = sp(cells[1]); [r.motherNameBn, r.motherNameEn] = sp(cells[2]); break;
        }
      }
    }
    return r;
  };
  // <a href="javascript:"> ভেতরের বাটনে ক্লিক করলে ব্রাউজার javascript: URL চালাতে চায় (CSP-তে আটকে ত্রুটি দেখায়);
  // ক্লিকের সময় ওই href সরিয়ে রাখলে পেজের নিজস্ব হ্যান্ডলার ঠিকই চলে, ত্রুটি আসে না
  const click = (el) => {
    const a = el.closest && el.closest('a[href^="javascript"]'), h = a && a.getAttribute('href');
    if (a) a.removeAttribute('href');
    try { el.click(); } finally { if (a) a.setAttribute('href', h); }
  };
  C.search = async (brn, dob, captcha, quiet) => {
    if (!C.isForm()) return { ok: false, msg: 'এটি সংশোধন/মৃত্যু আবেদন ফর্ম নয়' };
    if (!BH.setText($('brSearchBrn'), brn)) return { ok: false, msg: 'জন্ম নিবন্ধন নম্বর বসানো যায়নি' };
    if (dob) BH.setText($('brSearchDob'), dob);
    const cap = $('captchaAns');
    if (cap) {
      if (!String(captcha || '').trim() && !cap.value.trim()) return { ok: false, msg: 'Captcha লিখুন (ছবিতে যা দেখছেন)' };
      if (String(captcha || '').trim()) BH.setText(cap, String(captcha).trim());
    }
    const btn = $('search_by_ubrn_and_dob');
    if (!btn) return { ok: false, msg: 'অনুসন্ধান বাটন পাওয়া যায়নি' };
    click(btn);
    const sel = await BH.waitFor(() => { const b = document.querySelector('.br_selection'); return BH.visible(b) ? b : null; }, 15000);
    if (!sel) return { ok: false, msg: 'অনুসন্ধানে ফলাফল আসেনি (নম্বর ও জন্ম তারিখ মিলিয়ে দেখুন)' };
    const person = C.person(sel);
    if (!quiet) try { chrome.runtime.sendMessage({ type: 'personFound', person }); } catch (e) { /* প্যানেল বন্ধ */ }   // প্যানেলে সঙ্গে সঙ্গে দেখানোর জন্য
    click(sel);
    // "এই ব্যক্তিকে নির্বাচন করবেন?" নিশ্চিতকরণ বক্স (Captcha নয়) — নিজে নিশ্চিত করা হয়
    const ok = await BH.waitFor(() => { const b = document.querySelector('.swal2-confirm'); return BH.visible(b) ? b : null; }, 1000);
    if (ok) click(ok);
    const next = await BH.waitFor(() => (BH.visible($('nextPage')) ? $('nextPage') : null), 8000);
    if (next) click(next);
    return { ok: true, advanced: !!next, person };
  };

  // সংশোধিত তথ্যের তালিকা: items = [{key, label, value, cause}]
  C.fill = async (items, opts = {}) => {
    const rep = [];
    const keySels = () => [...document.querySelectorAll('.infoKey select')];
    const freeKeySel = () => keySels().find((s) => BH.visible(s) && (!s.value || s.value === '-1'));
    for (const it of items) {
      const k = it.label || it.key;
      let ks = keySels().find((s) => s.value === it.key);
      if (!ks) {
        ks = freeKeySel();
        if (!ks) {
          const add = $('add-more-correction-info-btn');
          if (add) { click(add); ks = await BH.waitFor(freeKeySel, 3000); }
        }
        if (!ks) { rep.push({ k, ok: false, msg: 'বিষয়ের খালি সারি পাওয়া যায়নি' }); continue; }
        const r = await BH.setSelect(ks, { id: it.key }, { timeout: 2000 });
        if (!r.ok) { rep.push({ k, ok: false, msg: 'বিষয় বাছাই হয়নি' }); continue; }
      }
      // মান
      let el = await BH.waitFor(() => { const e = $(it.key); return e && BH.visible(e) ? e : null; }, 4000);
      let note = '';
      if (!el) { el = $(it.key); note = 'ফিল্ড লুকানো ছিল'; }
      if (!el) { rep.push({ k, ok: false, msg: 'মানের ঘর পাওয়া যায়নি' }); continue; }
      let ok;
      if (el.tagName === 'SELECT') ok = (await BH.setSelect(el, { id: it.value, text: it.value }, { timeout: 2500 })).ok;
      else ok = BH.setText(el, it.value);
      rep.push({ k, ok, msg: ok ? note : 'মান বসানো যায়নি' });
      // কারণ
      const cs = $(it.key + '_cause');
      if (cs) {
        await BH.waitFor(() => cs.options.length > 1, 3000);
        let o = it.cause ? BH.findOption(cs, { id: it.cause, text: it.cause }) : null;
        if (!o) o = [...cs.options].find((x) => x.value && x.value !== '-1' && x.text.trim());
        if (o && cs.value !== o.value) { cs.value = o.value; BH.fire(cs, ['input', 'change']); }
        rep.push({ k: k + ' › কারণ', ok: !!o, msg: o ? o.text.trim() : 'কারণ বাছাই হয়নি' });
      }
      if (opts.delay) await BH.sleep(opts.delay);
    }
    return rep;
  };

  // ফর্মে থাকা বর্তমান মান (সংশোধনের বিষয় নিজে ধরতে)
  C.current = (keys) => {
    const out = {};
    for (const k of keys) {
      const e = $(k);
      if (!e) continue;
      if (e.tagName === 'SELECT') out[k] = e.selectedIndex > 0 ? { v: e.value, t: e.options[e.selectedIndex].text.trim() } : null;
      else out[k] = e.value ? { v: e.value.trim(), t: e.value.trim() } : null;
    }
    return out;
  };
})();
