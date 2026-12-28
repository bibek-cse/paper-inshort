/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
/* PaperInShot UI — live, client-side, no build step, no inline scripts (CSP-safe). Data layer: api.js */
(() => {
'use strict';
// Safety net: if a script failed to load or parse, say so instead of hanging on "connecting…".
const fatal = msg => {
  const st = document.getElementById('statusText'), f = document.getElementById('feed');
  if (st) { st.textContent = 'app failed to start'; st.parentElement.className = 'status off'; }
  if (f) f.innerHTML = '<div class="empty"><p><b>PaperInShot could not start.</b></p><p>' + String(msg).replace(/[&<>]/g, '') +
    '</p><p>Please reload the page. If this keeps happening, clear the site data and try again.</p></div>';
};
if (!window.RR || !window.RR.DOMAINS) { fatal('A required script (api.js) did not load.'); return; }
window.addEventListener('error', e => { if (!document.querySelector('#feed .reel')) fatal(e.message || 'Script error'); });
const RR = window.RR, D = RR.DOMAINS, safe = RR.safeUrl, LN = RR.learn;
const KIND = { paper: 'Paper', idea: 'Research idea', concept: 'Concept, made easy' };
const STOP = new Set('the and for with from that this into using based towards toward via over under are our their its than then them these those such can not but has have had was were been being what when where which while who will would could should may might also more most less very much many any each other some only same new novel approach method methods paper propose proposed show results model models data dataset learning deep neural network networks task tasks study analysis framework'.split(' '));
const PKEY = 'rr_profile_v1', CHUNK = 20;
const OWNER = { name: 'Bibek', gh: 'bibek-cse', home: 'https://bibek-cse.github.io/paper-inshort/', year: 2026 };
const COPY = `<p class="copyright">© ${OWNER.year} PaperInShot · created by <a href="https://github.com/${OWNER.gh}" target="_blank" rel="noopener noreferrer">${OWNER.name} (@${OWNER.gh})</a> · All rights reserved.</p>`;
const ALLOWED_HOSTS = ['bibek-cse.github.io', 'localhost', '127.0.0.1'];
const FEED_DOMAINS = ['deepfake', 'watermark', 'voice', 'forensics', 'face', 'signature', 'biometrics', 'document', 'architecture'];
const S = {
  tab: 'foryou', domain: null, byDomain: {}, interest: [], trending: [], classics: [], seedIdeas: [], ideas: [], concepts: [], extras: [], sota: null, ddl: null,
  profile: load(PKEY, { terms: {}, liked: [], saved: {}, opened: [], searches: [] }), seen: new Set(load('rr_seen', [])), extra: {}, pendingNew: 0, deck: null, lastSync: null, view: [], shown: 0, installEvt: null, relPool: {}, pending: 0,
};
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
const saveProfile = () => { try { localStorage.setItem(PKEY, JSON.stringify(S.profile)); RR.disk.backup(); } catch (e) { RR.cache.prune(); } };

// ---------------------------------------------------------------- utils
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const href = u => esc(safe(u || '') || '#');
const A = (u, txt, cls = '') => safe(u || '') ? `<a class="${cls}" href="${href(u)}" target="_blank" rel="noopener noreferrer">${txt}</a>` : '';
/* Paper text → safe HTML: "[Pinto et al., 2024](url)" becomes a clean hyperlink, "work([…](…))" gets its space back,
   leftover markdown/LaTeX noise is removed, and truncation never cuts through a link. */
function rich(t, max = Infinity) {
  const normalize = t => RR.smooth(RR.normLinks(t).replace(/(\w)\(\[/g, '$1 ([')).replace(/\\(textbf|textit|emph|mathrm|mathbf)\{([^}]*)\}/g, '$2');
  t = window.BookMath ? BookMath.preserve(RR.tex(t, true),normalize) : normalize(t);
  const re = /\[([^\]]{1,200})\]\((https?:[^)\s]+)\)/g, strip = x => (RR.texPlain || RR.tex)(x, true).replace(/\*\*|__|\$/g, '').replace(/\\[a-zA-Z]+/g, '').replace(/\s{2,}/g, ' ');
  const clean = x => window.BookMath ? BookMath.preserve(x,strip) : strip(x);
  let out = '', vis = 0, last = 0, done = false, m;
  const bare = x => {   // leftover bare URLs, e.g. "(https://arxiv.org/html/…#bib.bib11)" → a short "[ref]" link instead of the raw address
    let h = '', i = 0; const R = /\(?\s*(https?:\/\/[^\s()<>]+[^\s()<>.,;:])\s*\)?/g; let m;
    while ((m = R.exec(x))) {
      const url = safe(m[1]); h += esc(x.slice(i, m.index)); i = R.lastIndex;
      let label = 'link'; try { const u = new URL(url); label = /#bib/.test(u.hash) ? 'ref' : u.hostname.replace(/^www\./, ''); } catch (e) {}
      h += url ? ` <a class="cite" href="${esc(url)}" target="_blank" rel="noopener noreferrer">[${esc(label)}]</a>` : esc(m[0]);
    }
    return h + esc(x.slice(i));
  };
  const text = x => { if (done) return; x = clean(x); if (vis + x.length > max) { x = window.BookMath?.cut(x, Math.max(0, max - vis)) ?? x.slice(0, Math.max(0, max - vis)).replace(/\s+\S*$/, '') + '…'; done = true; } vis += x.length; out += bare(x); };
  while ((m = re.exec(t)) && !done) {
    text(t.slice(last, m.index)); last = re.lastIndex; if (done) break;
    const label = clean(m[1]), url = safe(m[2]);
    if (vis + label.length > max) { out += '…'; done = true; break; }
    vis += label.length; out += url ? `<a class="cite" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label);
  }
  if (!done) text(t.slice(last));
  return out;
}
const plain = t => RR.mdPlain(t);
const tokens = s => String(s || '').toLowerCase().match(/[a-z][a-z0-9\-]{2,}/g)?.filter(w => !STOP.has(w)) || [];
const fmtDate = d => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }
function status(txt, state = 'ok') { $('#status').className = 'status ' + state; $('#statusText').textContent = txt; }
const cite = p => `${p.firstAuthor || (p.authors || '').split(',')[0]}${(p.nAuthors || 2) > 1 ? ' et al.' : ''}, ${p.venueShort || p.venue || 'preprint'} ${p.year || ''}`.trim();
const scholar = p => 'https://scholar.google.com/scholar?q=' + encodeURIComponent('"' + p.title + '"');
const tierBadge = p => {
  if (!p.tier) return '';
  const l = p.tier === 'Pre' ? 'Preprint' : ['IEEE', 'ACM', 'Q1', 'J', 'Soc'].includes(p.tier) ? p.venueShort : `${p.tier} · ${p.venueShort}`;
  return `<span class="tier t-${p.tier.replace('*', 's')}"${p.venueShort && p.tier !== 'Pre' ? ` data-venue="${esc(p.venueShort)}" role="button" title="About this venue"` : ''}>${esc(l)}</span>`;
};
const access = p => p.type !== 'paper' ? '' : RR.isOpen(p) ? '<span class="acc oa">open</span>'
  : RR.campus.on ? '<span class="acc campus">Check campus access</span>' : '<span class="acc lock">Access may be required</span>';

function applyTheme() {
  const s = RR.settings, h = document.documentElement; h.dataset.theme = s.theme;
  if (s.accent) h.style.setProperty('--accent', s.accent); else h.style.removeProperty('--accent');
  $('meta[name=theme-color]').content = getComputedStyle(h).getPropertyValue('--bg').trim() || '#0d0f14';
}

// ---------------------------------------------------------------- personalisation
let policy;
try { policy = window.createPaperPolicy?.(tokens, localStorage); } catch {}
const adaptive = () => policy && RR.settings.personalRank !== 'off';
function bump(it, w) {
  if (adaptive()) policy.feedback(it, w);
  const t = S.profile.terms;
  tokens(it.title).forEach(k => t[k] = (t[k] || 0) + w);
  if (it.domain) t['@' + it.domain] = (t['@' + it.domain] || 0) + w;
  saveProfile();
}
function score(it, opened) {
  const t = S.profile.terms; let s = 0, best = null, bw = 0;
  new Set(tokens(it.title + ' ' + (it.abstract || it.inshort || '').slice(0, 400))).forEach(k => { const w = t[k] || 0; s += w; if (w > bw) { bw = w; best = k; } });
  s += (t['@' + it.domain] || 0) * 1.5 + (RR_TIER_RANK[it.tier] || 0) * 1.2 + Math.log10((it.cites || 0) + 1) * 2;
  if (it.date) s += Math.max(0, 12 - (Date.now() - new Date(it.date)) / 864e5 / 20);
  if (it.fresh) s += 2;
  if (it.isNew) s += 8;
  if (opened.has(it.id)) s -= 8;
  return { s, why: bw >= 3 ? best : null };
}
const topInterests = n => Object.entries(S.profile.terms).filter(([k]) => !k.startsWith('@') && k.length > 3).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

// ---------------------------------------------------------------- live data
async function loadDomain(d, force) {
  try {
    const papers = await RR.domainPapers(d, { force });
    if (papers.length) S.byDomain[d] = papers;
    else S.byDomain[d] = S.byDomain[d] || [];
  } catch (e) {
    S.byDomain[d] = S.byDomain[d] || [];
    if (!S.byDomain[d].length) throw e;
  }
  return S.byDomain[d];
}
let syncing = false, campusReady = Promise.resolve();
async function sync(force = false, background = false) {
  if (syncing) return;
  if (!navigator.onLine) { status('network unavailable · showing saved papers', 'off'); return; }
  syncing = true;
  try {
  if (!background) status('checking network…', 'busy');
  // Campus lookup is not required for paper fetching.
  campusReady=RR.detectCampus().catch(() => {});
  if (!background) status(RR.campus.on ? 'campus mode · fetching more papers…' : 'fetching live papers…', 'busy');
  const want = S.domain ? [S.domain] : FEED_DOMAINS;
  // Bounded concurrency prevents browser/API saturation. Each completed domain
  // becomes visible without waiting for the rest.
  let succeeded = 0, failed = 0, cursor = 0, lastPaint = 0;
  const paint = (final = false) => {
    const count = allPapers().length;
    status(`${RR.campus.on ? '🎓 campus · ' : ''}${count} papers · loading ${succeeded + failed}/${want.length}…`, 'busy');
    if (S.deck || !['foryou', 'paper'].includes(S.tab)) return;
    const now = Date.now();
    if (!final && now - lastPaint < 650) return;
    lastPaint = now;
    const feed = $('#feed'), oldScroll = feed.scrollTop;
    const firstId = feed.querySelector('.reel[data-id]')?.dataset.id;
    const oldShown = S.shown;
    S.view = list();
    // Keep already rendered cards stable while a reader is scrolling.
    if (oldScroll > 80 && firstId && S.view.some(o => (o.x || o).id === firstId)) {
      const shownIds = new Set([...feed.querySelectorAll('.reel[data-id]')].map(n => n.dataset.id));
      const additions = S.view.filter(o => !shownIds.has((o.x || o).id));
      const byId=new Map(S.view.map(o=>[(o.x||o).id,o]));
      if([...shownIds].every(id=>byId.has(id))){
        S.view=[...[...shownIds].map(id=>byId.get(id)), ...additions];
        return;
      }
    }
    feed.innerHTML = '';
    S.shown = 0;
    const target = Math.max(CHUNK, oldShown);
    while (S.shown < target && S.shown < S.view.length) more();
    feed.scrollTop = oldScroll;
  };
  const worker = async () => {
    while (cursor < want.length) {
      const d = want[cursor++];
      try { await loadDomain(d, force); succeeded++; }
      catch (e) { failed++; }
      paint();
    }
  };
  await Promise.all(Array.from({length: Math.min(2, want.length)}, worker));
  paint(true);
  try { S.trending = await RR.hfTrending(); } catch (e) {}   // Hugging Face trending, sorted into your areas
  const ints = topInterests(2);
  if (ints.length) S.interest = (await Promise.allSettled(ints.map(q => RR.queryPapers(q)))).flatMap(r => r.status === 'fulfilled' ? r.value.slice(0, 12) : []);
  // LinkedIn-style freshness: anything not seen before is "new" and floats to the top
  const all = allPapers(), firstVisit = S.seen.size === 0; let fresh = 0;
  all.forEach(p => { if (!firstVisit && !S.seen.has(p.id)) { p.isNew = true; fresh++; } });
  refreshPaperConcepts();
  S.lastSync = Date.now();
  refreshStatus(all.length > 0);
  if (background) { if (fresh && !S.deck) { S.pendingNew = fresh; showNewPill(); } }
  else if (!S.deck && !['foryou', 'paper', 'concept', 'jobs', 'saved'].includes(S.tab)) render();
  all.forEach(p => S.seen.add(p.id));
  try { localStorage.setItem('rr_seen', JSON.stringify([...S.seen].slice(-4000))); } catch (e) {}
  } finally { syncing = false; }
}
function showNewPill() {
  let b = $('#newPill');
  if (!b) { b = document.createElement('button'); b.id = 'newPill'; b.className = 'newpill'; document.body.appendChild(b);
    b.addEventListener('click', () => { b.remove(); S.pendingNew = 0; if (S.tab !== 'foryou' && S.tab !== 'paper') setTab('foryou'); else render(); $('#feed').scrollTo({ top: 0, behavior: 'smooth' }); }); }
  b.textContent = `↑ ${S.pendingNew} new paper${S.pendingNew === 1 ? '' : 's'}`;
}
function refreshStatus(ok = true) {
  if (S.tab === 'concept' && LN.items.length) return conceptStatus();
  const n = allPapers().length;
  if (!navigator.onLine) return status(`offline · ${n} saved papers`, 'off');
  if (!RR.netOk && !RR.fromCache && RR.netFail) return status(n ? `paper sources busy · showing ${n} saved papers · tap ⟳` : 'could not reach paper sources · tap ⟳ to retry', 'off');
  if (!ok) return status('connected · no papers retrieved yet · tap ⟳', 'ok');
  status(`${RR.campus.on ? '🎓 campus · ' : ''}live · ${allPapers().length} papers · ${ago(S.lastSync)}`, RR.campus.on ? 'campus' : 'ok');
}
function allPapers() {
  const seen = new Set(), out = [];
  [...Object.values(S.byDomain).flat(), ...S.interest, ...S.trending].forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); out.push(p); } });
  return out;
}
// Build concise, source-grounded concept lessons from newly fetched papers.
// Never invent architecture steps: only use sentences actually in the abstract.
function paperConcepts() {
  const papers = allPapers().filter(p => p.type === 'paper' && p.abstract && p.title);
  const seen = new Set(S.concepts.map(x => x.title.toLowerCase()));
  const out = [];
  for (const p of papers.slice().sort(discoveryCompare)) {
    if (out.length >= 120) break;
    const abstract = String(p.abstract).replace(/\s+/g, ' ').trim();
    const sentences = abstract.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
    const method = sentences.filter(x => /\b(propos\w*|introduc\w*|present\w*|develop\w*|framework|architect\w*|pipeline|module|encoder|decoder|transformer|network|training|attention|feature|fusion)\b/i.test(x)).slice(0, 4).map(x => x.trim());
    if (method.length < 2 || abstract.length < 180) continue;
    const title = 'Inside the method: ' + p.title;
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const result = sentences.find(x => /\b(result\w*|experiment\w*|outperform\w*|improv\w*|achiev\w*|benchmark\w*|evaluat\w*)\b/i.test(x));
    const novelty = sentences.find(x => /\b(propos\w*|introduc\w*|novel\w*|present\w*|develop\w*)\b/i.test(x));
    const slides = [
      { title: 'Concept overview', icon: '📖', text: sentences.slice(0, 2).join(' ').trim() },
      { title: 'Method architecture · visual pipeline', icon: '🏗️', flow: method.map(x => x.length > 220 ? x.slice(0, 217) + '…' : x) },
      { title: 'Core idea', icon: '💡', text: novelty || method[0] },
      { title: 'How the components connect', icon: '⚙️', flow: method.slice(0, 3) },
      { title: 'Evidence and evaluation', icon: '📊', text: result || 'The abstract does not report a specific quantitative result; consult the original paper.' },
      { title: 'Read the original paper', icon: '📄', text: p.title + ' — ' + (p.venue || p.venueShort || 'Research paper') + ', ' + (p.year || '') }
    ];
    out.push({ id: 'concept-paper-' + String(p.id).replace(/[^a-z0-9_-]/gi, '-'), type: 'concept',
      domain: p.domain, title, authors: 'Concept derived from a research paper',
      inshort: sentences[0]?.trim() || abstract.slice(0, 240), slides,
      url: p.url || p.pdf, sourcePaperId: p.id, year: p.year, paperDerived: true });
  }
  return out;
}
function foundationalConceptSlides(it) {
  const title = String(it.title || '').toLowerCase();
  if (!/equal error rate|^eer\b/.test(title)) return [];
  return [
    { title: 'EER: precise operating-point definition', icon: '∑', text: 'For a similarity score s and acceptance threshold τ: FAR(τ)=P(s≥τ | impostor) and FRR(τ)=P(s<τ | genuine). EER is the error rate at a threshold where FAR and FRR intersect (or an interpolated crossing).' },
    { title: 'How to calculate EER correctly', icon: '⚙️', flow: ['Collect genuine and impostor trial scores with ground-truth labels.', 'Sweep unique score thresholds and calculate FAR and FRR.', 'Locate the crossing; interpolate between adjacent thresholds when necessary.', 'Report EER as a percentage, with trial protocol and confidence interval when feasible.'] },
    { title: 'Why EER alone can mislead', icon: '⚠️', points: ['EER is threshold-independent as a summary, but it is evaluated at a particular equal-error operating point.', 'Deployment may require FAR far below EER; report TAR at a specified FAR.', 'Class imbalance, subject overlap, score calibration and dataset shift affect interpretation.', 'For spoofing countermeasures, EER alone does not represent tandem ASV system costs.'] },
    { title: 'Where EER is used', icon: '📍', points: ['Speaker verification: compare genuine-speaker and impostor trials.', 'Face recognition: evaluate one-to-one verification score distributions.', 'Signature verification: compare genuine and skilled/random forgery trials.', 'Presentation-attack and audio deepfake detection: measure class-separation performance, alongside application-specific metrics.'] },
    { title: 'Related metrics: choose by the task', icon: '📊', points: ['ROC: TAR versus FAR across thresholds; AUC summarizes discrimination.', 'DET: FRR versus FAR, often on normal-deviate axes.', 'TAR@FAR=0.1%: useful when false accepts are costly.', 'minDCF: minimum weighted decision cost given priors and error costs.', 't-DCF: assesses spoofing countermeasures jointly with speaker verification.'] },
    { title: 'Reference: biometric evaluation', icon: '📚', text: 'NIST Face Recognition Vendor Test (FRVT/FRTE) reports verification operating points, including false-match and false-non-match trade-offs. Reference: https://pages.nist.gov/frvt/' },
    { title: 'Reference: speaker verification', icon: '📚', text: 'NIST Speaker Recognition Evaluation (SRE) uses detection error trade-offs and decision cost functions. Reference: https://www.nist.gov/itl/iad/mig/speaker-recognition' },
    { title: 'Reference: anti-spoofing', icon: '📚', text: 'ASVspoof evaluation protocols report EER and tandem detection cost function (t-DCF) for spoofing countermeasures. Reference: https://www.asvspoof.org/' }
  ];
}
function engineeringConceptSlides(p, text, figures) {
  const slides = [];
  const asText = x => Array.isArray(x) ? x.map(v => typeof v === 'string' ? v : v?.text || '').filter(Boolean) : [];
  if (text?.problem?.length) slides.push({ title: 'Engineering problem and constraints', icon: '🎯', points: asText(text.problem) });
  if (text?.contrib?.length) slides.push({ title: 'Why this approach? Contributions', icon: '💡', points: asText(text.contrib) });
  if (figures?.arch) slides.push({ title: 'Original ' + (figures.arch.kind === 'Architecture' ? 'architecture' : 'diagram') + ' · full figure', icon: '🏗️',
    text: 'Figure ' + figures.arch.n + ': ' + (figures.arch.caption || '') });
  if (figures?.method) slides.push({ title: 'Method design decisions', icon: '⚙️',
    text: typeof figures.method === 'string' ? figures.method : '' });
  if (figures?.tables?.length) slides.push({ title: 'Ablations and design evidence', icon: '📊',
    points: figures.tables.filter(t => /ablation|component|comparison|parameter|variant/i.test(t.caption || '')).slice(0, 5).map(t => 'Table ' + t.n + ': ' + t.caption) });
  if (text?.limitations || figures?.limitations) slides.push({ title: 'Failure modes and limitations', icon: '⚠️',
    text: text?.limitations || figures?.limitations });
  slides.push({ title: 'Engineering questions to investigate', icon: '🔍', points: [
    'Which component is necessary, and what does the ablation evidence show?',
    'What accuracy, computation, memory or latency trade-offs are reported?',
    'Which assumptions fail under distribution shift or unseen data?',
    'Which alternatives are evaluated, and which comparisons remain open?'
  ] });
  return slides;
}
function updatePaperConcept(p, text, figures) {
  if (!p || !text && !figures) return;
  const id = 'concept-paper-' + String(p.id).replace(/[^a-z0-9_-]/gi, '-');
  const extra = engineeringConceptSlides(p, text, figures);
  const saved = RR.cache.get('engineering-concept-v1:' + p.id, 24 * 14) || [];
  const slides = extra.length > saved.length ? extra : saved;
  if (extra.length > saved.length) RR.cache.set('engineering-concept-v1:' + p.id, extra);
  const concept = (S.paperConcepts || []).find(c => c.id === id);
  if (concept) {
    concept.slides = [...concept.slides.filter(x => !x.engineering), ...slides.map(x => ({ ...x, engineering: true }))];
    concept.authors = 'Paper-grounded engineering concept';
  }
}
function refreshPaperConcepts() {
  S.paperConcepts = paperConcepts();
  allPapers().forEach(p => {
    const cached = RR.cache.get('engineering-concept-v1:' + p.id, 24 * 14);
    if (cached?.length) updatePaperConcept(p, null, null);
  });
}
const findItem = id => S.extra[id] || LN.find(id) || RR.disk.index[id]?.it || [...allPapers(), ...S.classics, ...S.ideas, ...S.seedIdeas, ...S.concepts, ...(S.paperConcepts || []), ...Object.values(S.profile.saved)].find(x => x.id === id);

// ---------------------------------------------------------------- feed
// Rotate discovery order once per page visit, without randomizing saved items.
const FEED_VISIT_KEY = 'rr:feed-visit';
const feedVisit = (() => {
  try {
    const n = (Number(localStorage.getItem(FEED_VISIT_KEY)) || 0) + 1;
    localStorage.setItem(FEED_VISIT_KEY, String(n % 1000000));
    return n;
  } catch (e) { return Math.floor(Date.now() / 60000); }
})();
function venuePriority(it) {
  if (it.type !== 'paper') return 0;
  const venue = [it.venueShort, it.venue].filter(Boolean).join(' ').toUpperCase();
  const elite = /\b(CVPR|ICLR|IJCAI|ICCV|NeurIPS|ICML|AAAI|ECCV|ACL|EMNLP|SIGGRAPH|ACM MM|ACMMM|TPAMI|T-PAMI|JMLR|TMLR)\b/i.test(venue);
  const tier = String(it.tier || '').toUpperCase();
  return elite || /^(A\*|A-STAR|A\+)$/.test(tier) ? 2 : /^(A|Q1)$/.test(tier) ? 1 : 0;
}
function publicationYear(it) {
  const year = Number(it.year) || Number(String(it.date || '').slice(0, 4));
  return Number.isFinite(year) ? year : 0;
}
function cohortCompare(a, b) {
  const year = new Date().getFullYear();
  const pa = venuePriority(a), pb = venuePriority(b);
  if (pa !== pb) return pb - pa;
  const ya = publicationYear(a), yb = publicationYear(b);
  const currentA = ya === year ? 1 : 0, currentB = yb === year ? 1 : 0;
  if (currentA !== currentB) return currentB - currentA;
  return yb - ya;
}
function discoveryCompare(a, b) {
  return cohortCompare(a, b) || (!!b.isNew - !!a.isNew) || (b.date || '').localeCompare(a.date || '');
}
function rotateDiscovery(items) {
  if (items.length < 2) return items;
  // Rotate only inside the same venue-priority and publication-year cohort.
  // A refresh must not push a lower-tier or older paper above current top-tier work.
  const first = items[0], year = publicationYear(first), tier = venuePriority(first);
  let n = 0;
  while (n < items.length && n < 12 && publicationYear(items[n]) === year && venuePriority(items[n]) === tier) n++;
  if (n < 2) return items;
  const shift = feedVisit % n;
  return [...items.slice(shift, n), ...items.slice(0, shift), ...items.slice(n)];
}
function list() {
  const inD = x => !S.domain || x.domain === S.domain;
  switch (S.tab) {
    case 'paper': { const ps = (S.domain ? S.byDomain[S.domain] || [] : allPapers()).filter(inD); return rotateDiscovery((ps.length ? ps : S.classics.filter(inD)).slice().sort(discoveryCompare)); }
    case 'idea': return [...S.ideas, ...S.seedIdeas].filter(inD);
    case 'concept': return LN.area === 'papers' ? S.paperConcepts || [] : LN.area === 'ideas' ? [...S.ideas, ...S.seedIdeas] : LN.list(S.profile);
    case 'saved': return [...new Map([...PaperPDF.list(), ...RR.disk.list(), ...Object.values(S.profile.saved)].map(x=>[x.id,x])).values()].filter(inD);
    default: {
      // For You is exclusively a paper discovery feed.
      // Ideas and educational concepts belong only in the Concepts tab.
      const papers = [...allPapers(), ...S.classics].filter(x => x.type === 'paper' && inD(x));
      const unique = [...new Map(papers.map(p => [p.id, p])).values()];
      const opened = new Set(S.profile.opened);
      const rows = unique.map(x => ({ x, ...score(x, opened) }));
      if (adaptive() && policy.updates) {
        for (const row of rows) row.s += policy.bonus(row.x);
        return rows.sort((a, b) => cohortCompare(a.x, b.x) || b.s - a.s || discoveryCompare(a.x, b.x));
      }
      return rotateDiscovery(rows
        .sort((a, b) => discoveryCompare(a.x, b.x) || b.s - a.s));

    }
  }
}
const venueYear = it => [it.venueShort || (it.venue || '').replace(/^\d{4}\s+/, '').slice(0, 48), it.year].filter(Boolean).join(' ');
const pubLine = it => it.upcoming ? 'To appear' : it.date ? 'Published ' + fmtDate(it.date) : '';
function heroHTML(it) {
  const d = D[it.domain] || D.cv;
  if (it.type === 'paper') {
    const insts = (it.insts || []).slice(0, 3);
    return `<div class="hero ph" style="--g1:${d.grad[0]};--g2:${d.grad[1]}">
      <div class="ph-top"><span class="ph-venue">${esc(venueYear(it) || 'Preprint')}</span>${it.tier && it.tier !== 'Pre' ? `<span class="ph-tier">${esc(RR_TIER_LABEL[it.tier] || it.tier)}</span>` : ''}</div>
      ${insts.length ? `<div class="ph-insts">${insts.map(i => `<span>🏛 ${esc(i)}</span>`).join('')}${(it.insts || []).length > 3 ? `<span>+${it.insts.length - 3} more</span>` : ''}</div>` : ''}
      <div class="ph-auth">${esc(it.authors || '')}</div>
      <div class="ph-foot"><span>${esc(pubLine(it))}</span><span class="ph-dom">${d.glyph} ${esc(d.label)}</span></div>
      ${RR.settings.hero === 'figure' ? '<div class="ph-fig">◌ fetching architecture figure…</div>' : ''}</div>`;
  }
  const steps = (it.slides || []).slice(0, 4).map(x => x.title).filter(Boolean);
  const figCache = it.sourcePaperId ? RR.cache.get('concept-fig-v1:' + it.sourcePaperId, 24 * 14) : null;
  const visual = figCache?.arch || figCache?.figs?.[0];
  if (visual?.src || visual?.srcs?.length) return `<div class="hero rm concept-visual" style="--g1:${d.grad[0]};--g2:${d.grad[1]}"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(visual.src || visual.srcs[0])}" alt="Source-paper concept figure"><span class="rm-kind">Research concept · source figure</span></div>`;
  return `<div class="hero rm" style="--g1:${d.grad[0]};--g2:${d.grad[1]}">
    <span class="rm-kind">${esc(KIND[it.type] || it.type)} · ${esc(d.label)}</span>
    <ol>${steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>`;
}
function conceptCard(it) {
  const d = D[it.domain] || D.cv;
  const title = String(it.title || '').replace(/^Inside the method:\s*/i, '');
  const short = title.split(/[—:]/)[0].trim();
  return `<section class="reel concept-tile" data-id="${esc(it.id)}" style="--g1:${d.grad[0]};--g2:${d.grad[1]}"><article class="card concept-card concept-textonly" data-open>
    <div class="concept-caption"><span class="concept-kicker">${esc(d.label)}</span><h2>${esc(short)}</h2></div>
  </article></section>`;
}
function card(it, why) {
  if (it.learn) return LN.card(LN.find(it.id) || it, S.profile.liked.includes(it.id), !!S.profile.saved[it.id]);
  if (S.tab === 'concept' && it.type !== 'paper') return conceptCard(it);
  const liked = S.profile.liked.includes(it.id), saved = !!S.profile.saved[it.id], src = it.type === 'paper' ? RR.sourceOf(it) : null;
  return `<section class="reel" data-id="${esc(it.id)}"><article class="card">
    ${heroHTML(it)}
    <div class="body" data-open>
      <div class="badges">${tierBadge(it)}${access(it)}${it.cites ? `<span class="cites">↗ ${it.cites} cites</span>` : ''}${it.isNew ? '<span class="isnew">NEW</span>' : it.fresh ? '<span class="cites">just published</span>' : ''}${it.classic ? '<span class="cites">classic</span>' : ''}${it.upvotes ? `<span class="cites" title="Hugging Face upvotes">🔥 ${it.upvotes}</span>` : ''}${PaperPDF.has(it) ? '<span class="cites">PDF saved</span>' : RR.disk.has(it.id) ? '<span class="cites">Reading notes</span>' : ''}${it.web ? '<span class="cites" title="Found by web search">🌐 web</span>' : ''}</div>
      <h2>${esc(it.title)}</h2>
      <p class="inshort">${esc(it.inshort || RR.quickSummary(it).inshort)}</p>
      ${why ? `<div class="reasons">● because you follow “${esc(why)}”</div>` : ''}
      ${it.type !== 'paper' ? `<div class="meta">${esc(it.authors || '')}</div>` : ''}
    </div>
    <div class="actions">
      <button data-act="like" class="${liked ? 'on' : ''}" aria-label="Like">${liked ? '♥' : '♡'}</button>
      <button data-act="save" class="${saved ? 'on' : ''}" aria-label="Save">${saved ? '★' : '☆'}</button>
      <button data-act="share" aria-label="Share" title="Share">⤴</button>
      <button data-act="ask" class="askmini" aria-label="Ask AI">✦${window.PaperAgents && it.type==='paper' ? ' Scholar' : ''}</button>
      ${src ? A(src.url, esc(({ 'ACM Digital Library': 'ACM DL', 'Publisher (DOI)': 'Publisher', 'NeurIPS Proceedings': 'NeurIPS', 'IET Digital Library': 'IET', 'AAAI Proceedings': 'AAAI', 'IJCAI Proceedings': 'IJCAI', 'CVF Open Access': 'CVF' })[src.label] || src.label) + ' ↗', 'srcbtn') : ''}
      <button data-act="open" class="open">Slides ▸</button>
    </div></article></section>`;
}
function render() {
  const feed = $('#feed'); const grid = S.tab === 'concept' && ['papers', 'ideas'].includes(LN.area);
  feed.classList.toggle('nosnap', ['jobs', 'saved', 'deadline', 'sota', 'venue'].includes(S.tab) || grid);
  feed.classList.toggle('concept-grid', grid);
  if (S.tab === 'saved') return PaperLibrary(feed, list(), openDeck);
  if (S.tab === 'jobs') return Jobs.show(feed);
  if (S.tab === 'deadline') return renderDeadlines();
  if (S.tab === 'sota') return renderSota();
  if (S.tab === 'venue') return renderVenueTab();
  if (S.tab === 'idea') { S.tab = 'concept'; return render(); }
  S.view = list(); S.shown = 0;
  if (!S.view.length) { feed.innerHTML = `<div class="empty">${S.tab === 'saved' ? 'Nothing saved yet — tap ☆ on any paper.' : S.tab === 'concept' && LN.items.length ? 'Nothing here yet. Connect to the internet and tap ⟳.' : 'Loading…'}</div>`; return; }
  feed.innerHTML = ''; feed.scrollTop = 0; more(); if (S.tab === 'concept' && !grid) LN.markSeen(S.view[0]?.id);
}
function more() {   // chunked rendering keeps the DOM small and scrolling smooth
  const feed = $('#feed'), next = S.view.slice(S.shown, S.shown + CHUNK); if (!next.length) return;
  feed.insertAdjacentHTML('beforeend', next.map(o => o.x ? card(o.x, o.why) : card(o)).join(''));
  S.shown += next.length; observe();
  const its = next.map(o => o.x || o).filter(x => x.learn);
  if (its.length) LN.fit(feed);
  if (its.length) LN.hydrate(its).then(d => LN.repaint(feed, d)).catch(() => {});
}

function leadFigure(f){
  const visible=g=>g&&!g.resultPage&&(g.src||g.srcs?.length);
  return [RR.mainFigure(f?.figs),f?.arch,f?.teaser,f?.results,...(f?.figs||[])].find(visible);
}
function updateHero(it,f){
  if(RR.settings.hero!=='figure'||!leadFigure(f))return;
  const reel=[...document.querySelectorAll('#feed .reel')].find(el=>el.dataset.id===it.id);
  if(reel)setHeroFig(reel,it,f);
}
let io;
function observe() {
  io = io || new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    if (e.target.classList.contains('reel') && e.target === $('#feed').lastElementChild) more();
    if (RR.settings.hero !== 'figure') return;
    const it = findItem(e.target.dataset.id); if (!it || it.type !== 'paper') return;
    const mark = () => { const n = e.target.querySelector('.ph-fig'); if (n) n.textContent = 'Method overview in Slides'; };
    // Local artwork can be shown without waiting for a remote article.
    window.PdfFigures?.saved(it).then(pics=>{
      if(pics.length)setHeroFig(e.target,it,{figs:pics.filter(x=>!x.resultPage)});
    }).catch(()=>{});
    const live = () => RR.figures(it).then(f => leadFigure(f) ? setHeroFig(e.target, it, f) : mark()).catch(mark);
    RR.diagrams.then(() => { const g = RR.diagram(it); if (g) setHeroFig(e.target, it, { figs: [g] }, live); else live(); });
  }), { root: $('#feed'), rootMargin: '0px 0px 100% 0px' });
  document.querySelectorAll('.reel:not([data-o])').forEach(r => { r.dataset.o = 1; io.observe(r); });
}
function setHeroFig(reel,it,f,failed){
  const h=reel.querySelector('.hero'),g=leadFigure(f);
  if(!h||!g)return;
  const rank=(g.kind==='Architecture'?6:g.kind==='Overview'?4:0)+(g.pdf?2:1);
  if(+h.dataset.rank>=rank)return;
  const img=new Image();
  img.alt='Figure '+g.n+' · '+(g.caption||it.title);
  img.decoding='async';img.referrerPolicy='no-referrer';
  img.onload=()=>{
    if(!h.isConnected||+h.dataset.rank>=rank)return;
    h.dataset.rank=rank;h.className='hero fig';h.replaceChildren(img);
    h.insertAdjacentHTML('beforeend','<span class="figlabel">FIG. '+esc(String(g.n))+' · '+esc((g.kind||'Original figure').toUpperCase())+'</span><span class="figvenue">'+esc(venueYear(it))+'</span><span class="figcite">'+esc(cite(it))+'</span>');
  };
  img.onerror=()=>{if(failed)return failed();const n=h.querySelector('.ph-fig');if(n)n.textContent='Open slides for paper details';};
  img.src=g.src||g.srcs[0];
}

// ---------------------------------------------------------------- ideas, SOTA, deadlines
function renderIdeas() {
  const feed = $('#feed');
  feed.innerHTML = (RR.hasLLM()
    ? `<div class="tabnote">💡 <b>${S.ideas.length ? 'Fresh ideas from today’s papers' : 'Generate fresh ideas'}</b> — built by your AI key from the newest top-venue papers. <button class="mini-btn" id="genIdeas">${S.ideas.length ? 'Regenerate' : 'Generate'}</button></div>`
    : `<div class="tabnote">💡 Add a free AI key in ⚙ to get new research ideas from today’s papers every day.</div>`) + list().map(x => card(x)).join('');
  feed.scrollTop = 0;
  const g = $('#genIdeas'); if (g) g.addEventListener('click', async () => {
    g.disabled = true; g.textContent = 'Thinking…';
    try { RR.cache.set('ideas:' + new Date().toISOString().slice(0, 10), null); S.ideas = await RR.aiIdeas(allPapers().filter(p => p.tier !== 'Pre')); renderIdeas(); }
    catch (e) { toast('AI request failed — check key/model'); g.disabled = false; g.textContent = 'Retry'; }
  });
}
async function renderSota() {
  const feed = $('#feed');
  if (!S.sota) { feed.innerHTML = '<div class="loader">Loading SOTA tables…</div>'; S.sota = await RR.json('data/sota.json').catch(() => ({ domains: [] })); if (S.tab !== 'sota') return; }
  const doms = S.sota.domains.filter(d => !S.domain || d.domain === S.domain);
  feed.innerHTML = `<div class="sota"><h2 class="sectionTitle">Benchmarks</h2>${doms.map(d => {
    const dd = D[d.domain] || D.cv, rising = RR.rising(S.byDomain[d.domain] || []);
    return `<section class="sota-sec"><h3 style="--g1:${dd.grad[0]};--g2:${dd.grad[1]}"><span>${dd.glyph}</span>${esc(dd.label)}</h3>
      <p class="hint">Benchmarks: ${d.benchmarks.map(esc).join(' · ')}</p>
      <div class="tbl"><table><thead><tr><th>Model</th><th>Venue</th><th>Key idea</th><th>Links</th></tr></thead><tbody>
      ${d.models.slice().sort((a, b) => b.year - a.year).map(m => `<tr><td data-l="Model"><b>${esc(m.model)}</b></td><td data-l="Venue"><span class="tier t-${RR.tierOfShort(m.venue).replace('*', 's')}">${esc(m.venue)} ’${String(m.year).slice(2)}</span></td><td data-l="Idea">${esc(m.idea)}</td>
        <td class="links">${A(scholar({ title: m.model + ' ' + m.venue + ' ' + m.year }), 'Paper ↗')}${A(m.code, 'Code ⌥')}</td></tr>`).join('')}
      </tbody></table></div>
      ${rising.length ? `<h4>📈 Rising now (live · citations / month)</h4><div class="rising">${rising.map(({ p, v }) => `<div class="mini" data-id="${esc(p.id)}">${tierBadge(p)}<b>${esc(p.title)}</b><span>${esc(cite(p))} · ${v.toFixed(1)} cites/mo</span></div>`).join('')}</div>`
        : `<p class="hint small">Live “rising” list appears once this domain’s papers load${S.domain ? '' : ' (pick the domain chip)'}.</p>`}
    </section>`;
  }).join('')}<p class="hint small">${esc(S.sota.note || '')}</p>${COPY}</div>`;
  feed.scrollTop = 0;
}
async function renderDeadlines() {
  const feed = $('#feed');
  if (!S.ddl) { feed.innerHTML = '<div class="loader">Fetching live deadlines…</div>'; try { S.ddl = await RR.deadlines(); } catch (e) { S.ddl = []; } if (S.tab !== 'deadline') return; }
  const now = Date.now();
  const extra = S.extras.map(c => ({ name: c.name, what: c.what, t: c.deadline ? new Date(c.deadline) : null, place: c.location, url: safe(c.url), rank: { core: c.tier === 'Soc' ? 'Society' : 'Journal' } }));
  const rows = [...S.ddl, ...extra].sort((a, b) => (!a.t) - (!b.t) || (a.t < now) - (b.t < now) || (a.t < now ? b.t - a.t : a.t - b.t));
  feed.innerHTML = `<div class="dl-list"><h2 class="sectionTitle">Deadlines</h2><p class="hint">Live from ${A('https://github.com/ccfddl/ccf-deadlines', 'ccf-deadlines')} (CORE ranks) + biometrics/forensics society venues · shown in your time zone.</p>` +
    rows.map((c, i) => {
      const days = c.t ? Math.ceil((c.t - now) / 864e5) : null, past = days !== null && days < 0, core = c.rank?.core && c.rank.core !== 'N' ? c.rank.core : '';
      return `<div class="dl ${past ? 'past' : days !== null && days <= 14 ? 'soon' : ''}">
        <h3>${esc(c.name)} ${core ? `<span class="tier t-${core.replace('*', 's')}">${esc(/^[AB]\*?$|^C$/.test(core) ? 'CORE ' + core : core)}</span>` : ''}</h3>
        <div class="count">${!c.t ? 'TBA' : past ? '✓' : days}<small>${!c.t ? '' : past ? 'closed' : days === 1 ? 'day left' : 'days left'}</small></div>
        <div class="what">${esc(c.what)}${c.t ? ' · <b>' + c.t.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + '</b>' : ''}${c.place ? ' · ' + esc(c.place) : ''}${c.date ? ' · ' + esc(c.date) : ''}</div>
        <div class="row">${A(c.url, 'Call for papers ↗')}${c.t && !past ? `<button data-ics="${i}">+ Calendar</button>` : ''}</div></div>`;
    }).join('') + COPY + '</div>';
  feed.scrollTop = 0;
  feed.querySelectorAll('[data-ics]').forEach(b => b.addEventListener('click', () => ics(rows[+b.dataset.ics])));
}
function ics(c) {
  const z = x => x.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z', clean = s => String(s).replace(/[\r\n,;]/g, ' ');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PaperInShot//EN', 'BEGIN:VEVENT', 'UID:' + clean(c.name + c.what).replace(/\W/g, '') + '@rr',
    'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(c.t), 'DTEND:' + z(new Date(+c.t + 36e5)), 'SUMMARY:' + clean(c.name + ' — ' + c.what), 'URL:' + (c.url || ''),
    'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:7 days to ' + clean(c.name), 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Tomorrow: ' + clean(c.name), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
  a.download = c.name.replace(/\W+/g, '_') + '.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function deadlineBanner() {
  try { S.ddl = S.ddl || await RR.deadlines(); } catch (e) { return; }
  const soon = S.ddl.filter(c => c.t && c.t > Date.now() && c.t - Date.now() < 14 * 864e5).sort((a, b) => a.t - b.t)[0];
  if (!soon || sessionStorage.getItem('rr_b') === soon.name) return;
  const d = Math.ceil((soon.t - Date.now()) / 864e5), b = $('#banner');
  b.innerHTML = `⏰ <b>${esc(soon.name)}</b> ${esc(soon.what.toLowerCase())} in ${d} day${d === 1 ? '' : 's'} — tap to see all`;
  b.classList.remove('hidden'); setTimeout(() => b.classList.add('hidden'), 8000);
  b.onclick = () => { b.classList.add('hidden'); sessionStorage.setItem('rr_b', soon.name); setTab('deadline'); };
}

// ---------------------------------------------------------------- deck
function releaseFiles(){
  S.deck?.fileUrls?.forEach(u=>URL.revokeObjectURL(u));
}
function openDeck(it, push = true) {
  releaseFiles();
  if (it.learn) { it = LN.find(it.id) || it; it.slides = LN.slides(it); }
  const base = it.slides ? { inshort: it.inshort, slides: it.slides, by: it.classic ? 'hand-written' : '' } : RR.quickSummary(it);
  // Reuse a completed deck on repeat visits, including on slow connections.
  const cached = it.type === 'paper' && !RR.hasVisuals(it) ? RR.cache.get((window.PaperAgents ? 'scholar-book5:' : 'deck-v7:') + it.id, 24 * 14) : null;
  const dk = { it, i: 0, sum: cached?.sum || base, fig: cached?.fig ?? undefined,
    text: cached?.text, explain: null, s2: cached?.s2 || null,
    crops: {}, ready: true, related: cached?.related || [], quick: RR.diagram(it) };
  dk.related.forEach(x => { S.extra[x.id] = x; });
  dk.loading = it.type === 'paper' && !cached; dk.hi = 0; RR.setFocus(it.id);
  S.deck = dk;
  window.PaperAgents?.attach(dk);
  if (window.PaperAgents) PaperAgents.external = openAsk;
  $('#proofOpen').hidden=it.type!=='paper';
  if (!S.profile.opened.includes(it.id)) { S.profile.opened = [...S.profile.opened, it.id].slice(-500); bump(it, 1); }
  const d = it.learn ? { label: LN.label(it), grad: LN.grad(it) } : D[it.domain] || D.cv;
  $('#deckDomain').textContent = it.learn ? d.label : `${KIND[it.type] || ''} · ${d.label}`;
  $('#deckDomain').style.background = `linear-gradient(90deg,${d.grad[0]},${d.grad[1]})`;
  $('#deck').classList.remove('hidden');
  if (push) history.pushState({}, '', '#/r/' + encodeURIComponent(it.id));
  // Open the cover and abstract-based story immediately. Enrich the deck in
  // the background as full text, figures and AI results become available.
  build();
  show();
  if(it.type==='paper'){
    // Let fast swipes pass without initiating publisher downloads.
    setTimeout(async()=>{
      if(!PaperPDF.mm(it))await campusReady;
      if(S.deck!==dk)return;
      await PaperPDF.visit(it);
      if(PaperPDF.mm(it))await mmEvidence(dk);
    },1000);
  }
  if (cached) retryDiagram(dk);
  if (dk.loading) openSaved(it, dk);
  else if (cached && !RR.disk.index[it.id]) RR.disk.save({ ...cached, it }).catch(() => {});
  else if (cached) RR.disk.get(it.id).then(r => r && useFiles(r, dk)).catch(() => {});
  if (it.type === 'concept' && it.sourcePaperId) enrichConceptFigures(it, dk);
  if (it.learn) LN.enrich(it, dk, what => {
    if (S.deck !== dk) return;
    (dk.learnPapers || []).forEach(x => { if (!S.extra[x.id]) S.extra[x.id] = x; });
    const cur = dk.slides[dk.i], key = x => x && (x.learn || '') + x.title;
    if (what === 'wiki') { dk.sum = { ...dk.sum, slides: it.slides }; build(); const at = dk.slides.findIndex(x => key(x) === key(cur)); if (at >= 0) dk.i = at; show(); }
    else if (cur?.learn === what) show();
  }).catch(() => {});
  else if (it.type === 'concept') enrichConceptImage(it, dk);
}
async function enrichConceptImage(it, dk) {
  const query = String(it.title || '').replace(/[—:].*$/, '').trim();
  if (!query || query.length < 4) return;
  const key = 'concept-image-v1:' + query.toLowerCase();
  let result = RR.cache.get(key, 24 * 7);
  if (!result) {
    try {
      // Wikimedia Commons provides public file metadata, licensing and thumbnail URLs.
      // Search results are candidates, not proof that an image is the exact architecture.
      const api = new URL('https://commons.wikimedia.org/w/api.php');
      api.searchParams.set('action', 'query');
      api.searchParams.set('generator', 'search');
      api.searchParams.set('gsrsearch', query + ' diagram');
      api.searchParams.set('gsrnamespace', '6');
      api.searchParams.set('gsrlimit', '12');
      api.searchParams.set('prop', 'imageinfo');
      api.searchParams.set('iiprop', 'url|extmetadata|mime');
      api.searchParams.set('iiurlwidth', '1100');
      api.searchParams.set('format', 'json');
      api.searchParams.set('origin', '*');
      const response = await fetch(api.toString(), { signal: AbortSignal.timeout(9000) });
      if (!response.ok) return;
      const json = await response.json();
      const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 3);
      const candidates = Object.values(json.query?.pages || {}).map(page => {
        const info = page.imageinfo?.[0], meta = info?.extmetadata || {};
        const title = String(page.title || '').toLowerCase();
        const score = words.filter(w => title.includes(w)).length;
        return { score, src: info?.thumburl, page: info?.descriptionurl,
          license: String(meta.LicenseShortName?.value || ''), title: page.title,
          mime: info?.mime };
      }).filter(x => x.src?.startsWith('https://') && x.page?.startsWith('https://') &&
        x.mime?.startsWith('image/') && x.score >= Math.max(1, Math.ceil(words.length * .65)) &&
        !/\b(logo|icon|portrait|photograph|screenshot)\b/i.test(x.title));
      candidates.sort((a,b) => b.score - a.score);
      result = candidates[0] || { none: true };
      RR.cache.set(key, result);
    } catch (e) { return; }
  }
  if (S.deck !== dk || !result?.src) return;
  dk.conceptImage = result;
  const active = dk.slides?.[dk.i];
  build();
  const at = dk.slides.findIndex(x => x.type === 'concept-image');
  if (active?.type === 'concept-image') dk.i = at;
  if (dk.i === 0 || active?.type === 'concept-image') show();
}
async function enrichConceptFigures(it, dk) {
  const paper = findItem(it.sourcePaperId);
  if (!paper) return;
  const cached = RR.cache.get('concept-fig-v1:' + paper.id, 24 * 14);
  if (cached?.figs?.length) { dk.fig = cached; build(); show(); return; }
  try {
    const fig = await RR.figures(paper);
    if (S.deck !== dk || !fig?.figs?.length) return;
    dk.fig = fig;
    RR.cache.set('concept-fig-v1:' + paper.id, fig);
    build();
    if (dk.i === 0) show();
  } catch (e) {}
}
async function useFiles(rec, dk) {   // figures from the SD-card folder instead of the internet
  const files = await RR.disk.figures(rec);
  if(S.deck!==dk){Object.values(files).forEach(u=>URL.revokeObjectURL(u));return;}
  if(!Object.keys(files).length)return;
  dk.fileUrls=Object.values(files);
  Object.assign(dk.crops, files); if (dk.slides[dk.i]?.cover || dk.slides[dk.i]?.type === 'figfull' || dk.slides[dk.i]?.gallery) show();
}
async function openSaved(it, dk) {   // a paper opened before comes from the phone / SD card, also without internet
  await RR.disk.ready; const rec = await RR.disk.get(it.id).catch(() => null); if (S.deck !== dk) return;
  if ((RR.hasVisuals(it)&&!rec?.fig?.credit) || !rec || !(rec.fig || rec.text) || (navigator.onLine && Date.now() - rec.t > 60 * 864e5)) return enrich(it, dk);
  Object.assign(dk, { sum: rec.sum || dk.sum, fig: rec.fig, text: rec.text, s2: rec.s2, related: rec.related || [], relDone: true, loading: false });
  dk.related.forEach(x => { S.extra[x.id] = x; });
  if (!it.abstract && rec.it.abstract) it.abstract = rec.it.abstract;
  build(); show(); useFiles(rec, dk); retryDiagram(dk);
}
async function keepOffline(it) {
  await RR.disk.ready;
  const task=RR.disk.save({it,sum:RR.quickSummary(it)});
  if(!PaperPDF.canSave(it)&&navigator.onLine){
    const source=await RR.s2(it).catch(()=>null);
    if(source?.pdf&&source.doi&&source.doi.toLowerCase()===it.doi?.toLowerCase())it.pdf=source.pdf;
  }
  PaperPDF.queue(it,'save');
  await task;
  toast('Saved to Library. Check the PDF status there.');
  const fig=await RR.figures(it).catch(()=>null);
  const text=fig?null:await RR.paperText(it).catch(()=>null);
  if(fig||text)await RR.disk.save({it,sum:RR.quickSummary(it),fig,text});
}
const slideKey = x => !x ? '' : x.cover ? 'cover' : x.gallery ? 'gallery' : x.src ? 'src' : x.type === 'figfull' ? 'fig' + x.fig?.n
  : x.type === 'table' ? 'tab' + x.table.n : x.type === 'algo' ? 'alg' + x.algo.n : x.arch ? 'arch' : x.type || x.title || '';
const TAIL = /^(limits|conclusion|related|quiz|guide|src)$/;
// Also runs for old decks and offline copies, independently of web enrichment.
async function mmEvidence(dk){
  if(!window.PdfFigures||S.deck!==dk||!PaperPDF.has(dk.it))return;
  dk.pdfWait=true;
  const pics=await PdfFigures.get(dk.it,null).catch(()=>[]);
  dk.pdfWait=false;
  if(S.deck!==dk||!pics.length)return;
  dk.originalPics=pics;
  dk.fig=PdfFigures.merge(dk.fig,pics,dk.text,dk.it);
  dk.storyKey=null;
  build();show();
}
const hasDiagram = dk => dk.fig?.arch && dk.fig.arch.kind !== 'Original figure';
async function pdfDiagram(dk, refresh) {
  const it = dk.it, own = PaperPDF.has(it);
  if (PaperPDF.mm(it) || !window.PdfFigures || S.deck !== dk || hasDiagram(dk) || !own && (!RR.isOpen(it) || navigator.connection?.saveData || !navigator.onLine)) return;
  dk.pdfWait = true; refresh();
  const pics = await PdfFigures.get(it, dk.fig?.figs?.length ? PdfFigures.missing(dk.fig) : null).catch(() => []);
  dk.pdfWait = false;
  if (S.deck !== dk) return;
  if (pics.length) dk.originalPics = pics;
  dk.fig = PdfFigures.merge(dk.fig, pics, dk.text, it); refresh();
}
// A paper opened earlier without any figure gets another try.
const triedPdf = new Set();
async function retryDiagram(dk, again = false) {
  const it = dk.it; await PaperPDF.ready;
  if (it.type !== 'paper' || methodFig(dk) || !again && triedPdf.has(it.id)) return;
  triedPdf.add(it.id);
  await pdfDiagram(dk, () => { build(); /^(cover|arch)$/.test(slideKey(dk.slides[dk.i])) ? show() : paintProgress(); });
  if (S.deck === dk && methodFig(dk)) keepDeck(dk);
}
document.addEventListener('pdf-ready',e=>{
  if(S.deck&&!S.deck.loading&&PaperPDF.identity(S.deck.it)===e.detail)retryDiagram(S.deck,true);
});
document.addEventListener('mm-ready',e=>{
  if(S.deck&&PaperPDF.identity(S.deck.it)===e.detail)mmEvidence(S.deck);
});
async function pdfFigures(dk) {   // "Get the missing figures from the PDF"
  dk.pdfWait = true; show();
  const before = dk.fig.figs.length, pics = await PdfFigures.get(dk.it, PdfFigures.missing(dk.fig)).catch(() => []);
  dk.pdfWait = false; dk.pdfDone = true;
  if (S.deck !== dk) return;
  dk.fig = PdfFigures.merge(dk.fig, pics, dk.text, dk.it);
  const added = dk.fig.figs.length - before; toast(added ? `+${added} original figure${added === 1 ? '' : 's'} from the PDF` : 'No more figures could be read from this PDF');
  build(); show();
}
const preload = (urls, priority = 'auto') => urls.forEach(u => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.fetchPriority = priority; im.src = u; });
async function enrich(it, dk) {
  // New slides are added after the ones already seen, so nothing is missed and the slide being read never jumps.
  const refresh = () => {
    if (S.deck !== dk) return;
    const before = dk.slides.length, cur = slideKey(dk.slides[dk.i]);
    build();
    const now = slideKey(dk.slides[dk.i]);
    const shown = now === 'arch' && now === cur && methodFig(dk) && $('#deckStage .methodFig img');   // already on screen
    if (shown && [...document.querySelectorAll('#deckStage .methodFig img')].map(x => x.getAttribute('src')).join() === figSrcs(dk, methodFig(dk)).join()) return paintProgress();
    if (now !== cur || /^(cover|loading|arch|related|stats)$/.test(now) || dk.slides[dk.i]?.type==='figfull') show(); else paintProgress();
    if (dk.slides.length >= before + 3 && dk.i > 0) toast(`+${dk.slides.length - before} slides from the full paper`);
  };
  RR.readState.delete(it.id);
  const s2P = RR.s2(it).catch(() => null);
  const figP = RR.figures(it).catch(() => null);
  s2P.then(s2 => {
    if (S.deck !== dk) return;
    dk.s2 = s2;
    if (s2?.pdf) { if (!it.pdf) it.pdf = s2.pdf; it.oaCopy = true; }   // Semantic Scholar lists an open-access copy
    if (s2?.tldr && !RR.hasLLM() && !it.slides)
      dk.sum = { ...RR.quickSummary(it, s2.tldr), tldr: s2.tldr };
    refresh();
    RR.related(it, s2?.s2id).then(related => {
      if (S.deck !== dk) return;
      dk.related = related || [];
      dk.related.forEach(x => { S.extra[x.id] = x; });
      dk.relDone = true; refresh();
    }).catch(() => {});
  });
  const absP = it.abstract ? Promise.resolve() : RR.findAbstract(it).then(a => {
    if (S.deck !== dk || !a) return;
    if (!dk.sum.story) dk.sum = { ...RR.quickSummary(it, dk.s2?.tldr), tldr: dk.s2?.tldr };
    refresh();
  }).catch(() => {});
  // The PDF is only read when the web version of the paper gave nothing, which halves the reader requests.
  const textP = Promise.all([figP, s2P]).then(([fig]) => fig ? null : RR.paperText(it)).catch(() => null).then(t => {
    if (S.deck !== dk) return;
    dk.text = t;
    updatePaperConcept(it, dk.text, dk.fig);
    refresh();
  });
  const figureP = figP.then(fig => {
    if (S.deck !== dk) return;
    dk.fig = dk.originalPics ? PdfFigures.merge(fig,dk.originalPics,dk.text,it) : fig;
    updatePaperConcept(it, dk.text, dk.fig);
    const main = dk.fig?.arch ? (dk.fig.arch.srcs || [dk.fig.arch.src]).filter(Boolean) : [];
    preload(main.map(u => dk.crops[u] || u), 'high');
    refresh();
    if (!fig) return;
    // Cropping is optional and must not delay slide availability.
    const urls = [...new Set([...main.filter(u => !fig.arch?.preview), ...fig.figs.filter(g=>!g.preview).flatMap(g => g.srcs || [g.src])].filter(Boolean).slice(0, 16))];
    if(navigator.connection?.saveData)return;
    async function cropNext(){
      while(urls.length&&S.deck===dk){
      const u=urls.shift();
      try {
        const crop = await RR.cropFigure(u);
        if (S.deck === dk) dk.crops[u] = crop;
      } catch (e) { /* Original figure remains usable. */ }
      }
    }
    cropNext();cropNext();
  });
  const aiP = !window.PaperAgents && RR.hasLLM() && !it.slides && it.abstract
    ? figP.then(fig => RR.aiSummary(it, fig?.method || '')).then(sum => {
        if (S.deck !== dk || !sum) return;
        dk.sum = sum;
        refresh();
      }).catch(() => {})
    : Promise.resolve();
  // The diagram may exist only in the PDF. Read it when the web version has no architecture or overview figure and the paper is open.
  const pdfP = Promise.race([figureP,new Promise(resolve=>setTimeout(resolve,1800))]).then(async () => {
    if (!RR.isOpen(it)) await Promise.all([s2P, figureP]);   // these may still find an open copy
    await PaperPDF.ready;
    return pdfDiagram(dk, refresh);
  });
  await Promise.allSettled([s2P, absP, textP, figureP, pdfP]);
  if (S.deck !== dk) return;
  dk.loading = false; dk.busy = !dk.fig && !dk.text && RR.readState.get(it.id) === 'busy';
  refresh();
  await aiP;
  if (S.deck !== dk) return;
  if (!(dk.fig || dk.text)) { RR.disk.save({ ...dk, it, fig: window.PdfFigures ? PdfFigures.storable(dk.fig) : dk.fig }).catch(() => {}); return; }   // keep what there is for offline reading; the next visit tries again
  keepDeck(dk);
}
function keepDeck(dk) {
  const it = dk.it;
  try { RR.cache.set((window.PaperAgents ? 'scholar-book5:' : 'deck-v7:') + it.id, {
    sum: dk.sum, fig: window.PdfFigures ? PdfFigures.storable(dk.fig) : dk.fig, text: dk.text || null, s2: dk.s2,
    related: dk.related.slice(0, 20)
  }); } catch (e) {}
  RR.disk.save({ ...dk, it, fig: window.PdfFigures ? PdfFigures.storable(dk.fig) : dk.fig }).catch(() => {});
}
function build() {
  const dk = S.deck, { it, sum } = dk, isPaper = it.type === 'paper';
  const cover = { cover: true, title: it.title, text: sum.inshort || it.inshort || (it.learn && RR.cache.get('wk2:' + it.wiki, 24 * 30)?.easy) || '' };
  let body;
  if (isPaper) {
    if(dk.heroSource!==dk.fig?.figs){
      dk.heroSource=dk.fig?.figs;
      updateHero(it,dk.fig);
    }
    window.PaperAgents?.index(dk);
    const key = (sum.by || '') + '|' + (dk.fig ? dk.fig.id + dk.fig.figs.map(g=>g.n+'@'+g.src).join('|') : dk.fig === null ? 'none' : 'wait') + '|' + (dk.text ? 't' : dk.text === null ? 'x' : '') + '|' + (it.abstract || '').length;
    if (dk.storyKey !== key) { dk.story = RR.story(it, sum, dk.fig, allPapers(), dk.text || null); dk.storyKey = key;
      const q = dk.story.slides.findIndex(x => x.type === 'quiz');   // keep the same quiz (and answer order) while slides load
      if (q >= 0) { if (dk.quiz) dk.story.slides[q] = dk.quiz; else dk.quiz = dk.story.slides[q]; } }
    body = window.PaperAgents?.prepare(dk, dk.story.slides) || dk.story.slides;
    body = Reader.sections(dk,body);
  } else {
    body = [...(sum.slides || []), ...(it.learn ? [] : foundationalConceptSlides(it))].map(s => s.arch || /^architecture/i.test(s.title) ? { ...s, arch: true } : /result/i.test(s.title) ? { ...s, results: true } : s);
    if (isPaper && !body.some(s => s.arch)) body.unshift({ arch: true, icon: '🏗️', title: 'Architecture', points: [] });
    if (isPaper) { const i = body.findIndex(s => s.arch); body.splice(0, 0, ...body.splice(i, 1)); }
  }
  let slides = [cover, ...body];
  if (it.type === 'concept' && dk.conceptImage?.src) {
    slides.splice(1, 0, { type: 'concept-image', image: dk.conceptImage });
  }
  if (it.type === 'concept' && it.sourcePaperId && dk.fig?.figs?.length) {
    const figures = dk.fig.figs.filter(x => x && (x.src || x.srcs?.length)).slice(0, 12);
    const arch = dk.fig.arch && figures.find(x => x.n === dk.fig.arch.n);
    slides = [
      { cover: true, title: it.title, text: it.inshort, visualFig: arch || figures[0] },
      ...figures.map((fig, index) => ({ type: 'figfull', fig, kicker: index === 0 ? 'Concept · original research figure' : 'Research figure ' + fig.n, note: fig.caption || '' })),
      ...body
    ];
  }
  if (isPaper && dk.fig?.figs?.length) {
    const g=leadFigure(dk.failedImages?{figs:dk.fig.figs.filter(x=>!dk.failedImages.has(x.n))}:dk.fig);
    if(g){
      cover.visualFig=g;
      slides=slides.filter(x=>!x.gallery&&!(x.type==='figfull'&&x.fig?.n===g.n));
      slides.splice(1,0,{type:'figfull',fig:g,kicker:g.kind||'Original figure',
        note:g.mention||dk.fig.ctxOf?.[g.n]||''});
      if(dk.fig.figs.length>1)slides.splice(2,0,{gallery:true});
    }
  }
  if (isPaper && !cover.visualFig && dk.quick && !dk.failedImages?.has(dk.quick.n)) cover.visualFig = dk.quick;   // on screen before the paper itself is read
  if(isPaper && dk.fig?.resultPages?.length){
    const at=slides.findIndex(s=>s.type==='stats');
    slides.splice(at<0?slides.length:at+1,0,...dk.fig.resultPages.map(g=>({
      type:'pdfpage'+g.page,originalPage:g,results:true,title:g.caption,short:'PDF p. '+g.page
    })));
  }
  if (isPaper && !slides.some(s => s.type === 'related')) slides.push({ type: 'related', icon: '🔗', title: 'Related & SOTA papers' });
  if (isPaper || it.url) slides.push({ src: true });
  if (isPaper && dk.loading) { const t = slides.findIndex(x => TAIL.test(slideKey(x))); slides.splice(t < 0 ? slides.length : t, 0, { type: 'loading' }); }
  if (isPaper && dk.slides) {
    // keep the slides already seen in place; put everything new right after them
    const byKey = new Map(slides.map(x => [slideKey(x), x])), cur = slideKey(dk.slides[dk.i]);
    const seen = dk.slides.slice(0, dk.hi + 1).map(slideKey).filter(k => k !== 'loading' && byKey.has(k)), had = new Set(seen);
    const rest = slides.filter(x => !had.has(slideKey(x)));
    slides = [...seen.map(k => byKey.get(k)), ...rest];
    const at = slides.findIndex(x => slideKey(x) === cur);
    // waiting on the loading slide → move on to the first new slide as soon as there is one
    dk.i = cur === 'loading' || at < 0 ? Math.min(cur === 'loading' ? seen.length : dk.i, slides.length - 1) : at;
    dk.hi = Math.max(dk.i, seen.length - 1);
  }
  dk.slides = slides; if (dk.i >= slides.length) dk.i = slides.length - 1;
}
function closeDeck(pop = true) { releaseFiles(); window.PaperAgents?.close(); $('#proof').close(); $('#deck').classList.add('hidden'); $('#deckStage').replaceChildren(); delete $('#deckStage').dataset.i; S.deck = null; RR.setFocus(null); if (pop && location.hash.startsWith('#/r/')) history.back(); }
function step(d) { if (!S.deck?.ready) return; const n = S.deck.slides.length, j = S.deck.i + d; if (j < 0) return; if (j >= n) return closeDeck(); S.deck.i = j; S.deck.hi = Math.max(S.deck.hi || 0, j); show(); }
const ul = a => a?.length ? `<ul>${a.map(p => `<li>${rich(p)}</li>`).join('')}</ul>` : '';
const flow = a => MethodView.render(a);

function figHTML(fig, label) {
  const dk = S.deck, it = dk.it, srcs = (fig.srcs || [fig.src]).map(u => dk.crops[u] || u);
  return `<figure class="figbox paper">
    <div class="figimgs n${Math.min(srcs.length, 4)}">${srcs.map(u => `<img src="${esc(u)}" alt="Figure ${fig.n}" referrerpolicy="no-referrer" decoding="async" data-zoom data-n="${fig.n}">`).join('')}</div>
    <figcaption><span class="fign">${esc(label || 'Figure')} ${fig.n}.</span> ${rich(fig.caption, 280)}
      <span class="srcline">Source: ${A(fig.pdf||RR.sourceOf(it).url, esc(cite(it)+(fig.page?' · PDF p. '+fig.page:'')), 'cite')}</span></figcaption></figure>`;
}
function readState(dk) {
  const f = dk.fig, t = dk.text, nT = f?.tables?.length || 0, nA = f?.algos?.length || 0;
  if (f === undefined || (f === null && t === undefined)) return `<p class="readst wait"><span class="spin">Loading original figures and tables…</span></p>`;
  if (f) return `<p class="readst ok">📖 Extracted paper content (${esc(f.via || 'arXiv')}) · ${f.figs.length} figure${f.figs.length === 1 ? '' : 's'}${nT ? ` · ${nT} table${nT === 1 ? '' : 's'}` : ''}${nA ? ` · ${nA} algorithm${nA === 1 ? '' : 's'}` : ''}${f.sec?.contrib?.length ? ' · contributions' : ''}${f.sec?.lit?.length ? ' · lit review' : ''}</p>`;
  if (t) return `<p class="readst mid">📄 Extracted text (text only — figure images need arXiv HTML)${t.contrib?.length ? ' · contributions' : ''}${t.lit?.length ? ' · lit review' : ''}</p>`;
  if (dk.loading) return `<p class="readst wait"><span class="spin">📄 Trying the open PDF…</span></p>`;
  if (dk.busy) return '<p class="readst mid">Full text is unavailable right now. <button class="mini-btn" data-retry>Retry</button></p>';
  return `<p class="readst no">🔒 Full text unavailable here. Check the source for the complete paper.</p>`;
}
const srcOfText = dk => dk.fig?.html || dk.text?.url || RR.sourceOf(dk.it).url;
function visualCredit(f){
  return f?.credit?'<p class="hint small">'+esc(f.credit)+' · '+A(f.license,'License ↗','cite')+'</p>':'';
}
function slideHTML(s, i, n) {
  const dk = S.deck, it = dk.it, num = `<div class="num">${i + 1} / ${n}${dk.aiLoading ? ' · <span class="spin">AI summarising…</span>' : ''}</div>`;
  if (s.cover) {
    const t = dk.fig?.teaser, insts = (it.insts || []).slice(0, 3);
    return `<div class="slide cover">${num}
      ${it.type === 'paper' ? `<div class="cover-venue"><b>${esc(venueYear(it) || 'Preprint')}</b>${it.tier && it.tier !== 'Pre' ? ` · ${esc(RR_TIER_LABEL[it.tier])}` : ''} ${access(it)}</div>` : ''}
      <h3>${esc(s.title)}</h3>
      ${it.type === 'paper' ? `<p class="cover-auth">${esc(it.authors || '')}</p>${insts.length ? `<p class="cover-inst">🏛 ${insts.map(esc).join(' · ')}</p>` : ''}<p class="hint">${esc(pubLine(it))}${it.cites ? ' · ' + it.cites + ' citations' : ''}</p>` : ''}
      ${s.visualFig ? figHTML(s.visualFig, 'Source figure') : t ? figHTML(t, 'Figure') : ''}
      <p>${esc(s.text)}</p>
      ${visualCredit(dk.fig)}${it.type === 'paper' ? readState(dk) : ''}
      ${dk.sum.by ? `<p class="hint small">Summary: ${esc(dk.sum.by)}</p>` : ''}</div>`;
  }
  const head = `${num}<h3><span class="ico">${esc(s.icon || '•')}</span>${esc(s.title)}</h3>`;
  if (s.learn) return LN.slideHTML(s, num, it, dk);
  if (s.type === 'concept-image') {
    const im = s.image;
    return `<div class="slide">${head}<figure class="concept-source-image"><img src="${esc(im.src)}" alt="${esc(im.title)}" loading="lazy" referrerpolicy="no-referrer"><figcaption>Wikimedia Commons search result · ${esc(im.title)} · ${esc(im.license || 'Check license')}</figcaption></figure>${A(im.page, 'View image, source and license ↗', 'mini-btn')}<p class="hint small">Related visual reference; not verified as the original paper architecture.</p></div>`;
  }
  if (s.type === 'loading') {
    const li = (ok, t) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '<span class="spin">…</span>'} ${t}</li>`;
    return `<div class="slide">${num}<h3><span class="ico">📖</span>Loading the next slides</h3><div class="shimmer"></div>
      <ul class="loadlist">${li(true, 'Title & paper details')}${li(!!it.abstract, 'Abstract')}${li(!!dk.fig, 'All figures & architecture')}${li(!!(dk.fig || dk.text), 'Method, results & tables')}${li(!!dk.relDone, 'Related papers')}</ul>
      <p class="hint small">New slides open here by themselves. You can also swipe on.</p></div>`;
  }
  if (s.type === 'peers') return `<div class="slide">${head}<div class="rels">${s.peers.map(x => `<button class="rel" data-rel="${esc(x.id)}"><span class="rel-v">${esc(venueYear(x) || 'Paper')}</span><b>${esc(x.title)}</b></button>`).join('')}</div><p class="hint small">From your feed · tap one to open its slides</p></div>`;
  if (s.type === 'related') {
    const r = dk.loading && !dk.relDone && !dk.related.length ? undefined : dk.related;
    return `<div class="slide">${head}${r === undefined ? '<div class="shimmer"></div><p class="hint small">Finding similar papers live…</p>'
      : !r.length ? '<p class="hint">No related papers found right now.</p>'
      : `<div class="rels">${r.map(x => `<button class="rel" data-rel="${esc(x.id)}"><span class="rel-v">${esc(venueYear(x) || 'Paper')}</span><b>${esc(x.title)}</b><span class="rel-m">${esc(cite(x))}${x.cites ? ' · ' + x.cites + ' cites' : ''}${(x.date || '') > new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10) ? ' · <em>new</em>' : ''}</span></button>`).join('')}</div>
        <p class="hint small">Live from OpenAlex related works${dk.s2?.s2id ? ' + Semantic Scholar recommendations' : ''} · tap one to open its slides</p>`}</div>`;
  }
  if (s.type === 'figfull') {
    const g = s.fig, srcs = (g.srcs || [g.src]).map(u => dk.crops[u] || u), open = dk.capOpen===g.n;
    return `<div class="slide figfull">${num}<div class="ff-kicker">${esc(s.kicker)} <span>· Figure ${g.n}</span></div>
      <div class="ffwrap n${Math.min(srcs.length, 4)}">${srcs.map(u => `<img src="${esc(u)}" fetchpriority="high" alt="Figure ${g.n}" referrerpolicy="no-referrer" decoding="async" data-zoom="${g.n}">`).join('')}</div>
      <p class="ff-hint">Tap to enlarge · Swipe to browse</p>${visualCredit(dk.fig)}
      <div class="ff-cap ${open ? 'open' : ''}" data-cap><b>Figure ${g.n}.</b> ${rich(g.caption)}${s.note ? `<span class="ff-note"><b>In the text:</b> ${rich(s.note)}</span>` : ''}</div>
      <p class="hint small">${open ? '' : 'Tap caption to expand · '}Source: ${A(g.pdf||RR.sourceOf(it).url, esc(cite(it)+(g.page?' · PDF p. '+g.page:'')), 'cite')}</p>
      ${RR.hasLLM() && it.type === 'paper' && g.n === dk.fig?.arch?.n ? `<button class="explain-btn" data-explain>${dk.explain ? 'Hide explanation' : '🔍 Explain this figure with AI'}</button>${dk.explain ? explainHTML(g) : ''}` : ''}</div>`;
  }
  if (s.type === 'abstract') return `<div class="slide">${head}<div class="legend"><span class="r-prob">problem</span><span class="r-idea">idea</span><span class="r-meth">method</span><span class="r-res">result</span></div>
    <p class="abs">${s.parts.map(x => `<span class="${x.r ? 'r-' + x.r : ''}">${esc(x.t)}</span>`).join(' ')}</p><p class="hint small">Full abstract of ${A(RR.sourceOf(dk.it).url, esc(cite(dk.it)), 'cite')}</p></div>`;
  if (s.type === 'figure') return `<div class="slide">${head}${figHTML(s.fig, 'Figure')}${s.note ? `<div class="explain"><h4>Where the paper uses it</h4><blockquote>${rich(s.note)}</blockquote></div>` : ''}</div>`;
  if (s.type === 'table') return `<div class="slide">${head}<p class="tcap"><b>Table ${s.table.n}.</b> ${rich(s.table.caption, 260)}</p>
    <div class="ptable"><table>${s.table.rows.map((r, k) => `<tr>${r.map(c => k ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table></div>
    <p class="hint small">${dk.fig?.credit?'Adapted from':'Reproduced from'} ${A(srcOfText(dk), esc(cite(dk.it)), 'cite')} · swipe the table sideways</p></div>`;
  if (s.type === 'algo') return `<div class="slide">${head}<p class="tcap"><b>Algorithm ${s.algo.n}.</b> ${rich(s.algo.caption)}</p>
    <ol class="algo">${s.algo.lines.map(l => `<li>${esc(l.replace(/^\d+:\s*/, ''))}</li>`).join('')}</ol><p class="hint small">From ${A(srcOfText(dk), esc(cite(dk.it)), 'cite')}</p></div>`;
  if (s.type === 'limits') return `<div class="slide">${head}${s.text ? `<div class="bubble warn">${rich(s.text)}</div><p class="hint small">${s.from === 'paper' ? 'From the paper’s own limitations / future-work text.' : 'AI-extracted from the abstract — check the paper.'}</p>`
    : `<p>The open text doesn’t state limitations explicitly. Good questions to ask while reading:</p><ul><li>Does it work on unseen generators / datasets?</li><li>Is it robust to compression, resizing and other real-world edits?</li><li>What does it cost (compute, data, labels)?</li></ul>`}</div>`;
  if (s.type === 'conclusion') return `<div class="slide">${head}<div class="explain"><blockquote>${rich(s.text)}</blockquote></div><p class="hint small">From the conclusion of ${A(srcOfText(dk), esc(cite(dk.it)), 'cite')}</p></div>`;
  if (s.resourceUrl) {
    const url = /^https:\/\//.test(s.resourceUrl) ? s.resourceUrl : '';
    return `<div class="slide">${head}<p>${rich(s.text || '')}</p>${url ? A(url, esc(s.resourceLabel || 'Open learning resource') + ' ↗', 'mini-btn') : ''}<p class="hint small">External resource · opens the provider website. Course access and pricing are controlled by the provider.</p></div>`;
  }
  if (s.type === 'hook') return `<div class="slide hook">${num}<div class="hook-ico">${esc(s.icon)}</div><div class="hook-k">${esc(s.title)}</div>
    <p class="hook-prob">${rich(s.problem)}</p><h3 class="hook-q">${esc(s.question)}</h3>${s.sub ? `<p class="hook-sub">${rich(s.sub)}</p>` : ''}<p class="hint small">Tap → to see how the paper answers it</p></div>`;
  if (s.type === 'versus') return `<div class="slide">${head}<div class="versus"><div class="vs-l"><b>${esc(s.left.h)}</b><p>${rich(s.left.t)}</p></div>
    <div class="vs-mid">→</div><div class="vs-r"><b>${esc(s.right.h)}</b><p>${rich(s.right.t)}</p></div></div></div>`;
  if (s.type === 'terms') return `<div class="slide">${head}<div class="terms">${s.terms.map(t => `<div class="term"><b>${esc(t.t)}</b><span>${rich(t.d)}</span></div>`).join('')}</div>
    <p class="hint small">Only terms this paper actually uses.</p></div>`;
  if (s.type === 'problem') return `<div class="slide">${head}${s.intro ? `<p class="hint">${rich(s.intro)}</p>` : ''}<div class="probs">${s.points.map(x => `<div class="prob">${rich(x)}</div>`).join('')}</div>
    <p class="hint small">From the introduction of ${A(srcOfText(dk), esc(cite(dk.it)), 'cite')}</p></div>`;
  if (s.type === 'litreview') return `<div class="slide">${head}<div class="lits">${s.cards.map(c => `<div class="lit">${c.theme ? `<b>${esc(c.theme)}</b>` : ''}<span>${rich(c.text)}</span>${c.refs ? `<em>${c.refs} cited work${c.refs === 1 ? '' : 's'}</em>` : ''}</div>`).join('')}</div>
    <p class="hint small">Condensed from the related-work section · citation links open the cited work</p></div>`;
  if (s.type === 'contrib') return `<div class="slide">${head}<ol class="contribs">${s.items.map(x => `<li>${rich(x)}</li>`).join('')}</ol>
    <p class="hint small">The authors’ own contribution list · ${A(srcOfText(dk), esc(cite(dk.it)), 'cite')}</p></div>`;
  if (s.type === 'findings') return `<div class="slide">${head}<div class="probs">${s.points.map(x => `<div class="prob res">${rich(x)}</div>`).join('')}</div>
    <p class="hint small">Sentences from the experiments section</p></div>`;
  if(s.originalPage){
    const g=s.originalPage;
    return `<div class="slide">${num}<h3>${esc(g.caption)}</h3>
      <p class="hint">${dk.fig?.credit?'Source preview':'Original PDF'} · page ${g.page} · Tap to zoom</p>
      <img style="width:100%;max-height:55vh;object-fit:contain" src="${esc(g.src)}" alt="${esc(g.caption)}" data-zoom data-n="${g.n}">
      ${A(g.pdf,'Open source page ↗','mini-btn')}${visualCredit(dk.fig)}</div>`;
  }
  if (s.type === 'stats') return `<div class="slide">${head}${s.text?'<p>'+rich(s.text)+'</p>':''}
    ${s.stats?.length ? `<div class="stats">${s.stats.map(x => `<div class="stat"><b>${esc(x.v)}</b><span>${esc(x.l)}</span></div>`).join('')}</div>` : ''}${ul(s.points)}</div>`;
  if (s.type === 'chips') return `<div class="slide">${head}<div class="dchips">${s.chips.map(c => `<span>${esc(c)}</span>`).join('')}</div><p class="hint">${esc(s.note || '')}</p></div>`;
  if (s.type === 'eli5') return `<div class="slide eli5">${head}<div class="bubble">${rich(s.text)}</div></div>`;
  if (s.type === 'quiz') { const pick = dk.quizPick;
    return `<div class="slide">${head}<p class="quiz-q">${esc(s.q)}</p><div class="quiz">${s.opts.map((o, k) => `<button data-opt="${k}" class="${pick == null ? '' : o.ok ? 'right' : pick === k ? 'wrong' : 'dim'}">${esc(o.t)}</button>`).join('')}</div>
    ${pick == null ? '<p class="hint small">Two of these come from other papers in your feed.</p>' : `<p class="quiz-res">${s.opts[pick].ok ? '🎉 Spot on — you’ve got the core idea.' : '🙂 Not quite — the highlighted one is this paper.'}</p>`}</div>`; }
  if (s.type === 'guide') return `<div class="slide">${head}<p class="readif">${rich(s.readIf)}</p><h4>Smart reading path · ${esc(s.time)}</h4>
    <ol class="path">${s.path.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${A(RR.sourceOf(dk.it).url, 'Open the paper ↗', 'mini-btn')}</div>`;
  if (s.gallery) return `<div class="slide">${num}<h3><span class="ico">🖼️</span>All figures</h3>
    <div class="gallery">${dk.fig.figs.map(g => `<figure><img src="${esc(dk.crops[g.src] || g.src)}" alt="Figure ${g.n}" referrerpolicy="no-referrer" loading="lazy" data-zoom data-n="${g.n}"><figcaption><b>Fig. ${g.n}</b> ${rich(g.caption, 110)}</figcaption></figure>`).join('')}</div>
    ${window.PdfFigures && RR.isOpen(it) && !dk.pdfDone && PdfFigures.missing(dk.fig).length ? `<button class="explain-btn" data-pdffigs ${dk.pdfWait ? 'disabled' : ''}>${dk.pdfWait ? 'Reading the PDF…' : 'Get the missing figures from the PDF'}</button>` : ''}
    <p class="hint small">Tap any figure to view full screen and swipe through all of them. Source: ${A(RR.sourceOf(it).url, esc(cite(it)), 'cite')}</p></div>`;
  if (s.results && dk.fig?.results) return `<div class="slide">${num}<h3><span class="ico">${esc(s.icon || '📊')}</span>${esc(s.title)}</h3>${figHTML(dk.fig.results, 'Figure')}${s.text ? `<p>${rich(s.text)}</p>` : ''}${ul(s.points)}${flow(s.flow)}</div>`;
  if (s.arch) return archSlide(s, num);
  if (s.src) return srcSlide(num);
  return `<div class="slide">${num}<h3><span class="ico">${esc(s.icon || '•')}</span>${esc(s.title)}</h3>${s.text ? `<p>${rich(s.text)}</p>` : ''}${ul(s.points)}${flow(s.flow)}</div>`;
}
// Method slide: only the authors' diagram, as large as the screen allows. A wide diagram is drawn
// lengthwise (its top at the right edge), so it reads upright when the phone is turned sideways.
const figSrcs = (dk, g) => (g.srcs?.length ? g.srcs : [g.src]).map(u => dk.crops[u] || u);
// Always a figure from the paper: the method diagram, otherwise the closest original figure that loads.
const figKey = g => g.src || g.srcs?.[0];
function methodFig(dk) {
  const ok = g => g && !g.resultPage && figKey(g) && !dk.deadFigs?.has(figKey(g)), figs = (dk.fig?.figs || []).filter(ok);
  if (hasDiagram(dk) && ok(dk.fig.arch)) return dk.fig.arch;
  if (ok(dk.quick)) return dk.quick;
  return ok(dk.fig?.arch) ? dk.fig.arch : RR.mainFigure(figs) || figs[0] || null;
}
function archSlide(s, num) {
  const dk = S.deck, it = dk.it, paper = it.type === 'paper';
  // no stand-in while the real diagram may still arrive
  const wait = paper && !dk.fig?.arch && !(dk.quick && methodFig(dk)) && (dk.pdfWait || dk.loading && (dk.fig === undefined || !dk.s2 || RR.isOpen(it)));
  const fig = paper && !wait && methodFig(dk);
  if (fig) return `<div class="slide arch methodOnly">${num}
    <div class="figimgs methodFig">${figSrcs(dk, fig).map(u => `<img src="${esc(u)}" fetchpriority="high" alt="Figure ${fig.n}. ${esc(plain(fig.caption).slice(0, 160))}" referrerpolicy="no-referrer" decoding="async" data-zoom data-n="${fig.n}">`).join('')}</div>
    <p class="methodCap"><b>Figure ${fig.n}</b>${fig.kind ? '' : '<span>closest figure</span>'}<span class="turnHint">Turn your phone sideways</span>${A(fig.pdf || RR.sourceOf(it).url, esc(cite(it) + (fig.page ? ' · PDF p. ' + fig.page : '')), 'cite')}</p></div>`;
  if (wait) return `<div class="slide arch methodOnly">${num}<div class="methodFig wait"><span class="spin">Getting the original diagram…</span></div></div>`;
  const diagram = paper ? (window.PaperAgents?.outline(dk) || MethodView.paper(s, it)) : flow(s.flow);
  return `<div class="slide arch">${num}<div class="methodKicker">${paper ? 'Method overview' : 'Workflow'}</div><h3>${esc(s.title)}</h3>${diagram}${s.text ? `<p>${rich(s.text)}</p>` : ''}${ul(s.points)}
    ${paper ? `<p class="hint small">${RR.isOpen(it) ? 'The original figure could not be loaded right now.' : 'This paper is not open access, so its figure cannot be fetched here. After you save its PDF, the original figure appears on this slide.'}</p><div class="methodTools">${A(it.pdf || RR.readUrl(it), it.pdf ? 'Open PDF' : 'View paper', 'methodSource')}</div>` : ''}</div>`;
}
const turnGain = (w, h, W, H) => Math.min(W / h, H / w) / Math.min(W / w, H / h);   // how much larger a w×h picture gets when drawn lengthwise in W×H
function fitMethod(box) {
  const place = () => box.querySelectorAll('img').forEach(im => {
    if (!im.complete || !im.naturalWidth || !box.clientHeight) return;
    im.classList.toggle('turned', turnGain(im.naturalWidth, im.naturalHeight, box.clientWidth, box.clientHeight) > 1.12);
    im.classList.add('placed');
  });
  box.querySelectorAll('img').forEach(im => im.addEventListener('load', place));
  new ResizeObserver(place).observe(box); place();
}
function explainHTML(fig) {
  const dk = S.deck, it = dk.it, e = dk.explain, f = dk.fig, ref = `<p class="hint small">Source: ${A(f.html, esc(cite(it)) + ' — full text')}</p>`;
  if (e === 'loading') return `<div class="explain"><p class="spin">Reading the method section…</p></div>`;
  if (e.ai) {
    const a = e.ai;
    return `<div class="explain"><p>${rich(a.overview)}</p>
      ${a.components?.length ? `<h4>Building blocks</h4><ul>${a.components.map(c => `<li><b>${rich(c.name)}</b> — ${rich(c.role)}</li>`).join('')}</ul>` : ''}
      ${a.dataflow?.length ? `<h4>Data flow</h4>${flow(a.dataflow)}` : ''}${a.training ? `<h4>Training</h4><p>${rich(a.training)}</p>` : ''}
      ${a.why_it_works ? `<h4>Why it works</h4><p>${rich(a.why_it_works)}</p>` : ''}<p class="hint small">AI explanation of Fig. ${fig.n} from the caption + method text.</p>${ref}</div>`;
  }
  return `<div class="explain"><h4>In the authors’ words</h4>${(e.ctx || []).map(c => `<blockquote>${rich(c)}</blockquote>`).join('') || '<p class="hint">No method text found near this figure.</p>'}
    <p class="hint small">Short excerpts where the paper describes this figure. Add an AI key in ⚙ for a plain-English walkthrough.</p>${ref}</div>`;
}
async function doExplain() {
  const dk = S.deck; if (dk.explain) { dk.explain = null; return show(); }
  dk.explain = 'loading'; show();
  const fig = dk.fig.arch, ctxFig = { ...dk.fig, arch: fig };
  if (RR.hasLLM()) { try { dk.explain = { ai: await RR.aiArch(dk.it, ctxFig) }; } catch (e) { toast('AI failed — showing excerpts'); dk.explain = { ctx: dk.fig.context }; } }
  else dk.explain = { ctx: dk.fig.context };
  if (S.deck === dk) show();
}
function srcSlide(num) {
  const dk = S.deck, it = dk.it, ax = it.arxiv || dk.s2?.arxiv, src = it.type === 'paper' ? RR.sourceOf(it) : { label: 'Source', url: it.url };
  const bib = `${it.authors}. "${it.title}." ${it.venue || ''}${it.year ? ', ' + it.year : ''}.${it.doi ? ' doi:' + it.doi : ''}`;
  const prov = [['Paper record', it.src ? `${it.src} (${it.src === 'Crossref' ? 'api.crossref.org' : 'api.openalex.org'})` : it.classic ? 'hand-curated' : 'curated'],
    ['Published at', src.label], ['Summary', dk.sum.by || '—'], ['Figures', dk.fig?.html ? (dk.fig.html.includes('ar5iv') ? 'ar5iv (arXiv full text)' : 'arXiv HTML full text') : 'not available openly'],
    ['TL;DR / arXiv link', dk.s2 ? 'Semantic Scholar' : '—']];
  return `<div class="slide">${num}<h3><span class="ico">📄</span>Original paper</h3>
    ${it.type === 'paper' ? `<div class="cite-box"><span>[1]</span> <span id="bib">${esc(bib)}</span> <button data-copy>Copy</button></div>` : ''}
    <div class="src-btns">
      ${A(RR.readUrl(it) || src.url, `${RR.campus.on && !RR.isOpen(it) ? '🎓 ' : ''}Read on ${esc(src.label)} ↗`, 'primary')}
      ${A(it.pdf, 'Open-access PDF ↓')}${ax ? A('https://arxiv.org/abs/' + ax, 'arXiv version ↗') : ''}${dk.fig?.html ? A(dk.fig.html, 'Full text with figures ↗') : ''}
      ${A(it.code, 'Code ⌥')}
      <button class="ask-wide" data-ask>✦ Ask ChatGPT / Claude / Gemini about this paper</button>
    </div>
    ${it.type === 'paper' ? `<h4>Where this came from</h4><table class="prov">${prov.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
    <p class="hint small">Also: ${A(scholar(it), 'search Google Scholar')}${dk.s2?.s2id ? ' · ' + A('https://www.semanticscholar.org/paper/' + encodeURIComponent(dk.s2.s2id), 'Semantic Scholar page') : ''}</p>` : ''}
  </div>`;
}
function paintProgress() {   // progress bar + counter only: the slide itself stays untouched
  const dk = S.deck, n = dk.slides.length, num = $('#deckStage .num');
  $('#deckProgress').innerHTML = dk.slides.map((_, k) => `<i class="${k <= dk.i ? 'done' : ''}"></i>`).join('');
  $('#deckCount').textContent = `${dk.i + 1} / ${n}${dk.loading ? '+' : ''}`;
  Reader.progress(dk);
  if (num?.firstChild) num.firstChild.textContent = `${dk.i + 1} / ${n}`;
  // fetch the next slides' images ahead, so each one is ready when you swipe
  if(!navigator.connection?.saveData)dk.slides.slice(dk.i + 1, dk.i + 3).map(x => x.type === 'figfull' ? x.fig : x.arch && methodFig(dk)).filter(Boolean).forEach(g => preload(figSrcs(dk, g)));
}
function show() {
  const dk = S.deck; if (!dk || !dk.ready) return;
  window.BookMath?.about(dk);
  const { slides, i } = dk, st = $('#deckStage'), prev = st.querySelector('.slide')?.scrollTop || 0, same = st.dataset.i == i;
  st.dataset.direction=Number(st.dataset.i)>i?'back':'forward';
  st.innerHTML = slideHTML(slides[i], i, slides.length); st.dataset.i = i;
  const sl = st.querySelector('.slide'); if (same) sl.scrollTop = prev; else sl.classList.add('enter');
  const plainFig = sl?.classList.contains('methodOnly');
  if (window.PaperAgents && dk.it.type==='paper' && sl && !plainFig) PaperAgents.action(sl, slides[i]);
  if(sl){
    Reader.decorate(sl,dk);
    if(slides[i].cover||slides[i].src)PaperPDF.mount(sl,dk.it);
    if(same)sl.scrollTop=prev;
  }
  st.querySelectorAll('.ffwrap,.figimgs').forEach(Reader.fitPanels);
  st.querySelectorAll('.figimgs.methodFig').forEach(fitMethod);
  st.querySelectorAll('img[data-zoom]').forEach(im => im.addEventListener('error', () => {
    const wrap=im.closest('.figimgs,.ffwrap');im.remove();
    if(wrap)Reader.fitPanels(wrap);
    if(!wrap||!wrap.isConnected||wrap.querySelector('img'))return;
    if(dk.it.type==='paper'&&slides[i].cover&&slides[i].visualFig){
      const failed=slides[i].visualFig;
      dk.failedImages??=new Set();
      dk.failedImages.add(failed.n);
      const next=dk.fig?.figs?.find(g=>!dk.failedImages.has(g.n)&&(g.src||g.srcs?.length));
      if(next){build();show();return;}
      sl.querySelector('.figureJump')?.remove();wrap.closest('.figbox')?.remove();return;
    }
    if(sl.classList.contains('methodOnly')){(dk.deadFigs??=new Set()).add(figKey(methodFig(dk)));return show();}
    const arch=dk.slides.find(s=>s.arch);
    if(arch && (sl.classList.contains('arch')||slides[i]?.fig?.n===dk.fig?.arch?.n)){
      const box=wrap.closest('.figbox')||wrap;
      sl.querySelector('.methodExtra')?.remove();
      sl.querySelector('.ff-hint')?.remove();
      const label=sl.querySelector('.methodKicker,.figureTitle');
      if(label)label.textContent='Method overview';
      box.outerHTML=window.PaperAgents?.outline(dk) || MethodView.paper(arch,dk.it);
    }else{
      wrap.remove();
      const hint=sl.querySelector('.ff-hint');
      if(hint)hint.textContent='Figure unavailable. Open the source below to inspect the original.';
    }
  }, { once: true }));
  paintProgress();
}
function onStageClick(e) {
  const dk = S.deck; if (!dk) return;
  if(e.target.closest('[data-scholar]') && window.PaperAgents) return PaperAgents.open(dk,e.target.closest('[data-scholar]').dataset.scholar);
  if(e.target.closest('details,.bookEq,.readNote,.paperFile'))return;
  if(e.target.closest('[data-proof]'))return PaperEvidence.open(dk);
  if(e.target.closest('.methodMap,.methodExtra,.methodNote'))return;
  const vb = e.target.closest('[data-venue]'); if (vb) return showVenue(vb.dataset.venue);
  const z = e.target.closest('[data-zoom]');
  if (z) return openLightbox(+(z.dataset.n || z.dataset.zoom) || 0, z.src, z.classList.contains('turned'));
  const rel = e.target.closest('[data-rel]'); if (rel) { const r = S.extra[rel.dataset.rel] || findItem(rel.dataset.rel); if (r) openDeck(r); return; }
  if (e.target.closest('[data-cap]')) { const n=dk.slides[dk.i].fig?.n; dk.capOpen=dk.capOpen===n?null:n; return show(); }
  if (e.target.closest('[data-retry]')) { RR.resetDown(); dk.fig = undefined; dk.text = undefined; dk.busy = false; dk.loading = true; build(); show(); enrich(dk.it, dk); return; }
  if (e.target.closest('[data-ask]')) return openAsk(dk.it);
  if (e.target.closest('[data-explain]')) return doExplain();
  if (e.target.closest('[data-pdffigs]')) return pdfFigures(S.deck);
  const op = e.target.closest('[data-opt]'); if (op) { if (dk.quizPick == null) { dk.quizPick = +op.dataset.opt; show(); } return; }
  if (e.target.closest('[data-copy]')) { navigator.clipboard?.writeText($('#bib').textContent); return toast('Citation copied'); }
  if (e.target.closest('a,button,ul,ol,.flow,figure,.explain,.thumbs,.cite-box,.quiz,.terms,.versus,.ptable,.abs,.rels,.ffwrap,.ff-cap')) return;
  if(window.getSelection()?.toString())return;
  const r = e.currentTarget.getBoundingClientRect(); step(e.clientX - r.left < r.width * 0.3 ? -1 : 1);
}
/* Full-screen figure viewer: swipe / arrows between ALL figures of the paper, double-tap or +/- to zoom */
const LB = { list: [], i: 0, zoom: 1, turn: false };
function openLightbox(n, fallbackSrc, turn = false) {
  LB.turn = turn;
  const dk = S.deck, figs = [...(dk?.fig?.figs||[]),...(dk?.fig?.resultPages||[])];
  LB.list = figs.length ? figs.flatMap(g => (g.srcs?.length?g.srcs:[g.src]).map(u=>({ src:dk.crops[u]||u,pdf:g.pdf,cap:g.resultPage?`${g.caption} · PDF page ${g.page}`:`Figure ${g.n}. ${g.caption}`,n:g.n }))) : [{src:fallbackSrc,cap:'',n:0}];
  const hit=LB.list.findIndex(x=>x.n===n && x.src===fallbackSrc);
  LB.i = hit>=0?hit:Math.max(0,LB.list.findIndex(x=>x.n===n)); LB.zoom = 1; $('#zoom').classList.remove('hidden'); drawLightbox();
}
function drawLightbox() {
  const z = $('#zoom'), it = S.deck?.it, cur = LB.list[LB.i];
  z.classList.toggle('turn', LB.turn); z.querySelector('img').src = cur.src; lbFit();
  z.querySelector('.lb-cap').innerHTML = rich(cur.cap);
  z.querySelector('.lb-count').textContent = LB.list.length > 1 ? `${LB.i + 1} / ${LB.list.length}` : '';
  const src = it ? RR.sourceOf(it) : null, a = z.querySelector('.lb-src');
  if (src && safe(src.url)) { a.href = safe(cur.pdf)||safe(src.url); a.textContent = cite(it); a.classList.remove('hidden'); } else a.classList.add('hidden');
  z.querySelector('.lb-dots').innerHTML = LB.list.length > 1 ? LB.list.map((_, k) => `<i class="${k === LB.i ? 'on' : ''}"></i>`).join('') : '';
}
function lbStep(d) { if (LB.list.length < 2) return; LB.i = (LB.i + d + LB.list.length) % LB.list.length; LB.zoom = 1; drawLightbox(); $('#zoom .lb-stage').scrollTo(0, 0); }
function lbZoom(f) { LB.zoom = Math.min(4, Math.max(1, f)); lbFit(); }
// Opened from the Method slide, the viewer keeps the lengthwise direction. The frame has the turned size, so a zoomed picture scrolls normally.
function lbFit() {
  const st = $('#zoom .lb-stage'), box = $('#zoom .lb-pic'), im = $('#zoom img'), w = im.naturalWidth, h = im.naturalHeight, W = st.clientWidth, H = st.clientHeight;
  const on = LB.turn && w && h && W && H;
  box.style.cssText = im.style.cssText = ''; im.classList.remove('turned');
  if (!on) { im.style.width = (LB.zoom * 100) + '%'; return; }
  const lengthwise = turnGain(w, h, W, H) > 1.12, k = (lengthwise ? Math.min(W / h, H / w) : Math.min(W / w, H / h)) * LB.zoom;
  Object.assign(box.style, { display: 'block', width: (lengthwise ? h : w) * k + 'px', height: (lengthwise ? w : h) * k + 'px' });
  Object.assign(im.style, { width: w * k + 'px', height: h * k + 'px' });
  if (lengthwise) { im.classList.add('turned'); im.style.left = h * k + 'px'; }
  st.scrollTo((st.scrollWidth - W) / 2, (st.scrollHeight - H) / 2);
}

// ---------------------------------------------------------------- Venue explorer (CORE / CCF rank, deadlines, stats, links)
function venueHTML(v) {
  if (!v || !v.found) return `<div class="vcard"><p>No details found for “${esc(v?.query || '')}”. Try the short name (e.g. <b>ICPR</b>, <b>TIFS</b>) or the full name.</p>
    ${A('https://portal.core.edu.au/conf-ranks/?search=' + encodeURIComponent(v?.query || '') + '&by=all', 'Search the CORE portal ↗', 'mini-btn')}</div>`;
  const r = v.rank || {}, core = r.core && r.core !== 'N' ? r.core : '', ccf = r.ccf && r.ccf !== 'N' ? r.ccf : '', th = r.thcpl && r.thcpl !== 'N' ? r.thcpl : '';
  const dt = x => x ? new Date(x) : null, nx = v.next ? { ...v.next, deadline: dt(v.next.deadline), abstract: dt(v.next.abstract) } : null;
  const days = nx?.deadline ? Math.ceil((nx.deadline - Date.now()) / 864e5) : null, o = v.oa || {};
  const fmt = n => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n * 100) / 100);
  const maxY = Math.max(1, ...(o.years || []).map(y => y.works_count || 0));
  return `<div class="vcard">
    <div class="v-head"><span class="v-kind">${v.kind === 'journal' ? '📘 Journal' : '🎤 Conference'}${v.area ? ' · ' + esc(v.area) : ''}</span>
      <h2>${esc(v.short)}</h2><p class="v-full">${esc(v.full || o.name || '')}</p>${o.publisher ? `<p class="hint">${esc(o.publisher)}${o.issn ? ' · ISSN ' + esc(o.issn) : ''}${o.oaJournal ? ' · open access' : ''}</p>` : ''}</div>
    ${v.kind === 'conference' ? `<div class="v-ranks">
      <div class="v-rank big t-${(core || 'none').replace('*', 's')}"><small>CORE</small><b>${esc(core || '—')}</b><span>${esc(RR.RANK_HELP.core[core] || 'Not ranked by CORE (or not listed).')}</span></div>
      <div class="v-rank"><small>CCF</small><b>${esc(ccf || '—')}</b><span>${esc(RR.RANK_HELP.ccf[ccf] || 'Not on the CCF list')}</span></div>
      <div class="v-rank"><small>THCPL</small><b>${esc(th || '—')}</b><span>Tsinghua list</span></div></div>`
    : `<div class="v-ranks"><div class="v-rank big"><small>Journal quality</small><b>${o.h != null ? 'h-index ' + o.h : 'See SJR'}</b><span>CORE no longer ranks journals — check the SCImago quartile (Q1–Q4) and impact via the links below.</span></div></div>`}
    ${v.kind === 'conference' ? `<div class="v-next">${nx ? `<div class="v-count"><b>${days}</b><small>days left</small></div><div><b>${esc(v.short)} ${nx.year}</b> paper deadline<br>${nx.deadline.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} <span class="hint">(your time)</span>
      ${nx.abstract && nx.abstract > Date.now() ? `<br><span class="hint">Abstract: ${nx.abstract.toLocaleDateString()}</span>` : ''}<br><span class="hint">${esc([nx.date, nx.place].filter(Boolean).join(' · '))}</span></div>`
      : `<div><b>Next deadline:</b> not announced yet${v.editions?.[0] ? ` · last edition ${v.editions[0].year}${v.editions[0].place ? ', ' + esc(v.editions[0].place) : ''}` : ''}</div>`}</div>` : ''}
    ${o.works == null ? '<p class="hint">Live publication stats unavailable right now — see the links below.</p>' : ''}<div class="stats v-stats${o.works == null ? ' hidden' : ''}">
      <div class="stat"><b>${fmt(o.h)}</b><span>h-index</span></div><div class="stat"><b>${fmt(o.i10)}</b><span>i10-index</span></div>
      <div class="stat"><b>${fmt(o.works)}</b><span>papers indexed</span></div><div class="stat"><b>${fmt(o.impact)}</b><span>2-yr mean citations ≈ impact</span></div></div>
    ${o.years?.length ? `<h4>Papers per year</h4><div class="v-bars">${o.years.map(y => `<div><i style="height:${Math.max(4, Math.round((y.works_count || 0) / maxY * 70))}px"></i><span>${y.year}</span><small>${fmt(y.works_count)}</small></div>`).join('')}</div>` : ''}
    ${v.editions?.length > 1 ? `<h4>Recent editions</h4><ul class="v-eds">${v.editions.map(e => `<li>${e.link ? A(e.link, esc(v.short + ' ' + e.year), 'cite') : esc(v.short + ' ' + e.year)} <span class="hint">${esc([e.date, e.place].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>` : ''}
    <h4>Learn more</h4><ul class="v-links">${v.links.map(l => `<li>${A(l.url, esc(l.label), 'cite')}${l.note ? ` <span class="hint">— ${esc(l.note)}</span>` : ''}</li>`).join('')}</ul>
    <p class="hint small">Ranks: ccf-deadlines (mirrors CORE, CCF, THCPL) — confirm on the CORE portal. Stats: OpenAlex (IEEE proceedings are sometimes split per year, so conference numbers can be partial).</p></div>`;
}
async function showVenue(q, target) {
  const box = target || $('#venueBody');
  if (!target) { $('#venueSheet').classList.remove('hidden'); }
  box.innerHTML = `${target ? '' : '<div class="sheet-head"><h3>About this venue</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>'}<div class="loader"><div class="shimmer"></div>Looking up ${esc(q)}…</div>`;
  let v = null; try { v = await RR.venueInfo(q); } catch (e) {}
  box.innerHTML = (target ? '' : '<div class="sheet-head"><h3>About this venue</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>') + venueHTML(v || { query: q });
}
function renderVenueTab() {
  const feed = $('#feed');
  feed.innerHTML = `<div class="vtab"><h3 class="v-title">Venues</h3>
    <form id="venueForm"><input id="venueInput" maxlength="120" placeholder="Type a venue: ICPR, CVPR, TIFS, TBIOM…" autocomplete="off"><button>Check</button></form>
    <div class="chips wrap">${RR.VENUE_SUGGEST.map(x => `<button class="chip" data-vq="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div id="venueResult"><p class="hint">See the CORE / CCF ranking, the next deadline, h-index, papers per year and official links for any conference or journal. Tip: tap any venue badge (e.g. <b>A* · CVPR</b>) on a paper card.</p></div></div>`;
  feed.scrollTop = 0;
  $('#venueForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#venueInput').value.trim(); if (q) showVenue(q, $('#venueResult')); });
  feed.querySelectorAll('[data-vq]').forEach(b => b.addEventListener('click', () => { $('#venueInput').value = b.dataset.vq; showVenue(b.dataset.vq, $('#venueResult')); }));
}

// ---------------------------------------------------------------- Ask AI (ChatGPT / Claude / Gemini / Perplexity) about the current paper
const AGENTS = {
  chatgpt:    { name: 'ChatGPT',    cls: 'ag-gpt', open: q => 'https://chatgpt.com/?q=' + encodeURIComponent(q), prefill: true },
  claude:     { name: 'Claude',     cls: 'ag-claude', open: q => 'https://claude.ai/new?q=' + encodeURIComponent(q), prefill: true },
  gemini:     { name: 'Gemini',     cls: 'ag-gem', open: () => 'https://gemini.google.com/app', prefill: false },
  perplexity: { name: 'Perplexity', cls: 'ag-ppx', open: q => 'https://www.perplexity.ai/search?q=' + encodeURIComponent(q), prefill: true },
};
const QUICK = ['Explain this paper simply, step by step', 'Explain the architecture figure in detail', 'What are the key contributions and novelty?',
  'What are the limitations and open problems?', 'How could I extend this for a new research paper?', 'Explain the math / loss functions'];
function askContext() {
  const dk = S.deck; if (!dk) return '';
  const s = dk.slides[dk.i] || {}, f = dk.fig;
  if (s.arch && f?.arch) return `Figure ${f.arch.n} (architecture): ${plain(f.arch.caption)}`;
  if (s.type === 'figure' || s.type === 'figfull') return `Figure ${s.fig.n}: ${plain(s.fig.caption)}`;
  if (s.type === 'table') return `Table ${s.table.n}: ${plain(s.table.caption)}`;
  if (s.type === 'algo') return `Algorithm ${s.algo.n}: ${plain(s.algo.caption)}`;
  return '';
}
function buildPrompt(it, question, ctx) {
  const src = it.type === 'paper' ? RR.sourceOf(it) : { url: it.url };
  const links = [src.url && 'Paper: ' + src.url, it.arxiv && 'arXiv: https://arxiv.org/abs/' + it.arxiv, it.pdf && 'PDF: ' + it.pdf].filter(Boolean).join('\n');
  const head = `I'm reading this research paper. Please open/read it from the link${links.includes('\n') ? 's' : ''} below and answer my question.\n\n` +
    `Title: ${it.title}\n${it.authors ? 'Authors: ' + it.authors + '\n' : ''}${it.venue ? 'Venue: ' + it.venue + (it.year ? ' (' + it.year + ')' : '') + '\n' : ''}${links}\n`;
  const ctxLine = ctx ? `\nI'm currently looking at — ${ctx}\n` : '';
  const q = `\nMy question: ${question || 'Explain this paper simply, step by step.'}\nPlease answer for a PhD student, beginner-friendly, and cite sections/figures of the paper.`;
  const room = 1900 - head.length - ctxLine.length - q.length;     // keep the URL short enough for every agent
  const abs = it.abstract && room > 200 ? `\nAbstract: ${it.abstract.length > room ? it.abstract.slice(0, room - 1) + '…' : it.abstract}\n` : '';
  return head + abs + ctxLine + q;
}
function openAsk(it) {
  const pref = RR.settings.agent || 'chatgpt', ctx = askContext();
  $('#askBody').innerHTML = `<div class="sheet-head"><h3>✦ Ask AI about this paper</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <p class="hint">Opens a <b>new chat</b> in your own account with the paper's title, authors, links and abstract already filled in. Log in there if asked.</p>
    <div class="ask-paper"><b>${esc(it.title)}</b><span>${esc(it.type === 'paper' ? cite(it) : KIND[it.type] || '')}</span>${ctx ? `<span class="ask-ctx">+ ${esc(ctx.slice(0, 90))}${ctx.length > 90 ? '…' : ''}</span>` : ''}</div>
    <textarea id="askQ" rows="3" maxlength="500" placeholder="Type your question… (optional)"></textarea>
    <h4>Choose your AI</h4>
    <div class="agents">${Object.entries(AGENTS).map(([k, a]) => `<button class="agent ${a.cls} ${k === pref ? 'pref' : ''}" data-agent="${k}"><span class="ag-dot">${a.name[0]}</span><b>${a.name}</b><small>${a.prefill ? 'question pre-filled' : 'paste with one tap'}</small></button>`).join('')}</div>
    <h4>Quick questions</h4>
    <div class="chips wrap ask-quick">${QUICK.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    ${it.pdf ? `<p class="hint small">Want the AI to read the full PDF? ${A(it.pdf, 'Download the PDF')} and attach it in the chat.</p>` : ''}
    <p class="hint small">Your question also gets copied to the clipboard as a backup. PaperInShot never sees your AI account.</p>`;
  $('#askSheet').classList.remove('hidden'); $('#askSheet').dataset.id = it.id; $('#askSheet').dataset.ctx = ctx;
}
function onAskClick(e) {
  const sh = $('#askSheet');
  if (e.target === sh || e.target.closest('[data-close]')) return sh.classList.add('hidden');
  const qb = e.target.closest('[data-q]'); if (qb) { $('#askQ').value = qb.dataset.q; return; }
  const ag = e.target.closest('[data-agent]'); if (!ag) return;
  const it = findItem(sh.dataset.id); if (!it) return;
  const a = AGENTS[ag.dataset.agent], prompt = buildPrompt(it, $('#askQ').value.trim(), sh.dataset.ctx);
  RR.settings.agent = ag.dataset.agent; RR.saveSettings();
  try { navigator.clipboard?.writeText(prompt); } catch (er) {}
  window.open(a.open(prompt), '_blank', 'noopener');
  toast(a.prefill ? `Opening ${a.name} — new chat with the paper` : `Opening ${a.name} — prompt copied, just paste (Ctrl/⌘+V)`);
  sh.classList.add('hidden');
}

// ---------------------------------------------------------------- actions & search
/* Share: a link that opens THIS paper's slides in PaperInShot, plus the original paper link */
const appLink = it => OWNER.home + '#/r/' + encodeURIComponent(it.id);
function shareText(it) { return `📄 ${it.title}${it.venueShort || it.venue ? ' (' + [it.venueShort || it.venue, it.year].filter(Boolean).join(' ') + ')' : ''}\nRead it in 60 seconds on PaperInShot π`; }
function share(it) {
  S.extra[it.id] = it;
  const link = appLink(it), txt = shareText(it), src = it.type === 'paper' ? RR.sourceOf(it) : null, enc = encodeURIComponent;
  const opt = (cls, label, href, icon) => `<a class="sh ${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span>${icon}</span>${label}</a>`;
  $('#shareBody').innerHTML = `<div class="sheet-head"><h3>Share this paper</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <div class="ask-paper"><b>${esc(it.title)}</b><span>${esc(it.type === 'paper' ? cite(it) : KIND[it.type] || '')}</span></div>
    ${navigator.share ? '<button class="install-btn" data-sh="native">↗ Share via…</button>' : ''}
    <div class="sharegrid">
      ${opt('wa', 'WhatsApp', 'https://wa.me/?text=' + enc(txt + '\n' + link), '💬')}
      ${opt('li', 'LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + enc(link), 'in')}
      ${opt('x', 'X / Twitter', 'https://twitter.com/intent/tweet?text=' + enc(txt) + '&url=' + enc(link), '𝕏')}
      ${opt('tg', 'Telegram', 'https://t.me/share/url?url=' + enc(link) + '&text=' + enc(txt), '✈')}
      ${opt('em', 'Email', 'mailto:?subject=' + enc(it.title) + '&body=' + enc(txt + '\n\n' + link + (src ? '\n\nOriginal paper: ' + src.url : '')), '✉')}
      <button class="sh cp" data-sh="copy"><span>🔗</span>Copy link</button>
    </div>
    <div class="sharelinks">
      <p class="hint small">Opens this paper's slides in PaperInShot:</p><div class="linkbox"><code>${esc(link)}</code></div>
      ${src ? `<button class="ghost" data-sh="copysrc">Copy original paper link (${esc(src.label)})</button>` : ''}
      ${it.type === 'paper' ? '<button class="ghost" data-sh="cite">Copy citation</button>' : ''}
    </div>`;
  $('#shareSheet').dataset.id = it.id; $('#shareSheet').classList.remove('hidden');
}
async function onShareClick(e) {
  const sh = $('#shareSheet'); if (e.target === sh || e.target.closest('[data-close]')) return sh.classList.add('hidden');
  const b = e.target.closest('[data-sh]'); if (!b) { if (e.target.closest('a.sh')) setTimeout(() => sh.classList.add('hidden'), 300); return; }
  const it = findItem(sh.dataset.id); if (!it) return;
  const copy = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast(msg); } catch (er) { prompt('Copy:', t); } };
  if (b.dataset.sh === 'native') { try { await navigator.share({ title: it.title, text: shareText(it), url: appLink(it) }); sh.classList.add('hidden'); } catch (er) {} }
  else if (b.dataset.sh === 'copy') copy(shareText(it) + '\n' + appLink(it), 'Link copied');
  else if (b.dataset.sh === 'copysrc') copy(RR.sourceOf(it).url, 'Paper link copied');
  else if (b.dataset.sh === 'cite') copy(`${it.authors}. "${it.title}." ${it.venue || ''}${it.year ? ', ' + it.year : ''}.${it.doi ? ' doi:' + it.doi : ''}`, 'Citation copied');
}
/* Open any paper by id — from memory, or rebuilt from the internet (shared links, search results) */
async function openById(id, push = false) {
  let it = findItem(id);
  if (!it) { toast('Opening paper…'); it = await RR.fetchById(id); if (it) S.extra[it.id] = it; }
  if (it) openDeck(it, push); else toast('Couldn’t load this paper — check your connection');
}
function onFeedClick(e) {
  const vb = e.target.closest('[data-venue]'); if (vb) { e.stopPropagation(); return showVenue(vb.dataset.venue); }
  const reel = e.target.closest('.reel'); if (!reel || e.target.closest('a')) return;
  const it = findItem(reel.dataset.id); if (!it) return;
  const rel = e.target.closest('[data-rel]'); if (rel) { const x = findItem(rel.dataset.rel); if (x) openDeck(x); return; }
  const b = e.target.closest('[data-act]');
  if (!b) { if (e.target.closest('[data-open],.hero')) openDeck(it); return; }
  const P = S.profile, a = b.dataset.act;
  if (a === 'open') openDeck(it);
  else if (a === 'like') { const on = !P.liked.includes(it.id); P.liked = on ? [...P.liked, it.id] : P.liked.filter(x => x !== it.id); if (on) { bump(it, 3); toast('Tuning For You…'); } else if (adaptive()) policy.feedback(it, -3); saveProfile(); b.classList.toggle('on', on); b.textContent = on ? '♥' : '♡'; }
  else if (a === 'save') { const on = !P.saved[it.id]; if (on) { P.saved[it.id] = { ...it, abstract: (it.abstract || '').slice(0, 1500) }; bump(it, 2); } else { delete P.saved[it.id]; if (adaptive()) policy.feedback(it, -2); } saveProfile(); b.classList.toggle('on', on); b.textContent = on ? '★' : '☆'; toast(on ? 'Saved' : 'Removed'); if (on && it.type === 'paper') keepOffline(it).catch(() => {}); }
  else if (a === 'share') share(it);
  else if (a === 'ask') {
    if (window.PaperAgents && it.type==='paper') { openDeck(it); PaperAgents.open(S.deck); }
    else openAsk(it);
  }
}
/* Search: results appear while you type (debounced), tap one → its slides open straight away */
const SUGGEST = ['image generation', 'deepfake detection', 'image watermarking', 'voice anti-spoofing', 'forgery localization', 'face recognition', 'signature verification', 'vision-language model'];
const showEdge=window.PaperEdge?.attach({
  esc, papers:()=>[...allPapers(),...S.classics,...Object.values(S.profile.saved)],
  open:p=>{ S.extra[p.id]=p; $('#searchSheet').classList.add('hidden'); $('#settingsSheet').classList.add('hidden'); openDeck(p); },
  save:p=>{
    if(S.profile.saved[p.id])return;
    S.profile.saved[p.id]={...p,abstract:(p.abstract||'').slice(0,1500)};
    bump(p,2);
  }
});
if (window.PaperExplain) PaperExplain.interests = () => topInterests(12);
let searchTimer = null, searchSeq = 0;
function resultRow(x) { S.extra[x.id] = x;
  return `<button class="mini res" data-id="${esc(x.id)}"><span class="res-top">${tierBadge(x)}${access(x)}${x.cites ? `<span class="cites">↗ ${x.cites}</span>` : ''}</span><b>${esc(x.title)}</b><span>${esc(cite(x))}</span><i class="res-go">Open slides ›</i></button>`; }
function searchHome() {
  const rec = S.profile.searches.slice(0, 6);
  $('#searchResults').innerHTML = `${rec.length ? `<h4>Recent</h4><div class="chips wrap">${rec.map(q => `<button class="chip" data-sq="${esc(q)}">↺ ${esc(q)}</button>`).join('')}</div>` : ''}
    <h4>Try</h4><div class="chips wrap">${SUGGEST.map(q => `<button class="chip" data-sq="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <p class="hint small">Results come live from OpenAlex as you type. Top venues (CORE A*/A/B, IEEE/ACM Transactions) are listed first.</p>`;
}
function openSearch(q = '') {
  $('#searchSheet').classList.remove('hidden'); const inp = $('#searchInput'); inp.value = q;
  if (q) liveSearch(q, true); else searchHome();
  setTimeout(() => inp.focus(), 60);
}
async function liveSearch(q, full = false) {
  q = q.trim().slice(0, 200); const box = $('#searchResults'), my = ++searchSeq;
  if (q.length < 2) return searchHome();
  const qt = tokens(q), need = qt.length <= 3 ? qt.length : Math.ceil(qt.length * 0.6);
  const local = qt.length ? [...allPapers(), ...S.classics].map(x => { const hay = (x.title + ' ' + (x.abstract || '')).toLowerCase(); return { x, s: qt.filter(t => new RegExp('\\b' + t.replace(/[-]/g, '\\-')).test(hay)).length }; })
    .filter(o => o.s >= need).sort((a, b) => b.s - a.s).slice(0, 5).map(o => o.x) : [];
  box.innerHTML = (local.length ? `<h4>In your feed</h4>${local.map(resultRow).join('')}` : '') + `<h4>From the internet</h4><div class="loader small"><div class="shimmer"></div>Searching “${esc(q)}”…</div>`;
  let net = [];
  try { net = full ? await RR.queryPapers(q) : await RR.quickSearch(q); } catch (e) { if (my === searchSeq) box.querySelector('.loader').outerHTML = `<p class="hint">Live search failed — are you online? ${A(RR.googleScholarUrl(q), 'Try Google Scholar ↗')}</p>`; return; }
  if (my !== searchSeq) return;   // a newer query is on screen
  const seen = new Set(local.map(x => x.id)), rest = net.filter(x => !seen.has(x.id));
  box.innerHTML = (local.length ? `<h4>In your feed</h4>${local.map(resultRow).join('')}` : '') +
    `<h4>From the internet · ${rest.length} papers</h4>${rest.map(resultRow).join('') || '<p class="hint">No matches. Try other words or ⚙ → Venue quality: All.</p>'}` +
    (!full && rest.length ? `<button class="ghost wide" data-full="${esc(q)}">More results for “${esc(q)}” ›</button>` : '') +
    `<p class="hint websearch">${A(RR.googleScholarUrl(q), '🔎 Open in Google Scholar ↗', 'ghost wide')}${!full ? '' : RR.settings.jinaKey ? '' : '<br>Add a free Jina key in ⚙ to also search CVPR/ICCV, IEEE, ACM and ISCA pages automatically.'}</p>`;
}
function rememberSearch(q) {
  q = q.trim().slice(0, 200); if (!q) return; const P = S.profile;
  P.searches = [q, ...P.searches.filter(x => x !== q)].slice(0, 30);
  tokens(q).forEach(k => P.terms[k] = (P.terms[k] || 0) + 2); P.terms[q.toLowerCase()] = (P.terms[q.toLowerCase()] || 0) + 4; saveProfile();
}
function onSearchClick(e) {
  const sh = $('#searchSheet');
  if (e.target === sh || e.target.closest('[data-close]')) return sh.classList.add('hidden');
  const sq = e.target.closest('[data-sq]'); if (sq) { $('#searchInput').value = sq.dataset.sq; rememberSearch(sq.dataset.sq); return liveSearch(sq.dataset.sq); }
  const more = e.target.closest('[data-full]'); if (more) return liveSearch(more.dataset.full, true);
  const r = e.target.closest('.res[data-id]'); if (!r) return;
  rememberSearch($('#searchInput').value);
  const it = S.extra[r.dataset.id] || findItem(r.dataset.id); if (!it) return;
  sh.classList.add('hidden'); openDeck(it);           // close the search first, then open the paper's slides
}

// ---------------------------------------------------------------- settings
function storageHTML() {
  const k = RR.disk, c = k.counts();
  if (window.PaperInShotNative) return '';
  const st = c.all+' reading notes in the app'+(k.state==='on'?' · '+c.folder+' in '+esc(k.name):k.state==='ask'?' · reconnect '+esc(k.name):'');
  return `<div id="storageBox"><h4>Reading notes &amp; folder</h4><p class="hint">${st}${k.error ? `<br>⚠️ ${esc(k.error)}` : ''}</p>${!k.supported ? '<p class="hint small">Folder selection unavailable. PDFs and notes use browser storage.</p>'
    : `<div class="row2">${k.state === 'ask' ? '<button class="install-btn" data-disk="reconnect">📁 Copy to SD card</button>' : ''}<button class="${k.state === 'none' ? 'install-btn' : 'ghost'}" data-disk="choose">${k.state === 'none' ? '📁 Choose SD card folder' : 'Change folder'}</button>${k.state !== 'none' ? '<button class="ghost" data-disk="forget">Stop saving there</button>' : ''}</div>`}${k.state === 'ask' ? '<p class="hint small">Android asks for permission each time you copy, never while you read.</p>' : ''}${c.all ? '<button class="ghost" data-disk="clear">Delete cached reading notes</button>' : ''}</div>`;
}
async function onDisk(act) {
  const k = RR.disk;
  try {
    if (act === 'clear') { if (confirm('Delete cached reading notes, figures and legacy paper folders? Your stars and separately archived PDFs stay.')) { await k.clear(); toast('Reading cache cleared'); } return; }
    if (act === 'forget') { await k.forget(); return toast('Stopped. Files already in the folder stay there.'); }
    if (act === 'reconnect') await k.reconnect(); else await k.choose();
    if (k.state === 'on') { $('#diskSheet').classList.add('hidden'); toast(`Papers now save to “${k.name}”`); }
  } catch (e) {
    if (e.name === 'AbortError') return toast('No folder chosen');
    toast(e.name === 'NotAllowedError' ? 'Permission was not given' : 'That folder can’t be written to. Make a new folder on the SD card and choose it.');
  }
}
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/* First start after installing: ask for the SD-card folder. Browsers only open the folder picker after a tap, so this pop-up has one button. */
function askDisk() {
  if (window.PaperInShotNative || !RR.disk.supported || RR.disk.state !== 'none' || localStorage.getItem('rr_disk_asked')) return;
  $('#diskSheet').classList.remove('hidden');
}
function mergeProfile(b) {   // bring back likes and stars from the folder, without removing anything here
  const P = S.profile; P.liked = [...new Set([...P.liked, ...(Array.isArray(b.liked) ? b.liked : [])])];
  P.saved = { ...(b.saved || {}), ...P.saved }; for (const [k, v] of Object.entries(b.terms || {})) P.terms[k] = Math.max(P.terms[k] || 0, +v || 0); saveProfile();
}
function renderSettings() {
  const s = RR.settings, ints = Object.entries(S.profile.terms).filter(([k]) => !k.startsWith('@')).sort((a, b) => b[1] - a[1]).slice(0, 24);
  const opt = (k, v, l) => `<button class="seg ${s[k] == v ? 'on' : ''}" data-set="${k}" data-val="${v}">${l}</button>`;
  const fld = (k, ph, type = 'text') => `<input class="field" data-field="${k}" type="${type}" placeholder="${esc(ph)}" value="${esc(s[k])}" autocomplete="off" spellcheck="false">`;
  $('#settingsBody').innerHTML = `
    <div class="sheet-head"><h3>Profile settings</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    ${S.installEvt ? '<button class="install-btn" id="installBtn">⤓ Install PaperInShot on this device</button>' : `<p class="hint small">${/iphone|ipad/i.test(navigator.userAgent) ? 'To install: Safari → Share → “Add to Home Screen”.' : 'To install: browser menu → “Install app” / “Add to Home screen”.'}</p>`}
    ${showEdge ? '<button type="button" class="ghost wide" id="edgeSettings">✦ Smart · Auto · On-device research</button>' : ''}
    ${policy ? `<h4>For You</h4>
      <div class="segs"><button class="seg ${adaptive() ? 'on' : ''}" data-set="personalRank" data-val="on">Adaptive</button>${opt('personalRank','off','Standard')}</div>
      <p class="hint small">${adaptive() ? 'Learns on this device from paper opens, likes and saves. Updates the next time the feed loads.' : 'Adaptive learning paused. Standard ranking uses your existing interests.'} ${policy.updates} feedback events.</p>
      <button class="ghost" id="resetRank">Reset adaptive learning</button>` : ''}
    ${PaperPDF.settings()}
    ${storageHTML()}
    <h4>Theme</h4><div class="segs">${opt('theme', 'midnight', '🌙 Midnight')}${opt('theme', 'paper', '📜 Paper')}${opt('theme', 'neon', '⚡ Neon')}${opt('theme', 'ocean', '🌊 Ocean')}</div>
    <h4>Accent</h4><div class="swatches">${['', '#ff5a5f', '#7c5cff', '#00c2a8', '#ff9f1c', '#3a86ff', '#e63946'].map(c => `<button data-accent="${c}" class="sw ${s.accent === c ? 'on' : ''}" data-c="${c}" aria-label="accent ${c || 'default'}"></button>`).join('')}</div>
    <h4>Card cover</h4><div class="segs">${opt('hero', 'figure', 'Architecture figure')}${opt('hero', 'gradient', 'Paper header only')}</div>
    <h4>Venue quality</h4><div class="segs">${opt('quality', 'astar', 'A* only')}${opt('quality', 'top', 'A*/A + Trans')}${opt('quality', 'topB', '+ B, society & journals')}${opt('quality', 'all', 'All')}</div>
    <h4>Preprints mixed in</h4><div class="segs">${opt('preprint', 0, '0%')}${opt('preprint', 10, '10%')}${opt('preprint', 25, '25%')}</div>
    <h4>🎓 Campus / institutional access</h4>
    <p class="hint">Network now: <b>${esc(RR.campus.on ? 'campus ✓' : 'regular')}</b>${RR.campus.org ? ' · ' + esc(RR.campus.org) : ''}. On campus Wi-Fi the feed fetches more pages, includes paywalled IEEE/ACM papers, and opens publisher full text.</p>
    <div class="segs">${opt('campus', 'auto', 'Auto-detect')}${opt('campus', 'on', 'Always on')}${opt('campus', 'off', 'Off (no IP lookup)')}</div>
    ${fld('campusMatch', 'Network names that count as campus (regex)')}${fld('ezproxy', 'Off-campus proxy prefix, e.g. https://…/login?url=')}
    <h4>My interests <span class="hint">(tap to remove)</span></h4>
    <div class="chips wrap">${ints.map(([k]) => `<button class="chip on" data-term="${esc(k)}">${esc(k)} ✕</button>`).join('') || '<span class="hint">Like, save or search to build this.</span>'}</div>
    <form id="interestForm"><input id="interestInput" maxlength="60" placeholder="Add topic, e.g. lip-sync deepfake"><button>Add</button></form>
    <details><summary><h4>🤖 Free AI summaries &amp; explanations (optional)</h4></summary>
      <p class="hint">Calls go straight from your browser to the provider. Free tiers: Google AI Studio (Gemini) or OpenRouter free models.</p>
      <div class="segs">${opt('llm', 'none', 'Off')}${opt('llm', 'gemini', 'Gemini')}${opt('llm', 'openai', 'OpenAI-compatible')}</div>
      ${fld('llmKey', 'API key', 'password')}${fld('llmModel', 'Model (blank = ' + (s.llm === 'gemini' ? 'gemini-2.5-flash' : 'openrouter/auto') + ')')}${s.llm === 'openai' ? fld('llmBase', 'https base URL') : ''}
      <label class="toggle"><input type="checkbox" id="remember" ${s.rememberKeys ? 'checked' : ''}> Remember keys on this device (otherwise cleared when the tab closes)</label>
    </details>
    <details><summary><h4>⚡ API limits (recommended)</h4></summary>${RR.oaLimited && !s.oaKey ? '<p class="hint">OpenAlex’s free daily limit is used up for today. Papers still come from the other sources; a free key raises the limit.</p>' : ''}${fld('email', 'Email for OpenAlex/Crossref polite pool')}${fld('oaKey', 'OpenAlex API key: free at openalex.org/settings/api, gives 10× more daily paper fetches', 'password')}${fld('ieeeKey', 'IEEE Xplore API key: free at developer.ieee.org (adds IEEE Transactions abstracts)', 'password')}${fld('s2Key', 'Semantic Scholar API key: free at semanticscholar.org/product/api', 'password')}${fld('jinaKey', 'Jina key: free at jina.ai, turns on automatic web search for papers + more figures', 'password')}<p class="hint small">Keys stay on this device and are sent only to their own provider.</p></details>
    <button class="install-btn" id="forceUpdate">⟳ Update App &amp; Latest Version</button>
    <div class="row2"><button class="ghost" id="clearCache">Clear cache</button><button class="ghost" id="resetProfile">Reset likes &amp; interests</button></div>
    <p class="hint small">Papers: OpenAlex · Crossref · IEEE Xplore · Semantic Scholar · Hugging Face · Europe PMC · web search (Jina). Deadlines &amp; CORE ranks: ccf-deadlines.</p>
    <div class="about"><b>About</b><br>PaperInShot — design, code, icon and curated content © ${OWNER.year} ${OWNER.name} (@${OWNER.gh}). All rights reserved. Copying, re-hosting or redistributing this app or its code without written permission is not allowed. Paper metadata belongs to its publishers and authors.</div>${COPY}`;
  $('#settingsBody').querySelectorAll('.sw').forEach(b => { b.style.background = b.dataset.c || 'conic-gradient(#ff5a5f,#7c5cff,#00c2a8,#ff5a5f)'; });
}
function onSettingsClick(e) {
  const s = RR.settings, t = e.target;
  if (t.closest('[data-close]') || t === $('#settingsSheet')) return $('#settingsSheet').classList.add('hidden');
  if(t.id==='edgeSettings')return showEdge();
  if (t.id === 'installBtn') { S.installEvt.prompt(); S.installEvt.userChoice.finally(() => { S.installEvt = null; renderSettings(); }); return; }
  const dsk = t.closest('[data-disk]'); if (dsk) return onDisk(dsk.dataset.disk);
  const set = t.closest('[data-set]');
  if (set) {
    const k = set.dataset.set, v = isNaN(set.dataset.val) ? set.dataset.val : +set.dataset.val; s[k] = v; RR.saveSettings();
    if (k === 'theme') applyTheme();
    if (['quality', 'preprint', 'campus'].includes(k)) { sessionStorage.removeItem('rr_net'); S.byDomain = {}; S.interest = []; sync(); }
    if (k === 'hero' || (k === 'personalRank' && S.tab === 'foryou')) render();
    return renderSettings();
  }
  const ac = t.closest('[data-accent]'); if (ac) { s.accent = ac.dataset.accent; RR.saveSettings(); applyTheme(); return renderSettings(); }
  const term = t.closest('[data-term]'); if (term) { delete S.profile.terms[term.dataset.term]; saveProfile(); return renderSettings(); }
  if (t.id === 'resetRank') {
    policy?.reset();
    if (S.tab === 'foryou') render();
    return renderSettings();
  }
  if (t.id === 'clearCache') { RR.cache.clear(); sessionStorage.removeItem('rr_net'); S.byDomain = {}; S.ddl = null; toast('Cache cleared'); sync(true); }
  if (t.id === 'forceUpdate') {
    // Native Android shell needs an APK installer for binary updates; web content reloads directly.
    if (window.PaperInShotNative && typeof window.PaperInShotNative.openLatestApk === 'function') {
      toast('Opening latest Android update. Confirm installation when Android asks.');
      window.PaperInShotNative.openLatestApk();
      return;
    }
    toast('Checking for updates…');
    navigator.serviceWorker?.getRegistration?.().then(reg=>reg?.update())
      .catch(()=>{}).finally(()=>location.reload());
    if(!navigator.serviceWorker)location.reload();
  }
  if (t.id === 'resetProfile' && confirm('Clear likes, saves and interests?')) { policy?.reset(); localStorage.removeItem(PKEY); S.profile = load(PKEY, { terms: {}, liked: [], saved: {}, opened: [], searches: [] }); renderSettings(); render(); }
}

// ---------------------------------------------------------------- wiring
function setTab(t) {
  if(t==='saved')S.domain=null;
  document.body.dataset.section=t;
  const dest=['foryou','saved','jobs'].includes(t)?t:'discover';
  document.querySelectorAll('#dock button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.go===dest)));
  if(location.hash==='#jobs'&&t!=='jobs')history.replaceState({},'',location.pathname+location.search);
 if (t === 'idea') t = 'concept'; S.tab = t; document.querySelectorAll('#tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === t); if (b.dataset.tab === t) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }); if (t === 'concept') LN.shuffle(); renderChips(); render(); if (t === 'concept') freshConcepts(); }
// New papers, articles and videos for the Concepts tab, without moving the slide being read
async function freshConcepts(force) {
  const n = await LN.refresh(force); if (S.tab !== 'concept') return;
  if (S.deck || $('#feed').scrollTop > 80) { if (n) toast(`${n} new in Concepts · tap 🔥 New now`); } else if (n) render();
  conceptStatus();
}
function conceptStatus() {
  if (S.tab !== 'concept' || !LN.items.length) return;
  const t = Date.parse(LN.updatedAt || '');
  status(`${LN.items.length + LN.topics.length} concepts · ${LN.news.length} new${isNaN(t) ? '' : ' · ' + ago(t)}`, navigator.onLine ? 'ok' : 'off');
}
function renderChips() {
  document.body.classList.toggle('jobs-mode', S.tab === 'jobs');
  if (S.tab === 'jobs') { $('#domainChips').innerHTML = ''; return; }
  if (S.tab === 'concept') { $('#domainChips').innerHTML = LN.chips(); return; }
  $('#domainChips').innerHTML = `<button class="chip ${!S.domain ? 'on' : ''}" data-dom="">All</button>` + Object.entries(D).map(([k, d]) => `<button class="chip ${S.domain === k ? 'on' : ''}" data-dom="${k}">${esc(d.label)}</button>`).join('');
}
function wire() {
  const explore=$('#explore');
  function navigate(e) {
    const target=e.target.closest('button');
    if(!target)return;
    const go=target.dataset.go;
    if(explore.open)explore.close();
    if(go==='profile')$('#btnSettings').click();
    else if(go==='discover')explore.showModal();
    else if(go==='search')openSearch();
    else if(go)setTab(go);
  }
  $('#dock').onclick=navigate;explore.onclick=navigate;
  $('#proofOpen').onclick=()=>{if(S.deck)PaperEvidence.open(S.deck);};

  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  const tb = $('#tabs'), endCheck = () => tb.classList.toggle('end', tb.scrollLeft + tb.clientWidth >= tb.scrollWidth - 4);
  tb.addEventListener('scroll', endCheck, { passive: true }); endCheck();
  $('#domainChips').addEventListener('click', async e => {
    if (e.target.closest('[data-shuffle]')) { LN.shuffle(); if (['papers', 'ideas'].includes(LN.area)) { LN.area = null; renderChips(); } return render(); }
    const ar = e.target.closest('[data-area]'); if (ar) { const x = e.currentTarget.scrollLeft; LN.area = ar.dataset.area || null; renderChips(); e.currentTarget.scrollLeft = x; return render(); }
    const b = e.target.closest('[data-dom]'); if (!b) return; S.domain = b.dataset.dom || null; renderChips(); render();
    if (S.domain && !S.byDomain[S.domain]) { status('fetching ' + D[S.domain].label + '…', 'busy'); try { await loadDomain(S.domain); refreshStatus(); } catch (er) { status(navigator.onLine ? (RR.campus.on ? '🎓 campus · connected · paper feed unavailable' : 'internet connected · paper feed unavailable') : 'network unavailable', navigator.onLine ? (RR.campus.on ? 'campus' : 'ok') : 'off'); } if (!S.deck) render(); }
  });
  $('#feed').addEventListener('click', onFeedClick);
  // Pull down at the top of the paper feed to refresh, with a circular progress indicator.
  const feed = $('#feed');
  const pullIndicator = document.createElement('div');
  pullIndicator.id = 'paperPullRefresh';
  pullIndicator.setAttribute('role', 'status');
  pullIndicator.setAttribute('aria-label', 'Pull to refresh papers');
  pullIndicator.innerHTML = '<span class="paper-pull-ring"></span><span class="paper-pull-label">Pull to refresh</span>';
  pullIndicator.style.cssText = 'position:absolute;left:50%;top:8px;transform:translate(-50%,-70px);z-index:20;display:flex;align-items:center;gap:9px;padding:9px 15px;border-radius:24px;background:var(--surface,#20242b);color:var(--text,#fff);box-shadow:0 3px 15px #0003;transition:transform .2s;pointer-events:none;font-size:12px';
  const pullStyle = document.createElement('style');
  pullStyle.textContent = '#paperPullRefresh .paper-pull-ring{width:18px;height:18px;border:2.5px solid currentColor;border-right-color:transparent;border-radius:50%;display:inline-block}#paperPullRefresh.busy .paper-pull-ring{animation:paper-pull-spin .75s linear infinite}@keyframes paper-pull-spin{to{transform:rotate(360deg)}}';
  document.head.appendChild(pullStyle);
  feed.parentElement.style.position = 'relative';
  feed.parentElement.appendChild(pullIndicator);
  let pullY = null, pullReady = false, pullBusy = false, pullLast = 0;
  const pullShow = (distance, label) => {
    pullIndicator.style.transform = 'translate(-50%,' + Math.min(12, -70 + distance) + 'px)';
    pullIndicator.querySelector('.paper-pull-label').textContent = label;
  };
  feed.addEventListener('touchstart', e => {
    pullY = !pullBusy && feed.scrollTop <= 2 && e.touches.length === 1 ? e.touches[0].clientY : null;
    pullReady = false;
  }, {passive:true});
  feed.addEventListener('touchmove', e => {
    if (pullY === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - pullY;
    if (feed.scrollTop > 2 || dy < 0) { pullY = null; pullShow(0, 'Pull to refresh'); return; }
    pullReady = dy >= 85;
    pullShow(Math.min(100, dy * .8), pullReady ? 'Release to refresh' : 'Pull to refresh');
  }, {passive:true});
  feed.addEventListener('touchend', async () => {
    const refresh = pullReady && !pullBusy && Date.now() - pullLast > 12000;
    pullY = null; pullReady = false;
    if (!refresh) { if (!pullBusy) pullShow(0, 'Pull to refresh'); return; }
    pullBusy = true; pullLast = Date.now();
    pullIndicator.classList.add('busy');
    pullShow(100, S.tab === 'jobs' ? 'Refreshing jobs…' : 'Fetching latest papers…');
    try { if (S.tab === 'jobs') return await Jobs.refresh(); RR.resetDown(); if (S.tab === 'concept') { LN.shuffle(); render(); await freshConcepts(true); } await sync(true, false); }
    catch (e) { toast('Could not refresh papers. Please try again.'); }
    finally { pullBusy = false; pullIndicator.classList.remove('busy'); pullShow(0, 'Pull to refresh'); }
  }, {passive:true});
  feed.addEventListener('touchcancel', () => { pullY = null; pullReady = false; if (!pullBusy) pullShow(0, 'Pull to refresh'); }, {passive:true});

  $('#deckClose').addEventListener('click', () => closeDeck());
  $('#deckAsk').addEventListener('click', () => { if (S.deck) { if (window.PaperAgents && S.deck.it.type==='paper') PaperAgents.open(S.deck); else openAsk(S.deck.it); } });
  $('#deckShare').addEventListener('click', () => { if (S.deck) share(S.deck.it); });
  $('#askSheet').addEventListener('click', onAskClick);
  $('#venueSheet').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('[data-close]')) e.currentTarget.classList.add('hidden'); }); $('#deckPrev').addEventListener('click', () => step(-1)); $('#deckNext').addEventListener('click', () => step(1));
  $('#chapters').onclick=e=>{
    const b=e.target.closest('[data-index]');
    if(b && S.deck) step(Number(b.dataset.index)-S.deck.i);
  };
  const st = $('#deckStage'); let x0 = null, y0 = null;
  st.addEventListener('click', onStageClick);
  st.addEventListener('touchstart', e => { if(e.target.closest('.bookEq')){ x0=null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  st.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !e.target.closest('.thumbs,.tbl,.ptable,.algo')) step(dx < 0 ? 1 : -1); }, { passive: true });
  document.addEventListener('keydown', e => {
    if(document.querySelector('dialog[open]'))return;
    if (!$('#zoom').classList.contains('hidden')) { if (e.key === 'Escape') $('#zoom').classList.add('hidden'); else if (e.key === 'ArrowRight') lbStep(1); else if (e.key === 'ArrowLeft') lbStep(-1); else if (e.key === '+') lbZoom(LB.zoom + 1); else if (e.key === '-') lbZoom(LB.zoom - 1); return; }
    if (!S.deck) return; if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Escape') closeDeck();
  });
  const zb = $('#zoom'); let lx = null, ly = null, lastTap = 0, multi = false;
  zb.addEventListener('click', e => {
    const b = e.target.closest('[data-lb]'); if (!b) return;
    const a = b.dataset.lb; if (a === 'close') zb.classList.add('hidden'); else if (a === 'prev') lbStep(-1); else if (a === 'next') lbStep(1); else if (a === 'in') lbZoom(LB.zoom + 1); else if (a === 'out') lbZoom(LB.zoom - 1);
  });
  zb.querySelector('img').addEventListener('load', lbFit);
  addEventListener('resize', () => { if (!zb.classList.contains('hidden')) lbFit(); });
  zb.querySelector('.lb-stage').addEventListener('click', () => { const t = Date.now(); if (t - lastTap < 300) { lbZoom(LB.zoom > 1 ? 1 : 2.5); lastTap = 0; } else lastTap = t; });
  zb.addEventListener('touchstart', e => { multi = e.touches.length > 1; lx = e.touches[0].clientX; ly = e.touches[0].clientY; }, { passive: true });
  zb.addEventListener('touchend', e => { if (lx == null || multi || LB.zoom > 1 || window.visualViewport?.scale > 1.05) { lx = null; return; }
    const dx = e.changedTouches[0].clientX - lx, dy = e.changedTouches[0].clientY - ly; lx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) lbStep(dx < 0 ? 1 : -1); else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 2) zb.classList.add('hidden'); }, { passive: true });
  window.addEventListener('popstate', () => { const m = location.hash.match(/^#\/r\/(.+)/); if (m) { if (!S.deck || S.deck.it.id !== decodeURIComponent(m[1])) openById(decodeURIComponent(m[1])); } else if (S.deck) closeDeck(false); });
  $('#btnRefresh').addEventListener('click', () => { if (S.tab === 'jobs') return Jobs.refresh(); S.ddl = null; sessionStorage.removeItem('rr_net'); RR.resetDown(); if (S.tab === 'concept') { LN.shuffle(); render(); freshConcepts(true); } sync(true); });
  if(showEdge && $('#edgeSearch')){ $('#edgeSearch').hidden=false; $('#edgeSearch').onclick=showEdge; }
  $('#btnSearch').addEventListener('click', () => openSearch());
  $('#btnSettings').addEventListener('click', () => { renderSettings(); $('#settingsSheet').classList.remove('hidden'); });
  $('#searchSheet').addEventListener('click', onSearchClick);
  $('#searchInput').addEventListener('input', e => { clearTimeout(searchTimer); const v = e.target.value; searchTimer = setTimeout(() => liveSearch(v), 450); });
  $('#shareSheet').addEventListener('click', onShareClick);
  $('#feed').addEventListener('click', e => { const m = e.target.closest('.sota .mini'); if (m) { const it = findItem(m.dataset.id); if (it) openDeck(it); } });
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); clearTimeout(searchTimer); const v = $('#searchInput').value; rememberSearch(v); S.interest = []; liveSearch(v, true); $('#searchInput').blur(); });
  $('#settingsSheet').addEventListener('click', onSettingsClick);
  $('#settingsSheet').addEventListener('change', e => {
    if (e.target.id === 'remember') { RR.settings.rememberKeys = e.target.checked; RR.saveSettings(); return toast(e.target.checked ? 'Keys remembered on this device' : 'Keys kept for this session only'); }
    const f = e.target.closest('[data-field]'); if (f) { RR.settings[f.dataset.field] = f.value.trim(); RR.saveSettings(); toast('Saved'); if (/^(oaKey|ieeeKey|s2Key|jinaKey)$/.test(f.dataset.field) && f.value.trim()) { RR.resetDown(); sync(true); } }
  });
  $('#settingsSheet').addEventListener('submit', e => { e.preventDefault(); const v = $('#interestInput').value.trim().toLowerCase(); if (!v) return; S.profile.terms[v] = (S.profile.terms[v] || 0) + 8; tokens(v).forEach(k => S.profile.terms[k] = (S.profile.terms[k] || 0) + 3); saveProfile(); renderSettings(); S.interest = []; sync(); });
  const bi = $('#btnInstall'); if (!installed() && !window.PaperInShotNative) bi.classList.remove('hidden');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; });
  bi.addEventListener('click', () => {
    if (!S.installEvt) return toast(/iphone|ipad/i.test(navigator.userAgent) ? 'Safari → Share → Add to Home Screen' : 'Open the browser menu ⋮ → Install app');
    S.installEvt.prompt(); S.installEvt.userChoice.finally(() => { S.installEvt = null; });
  });
  window.addEventListener('appinstalled', () => { bi.classList.add('hidden'); askDisk(); });
  $('#diskSheet').addEventListener('click', e => { const d = e.target.closest('[data-disk]'); if (d) return onDisk(d.dataset.disk); if (e.target.closest('[data-close]')) { localStorage.setItem('rr_disk_asked', '1'); e.currentTarget.classList.add('hidden'); toast('You can choose a folder any time in ⚙'); } });
  RR.disk.onchange = () => { const back = RR.disk.restoredProfile; if (back) { RR.disk.restoredProfile = null; mergeProfile(back); } const box = $('#storageBox'); if (box) box.outerHTML = storageHTML(); if (S.tab === 'saved' && !S.deck && !document.querySelector('.library')) render(); };
  RR.disk.onchange();
  PaperPDF.ready.then(()=>{if(S.tab==='saved'&&!S.deck)render();});
  RR.disk.ready.then(() => {
    if (installed()) askDisk();
    // Android Chrome forgets folder access when the app closes. Never ask for it here: papers are kept inside the app,
    // and the permission is only requested when the user taps "Copy to SD card" in settings.
  });
  window.PaperInShotRefresh = () => {
    if (document.visibilityState !== 'visible'||!navigator.onLine)return;
    if(!S.lastSync||Date.now()-S.lastSync>180000)sync(false,true);
  };
  let fitTimer; window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => LN.refit($('#feed')), 200); });
  let networkTimer;
  window.addEventListener('online', () => {
    clearTimeout(networkTimer);
    networkTimer=setTimeout(async()=>{
      sessionStorage.removeItem('rr_net');
      await (campusReady=RR.detectCampus().catch(()=>{}));
      window.PaperInShotRefresh();
      if(S.deck?.it.type==='paper')PaperPDF.visit(S.deck.it);
      freshConcepts(false);
    },1200);
  });
  window.addEventListener('offline', () => status('network unavailable · showing saved papers', 'off'));
  const fit = () => document.documentElement.style.setProperty('--head-h', $('.top').offsetHeight + 'px');
  window.addEventListener('resize', fit); if ('ResizeObserver' in window) new ResizeObserver(fit).observe($('.top')); fit();
  setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) sync(true, true); }, 15 * 6e4);
  // Concepts: remember which cards were read, and bring a fresh random set when the app is opened again.
  // Coming back from a video or source you tapped keeps your place.
  let seenTimer, leftAt = 0, viaLink = false;
  $('#feed').addEventListener('scroll', () => { if (S.tab !== 'concept') return; clearTimeout(seenTimer); seenTimer = setTimeout(() => { const f = $('#feed'); if (S.tab === 'concept' && !f.classList.contains('nosnap')) LN.markSeen(S.view[Math.round(f.scrollTop / (f.clientHeight || 1))]?.id); }, 250); }, { passive: true });
  document.addEventListener('click', e => { if (e.target.closest('a[target="_blank"]')) viaLink = true; }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { leftAt = Date.now(); return; }
    const back = leftAt && !viaLink && Date.now() - leftAt > 6e4; viaLink = false;
    if (back && S.tab === 'concept' && !S.deck) { LN.shuffle(); render(); freshConcepts(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.lastSync && Date.now() - S.lastSync > 10 * 6e4) sync(true, true); });
}

function guard() {
  console.info('%cPaperInShot © ' + OWNER.year + ' ' + OWNER.name + ' (@' + OWNER.gh + ') — all rights reserved. ' + OWNER.home, 'color:#ffcc66;font-weight:700');
  if (ALLOWED_HOSTS.includes(location.hostname)) return;
  const g = $('#copyGuard');
  g.innerHTML = `⚠️ This is an unauthorised copy of <b>PaperInShot</b> © ${OWNER.year} ${esc(OWNER.name)}. <a href="${OWNER.home}" rel="noopener">Open the original ↗</a>`;
  g.classList.remove('hidden');
}

async function init() {
  guard(); applyTheme(); renderChips(); wire(); Jobs.start();
  $('#feed').innerHTML = '<div class="loader"><div class="shimmer big"></div>Fetching today’s top-venue papers…</div>';
  const bundled = document.querySelector('#offlinePapers');
  if(bundled && S.tab==='foryou' && !location.hash){
    S.classics=JSON.parse(bundled.content.textContent);
    render();
  }
  const [seed, concepts, extras] = await Promise.all(['data/feed.json', 'data/concepts.json', 'data/conferences.json'].map(u => RR.json(u, {}, 4500).catch(() => ({ items: [] }))));
  if (bundled && !seed.items?.length) seed.items = JSON.parse(bundled.content.textContent);
  S.classics = seed.items.filter(x => x.type === 'paper'); S.seedIdeas = seed.items.filter(x => x.type === 'idea');
  S.concepts = concepts.items || [];
  S.extras = extras.items || [];
  LN.load(S.concepts).then(()=>{if(S.tab==='concept')render();}).catch(e=>console.warn('Concepts failed to load',e));
  if (RR.hasLLM()) S.ideas = RR.cache.get('ideas:' + new Date().toISOString().slice(0, 10), 24) || [];
  const m = location.hash.match(/^#\/r\/(.+)/);
  const tabHash = location.hash.match(/^#(jobs|deadline|sota|venue|concept)$/); if (tabHash) setTab(tabHash[1]);
  // Paint bundled and cached papers before initiating network requests.
  for (const d of FEED_DOMAINS) {
    const cached = RR.cachedDomainPapers(d);
    if (cached.length) S.byDomain[d] = cached;
  }
  if (!S.deck && ['foryou', 'paper'].includes(S.tab)) render();
  // Never block initial navigation or the service worker on remote APIs.
  sync().catch(e => { console.warn('Paper sync failed', e); refreshStatus(allPapers().length > 0); });
  if (m) openById(decodeURIComponent(m[1]));
  deadlineBanner();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {});
    let reloaded = !navigator.serviceWorker.controller; // No second load during initial installation.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && navigator.serviceWorker.controller) { reloaded = true; location.reload(); } });
  }
}
try{localStorage.removeItem('pis.reader');}catch{}
init();
})();
