// ঐচ্ছিক ডকুমেন্ট স্ক্যান: ব্যবহারকারীর নিজের Gemini API key দিয়ে (ছবি Google-এ যায়, তাই আগে সম্মতি নেওয়া হয়)
const PROMPT = `You are reading a Bangladeshi document (birth certificate, NID card, application, etc.).
Return ONLY a JSON object with these keys (use null when not visible; never guess):
{
 "docType": string,
 "nameBn": string|null, "nameEn": string|null,
 "fatherNameBn": string|null, "fatherNameEn": string|null,
 "motherNameBn": string|null, "motherNameEn": string|null,
 "dob": "DD/MM/YYYY"|null, "brn": "17-digit birth registration number"|null, "nid": string|null,
 "gender": "MALE"|"FEMALE"|"THIRD_GENDER"|null, "thChild": string|null,
 "fatherBrn": string|null, "fatherDob": "DD/MM/YYYY"|null, "fatherNid": string|null,
 "motherBrn": string|null, "motherDob": "DD/MM/YYYY"|null, "motherNid": string|null,
 "phone": string|null,
 "address": { "villageBn": string|null, "villageEn": string|null, "ward": string|null, "postOfcBn": string|null, "postOfcEn": string|null, "postCode": string|null, "houseBn": string|null, "houseEn": string|null, "union": string|null (Pourashava or Union), "upazila": string|null (City Corporation, Cantonment or Upazila), "district": string|null, "division": string|null }
}
Convert Bengali digits to ASCII digits in numbers and dates. Keep Bengali names in Bengali script exactly as printed.`;

export const PROVIDERS = [
  { id: 'gemini', name: 'Gemini', hosts: ['https://generativelanguage.googleapis.com/*'], key: (s) => s.geminiKey, model: (s) => s.geminiModel || 'gemini-flash-latest', fallback: ['gemini-flash-latest', 'gemini-flash-lite-latest'] },
  { id: 'claude', name: 'Claude', hosts: ['https://api.anthropic.com/*'], key: (s) => s.claudeKey, model: (s) => s.claudeModel || 'claude-sonnet-5-5', fallback: ['claude-sonnet-5-5', 'claude-haiku-5-5'] },
  { id: 'openai', name: 'OpenAI', hosts: ['https://api.openai.com/*'], key: (s) => s.openaiKey, model: (s) => s.openaiModel || 'gpt-4o', fallback: ['gpt-4o', 'gpt-4o-mini'] },
];
export const activeProviders = (cfg) => PROVIDERS.filter((p) => (p.key(cfg) || '').trim());
export async function missingHosts(cfg) {
  const out = [];
  for (const p of activeProviders(cfg)) for (const h of p.hosts) if (!(await chrome.permissions.contains({ origins: [h] }))) out.push(h);
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ছোট করে পাঠালে দ্রুত হয় (লেখা পড়ার জন্য ১৬০০px যথেষ্ট)
export async function prepImage(blob, max = 2200) {
  try {
    const bmp = await createImageBitmap(blob);
    const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  } catch (e) { return blob; }
}
const toB64 = async (blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(bin);
};
const withTimeout = async (url, init, ms = 60000) => {
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, Object.assign({ signal: ac.signal }, init)); } finally { clearTimeout(to); }
};
const docText = (text) => (text ? 'Document text:\n' + text.slice(0, 20000) + '\n\n' : '');

// প্রতিটি কোম্পানির অনুরোধ ও উত্তর পড়া
const API = {
  async gemini(cfg, model, { b64, mime, text }, extra) {
    const parts = [];
    if (b64) parts.push({ inline_data: { mime_type: mime, data: b64 } });
    parts.push({ text: docText(text) + PROMPT });
    const body = { contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } };
    if (!extra.noThink && !extra.plain) body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    if (extra.plain) delete body.generationConfig;   // কিছু মডেল এই কনফিগ নেয় না: সাধারণ অনুরোধ (উত্তর থেকে JSON বের করা হয়)
    return withTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.geminiKey.trim() }, body: JSON.stringify(body) });
  },
  async claude(cfg, model, { b64, mime, text }) {
    const content = [];
    if (b64) content.push({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } });
    content.push({ type: 'text', text: docText(text) + PROMPT });
    return withTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.claudeKey.trim(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 1500, temperature: 0, messages: [{ role: 'user', content }] }) });
  },
  async openai(cfg, model, { b64, mime, text }) {
    const content = [{ type: 'text', text: docText(text) + PROMPT }];
    if (b64) content.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } });
    return withTimeout('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + cfg.openaiKey.trim() },
      body: JSON.stringify({ model, temperature: 0, response_format: { type: 'json_object' }, messages: [{ role: 'user', content }] }) });
  },
};
const REPLY = {
  gemini: (j) => j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '',
  claude: (j) => (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''),
  openai: (j) => j.choices?.[0]?.message?.content || '',
};
export function parseJSON(reply) {
  const t = String(reply || '').replace(/^```(?:json)?\s*|\s*```$/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('উত্তর JSON হিসেবে পড়া যায়নি');
  return JSON.parse(t.slice(a, b + 1));
}

// এক কোম্পানিতে: ব্যস্ত হলে আবার চেষ্টা + বিকল্প মডেল
async function runProvider(p, cfg, payload, say, quick) {
  const models = [p.model(cfg)];   // প্রতিটি AI ৩ বার চেষ্টা করে (ব্যস্ত/নেটওয়ার্ক সমস্যায়); না পারলে পরের AI / অফলাইন OCR
  const tries = 3;
  let last = '';
  for (let mi = 0; mi < models.length; mi++) {
    const m = models[mi];
    for (let attempt = 1; attempt <= tries; attempt++) {
      say(`${p.name} পড়ছে… (${m}${attempt > 1 ? `, আবার চেষ্টা ${attempt}` : ''})`);
      let res;
      try {
        res = await API[p.id](cfg, m, payload, {});
        if (p.id === 'gemini' && res.status === 400) {   // অনুরোধের ধরন নিয়ে আপত্তি: কনফিগ কমিয়ে তৎক্ষণাৎ আবার (এটি আলাদা চেষ্টা নয়, ফরম্যাট ঠিক)
          res = await API.gemini(cfg, m, payload, { noThink: true });
          if (res.status === 400) res = await API.gemini(cfg, m, payload, { plain: true });
        }
      } catch (e) { last = e.name === 'AbortError' ? 'সময় শেষ (৬০ সেকেন্ড)' : String(e.message || e); if (attempt < tries) { await sleep(1500 * attempt); continue; } break; }
      if (res.ok) {
        try { return parseJSON(REPLY[p.id](await res.json())); } catch (e) { last = e.message; break; }
      }
      const t = (await res.text()).replace(/\s+/g, ' ').slice(0, 140);
      last = `${res.status}: ${t}`;
      if (res.status === 404) break;
      if ([429, 500, 502, 503, 504, 529].includes(res.status)) {
        if (attempt < tries) { say(`${p.name} এখন ব্যস্ত (${res.status}) — ${attempt * 2} সেকেন্ড পর আবার…`); await sleep(2000 * attempt); continue; }
        break;
      }
      throw new Error(last);                      // 400/401/403: key বা অনুরোধ সমস্যা — এই কোম্পানিতে আর নয়
    }
    if (mi < models.length - 1) say(`${p.name}: অন্য মডেলে চেষ্টা (${models[mi + 1]})…`);
  }
  if (p.id === 'gemini' && /^404/.test(last)) {   // মডেল বন্ধ হয়ে গেলে: নিজের key-র জন্য চালু মডেলের তালিকা থেকে বাছা
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': cfg.geminiKey.trim() } });
      const j = await r.json();
      const cand = (j.models || []).filter((x) => (x.supportedGenerationMethods || []).includes('generateContent') && /flash/.test(x.name) && !/image|tts|live|audio|thinking|exp|preview/.test(x.name)).map((x) => x.name.replace(/^models\//, '')).filter((x) => !models.includes(x)).reverse();
      for (const m of cand.slice(0, 2)) {
        say(`Gemini: চালু মডেলে চেষ্টা (${m})…`);
        const res = await API.gemini(cfg, m, payload, {});
        if (res.ok) { try { return parseJSON(REPLY.gemini(await res.json())); } catch (e) { last = e.message; } } else last = `${res.status}: ` + (await res.text()).replace(/\s+/g, ' ').slice(0, 120);
      }
    } catch (e) { /* তালিকা পাওয়া গেল না */ }
  }
  throw new Error(last || 'সাড়া নেই');
}

// cfg = settings। চালু করা সব কোম্পানি ক্রমে (Gemini → Claude → OpenAI) — একটি ব্যর্থ হলে পরেরটি
// file: ছবি Blob/File, অথবা text: ডকুমেন্ট থেকে পড়া লেখা
export async function extract({ cfg, file, text, onStatus, quick }) {
  const provs = activeProviders(cfg);
  if (!provs.length) throw new Error('সেটিংসে অন্তত একটি AI key দিন (Gemini / Claude / OpenAI)');
  const say = (m) => { try { onStatus && onStatus(m); } catch (e) { /* ignore */ } };
  const payload = { text: text || '' };
  if (file) { const img = await prepImage(file); payload.mime = img.type || 'image/jpeg'; payload.b64 = await toB64(img); }
  const errs = [];
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    try { return await runProvider(p, cfg, payload, say, provs.length > 1 || !!quick); }
    catch (e) {
      errs.push(`${p.name}: ${e.message}`);
      if (i < provs.length - 1) say(`${p.name} কাজ করেনি — ${provs[i + 1].name}-এ চেষ্টা হচ্ছে…`);
    }
  }
  throw new Error('কোনো AI সাড়া দেয়নি (' + errs.join(' | ') + ')। কিছুক্ষণ পর আবার চেষ্টা করুন');
}
