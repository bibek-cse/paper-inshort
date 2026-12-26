// PaperInShot • diagonal LinUCB approximation for sparse, binary topic features.
// Each slot holds a count and a signed reward sum. No paper text is stored.
window.createPaperPolicy = function (tokens, storage) {
  const key = 'pis.bandit.1', size = 2048;
  const counts = new Uint8Array(size), rewards = new Int16Array(size);
  let updates = 0;
  try {
    const state = JSON.parse(storage.getItem(key));
    if (state && state.c?.length === size && state.r?.length === size &&
        Number.isSafeInteger(state.n) && state.n > 0) {
      counts.set(state.c);
      rewards.set(state.r);
      updates = state.n;
    }
  } catch { /* A private or damaged store starts cold. */ }

  function features(paper) {
    const tags = Array.isArray(paper.tags) ? paper.tags.slice(0, 6).join(' ') : '';
    const words = tokens(tags + ' ' + paper.title).slice(0, 20);
    if (paper.domain) words.push('@' + paper.domain);
    const slots = new Set();
    for (const word of words) {
      let hash = 2166136261;
      for (let i = 0; i < word.length; i++)
        hash = Math.imul(hash ^ word.charCodeAt(i), 16777619);
      slots.add(hash & (size - 1));
    }
    return slots;
  }

  function feedback(paper, reward) {
    if (paper.type !== 'paper') return;
    const slots = features(paper);
    if (!slots.size) return;
    for (const i of slots) {
      // Discount older evidence for frequent features and prevent overflow.
      if (counts[i] >= 64) {
        counts[i] >>= 1;
        rewards[i] = Math.round(rewards[i] / 2);
      }
      counts[i]++;
      rewards[i] += reward;
    }
    updates++;
    try {
      storage.setItem(key, JSON.stringify({n: updates, c: Array.from(counts), r: Array.from(rewards)}));
    } catch { /* Keep learning in memory when storage is full. */ }
  }

  function bonus(paper) {
    const slots = features(paper);
    if (!slots.size) return 0;
    let estimate = 0, variance = 0;
    for (const i of slots) {
      const inv = 1 / (1 + counts[i]);
      estimate += rewards[i] * inv;
      variance += inv;
    }
    // Normalize for title length. Unfamiliar topics get a small exploration bonus.
    return 6 * estimate / Math.sqrt(slots.size) + 2 * Math.sqrt(variance / slots.size);
  }

  function reset() {
    updates = 0;
    counts.fill(0);
    rewards.fill(0);
    try { storage.removeItem(key); } catch {}
  }
  return { feedback, bonus, reset, get updates() { return updates; } };
};
