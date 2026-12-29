// অফলাইন OCR (Tesseract.js, বাংলা + ইংরেজি) — ফাইলগুলো lib/ocr/ ফোল্ডারে থাকলে কাজ করে।
// ফাইল বসাতে: setup-offline-ocr.bat (Windows) বা `node setup-offline-ocr.js` একবার চালান।
// ছবি ব্রাউজারের বাইরে কোথাও যায় না।
const BASE = chrome.runtime.getURL('lib/ocr/');
let workerP = null, onProg = null, cache = null;

export async function available() {
  if (cache !== null) return cache;
  try {
    const st = await (await fetch(BASE + 'status.json')).json();
    if (!st.installed) return (cache = false);
    const need = ['tesseract.min.js', 'worker.min.js', 'ben.traineddata', 'eng.traineddata'];
    for (const f of need) { const r = await fetch(BASE + f); if (!r.ok) return (cache = false); }
    return (cache = true);
  } catch (e) { return (cache = false); }
}
export const resetAvailability = () => { cache = null; };

function loadScript() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = BASE + 'tesseract.min.js';
    s.onload = res; s.onerror = () => rej(new Error('অফলাইন OCR ইঞ্জিন (tesseract.min.js) লোড হয়নি'));
    document.head.append(s);
  });
}
async function getWorker() {
  if (!workerP) {
    workerP = (async () => {
      await loadScript();
      const w = await window.Tesseract.createWorker(['ben', 'eng'], 1, {
        workerPath: chrome.runtime.getURL('sidepanel/ocr-worker.js'), corePath: BASE, langPath: BASE, gzip: false, workerBlobURL: false,
        logger: (m) => { if (onProg && m && m.status) onProg(`অফলাইন OCR: ${m.status} ${Math.round((m.progress || 0) * 100)}%`); },
      });
      try { await w.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' }); } catch (e) { /* ignore */ }
      return w;
    })();
    workerP.catch(() => { workerP = null; });
  }
  return workerP;
}

// পড়ার আগে ছবি: প্রস্থ ~২২০০px, ধূসর, স্থানীয় (adaptive) থ্রেশহোল্ড — ক্যামেরার অসম আলো/ছায়ায়ও লেখা কালো-সাদা পরিষ্কার হয়
async function prep(blob) {
  const bmp = await createImageBitmap(blob);
  const sc = Math.max(0.5, Math.min(2.5, 2200 / bmp.width));
  const W = Math.round(bmp.width * sc), H = Math.round(bmp.height * sc);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.drawImage(bmp, 0, 0, W, H);
  try {
    const img = x.getImageData(0, 0, W, H), d = img.data, g = new Uint8ClampedArray(W * H);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    // ইন্টিগ্রাল ইমেজ → প্রতি পিক্সেলে আশেপাশের গড়
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 1; y <= H; y++) { let row = 0; for (let xx = 1; xx <= W; xx++) { row += g[(y - 1) * W + xx - 1]; I[y * (W + 1) + xx] = I[(y - 1) * (W + 1) + xx] + row; } }
    const r = Math.max(12, Math.round(W / 60)), C = 12;
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let xx = 0; xx < W; xx++) {
        const x0 = Math.max(0, xx - r), x1 = Math.min(W, xx + r + 1);
        const sum = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
        const mean = sum / ((x1 - x0) * (y1 - y0)), o = (y * W + xx) * 4, v = g[y * W + xx] < mean - C ? 0 : 255;
        d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
  } catch (e) { x.filter = 'grayscale(1) contrast(1.25)'; x.drawImage(bmp, 0, 0, W, H); }
  return c;
}

// ফেরত: পড়া লেখা (একাধিক পাতা হলে জোড়া)
export async function recognize(blobs, onStatus) {
  onProg = onStatus;
  const w = await getWorker();
  let text = '';
  for (let i = 0; i < blobs.length; i++) {
    if (onStatus) onStatus(`অফলাইন OCR: পাতা ${i + 1}/${blobs.length}…`);
    const { data } = await w.recognize(await prep(blobs[i]));
    text += (data.text || '') + '\n';
  }
  return text;
}
