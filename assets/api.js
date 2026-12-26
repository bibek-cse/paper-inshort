/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
 * Unauthorised copying, modification, redistribution or re-hosting of this file,
 * via any medium, is prohibited without prior written permission. See LICENSE.
 */
/* PaperInShot data layer. Everything is fetched live from free, CORS-enabled APIs — no server, no keys required:
   OpenAlex + Crossref (papers & venues) · Semantic Scholar (TL;DR, arXiv ids) · arXiv HTML via r.jina.ai (figures, text)
   · ccfddl/ccf-deadlines (deadlines + CORE ranks) · ipwho.is (optional campus-network detection).                      */
(() => {
'use strict';
const RR = window.RR = {};

// ------------------------------------------------------------------ settings (keys only persist if you opt in)
const SKEY = 'rr_settings_v3', SECRET = ['llmKey', 'oaKey', 'jinaKey', 's2Key', 'ieeeKey'];
RR.defaults = {
  theme: 'midnight', accent: '', hero: 'figure', quality: 'top', preprint: 0,
  campus: 'auto', campusMatch: 'IIT Patna|Indian Institute of Technology|National Knowledge Network|NKN|ERNET', ezproxy: '',
  llm: 'none', llmKey: '', llmModel: '', llmBase: 'https://openrouter.ai/api/v1', rememberKeys: false,
  oaKey: '', email: '', jinaKey: '', s2Key: '', ieeeKey: '', trending: 1,
};
const readJSON = (store, k) => { try { return JSON.parse(store.getItem(k)) || {}; } catch (e) { return {}; } };
RR.settings = Object.assign({}, RR.defaults, readJSON(localStorage, SKEY), readJSON(sessionStorage, SKEY));
RR.saveSettings = () => {
  const s = RR.settings, pub = { ...s }, sec = {};
  SECRET.forEach(k => { sec[k] = s[k]; if (!s.rememberKeys) delete pub[k]; });
  try { localStorage.setItem(SKEY, JSON.stringify(pub)); sessionStorage.setItem(SKEY, JSON.stringify(sec)); } catch (e) {}
};

// ------------------------------------------------------------------ LaTeX → readable text
/* Papers' titles, abstracts and captions often contain LaTeX ("1.76\times", "$\alpha=0.5$", "x^{2}", "\mathcal{L}_{cls}").
   This turns it into plain Unicode a non-LaTeX reader can follow: 1.76×, α = 0.5, x², ℒ_cls. */
const TEX_SYM = { times: '×', cdot: '·', pm: '±', mp: '∓', div: '÷', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', sim: '~', simeq: '≃', equiv: '≡',
  propto: '∝', infty: '∞', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', leftrightarrow: '↔', uparrow: '↑', downarrow: '↓', mapsto: '↦',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', forall: '∀', exists: '∃', partial: '∂', nabla: '∇', sum: 'Σ', prod: 'Π', int: '∫',
  ldots: '…', cdots: '⋯', dots: '…', circ: '∘', oplus: '⊕', otimes: '⊗', star: '⋆', ast: '∗', prime: '′', degree: '°', checkmark: '✓', dagger: '†', ddagger: '‡',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', ell: 'ℓ', hbar: 'ℏ',
  log: 'log', exp: 'exp', max: 'max', min: 'min', arg: 'arg', sin: 'sin', cos: 'cos', tanh: 'tanh', lim: 'lim', det: 'det', Pr: 'Pr', mathrm: '', '%': '%' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', T: 'ᵀ', '*': '*', '′': '′',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ', i: 'ᵢ', j: 'ⱼ', r: 'ᵣ', u: 'ᵤ', v: 'ᵥ' };
const SCRIPT = { L: 'ℒ', D: '𝒟', N: '𝒩', R: 'ℛ', F: 'ℱ', X: '𝒳', Y: '𝒴', Z: '𝒵', M: 'ℳ', G: '𝒢', H: 'ℋ', E: 'ℰ', B: 'ℬ', C: '𝒞', I: 'ℐ', O: '𝒪', P: '𝒫', S: '𝒮', T: '𝒯', U: '𝒰', W: '𝒲', A: '𝒜', K: '𝒦', Q: '𝒬', V: '𝒱' };
const BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', E: '𝔼', P: 'ℙ', I: '𝕀' };
const mapAll = (t, m) => [...t].every(c => m[c]) ? [...t].map(c => m[c]).join('') : null;
RR.tex = (str, keepEdges) => {
  let t = String(str || ''); if (!/[\\$^_{}~]/.test(t)) return t;
  const keep = []; t = t.replace(/\]\(https?:[^)\s]+\)|https?:\/\/[^\s)\]]+/g, m => { keep.push(m); return '\u0002' + (keep.length - 1) + '\u0002'; });   // never touch URLs
  for (let k = 0; k < 3; k++) t = t
    .replace(/\\(?:text|textrm|textnormal|mathrm|operatorname|textbf|textit|emph|mathbf|boldsymbol|bm|textsc|texttt|mathit|mathsf|underline|hat|bar|tilde|widehat|widetilde|overline|vec|dot)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\mathcal\s*\{([A-Z])\}/g, (_, c) => SCRIPT[c] || c).replace(/\\mathbb\s*\{([A-Z])\}/g, (_, c) => BB[c] || c)
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => (a.length > 2 ? '(' + a + ')' : a) + '/' + (b.length > 2 ? '(' + b + ')' : b))
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => '√' + (a.length > 1 ? '(' + a + ')' : a));
  t = t.replace(/([_^])\{([^{}]*)\}(?=[^{}]*\})/g, (_, c, v) => c + v);
  t = t.replace(/\\(?:cite[pt]?|citep|citet|ref|eqref|label|footnote|url)\s*\{[^{}]*\}/g, '').replace(/\\(left|right|big|Big|bigg|Bigg)(?![A-Za-z])\s*/g, '').replace(/\\\{/g, '\uE000').replace(/\\\}/g, '\uE001').replace(/\\([%&#_$])/g, '$1').replace(/\\[,;:!]|\\ /g, ' ').replace(/\\quad|\\qquad/g, '  ')
    .replace(/\\([A-Za-z]+)(?![A-Za-z])/g, (m, n) => n in TEX_SYM ? TEX_SYM[n] + (/^[a-z]{2,}$/.test(TEX_SYM[n]) ? ' ' : '') : '')
    .replace(/(?<![A-Za-z][A-Za-z])\^\{([^{}]{1,12})\}|(?<![A-Za-z][A-Za-z])\^([A-Za-z0-9+\-*′])/g, (m, a, b) => { const v = a ?? b; return (v.length <= 3 && mapAll(v, SUP)) || (v.length === 1 ? '^' + v : '^(' + v + ')'); })
    .replace(/(?<![A-Za-z][A-Za-z])_\{([^{}]{1,16})\}|(?<![A-Za-z0-9][A-Za-z0-9])_([A-Za-z0-9])(?![A-Za-z0-9])/g, (m, a, b) => { const v = a ?? b; return (v.length <= 3 && mapAll(v, SUB)) || '_' + v; })
    .replace(/\$\$?/g, '').replace(/[{}]/g, '').replace(/([.A-Za-z])~(?=[\dA-Z])/g, '$1 ').replace(/ {2,}/g, ' ')
    .replace(/\s*([ΣΠ∫])\s*/g, ' $1').replace(/([^\d\s])×\s*/g, '$1 × ').replace(/(\d)\s*×(?:\s+(?=\d))?/g, '$1×').replace(/\s+([,.;:%])/g, '$1');
  t = t.replace(/\uE000/g, '{').replace(/\uE001/g, '}').replace(/\u0002(\d+)\u0002/g, (_, i) => keep[+i]);
  return keepEdges ? t : t.trim();
};

/* Fix glued text from PDFs/HTML so it reads naturally:
   "work(Pinto et al., 2024)" → "work (Pinto et al., 2024)", "inputs.Left:" → "inputs. Left:", "(Li, 2023)shows" → "(Li, 2023) shows".
   URLs and markdown links are never touched. */
/* "[a](url "title")", "[a](<url>)" → "[a](url)" so every later step sees one simple link form */
RR.normLinks = str => String(str || '').replace(/\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, ']($1)');
RR.smooth = str => {
  let t = RR.normLinks(str); if (!t) return t;
  const keep = []; t = t.replace(/\[[^\]]{1,200}\]\(https?:[^)\s]+\)|https?:\/\/[^\s)\]]+/g, m => { keep.push(m); return '\u0004' + (keep.length - 1) + '\u0004'; });
  t = t.replace(/([A-Za-z])\((?=\u0004|[A-Z][A-Za-z'’\-]+(?:\s+et al\.?|,|\s+and\s|\s*&)[^()]{0,80}\d{4}[a-z]?[);])/g, '$1 (')     // space before citation brackets
       .replace(/(\d{4}[a-z]?\)|\u0004\d+\u0004\))(?=[A-Za-z])/g, '$1 ')                                                        // space after "(…, 2024)"
       .replace(/([a-z%\)\]’”])([.!?;:])(?=[A-Z][a-z])/g, '$1$2 ')                                                              // "inputs.Left" → "inputs. Left"
       .replace(/([a-z])(?=\((?:a|b|c|d|i|ii|iii)\)\s)/g, '$1 ')                                                                 // "shown(a) " → "shown (a) "
       .replace(/ {2,}/g, ' ');
  return t.replace(/\u0004(\d+)\u0004/g, (_, i) => keep[+i]);
};

// ------------------------------------------------------------------ safe helpers
RR.safeUrl = u => { if (!u || typeof u !== 'string') return ''; try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };

// ------------------------------------------------------------------ cache (localStorage, TTL, LRU-ish prune)
const CP = 'rrc:';
RR.cache = {
  get(k, maxAgeH = 6) {
    try { const o = JSON.parse(localStorage.getItem(CP + k)); if (o && Date.now() - o.t < maxAgeH * 36e5) return o.v; } catch (e) {}
    return undefined;
  },
  set(k, v) {
    const s = JSON.stringify({ t: Date.now(), v });
    for (let i = 0; i < 3; i++) { try { localStorage.setItem(CP + k, s); return; } catch (e) { RR.cache.prune(); } }
  },
  prune() {
    const ks = Object.keys(localStorage).filter(k => k.startsWith(CP))
      .map(k => { try { return [k, JSON.parse(localStorage.getItem(k)).t]; } catch (e) { return [k, 0]; } }).sort((a, b) => a[1] - b[1]);
    ks.slice(0, Math.ceil(ks.length / 3) + 1).forEach(([k]) => localStorage.removeItem(k));
  },
  clear() { Object.keys(localStorage).filter(k => k.startsWith(CP)).forEach(k => localStorage.removeItem(k)); },
};

// ------------------------------------------------------------------ fetch with timeout + in-flight de-duplication
const inflight = new Map();
/* Per-host circuit breaker: a host that rate-limits (429), blocks (403), errors (5xx) or fails CORS is skipped
   for a few minutes instead of being hit again by every domain. Survives reloads within the session. */
const DOWN_KEY = 'rr_down_v1';
const down = (() => { try { return JSON.parse(sessionStorage.getItem(DOWN_KEY)) || {}; } catch (e) { return {}; } })();
const hostOf = u => { try { return new URL(u, location.href).host; } catch (e) { return ''; } };
/* r.jina.ai reads pages for us. It can block ONE site (e.g. arxiv.org) while others still work, so it is tracked per target site. */
const downKeyOf = u => { const h = hostOf(u), m = h === 'r.jina.ai' && u.match(/^https:\/\/r\.jina\.ai\/(https?:\/\/[^/]+)/); return m ? 'r.jina.ai>' + hostOf(m[1]) : h === 'api.semanticscholar.org' && /\/recommendations\//.test(u) ? h + '>rec' : h; };
function markDown(host, mins) {
  if (!host || host === location.host) return;
  down[host] = Date.now() + mins * 6e4;
  try { sessionStorage.setItem(DOWN_KEY, JSON.stringify(down)); } catch (e) {}
}
RR.hostDown = u => (down[downKeyOf(u)] || 0) > Date.now();
RR.resetDown = () => { Object.keys(down).forEach(k => delete down[k]); RR.netFail = false; RR.oaLimited = false; try { sessionStorage.removeItem(DOWN_KEY); } catch (e) {} };
let unloading = false;   // requests cancelled by a reload/navigation must not count as source failures
addEventListener('pagehide', () => { unloading = true; }); addEventListener('beforeunload', () => { unloading = true; });
RR.netOk = false;   // a third-party request succeeded
RR.netFail = false; // a third-party request failed or was skipped
RR.fromCache = false;
RR.oaLimited = false; // OpenAlex daily free budget used up (add a free key in ⚙) // papers were served from the fresh (<1 h) local cache
async function fetchT(url, opts = {}, ms = 20000) {
  const host = hostOf(url), dk = downKeyOf(url);
  if (RR.hostDown(url)) { RR.netFail = true; throw new Error('skipped (temporarily unavailable): ' + host); }
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) {
      if (r.status === 429 && host === 'api.openalex.org') RR.oaLimited = true;
      if (r.status === 429) markDown(dk, Math.min(15, Math.max(2, (+r.headers.get('retry-after') || 0) / 60 || 5)));
      else if (r.status === 403 || r.status >= 500) markDown(dk, 5);
      throw new Error(r.status + ' ' + url);
    }
    if (host !== location.host) RR.netOk = true;
    return r;
  } catch (e) {
    if (unloading) throw e;
    if (e.name === 'TypeError' && navigator.onLine) markDown(dk, 5);   // network/CORS failure (timeouts and offline are not counted)
    if (host !== location.host) RR.netFail = true;
    throw e;
  } finally { clearTimeout(t); }
}
function once(key, fn) { if (inflight.has(key)) return inflight.get(key); const p = fn().finally(() => inflight.delete(key)); inflight.set(key, p); return p; }
const s2Opts = (u, o) => (/api\.semanticscholar\.org/.test(u) && RR.settings.s2Key && !o.headers) ? { ...o, headers: { 'x-api-key': RR.settings.s2Key } } : o;
RR.json = (u, o = {}, ms) => {
  o = s2Opts(u, o);
  return o.method ? fetchT(u, o, ms).then(r => r.json()) : once('j' + u, () => fetchT(u, o, ms).then(r => r.json()));
};
RR.text = (u, o = {}, ms) => once('t' + u, () => fetchT(u, o, ms).then(r => r.text()));

// ------------------------------------------------------------------ venue classification
RR.classifyVenue = (name = '') => {
  for (const v of window.RR_VENUES) {
    if (v.re.test(name) && !(v.not && v.not.test(name))) {
      let short = v.short;
      if (v.tier === 'IEEE' || v.short === 'ACM Trans') { const m = window.RR_TRANS_SHORT.find(([re]) => re.test(name)); if (m) short = m[1]; }
      return { tier: v.tier, short };
    }
  }
  return { tier: null, short: '' };
};
RR.tierOfShort = name => {   // for curated tables that use short names (CVPR, TIFS, ...)
  const v = window.RR_VENUES.find(v => v.short.toLowerCase() === String(name).toLowerCase());
  if (v) return v.tier;
  if (/^(T[A-Z]{2,5}|IEEE )/.test(name) || window.RR_TRANS_SHORT.some(([, s]) => s === name)) return 'IEEE';
  return /^(IJCV|Pattern Recognition|TMLR)$/i.test(name) ? 'Q1' : /arxiv/i.test(name) ? 'Pre' : 'B';
};
RR.allowedTiers = () => ({
  astar: ['A*'], top: ['A*', 'A', 'IEEE', 'ACM', 'Q1'],
  topB: ['A*', 'A', 'IEEE', 'ACM', 'Q1', 'B', 'Soc', 'J'], all: null,
}[RR.settings.quality]);

// ------------------------------------------------------------------ domains
RR.DOMAINS = {
  deepfake:     { label: 'Deepfake',        glyph: '🎭', grad: ['#ff5a5f', '#6a1b9a'], q: 'deepfake OR "face forgery" OR "face manipulation detection" OR "AI-generated image detection" OR "synthetic image detection"', kw: /deepfake|face forgery|face swap|face manipulation|ai-generated|synthetic image|generated image|forgery detection/i },
  face:         { label: 'Face',            glyph: '◉',  grad: ['#ff9966', '#c2185b'], q: '"face recognition" OR "face anti-spoofing" OR "face verification" OR "face presentation attack"', kw: /face (recognition|verification|anti-spoofing|presentation)|facial recognition/i },
  voice:        { label: 'Voice / Audio',   glyph: '〰', grad: ['#00b4db', '#0b3d91'], q: '"speech deepfake" OR "audio deepfake" OR "voice cloning" OR "speaker verification" OR "spoofing countermeasure"', kw: /speech deepfake|audio deepfake|voice (cloning|conversion|spoof)|speaker verification|anti-spoofing|spoof(ing)? (detection|countermeasure)|synthetic speech/i },
  signature:    { label: 'Signature',       glyph: '✍',  grad: ['#f7971e', '#8e4a00'], q: '"signature verification" OR "handwritten signature" OR "signature forgery" OR "writer identification"', kw: /signature (verification|forgery)|handwritten signature|writer (identification|verification)/i },
  watermark:    { label: 'Watermarking',    glyph: '◈',  grad: ['#43cea2', '#185a9d'], q: 'watermarking OR "image watermark" OR "audio watermark" OR steganography OR "content provenance"', kw: /watermark|steganograph|provenance|data hiding/i },
  forensics:    { label: 'Forensics',       glyph: '⌕',  grad: ['#8e2de2', '#2b1055'], q: '"image forensics" OR "forgery localization" OR "manipulation detection" OR "tampering localization" OR "copy-move"', kw: /forensic|forgery locali|tamper|manipulation (detection|locali)|copy-move|splicing/i },
  biometrics:   { label: 'Biometric Sec',   glyph: '⬡',  grad: ['#e53935', '#3b0a0a'], q: '"presentation attack detection" OR "biometric template protection" OR "morphing attack" OR "biometric security" OR "iris recognition" OR "fingerprint"', kw: /biometric|presentation attack|morphing attack|iris|fingerprint|palmprint|gait recognition/i },
  document:     { label: 'Document / ICDAR', glyph: '▤', grad: ['#b06ab3', '#4568dc'], q: '"document image" OR "tampered text" OR "document forgery" OR "handwriting recognition" OR "scene text"', kw: /document (image|forgery|analysis|understanding)|tampered text|handwrit|scene text|\bocr\b/i },
  architecture: { label: 'DL Architecture', glyph: '⧉',  grad: ['#11998e', '#1b3a2f'], q: '"vision transformer" OR mamba OR "state space model" OR "diffusion transformer" OR "mixture of experts"', kw: /transformer|mamba|state space|mixture of experts|backbone|foundation model/i },
  cv:           { label: 'Computer Vision', glyph: '◎',  grad: ['#5b86e5', '#1a1f4f'], q: '"vision-language model" OR "object detection" OR "semantic segmentation" OR "foundation model"', kw: /vision-language|object detection|segmentation|visual|image/i },
};
RR.guessDomain = t => {
  for (const [k, d] of Object.entries(RR.DOMAINS)) if (k !== 'cv' && d.kw.test(t || '')) return k;
  return 'cv';
};

// ------------------------------------------------------------------ campus / institutional network
// Uses ipwho.is once per session to read your network's organisation name. Turn off in ⚙ (campus: off/on).
RR.campus = { on: false, org: '' };
RR.detectCampus = async () => {
  const s = RR.settings;
  if (s.campus === 'on') return (RR.campus = { on: true, org: 'manual' });
  if (s.campus === 'off') return (RR.campus = { on: false, org: '' });
  const c = sessionStorage.getItem('rr_net');
  if (c) { try { return (RR.campus = JSON.parse(c)); } catch (e) {} }
  try {
    const j = await RR.json('https://ipwho.is/?fields=success,connection', {}, 6000);
    const org = [j.connection?.org, j.connection?.isp].filter(Boolean).join(' · ');
    const re = new RegExp(s.campusMatch || RR.defaults.campusMatch, 'i');
    RR.campus = { on: re.test(org), org };
  } catch (e) { RR.campus = { on: false, org: '' }; }
  sessionStorage.setItem('rr_net', JSON.stringify(RR.campus));
  return RR.campus;
};
RR.readUrl = p => {   // best "read full text" link for the current network
  const base = RR.safeUrl(p.doi ? 'https://doi.org/' + p.doi : p.url);
  if (!base) return '';
  if (!RR.campus.on && RR.settings.ezproxy && !RR.isOpen(p)) return RR.safeUrl(RR.settings.ezproxy + encodeURIComponent(base)) || base;
  return base;
};

// ------------------------------------------------------------------ OpenAlex
const OA = 'https://api.openalex.org';
function oaParams(extra) {
  const p = new URLSearchParams(extra);
  if (RR.settings.oaKey) p.set('api_key', RR.settings.oaKey);
  if (RR.settings.email) p.set('mailto', RR.settings.email);
  return p.toString();
}
function rebuildAbstract(inv) {
  if (!inv) return ''; const a = [];
  for (const [w, ps] of Object.entries(inv)) ps.forEach(p => { a[p] = w; });
  return a.join(' ').replace(/\s+/g, ' ').trim();
}
const ARX = /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i;
function arxivFrom(w) {
  for (const l of [w.primary_location, ...(w.locations || []), w.best_oa_location].filter(Boolean)) {
    const m = (l.landing_page_url || l.pdf_url || '').match(ARX); if (m) return m[1];
  }
  const d = (w.doi || '').match(/10\.48550\/arxiv\.(\d{4}\.\d{4,5})/i); return d ? d[1] : '';
}
const titleKey = t => (t || '').toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]/g, '').slice(0, 70);
RR.normalizeWork = (w, domain) => {
  let venue = w.primary_location?.source?.display_name || '', cls = RR.classifyVenue(venue);
  if (!cls.tier || cls.tier === 'Pre') {
    for (const l of w.locations || []) {
      const c = RR.classifyVenue(l.source?.display_name || '');
      if (c.tier && c.tier !== 'Pre') { cls = c; venue = l.source.display_name; break; }
    }
  }
  const auth = (w.authorships || []).map(a => a.author?.display_name).filter(Boolean);
  const abstract = RR.smooth(RR.tex(rebuildAbstract(w.abstract_inverted_index))), title = RR.tex((w.display_name || '').replace(/<[^>]+>/g, ''));
  const insts = [...new Set((w.authorships || []).flatMap(a => (a.institutions || []).map(i => i.display_name)).filter(Boolean))];
  return {
    id: 'oa:' + w.id.split('/').pop(), type: 'paper', src: 'OpenAlex',
    domain: domain || RR.guessDomain(title + ' ' + abstract), title, abstract,
    date: w.publication_date, year: (w.publication_date || '').slice(0, 4),
    authors: auth.slice(0, 4).join(', ') + (auth.length > 4 ? ' et al.' : ''), firstAuthor: (auth[0] || '').split(' ').pop(), nAuthors: auth.length, insts,
    venue, tier: cls.tier, venueShort: cls.short, cites: w.cited_by_count || 0,
    doi: (w.doi || '').replace('https://doi.org/', ''), url: w.doi || w.primary_location?.landing_page_url || w.id,
    publisherPdf: RR.safeUrl(w.primary_location?.pdf_url || ''), landing: RR.safeUrl(w.primary_location?.landing_page_url || ''),
    pdf: w.best_oa_location?.pdf_url || '', oa: !!w.open_access?.is_oa, arxiv: arxivFrom(w), related: (w.related_works || []).slice(0, 15).map(x => x.split('/').pop()),
  };
};
const TODAY = () => new Date().toISOString().slice(0, 10);
RR.fixDate = p => { if (p.date && p.date > TODAY()) { p.upcoming = true; p.date = ''; } return p; };   // proceedings dated in the future → "to appear"
/* Where the paper actually lives (instead of a generic Scholar link) */
RR.sourceOf = p => {
  const doi = (p.doi || '').toLowerCase(), u = (p.url || '').toLowerCase();
  const D = [[/^10\.1109\//, 'IEEE Xplore'], [/^10\.1145\//, 'ACM Digital Library'], [/^10\.1007\//, 'Springer'], [/^10\.1016\//, 'ScienceDirect'],
    [/^10\.48550\//, 'arXiv'], [/^10\.21437\//, 'ISCA Archive'], [/^10\.1609\//, 'AAAI Proceedings'], [/^10\.24963\//, 'IJCAI Proceedings'], [/^10\.18653\//, 'ACL Anthology'],
    [/^10\.3390\//, 'MDPI'], [/^10\.1049\//, 'IET Digital Library'], [/^10\.52202\//, 'NeurIPS Proceedings']];
  for (const [re, label] of D) if (re.test(doi)) return { label, url: 'https://doi.org/' + p.doi };
  if (/thecvf\.com/.test(u)) return { label: 'CVF Open Access', url: p.url };
  if (/openreview\.net/.test(u)) return { label: 'OpenReview', url: p.url };
  if (/proceedings\.mlr\.press/.test(u)) return { label: 'PMLR', url: p.url };
  if (/neurips\.cc|nips\.cc/.test(u)) return { label: 'NeurIPS Proceedings', url: p.url };
  if (p.doi) return { label: 'Publisher (DOI)', url: 'https://doi.org/' + p.doi };
  if (p.arxiv) return { label: 'arXiv', url: 'https://arxiv.org/abs/' + p.arxiv };
  try { return { label: new URL(p.url).hostname.replace(/^www\./, ''), url: p.url }; } catch (e) { return { label: 'Source', url: p.url }; }
};
RR.searchWorks = async ({ query, months = 24, page = 1, perPage = 100, sort = 'publication_date:desc' }) => {
  const from = new Date(Date.now() - months * 30.4 * 864e5).toISOString().slice(0, 10);
  // Title/abstract search (not full text) + core venues + no future-dated records = far less noise per call.
  // Keyless OpenAlex allows only ~$0.10/day per IP (≈100 searches), so every call has to count.
  const curated = RR.settings.quality !== 'all' && !RR.settings.preprint;
  const filter = [`has_abstract:true`, `from_publication_date:${from}`, `to_publication_date:${TODAY()}`];
  if (curated) filter.push('primary_location.source.is_core:true');
  const params = { sort, 'per-page': perPage, page,
    select: 'id,doi,display_name,publication_date,authorships,abstract_inverted_index,primary_location,locations,best_oa_location,cited_by_count,open_access,related_works' };
  if (sort.startsWith('relevance')) params.search = query;   // relevance sort needs the search parameter
  else filter.push('title_and_abstract.search:' + query.replace(/,/g, ' '));
  params.filter = filter.join(',');
  const j = await RR.json(`${OA}/works?${oaParams(params)}`, {}, 20000);
  return j.results || [];
};

// ------------------------------------------------------------------ Crossref (newest IEEE / ACM publications, incl. Early Access)
const XR_MEMBERS = { ieee: 263, acm: 320 };
const stripTags = s => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/^\s*(abstract)\s*/i, '').trim();
let xrChain = Promise.resolve();   // Crossref's keyless pool allows one request at a time, so calls queue up
const xrQueued = fn => { const r = xrChain.then(fn, fn); xrChain = r.catch(() => {}); return r; };
RR.crossref = async (query, domain, { months = 8, rows = 100 } = {}) => {
  const from = new Date(Date.now() - months * 30.4 * 864e5).toISOString().slice(0, 10);
  const p = new URLSearchParams({
    'query.bibliographic': query.replace(/"|\bOR\b/g, ' ').replace(/\s+/g, ' '), rows, sort: 'relevance',
    filter: `from-pub-date:${from},until-pub-date:${TODAY()},type:journal-article,type:proceedings-article`,
    select: 'DOI,title,author,container-title,published,abstract,is-referenced-by-count,URL,link',
  });
  if (RR.settings.email) p.set('mailto', RR.settings.email);
  const j = await xrQueued(() => RR.json('https://api.crossref.org/works?' + p, {}, 15000));
  const kw = RR.DOMAINS[domain]?.kw;
  return (j.message?.items || []).map(it => {
    const title = RR.tex(stripTags((it.title || [])[0])), abstract = RR.smooth(RR.tex(stripTags(it.abstract)));
    const venue = (it['container-title'] || [])[0] || '', cls = RR.classifyVenue(venue);
    const dp = it.published?.['date-parts']?.[0] || [];
    const auth = (it.author || []).map(a => [a.given, a.family].filter(Boolean).join(' '));
    const insts = [...new Set((it.author || []).flatMap(a => (a.affiliation || []).map(f => f.name)).filter(Boolean))];
    return {
      id: 'doi:' + it.DOI, type: 'paper', src: 'Crossref', domain: domain || RR.guessDomain(title + ' ' + abstract),
      title, abstract, date: dp.length ? `${dp[0]}-${String(dp[1] || 1).padStart(2, '0')}-${String(dp[2] || 1).padStart(2, '0')}` : '', year: String(dp[0] || ''),
      authors: auth.slice(0, 4).join(', ') + (auth.length > 4 ? ' et al.' : ''), firstAuthor: (it.author?.[0]?.family || ''), nAuthors: auth.length, insts,
      venue, tier: cls.tier, venueShort: cls.short, cites: it['is-referenced-by-count'] || 0,
      doi: it.DOI, url: 'https://doi.org/' + it.DOI,
      publisherPdf: RR.safeUrl(it.link?.find(l=>l['content-type']==='application/pdf' && l['intended-application']!=='text-mining')?.URL || ''), pdf: '', oa: false, arxiv: '', fresh: true,
    };
  }).filter(x => x.title && (!kw || kw.test(x.title + ' ' + x.abstract)));
};

// Independent fallback catalogs. Each is optional; CORS/rate limits may vary by provider.
const fallbackPaper = (x, source, domain) => {
  const title = RR.tex(x.title || ''), abstract = RR.tex(x.abstract || '');
  const venue = x.venue || '', cls = RR.classifyVenue(venue);
  const doi = (x.doi || '').replace(/^https?:\/\/doi.org\//i, '');
  return RR.fixDate({ id: doi ? 'doi:' + doi : source.toLowerCase().replace(/\W/g, '') + ':' + x.id,
    type: 'paper', src: source, domain: domain || RR.guessDomain(title + ' ' + abstract),
    title, abstract, date: x.date || '', year: (x.date || '').slice(0, 4),
    authors: x.authors || '', firstAuthor: '', nAuthors: 0, insts: [],
    venue, tier: cls.tier, venueShort: cls.short, cites: x.cites || 0,
    doi, url: doi ? 'https://doi.org/' + doi : x.url || '', pdf: x.pdf || '',
    oa: !!x.pdf, arxiv: '', fresh: true });
};
RR.semanticSearch = async (q, domain) => {
  const url = 'https://api.semanticscholar.org/graph/v1/paper/search?' + new URLSearchParams({
    query: q.split(/\s+OR\s+/i).map(t => t.replace(/"/g, '').trim()).slice(0, 3).join(' | ').slice(0, 180),   // S2 supports | for OR
    limit: 50, fields: 'title,abstract,venue,publicationDate,year,authors,externalIds,openAccessPdf,citationCount,url'
  });
  const j = await RR.json(url, {}, 12000);
  return (j.data || []).map(w => fallbackPaper({
    id: w.paperId, title: w.title, abstract: w.abstract, venue: w.venue,
    date: w.publicationDate || String(w.year || ''), authors: (w.authors || []).map(a => a.name).join(', '),
    doi: w.externalIds?.DOI, pdf: w.openAccessPdf?.url, url: w.url, cites: w.citationCount
  }, 'Semantic Scholar', domain));
};
RR.europePmcSearch = async (q, domain) => {
  const term = q.replace(/"[^"]*"|\bOR\b/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 7).join(' OR ');
  const url = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + new URLSearchParams({
    query: '(' + term + ') AND FIRST_PDATE:[2020-01-01 TO *]', format: 'json', pageSize: 60, sort: 'FIRST_PDATE_D desc'
  });
  const j = await RR.json(url, {}, 12000);
  return (j.resultList?.result || []).map(w => fallbackPaper({
    id: w.id, title: w.title, abstract: w.abstractText, venue: w.journalTitle,
    date: w.firstPublicationDate || '', authors: w.authorString,
    doi: w.doi, url: w.doi ? 'https://doi.org/' + w.doi : 'https://europepmc.org/article/' + w.source + '/' + w.id
  }, 'Europe PMC', domain));
};
// ------------------------------------------------------------------ more free sources + live source health
RR.srcStats = {};
RR.track = (id, p) => Promise.resolve(p).then(v => {
  const st = RR.srcStats[id] || (RR.srcStats[id] = { n: 0, fails: 0 });
  st.ok = true; st.n += (v || []).length; st.at = Date.now(); return v || [];
}, e => {
  const st = RR.srcStats[id] || (RR.srcStats[id] = { n: 0, fails: 0 });
  st.fails++; st.at = Date.now(); if (st.ok === undefined) st.ok = false;
  const m = String((e && e.message) || e);
  st.err = /skipped/.test(m) ? 'paused after errors' : /^\d{3}/.test(m) ? 'HTTP ' + m.slice(0, 3) : /abort/i.test(m) ? 'timed out' : 'blocked (CORS/network)';
  return [];
});
const phrases = q => q.split(/\s+OR\s+/i).map(t => t.replace(/"/g, '').trim()).filter(Boolean);
const authorLine = a => a.slice(0, 4).join(', ') + (a.length > 4 ? ' et al.' : '');
const lastName = a => String(a[0] || '').split(' ').pop();


/* IEEE Xplore Metadata API: abstracts for IEEE Transactions + conferences (free key from developer.ieee.org) */
RR.ieeeSearch = async (q, domain) => {
  const key = RR.settings.ieeeKey; if (!key) return [];
  const qp = new URLSearchParams({ apikey: key, querytext: '(' + phrases(q).map(t => '"' + t + '"').join(' OR ') + ')',
    max_records: 50, sort_field: 'publication_year', sort_order: 'desc', start_year: new Date().getFullYear() - 1 });
  const j = await RR.json('https://ieeexploreapi.ieee.org/api/v1/search/articles?' + qp, {}, 15000);
  return (j.articles || []).map(a => {
    const d = new Date(String(a.publication_date || '').replace(/^\d+\s*-\s*/, ''));
    const authors = (a.authors?.authors || []).map(x => x.full_name).filter(Boolean);
    const p = fallbackPaper({ id: a.article_number, title: a.title, abstract: a.abstract, venue: a.publication_title,
      date: isNaN(d) ? (a.publication_year ? a.publication_year + '-01-01' : '') : d.toISOString().slice(0, 10),
      authors: authorLine(authors), doi: a.doi, url: a.html_url,
      pdf: a.access_type === 'OPEN_ACCESS' ? a.pdf_url : '', cites: a.citing_paper_count }, 'IEEE Xplore', domain);
    return Object.assign(p, { nAuthors: authors.length, firstAuthor: lastName(authors) });
  });
};

/* Hugging Face Daily Papers: community-upvoted AI papers, one call per refresh, sorted into your areas */
RR.hfTrending = async () => {
  if (!+RR.settings.trending) return [];
  const c = RR.cache.get('hf:trend:v1', 3); if (c) return c;
  let list = [];
  try { list = await RR.json('https://huggingface.co/api/daily_papers?limit=100', {}, 15000); } catch (e) { RR.track('hf', Promise.reject(e)); return []; }
  const out = [];
  for (const it of list) {
    const pp = it.paper || it, text = (pp.title || '') + ' ' + (pp.summary || '');
    const domain = Object.keys(RR.DOMAINS).find(k => k !== 'cv' && RR.DOMAINS[k].kw.test(text));
    if (!domain || !pp.id) continue;   // keep only papers in your research areas
    const authors = (pp.authors || []).map(a => a.name).filter(Boolean);
    const p = fallbackPaper({ id: pp.id, title: pp.title, abstract: pp.summary, venue: 'arXiv', date: String(pp.publishedAt || it.publishedAt || '').slice(0, 10),
      authors: authorLine(authors), url: 'https://huggingface.co/papers/' + pp.id, pdf: 'https://arxiv.org/pdf/' + pp.id }, 'Hugging Face', domain);
    out.push(Object.assign(p, { id: 'hf:' + pp.id, arxiv: pp.id, upvotes: pp.upvotes || 0, trending: true, nAuthors: authors.length, firstAuthor: lastName(authors) }));
  }
  out.sort((a, b) => b.upvotes - a.upvotes);
  const top = out.slice(0, 15);
  RR.track('hf', Promise.resolve(top));
  if (list.length) RR.cache.set('hf:trend:v1', top);
  return top;
};
/* Web search (Jina s.jina.ai, free key): finds papers on publisher/proceedings sites that the catalogues
   haven't indexed yet. Google Scholar has no API and blocks automated access, so it is offered as a link instead. */
const WEB_SITES = ['openaccess.thecvf.com', 'isca-archive.org', 'ieeexplore.ieee.org', 'dl.acm.org', 'openreview.net'];
const CVF = { CVPR: 'Computer Vision and Pattern Recognition', ICCV: 'International Conference on Computer Vision', WACV: 'Winter Conference on Applications of Computer Vision' };
function webPaper(r, domain) {
  const url = RR.safeUrl(r.url || ''); if (!url) return null;
  let title = String(r.title || '').trim(), venue = '', year = '', m;
  if ((m = url.match(/thecvf\.com\/content\/(?:[a-z_]*\/)?(CVPR|ICCV|WACV)_?(\d{4})\/(?:html|papers)\/([^/]+?)_(?:CVPR|ICCV|WACV)_\d{4}_paper/i))) {
    if (/workshop|_W\//i.test(url)) return null;
    venue = CVF[m[1].toUpperCase()]; year = m[2];
    if (/open access repository/i.test(title) || !title) title = m[3].split('_').slice(1).join(' ');   // "Kim_Robust_Image_..." → title
  } else if ((m = url.match(/isca-archive\.org\/interspeech_(\d{4})\//i))) {
    venue = 'Interspeech'; year = m[1]; title = title.replace(/^ISCA Archive\s*[-–|:]\s*/i, '');
  } else if (/ieeexplore\.ieee\.org\/document\//.test(url)) {
    const parts = title.split(/\s+\|\s+/); title = parts[0];
    if (!/journals?/i.test(parts.slice(1).join(' '))) return null;   // only IEEE journals/Transactions (conference names are not given)
    venue = 'IEEE Transactions';
  } else if (/dl\.acm\.org\/doi\//.test(url)) {
    const parts = title.split(/\s+\|\s+/); title = parts[0]; venue = parts[1] || '';
  } else if (/openreview\.net\/forum/.test(url)) {
    title = title.replace(/\s*\|\s*OpenReview\s*$/i, ''); venue = 'OpenReview';
  } else return null;
  title = title.replace(/\s+/g, ' ').trim(); if (title.length < 12) return null;
  const doi = (url.match(/dl\.acm\.org\/doi\/(?:abs\/|full\/|pdf\/)?(10\.\d{4,}\/[^?#]+)/i) || [])[1] || '';
  const p = fallbackPaper({ id: url.replace(/^https?:\/\//, ''), title, abstract: String(r.description || '').trim(), venue, doi, url }, 'Web search', domain);
  if (venue === 'IEEE Transactions') Object.assign(p, { tier: 'IEEE', venueShort: 'IEEE Trans' });
  if (venue === 'OpenReview') Object.assign(p, { tier: 'Pre', venueShort: 'OpenReview' });
  if (year) p.year = year;
  p.web = true;
  return p;
}
RR.webSearch = async (q, domain) => {
  const key = RR.settings.jinaKey; if (!key) return [];
  const ck = 'web:v1:' + q.toLowerCase(), c = RR.cache.get(ck, 12); if (c) return c;   // ≤ 2 searches per topic per day
  const query = phrases(q).slice(0, 3).map(t => '"' + t + '"').join(' OR ');
  const url = 'https://s.jina.ai/' + encodeURIComponent(query) + '?' + WEB_SITES.map(s => 'site=' + s).join('&');
  const j = await RR.json(url, { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', 'X-Respond-With': 'no-content' } }, 25000);
  const kw = RR.DOMAINS[domain]?.kw;
  const out = (j.data || []).map(r => webPaper(r, domain)).filter(p => p && (!kw || kw.test(p.title + ' ' + p.abstract)));
  RR.cache.set(ck, out);
  return out;
};
RR.googleScholarUrl = query => 'https://scholar.google.com/scholar?' + new URLSearchParams({q: query});
/* Collect papers for one query: OpenAlex (+ Crossref IEEE/ACM). On a campus network, more pages and paywalled
   papers without abstracts are included, because you can open them directly. */
async function collect(q, domain, months = 24) {
  const allowed = RR.allowedTiers(), campus = RR.campus.on, seen = new Set(), top = [], pre = [];
  const byKey = new Map();
  const add = p => {
    RR.fixDate(p);
    const k = titleKey(p.title); if (!p.title) return;
    if (seen.has(k)) {   // same paper from another source: fill in what the first copy lacked
      const o = byKey.get(k);
      if (o) for (const f of ['abstract', 'insts', 'pdf', 'publisherPdf', 'landing', 'arxiv', 'related', 'nAuthors']) if ((!o[f] || (Array.isArray(o[f]) && !o[f].length)) && p[f]) o[f] = p[f];
      if (o && p.cites > (o.cites || 0)) o.cites = p.cites;
      return;
    }
    seen.add(k); byKey.set(k, p);
    if (!p.abstract && !campus && !p.venue) return;
    if (p.tier === 'Pre') pre.push(p);
    else if (!allowed || allowed.includes(p.tier)) top.push(p);
  };
  // 1) Crossref is the primary source: free, no key, no daily cap. Optional keyed sources run alongside it.
  const T = RR.track;
  const side = Promise.all([
    RR.settings.ieeeKey ? T('ieee', RR.ieeeSearch(q, domain)) : [],
    RR.settings.s2Key ? T('s2', RR.semanticSearch(q, domain)) : [],
    RR.settings.jinaKey ? T('web', RR.webSearch(q, domain)) : [],
  ]);
  (await T('crossref', RR.crossref(q, domain))).forEach(add);
  // 2) OpenAlex adds abstracts, institutions and older top papers. Keyless OpenAlex allows ~100 searches a day,
  //    so each topic uses it at most every 6 h (or whenever Crossref came back thin, or with your own key).
  const oaKey = 'oa-at:' + q.toLowerCase(), oaDue = RR.settings.oaKey || top.length < 15 || !RR.cache.get(oaKey, 6);
  if (oaDue) {
    const maxPages = campus ? 2 : 1;
    for (let page = 1; page <= maxPages; page++) {
      let raw;
      try { raw = await RR.searchWorks({ query: q, months, page }); RR.cache.set(oaKey, 1); }
      catch (e) { break; }
      raw.forEach(w => add(RR.fixDate(RR.normalizeWork(w, domain))));
      if (top.length >= 120 || raw.length < 100) break;
    }
  }
  (await side).flat().forEach(add);
  // 3) Europe PMC when coverage is still thin.
  if (top.length < 8) (await T('epmc', RR.europePmcSearch(q, domain))).forEach(add);
  if (top.length < 5) {   // thin recent window → add the most-cited top-venue papers
    try { (await RR.searchWorks({ query: q, months: 60, sort: 'cited_by_count:desc' })).forEach(w => { const p = RR.normalizeWork(w, domain); if (p.tier !== 'Pre') add(p); }); } catch (e) {}
  }
  top.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return RR.mixPreprints(top, pre);
}
RR.mixPreprints = (top, pre) => {
  const share = RR.settings.preprint / 100;
  if (!share || !pre.length) return top;
  const every = Math.max(1, Math.round((1 - share) / share)), out = []; let j = 0;
  top.forEach((p, i) => { out.push(p); if ((i + 1) % every === 0 && j < pre.length) out.push(pre[j++]); });
  if (!top.length) out.push(...pre.slice(0, 5));
  return out;
};
const ck = k => `t3:${k}:${RR.settings.quality}:${RR.settings.preprint}:${RR.campus.on ? 'c' : 'o'}`;
RR.cachedDomainPapers = domain => RR.cache.get(ck('dom:' + domain), 24 * 30) || [];
RR.domainPapers = async (domain, { force = false } = {}) => {
  const key = ck('dom:' + domain);
  if (!force) { const c = RR.cache.get(key, 1); if (c?.length) { RR.fromCache = true; return c; } }
  const old = RR.cache.get(key, 24 * 30) || [];
  let out = [];
  try { out = await collect(RR.DOMAINS[domain]?.q || domain, domain); }
  catch (e) { if (!old.length) throw e; }
  if (!out.length && old.length) return old;
  const merged = [], seen = new Set();
  for (const p of [...out, ...old]) {
    const id = p.doi || p.id || titleKey(p.title);
    if (!id || seen.has(id)) continue;
    seen.add(id); merged.push(p);
    if (merged.length >= 250) break;
  }
  if (merged.length) RR.cache.set(key, merged);   // never cache an empty result: retry next time
  return merged;
};
/* Fast search-as-you-type: one OpenAlex call, relevance-ranked, top venues first. */
const SEL_FULL = 'id,doi,display_name,publication_date,authorships,abstract_inverted_index,primary_location,locations,best_oa_location,cited_by_count,open_access,related_works';
RR.quickSearch = async q => {
  q = q.trim(); const key = 'qs:' + q.toLowerCase(); const c = RR.cache.get(key, 3); if (c) return c;
  const j = await RR.json(`${OA}/works?${oaParams({ search: q, filter: 'has_abstract:true,from_publication_date:2017-01-01', 'per-page': 30, select: SEL_FULL })}`, {}, 15000);
  const seen = new Set(), out = (j.results || []).map(w => RR.fixDate(RR.normalizeWork(w))).filter(p => { const k = titleKey(p.title); if (!p.title || seen.has(k)) return false; seen.add(k); return true; });
  const allowed = RR.allowedTiers(), rank = p => p.tier && p.tier !== 'Pre' && (!allowed || allowed.includes(p.tier)) ? 2 : p.tier === 'Pre' ? 1 : 0;
  const res = out.map((p, i) => ({ p, i })).sort((a, b) => rank(b.p) - rank(a.p) || a.i - b.i).map(x => x.p).slice(0, 20);
  RR.cache.set(key, res); return res;
};
/* Rebuild a paper from its id (for shared links / search results not in the feed). */
// Locally reviewed, licensed visual excerpts. Never treat a preview as a saved PDF.
const visualDOIs=new Set(['10.1145/3767308.3836542']);
const bareDoi=v=>String(v||'').trim().toLowerCase().replace(/^(?:doi:|https?:\/\/(?:dx\.)?doi\.org\/)/,'');
RR.hasVisuals=p=>visualDOIs.has(bareDoi(p.doi));
async function reviewed(doi){
  if(!visualDOIs.has(doi))return null;
  const record=await RR.json('./data/acm/'+doi.split('/')[1]+'.json',{},5000).catch(()=>null);
  return record?.doi===doi?record:null;
}
RR.fetchById = async id => {
  if(id.startsWith('doi:')){
    const local=await reviewed(bareDoi(id));
    if(local){const {visuals,...paper}=local;return {...paper,id,abstract:''};}
  }
  try {
    if (id.startsWith('oa:')) return RR.fixDate(RR.normalizeWork(await RR.json(`${OA}/works/${encodeURIComponent(id.slice(3))}?${oaParams({ select: SEL_FULL })}`)));
    if (id.startsWith('doi:')) return RR.fixDate(RR.normalizeWork(await RR.json(`${OA}/works/doi:${encodeURIComponent(id.slice(4))}?${oaParams({ select: SEL_FULL })}`)));
    if (id.startsWith('s2:')) {
      const r = await RR.json(`https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(id.slice(3))}?fields=title,abstract,venue,year,publicationDate,authors,externalIds,citationCount,openAccessPdf`);
      const cls = RR.classifyVenue(r.venue || ''), auth = (r.authors || []).map(a => a.name);
      return { id, type: 'paper', src: 'Semantic Scholar', title: RR.tex(r.title), abstract: RR.tex(r.abstract || ''), date: r.publicationDate || '', year: String(r.year || ''),
        authors: auth.slice(0, 4).join(', ') + (auth.length > 4 ? ' et al.' : ''), firstAuthor: (auth[0] || '').split(' ').pop(), nAuthors: auth.length,
        venue: r.venue || '', tier: cls.tier, venueShort: cls.short, cites: r.citationCount || 0, doi: r.externalIds?.DOI || '', arxiv: r.externalIds?.ArXiv || '',
        url: r.externalIds?.DOI ? 'https://doi.org/' + r.externalIds.DOI : 'https://www.semanticscholar.org/paper/' + id.slice(3), pdf: RR.safeUrl(r.openAccessPdf?.url || ''), domain: RR.guessDomain(r.title + ' ' + (r.abstract || '')) };
    }
  } catch (e) {}
  return null;
};
RR.queryPapers = async query => {
  const key = ck('q:' + query.toLowerCase()); const c = RR.cache.get(key, 6); if (c) return c;
  const out = await collect(query, null, 36); RR.cache.set(key, out); return out;
};

// ------------------------------------------------------------------ related / similar papers (live)
const SEL = 'id,doi,display_name,publication_date,authorships,abstract_inverted_index,primary_location,locations,best_oa_location,cited_by_count,open_access,related_works';
RR.related = async (p, s2id) => {
  const key = 'rel:' + p.id; const c = RR.cache.get(key, 24); if (c) return c;
  let works = [];
  // 1) OpenAlex "related works" of this paper
  if (p.related?.length) {
    try { works = (await RR.json(`${OA}/works?${oaParams({ filter: 'openalex:' + p.related.join('|'), 'per-page': 25, select: SEL })}`)).results || []; }
    catch (e) { const r = await Promise.allSettled(p.related.slice(0, 6).map(id => RR.json(`${OA}/works/${id}?${oaParams({ select: SEL })}`))); works = r.filter(x => x.status === 'fulfilled').map(x => x.value); }
  }
  let out = works.map(w => RR.fixDate(RR.normalizeWork(w)));
  // 2) Semantic Scholar recommendations (works for Crossref-only papers too)
  if (out.length < 4 && s2id) {
    try {
      const j = await RR.json(`https://api.semanticscholar.org/recommendations/v1/papers/forpaper/${encodeURIComponent(s2id)}?limit=10&fields=title,year,venue,externalIds,abstract,publicationDate,authors,citationCount,url`, {}, 15000);
      out = out.concat((j.recommendedPapers || []).map(r => {
        const cls = RR.classifyVenue(r.venue || ''), au = (r.authors || []).map(a => a.name);
        return RR.fixDate({ id: 's2:' + r.paperId, type: 'paper', src: 'Semantic Scholar', title: RR.tex(r.title), abstract: RR.tex(r.abstract || ''), date: r.publicationDate || '', year: String(r.year || ''),
          authors: au.slice(0, 4).join(', ') + (au.length > 4 ? ' et al.' : ''), firstAuthor: (au[0] || '').split(' ').pop(), nAuthors: au.length,
          venue: r.venue || '', tier: cls.tier, venueShort: cls.short, cites: r.citationCount || 0, doi: r.externalIds?.DOI || '', arxiv: r.externalIds?.ArXiv || '',
          url: r.externalIds?.DOI ? 'https://doi.org/' + r.externalIds.DOI : r.url, pdf: '', oa: false, domain: RR.guessDomain(r.title + ' ' + (r.abstract || '')) });
      }));
    } catch (e) {}
  }
  // 3) Fallback: OpenAlex search with the title's key words
  if (out.length < 4) {
    const q = p.title.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 7).join(' ');
    try { out = out.concat((await RR.searchWorks({ query: q, months: 48, sort: 'relevance_score:desc', perPage: 15 })).map(w => RR.fixDate(RR.normalizeWork(w)))); } catch (e) {}
  }
  const seen = new Set([titleKey(p.title)]);
  out = out.filter(x => { const k = titleKey(x.title); if (!x.title || seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (RR_TIER_RANK[b.tier] || 0) - (RR_TIER_RANK[a.tier] || 0) || (b.date || b.year || '').localeCompare(a.date || a.year || '')).slice(0, 8);
  RR.cache.set(key, out); return out;
};

// ------------------------------------------------------------------ Semantic Scholar (TL;DR + arXiv id)
const isMiss = e => /^(400|404|410|422)\b/.test(e?.message || '');   // "doesn't exist", as opposed to busy / blocked / timed out
RR.readState = new Map();   // paper id → 'busy' when the full text could not be reached just now (worth retrying)
RR.s2 = p => once('s2' + p.id, async () => {
  const key = 's2c:' + p.id; const c = RR.cache.get(key, 24 * 14); if (c !== undefined) return c;
  const f = 'fields=title,externalIds,tldr,openAccessPdf,abstract', S2 = 'https://api.semanticscholar.org/graph/v1/paper/';
  let r = null, busy = false;
  try {
    if (p.arxiv) r = await RR.json(`${S2}ARXIV:${p.arxiv}?${f}`, {}, 12000);
    else if (p.doi) r = await RR.json(`${S2}DOI:${encodeURIComponent(p.doi)}?${f}`, {}, 12000);
  } catch (e) { busy = !isMiss(e); }
  if (!r) { try { r = (await RR.json(`${S2}search/match?query=${encodeURIComponent(p.title)}&${f}`, {}, 12000)).data?.[0] || null; busy = false; } catch (e) { busy = !isMiss(e); } }
  if(r&&/^10\.1145\//.test(bareDoi(p.doi))&&
      (r.externalIds?.DOI ? bareDoi(r.externalIds.DOI)!==bareDoi(p.doi) :
      !p.title||titleKey(r.title)!==titleKey(p.title)))r=null;
  const out = r ? { doi:r.externalIds?.DOI||'', tldr: RR.tex(r.tldr?.text || ''), arxiv: r.externalIds?.ArXiv || '', pdf: RR.safeUrl(r.openAccessPdf?.url || ''), s2id: r.paperId || '', abstract: RR.smooth(RR.tex(r.abstract || '')) } : null;
  if (out || !busy) RR.cache.set(key, out); else RR.readState.set(p.id, 'busy');
  return out;
});
/* Backup lookup (Hugging Face paper search): the arXiv id + abstract of a paper with exactly the same title. */
RR.hfPaper = p => once('hf' + p.id, async () => {
  const key = 'hfp1:' + p.id, c = RR.cache.get(key, 24 * 7); if (c !== undefined) return c;
  const want = titleKey(p.title); if (want.length < 15) return null;
  const list = await RR.json('https://huggingface.co/api/papers/search?limit=5&q=' + encodeURIComponent(p.title.slice(0, 200)), {}, 12000);
  const m = (Array.isArray(list) ? list : []).map(x => x?.paper).find(x => x && /^\d{4}\.\d{4,5}$/.test(x.id) && titleKey(x.title) === want);
  const out = m ? { arxiv: m.id, abstract: RR.smooth(RR.tex(m.summary || '')) } : null;
  RR.cache.set(key, out); return out;
});
// Check all open locations, including repositories behind a publisher-first record.
RR.openLocations=async p=>{
  const doi=bareDoi(p.doi);
  if(!/^10\.1145\/\d+\.\d+$/.test(doi))return [];
  const result=await RR.json(OA+'/works/https://doi.org/'+doi+'?'+oaParams({select:'doi,locations'}),{},6500);
  if(bareDoi(result?.doi)!==doi)return [];
  return (result.locations||[]).filter(l=>l.is_oa===true).flatMap(l=>{
    const id=arxivFrom({locations:[l]});
    return [l.pdf_url,id&&'https://arxiv.org/pdf/'+id].filter(Boolean);
  });
};
RR.ensureArxiv = async p => {
  if (p.arxiv) return p.arxiv;
  const s = await RR.s2(p).catch(() => null); if (s?.arxiv) return p.arxiv = s.arxiv;
  const h = await RR.hfPaper(p).catch(() => null); if (h?.arxiv) { RR.readState.delete(p.id); p.arxiv = h.arxiv; }
  return p.arxiv || '';
};
/* Many Crossref records have no abstract: look it up in Semantic Scholar, OpenAlex, then Europe PMC when the paper is opened. */
RR.findAbstract = async p => {
  if (p.abstract) return p.abstract;
  const key = 'abs1:' + p.id; let a = RR.cache.get(key, 24 * 30) || '';
  const tries = [async () => (await RR.s2(p))?.abstract, async () => (await RR.hfPaper(p))?.abstract];
  if (p.doi) tries.push(
    async () => rebuildAbstract((await RR.json(`${OA}/works/https://doi.org/${p.doi}?${oaParams({ select: 'id,abstract_inverted_index' })}`, {}, 12000)).abstract_inverted_index),
    async () => stripTags((await RR.json(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(p.doi)}%22&resultType=core&format=json`, {}, 12000)).resultList?.result?.[0]?.abstractText));
  for (const t of tries) { if (a) break; try { a = RR.smooth(RR.tex((await t()) || '')); } catch (e) {} }
  if (a.length > 80) { p.abstract = a; RR.cache.set(key, a); }
  return p.abstract || '';
};

// ------------------------------------------------------------------ arXiv HTML → figures (with sub-figures) + method text
/* Page reader queue. Feed thumbnails are read one at a time; the paper you just opened (RR.focus) has its own lane, so it never waits behind them. */
RR.focus = null;
const Q = { items: [], bg: 0, fg: 0 };
function pump() {
  const run = (it, lane, gap) => { Q[lane]++; it.fn().then(it.ok, it.no).finally(() => setTimeout(() => { Q[lane]--; pump(); }, gap)); };
  const take = i => Q.items.splice(i, 1)[0], f = RR.focus ? Q.items.findIndex(x => x.pid === RR.focus) : -1;
  if (f >= 0 && Q.fg < 1) run(take(f), 'fg', 300);
  // while a paper is open, thumbnails pause: the free reader's small per-minute allowance goes to the open paper
  if (!RR.focus && Q.items.length && Q.bg < 1) run(take(0), 'bg', 1500);
}
RR.setFocus = id => { RR.focus = id || null; pump(); };
const queued = (fn, pid) => new Promise((ok, no) => { Q.items.push({ fn, pid, ok, no }); pump(); });
/* The figure that explains the method. Its kind says how sure we are, so a card never calls a plain picture an "architecture". */
const FIG_ARCH = /\b(architectures?|pipelines?|frameworks?|work-?flows?|network structure|block diagram|flow ?chart|state machine|schematic)\b/i;
const FIG_OVER = /\b(overview|overall|illustration of (?:our|the proposed)|training (?:phase|procedure|process|stage)|steps of|our (?:\w+ )?(?:method|approach|model|system)|proposed (?:\w+ )?(?:method|approach|model|module|system|network)|(?:model|network) (?:design|structure))\b/i;
const FIG_DATA = /\b(ablation|qualitative|quantitative|roc|curves?|compar(?:ison|isons|ing|ed)|results?|accuracy|visuali[sz]ations?|visuali[sz]ed?|examples?|samples?|distributions?|histograms?|t-?sne|umap|confusion|failure|sensitivity|trade-?offs?|(?:impact|effect|influence) of|performance|speed-?ups?|versus|vs|heat ?maps?|attention maps?|baseline architecture)\b/i;
// A caption that opens like this reports results, even if it also names an architecture ("Ablation on the network architecture").
const FIG_REPORT = /^\W*(?:\([a-z]\)\s*)?(?:(?:the|our|an?|some|more|additional|further|detailed|overall)\s+)*(?:ablation|qualitative|quantitative|roc|comparisons?|results?|accuracy|performance|confusion|t-?sne|umap|failure|effects?|impact|influence|sensitivity)\b/i;
RR.mainFigure = figs => {
  const L = (figs || []).filter(f => f && (f.src || f.srcs?.length || f.box)); if (!L.length) return null;
  const rate = f => { const c = f.caption || '', head = c.slice(0, 140), r = FIG_REPORT.test(c), a = !r && FIG_ARCH.test(c), o = !r && FIG_OVER.test(c);
    return { f, a, o, s: (a ? 12 : o ? 8 : 0) + ((a || o) && /\b(?:our|proposed)\b/i.test(head) ? 3 : 0) - (FIG_DATA.test(head) ? (a ? 7 : 9) : 0) - f.n * .35 }; };
  const best = L.map(rate).filter(x => (x.a || x.o) && x.s > 0).sort((x, y) => y.s - x.s)[0];
  if (best) { best.f.kind = best.a ? 'Architecture' : 'Overview'; return best.f; }
  const plain = L.filter(f => f.n <= 4 && !FIG_DATA.test((f.caption || '').slice(0, 140))).sort((x, y) => x.n - y.n)[0];
  if (plain) plain.kind = 'Original figure';
  return plain || null;
};
/* Method diagrams found ahead of time for every paper in the feed (scripts/diagrams.py, refreshed by GitHub Actions).
   The file holds links to the pictures on the paper's own page, never copies. */
let ready = new Map();
const bare = d => String(d || '').toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '');
RR.diagrams = RR.json('data/diagrams.json', {}, 8000).then(d => {
  for (const [id, e] of Object.entries(d?.items || {})) {
    if (!e?.s?.length || !e.s.every(u => /^https:\/\//.test(u))) continue;
    ready.set(id, e); if (e.d) ready.set('doi:' + bare(e.d), e); if (e.a) ready.set('arxiv-' + e.a, e);
  }
}).catch(() => {});
RR.diagram = p => {
  if (p?.type !== 'paper') return null;
  const e = ready.get(p.id) || p.doi && ready.get('doi:' + bare(p.doi)) || p.arxiv && ready.get('arxiv-' + p.arxiv); if (!e) return null;
  if (e.a && !p.arxiv) p.arxiv = e.a;             // the open copy of the same paper
  return { n: e.n, src: e.s[0], srcs: e.s, caption: e.c || '', kind: e.k || undefined };
};
const pickArch = figs => RR.mainFigure(figs) || figs[0] || null;
/* Free to read for everyone: arXiv copies, OpenAlex open access, and publishers whose whole library is open (ACM since January 2026). */
RR.isOpen = p => !!(p.oa || p.oaCopy || p.arxiv || /^arxiv[-:]/.test(p.id || '') || /^10\.(?:1145|21437|18653|24963|1609|3390|3389|1371|48550)\//.test(p.doi || ''));
function contextFor(text, n) {
  const paras = text.split(/\n{2,}/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 120 && !/^!\[|^[*_\s]*(figure|fig\.|table)\s*\d/i.test(s));
  const ref = new RegExp(`(Fig(ure|\\.)?\\s*~?${n})(?!\\d)`, 'i');
  let hits = paras.filter(p => ref.test(p)).slice(0, 3);
  if (hits.length < 2) {
    const i = paras.findIndex(p => /^(#+\s*)?\d*\.?\s*(method|methodology|proposed|approach|framework|our method)/i.test(p));
    if (i >= 0) hits = hits.concat(paras.slice(i, i + 2));
  }
  return [...new Set(hits)].slice(0, 3).map(p => RR.mdCut(p.replace(/^#+\s*/, ''), 520));
}
// Markdown from r.jina.ai: images are absolute; sub-figure images precede one "Figure N:" caption.
function parseMarkdown(md) {
  const toks = []; let m;
  const img = /!\[[^\]]*\]\((https?:\/\/(?:arxiv\.org\/html|ar5iv\.labs\.arxiv\.org\/html)\/[^)\s]+\.(?:png|jpe?g|gif|svg|webp))\)/gi;
  const cap = /(?:^|\n)\s*(?:\*\*)?(?:Figure|Fig\.)\s*(\d+)\s*[:.|](?:\*\*)?\s*([^\n]{10,700})/gi;
  while ((m = img.exec(md))) toks.push({ i: m.index, img: m[1] });
  while ((m = cap.exec(md))) toks.push({ i: m.index, n: +m[1], cap: m[2] });
  toks.sort((a, b) => a.i - b.i);
  const figs = []; let pend = [];
  for (const t of toks) {
    if (t.img) { pend.push(t.img); continue; }
    if (pend.length && !figs.some(f => f.n === t.n)) figs.push({ n: t.n, src: pend[0], srcs: pend.slice(0, 6), caption: t.cap.replace(/\*+/g, '').trim() });
    pend = [];
  }
  return figs;
}
/* <math> carries the same formula several times (symbols, words, LaTeX). Keep only its LaTeX, or the page text reads "xw=(V,A)x^{w}=(V,A)". */
function mathSource(root) {
  // arXiv prints a displayed equation as a table row with several pieces and its number: put the pieces back together
  if (window.BookMath) root.querySelectorAll('table.ltx_equation, table.ltx_equationgroup, table.ltx_eqn_table').forEach(tb => {
    if (tb.parentElement?.closest('table.ltx_equation, table.ltx_equationgroup')) return;
    const eqs = [];
    tb.querySelectorAll('tr').forEach(tr => {
      const tex = [...tr.querySelectorAll('math')].map(m => (m.getAttribute('alttext') || '').replace(/^\\displaystyle\s*/, '')).join(' ').trim(), no = (tr.querySelector('.ltx_tag_equation, .ltx_tag_equationgroup')?.textContent.match(/[\w.]+/) || [])[0] || '';
      if (!tex) return;
      const last = eqs[eqs.length - 1];
      if (last && /^(?:[=+\-<>]|\\(?:leq?|geq?|approx|quad|times|cdot))/.test(tex)) { last.tex += ' ' + tex; last.no = last.no || no; } else eqs.push({ tex, no });
    });
    if (eqs.length) tb.replaceWith((root.ownerDocument || root).createTextNode(eqs.map(e => ' $$' + e.tex + (e.no ? '\\tag{' + e.no + '}' : '') + '$$ ').join('')));
  });
  root.querySelectorAll('math').forEach(m => {
    const tex = m.getAttribute('alttext') || m.querySelector('annotation[encoding="application/x-tex"]')?.textContent, d = m.getAttribute('display') === 'block' ? '$$' : '$';
    m.replaceWith(root.ownerDocument ? root.ownerDocument.createTextNode(!tex ? m.textContent : window.BookMath ? d + tex.trim() + d : tex) : root.createTextNode(!tex ? m.textContent : window.BookMath ? d + tex.trim() + d : tex));
  });
}
RR.mathSource = mathSource;
function mdText(el, base) {   // element text with its links preserved as [text](absolute-url)
  const c = el.cloneNode(true);
  c.querySelectorAll('a[href]').forEach(a => { let u = ''; try { u = new URL(a.getAttribute('href'), base).href; } catch (e) {} const tx = a.textContent.replace(/\s+/g, ' ').trim();
    a.replaceWith(c.ownerDocument.createTextNode(u && tx && /^https?:/.test(u) ? `[${tx}](${u})` : tx)); });
  mathSource(c);
  return c.textContent.replace(/\s+/g, ' ').trim();
}
/* arXiv pages name images either "x1.png" or "2505.04616v1/x1.png" (already with the paper folder): never add the folder twice. */
RR.fixFigUrls = str => String(str).replace(/(arxiv\.org\/html\/)\d{4}\.\d{4,5}(?:v\d+)?\/(?=\d{4}\.\d{4,5}(?:v\d+)?\/)/g, '$1');
function parseHTML(html, id, root) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const ver = (html.match(new RegExp(id.replace('.', '\\.') + '(v\\d+)')) || [])[1] || '';
  const base = root || `https://arxiv.org/html/${id}${ver}/`, figs = [];
  doc.querySelectorAll('figure.ltx_figure').forEach(fg => {
    if (fg.parentElement?.closest('figure.ltx_figure')) return;
    const imgs = [...fg.querySelectorAll('img:not(figcaption img)')].map(i => RR.safeUrl(RR.fixFigUrls(new URL(i.getAttribute('src') || '', base).href))).filter(Boolean);
    const cap = fg.querySelector(':scope > figcaption') || fg.querySelector('figcaption');
    if (!imgs.length || !cap) return;
    const t = mdText(cap, base), n = +(t.match(/(?:Figure|Fig\.)\s*(\d+)/i) || [])[1];
    if (!n || figs.some(f => f.n === n)) return;
    figs.push({ n, src: imgs[0], srcs: imgs.slice(0, 6), caption: t.replace(/^(Figure|Fig\.)\s*\d+\s*[:.]?\s*/i, '') });
  });
  const text = [...doc.querySelectorAll('.ltx_para, h2, h3')].map(e => (e.tagName[0] === 'H' ? '# ' + mdText(e, base) : mdText(e, base))).join('\n\n');
  return { figs, text };
}
// ---- tables, algorithms, conclusion, limitations from the full text
const cellClean = c => (RR.texPlain || RR.tex)(c.replace(/\*\*|__/g, '')).replace(/\s+/g, ' ').trim().slice(0, 42);
function parseTablesMd(md) {
  const tabs = [], capRe = /(?:^|\n)\s*(?:\*\*)?Table\s*(\d+)\s*[:.|](?:\*\*)?\s*([^\n]{5,400})/gi; let m;
  while ((m = capRe.exec(md)) && tabs.length < 12) {
    const n = +m[1]; if (tabs.some(t => t.n === n)) continue;
    const win = md.slice(Math.max(0, m.index - 2500), m.index + 3000), after = md.slice(m.index, m.index + 3000);
    const block = (after.match(/\n(\|[^\n]+\|\n){2,}/) || win.match(/\n(\|[^\n]+\|\n){2,}/) || [])[0];
    if (!block) continue;
    const rows = block.trim().split('\n').filter(r => !/^\|\s*:?-{2,}/.test(r)).map(r => r.replace(/^\||\|$/g, '').split('|').map(cellClean))
      .filter(r => r.some(Boolean)).slice(0, 12).map(r => r.slice(0, 8));
    if (rows.length >= 2) tabs.push({ n, caption: m[2].replace(/\*+/g, '').trim(), rows });
  }
  return tabs;
}
function parseAlgosMd(md) {
  const out = [], re = /(?:^|\n)\s*(?:\*\*)?Algorithm\s*(\d+)\s*(?:\*\*)?\s*[:.]?\s*([^\n]{3,160})\n([\s\S]{20,2200}?)(?=\n\s*\n\s*\n|\n#|\n\s*(?:\*\*)?(?:Figure|Table|Algorithm)\s*\d)/gi; let m;
  while ((m = re.exec(md)) && out.length < 4) {
    if (out.some(a => a.n === +m[1])) continue;
    const lines = m[3].split('\n').map(l => RR.tex(l.replace(/\*\*/g, '')).replace(/\s+/g, ' ').trim()).filter(l => l.length > 1).slice(0, 16);
    if (lines.length >= 2) out.push({ n: +m[1], caption: m[2].replace(/\*+/g, '').trim(), lines });
  }
  return out;
}
function section(md, re) {
  const m = md.match(new RegExp('#+\\s*\\d*\\.?\\s*(' + re + ')[^\\n]*\\n([\\s\\S]{80,2500}?)(?=\\n#|$)', 'i'));
  return m ? m[2].replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim() : '';
}
function extras(text, html) {
  let tables = [], algos = [];
  if (html) {
    const doc = new DOMParser().parseFromString(text, 'text/html'); mathSource(doc);
    doc.querySelectorAll('figure.ltx_table').forEach(fg => {
      const cap = fg.querySelector('figcaption')?.textContent.replace(/\s+/g, ' ').trim() || '', n = +(cap.match(/Table\s*(\d+)/i) || [])[1], tb = fg.querySelector('table');
      if (!n || !tb || tables.length >= 12) return;
      const rows = [...tb.querySelectorAll('tr')].slice(0, 12).map(tr => [...tr.children].slice(0, 8).map(td => cellClean(td.textContent)));
      if (rows.length >= 2) tables.push({ n, caption: cap.replace(/^Table\s*\d+\s*[:.]?\s*/i, ''), rows });
    });
    doc.querySelectorAll('figure.ltx_float_algorithm').forEach(fg => {
      const cap = fg.querySelector('figcaption')?.textContent.replace(/\s+/g, ' ').trim() || '', n = +(cap.match(/Algorithm\s*(\d+)/i) || [])[1];
      const lines = [...fg.querySelectorAll('.ltx_listingline')].map(l => RR.tex(l.textContent.replace(/\s+/g, ' '))).filter(Boolean).slice(0, 16);
      if (n && lines.length >= 2 && algos.length < 4) algos.push({ n, caption: cap.replace(/^Algorithm\s*\d+\s*/i, ''), lines });
    });
    text = [...doc.querySelectorAll('.ltx_para, h2, h3')].map(e => (e.tagName[0] === 'H' ? '# ' : '') + e.textContent).join('\n\n');
  } else { tables = parseTablesMd(text); algos = parseAlgosMd(text); }
  const conclusion = section(text, 'Conclusions?|Concluding Remarks|Discussion and Conclusions?|Summary and Conclusions?');
  let limitations = section(text, 'Limitations?|Limitations and Future Work|Broader Impact and Limitations');
  if (!limitations) { const P = protect(text.replace(/\s+/g, ' ')); limitations = P.back((P.s.match(/[^.]*\b(limitation|fails? to|future work|does not (handle|generalize)|struggles? with)\b[^.]*\./gi) || []).slice(0, 3).join(' ')); }
  const trim = (s, n) => RR.mdCut(s, n);
  return { tables, algos, conclusion: trim(conclusion, 700), limitations: trim(limitations, 600) };
}
/* Markdown links like "[Pinto et al., 2024](https://arxiv.org/html/…#bib.bib11)" are kept (the UI turns them into
   hyperlinks), so every cut / sentence split must never break inside one. */
const MDLINK = /\[[^\]]{1,200}\]\(https?:[^)\s]+\)/g;
RR.mdCut = (s, n) => {
  s = String(s || ''); if (s.length <= n) return s;
  if (window.BookMath) { const c = BookMath.cut(s, n); if (c != null) return c; }   // never leave half a formula behind
  let cut = n; for (const m of s.matchAll(MDLINK)) { if (m.index < cut && m.index + m[0].length > cut) { cut = m.index + m[0].length; break; } }
  return s.slice(0, cut).replace(/\s+\S*$/, '') + '…';
};
const protect = s => { const keep = []; return { s: s.replace(MDLINK, m => { keep.push(m); return '\u0001' + (keep.length - 1) + '\u0001'; }), back: t => t.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]) }; };
RR.mdPlain = s => RR.smooth(window.BookMath ? BookMath.flat(s) : String(s || '')).replace(/(\w)\(\[/g, '$1 ([').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|\$/g, '');
const RES_RE = /(result|qualitative|visuali[sz]ation|comparison with|compared with|performance|ablation|heat ?map|localization result|detection result|examples of|samples)/i;
// ------------------------------------------------------------------ full-text sections (intro, related work, contributions, problem, findings)
const SEC_RE = /^(abstract|introduction|related works?|literature review|background( and related work)?|prior works?|preliminar(?:y|ies)|problem (?:formulation|definition|statement|setting)|methods?|methodology|proposed (?:method|approach|framework)|approach|our approach|framework|experiments?|experimental (?:setup|results|evaluation)|results?(?: and (?:discussion|analysis))?|evaluation|ablation stud(?:y|ies)|discussion|limitations?(?: and future work)?|conclusions?(?: and future work)?|future work)\b/i;
RR.sectionize = text => {
  const t = String(text || '').replace(/^([^\n|#!][^\n]{2,90})\n(?:=+|-{3,})[ \t]*$/gm, '# $1');   // setext → ATX headings
  const secs = []; let cur = { num: '', title: '', body: [] };
  for (const ln of t.split('\n')) {
    const atx = ln.match(/^\s*#{1,6}\s+(.+)$/), bare = ln.trim();
    const cand = atx ? atx[1] : (bare.length < 70 && /^[\dIVX]+(?:\.\d+)*\.?\s+[A-Z]/.test(bare) || SEC_RE.test(bare)) && bare.split(/\s+/).length <= 7 && !/[.:,]$/.test(bare) ? bare : null;
    if (cand) {
      const c = cand.replace(/[*_]/g, '').trim(), m = c.match(/^([\dIVX]+(?:\.\d+)*)\.?\s+(.*)$/);
      if (!atx && !SEC_RE.test(m ? m[2] : c)) { cur.body.push(ln); continue; }
      secs.push(cur); cur = { num: m ? m[1] : '', title: m ? m[2] : c, body: [] };
    } else cur.body.push(ln);
  }
  secs.push(cur);
  return secs.map(x => ({ num: x.num, title: x.title, body: x.body.join('\n').trim() })).filter(x => x.title || x.body.length > 200);
};
const gather = (secs, re) => {   // a section plus its numbered sub-sections (2 → 2.1, 2.2 …)
  const i = secs.findIndex(x => re.test(x.title)); if (i < 0) return '';
  const top = secs[i].num.split('.')[0]; let body = secs[i].body;
  for (let j = i + 1; j < secs.length; j++) { if (top && secs[j].num.startsWith(top + '.')) body += '\n\n' + secs[j].body; else if (top || secs[j].num) break; else break; }
  return body;
};
const sentsP = t => { const P = protect(String(t || '').replace(/\s+/g, ' ')); return P.s.replace(/\b(et al|e\.g|i\.e|vs|Fig|Eq|Sec|Tab)\.\s/g, '$1\u0003 ').split(/(?<=[.!?])\s+(?=[A-Z0-9(\["“])/).map(x => P.back(x.replace(/\u0003/g, '.')).trim()).filter(x => x.length > 30 && !/^!\[|^\|/.test(x)); };
RR.paperSections = text => {
  const secs = RR.sectionize(text);
  const intro = gather(secs, /^introduction/i), related = gather(secs, /related|literature|prior work|background/i);
  const probSec = gather(secs, /problem|preliminar/i), exp = gather(secs, /experiment|results?|evaluation/i);
  // contributions: the bullet list after "our contributions …", else "we propose/introduce…" sentences
  let contrib = [];
  const ci = intro.search(/contribution/i);
  if (ci >= 0) {
    const tail = intro.slice(ci, ci + 2500);
    contrib = tail.split('\n').filter(l => /^\s*(?:[-*•]|\(?(?:\d+|[ivx]+)[).])\s+/i.test(l)).map(l => l.replace(/^\s*(?:[-*•]|\(?(?:\d+|[ivx]+)[).])\s+/i, '').replace(/\*\*/g, '').trim()).filter(l => l.length > 25).slice(0, 5);
    if (contrib.length < 2) contrib = sentsP(tail).filter(x => /\b(we|our)\b/i.test(x) && /(propose|introduce|present|design|develop|show|demonstrat|achiev|release|construct|build|conduct)/i.test(x)).slice(0, 4);
  }
  if (contrib.length < 2) contrib = sentsP(intro).filter(x => /\bwe (propose|introduce|present|design|develop|release|construct)\b/i.test(x)).slice(0, 4);
  // problem statement
  const prob = (probSec ? sentsP(probSec).slice(0, 3) : []).concat(sentsP(intro).filter(x => /\b(however|challeng|limitation|remain|lack|fail|struggl|vulnerab|unclear|unexplored|problem|cannot|difficult)/i.test(x)).slice(0, 3)).slice(0, 4);
  // literature review: one card per related-work paragraph (theme + gist, citations stay as links)
  const lit = related.split(/\n{2,}/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 120 && !/^!\[|^\||^(Figure|Fig\.|Table|Algorithm)\s*\d/i.test(x)).slice(0, 6).map(par => {
    const th = par.match(/^\*\*([^*]{3,70})\*\*\.?\s*/) || par.match(/^([A-Z][A-Za-z0-9 ,\-/&()]{3,60})\.\s+(?=[A-Z])/);
    const rest = th ? par.slice(th[0].length) : par, ss = sentsP(rest);
    return { theme: th ? th[1].trim() : '', text: RR.mdCut(ss.slice(0, 2).join(' '), 300), refs: (par.match(/\]\(https?:[^)]*#bib/g) || []).length };
  }).filter(x => x.text);
  const findings = sentsP(exp).filter(x => /(\d+(\.\d+)?\s?%|outperform|surpass|state-of-the-art|improv|achiev|significantly|best)/i.test(x)).slice(0, 5).map(x => RR.mdCut(x, 280));
  return { intro: '', problem: prob.map(x => RR.mdCut(x, 260)), contrib: contrib.map(x => RR.mdCut(x, 260)), lit, findings };
};
/* No arXiv HTML? Read the open-access PDF as text (sections only — PDFs don't give us figure images). */
RR.paperText = p => once('txt' + p.id, async () => {
  const key = (window.BookMath?'mathsec3:':'sec3:') + p.id; const c = RR.cache.get(key, 24 * 14); if (c !== undefined) return c;
  const ax = p.arxiv || (await RR.ensureArxiv(p).catch(() => ''));
  const pdfs = [...new Set([RR.safeUrl(p.pdf || ''), ax ? 'https://arxiv.org/pdf/' + ax : ''].filter(Boolean))];
  if (!pdfs.length) return null;
  const h = RR.settings.jinaKey ? { headers: { Authorization: 'Bearer ' + RR.settings.jinaKey } } : {};
  let busy = false;
  for (const pdf of pdfs) {
    try {
      const t = RR.smooth(RR.tex(await queued(() => RR.text('https://r.jina.ai/' + pdf, h, 45000), p.id)));
      if (t.length > 3000) { const out = textOnly(t, 'PDF (text only)', pdf); RR.cache.set(key, out); return out; }
    } catch (e) { if (!isMiss(e)) busy = true; }
  }
  if (busy) RR.readState.set(p.id, 'busy'); else RR.cache.set(key, null);   // only remember a real "not available"
  return null;
});
const textOnly = (t, via, url) => { const ex = extras(t, false); return { evidenceText:t.slice(0,200000), ...RR.paperSections(t), conclusion: ex.conclusion, limitations: ex.limitations, tables: ex.tables, algos: ex.algos, via, url }; };

RR.figures = p => once('figs' + p.id, async () => {
  if(RR.hasVisuals(p)){
    const f=(await reviewed(bareDoi(p.doi)))?.visuals;
    if(f)return {...f,arch:RR.mainFigure(f.figs),results:f.figs.find(g=>g.n===2)};
  }
  const id = await RR.ensureArxiv(p).catch(() => ''); if (!id) return springerFigures(p);
  const key = (window.BookMath?'mathfig3:':'fig11:') + id; const c = RR.cache.get(key, 24 * 14); if (c !== undefined) return c;
  const h = RR.settings.jinaKey ? { headers: { Authorization: 'Bearer ' + RR.settings.jinaKey } } : {};
  const AX = 'https://arxiv.org/html/' + id, A5 = 'https://ar5iv.labs.arxiv.org/html/' + id;
  const viaReader = url => () => queued(() => RR.text('https://r.jina.ai/' + url, h, 30000), p.id).then(t => ({ figs: parseMarkdown(t), text: t, html: url }));
  const page = (get, url, root) => () => get().then(t => ({ ...parseHTML(t, id, root), raw: t, isHtml: true, html: url }));
  const tries = [
    page(() => RR.text(AX, {}, 12000), AX),                          // straight from arXiv (works when arXiv allows it)
    viaReader(AX), viaReader(A5),                                    // page reader: arXiv, then ar5iv
    page(() => queued(() => RR.text('https://api.allorigins.win/raw?url=' + encodeURIComponent(AX), {}, 30000), p.id), AX),
    page(() => queued(() => RR.text('https://api.allorigins.win/raw?url=' + encodeURIComponent(A5), {}, 30000), p.id), A5, A5 + '/'),
  ];
  let got = null, textual = null, busy = false;
  for (const t of tries) {
    try { const r = await t(); if (r.figs.length) { got = r; break; } if (!textual && r.text.length > 6000) textual = r; }
    catch (e) { if (!isMiss(e)) busy = true; }
  }
  if (!got) {
    if (textual) { RR.cache.set((window.BookMath?'mathsec3:':'sec3:') + p.id, textOnly(RR.smooth(RR.tex(RR.normLinks(textual.text))), 'arXiv full text', textual.html)); RR.cache.set(key, null); }
    else if (busy) RR.readState.set(p.id, 'busy');                   // blocked / rate-limited: try again next time
    else RR.cache.set(key, null);
    return null;
  }
  RR.readState.delete(p.id);
  const out = packFigures(got, id); RR.cache.set(key, out); return out;
});
function packFigures(got, id) {
  got.text = RR.normLinks(got.text); got.figs.forEach(f => { f.caption = RR.smooth(RR.tex(RR.normLinks(f.caption))); }); got.text = RR.smooth(RR.tex(got.text));
  const figs = got.figs.slice(0, 24), arch = pickArch(figs);
  const results = figs.find(f => f !== arch && RES_RE.test(f.caption)) || null;
  const teaser = figs.find(f => f.n === 1 && f !== arch) || null;
  const ex = extras(got.isHtml ? got.raw : got.text, got.isHtml);
  const paras = got.text.split(/\n{2,}/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length > 80 && !/^!\[|^[*_\W]*(figure|fig\.|table)\s*\d/i.test(x));
  const ctxOf = {}; figs.forEach(f => { const re = new RegExp(`(Fig(ure|\\.)?\\s*~?${f.n})(?!\\d)`, 'i'); const h = paras.find(x => re.test(x)); if (h) { const P = protect(h), sn = P.s.match(/[^.]*\bFig(?:ure|\.)?\s*~?\d[^.]*\./i); ctxOf[f.n] = RR.mdCut(P.back((sn ? sn[0] : P.s).trim()), 360); } });
  const out = { id, evidenceText:got.text.slice(0,200000), html: got.html, via: /ar5iv/.test(got.html) ? 'ar5iv full text' : 'arXiv HTML full text', sec: RR.paperSections(got.text), figs, arch, results, teaser, ctxOf, ...ex, context: contextFor(got.text, arch.n),
    method: (got.text.match(/#+\s*\d*\.?\s*(?:Method|Methodology|Proposed[^\n]*|Approach)[^\n]*\n([\s\S]{200,3500})/i)?.[1] || '').replace(/\s+/g, ' ').slice(0, 3500) };
  return out;
}
/* Open-access Springer and Nature articles publish every figure as a picture with its caption. */
function parseSpringer(md) {
  const figs = [], re = /!\[[^\]]*?\bfig(?:ure|\.)?\s*(\d+)[^\]]*\]\((https:\/\/media\.springernature\.com\/[^)\s]+)\)/gi; let m;
  while ((m = re.exec(md)) && figs.length < 24) {
    const n = +m[1]; if (figs.some(f => f.n === n)) continue;
    const tidy = l => l.replace(/^[\]\)(]+(?:https?:[^)\s]*\))?/, '').replace(/\*\*/g, '').trim(), good = l => l.length > 12 && !/^(?:!?\[|https?:|full size|image \d|\(https)/i.test(l);
    const after = md.slice(re.lastIndex, re.lastIndex + 1500).split('\n').map(tidy).filter(Boolean).slice(0, 3).find(good);
    const before = (md.slice(Math.max(0, m.index - 900), m.index).match(new RegExp('Fig(?:ure|\\.)\\s*' + n + '\\b[\\s*.:]*([^\\n]{12,700})\\s*\\W*$', 'i')) || [])[1];
    const src = m[2].replace(/\/(?:lw|w|m)\d+(?:h\d+)?\/springer-static/, '/full/springer-static');
    figs.push({ n, src, srcs: [src], caption: (before || after || 'Figure ' + n).trim() });
  }
  return figs;
}
RR.parseSpringer = parseSpringer;
async function springerFigures(p) {
  if (!p.oa || !/^10\.(?:1007|1038|1186)\//.test(p.doi || '')) return null;
  const key = 'sprfig1:' + p.doi, c = RR.cache.get(key, 24 * 14); if (c !== undefined) return c;
  const h = RR.settings.jinaKey ? { headers: { Authorization: 'Bearer ' + RR.settings.jinaKey } } : {}, url = (p.doi.startsWith('10.1038/') ? 'https://www.nature.com/articles/' + p.doi.slice(8) : 'https://link.springer.com/article/' + p.doi);
  try {
    const text = await queued(() => RR.text('https://r.jina.ai/' + url, h, 30000), p.id), figs = parseSpringer(text);
    if (!figs.length) { RR.cache.set(key, null); return null; }
    const out = { ...packFigures({ figs, text, html: url }, 'doi:' + p.doi), via: 'open-access article' }; RR.cache.set(key, out); return out;
  } catch (e) { if (!isMiss(e)) RR.readState.set(p.id, 'busy'); else RR.cache.set(key, null); return null; }
}

/* Professional crop: trims white margins of a figure on a canvas (only possible when the image host allows CORS).
   Returns an object URL, or the original URL if cropping isn't possible. */
const cropCache = new Map();
RR.cropFigure = src => {
  if (cropCache.has(src)) return cropCache.get(src);
  const p = (async () => {
    try {
      const blob = await fetchT(src, { mode: 'cors' }, 15000).then(r => r.blob());
      const bmp = await createImageBitmap(blob);
      const W = bmp.width, H = bmp.height; if (W * H > 16e6) {bmp.close();return src;}
      const cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d', { willReadFrequently: true });
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); cx.drawImage(bmp, 0, 0);bmp.close();
      const d = cx.getImageData(0, 0, W, H).data, ink = (x, y) => { const i = (y * W + x) * 4; return d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240; };
      let t = 0, b = H - 1, l = 0, r = W - 1;
      const rowInk = y => { for (let x = 0; x < W; x += 2) if (ink(x, y)) return true; return false; };
      const colInk = x => { for (let y = t; y <= b; y += 2) if (ink(x, y)) return true; return false; };
      while (t < b && !rowInk(t)) t++; while (b > t && !rowInk(b)) b--; while (l < r && !colInk(l)) l++; while (r > l && !colInk(r)) r--;
      const pad = Math.round(Math.min(W, H) * 0.02), x0 = Math.max(0, l - pad), y0 = Math.max(0, t - pad), w = Math.min(W, r + pad) - x0, h = Math.min(H, b + pad) - y0;
      if (w < 40 || h < 40 || (w > W * 0.97 && h > H * 0.97)) return src;
      const out = new OffscreenCanvas(w, h); out.getContext('2d').drawImage(cv, x0, y0, w, h, 0, 0, w, h);
      return URL.createObjectURL(await out.convertToBlob({ type: 'image/png' }));
    } catch (e) { return src; }
  })();
  if(cropCache.size>=48){
    const oldest=cropCache.keys().next().value;
    cropCache.get(oldest).then(url=>{if(url.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(url),60000);});
    cropCache.delete(oldest);
  }
  cropCache.set(src, p); return p;
};

// ------------------------------------------------------------------ quick summary (no AI)
const CUES = {
  why: /\b(however|challeng|limitation|limited|existing|remain|lack|suffer|vulnerab|threat|problem|difficult|fail|struggl|concern|risk|increasingly)/i,
  nov: /\b(we propose|we introduce|we present|we develop|this paper|in this work|novel|first)\b/i,
  arch: /\b(network|module|encoder|decoder|transformer|branch|backbone|attention|architecture|pipeline|layer|block|fusion|diffusion|loss|stage|graph)\b/i,
  res: /(outperform|achiev|state-of-the-art|\bsota\b|%|improv|experiment|accuracy|\bauc\b|\beer\b|benchmark|demonstrat|surpass)/i,
};
/* split on sentence ends only (keeps decimals like 1.76×, "et al.", "e.g." intact) */
const sents = t => String(t || '').replace(/\b(et al|e\.g|i\.e|vs|Fig|Eq|Sec|Tab|resp)\.\s/g, '$1\u0003 ').split(/(?<=[.!?])\s+(?=[A-Z0-9(\["“])/).map(s => s.replace(/\u0003/g, '.').trim()).filter(s => s.length > 25);
RR.quickSummary = (p, tldr) => {
  if (!p.abstract) return { inshort: tldr || `Just published in ${p.venue || 'a top venue'}. The abstract isn't indexed yet — open it on the publisher site${RR.campus.on ? ' (your campus network has access)' : ''}.`,
    slides: [{ arch: true, icon: '🏗️', title: 'Architecture', points: [] }], by: tldr ? 'Semantic Scholar TL;DR' : 'metadata only' };
  const ss = sents(p.abstract), pick = (re, n) => ss.filter(s => re.test(s)).slice(0, n);
  const why = pick(CUES.why, 2), nov = pick(CUES.nov, 2), arch = pick(CUES.arch, 3), res = pick(CUES.res, 3);
  const slides = [];
  if (why.length) slides.push({ icon: '❓', title: 'Why do we need this?', text: why.join(' ') });
  slides.push({ icon: '🔑', title: 'Key points', points: ss.slice(0, 4) });
  if (nov.length) slides.push({ icon: '✨', title: "What's new", text: nov.join(' ') });
  slides.push({ arch: true, icon: '🏗️', title: 'Architecture', points: arch });
  if (res.length) slides.push({ icon: '📊', title: 'Main results', points: res });
  return { inshort: tldr || [nov[0] || ss[0], res[0]].filter(Boolean).join(' ').split(' ').slice(0, 65).join(' '), slides, by: tldr ? 'Semantic Scholar TL;DR + abstract' : 'abstract (rule-based)' };
};

// ------------------------------------------------------------------ optional LLM (your own free key; called directly from your browser)
RR.hasLLM = () => RR.settings.llm !== 'none' && !!RR.settings.llmKey;
RR.llm = async (system, user) => {
  const s = RR.settings; let txt = '';
  if (s.llm === 'gemini') {
    const j = await RR.json(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.llmModel || 'gemini-2.5-flash')}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.llmKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' } }),
    }, 60000);
    txt = j.candidates?.[0]?.content?.parts?.map(x => x.text).join('') || '';
  } else {
    const base = RR.safeUrl(s.llmBase); if (!base.startsWith('https://')) throw new Error('LLM base URL must be https');
    const j = await RR.json(base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.llmKey },
      body: JSON.stringify({ model: s.llmModel || 'openrouter/auto', temperature: 0.3, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    }, 60000);
    txt = j.choices?.[0]?.message?.content || '';
  }
  const m = txt.match(/\{[\s\S]*\}/); return JSON.parse(m ? m[0] : txt);
};
const PAPER_SYS = `You turn research papers into accurate, short slides for PhD researchers in computer vision, deepfakes, media forensics, watermarking, document analysis and biometrics.
Use ONLY the given text. Never invent numbers or names. Plain, vivid English. Return JSON:
{"inshort":"<=60 words","why":"1-2 sentences","keypoints":["3-5 bullets"],"novelty":"1-2 sentences","architecture":["3-6 steps input→output"],
"results":["2-4 bullets, numbers only if present"],"limitations":"1-2 sentences or 'Not stated'","eli5":"2 sentences with an analogy"}`;
RR.aiSummary = async (p, extra = '') => {
  const key = 'ai3:' + p.id; const c = RR.cache.get(key, 24 * 60); if (c) return c;
  const j = await RR.llm(RR.STORY_SYS, `Title: ${p.title}\nVenue: ${p.venue} ${p.year}\nAbstract: ${p.abstract}\n${extra ? 'Method section excerpt: ' + RR.mdPlain(extra) : ''}`);
  const out = { inshort: j.inshort || j.one_liner, story: j, slides: [], by: 'AI (' + (RR.settings.llmModel || RR.settings.llm) + ')' };
  RR.cache.set(key, out); return out;
};
RR.aiArch = async (p, fig) => {
  const key = 'aiarch2:' + p.id + ':' + fig.arch.n; const c = RR.cache.get(key, 24 * 60); if (c) return c;
  const j = await RR.llm(`Explain a deep-learning architecture figure to a PhD student using ONLY the caption and excerpts. Return JSON:
{"overview":"2 sentences","components":[{"name":"","role":"1 sentence"}],"dataflow":["4-7 steps"],"training":"losses if mentioned else ''","why_it_works":"1-2 sentences"}`,
  `Paper: ${p.title}\nFigure ${fig.arch.n} caption: ${RR.mdPlain(fig.arch.caption)}\nExcerpts:\n${fig.context.map(RR.mdPlain).join('\n')}\nMethod: ${RR.mdPlain(fig.method).slice(0, 2500)}\nAbstract: ${p.abstract}`);
  RR.cache.set(key, j); return j;
};
RR.aiIdeas = async papers => {
  const key = 'ideas:' + new Date().toISOString().slice(0, 10); const c = RR.cache.get(key, 24); if (c) return c;
  const list = papers.slice(0, 25).map(p => `- [${p.venueShort || 'preprint'} ${p.year}] ${p.title}`).join('\n');
  const j = await RR.llm(`You are a senior researcher in deepfake detection, media forensics, watermarking, document forensics and biometric security.
Propose 4 concrete, publishable research ideas that combine or extend the listed papers. Return JSON:
{"ideas":[{"title":"","domain":"${Object.keys(RR.DOMAINS).join('|')}","inshort":"<=55 words","gap":"","method":["3-5 steps"],"experiments":["datasets/metrics/baselines"],"risks":"","inspired_by":["exact titles"]}]}`, list);
  const ideas = (j.ideas || []).map((d, i) => ({
    id: 'idea:' + key + ':' + i, type: 'idea', domain: RR.DOMAINS[d.domain] ? d.domain : 'deepfake', title: d.title, inshort: d.inshort,
    authors: 'AI-generated from today’s papers — check novelty', date: new Date().toISOString().slice(0, 10),
    slides: [{ icon: '🕳️', title: 'The gap', text: d.gap }, { icon: '🛠️', title: 'Method sketch', flow: d.method },
      { icon: '🧪', title: 'Experiments', points: d.experiments }, { icon: '⚠️', title: 'Risks', text: d.risks },
      { icon: '📚', title: 'Inspired by', points: d.inspired_by }].filter(x => x.text || x.points?.length || x.flow?.length),
  }));
  RR.cache.set(key, ideas); return ideas;
};

// ------------------------------------------------------------------ live deadlines (ccfddl/ccf-deadlines)
const DDL = 'https://raw.githubusercontent.com/ccfddl/ccf-deadlines/main/conference/';
const tzOff = tz => { if (!tz || /aoe/i.test(tz)) return -12; const m = tz.match(/UTC\s*([+-]\d+)/i); return m ? +m[1] : 0; };
function toDate(s, tz) {
  const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/); if (!m) return null;
  return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 23), +(m[5] || 59), +(m[6] || 59)) - tzOff(tz) * 36e5);
}
RR.deadlines = async () => {
  const c = RR.cache.get('ddl', 24); if (c) return c.map(x => ({ ...x, t: x.t ? new Date(x.t) : null }));
  const files = [...new Set(window.RR_VENUES.map(v => v.ddl).filter(Boolean))];
  const res = await Promise.allSettled(files.map(f => RR.text(DDL + f + '.yml', {}, 15000).then(t => window.jsyaml.load(t)[0])));
  const out = [], now = Date.now();
  res.forEach(r => {
    if (r.status !== 'fulfilled' || !r.value?.confs) return;
    const d = r.value, confs = d.confs.slice().sort((a, b) => b.year - a.year);
    for (const c of confs) {
      const tl = (c.timeline || []).map(t => ({ dl: toDate(t.deadline, c.timezone), adl: t.abstract_deadline ? toDate(t.abstract_deadline, c.timezone) : null }));
      const next = tl.filter(t => t.dl && t.dl > now).sort((a, b) => a.dl - b.dl)[0], last = tl.filter(t => t.dl).sort((a, b) => b.dl - a.dl)[0];
      const base = { name: `${d.title} ${c.year}`, rank: d.rank, place: c.place, date: c.date, url: RR.safeUrl(c.link) };
      if (!next && !last && c === confs[0]) { out.push({ ...base, what: 'Deadline TBA', t: null }); break; }
      if (next || last) {
        if (next?.adl && next.adl > now) out.push({ ...base, what: 'Abstract registration', t: next.adl });
        out.push({ ...base, what: next ? 'Paper deadline' : 'Paper deadline (passed)', t: (next || last).dl });
        break;
      }
    }
  });
  RR.cache.set('ddl', out); return out;
};

// ------------------------------------------------------------------ "rising" papers per domain (citations per month, top venues only)
RR.rising = (papers, n = 5) => papers.filter(p => p.tier && p.tier !== 'Pre' && p.date)
  .map(p => ({ p, v: (p.cites || 0) / Math.max(1, (Date.now() - new Date(p.date)) / (30.4 * 864e5)) }))
  .sort((a, b) => b.v - a.v).slice(0, n);
})();
