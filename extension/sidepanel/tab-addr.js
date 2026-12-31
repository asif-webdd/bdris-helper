// ঠিকানা/গ্রাম ট্যাব (রেফারেন্স স্ক্রিনশট অনুযায়ী)
import * as S from './store.js';
import * as Imp from './importers.js';
import { newGeo, geoSync, geoFields } from './geoui.js';
import { state, h, put, toast, busy, send, F, card, footer, repList, openForm, resolveVillage, fillAddressTo, ADDR_TYPES } from './ui.js';

let _ag = { id: null, g: null };
const addrGeo = (id) => { if (_ag.id !== id || !_ag.g) _ag = { id, g: newGeo() }; return _ag.g; };

export const VILLAGE_FIELDS = [
  { k: 'villageBn', label: 'গ্রাম/পাড়া/মহল্লা (বাংলায়)' }, { k: 'villageEn', label: 'Village (English)' },
  { k: 'ward', label: 'ওয়ার্ড নং' }, { k: 'postCode', label: 'পোস্টকোড' },
  { k: 'postOfcBn', label: 'ডাকঘর (বাংলা)' }, { k: 'postOfcEn', label: 'Post Office (English)' },
  { k: 'houseBn', label: 'বাসা ও সড়ক (নাম, নম্বর) (বাংলায়)' }, { k: 'houseEn', label: 'বাসা ও সড়ক (নাম, নম্বর) (ইংরেজি)' },
  { sep: 'এলাকা (খালি রাখলে সেটিংসের ডিফল্ট এলাকা)' },
  { k: 'division', label: 'বিভাগ' }, { k: 'district', label: 'জেলা' },
  { k: 'upazila', label: 'উপজেলা/সিটি কর্পোরেশন' }, { k: 'union', label: 'পৌরসভা/ইউনিয়ন' },
];

export const subLine = (x) => [x.ward && 'ওয়ার্ড ' + x.ward, x.postOfcBn ? x.postOfcBn + (x.postCode && !/\d{4}$/.test(x.postOfcBn) ? '-' + x.postCode : '') : x.postCode, x.union].filter(Boolean).join(', ');

export function viewAddr(v) {
  const s = state.data.settings;
  const pageGroups = (state.ping && state.ping.groups) || [];
  const tg = new Set(s.targets);
  const typeBox = h('div', { class: 'types' }, ADDR_TYPES.map(([k, t]) =>
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: tg.has(k), onchange: async (e) => {
      e.target.checked ? tg.add(k) : tg.delete(k); s.targets = [...tg]; await S.save('settings', s); } }), t)));

  const q = S.norm(state.q);
  const all = state.data.villages;
  const list = all.filter((x) => !q || S.norm([x.villageBn, x.villageEn, x.union, x.ward, x.postOfcBn, x.upazila].join(' ')).includes(q));
  const keys = () => ADDR_TYPES.map(([k]) => k).filter((k) => tg.has(k));

  const rows = list.slice(0, 300).map((x) => {
    if (state.open !== x.id) {
      return h('div', { class: 'acc', onclick: () => { state.open = x.id; state.edit = JSON.parse(JSON.stringify(x)); state.render(); } },
        h('div', { class: 'ai' }, h('div', { class: 't' }, [x.villageBn, x.villageEn].filter(Boolean).join(' · ')), h('div', { class: 'm' }, subLine(x))),
        h('span', { class: 'chev' }, '▾'));
    }
    const e = state.edit; S.mergePost(e);
    geoSync(addrGeo(x.id, e), e, keys()[0] || 'birth', true);   // সাইটের ফর্ম খোলা থাকলে বিভাগ→জেলা→উপজেলা→ইউনিয়ন→ওয়ার্ড ড্রপডাউন
    return h('div', { class: 'acc open' },
      h('div', { class: 'ah', onclick: () => { state.open = null; state.render(); } }, h('div', { class: 'ai' }, h('div', { class: 't' }, [x.villageBn, x.villageEn].filter(Boolean).join(' · ')), h('div', { class: 'm' }, subLine(x))), h('span', { class: 'chev' }, '▴')),
      h('div', { class: 'ad' },
        h('div', { class: 'mu' }, 'গ্রামের বিস্তারিত: ' + (x.villageBn || x.villageEn)),
        h('div', { class: 'grid' },
          ...geoFields(addrGeo(x.id, e), e),
          F(e, 'ডাকঘর (বাংলা)', 'postOfcBn'), F(e, 'ডাকঘর (ইংরেজি)', 'postOfcEn'),
          F(e, 'গ্রাম/পাড়া/মহল্লা (বাংলায়)', 'villageBn'), F(e, 'গ্রাম/পাড়া/মহল্লা (ইংরেজি)', 'villageEn'),
          F(e, 'বাসা ও সড়ক (নাম, নম্বর) (বাংলায়)', 'houseBn'), F(e, 'বাসা ও সড়ক (নাম, নম্বর) (ইংরেজি)', 'houseEn')),
        h('button', { class: 'full', onclick: (ev) => busy(ev.target, () => fillAddressTo(keys(), resolveVillage(e))) }, '▶ সার্ভারের ফর্মে বসান'),
        h('div', { class: 'mu c' }, 'বিভাগ → জেলা → উপজেলা → ইউনিয়ন → ওয়ার্ড → ডাকঘর → গ্রাম → বাসা'),
        h('button', { class: 'sec full', onclick: (ev) => busy(ev.target, () => fillAddressTo(keys(), resolveVillage(e), { textOnly: true })) }, 'শুধু ডাকঘর, গ্রাম, বাসা বসান'),
        h('div', { class: 'row4' },
          h('button', { onclick: async () => { Object.assign(x, e); await S.save('villages', all); toast('আপডেট হয়েছে'); state.render(); } }, 'আপডেট করুন'),
          h('button', { class: 'sec', onclick: async () => { const c = Object.assign({}, e, { id: S.uid() }); all.splice(all.indexOf(x) + 1, 0, c); await S.save('villages', all); state.open = c.id; state.edit = JSON.parse(JSON.stringify(c)); state.render(); } }, 'ডুপ্লিকেট'),
          h('button', { class: 'dan', onclick: async () => { if (!confirm('মুছবেন?')) return; state.data.villages = all.filter((y) => y.id !== x.id); await S.save('villages', state.data.villages); state.open = null; state.render(); } }, 'মুছুন'),
          h('button', { class: 'sec', onclick: () => { state.open = null; state.render(); } }, 'বন্ধ'))));
  });

  put(v,
    card('সার্ভারের কোন ঠিকানায় বসাবে?', typeBox,
      null),
    h('input', { class: 'search', placeholder: 'গ্রামের নাম খুঁজুন (বাংলা/English)…', value: state.q, oninput: (e) => {
      state.q = e.target.value; clearTimeout(viewAddr.t);
      viewAddr.t = setTimeout(() => { state.render(); const i = document.querySelector('#view .search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } }),
    h('div', { class: 'mu' }, `মোট ${all.length}টি গ্রাম — নামে ক্লিক করুন`),
    rows, list.length > 300 ? h('div', { class: 'mu' }, `আরও ${list.length - 300}টি আছে, খুঁজে দেখুন`) : null,
    h('div', { class: 'row2' },
      h('button', { onclick: async () => {
        const r = await openForm('নতুন গ্রাম', VILLAGE_FIELDS, {});
        if (!r || !(r.villageBn || r.villageEn)) return;
        r.id = S.uid(); all.push(r); await S.save('villages', all); state.open = r.id; state.edit = JSON.parse(JSON.stringify(r)); state.render(); } }, '+ নতুন গ্রাম'),
      h('button', { class: 'sec', onclick: (e) => busy(e.target, grab) }, 'পেজ থেকে নিন')),
    state.report.length ? card('ফলাফল', repList(state.report)) : null,
    h('section', { class: 'card gr' },
      h('div', { class: 'ct' }, 'ফাইল থেকে গ্রামের তালিকা তৈরি'),
      h('button', { class: 'full', onclick: importFile }, '↑ ফাইল আপলোড (Excel / Word / PDF / CSV)'),
      h('div', { class: 'mu' }, 'নমুনা ফরম্যাট ডাউনলোড করুন, এডিট করুন, তারপর আপলোড দিন:'),
      h('div', { class: 'row3' },
        h('a', { class: 'btn', href: '../templates/village-template.xlsx', download: 'village-list-sample.xlsx' }, 'Excel নমুনা'),
        h('a', { class: 'btn', href: '../templates/village-template.docx', download: 'village-list-sample.docx' }, 'Word নমুনা'),
        h('a', { class: 'btn', href: '../templates/village-template.csv', download: 'village-list-sample.csv' }, 'CSV নমুনা')),
      h('div', { class: 'mu' }, 'বিভাগ/জেলা/উপজেলা/ইউনিয়ন কলাম খালি থাকলে সেটিংসের ডিফল্ট এলাকা ব্যবহার হবে।'),
      state.impMsg ? h('div', { class: 'okmsg' }, state.impMsg) : null,
      h('div', { class: 'row3' },
        h('button', { class: 'sec', onclick: () => S.download('villages-backup.json', JSON.stringify(all, null, 1)) }, 'ব্যাকআপ (JSON)'),
        h('button', { class: 'sec', onclick: () => S.download('villages.csv', Imp.toCSV(Imp.villagesToRows(all)), 'text/csv') }, 'Export CSV'),
        h('button', { class: 'dan', onclick: async () => { if (!confirm('সব গ্রাম মুছে যাবে। নিশ্চিত?')) return; state.data.villages = []; await S.save('villages', []); state.impMsg = ''; state.open = null; state.render(); } }, 'সব মুছুন'))),
    footer());
}

async function grab() {
  const keys = state.data.settings.targets;
  const key = keys.find((k) => ((state.ping && state.ping.groups) || []).length) || keys[0] || 'birth';
  const { data } = await send({ type: 'readAddress', key });
  if (!Object.keys(data).filter((k) => k !== 'ids').length) throw new Error('পেজে ঠিকানা এখনও বাছাই করা হয়নি');
  const r = await openForm('পেজ থেকে নেওয়া ঠিকানা: যাচাই করে সংরক্ষণ করুন', VILLAGE_FIELDS, data);
  if (!r) return;
  r.id = S.uid(); r.ids = data.ids;
  const m = Imp.mergeVillages(state.data.villages, [r]);
  state.data.villages = m.list; await S.save('villages', m.list);
  toast(m.added ? 'নতুন গ্রাম যোগ হয়েছে' : 'বিদ্যমান গ্রাম আপডেট হয়েছে'); state.render();
}

function importFile() {
  const inp = document.querySelector('#filePick'); inp.value = ''; inp.accept = '.xlsx,.docx,.csv,.pdf,.txt,.tsv';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const rows = await Imp.readRows(f);
      const vs = Imp.rowsToVillages(rows, state.data.settings.area);
      if (!vs.length) throw new Error('কোনো গ্রাম পাওয়া যায়নি');
      const m = Imp.mergeVillages(state.data.villages, vs);
      state.data.villages = m.list; await S.save('villages', m.list);
      state.impMsg = `ইম্পোর্ট সম্পন্ন: নতুন ${m.added}টি, আপডেট ${m.updated}টি` + (/\.pdf$/i.test(f.name) ? ' (PDF থেকে: যাচাই করে নিন)' : '');
      state.q = ''; state.open = null;
      state.render();
    } catch (e) { toast('ইম্পোর্ট ব্যর্থ: ' + e.message, 7000); }
  };
  inp.click();
}
