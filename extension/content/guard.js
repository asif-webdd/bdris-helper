// সাইটের নিজস্ব "সাবমিট" বাটন ব্লক: এক্সটেনশন খোলা থাকলে, বা এক্সটেনশন দিয়ে তথ্য বসানো হলে, সাইটের সাবমিট চালু হয় না।
// সাবমিট করতে হবে এক্সটেনশনের "সাবমিট" বাটন দিয়ে (যেটি মেয়াদ/ব্যালেন্স যাচাই করে চার্জ নেয়)।
// নোট: এটি ক্লায়েন্ট-সাইড সুরক্ষা; সার্ভার সেটিংসে (অ্যাডমিন) চালু/বন্ধ করা যায়।
(function () {
  const BH = window.__BH;
  if (!BH || BH.guard) return;
  const G = (BH.guard = { on: false, filled: false, ping: 0, allow: false });
  const IDS = ['verifyOtp', 'brPreviewPageSubmitButton', 'drPreviewPageSubmitButton'];
  const PANEL_TTL = 25000;
  const active = () => G.on && (G.filled || Date.now() - G.ping < PANEL_TTL);

  G.set = (on) => { G.on = !!on; G.ping = Date.now(); };
  G.markFilled = () => { G.filled = true; };
  G.allowOnce = (ms = 2500) => { G.allow = true; setTimeout(() => { G.allow = false; }, ms); };

  let toastEl = null, toastT = 0;
  const note = () => {
    const msg = 'সাইটের সাবমিট বন্ধ আছে — এক্সটেনশনের "সাবমিট" বাটন ব্যবহার করুন (এটি ব্যালেন্স যাচাই করে)';
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%);background:#0f6b4f;color:#fff;padding:12px 18px;border-radius:10px;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);max-width:90vw;text-align:center';
      document.documentElement.appendChild(toastEl);
    }
    toastEl.textContent = msg; toastEl.style.display = 'block';
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.display = 'none'; }, 4500);
  };

  const hit = (t) => { const b = t && t.closest ? t.closest(IDS.map((i) => '#' + i).join(',')) : null; return b; };
  const block = (e) => {
    if (!active() || G.allow) return;
    if (!hit(e.target)) return;
    e.stopImmediatePropagation(); e.preventDefault(); note();
  };
  // capture-পর্যায়ে window-এ: সাইটের jQuery (document-এ) হ্যান্ডলারের আগেই থামে
  for (const t of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchend']) window.addEventListener(t, block, true);
  window.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && hit(e.target)) block(e); }, true);
  G.isActive = active;
})();
