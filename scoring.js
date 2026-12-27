/* Motor de gustos y selección. No es machine learning: son pesos con tope y reglas claras. */

function qvShuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function qvClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

const Weights = {
  VERSION: 6,
  all() { return Store.get('weights', {}); },

  // Los gustos se guardan POR TEMÁTICA: "giro final" en misterio no empuja en comedia.
  contextsForSearch(genreIds) {
    return genreIds && genreIds.length ? genreIds.map(String) : ['_any'];
  },
  contextsForRating(requested, movieGenres) {
    if (!requested || !requested.length) return ['_any'];
    const inter = requested.filter(function (g) { return movieGenres.indexOf(g) !== -1; });
    return (inter.length ? inter : requested).map(String);
  },

  // Gustos activos para esta búsqueda (los más fuertes primero).
  topTags(genreIds, n) {
    const w = this.all();
    const ctxs = this.contextsForSearch(genreIds);
    const res = [];
    QV.TAGS.forEach(function (tag) {
      let best = 0;
      ctxs.forEach(function (c) {
        const v = (w[c] && w[c][tag.id]) || 0;
        if (v > best) best = v;
      });
      if (best >= QV.W_ACTIVE) res.push({ tag: tag, weight: best });
    });
    res.sort(function (a, b) { return b.weight - a.weight; });
    return res.slice(0, n);
  },

  // 4-5★ suma, 1-2★ resta, 3★ no mueve nada.
  update(ctxs, tagIds, stars) {
    if (!tagIds.length || stars === 3) return;
    const delta = stars >= 4 ? 1 : -1;
    const w = this.all();
    ctxs.forEach(function (c) {
      w[c] = w[c] || {};
      tagIds.forEach(function (t) {
        w[c][t] = qvClamp((w[c][t] || 0) + delta, QV.W_MIN, QV.W_MAX);
      });
    });
    Store.set('weights', w);
  },

  // Cada DECAY_EVERY días de uso distintos, los pesos pierden fuerza para que el perfil no se fosilice.
  decayIfNewDay() {
    const today = new Date().toISOString().slice(0, 10);
    const meta = Store.get('sessionMeta', { day: null, count: 0 });
    if (meta.day === today) return;
    meta.day = today;
    meta.count += 1;
    if (meta.count % QV.DECAY_EVERY === 0) {
      const w = this.all();
      Object.keys(w).forEach(function (c) {
        Object.keys(w[c]).forEach(function (t) {
          w[c][t] *= QV.DECAY_FACTOR;
          if (Math.abs(w[c][t]) < 0.2) delete w[c][t];
        });
        if (!Object.keys(w[c]).length) delete w[c];
      });
      Store.set('weights', w);
    }
    Store.set('sessionMeta', meta);
  },

  // Edición manual, etiqueta a etiqueta
  setWeight(ctx, tagId, value) {
    const w = this.all();
    w[ctx] = w[ctx] || {};
    w[ctx][tagId] = qvClamp(value, QV.W_MIN, QV.W_MAX);
    Store.set('weights', w);
  },
  remove(ctx, tagId) {
    const w = this.all();
    if (!w[ctx]) return;
    delete w[ctx][tagId];
    if (!Object.keys(w[ctx]).length) delete w[ctx];
    Store.set('weights', w);
  },

  reset() { Store.remove('weights'); }
};

// Mezcla al azar con pesos (Efraimidis-Spirakis): un peso mayor sale antes con más probabilidad.
function qvWeightedShuffle(arr, wf) {
  return arr.map(function (x) { return { x: x, k: Math.pow(Math.random(), 1 / Math.max(wf(x), 0.0001)) }; })
    .sort(function (a, b) { return b.k - a.k; })
    .map(function (o) { return o.x; });
}
// El peso de un grupo (EE. UU., Europa...) se reparte entre sus candidatos: así el reparto final lo manda
// el peso del grupo y no el tamaño de su lista.
function qvGroupWeightFn(list, gw) {
  const cnt = {};
  list.forEach(function (m) { const g = m._group || '_'; cnt[g] = (cnt[g] || 0) + 1; });
  return function (m) { const g = m._group || '_'; return ((gw && gw[g]) || 1) / cnt[g]; };
}

// Memoria de lo ya mostrado (persistente). Guarda "tipo:id" y también "título+año" para que el mismo
// título con otro id no se cuele. Caduca a los SEEN_DAYS días.
const Seen = {
  load() {
    const s = Store.get('seen', {});
    const cut = Date.now() - QV.SEEN_DAYS * 86400000;
    let changed = false;
    Object.keys(s).forEach(function (k) { if (s[k] < cut) { delete s[k]; changed = true; } });
    if (changed) Store.set('seen', s);
    return s;
  },
  keys() { return Object.keys(this.load()); },
  add(movies) {
    const s = this.load();
    const now = Date.now();
    movies.forEach(function (m) { s[m._key] = now; if (m._tk) s[m._tk] = now; });
    Store.set('seen', s);
  },
  count() { return Object.keys(this.load()).filter(function (k) { return k.indexOf('t:') !== 0; }).length; },
  clear() { Store.remove('seen'); }
};

const Picker = {
  // Reparte las propuestas: mínimo EXPLORE_MIN sin boost de gustos, máximo MAX_BOOSTED con boost.
  // groupWeights reparte por origen (p. ej. {us: 3, eu: 1.2}). Nunca devuelve dos veces el mismo título.
  pick(general, boosted, excluded, n, groupWeights) {
    const ok = function (m) { return !excluded.has(m._key) && !(m._tk && excluded.has(m._tk)); };
    const bOk = boosted.filter(ok);
    const bKeys = new Set(boosted.map(function (m) { return m._key; }));
    const gOk = general.filter(function (m) { return ok(m) && !bKeys.has(m._key); });
    const B = qvWeightedShuffle(bOk, qvGroupWeightFn(bOk, groupWeights));
    const G = qvWeightedShuffle(gOk, qvGroupWeightFn(gOk, groupWeights));

    const out = [], usedKeys = new Set(), usedTk = new Set();
    const push = function (m, kind) {
      if (usedKeys.has(m._key) || (m._tk && usedTk.has(m._tk))) return false;
      usedKeys.add(m._key); if (m._tk) usedTk.add(m._tk);
      out.push({ movie: m, kind: kind });
      return true;
    };
    const draw = function (arr, kind, limit) {
      let added = 0;
      while (arr.length && added < limit && out.length < n) { if (push(arr.shift(), kind)) added++; }
    };

    draw(G, 'explore', QV.EXPLORE_MIN);
    draw(B, 'match', Math.min(QV.MAX_BOOSTED, n - out.length));
    draw(G, 'explore', n);
    draw(B, 'match', n);        // solo si no queda otra cosa
    return qvShuffle(out);
  }
};
