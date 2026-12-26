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
  const slug = p => String(p.arxiv || p.doi || p.id).toLowerCase().replace(/[^a-z0-9.]+/g, '-').slice(0, 80);
  const key = p => 'pdffig1:' + slug(p), live = new Map(), busy = new Map();
  const plain = l => l.s.replace(/\d+/g, '').trim() + '|' + Math.round(l.y / 3);
  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

  /* Text lines of a page, top to bottom, with y measured from the top. A wide gap starts a new line (columns, labels). */
  function lines(items, vp) {
    const T = items.filter(i => i.str && i.str.trim()).map(i => {
      const [x, y] = vp.convertToViewportPoint(i.transform[4], i.transform[5]), h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 8;
      return { x, y, h, w: i.width, s: i.str, turned: Math.abs(i.transform[1]) > Math.abs(i.transform[0]) };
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
        if (cur && t.x - cur.x2 < Math.max(cur.h, t.h) * 1.15) { cur.s += (t.x - cur.x2 > t.h * .12 && !/\s$/.test(cur.s) ? ' ' : '') + t.s; cur.x2 = Math.max(cur.x2, t.x + t.w); cur.h = Math.max(cur.h, t.h); }
        else out.push(cur = { x1: t.x, x2: t.x + t.w, y: t.y, h: t.h, s: t.s });
      }
    }
    return out.map(l => ({ ...l, s: l.s.replace(/\s+/g, ' ').trim() }));
  }

  /* Where is the picture that belongs to each caption? */
  function locate(L, W, H, body, first, heads) {
    const text = L.filter(l => Math.abs(l.h - body) < body * .12 && l.x2 - l.x1 > W * .2 && /[a-z]{3}/.test(l.s));
    const left = Math.min(...text.map(l => l.x1), W * .15), right = Math.max(...text.map(l => l.x2), W * .85), mid = (left + right) / 2;
    const two = text.filter(l => l.x2 < mid + 8 || l.x1 > mid - 8).length > text.length * .6 && text.some(l => l.x1 > mid - 8);
    const out = [];
    for (const c of L) {
      const m = c.s.match(CAP);
      if (!m || !(/^(?:Figure|Fig\.?|FIGURE|FIG\.?)\s*\d+\s*[.:|–—-]/.test(c.s) || !m[2]) || out.some(o => o.n === +m[1])) continue;
      // the whole caption block
      const block = [c]; let y = c.y;
      for (const l of L) if (l.y > y && l.y - y < c.h * 1.75 && l.x1 < c.x2 + 5 && l.x2 > c.x1 - 5 && Math.abs(l.h - c.h) < c.h * .15 && !CAP.test(l.s) && block.length < 14) { block.push(l); y = l.y; }
      let wrap = false, x1 = Math.min(...block.map(l => l.x1)), x2 = Math.max(...block.map(l => l.x2));
      const width = right - left, centre = (x1 + x2) / 2;
      if (x2 - x1 > width * .6 || Math.abs(centre - mid) < width * .04) { x1 = left; x2 = right; }
      else if (two) { if (centre < mid) { x1 = left; x2 = mid - 3; } else { x1 = mid + 3; x2 = right; } }
      else wrap = true;                                           // a figure with text wrapped around it
      const top = c.y - c.h, col = x2 - x1;
      // the nearest running text, caption or table above it closes the picture
      let ceil = H * .045;
      for (const l of L) {
        if (l.y >= top - 2 || block.includes(l)) continue;
        const cover = Math.min(l.x2, x2) - Math.max(l.x1, x1); if (cover <= 0) continue;
        const running = Math.abs(l.h - body) < body * .1 && cover > col * (two && col > width * .7 ? .38 : .62) && /[a-z]{3}/.test(l.s) && l.s.split(' ').length > 4;
        const other = /^(?:Figure|Fig\.|Table|TABLE|FIGURE|FIG\.|Algorithm)\s*[\dIVX]+\s*[.:]/.test(l.s), head = l.y < H * .075 && l.h <= body * 1.05 || heads.has(plain(l)) || first && /\S@\S/.test(l.s);
        // a title or author line across both columns, or a stretched line of the text beside a wrapped figure
        const across = two && col < width * .6 && l.x1 < mid - 12 && l.x2 > mid + 12 && l.s.length > 3, title = l.h > body * 1.3 && l.y < H * .45 && l.s.length > 8 && first;
        const beside = wrap && Math.abs(l.h - body) < body * .1 && (l.x1 < x1 - 1 && l.x2 > x1 + 5 || l.x2 > x2 + 1 && l.x1 < x2 - 5 || L.some(k => k !== l && Math.abs(k.y - l.y) < 2 && Math.abs(k.h - body) < body * .1 && (k.x2 < x1 + 2 && l.x1 - k.x2 < body * 2.4 || k.x1 > x2 - 2 && k.x1 - l.x2 < body * 2.4)));
        if (running || other || head || across || title || beside) ceil = Math.max(ceil, l.y + l.h * .45);
      }
      // the short last line of the paragraph above belongs to the text, not to the picture
      for (let k = 0; k < 2; k++) for (const l of L) if (l.y > ceil && l.y - ceil < body * 1.25 && l.y < top - 30 && Math.abs(l.h - body) < body * .08 && Math.abs(l.x1 - x1) < 6 && ceil > H * .05 && l.x2 - l.x1 > 12) ceil = l.y + l.h * .45;
      let from = ceil, to = top + 1;
      if (top - ceil < 38) {                                        // nothing above: some papers print the caption over its figure
        const end = Math.max(...block.map(l => l.y)); let floor = H * .93;
        for (const l of L) {
          if (l.y <= end + 2 || block.includes(l)) continue;
          const cover = Math.min(l.x2, x2) - Math.max(l.x1, x1); if (cover <= 0) continue;
          if (Math.abs(l.h - body) < body * .1 && cover > col * .62 && /[a-z]{3}/.test(l.s) && l.s.split(' ').length > 4 || /^(?:Figure|Fig\.|Table|TABLE|FIGURE|FIG\.|Algorithm)\s*[\dIVX]+\s*[.:]/.test(l.s) || /^\d{1,2}(?:\.\d+)*\.?(?:\s+[A-Z]\D*)?$/.test(l.s) && Math.abs(l.x1 - x1) < 8 && l.h > body * .95) floor = Math.min(floor, l.y - l.h * 1.05);
        }
        if (floor - end < 60) continue;
        from = end + c.h * .4; to = floor;
      }
      out.push({ n: +m[1], caption: block.map(l => l.s).join(' ').replace(/(\w)- (?=[a-z])/g, '$1').replace(/^(?:Figure|Fig\.?|FIGURE|FIG\.?)\s*\d+\s*[.:|–—-]?\s*/, ''), box: [Math.max(0, x1 - (wrap ? 0 : 5)), from, Math.min(W, x2 + (wrap ? 0 : 5)), to] });
    }
    return out;
  }

  /* Cut the box out of the rendered page and trim the white margin. Null when the area is blank or plain text. */
  async function cut(cv, box, k) {
    const x = Math.round(box[0] * k), y = Math.round(box[1] * k), w = Math.round((box[2] - box[0]) * k), h = Math.round((box[3] - box[1]) * k);
    if (w < 60 || h < 50) return null;
    const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data, ink = (i, j) => { const q = (j * w + i) * 4; return d[q] < 243 || d[q + 1] < 243 || d[q + 2] < 243; };
    let t = 0, b = h - 1, l = 0, r = w - 1;
    const row = j => { for (let i = 0; i < w; i += 2) if (ink(i, j)) return true; return false; }, colm = i => { for (let j = t; j <= b; j += 2) if (ink(i, j)) return true; return false; };
    while (t < b && !row(t)) t++; while (b > t && !row(b)) b--; while (l < r && !colm(l)) l++; while (r > l && !colm(r)) r--;
    if (r - l < 90 || b - t < 60) return null;
    const pad = 10, W = r - l + pad * 2, H = b - t + pad * 2, o = document.createElement('canvas'); o.width = W; o.height = H;
    const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(cv, x + l, y + t, r - l + 1, b - t + 1, pad, pad, r - l + 1, b - t + 1);
    return new Promise(ok => o.toBlob(ok, 'image/webp', .9));
  }

  async function extract(bytes, want, signal) {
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
      const body = median(pages.flatMap(p => p.L.filter(l => l.s.length > 40).map(l => Math.round(l.h * 10) / 10)));
      if (!body) return found;
      const count = new Map(), heads = new Set();                  // running heads: the same line at the same height on several pages
      for (const p of pages) for (const l of p.L) if (l.y < p.vp.height * .13 && l.s.length > 6) { const k = plain(l), n = (count.get(k) || 0) + 1; count.set(k, n); if (n > 1) heads.add(k); }
      for (const p of pages) for (const f of locate(p.L, p.vp.width, p.vp.height, body, p.i === 1, heads)) if (!found.some(g => g.n === f.n)) found.push({ ...f, page: p.i });
      const best = RR.mainFigure(found);
      const list = found.filter(f => !want || want.includes(f.n) || f === best).sort((a, b) => (b === best) - (a === best) || a.n - b.n).slice(0, 8), done = [];
      for (const n of [...new Set(list.map(f => f.page))]) {
        if (signal?.aborted) throw new Error('cancelled');
        const page = await doc.getPage(n), k = Math.min(3, 1700 / page.getViewport({ scale: 1 }).width), vp = page.getViewport({ scale: k });
        const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        await page.render({ canvasContext: cv.getContext('2d', { willReadFrequently: true }), viewport: vp, background: '#fff' }).promise;
        for (const f of list.filter(x => x.page === n)) { const blob = await cut(cv, f.box, k); if (blob) done.push({ n: f.n, caption: RR.smooth(RR.tex(f.caption)).slice(0, 900), page: n, blob }); }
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
      figs.push({ n: f.n, caption: f.caption, page: f.page, src, srcs: [src], pdf: url + '#page=' + f.page, kept });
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
      const list = await extract(new Uint8Array(await file.blob.arrayBuffer()), want);
      return list.length ? keep(p, list, file.url) : have;
    })().finally(() => busy.delete(id));
    busy.set(id, job); return job;
  }
  /* Add PDF pictures to the figures that came from the web page (or stand alone when there were none). */
  function merge(fig, pics, text, p) {
    if (!pics?.length) return fig;
    const base = fig || { id: 'pdf:' + slug(p), figs: [], ctxOf: {}, context: [], method: '', via: 'original PDF', html: pics[0].pdf.split('#')[0], sec: text || null,
      evidenceText: text?.evidenceText || '', conclusion: text?.conclusion, limitations: text?.limitations, tables: text?.tables || [], algos: text?.algos || [] };
    const figs = [...base.figs, ...pics.filter(x => !base.figs.some(f => f.n === x.n))].sort((a, b) => a.n - b.n);
    return { ...base, figs, arch: RR.mainFigure(figs) };
  }
  // blob: addresses die with the page, so they never go into the saved copy of a paper
  const storable = fig => {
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
