/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
/* Concepts tab: one concept per slide for the whole of CSE + AI.
   - data/cse.json   hand-written lessons (simple → in depth), videos, academic sources, plus a list of extra topics
   - data/live.json  fresh papers, articles and videos, rebuilt by the GitHub Action every few hours
   - Wikipedia and Crossref are read live from the phone for extra topics and for the newest papers on a concept */
(() => {
'use strict';
const RR = window.RR; if (!RR) return;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LEVEL = ['', 'Beginner', 'Intermediate', 'Advanced'];
const HUES = { algo: 210, theory: 265, arch: 190, os: 28, net: 200, db: 160, dist: 230, sec: 350, se: 145, pl: 285, ml: 250, dl: 310, llm: 12, vision: 175, frontier: 330 };
const L = RR.learn = { areas: {}, items: [], news: [], topics: [], dead: new Set(), extraVids: {}, updatedAt: null, area: null, loadedAt: 0 };
const byId = new Map(), WIKI_CC = 'https://creativecommons.org/licenses/by-sa/4.0/';

const ytWatch = id => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
const ytFind = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' explained');
const scholarFind = q => 'https://scholar.google.com/scholar?as_ylo=' + (new Date().getFullYear() - 1) + '&q=' + encodeURIComponent(q);
const okVid = v => v && /^[\w-]{11}$/.test(v.id) && !L.dead.has(v.id);
const link = (u, html, cls) => { const s = RR.safeUrl(u || ''); return s ? `<a class="${cls || ''}" href="${esc(s)}" target="_blank" rel="noopener noreferrer">${html}</a>` : ''; };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n), p = c.lastIndexOf('. '); return p > n * 0.5 ? c.slice(0, p + 1) : c.replace(/\s+\S*$/, '') + '…'; };
const math = t => window.BookMath ? BookMath.preserve(RR.tex(t, true),plainMath) : plainMath(t);
const plainMath = t => /[\\$]/.test(t || '') ? (RR.texPlain || RR.tex)(t, true).replace(/\$/g, '').replace(/\\([a-zA-Z]+|.)/g, '').replace(/\s{2,}/g, ' ') : t || '';   // LaTeX in abstracts → plain symbols
const short = t => String(t).split(/ [—:(]|: /)[0].trim();

// ---------------------------------------------------------------- data
function lesson(x) {
  const it = { id: x.id, type: 'concept', learn: 'lesson', area: x.a, domain: 'cs-' + x.a, lv: x.lv, title: x.t, inshort: x.s, like: x.l, how: x.h, deep: x.d, eg: x.e, now: x.n,
    vids: x.v || [], srcs: x.r || [], wiki: x.w, q: x.q, tags: [x.a], authors: 'Concept, made easy' };
  return it;
}
// The concept decks written earlier keep their slides and gain a level, videos, sources and an open-challenges note.
function merged(old, x) {
  const courses = (old.slides || []).filter(s => /deeplearning\.ai\/(courses|alpha)/.test(s.resourceUrl || '')).map(s => ({ t: s.resourceLabel || 'Course', u: s.resourceUrl }));
  return { ...lesson({ ...x, t: old.title, s: old.inshort }), slides0: (old.slides || []).filter(s => !s.resourceUrl), srcs: [...(x.r || []), ...courses] };
}
L.load = async (oldConcepts) => {
  const [d] = await Promise.all([RR.json('data/cse.json', {}, 9000)]);
  L.areas = d.areas; const old = new Map((oldConcepts || []).map(x => [x.id, x]));
  L.items = [...d.items.map(lesson), ...Object.values(d.extend).filter(x => old.has(x.id)).map(x => merged(old.get(x.id), x))];
  L.topics = Object.entries(d.topics).flatMap(([a, ts]) => ts.map(t => ({ id: 'wiki-' + t.replace(/[^\p{L}\p{N}]+/gu, '-'), type: 'concept', learn: 'wiki', area: a, domain: 'cs-' + a, title: t.replace(/ \([^)]*\)$/, ''), wiki: t, q: t.replace(/[()]/g, ' '), vids: [], srcs: [], tags: [a], authors: 'Wikipedia' })));
  L.topics = [...new Map(L.topics.map(x => [x.id, x])).values()];
  [...L.items, ...L.topics].forEach(x => byId.set(x.id, x));
  await L.refresh(true);
};
/* Newest papers, articles and videos. Called when the tab opens, when the phone comes back online, and on refresh. Returns the number of new cards. */
L.refresh = async (force) => {
  if (!force && Date.now() - L.loadedAt < 15 * 6e4) return 0;
  let d; try { d = await RR.json('data/live.json', { cache: 'no-cache' }, 9000); } catch (e) { return 0; }
  L.loadedAt = Date.now(); L.updatedAt = d.updatedAt; L.dead = new Set(d.dead || []); L.extraVids = d.vids || {};
  const before = new Set(L.news.map(x => x.id));
  L.news = (d.items || []).filter(x => x.id && x.t && RR.safeUrl(x.u || '')).map(x => ({ id: x.id, type: 'concept', learn: 'new', kind: x.k, area: L.areas[x.a] ? x.a : 'frontier', domain: 'cs-' + x.a, title: math(x.t), inshort: math(x.s), src: x.src, u: x.u, d: x.d, vid: x.v, rel: x.rel, tags: [x.a], authors: x.src, q: x.t, vids: [], srcs: [] }));
  L.news.forEach(x => byId.set(x.id, x));
  return before.size ? L.news.filter(x => !before.has(x.id)).length : 0;
};
L.find = id => byId.get(id);

// A new random order every time the tab is opened. Areas you like come a little earlier; cards seen lately and lessons already opened go to the end.
let seed = '', seen = []; try { seen = JSON.parse(localStorage.getItem('rr_cseen') || '[]'); } catch (e) { seen = []; }
L.shuffle = () => { seed = Date.now() + '-' + Math.random(); };
L.shuffle();
L.markSeen = id => { if (!id || seen[seen.length - 1] === id) return; seen = seen.filter(x => x !== id).concat(id).slice(-250); try { localStorage.setItem('rr_cseen', JSON.stringify(seen)); } catch (e) { /* storage full or blocked */ } };
function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }
L.list = profile => {
  const opened = new Set(profile.opened || []), late = new Set(seen), t = profile.terms || {};
  const inA = x => !L.area || L.area === 'new' || x.area === L.area;
  const key = x => seeded(seed + x.id) - Math.min(0.35, (t['@cs-' + x.area] || 0) * 0.03) + (late.has(x.id) ? 1.5 : 0) + (opened.has(x.id) ? 2 : 0);
  const order = a => a.filter(inA).map(x => ({ x, k: key(x) })).sort((a, b) => a.k - b.k).map(o => o.x);
  const news = L.news.filter(inA).map(x => ({ x, k: seeded(seed + x.id) * 10 + Math.min(60, (Date.now() - Date.parse(x.d || 0)) / 864e5) / 3 + (late.has(x.id) ? 40 : 0) + (opened.has(x.id) ? 80 : 0) })).sort((a, b) => a.k - b.k).map(o => o.x);
  // mix papers, articles and videos instead of showing one source in a block
  const bySrc = new Map(); news.forEach(x => { if (!bySrc.has(x.src)) bySrc.set(x.src, []); bySrc.get(x.src).push(x); });
  const turn = groups => { const r = []; for (let i = 0; groups.some(g => i < g.length); i++) for (const g of groups) if (g[i]) r.push(g[i]); return r; };
  const spread = turn([...bySrc.values()]), mixed = turn(['paper', 'news', 'video'].map(k => spread.filter(x => x.kind === k)));
  if (L.area === 'new') return mixed;
  const A = order(L.items), W = order(L.topics), out = [];
  // about half lessons, a quarter new, a quarter extra topics, in no fixed pattern
  const decks = [[A, 2], [mixed, 1], [W, 1]].map(([d, w]) => ({ d, w, i: 0 }));
  for (let n = 0, last = null; ; n++) {
    const left = decks.filter(x => x.i < x.d.length); if (!left.length) break;
    const pool = left.length > 1 ? left.filter(x => x !== last || x.w > 1) : left;
    let pick = seeded(seed + '#' + n) * pool.reduce((t, x) => t + x.w, 0), g = pool[pool.length - 1];
    for (const x of pool) { pick -= x.w; if (pick < 0) { g = x; break; } }
    out.push(g.d[g.i++]); last = g;
  }
  return out;
};
L.chips = () => `<button class="chip ${!L.area ? 'on' : ''}" data-area="">All</button><button class="chip ${L.area === 'new' ? 'on' : ''}" data-area="new">🔥 New now</button><button class="chip" data-shuffle aria-label="Shuffle concepts">🔀 Shuffle</button>` +
  Object.entries(L.areas).map(([k, a]) => `<button class="chip ${L.area === k ? 'on' : ''}" data-area="${esc(k)}">${esc(a.icon)} ${esc(a.label)}</button>`).join('') +
  `<button class="chip ${L.area === 'papers' ? 'on' : ''}" data-area="papers">📄 From papers</button><button class="chip ${L.area === 'ideas' ? 'on' : ''}" data-area="ideas">💡 Research ideas</button>`;

// ---------------------------------------------------------------- videos and sources of a concept
function videos(it) {
  const fresh = L.news.filter(n => n.kind === 'video' && n.rel === it.id && n.vid).slice(0, 3).map(n => ({ id: n.vid, t: n.title, c: n.src, fresh: true }));
  const seen = new Set();
  return [...(it.learn === 'new' && it.vid ? [{ id: it.vid, t: it.title, c: it.src }] : []), ...it.vids, ...(L.extraVids[it.id] || []), ...fresh].filter(v => okVid(v) && !seen.has(v.id) && seen.add(v.id));
}
const sources = it => it.srcs.filter(r => !L.dead.has(r.u));
const wikiUrl = t => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_'));
const thumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
const areaOf = it => L.areas[it.area] || { label: 'Concept', icon: '💡' };
L.grad = it => { const h = HUES[it.area] ?? 220; return [`hsl(${h} 62% 42%)`, `hsl(${(h + 42) % 360} 58% 30%)`]; };
L.label = it => areaOf(it).label;

// ---------------------------------------------------------------- the card: one concept, one slide
const age = d => { const n = Math.floor((Date.now() - Date.parse(d)) / 864e5); return isNaN(n) ? '' : n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 30 ? n + ' days ago' : new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
function hero(it) {
  const v = videos(it)[0], a = areaOf(it), w = RR.cache.get('wk2:' + it.wiki, 24 * 30);
  const tag = `<span class="lc-area">${esc(a.icon)} ${esc(a.label)}</span>`;
  const k = it.learn === 'new' ? `<span class="lc-new">NEW · ${esc(age(it.d))}</span>` : it.lv ? `<span class="lc-lv">${LEVEL[it.lv]}</span>` : '';
  if (v) return `<a class="lc-hero vid" href="${esc(ytWatch(v.id))}" target="_blank" rel="noopener noreferrer" aria-label="Watch on YouTube: ${esc(v.t)}"><img src="${thumb(v.id)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><i class="lc-play">▶</i><span class="lc-vt">${esc(v.t)}${v.c ? ` · ${esc(v.c)}` : ''}${v.m ? ` · ${v.m} min` : ''}</span>${tag}${k}</a>`;
  return `<div class="lc-hero${w?.img ? ' img' : ''}" data-open>${w?.img ? `<img src="${esc(w.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<b class="lc-glyph">${esc(a.icon)}</b>`}${tag}${k}</div>`;
}
function strip(it) {
  const vs = videos(it).slice(0, 2), rs = sources(it).slice(0, 3);
  const out = vs.length ? vs.map(v => link(ytWatch(v.id), `<i>▶</i>${esc(cut(v.t, 34))}`, 'lc-s yt')) : [link(ytFind(it.title), '<i>▶</i>Find videos', 'lc-s yt')];
  if (it.learn === 'new' && it.kind !== 'video') out.unshift(link(it.u, `<i>↗</i>${esc(it.src || host(it.u))}`, 'lc-s main'));
  rs.forEach(r => out.push(link(r.u, `<i>📄</i>${esc(cut(r.t, 38))}`, 'lc-s')));
  if (it.learn === 'wiki') out.push(link(wikiUrl(it.wiki), '<i>W</i>Wikipedia', 'lc-s'), link(scholarFind(it.q), '<i>🎓</i>New papers', 'lc-s'));
  return `<div class="lc-src">${out.join('')}</div>`;
}
function text(it) {
  if (it.learn === 'wiki') {
    const w = RR.cache.get('wk2:' + it.wiki, 24 * 30);
    if (!w) return `<p class="lc-text">${navigator.onLine ? '<span class="shimmer"></span>' : 'Connect to the internet once to load this topic.'}</p>`;
    return `<p class="lc-text">${esc(cut(w.easy || w.deep || 'Open the sources below to read about this topic.', 420))}</p>`;
  }
  if (it.learn === 'new') {
    const r = L.find(it.rel);
    return `<p class="lc-text">${esc(cut(it.inshort, 420))}</p>${r ? `<button class="lc-bg" data-rel="${esc(r.id)}"><b>New to this?</b> Start with “${esc(short(r.title))}” ›</button>` : ''}`;
  }
  return `<p class="lc-text">${esc(it.inshort)}</p>${it.like ? `<p class="lc-like"><b>Think of it like</b> ${esc(it.like)}</p>` : ''}${it.now ? `<p class="lc-now"><b>Open challenge now</b> ${esc(it.now)}</p>` : ''}`;
}
L.card = (it, liked, saved) => {
  const g = L.grad(it);
  return `<section class="reel lc" data-id="${esc(it.id)}" style="--g1:${g[0]};--g2:${g[1]}"><article class="card">
    <div class="lc-top">${hero(it)}</div>
    <div class="body" data-open><h2>${esc(it.title)}</h2><div class="lc-fill">${text(it)}</div></div>
    ${strip(it)}
    <div class="actions"><button data-act="like" class="${liked ? 'on' : ''}" aria-label="Like">${liked ? '♥' : '♡'}</button><button data-act="save" class="${saved ? 'on' : ''}" aria-label="Save">${saved ? '★' : '☆'}</button><button data-act="share" aria-label="Share">⤴</button><button data-act="ask" class="askmini" aria-label="Ask AI">✦</button><button data-act="open" class="open">Explain in depth ▸</button></div></article></section>`;
};

// ---------------------------------------------------------------- Wikipedia: Simple English = easy, English = in depth
const wikiApi = (lang, titles) => `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1', prop: 'extracts|pageimages', exintro: '1', explaintext: '1', exlimit: 'max', piprop: 'thumbnail', pithumbsize: '640', pilimit: 'max', titles: titles.join('|') });
async function wikiGet(lang, titles) {
  const j = await RR.json(wikiApi(lang, titles), {}, 12000), q = j.query || {}, pages = new Map((q.pages || []).map(p => [p.title, p]));
  const hop = new Map([...(q.normalized || []), ...(q.redirects || [])].map(r => [r.from, r.to]));
  return t => { let x = t; for (let i = 0; i < 4 && hop.has(x); i++) x = hop.get(x); const p = pages.get(x); return p && !p.missing && p.extract && !/may (also )?refer to/i.test(p.extract.slice(0, 160)) ? p : null; };
}
const tidy = s => String(s || '').replace(/\{\\displaystyle[^}]*\}+/g, '').replace(/\s*\(\s*[;,]?\s*\)/g, '').replace(/\s+([.,;])/g, '$1').replace(/[ \t]+/g, ' ').trim();
L.hydrate = async its => {   // fills the wiki cards of one chunk with two requests
  const need = its.filter(x => x.wiki && (x.learn === 'wiki' || !x.vids.length) && !RR.cache.get('wk2:' + x.wiki, 24 * 30));
  if (!need.length || !navigator.onLine) return [];
  const done = [];
  for (let i = 0; i < need.length; i += 20) {
    const part = need.slice(i, i + 20), titles = [...new Set(part.map(x => x.wiki))];
    const [simple, full] = await Promise.all([wikiGet('simple', titles).catch(() => null), wikiGet('en', titles).catch(() => null)]);
    if (!full) continue;
    part.forEach(x => { const s = simple?.(x.wiki), f = full(x.wiki);
      RR.cache.set('wk2:' + x.wiki, { easy: cut(tidy(s?.extract), 700), deep: cut(tidy(f?.extract), 1800), img: f?.thumbnail?.source || s?.thumbnail?.source || '' }); done.push(x); });
  }
  return done;
};
L.repaint = (root, its) => its.forEach(it => { const r = [...root.querySelectorAll('.lc')].find(n => n.dataset.id === it.id); if (!r) return; r.querySelector('.lc-top').innerHTML = hero(it); r.querySelector('.lc-fill').innerHTML = text(it); delete r.dataset.fit; }) || L.fit(root);
/* Never cut a line in half: on small screens drop the comparison first (it has its own slide), then shorten the text. */
L.fit = root => root.querySelectorAll('.lc:not([data-fit])').forEach(r => {
  const b = r.querySelector('.lc-fill'); if (!b || !b.clientHeight) return; r.dataset.fit = 1;
  const over = () => b.scrollHeight > b.clientHeight + 1, t = b.querySelector('.lc-text'), like = b.querySelector('.lc-like'), now = b.querySelector('.lc-now');
  const reset = () => [like, now, t].forEach(x => { if (x) { x.hidden = false; x.classList.remove('lc-clamp'); } });
  const clamp = (x, min) => { for (let n = 9; x && over() && n >= min; n--) { x.classList.add('lc-clamp'); x.style.webkitLineClamp = n; } };
  reset(); clamp(now, 2);
  if (over() && like) { reset(); like.hidden = true; clamp(now, 2); }
  clamp(t, 3);
  if (over() && now) now.hidden = true;
});
L.refit = root => { root.querySelectorAll('.lc').forEach(r => delete r.dataset.fit); L.fit(root); };

// ---------------------------------------------------------------- the lesson: easy → in depth → open challenges → newest papers → videos → sources
L.slides = it => {
  const out = [], w = RR.cache.get('wk2:' + it.wiki, 24 * 30), add = (kind, title, icon, x) => out.push({ learn: kind, title, icon, ...x });
  if (it.learn === 'lesson') {
    if (it.slides0) out.push(...it.slides0);
    else {
      if (it.like) add('like', 'Think of it like…', '🪄', { text: it.like });
      if (it.how) add('steps', 'How it works, step by step', '⚙️', { steps: it.how });
      if (it.deep) add('deep', 'In depth', '🔬', { text: it.deep });
      if (it.eg) add('eg', 'Where you will meet it', '📍', { text: it.eg });
    }
    if (it.now) add('now', 'Open challenges right now', '⚡', { text: it.now });
  } else if (it.learn === 'wiki') {
    if (w?.easy) add('wiki', 'In simple words', '🪄', { text: w.easy, lang: 'simple' });
    add('wiki', 'In depth', '🔬', { text: w?.deep || '', lang: 'en' });
  } else {
    const r = L.find(it.rel);
    add('news', it.kind === 'video' ? 'What this video covers' : 'What is new', '🆕', { text: it.inshort });
    if (r) { add('base', 'The idea behind it, made easy', '🪄', { r }); if (r.how) add('steps', 'How ' + short(r.title) + ' works', '⚙️', { steps: r.how }); if (r.deep) add('deep', 'In depth: ' + short(r.title), '🔬', { text: r.deep }); if (r.now) add('now', 'Open challenges in this area', '⚡', { text: r.now }); }
  }
  add('papers', 'Newest research on this', '📈', {});
  add('videos', 'Watch it explained', '▶️', {});
  add('sources', 'Read the sources', '📚', {});
  return out;
};
/* Live part of an opened lesson: newest papers from Crossref, and the Wikipedia text if the card had not loaded it yet. */
L.enrich = async (it, dk, redraw) => {
  const r = L.find(it.rel), q = it.learn === 'new' && r ? r.q : it.q;
  const wiki = it.wiki && !RR.cache.get('wk2:' + it.wiki, 24 * 30) ? L.hydrate([{ ...it, vids: [] }]).then(d => { if (d.length) { it.slides = L.slides(it); redraw('wiki'); } }).catch(() => {}) : null;
  const key = 'lp1:' + q; let ps = RR.cache.get(key, 24 * 2);
  if (!ps && navigator.onLine) {
    try {
      const need = q.toLowerCase().match(/[a-z0-9-]{3,}/g) || [], hit = p => { const t = p.title.toLowerCase(); return need.filter(k => t.includes(k.replace(/s$/, ''))).length; };
      const all = await RR.crossref(q, null, { months: 10, rows: 40 });
      ps = all.filter(p => hit(p) >= Math.min(2, need.length)).map(p => ({ p, s: hit(p) * 2 + (p.tier && p.tier !== 'Pre' ? 3 : 0) + (p.abstract ? 1 : 0) })).sort((a, b) => b.s - a.s).slice(0, 8).map(o => o.p).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      if (ps.length) RR.cache.set(key, ps);
    } catch (e) { ps = null; }
  }
  dk.learnPapers = ps || []; dk.learnDone = true; redraw('papers'); await wiki;
};
L.slideHTML = (s, num, it, dk) => {
  const head = `${num}<h3><span class="ico">${esc(s.icon)}</span>${esc(s.title)}</h3>`, p = t => String(t || '').split(/\n+/).filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('');
  if (s.learn === 'like') return `<div class="slide eli5">${head}<div class="bubble">${esc(s.text)}</div><p class="hint small">A picture to remember it by. Swipe for how it really works.</p></div>`;
  if (s.learn === 'steps') return `<div class="slide">${head}<ol class="lsteps">${s.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
  if (s.learn === 'deep') return `<div class="slide">${head}<ul class="ldeep">${(s.text.match(/[^.]+(?:\.(?!\s|$)[^.]*)*\.?/g) || [s.text]).map(x => x.trim()).filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  if (s.learn === 'eg') return `<div class="slide">${head}<div class="explain">${p(s.text)}</div></div>`;
  if (s.learn === 'now') return `<div class="slide">${head}<div class="bubble warn">${esc(s.text)}</div><p class="hint">${link(scholarFind(it.q), 'Papers since last year on Google Scholar ↗', 'mini-btn')}</p></div>`;
  if (s.learn === 'news') return `<div class="slide">${head}${p(s.text)}<p class="hint small">${esc(it.kind === 'paper' ? 'From the abstract' : 'Short extract from the publisher')} · ${esc(it.src)}${it.d ? ' · ' + esc(age(it.d)) : ''}</p>${link(it.u, it.kind === 'video' ? '▶ Watch on YouTube' : 'Read the original ↗', 'mini-btn')}</div>`;
  if (s.learn === 'base') return `<div class="slide">${head}<p><b>${esc(s.r.title)}.</b> ${esc(s.r.inshort)}</p>${s.r.like ? `<div class="bubble">${esc(s.r.like)}</div>` : ''}<button class="mini-btn" data-rel="${esc(s.r.id)}">Open the full lesson ›</button></div>`;
  if (s.learn === 'wiki') return `<div class="slide">${head}${s.text ? p(s.text) : dk.learnDone ? '<p class="hint">Could not load this text. Check your connection, or open the sources.</p>' : '<div class="shimmer"></div>'}<p class="hint small">From ${link(`https://${s.lang}.wikipedia.org/wiki/` + encodeURIComponent(it.wiki.replace(/ /g, '_')), s.lang === 'simple' ? 'Simple English Wikipedia' : 'Wikipedia', 'cite')}, shortened · ${link(WIKI_CC, 'CC BY-SA 4.0', 'cite')}</p></div>`;
  if (s.learn === 'papers') { const ps = dk.learnPapers;
    return `<div class="slide">${head}${!dk.learnDone ? '<div class="shimmer"></div><p class="hint small">Looking for papers from the last months…</p>' : ps.length ? `<div class="rels">${ps.map(x => `<button class="rel" data-rel="${esc(x.id)}"><span class="rel-v">${esc([x.venueShort || x.venue || 'Paper', x.date ? age(x.date) : x.year].filter(Boolean).join(' · ')).slice(0, 90)}</span><b>${esc(x.title)}</b></button>`).join('')}</div><p class="hint small">Live from Crossref · tap one to open its slides</p>` : `<p class="hint">${navigator.onLine ? 'No new papers found just now.' : 'You are offline.'}</p>`}${link(scholarFind(it.q), 'More on Google Scholar ↗', 'mini-btn')}</div>`; }
  if (s.learn === 'videos') { const base = L.find(it.rel), vs = videos(it), more = base ? videos(base).filter(v => !vs.some(x => x.id === v.id)) : [], all = [...vs, ...more], name = base ? short(base.title) : it.title;
    return `<div class="slide">${head}<div class="lvids">${all.map(v => link(ytWatch(v.id), `<span class="lv-t"><img src="${thumb(v.id)}" alt="" loading="lazy" referrerpolicy="no-referrer"><i>▶</i></span><span><b>${esc(v.t)}</b><em>${esc([v.c, v.m && v.m + ' min', v.fresh && 'new'].filter(Boolean).join(' · '))}</em></span>`, 'lvid')).join('')}</div>${all.length ? '' : '<p>No hand-picked video yet. Search results are one tap away.</p>'}${link(ytFind(name), `Search YouTube for “${esc(short(name))}” ↗`, 'mini-btn')}</div>`; }
  if (s.learn === 'sources') { const base = L.find(it.rel), rs = [...(it.learn === 'new' ? [{ t: it.title, u: it.u }] : []), ...sources(it), ...(base ? sources(base) : [])], w = it.wiki || base?.wiki;
    return `<div class="slide">${head}<div class="lsrcs">${rs.map(r => link(r.u, `<b>${esc(r.t)}</b><em>${esc(host(r.u))} ↗</em>`, 'lsrc')).join('')}${w ? link(wikiUrl(w), `<b>${esc(w)}</b><em>Wikipedia, for a quick overview ↗</em>`, 'lsrc') : ''}${link('https://www.semanticscholar.org/search?sort=pub-date&q=' + encodeURIComponent(it.q), '<b>Newest papers</b><em>Semantic Scholar, sorted by date ↗</em>', 'lsrc')}${link('https://ocw.mit.edu/search/?q=' + encodeURIComponent(short(base ? base.title : it.title)), '<b>University courses</b><em>MIT OpenCourseWare search ↗</em>', 'lsrc')}</div></div>`; }
  return '';
};
})();
