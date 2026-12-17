/* صديقك لتنظيم يومك — service worker
   VERSION بيتغير مع كل تحديث، فأي تعديل بيوصل لكل الأجهزة أوتوماتيك. */
const VERSION = '20261217-4';
const CACHE = 'dayorg-' + VERSION;
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './app.css',
  './app.js',
  './pwa.js',
  './push.js',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './cairo-arabic.woff2',
  './cairo-latin.woff2',
  './cairo-latin-ext.woff2'
];

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(function (url) {
      return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.map(function (k) {
      if (k.indexOf('dayorg-') === 0 && k !== CACHE) return caches.delete(k);
      return null;
    }));
    await self.clients.claim();
  })());
});

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () { reject(new Error('timeout')); }, ms);
    promise.then(function (r) { clearTimeout(timer); resolve(r); },
                 function (e) { clearTimeout(timer); reject(e); });
  });
}

async function navigationResponse(request, url, scopePath) {
  const isApp = (url.pathname === scopePath || url.pathname === scopePath + 'index.html');
  try {
    const res = await withTimeout(fetch(request), 7000);
    if (isApp && res && res.ok) {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      cache.put('./index.html', copy);
    }
    return res;
  } catch (e) {
    if (!isApp) return Response.error();
    const cache = await caches.open(CACHE);
    const cached = (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">' +
      '<title>مفيش اتصال</title><body style="font-family:Tahoma,sans-serif;padding:24px;text-align:center">' +
      '<h1 style="font-size:19px">مفيش اتصال بالإنترنت</h1>' +
      '<p>افتح الصفحة تاني وانت متصل عشان التطبيق يتحفظ على الموبايل.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then(function (res) {
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  }).catch(function () { return null; });
  return cached || (await network) || Response.error();
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.slice(-6) === '/sw.js') return;
  if (request.mode === 'navigate') {
    const scopePath = new URL(self.registration.scope).pathname;
    event.respondWith(navigationResponse(request, url, scopePath));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});

/* ---------- web push (إشعار والمهمة معادها جان / التطبيق مقفول) ---------- */
self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  var title = (data && data.title) || 'صديقك لتنظيم يومك';
  var opts = {
    body: (data && data.body) || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    vibrate: [300, 120, 300],
    tag: (data && data.tag) || 'dayorg-due',
    renotify: true,
    lang: 'ar',
    dir: 'rtl',
    data: { url: './' }
  };
  event.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil((async function () {
    var list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf(self.registration.scope) === 0) {
        try { await list[i].focus(); } catch (e) {}
        return;
      }
    }
    await clients.openWindow(self.registration.scope);
  })());
});
