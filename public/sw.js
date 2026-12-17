// عامل الخدمة لتطبيق NGT: لا يخزّن أي صفحة أو بيانات (المنصة تحوي بيانات حساسة)،
// وإنما يعرض صفحة «لا يوجد اتصال» عند انقطاع الإنترنت فقط.
const CACHE = "ngt-shell-v2";
const SHELL = ["/offline.html", "/app/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  // أيقونة صفحة «لا يوجد اتصال» من المخزن المؤقت (ملفات عامة لا تحوي بيانات)
  const path = new URL(req.url).pathname;
  if (SHELL.includes(path) && path !== "/offline.html") { e.respondWith(caches.match(path).then((r) => r || fetch(req))); return; }
  if (req.mode !== "navigate") return; // كل ما عدا فتح الصفحات يمر للشبكة كما هو
  e.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
});
