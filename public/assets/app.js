'use strict';
const {h,ic,bn,money,date,dt,api,toast,themeBtn,modal,copy,badge,METH}=BH;
const app=document.getElementById('app');
let PUB=null,ME=null;
const route=()=>location.hash.replace(/^#\/?/,'')||'';
const go=(r)=>{location.hash='#/'+r};

async function boot(){
  try{PUB=await api('/api/public')}catch(e){app.replaceChildren(h('div',{class:'wrap',style:'padding:60px 0'},h('div',{class:'err'},e.message)));return}
  try{ME=(await api('/api/me')).user}catch(e){ME=null}
  render();
}
window.addEventListener('hashchange',render);

function nav(){
  const links=h('div',{class:'links'});
  const a=(t,r,fn)=>h('a',{href:'#/'+r,onclick:()=>{links.classList.remove('open');fn&&fn()}},t);
  const scroll=(id)=>()=>setTimeout(()=>{const e=document.getElementById(id);e&&e.scrollIntoView({behavior:'smooth'})},50);
  links.append(a('প্যাকেজ','',scroll('packages')),a('রিচার্জ','',scroll('recharge')),a('প্রশ্নোত্তর','',scroll('faq')));
  if(ME)links.append(h('a',{class:'nic',href:'#/account',title:'আমার অ্যাকাউন্ট','aria-label':'আমার অ্যাকাউন্ট',onclick:()=>links.classList.remove('open')},ic('user')),h('a',{class:'nic',href:'#',title:'লগআউট','aria-label':'লগআউট',onclick:async(e)=>{e.preventDefault();await api('/api/auth/logout',{method:'POST',body:{}});ME=null;go('');render()}},ic('out')));
  else links.append(a('লগইন','login'),h('a',{class:'btn pri sm',href:'#/register',onclick:()=>links.classList.remove('open')},'রেজিস্ট্রেশন'));
  return h('div',{class:'nav'},h('div',{class:'wrap'},h('a',{class:'brand',href:'#/'},h('img',{src:'/assets/logo.png',alt:''}),'BDRIS Helper'),h('span',{class:'sp'}),links,themeBtn(),h('button',{class:'btn ghost icon-btn burger','aria-label':'মেনু',onclick:()=>links.classList.toggle('open')},ic('menu'))));
}
function footer(){return h('footer',null,h('div',{class:'wrap'},'BDRIS Helper একটি স্বাধীন সহায়ক টুল — সরকারি কোনো দপ্তরের সাথে সম্পর্কিত নয়। ক্যাপচা/ওটিপি ব্যবহারকারী নিজে দেন।',h('br'),'সাপোর্ট (হোয়াটসঅ্যাপ): ',h('a',{href:'https://wa.me/88'+String(PUB.wa||'').replace(/\D/g,''),target:'_blank',rel:'noopener'},bn(PUB.wa||''))))}

function render(){
  const r=route();let body;
  if(r==='login'||r==='register')body=ME?(go('account'),null):authView(r);
  else if(r==='account')body=ME?accountView():(go('login'),null);
  else body=homeView();
  if(!body)return;
  app.replaceChildren(PUB.site.announcement?h('div',{class:'ann'},PUB.site.announcement):'',nav(),body,footer());
  if(r==='')window.scrollTo(0,0);
}

function homeView(){
  const s=PUB.site,rc=PUB.rc;
  const step=(n,t,d)=>h('div',{class:'card'},h('div',{class:'badge'},bn(n)),h('h3',{style:'margin:8px 0 4px;font-size:17px'},t),h('div',{class:'muted small'},d));
  return h('main',null,
    h('div',{class:'hero'},h('div',{class:'wrap hero-grid'},
      h('div',{class:'hero-t'},h('h1',null,s.heroTitle+' ',h('span',null,s.heroAccent)),h('p',null,s.heroSub),h('div',{class:'row'},ME?h('a',{class:'btn pri',href:'#/account'},'আমার অ্যাকাউন্ট'):h('a',{class:'btn pri',href:'#packages',onclick:(e)=>{e.preventDefault();document.getElementById('packages')?.scrollIntoView({behavior:'smooth'})}},'প্যাকেজ'),ME?'':h('a',{class:'btn',href:'#recharge',onclick:(e)=>{e.preventDefault();document.getElementById('recharge')?.scrollIntoView({behavior:'smooth'})}},'রিচার্জ'))),
      heroArt())),
    h('section',{class:'s'},h('div',{class:'wrap'},h('div',{class:'grid g3'},step(1,'রেজিস্ট্রেশন','ইমেইল ও মোবাইল নম্বর দিয়ে অ্যাকাউন্ট খুলুন।'),step(2,'প্যাকেজ বা রিচার্জ','বিকাশ/নগদ/রকেট/ব্যাংকে পেমেন্ট করে ট্রানজেকশন আইডি দিন।'),step(3,'এক্সটেনশন লগইন','অনুমোদনের পর ইমেইল ও এসএমএসে এক্সটেনশনের ইউজারনেম-পাসওয়ার্ড পাবেন।')))),
    h('section',{class:'s',id:'packages'},h('div',{class:'wrap'},h('h2',null,'প্যাকেজ'),h('p',{class:'sub'},'প্যাকেজের মেয়াদে ফর্ম সাবমিটে আলাদা চার্জ নেই।'),
      h('div',{class:'grid g3'},PUB.packages.map(p=>h('div',{class:'card pkg'+(p.popular?' pop':'')},p.popular?h('span',{class:'tag'},'জনপ্রিয়'):'',h('h3',null,p.name),h('div',{class:'price'},money(p.price)),h('div',{class:'muted small'},bn(p.days)+' দিন মেয়াদ'),h('ul',null,p.features.map(f=>h('li',null,ic('check'),h('span',null,f)))),h('button',{class:'btn pri',onclick:()=>buy(p)},'কিনুন')))))),
    h('section',{class:'s',id:'recharge'},h('div',{class:'wrap'},h('h2',null,'রিচার্জ সিস্টেম'),h('p',{class:'sub'},'প্যাকেজ ছাড়াই ব্যবহার করুন — যত সাবমিট, তত খরচ।'),
      h('div',{class:'card',style:'max-width:720px;margin:auto'},h('div',{class:'grid g3',style:'margin-bottom:12px'},
        h('div',null,h('div',{class:'stat'},money(rc.min)),h('div',{class:'muted small'},'ন্যূনতম রিচার্জ')),h('div',null,h('div',{class:'stat'},money(rc.fee)),h('div',{class:'muted small'},'প্রতি ফর্ম সাবমিটে')),h('div',null,h('div',{class:'stat'},bn(rc.days)+' দিন'),h('div',{class:'muted small'},rc.stack?'প্রতি রিচার্জে মেয়াদ (আগের মেয়াদের সাথে যোগ হয়)':'প্রতি রিচার্জে মেয়াদ'))),
        h('div',{class:'muted small',style:'margin-bottom:10px'},'উদাহরণ: ১০ দিন বাকি থাকলে রিচার্জের পর '+bn(10+rc.days)+' দিন। রিচার্জের জন্য আগে রেজিস্ট্রেশন করতে হবে।'),
        h('button',{class:'btn pri',onclick:()=>ME?recharge():go('register')},ME?'রিচার্জ করুন':'রেজিস্ট্রেশন করে রিচার্জ')))),
    h('section',{class:'s faq',id:'faq'},h('div',{class:'wrap',style:'max-width:760px'},h('h2',{style:'margin-bottom:18px;text-align:center'},'প্রশ্নোত্তর'),PUB.site.faq.map(f=>h('details',null,h('summary',null,f.q),h('p',null,f.a)))))
  );
}

function heroArt(){
  const rows=[['নাম (বাংলা)','w70'],['পিতার নাম','w55'],['মাতার নাম','w62'],['জন্ম তারিখ','w40'],['ঠিকানা','w80']];
  const steps=h('div',{class:'ha-steps'},[1,2,3,4].map(n=>h('i',{style:'--i:'+n})));
  return h('div',{class:'hero-a','aria-hidden':'true'},
    h('div',{class:'ha-glow'}),
    h('div',{class:'ha-win'},
      h('div',{class:'ha-bar'},h('i'),h('i'),h('i'),h('span',null,'bdris — আবেদন ফর্ম')),
      h('div',{class:'ha-body'},steps,
        rows.map((r,i)=>h('div',{class:'ha-row',style:'--d:'+(i*0.7)+'s'},h('span',null,r[0]),h('b',{class:r[1]}),h('em',null,ic('check')))),
        h('div',{class:'ha-btns'},h('span',{class:'ha-btn'},'পূর্ববর্তী'),h('span',{class:'ha-btn on'},'পরবর্তী')))),
    h('div',{class:'ha-chip c1'},ic('shield'),'ডেটা আপনার ব্রাউজারেই'),
    h('div',{class:'ha-chip c2'},ic('bolt'),'মিনিটে ফর্ম পূরণ'),
    h('div',{class:'ha-chip c3'},ic('check'),'ক্যাপচা/ওটিপি আপনার হাতে'));
}

// তথ্য-সারাংশ PDF: ব্রাউজারের প্রিন্ট → "PDF হিসেবে সংরক্ষণ"। সরকারি সনদের নকশা নয়; স্পষ্টভাবে "তথ্য সারাংশ" লেখা।
function printPerson(v){
  const T=(x)=>String(x||'').trim()||'—';
  const pair=(l,le,bn,en)=>h('tr',null,h('th',null,l),h('td',null,T(v[bn])),h('th',{class:'en'},le),h('td',{class:'en'},T(v[en])));
  const pairIf=(l,le,bn,en)=>(T(v[bn])==='—'&&T(v[en])==='—')?'':pair(l,le,bn,en);
  const one=(l,le,k)=>T(v[k])==='—'?'':h('tr',null,h('th',null,l),h('td',{colspan:3},T(v[k])));
  document.getElementById('printSheet')?.remove();
  const sh=h('div',{id:'printSheet'},
    h('div',{class:'ps-h'},h('div',{class:'ps-sp'}),h('div',{class:'ps-ti'},h('small',null,'OFFICE OF THE REGISTRAR GENERAL, BIRTH AND DEATH REGISTRATION
LOCAL GOVERNMENT DIVISION'),h('b',null,'BIRTH REGISTRATION RECORD VERIFICATION')),(()=>{const q=h('div',{class:'ps-qr'});q.innerHTML=window.BHQR.svg('https://bdrishelper.com',84);return q})()),
    h('div',{class:'ps-meta'},h('div',null,h('small',null,'জন্ম নিবন্ধন নম্বর'),h('b',null,T(v.brn))),h('div',{class:'r'},h('small',null,'জন্ম তারিখ'),h('b',null,T(v.dob)))),
    h('table',{class:'ps-t'},h('thead',null,h('tr',null,h('th',{colspan:2},'বাংলা'),h('th',{colspan:2,class:'en'},'English'))),
      h('tbody',null,pair('নিবন্ধিত ব্যক্তির নাম','Person Name','nameBn','nameEn'),pair('মাতার নাম',"Mother's Name",'motherNameBn','motherNameEn'),pairIf('মাতার জাতীয়তা',"Mother's Nationality",'motherNatBn','motherNatEn'),pair('পিতার নাম',"Father's Name",'fatherNameBn','fatherNameEn'),pairIf('পিতার জাতীয়তা',"Father's Nationality",'fatherNatBn','fatherNatEn'),
        one('লিঙ্গ / Gender','','sex'),one('নিবন্ধনের তারিখ / Registration Date','','regDate'),one('ইস্যুর তারিখ / Issuance Date','','issueDate'),one('নিবন্ধন অফিস / Registration Office','','office'),one('অফিসের ঠিকানা / Office Address','','officeAddress'),one('মোবাইল / Mobile','','phone'),one('ইমেইল / Email','','email'))),
    h('div',{class:'ps-f'},'NB: This record is retrieved from Birth and Death Registration Database.'));
  document.body.appendChild(sh);
  const clean=()=>{sh.remove();window.removeEventListener('afterprint',clean)};window.addEventListener('afterprint',clean);
  setTimeout(()=>window.print(),80);
}

// ── সংশোধনী তথ্য অনুসন্ধান (শুধু যোগ্য প্যাকেজধারী) ──
function lookupCard(L){
  const card=h('div',{class:'card',style:'margin-top:14px;border:1.5px solid var(--pri)'});
  const title=h('h3',{style:'font-size:16px;margin-bottom:4px'},'সংশোধনী তথ্য অনুসন্ধান');
  if(!L||!L.allowed){
    const why=L&&L.why,pk=PUB.packages.find(p=>p.lookup);
    const msg=why==='off'?'এই সুবিধা সাময়িকভাবে বন্ধ আছে।':why==='denied'||why==='blocked'?'এই সুবিধা আপনার অ্যাকাউন্টে বন্ধ আছে — প্রয়োজনে যোগাযোগ করুন।':'এই সুবিধা পেতে অ্যাকাউন্টে কমপক্ষে ৳'+((L&&L.min)||1)+' রিচার্জ (মেয়াদসহ) থাকতে হবে। রিচার্জ করলে জন্ম নিবন্ধন নম্বর ও জন্ম তারিখ দিয়ে ব্যক্তির বর্তমান তথ্য এখানেই দেখতে পারবেন।';
    card.append(title,h('div',{class:'lock'},ic('lock'),h('div',null,h('div',{class:'muted small'},msg),why==='need_recharge'?h('div',{style:'margin-top:10px'},h('a',{class:'btn pri sm',href:'#recharge'},'রিচার্জ করুন')):'')));
    return card;
  }
  const msg=h('div'),res=h('div');
  const brn=h('input',{inputmode:'numeric',maxlength:17,placeholder:'১৭ সংখ্যার নম্বর',autocomplete:'off'}),dob=h('input',{inputmode:'numeric',placeholder:'DD/MM/YYYY',maxlength:10,autocomplete:'off'});
  dob.oninput=()=>{let v=dob.value.replace(/\D/g,'').slice(0,8);if(v.length>4)v=v.slice(0,2)+'/'+v.slice(2,4)+'/'+v.slice(4);else if(v.length>2)v=v.slice(0,2)+'/'+v.slice(2);dob.value=v};
  brn.oninput=()=>{brn.value=brn.value.replace(/\D/g,'').slice(0,17)};
  let sid='';
  const capImg=h('div',{class:'capimg-box'},h('span',{class:'muted small'},'ক্যাপচা আসছে…'));
  const capIn=h('input',{placeholder:'ছবিতে যা দেখছেন লিখুন',autocomplete:'off',autocapitalize:'off'});
  const loadBtn=h('button',{class:'btn pri',type:'submit'},ic('download'),'Load Data');
  const say=(t,c)=>msg.replaceChildren(t?h('div',{class:c||'err'},t):'');
  async function getCaptcha(){
    sid='';capIn.value='';capImg.replaceChildren(h('span',{class:'muted small'},'ক্যাপচা আসছে…'));
    try{const r=await api('/api/lookup/start',{method:'POST',body:{}});sid=r.sid;capImg.replaceChildren(h('img',{src:r.captcha,alt:'captcha'}))}
    catch(er){capImg.replaceChildren(h('span',{class:'muted small'},'ক্যাপচা আনা যায়নি'));say(er.message)}
  }
  const form=h('form',{novalidate:true,onsubmit:async(e)=>{e.preventDefault();say('');
    if(!/^\d{17}$/.test(brn.value))return say('জন্ম নিবন্ধন নম্বর ১৭ সংখ্যার হতে হবে');
    if(!/^\d{2}\/\d{2}\/\d{4}$/.test(dob.value))return say('জন্ম তারিখ DD/MM/YYYY আকারে দিন');
    if(!capIn.value.trim())return say('ছবির ক্যাপচা নিজে লিখুন');
    if(!sid)await getCaptcha();if(!sid)return;
    loadBtn.disabled=true;
    try{const d=await api('/api/lookup/search',{method:'POST',body:{sid,ubrn:brn.value,dob:dob.value,captcha:capIn.value}});sid='';showPerson(d.person)}
    catch(er){say(er.message);if(er.status!==400)getCaptcha()}
    loadBtn.disabled=false}},
    h('div',{class:'grid g2'},h('label',{class:'f'},'জন্ম নিবন্ধন নম্বর (BRN)',brn),h('label',{class:'f'},'জন্ম তারিখ (DOB)',dob)),
    h('div',{class:'caprow'},h('div',null,h('div',{class:'row',style:'margin-bottom:6px'},h('span',{class:'muted small',style:'font-weight:600'},'সিকিউরিটি ক্যাপচা'),h('span',{class:'sp'}),h('button',{type:'button',class:'btn ghost sm',onclick:getCaptcha},ic('refresh'),'রিলোড')),capImg),
      h('label',{class:'f capin'},'ক্যাপচা টেক্সট (নিজে লিখুন)',capIn),loadBtn));
  function showPerson(p){
    const v={nameBn:p.nameBn,nameEn:p.nameEn,fatherNameBn:p.fatherNameBn,fatherNameEn:p.fatherNameEn,motherNameBn:p.motherNameBn,motherNameEn:p.motherNameEn,brn:p.brn||brn.value,dob:p.dob||dob.value,office:p.officeBn||p.officeEn,officeAddress:p.officeAddressBn||p.officeAddressEn,phone:p.phone,email:p.email,sex:'',regDate:'',issueDate:'',fatherNatBn:'বাংলাদেশী',fatherNatEn:'Bangladeshi',motherNatBn:'বাংলাদেশী',motherNatEn:'Bangladeshi',birthPlaceBn:'',birthPlaceEn:'',permAddrBn:'',permAddrEn:'',extra:(p.extra||[]).map(x=>({k:x[0],v:x[1]}))};
    const fld=(l,k)=>h('label',{class:'f'},l,h('div',{class:'cp'},h('input',{value:v[k]||'',oninput:(e)=>{v[k]=e.target.value}}),h('button',{type:'button',class:'btn ghost sm icon-btn','aria-label':'কপি',onclick:()=>copy(v[k]||'')},ic('copy'))));
    const fldE=(l,k,ph)=>h('label',{class:'f'},l,h('input',{value:v[k]||'',placeholder:ph||'',oninput:(e)=>{v[k]=e.target.value}}));
    const sec=(t,...f)=>h('div',{class:'psec'},h('div',{class:'psec-t'},t),h('div',{class:'grid g2'},f));
    res.replaceChildren(h('form',{class:'person',onsubmit:(e)=>e.preventDefault()},
      h('div',{class:'phead'},h('b',{class:'mono'},v.brn),h('span',{class:'badge ok'},'তথ্য পাওয়া গেছে'),h('span',{class:'sp'}),h('button',{class:'btn ghost sm',type:'button',onclick:()=>{res.replaceChildren();brn.value='';dob.value='';say('');getCaptcha()}},ic('refresh'),'নতুন সার্চ'),h('button',{class:'btn pri sm',type:'button',onclick:()=>printPerson(v)},ic('download'),'PDF ডাউনলোড')),
      h('div',{class:'muted small'},'ঘরগুলো এডিট করা যায়; PDF-এ এডিট করা তথ্যই যাবে।'),
      sec('নিবন্ধন ও অফিস',fld('নিবন্ধন অফিস','office'),fld('অফিসের ঠিকানা','officeAddress'),fld('জন্ম নিবন্ধন নম্বর','brn'),fld('জন্ম তারিখ','dob')),
      sec('ব্যক্তিগত তথ্য',fld('নাম (বাংলা)','nameBn'),fld('নাম (ইংরেজি)','nameEn')),
      sec('পিতা-মাতার তথ্য',fld('পিতার নাম (বাংলা)','fatherNameBn'),fld('পিতার নাম (ইংরেজি)','fatherNameEn'),fld('মাতার নাম (বাংলা)','motherNameBn'),fld('মাতার নাম (ইংরেজি)','motherNameEn')),
      sec('জাতীয়তা (ঐচ্ছিক — নিজে লিখুন)',fldE('পিতার জাতীয়তা (বাংলা)','fatherNatBn','যেমন: বাংলাদেশী'),fldE('পিতার জাতীয়তা (ইংরেজি)','fatherNatEn','e.g. Bangladeshi'),fldE('মাতার জাতীয়তা (বাংলা)','motherNatBn','যেমন: বাংলাদেশী'),fldE('মাতার জাতীয়তা (ইংরেজি)','motherNatEn','e.g. Bangladeshi')),
      h('div',{class:'psec'},h('div',{class:'psec-t'},'লিঙ্গ ও তারিখ (ঐচ্ছিক — জানা থাকলে নিজে দিন)'),h('div',{class:'row3'},h('label',{class:'f'},'লিঙ্গ',h('select',{onchange:(e)=>{v.sex=e.target.value}},[['','নির্বাচন করুন'],['পুরুষ','পুরুষ'],['মহিলা','মহিলা'],['অন্যান্য','অন্যান্য']].map(o=>h('option',{value:o[0]},o[1])))),fldE('নিবন্ধনের তারিখ (DD/MM/YYYY)','regDate','DD/MM/YYYY'),fldE('ইস্যুর তারিখ (DD/MM/YYYY)','issueDate','DD/MM/YYYY'))),
      v.extra.length?h('div',{class:'psec'},h('div',{class:'psec-t'},'সাইট থেকে পাওয়া অন্যান্য ফিল্ড'),h('div',{class:'grid g2'},v.extra.map(x=>h('label',{class:'f'},x.k,h('input',{value:x.v,oninput:(e)=>{x.v=e.target.value}}))))):'',
      (v.phone||v.email)?sec('যোগাযোগ',v.phone?fld('মোবাইল','phone'):'',v.email?fld('ইমেইল','email'):''):''));
  }
  card.append(title,h('div',{class:'muted small',style:'margin-bottom:12px'},'সরকারি সাইটের ক্যাপচা ছবি এখানে নিজে থেকেই আসে; আপনি নিজে টাইপ করবেন। ব্যক্তির তথ্য আমরা সংরক্ষণ করি না।'),form,h('div',{style:'margin-top:12px'},msg,res));
  getCaptcha();
  return card;
}

function authView(mode){
  const reg=mode==='register';const msg=h('div'),f=(l,n,t,ex)=>h('label',{class:'f'},l,h('input',Object.assign({name:n,type:t||'text',required:true},ex||{})));
  const form=h('form',{novalidate:true,onsubmit:async(e)=>{e.preventDefault();msg.replaceChildren();const d=Object.fromEntries(new FormData(form));const b=form.querySelector('button[type=submit]');b.disabled=true;
    try{const r=await api(reg?'/api/auth/register':'/api/auth/login',{body:d});ME=r.user;go('account')}catch(er){msg.replaceChildren(h('div',{class:'err'},er.message));b.disabled=false}}},
    msg,reg?f('আপনার নাম','name','text',{autocomplete:'name'}):'',f(reg?'ইমেইল':'ইমেইল বা মোবাইল','email',reg?'email':'text',{autocomplete:'username'}),reg?f('মোবাইল নম্বর','phone','tel',{placeholder:'01XXXXXXXXX',autocomplete:'tel'}):'',f('পাসওয়ার্ড','password','password',{autocomplete:reg?'new-password':'current-password',minlength:6}),
    h('button',{class:'btn pri',type:'submit',style:'width:100%'},reg?'রেজিস্ট্রেশন':'লগইন'));
  return h('main',null,h('div',{class:'wrap'},h('div',{class:'card auth'},h('h2',null,reg?'নতুন অ্যাকাউন্ট':'লগইন'),form,h('p',{class:'muted small',style:'margin:14px 0 0;text-align:center'},reg?'আগেই অ্যাকাউন্ট আছে? ':'নতুন? ',h('a',{href:'#/'+(reg?'login':'register')},reg?'লগইন করুন':'রেজিস্ট্রেশন করুন')))));
}

function buy(p){if(!ME){toast('আগে রেজিস্ট্রেশন/লগইন করুন');return go('register')}payModal({kind:'package',pkg:p,amount:p.price,title:p.name+' প্যাকেজ — '+money(p.price)})}
function recharge(){payModal({kind:'recharge',title:'ওয়ালেট রিচার্জ'})}
function payModal(o){
  const rc=PUB.rc;let method='bkash',amount=o.amount||rc.min;
  modal(o.title,(close)=>{
    const info=h('div',{class:'box'}),msg=h('div');
    const draw=()=>{const p=PUB.pay,b=PUB.bank;info.replaceChildren(...(method==='bank'?[h('b',null,'ব্যাংক ট্রান্সফার'),h('div',null,b.bank+' — '+b.branch),h('div',null,'নাম: '+b.accName),h('div',{class:'mono'},'অ্যাকাউন্ট: '+b.accNo+(b.routing?' | রাউটিং: '+b.routing:''))]:[h('b',null,METH[method]+' '+(p[method].type||'')),h('div',{class:'mono'},p[method].number+' ',h('button',{type:'button',class:'btn sm ghost',onclick:()=>copy(p[method].number)},ic('copy')))]),h('div',{class:'muted small',style:'margin-top:6px'},'এই নম্বরে ঠিক '+money(amount)+' পাঠিয়ে নিচে ট্রানজেকশন আইডি দিন।'))};
    const pm=h('div',{class:'pm'},Object.keys(METH).map(k=>h('button',{type:'button',class:k===method?'on':'',onclick:(e)=>{method=k;pm.querySelectorAll('button').forEach(x=>x.classList.remove('on'));e.currentTarget.classList.add('on');draw()}},METH[k])));
    const amt=h('input',{name:'amount',type:'number',inputmode:'numeric',min:rc.min,value:amount,oninput:(e)=>{amount=Number(e.target.value)||0;draw()}});
    const rcBox=o.kind==='recharge'?h('div',null,h('label',{class:'f'},'রিচার্জের পরিমাণ (ন্যূনতম '+money(rc.min)+')',amt),h('div',{class:'quick'},rc.quick.map(q=>h('button',{type:'button',class:'chip',onclick:()=>{amt.value=q;amount=q;draw()}},money(q)))),h('div',{class:'muted small',style:'margin-bottom:12px'},'অনুমোদনে '+bn(rc.days)+' দিন মেয়াদ যোগ হবে; প্রতি সাবমিটে '+money(rc.fee)+' কাটবে।')):'';
    const trx=h('input',{name:'trx',required:true,placeholder:'যেমন 9AB3XYZ1',autocapitalize:'characters'}),snd=h('input',{name:'sender',required:true,placeholder:'যে নম্বর/অ্যাকাউন্ট থেকে পাঠিয়েছেন',inputmode:'tel'});
    draw();
    const sub=h('button',{class:'btn pri',type:'submit',style:'width:100%'},'অনুরোধ পাঠান');
    return h('form',{novalidate:true,onsubmit:async(e)=>{e.preventDefault();msg.replaceChildren();sub.disabled=true;
      try{const r=await api('/api/orders',{body:{kind:o.kind,pkgId:o.pkg&&o.pkg.id,amount,method,trx:trx.value,sender:snd.value}});close();toast('অনুরোধ জমা হয়েছে — '+r.order.no);go('account');render();ME=(await api('/api/me')).user}catch(er){msg.replaceChildren(h('div',{class:'err'},er.message));sub.disabled=false}}},
      msg,h('div',{class:'muted small',style:'margin-bottom:6px'},'পেমেন্ট মেথড'),pm,rcBox,info,h('label',{class:'f'},'ট্রানজেকশন আইডি (TrxID)',trx),h('label',{class:'f'},'প্রেরকের নম্বর/অ্যাকাউন্ট',snd),sub,h('p',{class:'muted small',style:'margin:10px 0 0'},'অ্যাডমিন যাচাই করে অনুমোদন করলে ইমেইল ও এসএমএসে জানানো হবে।'));
  });
}

function accountView(){
  const box=h('main',null,h('div',{class:'wrap',style:'padding:24px 18px'},h('div',{class:'muted'},'লোড হচ্ছে…')));
  api('/api/me').then(d=>{ME=d.user;const u=d.user;const wrap=box.firstChild;wrap.replaceChildren(
    h('div',{class:'row',style:'margin-bottom:16px'},h('h2',{class:'sp'},'আমার অ্যাকাউন্ট'),h('button',{class:'btn pri',onclick:recharge},ic('plus'),'রিচার্জ'),h('button',{class:'btn',onclick:()=>go('')},ic('box'),'প্যাকেজ')),
    h('div',{class:'grid g3'},
      h('div',{class:'card'},h('div',{class:'muted small'},'ওয়ালেট ব্যালেন্স'),h('div',{class:'stat'},money(u.balance)),h('div',{class:'muted small'},u.balance?'মেয়াদ: '+(u.daysLeft?bn(u.daysLeft)+' দিন বাকি ('+date(u.expiresAt)+' পর্যন্ত)':'শেষ'):'—'),h('div',{class:'muted small'},'প্রায় '+bn(u.submits)+'টি সাবমিট')),
      h('div',{class:'card'},h('div',{class:'muted small'},'প্যাকেজ'),h('div',{class:'stat'},u.pkgActive?u.pkgName:'নেই'),h('div',{class:'muted small'},u.pkgActive?bn(u.pkgDaysLeft)+' দিন বাকি ('+date(u.pkgExpiresAt)+' পর্যন্ত)':'—')),
      h('div',{class:'card'},h('div',{class:'muted small'},'এক্সটেনশন এক্সেস'),h('div',null,u.blocked?badge('rejected'):h('span',{class:'badge '+(u.active?'ok':'warn')},u.active?(u.mode==='package'?'চালু (প্যাকেজ)':'চালু (ওয়ালেট)'):(u.hasAccess?u.reason:'অনুমোদনের অপেক্ষায়'))),h('div',{class:'muted small',style:'margin-top:6px'},u.hasAccess?'':'প্রথম অনুমোদিত অর্ডারের পর ইউজারনেম-পাসওয়ার্ড তৈরি হবে।'))),
    lookupCard(d.lookup),
    d.access?h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'এক্সটেনশন লগইন তথ্য'),h('dl',{class:'kv'},h('dt',null,'ইউজারনেম'),h('dd',{class:'mono'},d.access.username+' ',h('button',{class:'btn sm ghost',onclick:()=>copy(d.access.username)},ic('copy'))),h('dt',null,'পাসওয়ার্ড'),h('dd',{class:'mono'},d.access.password+' ',h('button',{class:'btn sm ghost',onclick:()=>copy(d.access.password)},ic('copy')))),h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn sm',onclick:async()=>{if(!confirm('নতুন পাসওয়ার্ড তৈরি হবে; এক্সটেনশন থেকে লগআউট হয়ে যাবে। চালিয়ে যাবেন?'))return;try{await api('/api/me/ext-reset',{body:{}});toast('নতুন পাসওয়ার্ড তৈরি হয়েছে');render()}catch(e){toast(e.message)}}},ic('key'),'পাসওয়ার্ড রিসেট'))):'',
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'প্রোফাইল'),h('dl',{class:'kv'},h('dt',null,'নাম'),h('dd',null,u.name),h('dt',null,'ইমেইল'),h('dd',null,u.email),h('dt',null,'মোবাইল'),h('dd',null,u.phone)),h('div',{style:'margin-top:10px'},h('button',{class:'btn sm',onclick:pwModal},'ওয়েবসাইট পাসওয়ার্ড বদলান'))),
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'আমার অর্ডার'),d.orders.length?h('div',{class:'tbl-w'},h('table',{class:'tbl'},h('thead',null,h('tr',null,['অর্ডার','ধরন','পরিমাণ','মেথড','তারিখ','অবস্থা'].map(x=>h('th',null,x)))),h('tbody',null,d.orders.map(o=>h('tr',null,h('td',{class:'mono'},o.no),h('td',null,o.kind==='package'?'প্যাকেজ: '+o.pkg.name:'রিচার্জ'),h('td',null,money(o.amount)),h('td',null,METH[o.method]),h('td',null,dt(o.createdAt)),h('td',null,badge(o.status),o.note?h('div',{class:'muted small'},o.note):'')))))):h('div',{class:'muted'},'কোনো অর্ডার নেই')),
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'লেনদেনের হিসাব'),d.ledger.length?h('div',{class:'tbl-w'},h('table',{class:'tbl'},h('thead',null,h('tr',null,['তারিখ','ধরন','পরিমাণ','ব্যালেন্স','বিবরণ'].map(x=>h('th',null,x)))),h('tbody',null,d.ledger.map(e=>h('tr',null,h('td',null,dt(e.at)),h('td',null,({recharge:'রিচার্জ',package:'প্যাকেজ',submit:'সাবমিট',adjust:'সমন্বয়'})[e.type]||e.type),h('td',{style:'font-weight:600;color:var(--'+(e.amount<0?'bad':'ok')+')'},(e.amount>0?'+':'')+money(e.amount)),h('td',null,money(e.balanceAfter)),h('td',{class:'muted small'},e.note)))))):h('div',{class:'muted'},'এখনো কোনো লেনদেন নেই')))}).catch(e=>{if(e.status===401){ME=null;go('login')}else box.firstChild.replaceChildren(h('div',{class:'err'},e.message))});
  return box;
}
function pwModal(){modal('পাসওয়ার্ড বদলান',(close)=>{const msg=h('div'),o=h('input',{type:'password',required:true,autocomplete:'current-password'}),n=h('input',{type:'password',required:true,minlength:6,autocomplete:'new-password'});return h('form',{onsubmit:async(e)=>{e.preventDefault();try{await api('/api/me/password',{body:{old:o.value,password:n.value}});close();toast('পাসওয়ার্ড বদলানো হয়েছে')}catch(er){msg.replaceChildren(h('div',{class:'err'},er.message))}}},msg,h('label',{class:'f'},'বর্তমান পাসওয়ার্ড',o),h('label',{class:'f'},'নতুন পাসওয়ার্ড',n),h('button',{class:'btn pri',type:'submit'},'সংরক্ষণ'))})}

boot();
