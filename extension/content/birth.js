// জন্ম নিবন্ধন আবেদন ফর্ম (https://bdris.gov.bd/br/application) পূরণ
(function () {
  const BH = window.__BH;
  if (BH.birth) return;
  const $ = (id) => document.getElementById(id);
  const birth = (BH.birth = {});

  const SECTION_ANCHOR = {
    office: 'officeBirthplace', person: 'personFirstNameBn', parents: 'fatherBrn',
    address: 'birthPlaceDiv', applicant: 'father', contact: 'phone',
  };
  const GROUP_OF = { birth: 'birthPlace', perm: 'permAddr', prsnt: 'prsntAddr' };

  // ধাপ ১: অফিস-ঠিকানার ধরন বেছে "পরবর্তী" চাপা
  birth.openStep1 = async (office) => {
    const form = await BH.waitFor(() => $('birth_application_form'), 15000);
    if (!form) return { ok: false, msg: 'আবেদন ফর্ম লোড হয়নি (লগইন করা আছে তো?)' };
    const id = office === 'PERMANENT' ? 'officePermanent' : 'officeBirthplace';
    const radio = await BH.waitFor(() => $(id), 5000);
    if (!radio) return { ok: false, msg: 'ঠিকানা-ধরনের অপশন পাওয়া যায়নি' };
    BH.setRadio(radio);
    await BH.sleep(250);
    const next = $('brOfficeSelectionNextBtn');
    if (next) next.click();
    return { ok: true };
  };

  birth.isBirthForm = () => !!$('birth_application_form');
  birth.activeStep = () => {
    const f = document.querySelector('fieldset.form.active');
    return f ? f.id : null;
  };

  function inActive(sectionKey) {
    const a = $(SECTION_ANCHOR[sectionKey]);
    return !!(a && a.closest('fieldset.active'));
  }

  function splitName(full) {
    const p = String(full || '').trim().split(/\s+/).filter(Boolean);
    if (p.length <= 1) return { first: p[0] || '', last: '' };
    return { first: p.slice(0, -1).join(' '), last: p[p.length - 1] };
  }

  const R = (rep, k, ok, msg = '') => rep.push({ k, ok: !!ok, msg });

  async function fillParent(rep, who, p, opts) {
    if (!p) return;
    const pre = who; // father | mother
    const map = [
      [`${pre}Brn`, p.brn], [`${pre}BirthDate`, p.dob], [`${pre}NameBn`, p.nameBn],
      [`${pre}NameEn`, p.nameEn], [`${pre}PassportNumber`, p.passport],
    ];
    for (const [id, val] of map) {
      if (val) R(rep, `${who}:${id}`, BH.setText($(id), val), $(id) ? '' : 'ফিল্ড নেই');
      if (opts.delay) await BH.sleep(opts.delay);
    }
    const nat = $(`${pre}Nationality`);
    const NATMAP = { bangladeshi: 'বাংলাদেশী', bangladesh: 'বাংলাদেশী', bd: 'বাংলাদেশী', bangladeshy: 'বাংলাদেশী', 'বাংলাদেশি': 'বাংলাদেশী' };
    const nraw = String(p.nationality || '').trim();
    const nval = NATMAP[nraw.toLowerCase()] || nraw || 'বাংলাদেশী';
    const r = await BH.setSelect(nat, { text: nval }, { timeout: 2000 });
    R(rep, `${who}:nationality`, r.ok, r.msg);
    if (opts.autoVerify && p.brn && p.dob) {
      const b = $(`${pre}-check`);
      if (b) { b.click(); R(rep, `${who}:verify`, true, 'Verify ক্লিক করা হয়েছে'); }
    }
  }

  // sections: 'all' | 'current' | ['person','parents',...]
  birth.fill = async (app, sections = 'all', opts = {}) => {
    const rep = [];
    const isCorr = !birth.isBirthForm() && BH.corr && BH.corr.isForm();
    if (!birth.isBirthForm() && !isCorr) return [{ k: 'form', ok: false, msg: 'এটি জন্ম নিবন্ধনের আবেদন ফর্ম নয়' }];
    const all = ['office', 'person', 'parents', 'address', 'applicant', 'contact'];
    let secs = sections === 'all' ? all : sections === 'current' ? all.filter(inActive) : sections;
    if (isCorr) secs = secs.filter((x) => ['applicant', 'contact'].includes(x));
    const delay = opts.delay || 0;

    if (secs.includes('office') && app.office) {
      const id = app.office === 'PERMANENT' ? 'officePermanent' : 'officeBirthplace';
      R(rep, 'office', BH.setRadio($(id)), $(id) ? '' : 'ফিল্ড নেই');
    }

    if (secs.includes('person') && app.child) {
      const c = Object.assign({}, app.child);
      if (opts.splitName !== false) {
        if (!c.firstBn && c.fullBn) { const s = splitName(c.fullBn); c.firstBn = s.first; c.lastBn = c.lastBn || s.last; }
        if (!c.firstEn && c.fullEn) { const s = splitName(c.fullEn); c.firstEn = s.first; c.lastEn = c.lastEn || s.last; }
      } else {
        if (!c.firstBn && c.fullBn) c.firstBn = c.fullBn;
        if (!c.firstEn && c.fullEn) c.firstEn = c.fullEn;
      }
      // মৃত্যু নিবন্ধনের জন্য জন্ম নিবন্ধন (ফি কাটে না): সাইটের চেকবক্স
      const dr = $('brAppForDr');
      if (c.forDeath) { if (dr && !dr.checked) dr.click(); R(rep, 'brAppForDr', !!dr && dr.checked, dr ? '' : 'চেকবক্স নেই'); if (delay) await BH.sleep(delay); }
      // এক নামের মানুষ: শেষ অংশ ফাঁকা হলে সাইট নেয় না — দুটি স্পেস দিলে নেয় (প্রথম অংশ থাকলে)
      if (c.firstBn && !String(c.lastBn || '').trim()) c.lastBn = '  ';
      if (c.firstEn && !String(c.lastEn || '').trim()) c.lastEn = '  ';
      const map = [
        ['personFirstNameBn', c.firstBn], ['personLastNameBn', c.lastBn],
        ['personFirstNameEn', c.firstEn], ['personLastNameEn', c.lastEn],
        ['personBirthDate', c.dob], ['personNid', c.nid],
      ];
      for (const [id, val] of map) {
        if (val && !String(val).trim()) R(rep, id, BH.setSpaces($(id), 2), $(id) ? '' : 'ফিল্ড নেই');   // এক নামের মানুষ
        else if (val) R(rep, id, BH.setText($(id), val), $(id) ? '' : 'ফিল্ড নেই');
        if (delay) await BH.sleep(delay);
      }
      // সাইট পরে মান মুছে দিলে শেষ পর্যন্ত আবার বসানো (এক নামের মানুষ)
      const lastIds = [['personLastNameBn', c.lastBn], ['personLastNameEn', c.lastEn]].filter(([, v]) => v && !String(v).trim()).map(([i]) => i);
      if (lastIds.length) {
        await BH.sleep(350);
        for (const id of lastIds) { const el = $(id); if (el && (el.value || '').length < 2) R(rep, id + '(আবার)', BH.setSpaces(el, 2), ''); }
      }
      if (lastIds.length) { BH.keepSpaces(lastIds); try { chrome.runtime.sendMessage({ type: 'relaxLastName', ids: lastIds }); } catch (e) { /* ignore */ } }
      if (c.thChild) {
        const r = await BH.setSelect($('thChild'), { id: BH.digits(c.thChild) }, { timeout: 1500 });
        R(rep, 'thChild', r.ok, r.msg);
      }
      if (c.gender) {
        const r = await BH.setSelect($('gender'), { id: c.gender }, { timeout: 1500 });
        R(rep, 'gender', r.ok, r.msg);
      }
    }

    if (secs.includes('parents')) {
      await fillParent(rep, 'father', app.father, opts);
      await fillParent(rep, 'mother', app.mother, opts);
    }

    if (secs.includes('address') && app.addresses) {
      for (const key of ['birth', 'perm', 'prsnt']) {
        const v = app.addresses[key];
        if (!v) continue;
        const g = GROUP_OF[key];
        const r = await BH.geo.fill(g, v, opts);
        r.forEach((x) => R(rep, `${key}:${x.k}`, x.ok, x.ok ? x.msg : `${x.want || ''} — ${x.msg}`));
      }
    }

    if (secs.includes('applicant')) {
      if (app.relation) {
        const el = document.querySelector(`input[name="relationWithApplicant"][value="${app.relation}"]`);
        R(rep, 'relation', BH.setRadio(el), el ? '' : 'ফিল্ড নেই');
      }
      const a = app.applicant || {};
      for (const [id, val] of [['applicantBrn', a.brn], ['applicantDob', a.dob], ['applicantName', a.name ? String(a.name).toUpperCase() : a.name]]) {
        if (!val) continue;
        const el = $(id);
        if (el && (el.readOnly || el.disabled)) continue;   // সাইট নিজেই ভরা/লক করা ঘর — ব্যর্থ নয়
        R(rep, id, BH.setText(el, val), el ? '' : 'ফিল্ড নেই');
      }
    }

    if (secs.includes('applicant') && app.declare) {   // "আমি সজ্ঞানে ঘোষণা করিতেছি…" — ব্যবহারকারীর চালু করা প্যানেল-টিক অনুযায়ী
      const c = $('declaration');
      if (c) { if (!c.checked) c.click(); R(rep, 'declaration', c.checked, c.checked ? '' : 'টিক পড়েনি'); }
    }

    if (secs.includes('contact')) {
      if (app.phone) R(rep, 'phone', BH.setText($('phone'), app.phone));
      if (app.email) R(rep, 'email', BH.setText($('email'), app.email));
    }
    return rep;
  };

  // ফর্ম থেকে বর্তমান তথ্য পড়া (খসড়া/পিতা-মাতা সংরক্ষণের জন্য)
  const val = (id) => { const e = $(id); return e ? String(e.value || '').trim() : ''; };
  const selText = (id) => { const e = $(id); return e && e.selectedIndex > 0 ? e.options[e.selectedIndex].text.trim() : ''; };

  birth.read = () => {
    if (!birth.isBirthForm()) return null;
    const parent = (p) => ({
      brn: val(`${p}Brn`), dob: val(`${p}BirthDate`), nameBn: val(`${p}NameBn`), nameEn: val(`${p}NameEn`),
      passport: val(`${p}PassportNumber`), nationality: selText(`${p}Nationality`),
    });
    const addresses = {};
    for (const [k, g] of Object.entries(GROUP_OF)) addresses[k] = BH.geo.read(g);
    const rel = document.querySelector('input[name="relationWithApplicant"]:checked');
    const off = document.querySelector('input[name="officeAddressType"]:checked');
    return {
      office: off ? off.value : '',
      child: {
        firstBn: val('personFirstNameBn'), lastBn: val('personLastNameBn'),
        firstEn: val('personFirstNameEn'), lastEn: val('personLastNameEn'),
        dob: val('personBirthDate'), thChild: val('thChild'), gender: val('gender'), nid: val('personNid'),
      },
      father: parent('father'), mother: parent('mother'), addresses,
      relation: rel ? rel.value : '',
      applicant: { brn: val('applicantBrn'), dob: val('applicantDob'), name: val('applicantName') },
      phone: val('phone'), email: val('email'),
    };
  };
})();
