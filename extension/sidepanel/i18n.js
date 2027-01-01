// ভাষা: ডিফল্ট বাংলা। English বাছলে স্থির UI লেখা (শিরোনাম, বাটন, বার্তা, সাহায্য-লেখা) ইংরেজিতে দেখায়।
// ফর্মের ঘরের নাম (label.f), ইনপুটের মান, ড্রপডাউনের অপশন ও সাইটের সাথে সম্পর্কিত তথ্য কখনো বদলায় না।
// অনুবাদ না থাকা লেখা বাংলাতেই থাকে। নতুন লেখা যোগ করতে নিচের D-তে "বাংলা": "English" দিন।
const D = {
  'সংশোধন': 'Correction', 'নতুন আবেদন': 'New application', 'মৃত্যু': 'Death', 'ঠিকানা': 'Address', 'সেটিংস': 'Settings',
  'পেজ যাচাই করা হচ্ছে…': 'Checking page…', 'লগআউট': 'Logout', 'লগইন': 'Login', 'BDRIS Helper-এ লগইন করুন': 'Log in to BDRIS Helper',
  'ইউজারনেম / ইমেইল': 'Username / Email', 'পাসওয়ার্ড': 'Password', 'সার্ভার': 'Server', 'ওয়েবসাইট (রেজিস্ট্রেশন/রিচার্জ)': 'Website (register / recharge)',
  'এক্সেস বন্ধ': 'Access disabled', 'ওয়েবসাইটে যান (রিচার্জ/প্যাকেজ)': 'Go to website (recharge / package)', 'আবার যাচাই করুন': 'Check again',
  'ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিন': 'Enter username/email and password', 'সেশন শেষ — আবার লগইন করুন': 'Session ended — log in again', 'মেয়াদ/ব্যালেন্স নেই': 'No validity / balance',
  'সব খুলুন': 'Expand all', 'সব বন্ধ': 'Collapse all', '⟲ সব খালি': '⟲ Clear all', '⟲ খালি': '⟲ Clear', 'সব খালি': 'Clear all',
  'আপনার ডেটা ফাইল আপলোড করুন': 'Upload your data file', 'আবেদনকারী / নিবন্ধনাধীন ব্যক্তি': 'Applicant / registrant', 'পিতা': 'Father', 'মাতা': 'Mother',
  '↑ ফাইল বাছুন ও পড়ুন': '↑ Choose file & read', 'ক্যামেরা দিয়ে ছবি তুলুন': 'Take a photo with camera', 'ক্যামেরা': 'Camera',
  '↻ ফিল্ডে আবার বসান': '↻ Re-apply to fields', '▶ সাইটের ফর্মে বসান': '▶ Fill site form', 'সব তালিকা খালি করুন': 'Clear the whole list',
  'আবেদন ফর্ম খুলুন': 'Open application form', 'কোন ঠিকানায় আবেদন করবেন?': 'Apply under which address?', '📄 নতুন আবেদন ফর্ম খুলুন': '📄 Open new application form',
  'নিবন্ধনাধীন ব্যক্তির পরিচিতি': 'Registrant details', '▶ ব্যক্তির তথ্য বসান': '▶ Fill person details', '🔎 E-verify তথ্য': '🔎 E-verify data',
  'পিতা-মাতার তথ্য': 'Parents\' details', '▶ পিতা-মাতার তথ্য বসান': '▶ Fill parents\' details', 'পিতার তথ্য': 'Father\'s details', 'মাতার তথ্য': 'Mother\'s details',
  'সংরক্ষণ': 'Save', 'পিতা-মাতা সংরক্ষণ': 'Save parents', '— সংরক্ষিত পিতা-মাতা —': '— Saved parents —',
  'আবেদনকারী ও যোগাযোগ': 'Applicant & contact', '▶ আবেদনকারীর তথ্য বসান': '▶ Fill applicant details', 'ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)': 'Documents (sorted by type)',
  'সংশোধনের ডকুমেন্ট (টাইপ অনুযায়ী সাজানো)': 'Correction documents (sorted by type)', '▶ ফর্মে ডকুমেন্ট সংযুক্ত করুন': '▶ Attach documents to the form',
  'ওটিপি পাঠান': 'Send OTP', 'যোগ': 'Add', '✔ যোগ': '✔ Added', '✔ সাবমিট': '✔ Submit', 'ফলাফল': 'Result',
  'বাংলাদেশের ক্ষেত্রে মোবাইল নম্বরে ও বিদেশে অবস্থিত বাংলাদেশ দুতাবাসের ক্ষেত্রে ইমেইলে যাচাইকরন ওটিপি যাবে।': 'The verification OTP goes to the mobile number (Bangladesh) or to the email (Bangladesh embassies abroad).',
  'সাইটের "ওটিপি পাঠান" চাপা হয়েছে — সাইটের বার্তা দেখুন, আসা OTP নিচে লিখুন': 'Site\'s "Send OTP" was clicked — see the site message and type the OTP below',
  'আগে "ওটিপি পাঠান" চেপে আসা OTP লিখুন': 'First press "Send OTP" and type the OTP you receive', 'আগে OTP লিখুন': 'Type the OTP first', '✔ OTP সাইটের ঘরে বসেছে': '✔ OTP placed in the site field',
  'ওটিপি পাঠানো যায়নি': 'Could not send OTP', 'সাইটের সাবমিট বাটন চাপা হয়েছে ✔': 'Site submit button was clicked ✔', 'সাবমিট বাটন পাওয়া যায়নি': 'Submit button not found',
  'বসানো সম্পন্ন ✔': 'Filled ✔', 'ঠিকানা পূরণ সম্পন্ন ✔': 'Address filled ✔', 'মোবাইল/ইমেইল বসানো হয়েছে': 'Mobile/email filled', 'কপি হয়েছে': 'Copied', 'কপি করা যায়নি': 'Could not copy',
  'মুছুন': 'Delete', 'সব মুছুন': 'Delete all', 'বাতিল': 'Cancel', '✕ বাতিল': '✕ Cancel', 'আপডেট করুন': 'Update', 'আপডেট হয়েছে': 'Updated', 'সমস্যা হয়েছে': 'Something went wrong',
  'সংশোধিত (সঠিক) তথ্য': 'Corrected (right) data', 'সঠিক ডকুমেন্ট স্ক্যান (ঐচ্ছিক)': 'Scan correct document (optional)', '↑ ডকুমেন্ট বাছুন ও স্ক্যান করুন': '↑ Choose document & scan',
  'সংশোধনের জন্য আবেদন করুন': 'Apply for correction', 'জন্ম তথ্য সংশোধন ফর্ম': 'Birth info correction form', 'সংশোধনের ব্যাখ্যা': 'Correction explanation',
  'সংশোধিত তথ্যের কোনো ঘর পূরণ করা হয়নি': 'No corrected field was filled', 'সাইট থেকে ব্যক্তির তথ্য আনুন': 'Fetch person from site',
  '⟳ সাইট থেকে আনুন': '⟳ Fetch from site', '⟳ সাইট থেকে ব্যক্তির তথ্য আনুন': '⟳ Fetch person from site', 'পেজ থেকে নিন': 'Take from page',
  'মৃত্যু নিবন্ধন আবেদন ফর্ম': 'Death registration form', '📄 মৃত্যু নিবন্ধন আবেদন ফর্ম খুলুন': '📄 Open death registration form', 'মৃত ব্যক্তির জন্ম নিবন্ধন': 'Deceased person\'s birth registration',
  'মৃত ব্যক্তির বিবরণ': 'Deceased person details', '▶ মৃত্যুর তথ্য বসান': '▶ Fill death details', '▶ সব তথ্য একসাথে বসান (বিবরণ, ঠিকানা, আবেদনকারী)': '▶ Fill everything (details, address, applicant)',
  'মৃত্যু স্থানের ঠিকানা': 'Place-of-death address', 'মৃত্যুর সময় বসবাসের ঠিকানা': 'Address at time of death', 'মৃত ব্যক্তির স্বামী/স্ত্রীর তথ্যাবলী:': 'Deceased person\'s spouse details:',
  'ঠিকানা ফর্মে বসান': 'Fill address form', '▶ ঠিকানা ফর্মে বসান': '▶ Fill address form', '▶ ঠিকানা বসান': '▶ Fill address', '+ নতুন গ্রাম': '+ New village', '+ ফাইল যোগ করুন': '+ Add file',
  'সংরক্ষিত ঠিকানা ব্যবহার': 'Use saved address', 'পেজ থেকে নেওয়া ঠিকানা: যাচাই করে সংরক্ষণ করুন': 'Address taken from page: verify and save', 'ঠিকানা ট্যাবে যোগ হয়েছে ✔': 'Added to Address tab ✔',
  'ঠিকানা ট্যাবে কোনো ঠিকানা সংরক্ষিত নেই।': 'No saved address in the Address tab.', 'ঠিকানার ঘর খালি করা হয়েছে': 'Address fields cleared', 'গ্রামের নাম নেই': 'No village name',
  'কোনো গ্রাম নেই। ঠিকানা ট্যাবে তালিকা যোগ করুন।': 'No villages. Add a list in the Address tab.', 'কোনো গ্রাম পাওয়া যায়নি': 'No village found', 'নতুন গ্রাম যোগ হয়েছে': 'New village added',
  'গ্রামের নাম খুঁজুন…': 'Search village name…', 'গ্রামের নাম খুঁজুন (বাংলা/English)…': 'Search village name (Bangla/English)…', 'আগে একটি গ্রাম বাছুন': 'Choose a village first',
  'ফাইল থেকে গ্রামের তালিকা তৈরি': 'Build village list from file', '↑ ফাইল আপলোড (Excel / Word / PDF / CSV)': '↑ Upload file (Excel / Word / PDF / CSV)', 'Excel নমুনা': 'Excel sample', 'Word নমুনা': 'Word sample', 'CSV নমুনা': 'CSV sample',
  'সাপোর্টেড ফাইল: .xlsx, .docx, .csv, .pdf': 'Supported files: .xlsx, .docx, .csv, .pdf', 'সাপোর্টেড: jpg, png, pdf, xlsx, docx, csv, txt': 'Supported: jpg, png, pdf, xlsx, docx, csv, txt',
  'ডিফল্ট এলাকা (আপনার ইউনিয়ন পরিষদ)': 'Default area (your Union Parishad)', 'গ্রামের তালিকায় এই ঘরগুলো খালি থাকলে এখান থেকে নেওয়া হবে।': 'These are used when the village list leaves them empty.',
  'আবেদন': 'Application', 'থিম (রং)': 'Theme (colour)', '🖥 অটো': '🖥 Auto', '☀ লাইট': '☀ Light', '🌙 ডার্ক': '🌙 Dark',
  'অটো = কম্পিউটারের/ব্রাউজারের থিম অনুসরণ করে। পছন্দ সাথে সাথে সেভ হয়।': 'Auto follows your computer/browser theme. Your choice is saved immediately.',
  'ভাষা (Language)': 'Language', 'বাংলা': 'বাংলা', 'ফর্মের ঘরের নাম ও সাইটের সাথে সম্পর্কিত মান বাদে বাকি লেখা বদলাবে। ডিফল্ট: বাংলা।': 'All text except form-field names and site-related values will change. Default: Bangla.',
  'সাইটের ধাপ (পরবর্তী/পূর্ববর্তী)': 'Site steps (Next / Previous)', ' ধাপ পূরণ হলে সাইটের "পরবর্তী" নিজে চাপো': ' Click the site\'s "Next" automatically when a step is complete',
  'এক্সটেনশন ডেটা বসানোর পর সাইটের বর্তমান ধাপের আবশ্যিক ঘর পূর্ণ থাকলে স্বয়ংক্রিয়ভাবে পরের ধাপে যায়; "পূর্ববর্তী" নিজে চেপে পিছনে যেতে পারবেন। "ঠিকানা একই" টিক দিলে এটি কাজ করে না। ফাইল-আপলোড ও শেষ (সাবমিট) ধাপে থামে।': 'After the extension fills data, it goes to the next step automatically if the required fields of the current step are complete; press "Previous" yourself to go back. Not active when a "same address" box is ticked. Stops at the file-upload and final (submit) steps.',
  'ভাঁজ (অ্যাকর্ডিয়ন)': 'Accordion', 'ছবি / স্ক্যান PDF পড়া': 'Reading images / scanned PDFs', 'পড়ার পদ্ধতি': 'Reading method',
  'স্বয়ংক্রিয়: AI আগে, না পারলে অফলাইন': 'Automatic: AI first, offline if it fails', 'শুধু অফলাইন (ছবি বাইরে যাবে না)': 'Offline only (images never leave)', 'শুধু AI': 'AI only',
  'অফলাইন OCR: যাচাই হচ্ছে…': 'Offline OCR: checking…', 'অফলাইন OCR: ইনস্টল আছে ✔ (বাংলা + ইংরেজি)': 'Offline OCR: installed ✔ (Bangla + English)',
  'সেটিংস সেভ করুন': 'Save settings', 'সেটিংস সেভ হয়েছে': 'Settings saved', 'ব্যাকআপ': 'Backup', 'ব্যাকআপ (JSON)': 'Backup (JSON)', 'রিস্টোর': 'Restore', 'রিস্টোর সম্পন্ন': 'Restore complete',
  'সব সংরক্ষিত তথ্য মুছে যাবে। নিশ্চিত?': 'All saved data will be deleted. Sure?', 'সব গ্রাম মুছে যাবে। নিশ্চিত?': 'All villages will be deleted. Sure?', 'সব ডকুমেন্ট মুছবেন?': 'Delete all documents?', 'মুছবেন?': 'Delete?',
  'জরুরী যোগাযোগ': 'Emergency contact', 'সাড়া নেই': 'No response', 'পড়া হচ্ছে…': 'Reading…', 'স্ক্যান চলছে…': 'Scanning…', 'যাচাই হচ্ছে…': 'Verifying…',
  'AI অনুমতি দিন (একবার)': 'Allow AI (once)', 'AI-এর অনুমতি আছে ✔': 'AI permission granted ✔', 'কোনো AI key দেওয়া নেই': 'No AI key provided',
  'সেটিংসে অন্তত একটি AI key দিন (Gemini / Claude / OpenAI)': 'Add at least one AI key in Settings (Gemini / Claude / OpenAI)',
  'Captcha লিখুন (ছবিতে যা দেখছেন)': 'Type the captcha (as shown in the image)', 'Captcha ছবি আসেনি — ↻ চাপুন': 'Captcha image did not load — press ↻', '↻ আবার দেখান': '↻ Show again',
  'ফর্ম খোলা হয়েছে: Captcha লিখে আবার বাটন চাপুন': 'Form opened: type the captcha and press the button again', 'E-verify / অনলাইন যাচাই': 'E-verify / online check',
  'আগে ১৭ ডিজিটের জন্ম নিবন্ধন নম্বর দিন': 'Enter the 17-digit birth registration number first', 'জন্ম নিবন্ধন নম্বর ও জন্ম তারিখ দুটোই দিন': 'Enter both birth registration number and date of birth',
  'ব্যক্তির তথ্য পাওয়া যায়নি': 'Person not found', 'তথ্য পাওয়া যায়নি': 'Information not found', 'E-verify থেকে তথ্য নেওয়া হয়েছে': 'Data taken from E-verify',
  'bdris.gov.bd পেজ খুলুন (সংযুক্ত নয়)': 'Open a bdris.gov.bd page (not connected)', 'bdris.gov.bd এর কোনো ট্যাব খোলা নেই': 'No bdris.gov.bd tab is open',
  'সংশোধন পেজ খোলা যায়নি — bdris-এ লগইন লাগতে পারে': 'Could not open the correction page — you may need to log in to bdris',
  'লেখা পরিষ্কার পড়া যাচ্ছে কিনা দেখুন': 'Check that the text is clearly readable', 'ফিল্ডে বসানো হয়েছে': 'Placed in the fields', '✔ এগুলো ফিল্ডে বসান': '✔ Place these in the fields',
  'সাইটের ফর্মে ঠিকানা পাওয়া যায়নি': 'Address not found in the site form', 'পেজে ঠিকানা এখনও বাছাই করা হয়নি': 'No address selected on the page yet', '✔ সাইট থেকে ঠিকানা এসেছে': '✔ Address taken from site',
  '✔ "একই ঠিকানা" টিক হয়েছে': '✔ "Same address" ticked', 'কোন ঠিকানায় বসাবেন তা টিক দিন': 'Tick where to fill the address', 'সার্ভারের কোন ঠিকানায় বসাবে?': 'Which server address to fill?',
  'ফর্ম সাবমিট': 'Form submit', 'অনুমতি দেওয়া হয়নি': 'Permission not granted', 'সম্মতি দেওয়া হয়নি': 'Consent not given', 'ক্যামেরা চালু হয়নি [': 'Camera did not start [', 'কোনো ক্যামেরা পাওয়া যায়নি': 'No camera found', 'সময় শেষ (৬০ সেকেন্ড)': 'Timed out (60 seconds)', 'আবার তুলুন': 'Retake',
  'ডাকঘর (ইংরেজি)': 'Post office (English)',
};
let LANG = 'bn';
const SKIP_TAG = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION', 'INPUT', 'SELECT']);
const lookup = (t) => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); const k = m[2]; return k && D[k] !== undefined ? m[1] + D[k] + m[3] : null; };
const skipNode = (n) => { const p = n.parentElement; return !p || SKIP_TAG.has(p.tagName) || p.matches('label.f,#dlgForm .f') || p.closest('[data-noi18n],.doc .m'); };
function trText(n) { if (skipNode(n)) return; const r = lookup(n.nodeValue); if (r != null && r !== n.nodeValue) n.nodeValue = r; }
function trAttrs(el) { for (const a of ['title', 'aria-label']) { const v = el.getAttribute && el.getAttribute(a); if (v) { const r = lookup(v); if (r != null) el.setAttribute(a, r); } } }
function walk(root) {
  if (root.nodeType === 3) return trText(root);
  if (root.nodeType !== 1) return;
  trAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n; while ((n = w.nextNode())) { if (n.nodeType === 3) trText(n); else trAttrs(n); }
}
export async function initLang() {
  try { LANG = ((await chrome.storage.local.get('settings')).settings || {}).lang || 'bn'; } catch { LANG = 'bn'; }
  if (LANG !== 'en') return;
  document.documentElement.lang = 'en';
  walk(document.body);
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') trText(m.target); else m.addedNodes.forEach(walk); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
