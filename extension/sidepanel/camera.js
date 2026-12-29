// ক্যামেরা পপআপ: ছবি তুলে এক্সটেনশন প্যানেলে পাঠায় (প্যানেল সেটি ফাইলের মতোই স্ক্যান করে)
const q = new URLSearchParams(location.search), slot = q.get('slot') || 'applicant';
const $ = (id) => document.getElementById(id), msg = (t) => { $('msg').textContent = t; };
let stream, dataUrl = '';
async function start() {
  try {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false }); }
    catch (e0) { if (e0.name === 'NotAllowedError' || e0.name === 'NotFoundError') throw e0; stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
    $('v').srcObject = stream; msg('ডকুমেন্টটি ফ্রেমে সোজা ও আলোতে ধরুন, তারপর "ছবি তুলুন"');
  } catch (e) {
    const hint = e.name === 'NotAllowedError' ? 'অনুমতি পাওয়া যায়নি। (১) ঠিকানা-বারের 🎥 আইকনে চাপ দিয়ে "Always allow" দিন, তারপর পেজ রিলোড করুন। (২) Mac: System Settings → Privacy & Security → Camera → Google Chrome চালু করুন, Chrome বন্ধ করে আবার খুলুন।'
      : e.name === 'NotFoundError' ? 'কোনো ক্যামেরা পাওয়া যায়নি' : e.name === 'NotReadableError' ? 'ক্যামেরা অন্য অ্যাপ ব্যবহার করছে (Zoom/Meet ইত্যাদি বন্ধ করুন)' : e.message;
    msg('ক্যামেরা চালু হয়নি [' + e.name + ']: ' + hint); $('snap').hidden = true; $('retry').hidden = false;
  }
}
$('snap').onclick = () => {
  const v = $('v'); if (!v.videoWidth) return;
  const sc = Math.min(1, 3000 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  dataUrl = c.toDataURL('image/jpeg', 0.92);
  $('shot').src = dataUrl; $('shot').hidden = false; v.hidden = true;
  $('snap').hidden = true; $('retake').hidden = false; $('use').hidden = false; msg('লেখা পরিষ্কার পড়া যাচ্ছে কিনা দেখুন');
};
$('retake').onclick = () => { $('shot').hidden = true; $('v').hidden = false; $('snap').hidden = false; $('retake').hidden = true; $('use').hidden = true; msg('আবার তুলুন'); };
$('use').onclick = async () => {   // storage-এ রাখা; প্যানেল নিয়ে নিলে (মুছে ফেললে) নিশ্চিত হয়ে বন্ধ হয়
  try {
    const shot = { slot, dataUrl, ts: Date.now() };
    await chrome.storage.local.set({ cameraShot: shot });
    try { chrome.runtime.sendMessage({ type: 'cameraShot', ...shot }, () => void chrome.runtime.lastError); } catch (e) { /* ignore */ }
    $('use').hidden = true; $('retake').hidden = true; msg('⏳ প্যানেলে পাঠানো হচ্ছে…');
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const cur = (await chrome.storage.local.get('cameraShot')).cameraShot;
      if (!cur || cur.ts !== shot.ts) { msg('✔ প্যানেল ছবি নিয়েছে — স্ক্যান চলছে'); setTimeout(() => window.close(), 700); return; }
    }
    msg('✕ প্যানেল ছবি নেয়নি। এক্সটেনশন Reload করে সাইড প্যানেলটি বন্ধ করে আবার খুলুন (পুরনো ভার্সন খোলা থাকতে পারে), তারপর এই ছবি নিজে পাঠানো হবে — প্যানেল খুললেই ছবিটি স্ক্যান হবে। এই উইন্ডো বন্ধ করতে পারেন।');
  } catch (e) { msg('ছবি পাঠানো যায়নি: ' + e.message); }
};
$('retry').onclick = () => { $('retry').hidden = true; $('snap').hidden = false; start(); };
$('close').onclick = () => window.close();
addEventListener('pagehide', () => { try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ } });
start();
