/* SmartFlow PWA service worker — cache vỏ app, bỏ qua /api (do native-api.js xử lý). */
var CACHE = "smartflow-v1";
var CORE = ["./index.html", "./pwa.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var u = new URL(req.url);
  if (u.origin !== location.origin) return;
  if (u.pathname.indexOf("/api/") >= 0) return;
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (resp) {
        try { var cp = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); } catch (err) {}
        return resp;
      }).catch(function () { return hit; });
    })
  );
});