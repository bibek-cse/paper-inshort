/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
// PaperInShot service worker: app shell = stale-while-revalidate; never touches third-party API traffic.
const C = 'rr-v61';
const V = '?v=20261224r';   // keep in sync with the ?v= tags in index.html
const SHELL = ['./', 'index.html', 'classic.html', 'manifest.json','assets/api.js?v=math3','assets/story.js?v=math3','assets/papers.js?v=math3','assets/store.js?v=archive1','assets/library.js?v=archive1', 'assets/reader.js?v=story2','assets/reader.css?v=archive1','assets/app.js?v=edge1','assets/edge.js?v=1','assets/for-you.js?v=1', ...['assets/style.css', 'assets/jobs.css', 'assets/mobile.css', 'assets/design.css', 'assets/method.js', 'assets/evidence.js', 'assets/jobs.js', 'assets/learn.js', 'assets/venue.js', 'assets/venues.js',
  'assets/vendor/js-yaml.min.js'].map(f => f + V), 'assets/icons/icon-192.png', 'data/feed.json', 'data/concepts.json', 'data/cse.json', 'data/live.json', 'data/jobs.json', 'data/conferences.json', 'data/sota.json'];
const BOOK = ['assets/vendor/wllama-2.3.7.js','data/acm/3767308.3836542.json','v2.html','v2.webmanifest','assets/vendor/katex/katex.min.js','assets/vendor/katex/katex.min.css',
  'assets/scholar.js?v=book6','assets/scholar.css?v=2',
  ...['learn.js','pdffig.js','formula.js','book.js','book.css'].map(f=>'assets/'+f+'?v=book6')];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL).then(()=>Promise.allSettled(BOOK.map(path=>c.add(path)))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && /^rr-v[0-9]+$/.test(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // figures of saved papers: from the internet, or the saved copy when offline
  if (e.request.method === 'GET' && e.request.destination === 'image' && /(^|\.)arxiv\.org$/.test(u.hostname)) {
    e.respondWith(caches.open('pis-figs').then(c=>c.match(e.request.url)).catch(()=>null).then(r=>r||fetch(e.request))); return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // diagrams cut from open-access PDFs live only on this device
  if (u.pathname.includes('/figs/pdf/')) { e.respondWith(caches.open('pis-figs').then(c => c.match(e.request.url)).then(r => r || new Response('', { status: 404 }))); return; }
  // Network first (always the newest version when online), cached copy only when offline
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('notificationclick', event => {
  if (event.notification.data?.tab !== 'jobs') return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('./#jobs', self.registration.scope).href));
});
