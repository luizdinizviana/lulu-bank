/* Lulu Bank — service worker: funciona offline e recebe o push do aluguel. */
var CACHE = 'lulu-bank-v2';
var ARQUIVOS = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'js/config.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'
];

importScripts('js/config.js');
var CFG = self.LULU_CONFIG || {};

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Arquivos do app: rede primeiro (pega atualizações), cache se estiver sem internet.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(function (res) {
      var copia = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copia); });
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); });
    })
  );
});

// ----- Push via Firebase Cloud Messaging -----
if (CFG.FIREBASE && CFG.FIREBASE.apiKey) {
  importScripts(
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js'
  );
  firebase.initializeApp(CFG.FIREBASE);
  firebase.messaging().onBackgroundMessage(function (msg) {
    var d = msg.data || {};
    return self.registration.showNotification(d.titulo || 'Lulu Bank', {
      body: d.corpo || '',
      icon: 'icons/icon-192.png',
      tag: 'aluguel',
      renotify: true,
      requireInteraction: true,
      data: { link: d.link || './#aluguel' }
    });
  });
}

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var alvo = new URL((e.notification.data && e.notification.data.link) || './#aluguel', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].url.indexOf(self.registration.scope) === 0) {
        lista[i].navigate(alvo);
        return lista[i].focus();
      }
    }
    return self.clients.openWindow(alvo);
  }));
});
