// Tesseract worker-এর মোড়ক: tessdata-র কনফিগের নিরীহ "Parameter not found" সতর্কবার্তা
// Chrome-এর এক্সটেনশন Errors তালিকায় ঢুকে যায়; এখানে সেটি ছেঁকে ফেলা হয়। OCR-এর কাজে কোনো পরিবর্তন নেই।
(function () {
  const quiet = (fn) => function () {
    const m = String(arguments[0] == null ? '' : arguments[0]);
    if (/Parameter not found/i.test(m)) return;
    return fn.apply(console, arguments);
  };
  console.error = quiet(console.error); console.warn = quiet(console.warn);
  importScripts(new URL('../lib/ocr/worker.min.js', self.location.href).href);
})();
