// Service worker des applis Pronos et Vestiaire : le site reste consultable hors connexion
// (dernière version vue), sans jamais servir une page périmée quand le réseau répond.
// Seules les ressources du site sont gérées ; Supabase et Score'n'co passent toujours par le réseau.
'use strict';
var CACHE = 'sms-applis-v4';
var COQUILLE = ['pronostics.html', 'assets/style.css', 'assets/pronos.js', 'assets/site.js', 'assets/vendor/supabase.js', 'assets/img/logo.png', 'assets/img/app-192.png', 'appli.html', 'assets/appli.js', 'vestiaire.html', 'assets/vestiaire.js'];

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
    return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('pronostics.html'); });
  }));
});

// Notifications du Vestiaire (envoyées par la fonction Supabase vestiaire-push)
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { texte: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titre || 'Vestiaire SMS', {
    body: d.texte || '',
    icon: 'assets/img/app-192.png',
    badge: 'assets/img/app-192.png',
    tag: d.tag || 'vestiaire',
    renotify: true,
    data: { url: d.url || 'vestiaire.html' }
  }));
});
// Toucher la notification : on revient sur le vestiaire déjà ouvert, sinon on l'ouvre
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var cible = new URL((e.notification.data && e.notification.data.url) || 'vestiaire.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (fenetres) {
    var f = fenetres.find(function (c) { return c.url.split('#')[0] === cible.split('#')[0]; });
    if (f) return f.focus().then(function (c) { return c && c.navigate ? c.navigate(cible) : c; });
    return self.clients.openWindow(cible);
  }));
});
