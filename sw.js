/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
// PaperInShot service worker: app shell = stale-while-revalidate; never touches third-party API traffic.
const C = 'rr-v65';
const V = '?v=20261224r';   // keep in sync with the ?v= tags in index.html
const SHELL = ['./', 'classic.html', 'v2.html','assets/latest.js', 'manifest.json','assets/api.js?v=auto1','assets/story.js?v=math3','assets/papers.js?v=method1','assets/store.js?v=archive1','assets/library.js?v=archive1', 'assets/reader.js?v=method1','assets/reader.css?v=method1','assets/app.js?v=explain1','assets/edge.js?v=2','assets/explain.js?v=1','assets/vendor/wllama-4.1.0.js','assets/evidence.js?v=smart2','assets/for-you.js?v=1', ...['assets/style.css', 'assets/jobs.css', 'assets/mobile.css', 'assets/design.css', 'assets/method.js',  'assets/jobs.js', 'assets/learn.js', 'assets/venue.js', 'assets/venues.js',
  'assets/vendor/js-yaml.min.js'].map(f => f + V), 'assets/icons/icon-192.png', 'data/feed.json', 'data/concepts.json', 'data/cse.json', 'data/live.json', 'data/diagrams.json', 'data/jobs.json', 'data/conferences.json', 'data/sota.json'];
const OPTIONAL = ['data/acm/3767308.3836542.json','assets/vendor/pdfjs/pdf.min.mjs','assets/vendor/pdfjs/pdf.worker.min.mjs'];
const BOOK = ['assets/pdffig.js?v=smart2','assets/pdf-compat.mjs','assets/pdf-worker.mjs','assets/pdf-runtime.mjs','assets/vendor/wllama-2.3.7.js','assets/vendor/katex/katex.min.js','assets/vendor/katex/katex.min.css',
  'assets/scholar.js?v=explain1','assets/scholar.css?v=3',
  ...['learn.js','formula.js','book.js','book.css'].map(f=>'assets/'+f+'?v=book6')];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll([...SHELL,...BOOK]).then(()=>Promise.allSettled(OPTIONAL.map(path=>c.add(path)))))); self.skipWaiting(); });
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
  // Only respond to this app's resources. Canonicalize old installed shortcuts offline.
  if(!u.href.startsWith(self.registration.scope))return;
  const navigation=e.request.mode==='navigate';
  const appRoot=new URL(self.registration.scope).pathname;
  if(navigation && ['classic.html','v2.html','index.html'].includes(u.pathname.slice(appRoot.length))){
    e.respondWith(Response.redirect(self.registration.scope+u.search,302));return;
  }
  // Reuse immutable, revisioned assets. HTML and paper data stay network-first.
  if(!navigation && u.searchParams.has('v') && u.pathname.startsWith(appRoot+'assets/')){
    e.respondWith(caches.open(C).then(async cache=>(await cache.match(e.request))||fetch(e.request)));
    return;
  }
  const response=fetch(e.request,{cache:'no-cache'});
  // Keep the cache write alive without making rendering wait for storage.
  const fresh=response.then(r=>r.ok ? r.clone() : null);
  e.waitUntil(fresh.then(async r=>{
    if(r && !navigation)await (await caches.open(C)).put(e.request,r);
  }).catch(()=>{}));
  e.respondWith(response.catch(async()=>{
    const cache=await caches.open(C);
    return await cache.match(navigation?'./':e.request,{ignoreSearch:true}) || Response.error();
  }));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('notificationclick', event => {
  if (event.notification.data?.tab !== 'jobs') return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('./#jobs', self.registration.scope).href));
});
