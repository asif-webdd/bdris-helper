// আইকনে ক্লিক করলে সাইড প্যানেল খুলবে
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  injectFloat();
});
chrome.runtime.onStartup.addListener(injectFloat);

// এক্সটেনশন নতুন ইনস্টল/রিলোড হলে আগে থেকে খোলা bdris ট্যাবেও ভাসমান ট্যাব বসানো
async function injectFloat() {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://bdris.gov.bd/*' });
    for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content/float.js'] }).catch(() => {});
  } catch (e) { /* ignore */ }
}

// প্যানেল খোলা আছে কিনা: প্যানেল চালু হলে পোর্ট খোলে, বন্ধ হলে পোর্ট কাটে (windowId সহ)
const openWins = new Set();
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'panel') return;
  let win = null;
  port.onMessage.addListener((m) => { if (m && m.windowId != null) { win = m.windowId; openWins.add(win); } });
  port.onDisconnect.addListener(() => { if (win != null) openWins.delete(win); });
});

// সরকারি সাইটের ভাসমান ট্যাব: খোলা থাকলে বন্ধ, না থাকলে খোলা।
// খোলার API ব্যবহারকারীর ক্লিকের সাথে সাথে (কোনো await-এর আগে) ডাকতে হয়, তাই অবস্থা আগে থেকেই জানা থাকে।
chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m || m.type !== 'togglePanel' || !sender.tab) return;
  const { id: tabId, windowId } = sender.tab;
  if (openWins.has(windowId) || openWins.has(-1)) {
    if (chrome.sidePanel.close) { chrome.sidePanel.close({ tabId }).catch(() => {}); return; }
    chrome.sidePanel.setOptions({ tabId, enabled: false }).then(() => new Promise((r) => setTimeout(r, 150)))
      .then(() => chrome.sidePanel.setOptions({ tabId, enabled: true, path: 'sidepanel/index.html' })).catch(() => {});
  } else {
    chrome.sidePanel.open({ tabId }).catch(() => chrome.sidePanel.open({ windowId }).catch(() => {}));
  }
});

// পেজের jQuery দিয়ে change ছোঁড়া (সাইটের ড্রপডাউন-হ্যান্ডলার শুধু jQuery-ইভেন্টে সাড়া দিলে — সাধারণ ইভেন্টে পরের স্তর লোড না হলে ফলব্যাক)
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.type !== 'jqChange' || !sender.tab) return;
  chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: 'MAIN', args: [m.id || ''], func: (id) => {
    try { const el = document.getElementById(id); const $ = window.jQuery; if (el && $) { $(el).trigger('change'); return true; } } catch (e) { /* ignore */ }
    return false;
  } }).then((r) => reply({ ok: !!(r && r[0] && r[0].result) })).catch(() => reply({ ok: false }));
  return true;
});

// এক নামের মানুষ: শেষ অংশ ফাঁকা থাকলে সাইটের jQuery-validate নিয়ম ওই দুই ঘরে শিথিল করা (পেজের MAIN জগতে)
chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m || m.type !== 'relaxLastName' || !sender.tab) return;
  chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: 'MAIN', args: [m.ids || []], func: (ids) => {
    try {
      const $ = window.jQuery; if (!$) return;
      for (const id of ids) {
        const el = document.getElementById(id); if (!el) continue;
        el.removeAttribute('required'); el.removeAttribute('minlength'); el.removeAttribute('pattern'); el.removeAttribute('data-rule-required');
        el.classList.remove('required');
        try { const lbl = document.querySelector('label[for="' + id + '"]'); if (lbl) lbl.classList.remove('required-field'); } catch (e) { /* ignore */ }
        try { $(el).rules('remove'); } catch (e) { /* validator না থাকলে */ }
        try { $(el).rules('add', { required: false }); } catch (e) { /* ignore */ }
        try { const err = document.getElementById(id + '-error'); if (err) err.remove(); el.classList.remove('error', 'is-invalid'); } catch (e) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  } }).catch(() => {});
});
