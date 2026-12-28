// "Explain simply": Qwen3-0.6B (Apache 2.0) writes a short explanation of the open paper on this device.
// It sees the title and abstract only. A sentence with a number or a technical name the abstract does not contain is never shown.
window.PaperExplain = (() => {
  'use strict';
  const model = 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_0.gguf';
  const runtime = 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm';
  const digest = '4479bbad00e1d88b434c846313ceac3e47b4fb96107e691546e78ea3d99f62f5';
  const total = 382156480 + 10126184, store = 'pis-explain-v1', key = 'pis.explain';
  const levels = {
    New: 'someone new to the field. Use everyday words and say what each technical term means',
    Student: 'a computer science student. Keep the technical terms and explain the key idea',
    Expert: 'a researcher in this field. Be precise about the method and the evidence'
  };
  const plain = s => String(s || '').replace(/\[([^\]]{1,200})\]\(https?:[^)\s]+\)/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const split = s => s.split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|al|vs|etc|Fig|resp)\.)\s+/);
  function source(paper) {
    // Whole sentences, up to about 450 tokens, so a phone starts to answer sooner.
    let out = '';
    for (const s of split(plain(paper.abstract))) { if (out && out.length + s.length > 1800) break; out += s + ' '; }
    return out.trim().slice(0, 2400);
  }
  function prompt(paper, level, interests = []) {
    const text = source(paper), low = ' ' + (paper.title + ' ' + text).toLowerCase();
    // Topics this reader follows, and only those the paper itself mentions.
    const focus = interests.filter(w => low.includes(' ' + w.toLowerCase())).slice(0, 3);
    const clean = s => s.replace(/<\|/g, '< |');
    return '<|im_start|>system\nYou explain research papers. Use only facts from the abstract. Never add numbers, names or results that it does not contain.<|im_end|>\n' +
      '<|im_start|>user\nTitle: ' + clean(plain(paper.title)) + '\nAbstract: ' + clean(text) +
      '\n\nExplain this paper to ' + levels[level] + '. Write one paragraph of four short sentences in your own words: the problem, the idea, how it works, and what the authors found.' +
      (focus.length ? ' Pay attention to: ' + focus.join(', ') + '.' : '') +
      ' /no_think<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n';
  }
  const numbers = s => (s.match(/\d+(?:[.,]\d+)*/g) || []).map(n => n.replace(/,(?=\d{3}\b)/g, ''));
  // Acronyms, CamelCase and names with digits, such as CLIP, StyleGAN or COCO-20i.
  const names = s => (s.match(/[A-Za-z][\w+-]*/g) || []).filter(w => /[A-Z].*[A-Z]|[A-Za-z]\d/.test(w)).map(w => w.toLowerCase().replace(/s$/, ''));
  function supported(sentence, text) {
    const known = new Set(numbers(text)), low = text.toLowerCase();
    return numbers(sentence).every(n => known.has(n)) && names(sentence).every(n => low.includes(n));
  }

  let state = {level: 'New', seen: {}}, interests = () => [], job = null;
  try { const s = JSON.parse(localStorage.getItem(key)); if (levels[s?.level] && s.seen) state = s; } catch {}
  function remember(id, text) {
    delete state.seen[id]; if (text) state.seen[id] = text;
    for (const old of Object.keys(state.seen).slice(0, -40)) delete state.seen[old];
    try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
  }
  async function wasm(signal) {
    const cache = await caches.open(store);
    let hit = await cache.match(runtime);
    if (!hit) {
      const r = await fetch(runtime, {signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
      if (!r.ok) throw Error('runtime');
      const body = await r.arrayBuffer(), sum = await crypto.subtle.digest('SHA-256', body);
      if (Array.from(new Uint8Array(sum), b => b.toString(16).padStart(2, '0')).join('') !== digest) throw Error('integrity');
      hit = new Response(body, {headers: {'Content-Type': 'application/wasm'}});
      await cache.put(runtime, hit.clone());
    }
    return URL.createObjectURL(await hit.blob());
  }
  const engine = async url => {
    const {Wllama} = await import('./vendor/wllama-4.1.0.js');
    return new Wllama({default: url}, {suppressNativeLog: true, allowOffline: true});
  };
  async function installed() {
    try { return !!localStorage.getItem(key + '.ready') && !!await (await caches.open(store)).match(runtime); } catch { return false; }
  }
  async function remove() {
    stop();
    try { await (await engine('')).cacheManager.delete(model); } catch {}
    try { localStorage.removeItem(key + '.ready'); await caches.delete(store); } catch {}
  }
  // Calls say(sentence) for every sentence that passes the check. Returns how many were left out.
  async function write(paper, level, {signal, status, say}) {
    let url, ai, left = 0, buffer = '';
    const text = source(paper), whole = paper.title + ' ' + text, told = new Set();
    const pass = s => {
      s = s.replace(/[*#]+/g, '').trim();
      if (!/[.!?]$/.test(s) || s.length < 15) return;                       // cut off by the length limit
      if (told.has(s.toLowerCase())) return;
      told.add(s.toLowerCase());
      if (supported(s, whole)) say(s); else left++;
    };
    try {
      status('Getting the engine…');
      url = await wasm(signal); ai = await engine(url);
      navigator.storage?.persist?.().catch(() => {});
      await ai.loadModelFromUrl(model, {n_ctx: 1024, n_batch: 256, signal,
        progressCallback: ({loaded, total: all}) => { if (all) status('Downloading the model · ' + Math.floor(100 * loaded / all) + '% · once only'); }});
      try { localStorage.setItem(key + '.ready', '1'); } catch {}
      signal.throwIfAborted();
      status('Reading the abstract on your device…');
      const stream = await ai.createCompletion({prompt: prompt(paper, level, interests()), max_tokens: 190, temperature: .3, top_p: .8, top_k: 20,
        repeat_penalty: 1.1, stream: true, abortSignal: signal});
      for await (const part of stream) {
        signal.throwIfAborted();
        buffer += part.choices?.[0]?.text || '';
        const rows = split(buffer);
        buffer = rows.pop();
        rows.forEach(pass);
      }
      pass(buffer);
      return left;
    } finally {
      try { await ai?.exit(); } catch {}
      if (url) URL.revokeObjectURL(url);
    }
  }
  function stop() { job?.abort(); job = null; }

  // The card at the top of Scholar → Brief.
  function card(box, paper) {
    if (paper.type !== 'paper' || source(paper).length < 200) return;
    const make = (tag, text, cls) => { const el = document.createElement(tag); if (text) el.textContent = text; if (cls) el.className = cls; return el; };
    const root = make('article', '', 'explain'), pick = make('div', '', 'explainPick'), out = make('div'), note = make('small'), go = make('button', 'Explain simply'), drop = make('button', 'Remove the model');
    out.setAttribute('aria-live', 'polite'); note.setAttribute('role', 'status');
    go.type = drop.type = 'button'; go.className = 'explainGo'; drop.hidden = true;
    const id = () => paper.id + '|' + state.level;
    const footer = left => 'Written on this device from the abstract. Small models make mistakes, so check the paper.' + (left ? ' ' + left + (left > 1 ? ' sentences were' : ' sentence was') + ' left out: not supported by the abstract.' : '');
    async function idle() {
      const saved = state.seen[id()], ready = await installed();
      if (job) return;
      for (const b of pick.children) b.setAttribute('aria-pressed', String(b.textContent === state.level));
      out.replaceChildren(...(saved ? [make('p', saved)] : []));
      note.textContent = saved ? footer(0) : ready ? 'Runs on this device, also offline.' : 'Downloads ' + Math.round(total / 1e6) + ' MB once, then works offline. Wi-Fi recommended. Nothing you read is sent.';
      go.textContent = saved ? 'Write it again' : ready ? 'Explain simply' : 'Download and explain';
      drop.hidden = !ready;
    }
    for (const level of Object.keys(levels)) {
      const b = make('button', level); b.type = 'button';
      b.onclick = () => { stop(); state.level = level; remember(''); idle(); };
      pick.append(b);
    }
    drop.onclick = async () => { await remove(); idle(); };
    go.onclick = async () => {
      if (job) { stop(); return idle(); }
      if (navigator.deviceMemory < 3) { note.textContent = 'This device has too little memory for the model. The passages below still work.'; return; }
      const mine = job = new AbortController(), at = id(), level = state.level, p = make('p');
      out.replaceChildren(p); go.textContent = 'Stop'; drop.hidden = true;
      try {
        const left = await write(paper, level, {signal: mine.signal, status: s => { if (job === mine) note.textContent = s; }, say: s => { if (job === mine) p.append((p.textContent ? ' ' : '') + s); }});
        if (job !== mine) return;
        job = null;
        if (p.textContent) remember(at, p.textContent);
        await idle();
        note.textContent = p.textContent ? footer(left) : 'Nothing passed the check against the abstract. Try another level, or read the passages below.';
      } catch (e) {
        if (job !== mine) return;
        job = null;
        await idle();
        note.textContent = !navigator.onLine ? 'You are offline and the model is not here yet.' : /quota/i.test(e.name + e.message) ? 'Not enough free storage for the model.' :
          'The model could not run here. Try again, or use Chrome on Android or a computer. A download continues where it stopped.';
      }
    };
    root.append(make('h3', 'Explain simply'), pick, out, go, drop, note);
    box.append(root); idle();
  }
  return {card, stop, write, prompt, supported, source, split, levels, model, runtime, get busy() { return !!job; }, set interests(f) { interests = f; }};
})();
