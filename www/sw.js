/* SmartFlow PWA service worker — network-first cho HTML/JS/CSS để luôn cập nhật,
   cache-first cho ảnh/font; bỏ qua /api (native-api.js xử lý). */
var CACHE = "smartflow-v2";
var CORE = ["./index.html", "./pwa.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var u = new URL(req.url);
  if (u.origin !== location.origin) return;
  if (u.pathname.indexOf("/api/") >= 0) return;

  var path = u.pathname.toLowerCase();
  var isCode = req.mode === "navigate" || /\.(html|js|css|json|webmanifest)$/.test(path);

  if (isCode) {
    e.respondWith(
      fetch(req).then(function (resp) {
        try { var cp = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } catch (err) {}
        return resp;
      }).catch(function () { return caches.match(req); })
    );
  } else {
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (resp) {
          try { var cp = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } catch (err) {}
          return resp;
        }).catch(function () { return hit; });
      })
    );
  }
});