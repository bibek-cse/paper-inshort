/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
/* Offline library. Every opened paper is kept in the app's own storage (IndexedDB) and, once the user has picked a folder
   (e.g. on the SD card), also written there as normal files: papers/<title>/{paper.html, paper.json, fig1.png …}. */
(() => {
const RR = window.RR, PKEY = 'rr_profile_v1', FIGS = 'pis-figs';
const D = RR.disk = { supported: 'showDirectoryPicker' in window, dir: null, name: '', state: 'none', index: {}, error: '', onchange: null };   // state: none | ask | on
const fresh = !localStorage.getItem(PKEY);   // no likes/stars here yet (new install, or the browser cleared its data)
const changed = () => { try { D.onchange && D.onchange(); } catch (e) { console.warn("PaperInShot storage", e); } };

// ---- IndexedDB
let dbp;
const db = () => dbp = dbp || new Promise((ok, no) => { const r = indexedDB.open('paperinshot', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('papers'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (st, mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const get = (st, k) => tx(st, 'readonly', o => o.get(k)), put = (st, k, v) => tx(st, 'readwrite', o => o.put(v, k));

D.pdfDB={
  read:key=>get('kv','pdf:'+key),
  write:(key,value)=>put('kv','pdf:'+key,value),
  remove:key=>tx('kv','readwrite',o=>o.delete('pdf:'+key))
};

// ---- files
const write = async (dir, name, data) => { const h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable(); try { await w.write(data); await w.close(); } catch(e) { await w.abort().catch(()=>{}); throw e; } };
const readText = async (dir, name) => { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { return null; } };
const readJSON = async (dir, name) => { try { return JSON.parse(await readText(dir, name)); } catch (e) { return null; } };
const hash = s => { let h = 5381; for (const c of String(s)) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const slugOf = it => (it.title || 'paper').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').slice(0, 8).join('-').slice(0, 60) + '-' + hash(it.id);
const paperDir = async (slug, create) => (await D.dir.getDirectoryHandle('papers', { create })).getDirectoryHandle(slug, { create });

let chain = Promise.resolve();   // one write at a time: phones and SD cards are slow
const serial = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const fail = e => { if (e?.name === 'NotAllowedError') D.state = 'ask'; else D.error = e?.name === 'QuotaExceededError' ? 'The SD card is full.' : 'Could not write to the folder (' + (e?.name || 'error') + ').'; changed(); };

// ---- readable offline copy of one paper
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(rec) {
  const it = rec.it, f = rec.fig, T = f?.sec || rec.text || {}, x = f || rec.text || {}, t = s => esc(RR.mdPlain(s));
  const sec = (h, b) => b ? `<h2>${h}</h2>${b}` : '', list = a => a?.length ? `<ul>${a.map(s => `<li>${t(s)}</li>`).join('')}</ul>` : '', url = RR.safeUrl(it.url || '');
  const figs = (f?.figs || []).map(g => { const src = (g.srcs || [g.src]).map(u => rec.files?.[u] || RR.safeUrl(u));
    return `<figure>${src.map(u => `<img src="${esc(u)}" alt="Figure ${g.n}">`).join('')}<figcaption><b>Figure ${g.n}.</b> ${t(g.caption)}</figcaption></figure>`; }).join('');
  const tabs = (x.tables || []).map(b => `<h3>Table ${b.n}. ${t(b.caption)}</h3><div class="t"><table>${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(it.title)}</title>
<style>body{font:17px/1.6 Georgia,serif;max-width:720px;margin:auto;padding:20px;color:#1a1a1a;background:#fff}h1{line-height:1.25}h2{margin-top:2em}img{max-width:100%}figure{margin:24px 0}figcaption{font-size:14px;color:#444}.t{overflow-x:auto}td{border:1px solid #bbb;padding:4px 8px;font-size:14px}</style></head><body>
<h1>${esc(it.title)}</h1><p>${esc(it.authors || '')}<br>${esc([it.venue, it.year].filter(Boolean).join(', '))}</p>${url ? `<p><a href="${esc(url)}">Original paper</a></p>` : ''}
${sec('Abstract', it.abstract ? `<p>${t(it.abstract)}</p>` : '')}${sec('Problem', list(T.problem))}${sec('Contributions', list(T.contrib))}${sec('Related work', list(T.lit?.map(c => (c.theme ? c.theme + ': ' : '') + c.text)))}
${sec('Figures', figs)}${sec('Tables', tabs)}${sec('Results', list(T.findings))}${sec('Limitations', x.limitations ? `<p>${t(x.limitations)}</p>` : '')}${sec('Conclusion', x.conclusion ? `<p>${t(x.conclusion)}</p>` : '')}
<p><small>Saved by PaperInShot for personal reading. Paper content belongs to its authors and publisher.</small></p></body></html>`;
}

// ---- save one paper: app storage first, then the folder
const grab = async u => { const cached=await window.caches?.match(u,{cacheName:FIGS}).catch(()=>null); if(cached?.ok)return cached.blob(); const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); try { const r = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }); if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw 0; if(window.caches){const copy=r.clone();caches.open(FIGS).then(cache=>cache.put(u,copy)).catch(()=>{});} return await r.blob(); } finally { clearTimeout(t); } };
const IMG = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
async function writePaper(rec) {   // needs state 'on'
  const slug = slugOf(rec.it), dir = await paperDir(slug, true); rec.files = rec.files || {};
  const urls = [...new Set((rec.fig?.figs || []).flatMap(g => g.srcs || [g.src]).filter(Boolean))].slice(0, navigator.connection?.saveData?0:12);
  for (const [k, u] of urls.entries()) {
    if (rec.files[u]) continue;
    let b; try { b = await grab(u); } catch (e) { continue; }   // this image host doesn't let web apps copy the file
    const name = `fig${k + 1}.${IMG[b.type.split(';')[0]] || 'png'}`; await write(dir, name, b); rec.files[u] = name;
  }
  await write(dir, 'paper.html', page(rec)); await write(dir, 'paper.json', JSON.stringify(rec));
  return slug;
}
async function keepFigures(rec) {   // offline copy inside the app (served by the service worker)
  if (!window.caches || !rec.fig?.figs?.length || !navigator.onLine || navigator.connection?.saveData) return; const c = await caches.open(FIGS);
  for (const u of [...new Set((rec.fig?.figs || []).flatMap(g => g.srcs || [g.src]).filter(Boolean))].slice(0, 24)) {
    if (await c.match(u)) continue;   // kept even when the card has the file: Android may not let us read the card next time
    const o = { credentials: 'omit', referrerPolicy: 'no-referrer', ...(AbortSignal.timeout ? {signal:AbortSignal.timeout(10000)}:{}) };
    try { const x = await fetch(u, { ...o, mode: 'cors' }); if (x.ok) await c.put(u, x); } catch (e) { try { await c.put(u, await fetch(u, { ...o, mode: 'no-cors' })); } catch (e2) {} }
  }
  const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 400))) await c.delete(k);
}
// Keep optional image traffic out of the metadata write queue. Prefer recent papers.
const pendingFigures = new Map();
let copying=false;
async function scheduleFigures(id,r){
  if(!r.fig?.figs?.length)return;
  pendingFigures.set(id,r);
  if(pendingFigures.size>6)pendingFigures.delete(pendingFigures.keys().next().value);
  if(copying)return;
  copying=true;
  try{
    while(pendingFigures.size){
      const [key,rec]=pendingFigures.entries().next().value;
      pendingFigures.delete(key);
      await keepFigures(rec).catch(()=>{});
    }
  }finally{copying=false;}
}
const saveIndex = async () => { await put('kv', 'index', D.index); if (D.state === 'on') await write(D.dir, 'index.json', JSON.stringify(D.index)); };
D.has = id => !!D.index[id];
D.save = rec => serial(async () => {
  const id = rec.it.id, old = D.index[id]; let r = { it: rec.it, sum: rec.sum, fig: rec.fig || null, text: rec.text || null, s2: rec.s2 || null, related: (rec.related || []).slice(0, 20), t: Date.now() };
  const prev = old && await get('papers', id); if (prev) { if (!r.fig && !r.text) Object.assign(r, { sum: prev.sum, fig: prev.fig, text: prev.text, s2: prev.s2, related: prev.related }); r.files = prev.files; r.pdf = prev.pdf; }
  const entry = { it: rec.it, t: r.t, slug: '', figs: r.fig?.figs?.length || 0 };
  await put('papers', id, r);
  const richer = !prev || (!!(r.fig || r.text) && !(prev.fig || prev.text));   // the card still has the short version
  D.index[id] = { ...entry, slug: old?.slug || '', stale: !!old?.stale || richer };
  if (D.state === 'on') { try { D.index[id].slug = await writePaper(r); D.index[id].stale = false; D.index[id].pdf = !!r.pdf; D.error = ''; await put('papers', id, r); } catch (e) { fail(e); } }
  if (D.state !== 'on') scheduleFigures(id,r);
  try { await saveIndex(); } catch (e) { fail(e); }
  changed(); return D.index[id];
});
D.get = async id => {
  const e = D.index[id]; if (!e) return null;
  let r = await get('papers', id).catch(() => null);
  if (!r && e.slug && D.state === 'on') { try { r = await readJSON(await paperDir(e.slug), 'paper.json'); } catch (x) {} }
  if (r?.fig) r.fig = JSON.parse(RR.fixFigUrls(JSON.stringify(r.fig)));   // copies saved before the image-address fix

  return r || null;
};
D.figures = async rec => {   // figure url → object URL of the file in the folder
  const out = {}, e = D.index[rec.it.id]; if (D.state !== 'on' || !e?.slug || !rec.files) return out;
  try { const dir = await paperDir(e.slug); for (const [u, n] of Object.entries(rec.files)) { try { out[u] = URL.createObjectURL(await (await dir.getFileHandle(n)).getFile()); } catch (x) {} } } catch (x) {}
  return out;
};
D.list = () => Object.values(D.index).sort((a, b) => b.t - a.t).map(e => e.it);
D.counts = () => { const a = Object.values(D.index); return { all: a.length, folder: a.filter(e => e.slug && !e.stale).length }; };

// ---- likes, stars and interests (never the API keys: files on an SD card can be read by other apps)
let lastProfile = '';
D.backup = () => { const p = localStorage.getItem(PKEY) || ''; if (D.state !== 'on' || D.restoredProfile || !p || p === lastProfile) return; serial(async () => { await write(D.dir, 'paperinshot-backup.json', JSON.stringify({ [PKEY]: p })); lastProfile = p; }).catch(fail); };
D.restoredProfile = null;   // set when the folder holds a backup (the Android app writes the same file)

async function attach(restore) {   // folder is readable and writable: merge what is in it, then copy over what is missing
  D.state = 'on'; D.error = '';
  await serial(async () => {
    const idx = await readJSON(D.dir, 'index.json');
    if (idx && typeof idx === 'object') for (const [id, e] of Object.entries(idx)) if (e?.it?.id === id && e.it.title && (!D.index[id] || (!D.index[id].slug && e.slug))) D.index[id] = { ...e, ...(D.index[id] || {}), slug: e.slug };
    if (!restore && !fresh) return;
    let b = await readJSON(D.dir, 'paperinshot-backup.json');
    if (!b) { try { b = await readJSON(await D.dir.getDirectoryHandle('PaperInShot'), 'paperinshot-backup.json'); } catch (e) {} }
    try { const p = JSON.parse(b?.[PKEY]); if (p && typeof p === 'object') D.restoredProfile = p; } catch (e) {}
  });
  changed(); if (!D.restoredProfile) D.backup();   // never overwrite a backup the app hasn't merged yet
  serial(async () => {
    for (const [id, e] of Object.entries(D.index)) { if ((e.slug && !e.stale) || D.state !== 'on') continue; const r = await get('papers', id); if (r) { e.slug = await writePaper(r); e.stale = false; await put('papers', id, r); changed(); } }
    await saveIndex();
  }).catch(fail);
}
D.choose = async () => {   // must run from a tap
  const dir = await window.showDirectoryPicker({ id: 'paperinshot', mode: 'readwrite' });
  if (await dir.requestPermission({ mode: 'readwrite' }) !== 'granted') throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
  const probe = 'ok ' + Date.now(); await write(dir, 'paperinshot-test.txt', probe);   // some cards/folders refuse writes: find out now
  if (await readText(dir, 'paperinshot-test.txt') !== probe) throw new Error('The folder did not keep the test file');
  await dir.removeEntry('paperinshot-test.txt').catch(() => {});
  for (const e of Object.values(D.index)) e.slug = '';   // new folder: everything is copied again
  for (const id of Object.keys(D.index)) { const r = await get('papers', id); if (r?.files) { delete r.files; delete r.pdf; await put('papers', id, r); } }
  D.dir = dir; D.name = dir.name; lastProfile = ''; await put('kv', 'dir', dir); await attach(true);
};
D.reconnect = async () => { if (D.state !== 'ask' || !D.dir) return; if (await D.dir.requestPermission({ mode: 'readwrite' }).catch(() => '') === 'granted') await attach(); };
D.clear = () => serial(async () => {   // delete every offline copy, in the app and in the folder
  pendingFigures.clear(); D.index = {}; await tx('papers', 'readwrite', o => o.clear()); await window.caches?.delete(FIGS);
  if (D.state === 'on') { try { await D.dir.removeEntry('papers', { recursive: true }); } catch (e) { if (e.name !== 'NotFoundError') fail(e); } }
  await saveIndex(); changed();
});
D.forget = async () => { D.dir = null; D.name = ''; D.state = 'none'; await tx('kv', 'readwrite', o => o.delete('dir')); changed(); };
D.ready = (async () => {
  try {
    D.index = await get('kv', 'index') || {}; D.dir = D.supported ? await get('kv', 'dir') || null : null;
    if (!await get('kv', 'figfix1')) {   // once: repair stored image addresses and copy those papers to the card again
      for (const [id, e] of Object.entries(D.index)) { const r = await get('papers', id); if (!r?.fig) continue; r.fig = JSON.parse(RR.fixFigUrls(JSON.stringify(r.fig))); await put('papers', id, r); e.stale = !!e.slug; }
      await put('kv', 'index', D.index); await put('kv', 'figfix1', 1);
    }
    navigator.storage?.persist?.().catch(() => {});   // ask the browser not to clear the saved papers
    if (D.dir) { D.name = D.dir.name; D.state = 'ask'; if (await D.dir.queryPermission({ mode: 'readwrite' }) === 'granted') attach(); }
  } catch (e) {}
  changed();
})();
})();
