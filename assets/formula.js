/*!
 * PaperInShot — https://bibek-cse.github.io/paper-inshort/
 * Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved. See LICENSE.
 */
/* Finds formulas that arrive without $…$ marks and returns proper LaTeX for them.
   Page readers and PDFs deliver "x^{w}=(V,A)", "x_t = (1−t)x₀ + t·x₁" or "\ell(\theta)=\lambda\cdot y" as ordinary text.
   Formula.find(text) → [{start, end, tex, raw}]. Words, links, prices and file names are never touched. */
window.Formula = (() => {
  'use strict';
  const GREEK = 'αβγδεζηθικλμνξπρστυφχψωϑϕϵΓΔΘΛΞΦΨΩ';
  const SUPS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ᵀ': '\\top ',
    'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ⁱ': 'i', 'ʲ': 'j', 'ᵏ': 'k', 'ˡ': 'l', 'ᵐ': 'm', 'ⁿ': 'n', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ˣ': 'x', 'ʸ': 'y', 'ᶻ': 'z' };
  const SUBS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x',
    'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j', 'ᵣ': 'r', 'ᵤ': 'u', 'ᵥ': 'v' };
  const LETTERS = { 'ℒ': '\\mathcal{L}', 'ℛ': '\\mathcal{R}', 'ℱ': '\\mathcal{F}', 'ℳ': '\\mathcal{M}', 'ℋ': '\\mathcal{H}', 'ℰ': '\\mathcal{E}', 'ℬ': '\\mathcal{B}', 'ℐ': '\\mathcal{I}',
    'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}', '𝔼': '\\mathbb{E}', 'ℙ': '\\mathbb{P}', '𝕀': '\\mathbb{I}', 'ℓ': '\\ell ', '∞': '\\infty ', '∅': '\\emptyset ', '∇': '\\nabla ', '∂': '\\partial ', '½': '\\tfrac{1}{2}' };
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].forEach((c, i) => { const s = String.fromCodePoint(0x1D49C + i); LETTERS[s] = LETTERS[s] || '\\mathcal{' + c + '}'; });
  const OPS = { '+': '+', '-': '-', '−': '-', '·': '\\cdot ', '⋅': '\\cdot ', '×': '\\times ', '÷': '\\div ', '⊙': '\\odot ', '⊕': '\\oplus ', '⊗': '\\otimes ', '∘': '\\circ ', '/': '/', '±': '\\pm ', '∪': '\\cup ', '∩': '\\cap ' };
  const RELS = { '=': '=', '≤': '\\le ', '≥': '\\ge ', '≈': '\\approx ', '∈': '\\in ', '∉': '\\notin ', '≠': '\\ne ', '≡': '\\equiv ', '∝': '\\propto ', '<': '<', '>': '>', '→': '\\to ', '⊂': '\\subset ', '⊆': '\\subseteq ', '∼': '\\sim ' };
  const BIG = { 'Σ': '\\sum ', '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ' };
  const KNOWN = /^(?:log|ln|exp|sin|cos|tan|tanh|max|min|det|arg|dim|Pr|sup|inf|lim)$/;
  const FUNC = /^(?:log|ln|exp|sin|cos|tan|tanh|max|min|det|arg|dim|Pr|argmin|argmax|softmax|sigmoid|softplus|ReLU|GELU|sim|JND|KL|MLP|Enc|Dec|Var|Cov|round|sign|diag|rank|mod|poly)$/;
  const PROSE = /^(?:a|an|and|the|for|of|to|is|in|on|at|by|or|as|we|be|it|if|so|see|with|from|that|this|then|than|when|are|was|let|has|have|had|map|via|our|all|any|each|not|no|its|both|where|while|which|such|but|also|only|use|using|i\.e|e\.g|Fig|Figure|Eq|Eqn|Equation|Sec|Section|Tab|Table|App|Ref|Alg|Step|step|vs|per|into|over|between|given|denote|define|set|model|image|images|dataset|method)$/i;
  // LaTeX commands that join two sides, so a space after them never ends the formula
  const JOIN = /^(?:times|cdot|cdots|in|notin|leq?|geq?|neq?|approx|sim|simeq|equiv|propto|to|rightarrow|leftarrow|longrightarrow|Rightarrow|mapsto|odot|oplus|otimes|circ|ast|star|pm|mp|div|cup|cap|subset|subseteq|setminus|mid|parallel|sum|prod|int|log|ln|exp|sin|cos|tan|tanh|max|min|arg|det|lim|sup|inf|Pr|forall|exists|partial|nabla|coloneqq|triangleq|bigl?|bigr|Bigl?|Bigr|biggl?|biggr|quad|qquad|ll|gg|land|lor|lVert|rVert|Vert|vert|displaystyle|textstyle)$/;
  const NOTMATH = /^(?:textbf|textit|emph|texttt|textsc|underline|cite[a-z]*|ref|eqref|label|footnote|url|href|item|section|subsection|paragraph|caption|includegraphics|LaTeX|TeX|sc|bf|it|em|tt|rm|par|noindent|centering|small|large|footnotesize)$/;
  const isL = c => c !== undefined && /[A-Za-z]/.test(c), isAN = c => c !== undefined && /[A-Za-z0-9]/.test(c);
  const OPEN = { '(': ')', '[': ']' };

  function group(s, p) {   // index just after the {…} that starts at p, or -1
    let d = 0;
    for (let i = p; i < s.length && i < p + 1500; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s[i] === '{') d++; else if (s[i] === '}' && !--d) return i + 1;
      else if (s[i] === '\n' && s[i + 1] === '\n') return -1;
    }
    return -1;
  }
  function paren(s, p) { let d = 0; for (let i = p; i < s.length && i < p + 200; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && !--d) return i; } return -1; }
  const whole = s => { const r = eat(s, 0, true); return r && r.end === s.length ? r.tex : null; };
  const word = w => KNOWN.test(w) ? '\\' + w + ' ' : '\\operatorname{' + w + '}';
  const sub = w => /^(?:[A-Z]?[a-z]{3,}\d*|in|out|adv|cls)$/.test(w) ? '\\text{' + w + '}' : w;

  /* Read one formula starting at p. Stops at the first thing that cannot be mathematics and
     returns the longest balanced part before it. */
  function eat(s, p, inner) {
    let tex = '', best = null, last = '', norm = 0, left = 0;
    const st = [], f = { script: 0, cmd: 0, rel: 0, big: 0, call: 0, letters: 0, atoms: 0, greek: 0 };
    const start = p, mark = () => { if (!st.length && !norm && !left && last === 'atom') best = { end: p, tex, f: { ...f } }; };
    const atom = (n, t) => { tex += t; p += n; last = 'atom'; f.atoms++; mark(); };
    const op = (n, t) => { tex += t; p += n; last = 'op'; };
    while (p < s.length && p - start < 2500) {
      if (last === 'big' && s[p] === ' ') { p++; continue; }
      const cp = String.fromCodePoint(s.codePointAt(p)), c = s[p], deep = st.length || left || norm;
      if (c === '\\') {
        const env = s.slice(p, p + 40).match(/^\\begin\s*\{([a-z]+\*?)\}/);
        if (env) {
          const e = s.indexOf('\\end{' + env[1] + '}', p); if (e < 0 || e - p > 2400) break;
          const n = e + 6 + env[1].length - p; f.cmd += 2; atom(n, s.slice(p, p + n)); continue;
        }
        const m = s.slice(p, p + 40).match(/^\\([A-Za-z]+)/);
        if (!m) {
          const x = s[p + 1];
          if (x === '{') { tex += '\\{'; p += 2; st.push('\\}'); last = 'open'; continue; }
          if (x === '}') { if (st.pop() !== '\\}') { if (left) { st.length = 0; } else break; } atom(2, '\\}'); continue; }
          if (x === '|') { norm = norm ? 0 : 1; f.big++; if (norm) { tex += '\\|'; p += 2; last = 'open'; } else atom(2, '\\|'); continue; }
          if (x && /[,;:! ]/.test(x)) { tex += '\\' + x; p += 2; continue; }
          if (x === '\\' && deep) { op(2, '\\\\'); continue; }
          break;
        }
        const name = m[1]; let q = p + m[0].length;
        if (NOTMATH.test(name)) break;
        if (/^(?:display|text)style$/.test(name)) { p = q; if (s[p] === ' ') p++; continue; }
        if (name === 'left' || name === 'right') {
          while (s[q] === ' ') q++;
          const d = s.slice(q).match(/^(?:\\[A-Za-z]+|\\[{}|]|[()[\]|./<>])/); if (!d) break; q += d[0].length;
          if (name === 'right' && !left) break;
          left += name === 'left' ? 1 : -1; f.cmd++;
          if (name === 'left') { tex += s.slice(p, q); p = q; last = 'open'; } else atom(q - p, s.slice(p, q));
          if (s[p] === ' ' && left) p++;
          continue;
        }
        const size = /^(?:big|Big|bigg|Bigg)[lr]?$/.test(name);
        if (name === 'sqrt' && s[q] === '[') { const e = s.indexOf(']', q); if (e > 0 && e - q < 12) q = e + 1; }
        for (let k = 0; k < 2; k++) { if (/^(?:frac|dfrac|tfrac)$/.test(name) && s[q] === ' ') q++; if (s[q] !== '{') break; const e = group(s, q); if (e < 0) { q = -1; break; } q = e; }
        if (q < 0) break;
        const joins = JOIN.test(name);
        if (!/^(?:times|pm|sim|approx|rightarrow|to|uparrow|downarrow|leq?|geq?|cdot|ldots|dots|quad|qquad|text|textrm|displaystyle|star|dagger|checkmark|circ)$/.test(name)) f[/^(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Psi|Omega|ell)$/.test(name) ? 'greek' : 'cmd']++;
        if (/^(?:in|leq?|geq?|neq?|approx|equiv|propto|coloneqq|triangleq|ll|gg|sim)$/.test(name)) f.rel++;
        const body = s.slice(p, q); let gap = '';
        if (s[q] === ' ') {   // LaTeX needs a space between "\times" and "256": keep the formula going only when the next piece is mathematics
          const nx = s.slice(q + 1, q + 14);
          if (deep || (joins ? /^(?:[A-Za-z](?![A-Za-z])|[\d\\([{|])/.test(nx) : /^(?:(?![aAI]\b)[A-Za-z](?![A-Za-z])[^\s.]|\\[A-Za-z]|[=<>+])/.test(nx))) { gap = ' '; q++; }
        }
        if (size) { tex += body; p = q; if (s[p] === ' ') p++; }
        else if (/^(?:sum|prod|int|log|ln|exp|sin|cos|tan|tanh|max|min|arg|det|lim|sup|inf|Pr)$/.test(name)) { f.big++; tex += body + ' '; p = q; last = 'big'; }
        else if (joins) op(q - p, body + (gap || ' ')); else { atom(q - p - gap.length, body); if (gap) { tex += ' '; p++; } }
        continue;
      }
      if (c === '{') { const e = group(s, p); if (e < 0) break; atom(e - p, s.slice(p, e)); continue; }
      if (c === '^' || c === '_') {
        if (last !== 'atom' && last !== 'fn' && last !== 'big' && !/\\[A-Za-z]+ ?$/.test(tex)) break;
        const n = s[p + 1]; let t = '', e = p + 1;
        if (n === '{') { e = group(s, e); if (e < 0) break; t = s.slice(p + 1, e); }
        else if (n === '\\') { const m = s.slice(e).match(/^\\[A-Za-z]+/); if (!m) break; e += m[0].length; if (s[e] === '{') { e = group(s, e); if (e < 0) break; } t = '{' + s.slice(p + 1, e) + '}'; }
        else if (n === '(') { const q = paren(s, e); if (q < 0) break; const inn = whole(s.slice(e + 1, q).trim()); if (inn == null) break; t = '{' + inn + '}'; e = q + 1; }
        else {
          const m = s.slice(e).match(c === '_' ? /^(?:[A-Za-z\d](?:,[A-Za-z\d](?![A-Za-z\d]))+|[A-Za-z]{1,10}\d?|\d{1,3})(?![A-Za-z0-9_])/ : /^(?:[-−]?\d{1,3}|[A-Za-z*′'])(?![A-Za-z0-9])/u) || s.slice(e).match(new RegExp('^[' + GREEK + ']', 'u')); if (!m) break;
          t = '{' + (c === '_' ? sub(m[0]) : m[0].replace('−', '-').replace(/[′']/, '\\prime ')) + '}'; e += m[0].length;
        }
        f.script++; tex = tex.replace(/ $/, '') + c + t; p = e; if (last === 'atom') mark(); else if (s[p] === ' ' && /^ (?:[A-Za-z](?![A-Za-z])|[(\\‖|\d]|[A-Za-z]{2,8}\()/.test(s.slice(p, p + 12))) { p++; tex += ' '; }
        continue;
      }
      if (SUPS[cp] || SUBS[cp]) {
        if (last !== 'atom' && last !== 'fn' && last !== 'big') break;
        const map = SUPS[cp] ? SUPS : SUBS; let t = ''; while (map[s[p]]) t += map[s[p++]];
        if (/[A-Za-zα-ωΑ-Ω)}]\s*$/.test(tex)) f.script++;
        tex = tex.replace(/ $/, '') + (map === SUPS ? '^{' : '_{') + t.trim() + '}';
        if (last === 'atom') mark(); else if (s[p] === ' ') { p++; tex += ' '; }
        continue;
      }
      if (/\d/.test(c)) { const n = s.slice(p, p + 30).match(/^\d+(?:,\d{3})*(?:\.\d+)?/)[0]; atom(n.length, n); continue; }
      if (cp === '√') {
        let e = p + 1, t = null;
        if (s[e] === '(') { const q = paren(s, e); if (q > 0) { t = whole(s.slice(e + 1, q).trim()); e = q + 1; } }
        else { const m = s.slice(e).match(/^(?:[A-Za-z](?![A-Za-z])|\d+|[α-ω])(?:_[A-Za-z0-9](?![A-Za-z0-9])|[₀-₉ₐ-ₜᵢ-ᵥ]+)?/u); if (m) { t = whole(m[0]); e += m[0].length; } }
        if (t == null) break; f.big++; if (!/^\d+$/.test(t)) f.script++; f.letters++; atom(e - p, '\\sqrt{' + t + '}'); continue;
      }
      if (BIG[cp] && /^(?:[_ₐ-ₜᵢ-ᵥ₀-₉^(\\]| ?[A-Za-zα-ω(‖](?![a-z]{2}(?!\w*\()))/u.test(s.slice(p + 1, p + 14))) { f.big++; tex += BIG[cp]; p++; if (s[p] === ' ') p++; last = 'big'; continue; }
      if (cp === 'Σ' && /^ [a-z]{2}/.test(s.slice(p + 1, p + 4))) break;   // "Σ hinge loss" is written in words
      if (GREEK.includes(cp) || cp === 'Σ' || cp === 'Π') {
        f.greek++; f.letters++;
        if (s[p + 1] === '*' && !isAN(s[p + 2])) { f.script++; atom(2, cp + '^{*}'); } else atom(1, cp); continue;
      }
      if (LETTERS[cp]) { f.letters++; if (/[∇∂]/.test(cp)) { f.big++; op(cp.length, LETTERS[cp]); } else atom(cp.length, LETTERS[cp]); continue; }
      if (isL(c)) {
        const w = s.slice(p, p + 40).match(/^[A-Za-z]+/)[0], nx = s[p + w.length];
        if (w.length === 1) {
          if (/^[aAI]$/.test(w) && nx === ' ' && (last === '' || last === 'atom') && !/^ [=≤≥≈∈+−·×⊙<>] /.test(s.slice(p + 1, p + 4))) break;
          if (/\d/.test(nx || '') && !f.cmd && !inner) break;   // F1, T5, R2 are names
          f.letters++;
          if (nx === '(' && !/^[A-Z]\((?:19|20)\d\d/.test(s.slice(p, p + 7))) f.fn = p;
          atom(1, w); continue;
        }
        const follow = s.slice(p + w.length, p + w.length + 3);
        if (FUNC.test(w) && /^(?:[({_^\\₀-₉ₐ-ₜ]| [\dA-Za-z(\\α-ω](?![a-z]))/u.test(follow)) {
          if (w === 'mod') { op(w.length + 1, '\\bmod '); continue; }
          tex += word(w); p += w.length; last = 'fn'; f.big++; if (s[p] === ' ') p++; continue;
        }
        if (nx === '(' && w.length <= 14 && !PROSE.test(w) && (st.length || last !== 'atom' || /[=+\-*/]$/.test(tex)) && /^[A-Za-z]*\((?:[A-Za-zα-ωτ\\][^A-Za-z]|[^a-z()]{1,20}\))/u.test(s.slice(p, p + 40))) { tex += word(w); p += w.length; last = 'fn'; f.word = 1; continue; }
        if (w.length <= 12 && p === start && !PROSE.test(w) && /^\s?=\s?[^=\s]/.test(s.slice(p + w.length, p + w.length + 4))) { f.word = 1; atom(w.length, /^[A-Z][A-Z]+$/.test(w) ? '\\mathrm{' + w + '}' : '\\text{' + w + '}'); continue; }
        if (w.length <= 4 && !PROSE.test(w) && (/^(?:[\^=\\+]|_\{)/.test(follow) || (w.length === 2 && ((SUPS[nx] && !/^(?:km|cm|mm|nm)$/.test(w)) || (inner && !/[A-Za-z(]/.test(nx || '')))) || (last === 'op' && w.length === 2 && !/^[a-z]/.test(follow) && f.cmd))) { f.letters++; atom(w.length, w); continue; }
        break;
      }
      if (OPEN[c]) {
        if (c === '[' && /^\[[^\]]*\]\(/.test(s.slice(p, p + 200))) break;
        if (last === 'atom' && f.fn === p - 1 || last === 'fn') f.call++;
        st.push(OPEN[c]); tex += c; p++; last = 'open'; continue;
      }
      if (c === ')' || c === ']') {
        if (!st.length || !/[)\]]/.test(st[st.length - 1]) || last === 'op' || last === 'open') break;
        st.pop(); atom(1, c); continue;
      }
      if (c === '‖') { if (st.length && s[p - 1] === ' ' && s[p + 1] === ' ') { op(1, '\\,\\Vert\\,'); continue; } norm = norm ? 0 : 1; f.big++; if (norm) { tex += '\\lVert '; p++; last = 'open'; } else atom(1, '\\rVert '); continue; }
      if (c === '|') {
        if (st.length || left) { op(1, '\\mid '); continue; }
        const e = s.slice(p + 1, p + 60).indexOf('|'), inn = e > 0 ? whole(s.slice(p + 1, p + 1 + e).trim()) : null;
        if (inn == null || s[p + 1] === '|') break; atom(e + 2, '\\lvert ' + inn + '\\rvert '); continue;
      }
      if (c === ':' && s[p + 1] === '=') { f.rel++; op(2, ':='); continue; }
      if (c === '′' || (c === "'" && !isL(s[p + 1]) && last === 'atom' && f.script + f.cmd + f.rel)) { if (last !== 'atom') break; tex += "'"; p++; mark(); continue; }
      if (c === '…') { atom(1, '\\ldots '); continue; }
      if (c === '*') { if (s[p + 1] === '*' || !(s[p - 1] === ' ' && s[p + 1] === ' ')) break; op(1, '\\cdot '); continue; }
      if (RELS[c]) { if (last !== 'atom' && !deep) break; if (last === 'atom') f.rel++; if (c === '=' && s[p + 1] === '=') break; op(1, RELS[c]); if (s[p] === ' ') p++; continue; }
      if (OPS[c]) {
        if (c === '-' && last === 'atom' && isL(s[p + 1]) && isL(s[p + 2])) break;   // "n-dimensional"
        if (last === '' && !(c === '-' || c === '−')) break;
        op(1, OPS[c]); if (s[p] === ' ') p++; continue;
      }
      if (c === ',') { if (!deep && s[p + 1] !== '\\') break; op(1, ','); if (s[p] === ' ') { tex += ' '; p++; } continue; }
      if ((c === ';' || c === ':' || c === '!' || c === '.' || c === '&' || c === '%') && deep && s[p + 1] !== ' ') { op(1, c === '%' ? '\\%' : c); continue; }
      if (c === ' ') {
        const nx = String.fromCodePoint(s.codePointAt(p + 1) || 32);
        const r = s.slice(p + 1, p + 14);
        if (last === 'open' || last === 'op') { p++; continue; }
        if ((RELS[nx] || OPS[nx] || nx === '*') && (s[p + 2] === ' ' || RELS[nx] || nx === '⊙' || nx === '·') || (nx === '‖' || nx === '|') && st.length || /^[)\]]/.test(nx) && st.length) { p++; continue; }
        if (/^\\(?:times|cdot|in|leq?|geq?|odot|approx|sim|to|right|big)/.test(r)) { p++; continue; }
        const fw = r.match(/^([a-zA-Z]{2,8})(?=[(\s_₀-₉\\])/u); if (fw && FUNC.test(fw[1]) && (deep || f.letters)) { tex += ' '; p++; continue; }
        if (left || (st.length && f.cmd && /^[\\{]/.test(nx))) { tex += ' '; p++; continue; }
      }
      break;
    }
    return best;
  }

  /* Is this run really a formula, and does it need typesetting? "256×256" or a lone "α" reads fine as text. */
  function worth(f, raw) {
    if (/^(?:H₂O?|O₂|N₂|CO₂|H₂O₂)$/.test(raw) || /^\d[\d.,]*$/.test(raw)) return false;
    if (f.cmd || f.script) return true;
    if (f.rel) return !!(f.letters || f.greek) || !!f.call;
    if (f.big) return f.atoms > 1 && (f.letters + f.greek > 0);
    return !!(f.call && f.letters);
  }
  const LINKS = /!?\[[^\]\n]{0,300}\]\([^)\s]+(?:\s"[^"]*")?\)|https?:\/\/[^\s)\]]+|[\w.+-]+@[\w-]+\.\w+|`[^`\n]+`|\bwww\.\S+/g;
  function find(s) {
    s = String(s || '');
    if (!/[\\^_=≤≥≈∈√Σ∑∫‖⁰-⁹₀-₉²³¹ᵀʷᵉₐ-ₜᵢ-ᵥ]|[A-Za-z]\([A-Za-zα-ω]/u.test(s)) return [];
    const skip = [...s.matchAll(LINKS)].map(m => [m.index, m.index + m[0].length]), out = [];
    let k = 0;
    for (let i = 0; i < s.length;) {
      while (k < skip.length && skip[k][1] <= i) k++;
      if (k < skip.length && i >= skip[k][0]) { i = skip[k][1]; continue; }
      const c = s[i], prev = s[i - 1];
      if (/\s/.test(c) || /[A-Za-z0-9_$@#]/.test(prev || '') && /[A-Za-z0-9_$^]/.test(c) || (/[-−]/.test(c) && prev && !/[\s(]/.test(prev)) || /[-/.]/.test(prev || '') && isL(c) && isAN(s[i - 2])) { i++; continue; }
      const r = eat(s, i);
      const limit = k < skip.length ? skip[k][0] : Infinity;
      if (r && r.end <= limit) {
        const raw = s.slice(i, r.end);
        if (worth(r.f, raw)) { out.push({ start: i, end: r.end, tex: r.tex.trim(), raw }); i = r.end; continue; }
        if (!r.f.word && !r.f.letters) { i = Math.max(i + 1, r.end); continue; }
      }
      if (isL(c)) { while (isAN(s[i])) i++; } else if (c === '\\') { i++; while (isL(s[i])) i++; } else i += s.codePointAt(i) > 0xffff ? 2 : 1;
    }
    return out;
  }
  return { find };
})();
