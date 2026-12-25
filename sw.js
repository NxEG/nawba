/* نَوبَة — service worker. كاش مستقل باسم nawba- عشان مايتعارضش مع تطبيقات تانية على نفس النطاق. */
var CACHE = 'nawba-v7';
var ASSETS = ['./', './index.html', './styles.css?v=bf0fe14e', './app.js?v=b2c6c2b9', './manifest.webmanifest', './icon.svg', './privacy.html'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('nawba-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { console.error(err); return; }
  if (url.origin !== self.location.origin) return;
  var isStatic = /\.(png|jpe?g|svg|webp|ico|woff2?|ttf)$/i.test(url.pathname);
  if (isStatic) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function (err) { console.error(err); }); }
        return res;
      });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function (err) { console.error(err); }); }
    return res;
  }).catch(function (err) {
    console.error(err);
    return caches.match(req).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    });
  }));
});
