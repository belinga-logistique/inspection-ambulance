// Inspection ambulance — service worker : ouverture hors ligne de l'application.
// Les données (Supabase) ne passent jamais par le cache : elles sont gérées par l'application.
const VERSION = '2.14.0';
const CACHE_APP = 'insp-app-' + VERSION;
const CACHE_LIB = 'insp-lib-1';
const APP = ['./', './index.html', './manifest.webmanifest', './icone.svg', './icone-192.png', './icone-512.png', './polices/space-grotesk-latin-500-normal.woff2', './polices/space-grotesk-latin-700-normal.woff2'];
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_APP).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('insp-app-') && k !== CACHE_APP) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'activer') self.skipWaiting(); if (e.data === 'cloche ?') e.ports[0]?.postMessage('oui'); });

// Cloche des coordinateurs : message à chaque nouvelle inspection, même application fermée.
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* message vide */ }
  e.waitUntil(self.registration.showNotification(m.titre || '🚑 Nouvelle inspection', {
    body: m.corps || 'Une ambulance vient d’être inspectée.', icon: './icone-192.png', tag: m.tag || 'inspection', renotify: true,
    vibrate: [250, 120, 250], lang: 'fr', data: { url: m.url || './#/superviseur' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const cible = new URL(e.notification.data?.url || './#/superviseur', self.registration.scope).href;
  e.waitUntil((async () => {
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (!c.url.startsWith(self.registration.scope)) continue;
      try { await c.focus(); await c.navigate(cible); return; } catch { /* fenêtre suivante */ }
    }
    await self.clients.openWindow(cible);
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.href === LIB) {   // bibliothèque du temps réel (superviseur) : cache d'abord
    e.respondWith(caches.open(CACHE_LIB).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/jspdf-lib.js')) {   // création des PDF (superviseur) : gardée après la première utilisation
    e.respondWith(caches.open(CACHE_LIB).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (req.mode === 'navigate') {   // page : réseau d'abord (dernière version), sinon copie hors ligne
    e.respondWith(fetch(req).then((r) => { if (r.ok) caches.open(CACHE_APP).then((c) => c.put('./index.html', r.clone())); return r; })
      .catch(async () => (await caches.match('./index.html')) || (await caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
