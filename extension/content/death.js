// মৃত্যু নিবন্ধন আবেদন ফর্ম (https://bdris.gov.bd/admin/dr/add) — ধাপ ৩ (মৃত্যুর তথ্য) ও ধাপ ৫ (আবেদনকারী)
// ধাপ ১ (BRN+DOB+Captcha অনুসন্ধান) ও ধাপ ৪ (ঠিকানা) যথাক্রমে BH.corr.search ও BH.geo.fill ব্যবহার করে।
(function () {
  const BH = window.__BH;
  if (BH.death) return;
  const D = (BH.death = {});
  const $ = (id) => document.getElementById(id);
  const R = (rep, k, ok, msg = '') => rep.push({ k, ok: !!ok, msg });

  D.isForm = () => !!$('death_application_form');
  const REL = { father: 'father', mother: 'mother', spouse: 'husbandOrWife', son: 'son', daughter: 'daughter', others: 'others' };

  const setDate = (el, v) => { try { el.removeAttribute('readonly'); } catch (e) { /* ignore */ } return BH.setText(el, v); };

  // d = { deathDate, cause, spouseBrn, spouseNid, spouseName, spouseNameEn, sameAddr, relation, appBrn, appDob, phone, email, declare }
  D.fill = async (d, sections, opts = {}) => {
    const rep = [], delay = opts.delay || 0, secs = sections === 'all' ? ['person', 'applicant'] : [].concat(sections);
    if (!D.isForm()) return [{ k: 'form', ok: false, msg: 'এটি মৃত্যু নিবন্ধন আবেদন ফর্ম নয়' }];
    const txt = async (id, v) => { if (v && $(id) && ($(id).readOnly || $(id).disabled)) return; if (v) R(rep, id, setDate($(id), v), $(id) ? '' : 'ফিল্ড নেই'); if (delay) await BH.sleep(delay); };

    if (secs.includes('person')) {
      if (d.deathDate) { R(rep, 'personDeathDate', setDate($('personDeathDate'), d.deathDate), $('personDeathDate') ? '' : 'ফিল্ড নেই'); if (delay) await BH.sleep(delay); }
      if (d.cause) { const r = await BH.setSelect($('causeOfDeath'), { text: d.cause }, { timeout: 2000 }); R(rep, 'causeOfDeath', r.ok, r.msg); }
      await txt('spouseBrn', d.spouseBrn);
      await txt('spouseNid', d.spouseNid);
      await txt('spouseName', d.spouseName);
      await txt('spouseNameEn', d.spouseNameEn);
    }
    if (secs.includes('copy')) {
      const cb = $('copyDeathPlaceToDeathResidence');
      if (cb && !cb.checked) cb.click();
      R(rep, 'copyDeathPlaceToDeathResidence', !!cb && cb.checked, cb ? '' : 'চেকবক্স নেই');
    }
    if (secs.includes('applicant')) {
      if (d.relation) R(rep, 'relation', BH.setRadio($(REL[d.relation])), $(REL[d.relation]) ? '' : 'বাছাই নেই');
      await txt('applicantBrn', d.appBrn);
      if (d.appDob) await txt('applicantDob', d.appDob);
      await txt('applicantName', d.appNameEn);
      await txt('phone', d.phone);
      await txt('email', d.email);
      // ঘোষণা: ব্যবহারকারী নিজে সম্মতি দিলে (প্যানেলের টিক) তবেই টিক পড়ে
      if (d.declare) { const c = $('declaration'); if (c && !c.checked) c.click(); R(rep, 'declaration', !!c && c.checked, c ? '' : 'চেকবক্স নেই'); }
    }
    return rep;
  };

  // কারণের তালিকা পেজ থেকে (সাইট বদলালে এক্সটেনশনও মিলে যায়)
  D.causes = () => { const s = $('causeOfDeath'); return s ? [...s.options].map((o) => o.textContent.trim()).filter((t) => t && !/নির্বাচন করুন/.test(t)) : []; };
})();
