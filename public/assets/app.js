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
  if(ME)links.append(a('আমার অ্যাকাউন্ট','account'),h('a',{href:'#',onclick:async(e)=>{e.preventDefault();await api('/api/auth/logout',{method:'POST',body:{}});ME=null;go('');render()}},'লগআউট'));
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
    h('div',{class:'hero'},h('div',{class:'wrap'},h('h1',null,s.heroTitle+' ',h('span',null,s.heroAccent)),h('p',null,s.heroSub),h('div',{class:'row',style:'justify-content:center'},ME?h('a',{class:'btn pri',href:'#/account'},'আমার অ্যাকাউন্ট'):h('a',{class:'btn pri',href:'#/register'},'রেজিস্ট্রেশন করুন'),h('a',{class:'btn',href:'#/login'},ME?'':'লগইন')))),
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
    d.access?h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'এক্সটেনশন লগইন তথ্য'),h('dl',{class:'kv'},h('dt',null,'ইউজারনেম'),h('dd',{class:'mono'},d.access.username+' ',h('button',{class:'btn sm ghost',onclick:()=>copy(d.access.username)},ic('copy'))),h('dt',null,'পাসওয়ার্ড'),h('dd',{class:'mono'},d.access.password+' ',h('button',{class:'btn sm ghost',onclick:()=>copy(d.access.password)},ic('copy')))),h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn sm',onclick:async()=>{if(!confirm('নতুন পাসওয়ার্ড তৈরি হবে; এক্সটেনশন থেকে লগআউট হয়ে যাবে। চালিয়ে যাবেন?'))return;try{await api('/api/me/ext-reset',{body:{}});toast('নতুন পাসওয়ার্ড তৈরি হয়েছে');render()}catch(e){toast(e.message)}}},ic('key'),'পাসওয়ার্ড রিসেট'))):'',
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'প্রোফাইল'),h('dl',{class:'kv'},h('dt',null,'নাম'),h('dd',null,u.name),h('dt',null,'ইমেইল'),h('dd',null,u.email),h('dt',null,'মোবাইল'),h('dd',null,u.phone)),h('div',{style:'margin-top:10px'},h('button',{class:'btn sm',onclick:pwModal},'ওয়েবসাইট পাসওয়ার্ড বদলান'))),
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'আমার অর্ডার'),d.orders.length?h('div',{class:'tbl-w'},h('table',{class:'tbl'},h('thead',null,h('tr',null,['অর্ডার','ধরন','পরিমাণ','মেথড','তারিখ','অবস্থা'].map(x=>h('th',null,x)))),h('tbody',null,d.orders.map(o=>h('tr',null,h('td',{class:'mono'},o.no),h('td',null,o.kind==='package'?'প্যাকেজ: '+o.pkg.name:'রিচার্জ'),h('td',null,money(o.amount)),h('td',null,METH[o.method]),h('td',null,dt(o.createdAt)),h('td',null,badge(o.status),o.note?h('div',{class:'muted small'},o.note):'')))))):h('div',{class:'muted'},'কোনো অর্ডার নেই')),
    h('div',{class:'card',style:'margin-top:14px'},h('h3',{style:'font-size:16px;margin-bottom:10px'},'লেনদেনের হিসাব'),d.ledger.length?h('div',{class:'tbl-w'},h('table',{class:'tbl'},h('thead',null,h('tr',null,['তারিখ','ধরন','পরিমাণ','ব্যালেন্স','বিবরণ'].map(x=>h('th',null,x)))),h('tbody',null,d.ledger.map(e=>h('tr',null,h('td',null,dt(e.at)),h('td',null,({recharge:'রিচার্জ',package:'প্যাকেজ',submit:'সাবমিট',adjust:'সমন্বয়'})[e.type]||e.type),h('td',{style:'font-weight:600;color:var(--'+(e.amount<0?'bad':'ok')+')'},(e.amount>0?'+':'')+money(e.amount)),h('td',null,money(e.balanceAfter)),h('td',{class:'muted small'},e.note)))))):h('div',{class:'muted'},'এখনো কোনো লেনদেন নেই')))}).catch(e=>{if(e.status===401){ME=null;go('login')}else box.firstChild.replaceChildren(h('div',{class:'err'},e.message))});
  return box;
}
function pwModal(){modal('পাসওয়ার্ড বদলান',(close)=>{const msg=h('div'),o=h('input',{type:'password',required:true,autocomplete:'current-password'}),n=h('input',{type:'password',required:true,minlength:6,autocomplete:'new-password'});return h('form',{onsubmit:async(e)=>{e.preventDefault();try{await api('/api/me/password',{body:{old:o.value,password:n.value}});close();toast('পাসওয়ার্ড বদলানো হয়েছে')}catch(er){msg.replaceChildren(h('div',{class:'err'},er.message))}}},msg,h('label',{class:'f'},'বর্তমান পাসওয়ার্ড',o),h('label',{class:'f'},'নতুন পাসওয়ার্ড',n),h('button',{class:'btn pri',type:'submit'},'সংরক্ষণ'))})}

boot();
