/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved. See LICENSE.
 */
/* Original figures from an open-access PDF.
   Some diagrams exist only in the PDF: the web version dropped them, or the paper has no web version.
   This finds "Figure N:" captions, cuts out the picture above each one and keeps it on this device. */
window.PdfFigures = (() => {
  'use strict';
  const RR = window.RR, STORE = 'pis-figs', LIMIT = 40 * 1024 * 1024;
  const CAP = /^(?:Figure|Fig\.?|FIGURE|FIG\.?)\s*(\d{1,2})\s*[.:|–—-]?\s*(\S.*)?$/;
  const CODE = /\/\/ |:=|[{};]\s*$|[=!]=|\+\+/;               // a program listing printed as a figure is not running text
  const RAISED = Object.fromEntries([...'0123456789+-−–'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻'][i]]));
  const slug = p => String(window.PaperPDF?.mm?.(p) ? PaperPDF.identity(p) : p.arxiv || p.doi || p.id).toLowerCase().replace(/[^a-z0-9.]+/g, '-').slice(0, 80);
  const key = p => 'pdffig3:' + slug(p), live = new Map(), busy = new Map();
  const plain = l => l.s.replace(/\d+/g, '').trim() + '|' + Math.round(l.y / 3);
  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

  /* Text lines of a page, top to bottom, with y measured from the top. A wide gap starts a new line (columns, labels). */
  function lines(items, vp) {
    const T = items.filter(i => i.str && i.str.trim()).map(i => {
      const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]), h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 8;
      return { x, y, h, w: i.width, s: i.str, f: i.fontName, turned: Math.abs(i.transform[1]) > Math.abs(i.transform[0]) };
    }).filter(t => !t.turned).sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const t of T) {
      const row = rows.slice(-6).find(r => Math.abs(r.y - t.y) < Math.min(r.h, t.h) * .45);
      if (row) row.t.push(t); else rows.push({ y: t.y, h: t.h, t: [t] });
    }
    const out = [];
    for (const r of rows) {
      r.t.sort((a, b) => a.x - b.x);
      let cur = null;
      for (const t of r.t) {
        if (cur && t.x - cur.x2 < Math.max(cur.h, t.h) * 1.15) { cur.s += (t.x - cur.x2 > t.h * .12 && !/\s$/.test(cur.s) ? ' ' : '') + t.s; cur.x2 = Math.max(cur.x2, t.x + t.w); cur.h = Math.max(cur.h, t.h); if (t.s.length > cur.fl) { cur.f = t.f; cur.fl = t.s.length; } }
        else out.push(cur = { x1: t.x, x2: t.x + t.w, y: t.y, h: t.h, s: t.s, f: t.f, fl: t.s.length });
      }
    }
    // a raised exponent sits on its own row and splits the line around it: join "10" + "-6" + "is kept" again
    const gone = new Set();
    for (const e of out) {
      if (e.s.length > 6 || e.x2 - e.x1 > 24) continue;
      const a = out.find(l => l !== e && !gone.has(l) && e.h < l.h * .85 && l.y - e.y > l.h * .15 && l.y - e.y < l.h * .65 && Math.abs(e.x1 - l.x2) < l.h * .3); if (!a) continue;
      const up = [...e.s].map(c => RAISED[c] || '').join(''); a.s += up; a.x2 = e.x2; gone.add(e);
      const b = out.find(l => l !== a && !gone.has(l) && Math.abs(l.y - a.y) < 1.5 && Math.abs(l.h - a.h) < a.h * .06 && l.x1 >= a.x2 - 1 && l.x1 - a.x2 < a.h * 1.15);
      if (b) { a.s += (b.x1 - a.x2 > a.h * .12 ? ' ' : '') + b.s; a.x2 = b.x2; gone.add(b); }
    }
    return out.filter(l => !gone.has(l)).map(l => ({ ...l, s: l.s.replace(/\s+/g, ' ').trim() }));
  }

  /* Where is the picture that belongs to each caption? */
  function locate(L, W, H, body, first, heads, fonts) {
    const prose = l => fonts.has(l.f) && Math.abs(l.h - body) < body * .14;     // set in the type of the paper, not of a drawing
    const text = L.filter(l => Math.abs(l.h - body) < body * .12 && l.x2 - l.x1 > W * .2 && /[a-z]{3}/.test(l.s));
    const left = text.length > 3 ? Math.min(...text.map(l => l.x1)) : W * .15, right = text.length > 3 ? Math.max(...text.map(l => l.x2)) : W * .85, mid = (left + right) / 2;
    const two = text.filter(l => l.x2 < mid + 8 || l.x1 > mid - 8).length > text.length * .6 && text.some(l => l.x1 > mid - 8);
    const out = [], caps = [];
    for (const l of L) {
      const m = l.s.match(CAP);
      if (!m || !(/^(?:Figure|Fig\.?|FIGURE|FIG\.?)\s*\d+\s*[.:|–—-]/.test(l.s) || !m[2]) || caps.some(o => o.n === +m[1])) continue;
      // a label on its own ("Figure 4.") continues in the next piece of the same row
      const tail = l.s.length < 14 && L.find(k => k !== l && Math.abs(k.y - l.y) < 1.5 && Math.abs(k.h - l.h) < l.h * .06 && k.x1 > l.x2 && k.x1 - l.x2 < l.h * 2.4 && !CAP.test(k.s));
      const c = tail ? { ...l, s: l.s + ' ' + tail.s, x2: tail.x2 } : l, block = [l]; if (tail) block.push(tail);
      // the whole caption block: same type size, lined up at the left or centred under the first line
      let y = c.y; const cx = (c.x1 + c.x2) / 2;
      for (const k of L) if (k.y > y + 1.5 && k.y - y < c.h * 1.75 && (Math.abs(k.x1 - c.x1) < 14 || k.x1 < cx + 8 && k.x2 > cx - 8) && Math.abs(k.h - c.h) < c.h * .07 && !CAP.test(k.s) && block.length < 14) { block.push(k); y = k.y; }
      caps.push({ n: +m[1], c, block, rows: block.length - (tail ? 1 : 0), x1: Math.min(...block.map(k => k.x1)), x2: Math.max(...block.map(k => k.x2)), end: y });
    }
    for (const cap of caps) {
      const { c, block } = cap;
      // figures printed side by side share one row of captions
      const beside = caps.filter(o => o !== cap && (o.x1 > cap.x2 || o.x2 < cap.x1) && Math.abs(o.c.y - c.y) < c.h * 5 && !(two && (cap.x2 < mid && o.x1 > mid - 2 || o.x2 < mid && cap.x1 > mid - 2)));
      const row = [cap, ...beside], skip = new Set(row.flatMap(o => o.block));
      let wrap = false, x1 = Math.min(...row.map(o => o.x1)), x2 = Math.max(...row.map(o => o.x2));
      const width = right - left, centre = (x1 + x2) / 2;
      if (x2 - x1 > width * .6 || Math.abs(centre - mid) < width * .04) { x1 = left; x2 = right; }
      else if (two) { if (centre < mid) { x1 = left; x2 = mid - 3; } else { x1 = mid + 3; x2 = right; } }
      else wrap = true;                                           // a figure with text wrapped around it
      if (!wrap && !beside.length) {                              // in a column too: a block of text standing next to the caption
        const near = L.filter(l => !skip.has(l) && l.y > c.y - 60 && l.y < cap.end + 2 && Math.abs(l.h - body) < body * .06 && /[a-z]{3}/.test(l.s) && l.x1 > x1 - 4 && l.x2 < x2 + 6);
        const R = near.filter(l => l.x1 > cap.x2 + 2), Q = near.filter(l => l.x2 < cap.x1 - 2), steady = (a, k) => a.length > 3 && a.filter(l => Math.abs(l[k] - median(a.map(q => q[k]))) < 3).length > a.length * .7;
        if (steady(R, 'x1')) { x2 = Math.min(...R.map(l => l.x1)) - 7; } else if (steady(Q, 'x1')) { x1 = Math.max(...Q.map(l => l.x2)) + 7; }
      }
      const top = c.y - c.h, col = x2 - x1;
      // the nearest running text, caption or table above it closes the picture
      let ceil = H * .045, edge = x1;
      for (const l of L) {
        if (l.y >= top - 2 || skip.has(l)) continue;
        const cover = Math.min(l.x2, x2) - Math.max(l.x1, x1); if (cover <= 0) continue;
        const running = prose(l) && cover > col * (two && col > width * .7 ? .38 : .62) && /[a-z]{3}/.test(l.s) && !CODE.test(l.s) && l.s.split(' ').length > 4;
        const other = /^(?:Figure|Fig\.|Table|TABLE|FIGURE|FIG\.|Algorithm)\s*[\dIVX]+\s*[.:]/.test(l.s), head = l.y < H * .075 && l.h <= body * 1.05 || heads.has(plain(l)) || first && /\S@\S/.test(l.s);
        // a title or author line across both columns, or a stretched line of the text beside a wrapped figure
        const across = two && col < width * .6 && l.x1 < mid - 12 && l.x2 > mid + 12 && l.s.length > 3, title = l.h > body * 1.3 && l.y < H * .45 && l.s.length > 8 && first;
        const flows = wrap && Math.abs(l.h - body) < body * .1 && (l.x1 < x1 - 1 && l.x2 > x1 + 5 || l.x2 > x2 + 1 && l.x1 < x2 - 5 || L.some(k => k !== l && Math.abs(k.y - l.y) < 2 && Math.abs(k.h - body) < body * .1 && (k.x2 < x1 + 2 && l.x1 - k.x2 < body * 2.4 || k.x1 > x2 - 2 && k.x1 - l.x2 < body * 2.4)));
        if (running || other || head || across || title || flows) if (l.y + l.h * .45 > ceil) { ceil = l.y + l.h * .45; edge = l.x1; }
      }
      // the short last line of the paragraph above belongs to the text, not to the picture
      for (let k = 0; k < 2; k++) for (const l of L) if (l.y > ceil && l.y - ceil < body * 1.25 && l.y < top - 30 && prose(l) && (Math.abs(l.x1 - x1) < 6 || Math.abs(l.x1 - edge) < 3) && ceil > H * .05 && l.x2 - l.x1 > 12) ceil = l.y + l.h * .45;
      let from = ceil, to = top + 1, under = false;
      if (top - ceil < 38) {                                        // nothing above: some papers print the caption over its figure
        const end = Math.max(...block.map(l => l.y)); let floor = H * .93;
        for (const l of L) {
          if (l.y <= end + 2 || skip.has(l)) continue;
          const cover = Math.min(l.x2, x2) - Math.max(l.x1, x1); if (cover <= 0) continue;
          if (prose(l) && cover > col * .62 && /[a-z]{3}/.test(l.s) && l.s.split(' ').length > 4 || /^(?:Figure|Fig\.|Table|TABLE|FIGURE|FIG\.|Algorithm)\s*[\dIVX]+\s*[.:]/.test(l.s) || /^\d{1,2}(?:\.\d+)*\.?(?:\s+[A-Z]\D*)?$/.test(l.s) && Math.abs(l.x1 - x1) < 8 && l.h > body * .95) floor = Math.min(floor, l.y - l.h * 1.05);
        }
        if (floor - end < 60) continue;
        from = end + c.h * .4; to = floor; under = true;
      }
      const side = beside.map(o => o.x1 > cap.x2 ? { at: 1, a: cap.x2 - 2, b: o.x1 + 2, first: cap.rows > 1, last: o.rows > 1 } : { at: 0, a: o.x2 - 2, b: cap.x1 + 2, first: o.rows > 1, last: cap.rows > 1 });
      out.push({ n: cap.n, side, under, caption: block.map(l => l.s).join(' ').replace(/\b(well|self|cross|zero)- (?=[a-z])/gi, '$1-').replace(/(\w)- (?=[a-z])/g, '$1').replace(/^(?:Figure|Fig\.?|FIGURE|FIG\.?)\s*\d+\s*[.:|–—-]?\s*/, ''), box: [Math.max(0, x1 - (wrap ? 0 : 5)), from, Math.min(W, x2 + (wrap ? 0 : 5)), to] });
    }
    // a picture that sits above its own caption is never also given to the caption before it
    return out.filter(f => !f.under || !out.some(g => !g.under && g.box[0] < f.box[2] && g.box[2] > f.box[0] && g.box[1] < f.box[3] - 20 && g.box[3] > f.box[1] + 20));
  }

  /* Cut the box out of the rendered page and trim the white margin. Null when the area is blank or plain text. */
  async function cut(cv, f, k) {
    const box = f.box;
    const x = Math.round(box[0] * k), y = Math.round(box[1] * k), w = Math.round((box[2] - box[0]) * k), h = Math.round((box[3] - box[1]) * k);
    if (w < 60 || h < 50) return null;
    const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data, ink = (i, j) => { const q = (j * w + i) * 4; return d[q] < 243 || d[q + 1] < 243 || d[q + 2] < 243; };
    let t = 0, b = h - 1, l = 0, r = w - 1;
    const row = j => { for (let i = 0; i < w; i += 2) if (ink(i, j)) return true; return false; }, colm = i => { for (let j = t; j <= b; j += 2) if (ink(i, j)) return true; return false; };
    const part = j => { for (let i = l; i <= r; i += 2) if (ink(i, j)) return true; return false; };
    while (t < b && !row(t)) t++; while (b > t && !row(b)) b--; while (l < r && !colm(l)) l++; while (r > l && !colm(r)) r--;
    if (r - l < 90 || b - t < 60) return null;
    // a figure printed next to this one ends at the white gap between them
    for (const q of f.side || []) {
      const lo = Math.max(l, Math.round((q.a - box[0]) * k)), hi = Math.min(r, Math.round((q.b - box[0]) * k)), gaps = []; let from = -1;
      for (let i = lo; i <= hi + 1; i++) { const blank = i <= hi && !colm(i); if (blank && from < 0) from = i; if (!blank && from >= 0) { if (i - from > 3 * k) gaps.push([from, i - 1]); from = -1; } }
      const g = !gaps.length ? [(lo + hi) >> 1, (lo + hi) >> 1] : q.first && !q.last ? gaps[0] : q.last && !q.first ? gaps[gaps.length - 1] : gaps.sort((a, b) => b[1] - b[0] - a[1] + a[0])[0];
      if (q.at) r = Math.min(r, g[0]); else l = Math.max(l, g[1]);
    }
    if (f.side?.length) { while (t < b && !part(t)) t++; while (b > t && !part(b)) b--; while (l < r && !colm(l)) l++; while (r > l && !colm(r)) r--; if (r - l < 90 || b - t < 60) return null; }
    const pad = 10, W = r - l + pad * 2, H = b - t + pad * 2, o = document.createElement('canvas'); o.width = W; o.height = H;
    const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(cv, x + l, y + t, r - l + 1, b - t + 1, pad, pad, r - l + 1, b - t + 1);
    return new Promise(ok => o.toBlob(ok, 'image/webp', .9));
  }

  // Keep a sentence only when it explicitly references this figure. Avoid crossing columns.
  function mentions(pages,body){
    const refs=new Map();
    for(const p of pages){
      const columns=[[],[],[]],mid=p.vp.width/2;
      for(const l of p.L){
        if(Math.abs(l.h-body)>body*.17||l.turned)continue;
        const col=columns[l.x2<=mid+2?0:l.x1>=mid-2?1:2];
        const prev=col.at(-1);
        if(prev&&l.y-prev.y>0&&l.y-prev.y<1.8*body&&Math.abs(l.x1-prev.x)<2*body){
          prev.s=prev.s.replace(/-$/, '')+(prev.s.endsWith('-')?'':' ')+l.s;prev.y=l.y;
        }else col.push({s:l.s,x:l.x1,y:l.y});
      }
      for(const block of columns.flat()){
        if(/^(?:Figure|Fig\.|Table)\s*\d+\s*[:.]/i.test(block.s))continue;
        for(const sentence of block.s.split(/(?<=[.!?])\s+(?=[A-Z])/)){
          if(sentence.length<30||sentence.length>420||!/[.!?]$/.test(sentence))continue;
          const m=sentence.match(/\b(?:Figure|Fig\.)\s*(\d{1,2})(?!\d)/i);
          if(m&&!refs.has(+m[1]))refs.set(+m[1],{mention:sentence,mentionPage:p.i});
        }
      }
    }
    return refs;
  }
  async function extract(bytes, want, signal, mm=false) {
    const pdf = await import(new URL('assets/vendor/pdfjs/pdf.min.mjs', document.baseURI).href);
    pdf.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    const task = pdf.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
    const found = [];
    try {
      const doc = await task.promise, pages = [];
      for (let i = 1; i <= Math.min(doc.numPages, 16); i++) {
        if (signal?.aborted) throw new Error('cancelled');
        const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 });
        pages.push({ i, vp, L: lines((await page.getTextContent()).items, vp) }); page.cleanup();
      }
      // the size and typefaces that carry most of the words are the running text
      const long = pages.flatMap(p => p.L.filter(l => l.s.length > 40)), top = pick => { const n = new Map(); for (const l of long) { const k = pick(l); n.set(k, (n.get(k) || 0) + l.s.length); } return [...n].sort((a, b) => b[1] - a[1]); };
      const body = top(l => Math.round(l.h * 5) / 5)[0]?.[0], kinds = top(l => l.f), fonts = new Set(kinds.filter(k => k[1] > kinds[0][1] * .08).map(k => k[0]));
      if (!body && !mm) return found;
      const count = new Map(), heads = new Set();                  // running heads: the same line at the same height on several pages
      for (const p of pages) for (const l of p.L) if (l.y < p.vp.height * .13 && l.s.length > 6) { const k = plain(l), n = (count.get(k) || 0) + 1; count.set(k, n); if (n > 1) heads.add(k); }
      for (const p of pages) for (const f of locate(p.L, p.vp.width, p.vp.height, body, p.i === 1, heads, fonts)) if (!found.some(g => g.n === f.n)) found.push({ ...f, page: p.i });
      const best = RR.mainFigure(found), refs=body?mentions(pages,body):new Map();
      const list = found.filter(f => !want || want.includes(f.n) || f === best).sort((a, b) => (b === best) - (a === best) || a.n - b.n).slice(0, 8), done = [];
      // Keep the whole page for tables so multi-column headers and footnotes remain intact.
      if(mm){
        const candidates=[];
        for(const p of pages){
          const labels=p.L.map(l=>l.s.match(/^Table\s*(\d+|[IVX]+)\s*[:.–—-](?:\s|$)/i)?.[1]).filter(Boolean);
          const section=p.L.some(l=>/^(?:[\d.]+\s*)?(?:(?:experimental|quantitative|qualitative|main) )?results(?: and discussion)?$/i.test(l.s));
          if(labels.length||section)candidates.push({n:1000+p.i,page:p.i,resultPage:true,
            caption:labels.length?'Table '+[...new Set(labels)].join(' · Table '):'Results section'});
        }
        list.push(...candidates.slice(0,5));
      }
      for (const n of [...new Set(list.map(f => f.page))]) {
        if (signal?.aborted) throw new Error('cancelled');
        const page = await doc.getPage(n), k = Math.min(3, 1700 / page.getViewport({ scale: 1 }).width), vp = page.getViewport({ scale: k });
        const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        await page.render({ canvasContext: cv.getContext('2d', { willReadFrequently: true }), viewport: vp, background: '#fff' }).promise;
        for (const f of list.filter(x => x.page === n)) { const blob = f.resultPage ? await new Promise(resolve=>cv.toBlob(resolve,'image/webp',.94)) : await cut(cv, f, k); if (blob) done.push({ ...refs.get(f.n), resultPage:f.resultPage, n: f.n, caption: RR.smooth(RR.tex(f.caption)).slice(0, 900), page: n, blob }); }
        cv.width = cv.height = 0; page.cleanup();
      }
      return done.sort((a, b) => a.n - b.n);
    } finally { await task.destroy(); }
  }

  /* Saved pictures are served by the service worker at figs/pdf/…, so they also work offline and after a restart. */
  const address = (p, n) => new URL('figs/pdf/' + slug(p) + '-' + n + '.webp', document.baseURI).href;
  async function keep(p, list, url) {
    const served = !!(navigator.serviceWorker?.controller && window.caches), figs = [];
    const c = served ? await caches.open(STORE).catch(() => null) : null;
    for (const f of list) {
      let src = '';
      if (c) try { src = address(p, f.n); await c.put(src, new Response(f.blob, { headers: { 'content-type': 'image/webp' } })); } catch { src = ''; }
      const kept = !!src; if (!src) src = URL.createObjectURL(f.blob);
      figs.push({ mention:f.mention, mentionPage:f.mentionPage, resultPage:f.resultPage, n: f.n, caption: f.caption, page: f.page, src, srcs: [src], pdf: url + '#page=' + f.page, kept });
    }
    live.set(slug(p), figs);
    if (figs.length && figs.every(f => f.kept)) RR.cache.set(key(p), figs);
    return figs;
  }
  async function saved(p) {
    if (live.has(slug(p))) return live.get(slug(p));
    const figs = RR.cache.get(key(p), 24 * 60);
    if (!figs?.length || !window.caches || !navigator.serviceWorker?.controller) return [];
    try { const c = await caches.open(STORE); for (const f of figs) if (!await c.match(f.src)) return []; } catch { return []; }
    live.set(slug(p), figs); return figs;
  }
  /* want: figure numbers that are missing. The best diagram of the paper is always included. */
  async function get(p, want) {
    const have = await saved(p); if (have.length && !(want || []).some(n => !have.some(f => f.n === n))) return have;
    const id = slug(p); if (busy.has(id)) return busy.get(id);
    const job = (async () => {
      const file = await window.PaperPDF.openCopy(p, LIMIT); if (!file) return have;
      const list = await extract(new Uint8Array(await file.blob.arrayBuffer()), want, undefined, window.PaperPDF?.mm?.(p));
      return list.length ? keep(p, list, file.url) : have;
    })().finally(() => busy.delete(id));
    busy.set(id, job); return job;
  }
  /* Add PDF pictures to the figures that came from the web page (or stand alone when there were none). */
  function merge(fig, pics, text, p) {
    if (!pics?.length) return fig;
    const base = fig || { id: 'pdf:' + slug(p), figs: [], ctxOf: {}, context: [], method: '', via: 'original PDF', html: pics[0].pdf.split('#')[0], sec: text || null,
      evidenceText: text?.evidenceText || '', conclusion: text?.conclusion, limitations: text?.limitations, tables: text?.tables || [], algos: text?.algos || [] };
    const pages=pics.filter(x=>x.resultPage), originals=pics.filter(x=>!x.resultPage);
    const figs = (window.PaperPDF?.mm?.(p)&&originals.length ? originals :
      [...base.figs, ...originals.filter(x => !base.figs.some(f => f.n === x.n))]).sort((a,b)=>a.n-b.n);
    if(base.credit)for(const g of base.figs)if(!figs.some(x=>x.n===g.n))figs.push(g);
    return { ...base, resultPages:pages.length?pages:base.resultPages||[], figs, arch: RR.mainFigure(figs) };
  }
  // blob: addresses die with the page, so they never go into the saved copy of a paper
  const storable = fig => {
    if(fig?.resultPages)fig={...fig,resultPages:fig.resultPages.filter(x=>x.kept)};
    if (!fig?.figs?.some(f => /^blob:/.test(f.src))) return fig;
    const figs = fig.figs.filter(f => !/^blob:/.test(f.src));
    return figs.length ? { ...fig, figs, arch: RR.mainFigure(figs) } : null;
  };
  const missing = fig => {
    const refs = [...String(fig?.evidenceText || '').matchAll(/\bFig(?:ure|s?\.)?\s*~?\[?(\d{1,2})(?!\d|\.\d)/g)].map(m => +m[1]).filter(n => n < 30), max = Math.min(20, Math.max(0, ...refs, ...(fig?.figs || []).map(f => f.n)));
    return Array.from({ length: max }, (_, i) => i + 1).filter(n => !fig.figs.some(f => f.n === n));
  };
  return { get, saved, merge, storable, missing, extract };
})();
