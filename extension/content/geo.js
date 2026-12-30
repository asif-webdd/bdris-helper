// ঠিকানা (data-geo-group) পূরণ ও পড়া। জন্ম/স্থায়ী/বর্তমান/মৃত্যুস্থান সব গ্রুপে একই কোড চলে।
(function () {
  const BH = window.__BH;
  if (BH.geo) return;

  const CLS = {
    country: 'country', div: 'div', dist: 'dist', upazila: 'cityCorpCantOrUpazila', union: 'paurasavaOrUnion',
    wardCC: 'wardInCityCorp', area: 'area', ward: 'wardInPaurasavaOrUnion',
  };
  const TXT = {
    postOfcBn: 'postOfc', postOfcEn: 'postOfcEn', villageBn: 'vilAreaTownBn', villageEn: 'vilAreaTownEn',
    houseBn: 'houseRoadBn', houseEn: 'houseRoadEn', postCode: 'postCode',
  };
  const GROUP_LABELS = {
    birthPlace: 'জন্মস্থান', permAddr: 'স্থায়ী ঠিকানা', prsntAddr: 'বর্তমান ঠিকানা',
    officeAddr: 'অফিসের ঠিকানা', deathPlace: 'মৃত্যুস্থান', deathPlaceAddr: 'মৃত্যুস্থান',
  };

  const sel = (g, k) => document.querySelector(`select[data-geo-group="${g}"].${CLS[k]}`);
  const txt = (g, k) => document.querySelector(`[data-geo-group="${g}"].${TXT[k]}`);

  const geo = (BH.geo = {});

  // দেশ বাছা: "বাংলাদেশ"/"Bangladesh" যেভাবেই লেখা থাকুক
  const pickCountry = async (el, want, o) => {
    const o2 = o;
    let r = await BH.setSelect(el, { text: want }, o);
    if (!r.ok && /বাংলাদেশ|bangladesh/i.test(want)) {
      const o = [...el.options].find((x) => /বাংলাদেশ|bangladesh/i.test(x.text));
      if (o) r = await BH.setSelect(el, { id: o.value }, o2);
    }
    return r;
  };

  // ঠিকানার ধরন (birth/perm/prsnt/death/deathRes) থেকে পেজের আসল গ্রুপ নাম
  geo.resolve = (key) => {
    const all = geo.groups().map((x) => x.group);
    const fixed = { birth: ['birthPlace'], perm: ['permAddr'], prsnt: ['prsntAddr'] };
    if (fixed[key]) return fixed[key].filter((x) => all.includes(x));
    const dg = all.filter((x) => /death|mrit/i.test(x));
    const res = dg.filter((x) => /resid|living|usual|prsnt|perm|vasos|bos/i.test(x));
    if (key === 'deathRes') return res;
    const place = dg.filter((x) => !res.includes(x));
    return place.length ? place : dg.length === 1 ? dg : [];
  };

  geo.groups = () => {
    const set = new Map();
    document.querySelectorAll('select[data-geo-group].div').forEach((s) => {
      const g = s.getAttribute('data-geo-group');
      if (!set.has(g)) set.set(g, { group: g, label: GROUP_LABELS[g] || g, visible: BH.visible(s) });
    });
    return [...set.values()];
  };

  // ঠিকানা পূরণ: v = {division,district,upazila,union,ward,area,villageBn,...,ids:{div,dist,...}}
  // সংশোধন ফর্মে ঠিকানা বদলাতে আগে টিকবক্স দিয়ে অংশ চালু করতে হয়
  geo.enable = async (group) => {
    const cb = document.getElementById(group + 'CorrectionCheckbox');
    if (cb && !cb.checked) {
      cb.click();
      await BH.waitFor(() => BH.visible(sel(group, 'div')), 4000);
    }
  };

  // "ডাকঘর-কোড" (যেমন দুলারহাট-৮৩৪১) একটি ঘরে এলে সাইটের আলাদা ডাকঘর ও পোস্টকোড ঘরে ভাগ করে বসানো
  const POST_RE = /^(.*?)[\s\-–—,]*([0-9০-৯]{4})\s*$/;
  const BNDIG = '০১২৩৪৫৬৭৮৯';
  const toBn = (x) => String(x).replace(/\d/g, (d) => BNDIG[d]);
  // কোড (৪ ডিজিট) যেখানেই থাকুক, সাইটের বাংলা ও ইংরেজি দুই ডাকঘর ঘরেই "নাম-কোড" হিসেবে বসে
  // (বাংলায় বাংলা অঙ্ক, ইংরেজিতে ইংরেজি অঙ্ক); লুকানো পোস্টকোড ঘরেও ইংরেজি অঙ্কে বসে।
  const splitPost = (v0) => {
    const v = Object.assign({}, v0); let code = '';
    const names = {};
    for (const k of ['postOfcBn', 'postOfcEn']) {
      const raw = String(v[k] || '').trim(); if (!raw) continue;
      const m = POST_RE.exec(raw);
      if (m) { code = code || BH.digits(m[2]); names[k] = m[1].trim(); } else names[k] = raw;
    }
    if (!code && v.postCode) { const c = BH.digits(String(v.postCode)).replace(/\D/g, ''); if (c) code = c; }
    if (code) {
      v.postCode = code;
      if (names.postOfcBn) v.postOfcBn = names.postOfcBn + '-' + toBn(code);
      if (names.postOfcEn) v.postOfcEn = names.postOfcEn + '-' + code;
    }
    return v;
  };
  geo.fill = async (group, v, opts = {}) => {
    v = splitPost(v);
    const rep = [];
    await geo.enable(group);
    const delay = opts.delay || 0;
    const push = (k, want, r) => rep.push({ k, want, ok: !!r.ok, msg: r.msg || r.text || '' });
    const ids = v.ids || {};

    // সিলেক্ট ধাপগুলো ক্রমে (textOnly হলে শুধু ডাকঘর/গ্রাম/বাসা)
    const chain = [];
    if (opts.textOnly) { /* কোনো ড্রপডাউন নয় */ } else {
    chain.push(['country', { text: v.country || 'বাংলাদেশ', id: ids.country }]);
    chain.push(['div', { text: v.division, id: ids.div }]);
    chain.push(['dist', { text: v.district, id: ids.dist }]);
    chain.push(['upazila', { text: v.upazila, id: ids.upazila }]);
    chain.push(['union', { text: v.union, id: ids.union }]);
    }

    const order = ['country', 'div', 'dist', 'upazila', 'union'];
    let broken = false;
    for (const [k, spec] of chain) {
      if (!spec.text && !spec.id) continue;
      if (broken) { push(k, spec.text, { ok: false, msg: 'আগের ধাপ ব্যর্থ' }); continue; }
      const el = sel(group, k);
      if (!el && k === 'country') continue; // দেশ সবসময় বাংলাদেশ; ফিল্ড না থাকলে সমস্যা নেই
      if (!el) { push(k, spec.text, { ok: false, msg: 'ফিল্ড নেই' }); continue; }
      const idx = order.indexOf(k);
      const next = order.slice(idx + 1).map((n) => sel(group, n)).find(Boolean) || null;
      const r = k === 'country' ? await pickCountry(el, spec.text, { nextSel: next }) : await BH.setSelect(el, spec, { nextSel: next });
      push(k, spec.text, r);
      if (!r.ok && k !== 'country') broken = true;
      if (delay) await BH.sleep(delay);
    }

    // ওয়ার্ড / অঞ্চল: যেটি দৃশ্যমান
    if (!opts.textOnly && !broken && (v.ward || v.area)) {
      await BH.waitFor(() => {
        const a = sel(group, 'ward'), b = sel(group, 'wardCC');
        return (BH.visible(a) && a.options.length > 1) || (BH.visible(b) && b.options.length > 1);
      }, 5000);
      const wardSel = [sel(group, 'ward'), sel(group, 'wardCC')].find((e) => BH.visible(e) && e.options.length > 1);
      if (v.ward) {
        if (wardSel) push('ward', v.ward, await BH.setSelect(wardSel, { text: String(v.ward), id: ids.ward }));
        else push('ward', v.ward, { ok: false, msg: 'ওয়ার্ড ড্রপডাউন দেখা যায়নি' });
      }
      if (v.area) {
        const a = sel(group, 'area');
        if (a && BH.visible(a)) push('area', v.area, await BH.setSelect(a, { text: v.area, id: ids.areaId }));
      }
    }

    // টেক্সট ফিল্ড
    for (const k of Object.keys(TXT)) {
      if (v[k] === undefined || v[k] === '') continue;
      const el = txt(group, k);
      if (!el) { push(k, v[k], { ok: false, msg: 'ফিল্ড নেই' }); continue; }
      push(k, v[k], { ok: BH.setText(el, v[k]), msg: el.readOnly ? 'readonly' : '' });
      if (delay) await BH.sleep(delay);
    }
    return rep;
  };

  // প্যানেলের ধাপে-ধাপে ড্রপডাউনের জন্য: দেওয়া মানগুলো সাইটের ফর্মে ক্রমে বাছে এবং প্রতি স্তরের অপশন ফেরত দেয়
  // v = {division, district, upazila, union, ward}; ফেরত {ok, levels:{division:[{id,text}],…}, err}
  geo.chain = async (key, v, o = {}) => {
    const group = geo.resolve(key)[0];
    if (!group) return { ok: false, msg: 'এই পেজে ঠিকানার ফর্ম নেই' };
    if (!o.noEnable) await geo.enable(group);   // noEnable: প্যানেলের টিক বন্ধ থাকলে সাইটের টিকবক্স ছোঁয়া হয় না
    const opts = (el) => (el ? [...el.options].filter((o) => o.value && o.value !== '-1').map((o) => ({ id: o.value, text: o.text.trim() })) : []);
    const levels = {};
    const wardEl = () => [sel(group, 'ward'), sel(group, 'wardCC')].find((e) => e && BH.visible(e) && e.options.length > 1) || null;
    const cEl = sel(group, 'country');
    if (cEl) {
      await BH.waitFor(() => cEl.options.length > 1, 1500);
      levels.country = opts(cEl);
      const wantC = v.country || 'বাংলাদেশ', pv = cEl.value;
      await pickCountry(cEl, wantC);
      if (cEl.value !== pv) await BH.sleep(400);
      if (!/বাংলাদেশ|bangladesh/i.test(wantC)) return { ok: true, levels, err: '' };
    }
    const steps = [['division', 'div'], ['district', 'dist'], ['upazila', 'upazila'], ['union', 'union']];
    const later = (i) => steps.slice(i + 1).map(([, c]) => sel(group, c)).concat([sel(group, 'ward'), sel(group, 'wardCC')]).filter(Boolean);
    let err = '';
    for (let i = 0; i < steps.length; i++) {
      const [name, cls] = steps[i], el = sel(group, cls);
      if (!el) break;
      const okEl = await BH.waitFor(() => BH.visible(el) && el.options.length > 1, i === 0 ? 3000 : 4500);
      if (!okEl && (i > 0 || el.options.length <= 1)) break;   // লুকানো বা খালি স্তর (যেমন সিটি কর্পোরেশনে ইউনিয়ন নেই)
      levels[name] = opts(el);
      const want = v[name];
      if (!want) break;
      const nx = later(i), before = nx.map((e) => BH.sigOf(e)), prev = el.value;
      const r = await BH.setSelect(el, { text: want });
      if (!r.ok) { err = name; break; }
      if (el.value === prev) continue;   // আগে থেকেই বাছা ছিল — অপেক্ষা দরকার নেই
      // পরের স্তর (বা ওয়ার্ড) লোড হওয়া পর্যন্ত অপেক্ষা
      const loaded = () => nx.some((e, j) => BH.sigOf(e) !== before[j] && e.options.length > 1);
      if (!(await BH.waitFor(loaded, 3500)) && el.id) {   // সাড়া না পেলে পেজের jQuery দিয়ে change ছুঁড়ে আবার অপেক্ষা
        try { await new Promise((r2) => chrome.runtime.sendMessage({ type: 'jqChange', id: el.id }, () => r2())); } catch (e2) { /* ignore */ }
        await BH.waitFor(loaded, 7000);
      }
    }
    const w = wardEl(); if (w) levels.ward = opts(w);
    if (!err && v.ward && w) { const r = await BH.setSelect(w, { text: String(v.ward) }); if (!r.ok) err = 'ward'; }
    return { ok: true, levels, err };
  };

  // ফর্মে নির্বাচিত ঠিকানা পড়া ("পেজ থেকে নিন")
  geo.read = (group) => {
    const out = { ids: {} };
    const pick = (k, outKey, idKey) => {
      const el = sel(group, k);
      if (!el || !el.value || el.value === '-1') return;
      const o = el.options[el.selectedIndex];
      if (!o || el.selectedIndex <= 0) return;
      out[outKey] = o.text.trim();
      out.ids[idKey] = o.value;
    };
    pick('div', 'division', 'div');
    pick('dist', 'district', 'dist');
    pick('upazila', 'upazila', 'upazila');
    pick('union', 'union', 'union');
    // ওয়ার্ড
    const w = [sel(group, 'ward'), sel(group, 'wardCC')].find((e) => e && BH.visible(e) && e.selectedIndex > 0);
    if (w) { out.ward = BH.digits(w.options[w.selectedIndex].text.trim()); out.ids.ward = w.value; }
    const a = sel(group, 'area');
    if (a && BH.visible(a) && a.selectedIndex > 0) out.area = a.options[a.selectedIndex].text.trim();
    for (const k of Object.keys(TXT)) {
      const el = txt(group, k);
      if (el && el.value) out[k] = el.value.trim();
    }
    return out;
  };
})();
