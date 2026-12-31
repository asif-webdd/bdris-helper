// DOM সহায়ক ফাংশন: মান বসানো, ড্রপডাউন বাছাই, অপেক্ষা
(function () {
  if (window.__BH) return;
  const BH = (window.__BH = {});
  const BN = '০১২৩৪৫৬৭৮৯';

  BH.digits = (s) => String(s ?? '').replace(/[০-৯]/g, (d) => BN.indexOf(d));
  BH.norm = (s) =>
    BH.digits(s).replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

  const STOP = new Set([
    'বিভাগ', 'জেলা', 'উপজেলা', 'ইউনিয়ন', 'পৌরসভা', 'সিটি', 'কর্পোরেশন', 'ওয়ার্ড', 'নং', 'নম্বর',
    'division', 'district', 'upazila', 'upazilla', 'union', 'paurashava', 'pourashava', 'ward', 'no',
    'city', 'corporation', 'নির্বাচন', 'করুন',
  ]);
  // নামের মূল অংশ (বিভাগ/জেলা ইত্যাদি শব্দ বাদ)
  BH.core = (s) =>
    BH.norm(s).replace(/[-.,()_\/]+/g, ' ').split(' ').filter((t) => t && !STOP.has(t)).join(' ');

  BH.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  BH.waitFor = async (fn, timeout = 8000, step = 80) => {
    const t0 = Date.now();
    for (;;) {
      let v;
      try { v = fn(); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() - t0 > timeout) return null;
      await BH.sleep(step);
    }
  };
  BH.visible = (el) => !!el && el.offsetParent !== null;

  BH.fire = (el, types) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

  function nativeSet(el, val) {
    const proto = Object.getPrototypeOf(el);
    const d = Object.getOwnPropertyDescriptor(proto, 'value');
    if (d && d.set) d.set.call(el, val); else el.value = val;
  }

  // টেক্সট/টেক্সট-এরিয়া/তারিখ ইনপুট
  BH.setText = (el, val) => {
    if (!el || val === undefined || val === null || String(val) === '') return false;
    if (el.readOnly || el.disabled) return false;
    // ব্যক্তির ইংরেজি নামের ঘর (id …NameEn) সবসময় বড় হাতের
    if (/NameEn$/.test(el.id || '') && (el.type === 'text' || el.tagName === 'TEXTAREA')) val = String(val).toUpperCase();
    // মান আগে থেকেই একই থাকলে ইভেন্ট আবার ছোঁড়া হয় না — নইলে সাইটের হ্যান্ডলার আবার চলে (যেমন জন্ম তারিখে
    // পপআপ দুইবার, আপলোড সারি মুছে যাওয়া, নির্ভরশীল ঘর রিসেট)।
    if (String(el.value) === String(val)) return true;
    el.focus && el.focus();
    nativeSet(el, String(val));
    // datepicker-এ keyup/input দিলে প্লাগইন নিজে আবার change ছোঁড়ে (পপআপ দুইবার); তাই শুধু একবার change
    BH.fire(el, el.classList && el.classList.contains('datepicker') ? ['change'] : ['input', 'keyup', 'change']);
    el.blur && el.blur();
    BH.fire(el, ['focusout']);
    return true;
  };

  // মানুষের মতো স্পেস "টাইপ" করা: কী-ইভেন্ট + আসল ইনপুট (insertText); ফোকাস ছেড়ে দেওয়া হয় না (পরের ঘরে গেলে নিজে ব্লার হয়)।
  // সাইট শুধু স্পেসের মান ছেঁটে ফেলে/মুছে দিতে পারে বলে সাধারণ setText-এর বদলে এটি ব্যবহার হয়।
  BH.typeSpaces = (el, n = 2) => {
    if (!el || el.readOnly || el.disabled) return false;
    el.focus && el.focus();
    try { el.select && el.select(); } catch (e) { /* ignore */ }
    const key = (type) => el.dispatchEvent(new KeyboardEvent(type, { key: ' ', code: 'Space', keyCode: 32, which: 32, bubbles: true, cancelable: true }));
    let first = true;
    for (let i = 0; i < n; i++) {
      key('keydown'); key('keypress');
      let ok = false;
      try { ok = document.execCommand('insertText', false, ' '); } catch (e) { /* ignore */ }
      if (!ok) { nativeSet(el, (first ? '' : el.value) + ' '); el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ' ', inputType: 'insertText' })); }
      key('keyup'); first = false;
    }
    if (!el.value || el.value.length < n) { nativeSet(el, ' '.repeat(n)); BH.fire(el, ['input', 'keyup']); }
    return el.value.length >= n;
  };

  // এক নামের মানুষ: শেষ অংশে শুধু স্পেস। বাংলা ঘরে সাইটের avro কীবোর্ড প্লাগইন কী-ইভেন্টে মান নতুন করে লেখে (ফাঁকা হয়ে যায়),
  // তাই এখানে কোনো key/input ইভেন্ট ছাড়া সরাসরি মান বসিয়ে শুধু change/blur জানানো হয়। "পরবর্তী" চাপার ঠিক আগেও আবার নিশ্চিত করা হয় (keepSpaces)।
  BH.setSpaces = (el, n = 2) => {
    if (!el || el.readOnly || el.disabled) return false;
    nativeSet(el, ' '.repeat(n));
    BH.fire(el, ['change']); BH.fire(el, ['focusout']);
    return el.value.length >= n;
  };
  const keep = (BH._keepSpaces = BH._keepSpaces || new Set());
  BH.keepSpaces = (ids) => {
    ids.forEach((i) => keep.add(i));
    if (BH._keepHook) return;
    BH._keepHook = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest || !e.target.closest('.personIntroductionPageNextButton')) return;
      for (const i of keep) { const el = document.getElementById(i); if (el && (el.value || '').length < 2) BH.setSpaces(el, 2); }
    }, true);
  };

  BH.sigOf = (sel) => (sel ? [...sel.options].map((o) => o.value).join('|') : '');

  BH.findOption = (sel, spec) => {
    if (!sel || spec == null) return null;
    const opts = [...sel.options];
    const sid = typeof spec === 'object' && spec.id != null && spec.id !== '' ? String(spec.id) : null;
    const text = typeof spec === 'object' ? spec.text : String(spec);
    if (sid) {
      const o = opts.find((o) => o.value === sid);
      if (o) return o;
    }
    if (text == null || text === '') return null;
    const n = BH.norm(text), c = BH.core(text);
    let o = opts.find((o) => BH.norm(o.text) === n);
    if (o) return o;
    if (!c) return null;
    o = opts.find((o) => BH.core(o.text) === c);
    if (o) return o;
    if (/^\d+$/.test(c)) return null; // ওয়ার্ড নম্বর শুধু সমান হলেই
    const cand = opts.filter((o) => {
      const k = BH.core(o.text);
      return k && (k.includes(c) || c.includes(k));
    });
    if (!cand.length) return null;
    cand.sort((a, b) => Math.abs(BH.core(a.text).length - c.length) - Math.abs(BH.core(b.text).length - c.length));
    return cand[0];
  };

  // ড্রপডাউন বাছাই। nextSel দিলে নিচের ড্রপডাউন লোড হওয়া পর্যন্ত অপেক্ষা করে।
  BH.setSelect = async (sel, spec, { nextSel = null, timeout = 8000 } = {}) => {
    if (!sel) return { ok: false, msg: 'ড্রপডাউন পাওয়া যায়নি' };
    const o = await BH.waitFor(() => BH.findOption(sel, spec), timeout);
    if (!o) return { ok: false, msg: 'অপশন পাওয়া যায়নি' };
    const before = nextSel ? BH.sigOf(nextSel) : null;
    if (sel.value !== o.value) {
      sel.value = o.value;
      BH.fire(sel, ['input', 'change']);
      if (nextSel) {
        const loaded = () => BH.sigOf(nextSel) !== before && nextSel.options.length > 1;
        if (!(await BH.waitFor(loaded, 3500)) && sel.id) {   // সাড়া না পেলে পেজের jQuery দিয়ে change
          try { await new Promise((r) => chrome.runtime.sendMessage({ type: 'jqChange', id: sel.id }, () => r())); } catch (e) { /* ignore */ }
          await BH.waitFor(loaded, 7000);
        }
      }
    }
    return { ok: true, text: o.text.trim() };
  };

  BH.setRadio = (el) => {
    if (!el) return false;
    if (!el.checked) el.click();
    return true;
  };

  BH.label = (el) => {
    if (!el) return '';
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) return l.textContent.replace(/\s+/g, ' ').trim();
    }
    const g = el.closest('.form-group, .row, td');
    const l = g && g.querySelector('label');
    return l ? l.textContent.replace(/\s+/g, ' ').trim() : '';
  };
})();
