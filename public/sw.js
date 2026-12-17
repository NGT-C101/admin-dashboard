// عامل الخدمة لتطبيق NGT: لا يخزّن أي صفحة أو بيانات (المنصة تحوي بيانات حساسة)،
// وإنما يعرض صفحة «لا يوجد اتصال» عند انقطاع الإنترنت فقط.
const CACHE = "ngt-shell-v4";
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

// إشعارات الجوال: النص عام دائماً (نوع الإشعار فقط)، والتفاصيل داخل المنصة
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const title = d.title || "NGT";
  const href = typeof d.href === "string" && d.href.startsWith("/") ? d.href : "/notifications";
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: d.body || "لديك إشعار جديد",
      icon: typeof d.icon === "string" && /^\/app\/[a-z0-9-]+\.png$/.test(d.icon) ? d.icon : "/app/icon-192.png",
      badge: "/app/icon-192.png",
      dir: "rtl",
      lang: "ar",
      tag: d.tag || "ngt",
      renotify: true,
      data: { href },
    }),
    "setAppBadge" in self.navigator && typeof d.badge === "number" ? self.navigator.setAppBadge(d.badge).catch(() => {}) : Promise.resolve(),
  ]));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.href) || "/notifications", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) return win.focus().then((w) => (w || win).navigate(url));
      return self.clients.openWindow(url);
    }),
  );
});
