const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.setContent(`<form class="multi-step-form">
  <fieldset id="s2" class="active"><label class="required-field" for="a">A</label><input id="a"><button class="next-btn" type="button">পরবর্তী</button></fieldset>
  <fieldset id="s3"><label class="required-field" for="b">B</label><input id="b"><button class="prev-btn" type="button">প</button><button class="next-btn" type="button">পরবর্তী</button></fieldset>
  <fieldset id="s4"><input id="birthPlaceX"><input type=checkbox id="copyBirthPlaceToPermAddr"><button class="next-btn" type="button">পরবর্তী</button></fieldset>
  <fieldset id="s5"><input type="file"><button class="next-btn" type="button">পরবর্তী</button></fieldset></form>
  <script>document.querySelectorAll('.next-btn').forEach(b=>b.onclick=()=>{const f=b.closest('fieldset');const i=f.querySelector('input[id]');if(i&&i.id.length==1&&!i.value)return;f.classList.remove('active');f.nextElementSibling.classList.add('active')})</script>`);
  await p.evaluate(() => { window.chrome = { storage: { local: { get: async () => ({ settings: {} }) } }, runtime: { onMessage: { addListener() {} } } }; window.__BH = { setText() {}, guard: null, birth: {}, corr: {}, death: {}, extra: {}, geo: {} }; });
  const src = fs.readFileSync('/home/claude/bdris-helper/content/main.js', 'utf8');
  await p.evaluate(src);
  const act = () => p.evaluate(() => document.querySelector('fieldset.active').id);
  await p.fill('#a', 'x'); console.log('go', await p.evaluate(() => __BH.autoNext()), await act());   // s2->s3, stops (b empty)
  await p.fill('#b', 'y'); console.log('go', await p.evaluate(() => __BH.autoNext()), await act());   // ->s4->s5 stops (file)
  await p.evaluate(() => { document.querySelector('fieldset.active').classList.remove('active'); document.getElementById('s4').classList.add('active'); document.getElementById('copyBirthPlaceToPermAddr').checked = true; });
  console.log('same', await p.evaluate(() => __BH.autoNext()), await act());   // blocked
  await b.close();
})();
