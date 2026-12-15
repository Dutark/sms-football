// Service worker de l'appli Pronos : le site reste consultable hors connexion
// (dernière version vue), sans jamais servir une page périmée quand le réseau répond.
// Seules les ressources du site sont gérées ; Supabase et Score'n'co passent toujours par le réseau.
'use strict';
var CACHE = 'sms-pronos-v2';
var COQUILLE = ['pronostics.html', 'assets/style.css', 'assets/pronos.js', 'assets/site.js', 'assets/vendor/supabase.js', 'assets/img/logo.png', 'assets/img/app-192.png', 'appli.html', 'assets/appli.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(COQUILLE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Réseau d'abord, cache en secours
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (rep) {
    if (rep.ok) { var copie = rep.clone(); void caches.open(CACHE).then(function (c) { return c.put(req, copie); }); }
    return rep;
  }).catch(function () {
    return caches.match(req).then(function (r) { return r || caches.match('pronostics.html'); });
  }));
});
