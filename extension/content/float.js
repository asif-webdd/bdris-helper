// সরকারি সাইটের ডান-মাঝে ভাসমান "BDRIS Helper" ট্যাব: ক্লিকে এক্সটেনশন প্যানেল খোলে/বন্ধ হয়
(function () {
  if (window.__bhFloat || window.top !== window) return;
  window.__bhFloat = true;
  const host = document.createElement('div');
  host.id = 'bdris-helper-float';
  host.style.cssText = 'all:initial;position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:2147483646;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    button{all:initial;cursor:pointer;display:block;writing-mode:vertical-rl;text-orientation:mixed;
      font:700 13px/1 "Noto Sans Bengali",system-ui,Arial,sans-serif;letter-spacing:.6px;color:#fff;text-transform:uppercase;
      padding:16px 9px;border-radius:10px 0 0 10px;background:linear-gradient(160deg,#17a06f 0%,#0b5d44 100%);
      box-shadow:-2px 2px 8px rgba(0,0,0,.25);transition:padding .15s,box-shadow .15s}
    button:hover{padding-right:14px;box-shadow:-3px 3px 12px rgba(0,0,0,.35)}
    button:focus-visible{outline:2px solid #fff;outline-offset:-4px}
  </style><button type="button" title="BDRIS Helper প্যানেল খুলুন / বন্ধ করুন">BDRIS Helper</button>`;
  root.querySelector('button').addEventListener('click', () => { try { chrome.runtime.sendMessage({ type: 'togglePanel' }); } catch (e) { /* এক্সটেনশন রিলোড হয়েছে: পেজ রিফ্রেশ করুন */ } });
  const mount = () => { if (document.documentElement && !host.isConnected) document.documentElement.appendChild(host); };
  mount();
  // কিছু পেজ DOM বদলে ফেললে আবার বসানো
  new MutationObserver(mount).observe(document.documentElement, { childList: true });
})();
