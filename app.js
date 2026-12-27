/* Controlador de la interfaz. */
(function () {
  'use strict';
  window.__QV_APP_VERSION = 6;

  // Si un elemento no existe (index.html desactualizado), devuelve uno suelto en vez de lanzar un error
  // que dejaría TODOS los botones muertos. El aviso de versión de index.html explica qué falta.
  const $ = function (s) { return document.querySelector(s) || document.createElement('div'); };
  const $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  const esc = function (s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const SCREENS = ['onboarding', 'form', 'results', 'pending', 'settings'];

  const state = {
    screen: null, stack: [],
    duration: 9999, media: 'both', minRating: 7, genres: new Set(), genreList: [],
    query: null, pool: null, shown: new Set(), busy: false,
    ratingItem: null, ratingStars: 0, ratingTags: new Set()
  };

  /* ---------- utilidades ---------- */
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }

  function explain(e) {
    switch (e && e.message) {
      case 'BAD_KEY': return 'La clave de TMDB no es válida. Revisadla en Ajustes.';
      case 'NETWORK': return 'No hay conexión con TMDB. Comprobad internet.';
      case 'NO_KEY': return 'Falta la clave de TMDB (Ajustes).';
      default: return 'Algo falló al hablar con TMDB (' + ((e && e.message) || 'error') + ').';
    }
  }

  function fmtRuntime(min) {
    if (!min) return '';
    const h = Math.floor(min / 60), m = min % 60;
    return h ? h + 'h' + (m ? ' ' + m + 'min' : '') : m + 'min';
  }

  // Los ids de película y de serie se pueden repetir: la identidad es "tipo:id".
  // Lo guardado antes de que existieran las series no tiene tipo y se trata como película.
  function keyOf(type, id) { return (type || 'movie') + ':' + id; }

  function metaLine(o) {
    const parts = [];
    if (o.year) parts.push(o.year);
    if (o.vote) parts.push('★ ' + Number(o.vote).toFixed(1));
    if (o.type === 'tv') {
      if (o.seasons) parts.push(o.seasons + ' temp.');
      if (o.runtime) parts.push('~' + o.runtime + ' min/cap.');
    } else if (o.runtime) {
      parts.push(fmtRuntime(o.runtime));
    }
    return parts.join(' · ');
  }

  // Normaliza el detalle de TMDB (película o serie) a una sola forma.
  function normalize(type, d) {
    const isTv = type === 'tv';
    const ep = (d.episode_run_time && d.episode_run_time.length ? d.episode_run_time[0] : 0) ||
               (d.last_episode_to_air && d.last_episode_to_air.runtime) || 0;
    return {
      type: type, id: d.id,
      title: isTv ? d.name : d.title,
      year: ((isTv ? d.first_air_date : d.release_date) || '').slice(0, 4),
      runtime: isTv ? ep : (d.runtime || 0),
      seasons: isTv ? (d.number_of_seasons || 0) : 0,
      vote: d.vote_average || 0,
      tk: titleKey(isTv ? (d.original_name || d.name) : (d.original_title || d.title),
                   ((isTv ? d.first_air_date : d.release_date) || '').slice(0, 4)),
      poster: d.poster_path || '',
      overview: d.overview || '',
      genres: (d.genres || []).map(function (g) { return g.id; }),
      genreNames: (d.genres || []).map(function (g) { return g.name; }),
      raw: d
    };
  }

  // Géneros de la serie/película expresados como géneros de película (para los gustos por temática)
  function asMovieGenres(type, ids) {
    if (type !== 'tv') return ids.slice();
    const out = [];
    ids.forEach(function (id) {
      (QV.TV_TO_MOVIE[id] || []).forEach(function (m) { if (out.indexOf(m) === -1) out.push(m); });
    });
    return out;
  }

  // Temáticas elegidas (ids de película) -> ids de género para cada tipo
  function genresFor(type, ids) {
    if (type !== 'tv') return ids.slice();
    const out = [];
    ids.forEach(function (id) {
      (QV.MOVIE_TO_TV[id] || []).forEach(function (t) { if (out.indexOf(t) === -1) out.push(t); });
    });
    return out;
  }

  // Identidad por título+año (en minúsculas, sin acentos ni signos). Evita que el MISMO título con otro id
  // de TMDB (duplicados, ediciones) salga dos veces.
  function titleKey(original, year) {
    const base = String(original || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    return base ? 't:' + base + '|' + (year || '') : '';
  }
  function poolTk(m, type) {
    const isTv = type === 'tv';
    return titleKey(isTv ? (m.original_name || m.name) : (m.original_title || m.title),
                    String((isTv ? m.first_air_date : m.release_date) || '').slice(0, 4));
  }

  // Red de seguridad del origen: el servidor ya filtra por país, pero si no lo hiciera (en series la
  // documentación de TMDB es poco clara), aquí se descarta lo que no sea del grupo pedido.
  function originOk(m, src) {
    if (!src || src.group === 'world') return true;
    const oc = Array.isArray(m.origin_country) ? m.origin_country : [];
    if (oc.length) {
      return src.group === 'us' ? oc.indexOf('US') !== -1
                                : oc.some(function (c) { return QV.EU_COUNTRIES.indexOf(c) !== -1; });
    }
    const lang = m.original_language;
    if (lang) return src.group === 'us' ? lang === 'en' : (lang === 'en' || QV.EU_LANGS.indexOf(lang) !== -1);
    return true;
  }

  // Descartes que no dependen del servidor: animación si no la pedís, y programas que no son "ver en pareja".
  function keep(m, type, selected, src) {
    const g = m.genre_ids || [];
    const minYear = state.query && state.query.minYear;
    const minRating = state.query && state.query.minRating;
    if (minRating && typeof m.vote_average === 'number' && m.vote_average < minRating) return false;
    if (!originOk(m, src)) return false;
    if (minYear) {
      const y = Number(String(m.release_date || m.first_air_date || '').slice(0, 4));
      if (!y || y < minYear) return false;
    }
    if (selected.indexOf(QV.ANIMATION_GENRE) === -1 && g.indexOf(QV.ANIMATION_GENRE) !== -1) return false;
    if (type === 'tv') {
      if (g.some(function (x) { return QV.TV_EXCLUDED_GENRES.indexOf(x) !== -1; })) return false;
      if (selected.indexOf(QV.FAMILY_GENRE) === -1 && g.indexOf(QV.KIDS_GENRE) !== -1) return false;
    }
    return true;
  }

  function decorate(m, type, tagLabel, src) {
    const out = Object.assign({}, m, { _type: type, _key: keyOf(type, m.id), _tk: poolTk(m, type), _group: src ? src.group : '' });
    if (tagLabel) out._tag = tagLabel;
    return out;
  }

  /* ---------- navegación ---------- */
  function syncNav(name) {
    const map = { form: 'home', results: 'home', pending: 'pending', settings: 'settings' };
    $('#bottom-nav').hidden = (name === 'onboarding');
    $$('#bottom-nav .nav-item').forEach(function (b) { b.classList.toggle('is-active', b.dataset.nav === map[name]); });
  }

  function show(name, push) {
    if (push !== false && state.screen && state.screen !== name) state.stack.push(state.screen);
    state.screen = name;
    SCREENS.forEach(function (s) { $('#screen-' + s).hidden = (s !== name); });
    $('#btn-back').hidden = (name === 'form' || name === 'onboarding');
    window.scrollTo(0, 0);
    syncNav(name);
    renderPendingWidget();
    if (name === 'form') renderPendingWidget();
    if (name === 'pending') renderPending();
    if (name === 'settings') renderSettings();
  }
  function goBack() { show(state.stack.pop() || 'form', false); }
  function goHome() { state.stack = []; show('form', false); }

  /* ---------- formulario ---------- */
  function renderDurations() {
    $$('#duration-chips .chip').forEach(function (c) {
      c.classList.toggle('is-active', Number(c.dataset.duration) === state.duration);
    });
  }

  function renderMedia() {
    $$('#media-chips .chip').forEach(function (c) {
      c.classList.toggle('is-active', c.dataset.media === state.media);
    });
    $('#media-hint').hidden = state.media === 'movie';
    // En "solo series", las temáticas que no existen en series se ven apagadas
    $$('#genre-chips .chip').forEach(function (c) {
      const none = state.media === 'tv' && (QV.MOVIE_TO_TV[Number(c.dataset.id)] || []).length === 0;
      c.classList.toggle('is-dim', none);
    });
  }

  async function loadGenres() {
    const box = $('#genre-chips');
    const err = $('#form-error');
    try {
      state.genreList = (await TMDB.genres()).filter(function (g) { return g.id !== 10770; });
    } catch (e) {
      err.textContent = explain(e); err.hidden = false; return;
    }
    box.innerHTML = '';
    state.genreList.forEach(function (g) {
      const b = document.createElement('button');
      b.className = 'chip' + (state.genres.has(g.id) ? ' is-active' : '');
      b.textContent = g.name;
      b.dataset.id = g.id;
      b.addEventListener('click', function () {
        if (state.genres.has(g.id)) state.genres.delete(g.id); else state.genres.add(g.id);
        b.classList.toggle('is-active');
      });
      box.appendChild(b);
    });
    renderMedia();
  }

  function renderPendingWidget() {
    const n = Store.get('pending', []).length;
    $('#nav-badge').hidden = n === 0;
    $('#nav-badge').textContent = n;
    const w = $('#pending-widget');
    w.hidden = n === 0;
    if (n) $('#btn-view-pending').textContent = '🎬 ' + n + (n === 1 ? ' pendiente de puntuar' : ' pendientes de puntuar');
  }

  /* ---------- búsqueda ---------- */
  function getOrigins() {
    const s = Store.get('settings', {});
    return Object.assign({ us: true, eu: true, world: false }, s.origins || {});
  }

  async function startSearch() {
    const err = $('#form-error');
    err.hidden = true;
    const settings = Store.get('settings', { platforms: [] });
    if (!settings.platforms || !settings.platforms.length) {
      err.textContent = 'Antes de buscar, marcad vuestras plataformas en Ajustes (⚙ arriba a la derecha).';
      err.hidden = false; return;
    }
    const origins = getOrigins();
    if (!origins.us && !origins.eu && !origins.world) {
      err.textContent = 'Marcad al menos un origen (Estados Unidos, Europa…) en Ajustes.';
      err.hidden = false; return;
    }
    const genreIds = Array.from(state.genres);
    if (state.media === 'tv' && genreIds.length && !genresFor('tv', genreIds).length) {
      err.textContent = 'Esas temáticas no existen en series (terror, romance, música e historia solo hay en películas). Elegid otras o cambiad el formato.';
      err.hidden = false; return;
    }
    state.query = {
      maxRuntime: state.duration, genreIds: genreIds, providerIds: settings.platforms, media: state.media,
      minYear: settings.minYear || null, minRating: state.minRating, origins: origins
    };
    state.pool = null;
    state.shown = new Set();
    Store.set('lastDuration', state.duration);
    Store.set('lastMedia', state.media);
    Store.set('lastMinRating', state.minRating);
    show('results');
    await loadRound();
  }

  // Lo que no debe salir: lo ya mostrado en esta búsqueda, lo ya elegido/puntuado y (si se pide) lo mostrado
  // en los últimos días. Cada título cuenta por "tipo:id" y por "título+año".
  function excludedIds(withMemory) {
    const ids = new Set(state.shown);
    Store.get('ratings', []).forEach(function (r) { ids.add(keyOf(r.type, r.id)); if (r.tk) ids.add(r.tk); });
    Store.get('pending', []).forEach(function (p) { ids.add(keyOf(p.type, p.id)); if (p.tk) ids.add(p.tk); });
    if (withMemory) Seen.keys().forEach(function (k) { ids.add(k); });
    return ids;
  }

  function baseOpts(src) {
    const q = state.query;
    return {
      type: src.type, genreIds: src.genreIds, maxRuntime: q.maxRuntime, providerIds: q.providerIds,
      minVotes: src.minVotes, minYear: q.minYear, minRating: q.minRating, originCountry: src.country
    };
  }

  function addGeneral(P, src, results) {
    results.forEach(function (m) {
      if (!keep(m, src.type, state.query.genreIds, src)) return;
      const d = decorate(m, src.type, null, src);
      if (P.general.some(function (g) { return g._key === d._key || (d._tk && g._tk === d._tk); })) return;
      P.general.push(d);
    });
  }

  // Un fallo "normal" de una fuente (p. ej. un país sin datos) no debe tumbar toda la búsqueda.
  async function safe(fn) {
    try { return await fn(); }
    catch (e) { if (e.message === 'BAD_KEY' || e.message === 'NETWORK' || e.message === 'NO_KEY') throw e; return null; }
  }

  async function ensurePool(withMemory) {
    const q = state.query;
    if (!state.pool) {
      const P = state.pool = { general: [], boosted: [], sources: [], topTags: [] };
      P.topTags = Weights.topTags(q.genreIds, QV.MAX_BOOSTED);

      // Una fuente por (formato × país de origen). EE. UU. y Europa filtran por país en el servidor.
      const types = q.media === 'both' ? ['movie', 'tv'] : [q.media];
      types.forEach(function (type) {
        const g = genresFor(type, q.genreIds);
        if (q.genreIds.length && !g.length) return;   // esa temática no existe en series
        Object.keys(QV.ORIGINS).forEach(function (group) {
          if (!q.origins[group]) return;
          const countries = QV.ORIGINS[group].countries;
          (countries.length ? countries : ['']).forEach(function (c) {
            P.sources.push({ type: type, group: group, country: c, genreIds: g,
                             minVotes: type === 'tv' ? QV.MIN_VOTES_TV : QV.MIN_VOTES, queue: [] });
          });
        });
      });

      await Promise.all(P.sources.map(async function (src) {
        let first = await safe(function () { return TMDB.discover(Object.assign(baseOpts(src), { page: 1 })); });
        if (first && !(first.results || []).length) {
          src.minVotes = src.type === 'tv' ? QV.MIN_VOTES_TV_RELAXED : QV.MIN_VOTES_RELAXED;
          first = await safe(function () { return TMDB.discover(Object.assign(baseOpts(src), { page: 1 })); });
        }
        first = first || { results: [], total_pages: 1 };
        addGeneral(P, src, first.results || []);
        const total = Math.min(first.total_pages || 1, QV.MAX_PAGES);
        const pages = [];
        for (let p = 2; p <= total; p++) pages.push(p);
        src.queue = qvShuffle(pages);
      }));

      for (const t of P.topTags) {
        const ids = await TMDB.keywordIds(t.tag);
        if (!ids.length) continue;
        await Promise.all(P.sources.map(async function (src) {
          const r = await safe(function () { return TMDB.discover(Object.assign(baseOpts(src), { page: 1, keywordIds: ids })); });
          ((r && r.results) || []).forEach(function (m) {
            if (!keep(m, src.type, q.genreIds, src)) return;
            const d = decorate(m, src.type, t.tag.label, src);
            if (!P.boosted.some(function (b) { return b._key === d._key || (d._tk && b._tk === d._tk); })) P.boosted.push(d);
          });
        }));
      }
    }

    // Mantener un colchón de candidatos (carga más páginas de cada fuente si hace falta)
    const P = state.pool;
    const available = function () {
      const ex = excludedIds(withMemory);
      return P.general.filter(function (m) { return !ex.has(m._key) && !(m._tk && ex.has(m._tk)); }).length;
    };
    let guard = 0;
    while (available() < QV.POOL_MIN && P.sources.some(function (s) { return s.queue.length; }) && guard++ < 25) {
      await Promise.all(P.sources.filter(function (s) { return s.queue.length; }).map(async function (src) {
        const r = await safe(function () { return TMDB.discover(Object.assign(baseOpts(src), { page: src.queue.shift() })); });
        if (r) addGeneral(P, src, r.results || []);
      }));
    }
  }

  // Lo que TMDB filtra mal (duración) o lo que solo se sabe con el detalle, se comprueba aquí.
  function verify(n) {
    const q = state.query;
    if (!n.title) return false;
    if (q.maxRuntime < 9999 && n.runtime && n.runtime > q.maxRuntime) return false;   // duración real
    if (q.minRating && n.vote < q.minRating) return false;
    return true;
  }

  // Reúne RESULTS_PER_ROUND propuestas válidas. Si alguna no pasa la comprobación, coge otras.
  // Primero respeta la memoria de los últimos días; solo si no queda nada nuevo, la relaja.
  async function collectRound() {
    const target = QV.RESULTS_PER_ROUND;
    const gw = {};
    Object.keys(QV.ORIGINS).forEach(function (g) { gw[g] = QV.ORIGINS[g].weight; });
    const out = [];
    for (const withMemory of [true, false]) {
      for (let attempt = 0; attempt < 4 && out.length < target; attempt++) {
        await ensurePool(withMemory);
        const picks = Picker.pick(state.pool.general, state.pool.boosted, excludedIds(withMemory), target - out.length, gw);
        if (!picks.length) break;
        picks.forEach(function (p) { state.shown.add(p.movie._key); if (p.movie._tk) state.shown.add(p.movie._tk); });
        const det = await Promise.all(picks.map(function (p) {
          return TMDB.details(p.movie._type, p.movie.id)
            .then(function (d) { return Object.assign({}, p, { n: normalize(p.movie._type, d) }); })
            .catch(function () { return null; });
        }));
        det.filter(function (x) { return x && verify(x.n); }).forEach(function (x) {
          if (!out.some(function (o) { return o.n.tk && o.n.tk === x.n.tk; })) out.push(x);
        });
      }
      if (out.length >= target) break;
    }
    return out;
  }

  async function loadRound() {
    if (state.busy) return;
    state.busy = true;
    const list = $('#results-list');
    const actions = $('#results-actions');
    list.innerHTML = '<p class="muted">Buscando propuestas…</p>';
    actions.hidden = true;
    try {
      const items = await collectRound();
      if (!items.length) {
        list.innerHTML = '<p class="muted">No quedan más propuestas con ese filtro. Probad con una valoración mínima más baja, otro formato, más temáticas o más plataformas.</p>';
        $('#btn-reroll').hidden = true; actions.hidden = false;
        return;
      }
      Seen.add(items.map(function (x) { return x.movie; }));
      renderResults(items);
      $('#btn-reroll').hidden = false; actions.hidden = false;
    } catch (e) {
      list.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'error-msg'; p.textContent = explain(e);
      list.appendChild(p);
      $('#btn-reroll').hidden = false; actions.hidden = false;
    } finally {
      state.busy = false;
    }
  }

  function providerBadges(d) {
    const sel = new Set(Store.get('settings', { platforms: [] }).platforms);
    const wp = d['watch/providers'] && d['watch/providers'].results && d['watch/providers'].results[QV.REGION];
    const flat = (wp && wp.flatrate) || [];
    return flat.filter(function (p) { return sel.has(p.provider_id); }).map(function (p) { return p.provider_name; });
  }

  function ticketHTML(o) {
    const poster = o.poster
      ? '<img class="ticket-poster" src="' + QV.IMG_BASE + esc(o.poster) + '" alt="" loading="lazy">'
      : '<div class="ticket-poster ticket-poster-ph">🎬</div>';
    const meta = esc(o.meta).replace(/★ ([\d.]+)/, '<span class="rate">★ $1</span>');
    const genres = (o.genres && o.genres.length)
      ? '<div class="pill-row">' + o.genres.slice(0, 3).map(function (g) { return '<span class="gpill">' + esc(g) + '</span>'; }).join('') + '</div>'
      : '';
    return poster +
      '<div class="ticket-body">' +
        '<div class="ticket-title">' + esc(o.title) + '</div>' +
        '<div class="ticket-meta">' + meta + '</div>' +
        genres +
        (o.synopsis ? '<p class="ticket-synopsis">' + esc(o.synopsis) + '</p>' : '') +
        (o.synopsis && o.synopsis.length > 110 ? '<button class="ticket-more" data-act="more">Leer sinopsis completa ▾</button>' : '') +
        (o.badges ? '<div class="badge-row">' + o.badges + '</div>' : '') +
        '<div class="ticket-actions">' + o.actions + '</div>' +
      '</div>';
  }

  function renderResults(items) {
    const list = $('#results-list');
    list.innerHTML = '';
    if (!items.length) { list.innerHTML = '<p class="muted">No se pudieron cargar los detalles. Probad con "otras 5".</p>'; return; }
    const showReasons = state.pool && state.pool.topTags.length > 0;
    items.forEach(function (it) {
      const n = it.n;
      const typeBadge = '<span class="badge badge--type">' + (n.type === 'tv' ? 'Serie' : 'Película') + '</span>';
      const provs = providerBadges(n.raw).map(function (name) { return '<span class="badge">' + esc(name) + '</span>'; }).join('');
      let reason = '';
      if (showReasons) {
        reason = it.kind === 'match'
          ? '<span class="badge badge--match">Os va: ' + esc(it.movie._tag || '') + '</span>'
          : '<span class="badge badge--explore">Algo distinto</span>';
      }
      const el = document.createElement('article');
      el.className = 'ticket';
      el.innerHTML = ticketHTML({
        poster: n.poster, title: n.title, meta: metaLine(n), genres: n.genreNames,
        badges: typeBadge + provs + reason, synopsis: n.overview,
        actions: '<button class="ticket-cta">Esta, la vemos</button>'
      });
      el.querySelector('.ticket-cta').addEventListener('click', function (e) { e.stopPropagation(); choose(n); });
      const more = el.querySelector('[data-act="more"]');
      const toggle = function () {
        const open = el.classList.toggle('is-open');
        if (more) more.textContent = open ? 'Ocultar sinopsis ▴' : 'Leer sinopsis completa ▾';
      };
      if (more) { el.classList.add('is-tappable'); el.addEventListener('click', toggle); }
      list.appendChild(el);
    });
  }

  function choose(n) {
    const pending = Store.get('pending', []);
    if (!pending.some(function (p) { return keyOf(p.type, p.id) === keyOf(n.type, n.id); })) {
      pending.push({
        type: n.type, id: n.id, title: n.title, year: n.year,
        runtime: n.runtime, seasons: n.seasons, poster: n.poster, vote: n.vote, tk: n.tk,
        context: state.query ? state.query.genreIds : [],
        movieGenres: asMovieGenres(n.type, n.genres)
      });
      Store.set('pending', pending);
    }
    $('#chosen-title').textContent = n.title;
    $('#modal-chosen').hidden = false;
  }

  /* ---------- pendientes y valoración ---------- */
  function renderPending() {
    const list = $('#pending-list');
    const pending = Store.get('pending', []);
    list.innerHTML = '';
    $('#pending-empty').hidden = pending.length > 0;
    pending.forEach(function (p) {
      const typeBadge = '<span class="badge badge--type">' + (p.type === 'tv' ? 'Serie' : 'Película') + '</span>';
      const el = document.createElement('article');
      el.className = 'ticket';
      el.innerHTML = ticketHTML({
        poster: p.poster, title: p.title, meta: metaLine(p),
        badges: typeBadge, synopsis: '',
        actions: '<button class="ticket-cta" data-act="rate">Puntuar</button><button class="ticket-link" data-act="drop">No la vimos</button>'
      });
      el.querySelector('[data-act="rate"]').addEventListener('click', function () { openRate(p); });
      el.querySelector('[data-act="drop"]').addEventListener('click', function () {
        Store.set('pending', Store.get('pending', []).filter(function (x) { return keyOf(x.type, x.id) !== keyOf(p.type, p.id); }));
        renderPending(); renderPendingWidget();
      });
      list.appendChild(el);
    });
  }

  function paintStars() {
    $$('#rate-stars .star').forEach(function (s) {
      s.classList.toggle('is-filled', Number(s.dataset.value) <= state.ratingStars);
    });
  }

  function openRate(item) {
    state.ratingItem = item; state.ratingStars = 0; state.ratingTags = new Set();
    $('#rate-title').textContent = item.title;
    paintStars();
    const box = $('#rate-tags');
    box.innerHTML = '';
    QV.TAGS.forEach(function (t) {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = t.label;
      b.addEventListener('click', function () {
        if (state.ratingTags.has(t.id)) { state.ratingTags.delete(t.id); b.classList.remove('is-active'); return; }
        if (state.ratingTags.size >= QV.MAX_TAGS_PER_RATING) { toast('Máximo ' + QV.MAX_TAGS_PER_RATING + ' motivos'); return; }
        state.ratingTags.add(t.id); b.classList.add('is-active');
      });
      box.appendChild(b);
    });
    $('#modal-rate').hidden = false;
  }

  function saveRating(skipTags) {
    if (!state.ratingStars) { toast('Elegid de 1 a 5 estrellas'); return; }
    const item = state.ratingItem;
    const tags = skipTags ? [] : Array.from(state.ratingTags);
    const ratings = Store.get('ratings', []);
    ratings.push({ type: item.type || 'movie', id: item.id, tk: item.tk || '', title: item.title, stars: state.ratingStars, tags: tags, at: Date.now() });
    Store.set('ratings', ratings);
    Weights.update(Weights.contextsForRating(item.context, item.movieGenres), tags, state.ratingStars);
    Store.set('pending', Store.get('pending', []).filter(function (x) { return keyOf(x.type, x.id) !== keyOf(item.type, item.id); }));
    $('#modal-rate').hidden = true;
    toast('Guardado: ' + state.ratingStars + '★');
    renderPending(); renderPendingWidget();
  }

  /* ---------- ajustes ---------- */
  function genreName(id) {
    if (id === '_any') return 'Cualquier temática';
    const g = state.genreList.filter(function (x) { return String(x.id) === id; })[0];
    return g ? g.name : '#' + id;
  }

  function renderWeights() {
    const box = $('#weights-preview');
    box.innerHTML = '';
    const w = Weights.all();
    const pills = [];
    Object.keys(w).forEach(function (c) {
      QV.TAGS.forEach(function (t) {
        const v = w[c][t.id];
        if (v && v >= QV.W_ACTIVE) pills.push({ ctx: c, tag: t, text: genreName(c) + ' · ' + t.label });
      });
    });
    if (!pills.length) { box.innerHTML = '<span class="muted small">Todavía no hay nada aprendido.</span>'; }
    pills.forEach(function (p) {
      const s = document.createElement('span');
      s.className = 'weight-pill';
      const txt = document.createElement('span');
      txt.textContent = p.text;
      const x = document.createElement('button');
      x.className = 'pill-x'; x.textContent = '×';
      x.setAttribute('aria-label', 'Quitar ' + p.text);
      x.addEventListener('click', function () { Weights.remove(p.ctx, p.tag.id); renderWeights(); });
      s.appendChild(txt); s.appendChild(x);
      box.appendChild(s);
    });
  }

  function renderAddTaste() {
    const g = $('#add-taste-genre'), t = $('#add-taste-tag');
    g.innerHTML = '<option value="_any">Cualquier temática</option>' +
      state.genreList.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + '</option>'; }).join('');
    t.innerHTML = QV.TAGS.map(function (x) { return '<option value="' + x.id + '">' + esc(x.label) + '</option>'; }).join('');
  }

  function renderRating() {
    $$('#rating-chips .chip').forEach(function (c) {
      c.classList.toggle('is-active', Number(c.dataset.rating) === state.minRating);
    });
  }

  function renderOrigins() {
    const o = getOrigins();
    $$('#origin-list input').forEach(function (i) { i.checked = !!o[i.dataset.origin]; });
  }

  function renderSeen() {
    const n = Seen.count();
    $('#seen-info').textContent = n
      ? 'Se recuerdan ' + n + ' títulos de los últimos ' + QV.SEEN_DAYS + ' días: no volverán a salir salvo que no quede otra cosa.'
      : 'Todavía no se ha recomendado nada (o ya se ha olvidado todo).';
  }

  async function renderSettings() {
    renderOrigins();
    renderSeen();
    const inp = $('#input-api-key-settings');
    $('#input-min-year').value = Store.get('settings', { platforms: [] }).minYear || '';
    inp.value = '';
    inp.placeholder = Store.get('apiKey', '') ? '•••••••• (guardada; escribe para cambiarla)' : 'Pega aquí tu clave';
    if (!state.genreList.length) { try { state.genreList = (await TMDB.genres()).filter(function (x) { return x.id !== 10770; }); } catch (e) {} }
    renderAddTaste();
    renderWeights();
    const box = $('#platform-list');
    box.innerHTML = '<p class="muted small">Cargando plataformas…</p>';
    try {
      const provs = await TMDB.providers();
      const sel = new Set(Store.get('settings', { platforms: [] }).platforms);
      box.innerHTML = '';
      provs.forEach(function (p) {
        const row = document.createElement('label');
        row.className = 'platform-row';
        row.innerHTML =
          '<span class="platform-row-left">' +
          (p.logo ? '<img src="' + QV.LOGO_BASE + esc(p.logo) + '" alt="">' : '') +
          '<span>' + esc(p.name) + '</span></span>' +
          '<input type="checkbox"' + (sel.has(p.id) ? ' checked' : '') + '>';
        row.classList.toggle('is-on', sel.has(p.id));
        row.querySelector('input').addEventListener('change', function (e) {
          row.classList.toggle('is-on', e.target.checked);
          const s = Store.get('settings', { platforms: [] });
          const set = new Set(s.platforms);
          if (e.target.checked) set.add(p.id); else set.delete(p.id);
          s.platforms = Array.from(set);
          Store.set('settings', s);
        });
        box.appendChild(row);
      });
    } catch (e) {
      box.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'error-msg'; p.textContent = explain(e);
      box.appendChild(p);
    }
  }

  async function applyKey(raw) {
    const key = raw.trim();
    if (!key) return { ok: false, msg: 'Pega tu clave primero.' };
    const prev = Store.get('apiKey', '');
    Store.set('apiKey', key);
    Store.remove('cacheGenres');
    try {
      await TMDB.genres();
      return { ok: true };
    } catch (e) {
      if (prev) Store.set('apiKey', prev); else Store.remove('apiKey');
      return { ok: false, msg: explain(e) };
    }
  }

  /* ---------- arranque ---------- */
  async function initForm() {
    state.duration = Store.get('lastDuration', 9999);
    state.media = Store.get('lastMedia', 'both');
    state.minRating = Store.get('lastMinRating', QV.DEFAULT_MIN_RATING);
    $('#btn-reroll').textContent = '🔄 No nos convence, otras ' + QV.RESULTS_PER_ROUND;
    renderDurations();
    renderRating();
    renderMedia();
    show('form', false);
    await loadGenres();
  }

  function bindEvents() {
    $('#btn-back').addEventListener('click', goBack);
    $('#btn-settings').addEventListener('click', function () { if (state.screen !== 'settings' && state.screen !== 'onboarding') show('settings'); });
    $('#btn-settings-done').addEventListener('click', goBack);
    $('#nav-home').addEventListener('click', function () { if (state.screen !== 'form') goHome(); });
    $('#nav-pending').addEventListener('click', function () { if (state.screen !== 'pending' && state.screen !== 'onboarding') show('pending'); });

    $$('#duration-chips .chip').forEach(function (c) {
      c.addEventListener('click', function () { state.duration = Number(c.dataset.duration); renderDurations(); });
    });
    $$('#media-chips .chip').forEach(function (c) {
      c.addEventListener('click', function () { state.media = c.dataset.media; renderMedia(); });
    });
    $$('#rating-chips .chip').forEach(function (c) {
      c.addEventListener('click', function () { state.minRating = Number(c.dataset.rating); renderRating(); });
    });
    $$('#origin-list input').forEach(function (i) {
      i.addEventListener('change', function () {
        const s = Store.get('settings', { platforms: [] });
        s.origins = Object.assign({ us: true, eu: true, world: false }, s.origins || {});
        s.origins[i.dataset.origin] = i.checked;
        Store.set('settings', s);
      });
    });
    $('#btn-clear-seen').addEventListener('click', function () { Seen.clear(); renderSeen(); toast('Memoria borrada'); });
    $('#btn-search').addEventListener('click', startSearch);
    $('#btn-reroll').addEventListener('click', loadRound);
    $('#btn-new-search').addEventListener('click', goHome);
    $('#btn-view-pending').addEventListener('click', function () { show('pending'); });

    $('#btn-chosen-ok').addEventListener('click', function () { $('#modal-chosen').hidden = true; goHome(); });

    $$('#rate-stars .star').forEach(function (s) {
      s.addEventListener('click', function () { state.ratingStars = Number(s.dataset.value); paintStars(); });
    });
    $('#btn-rate-save').addEventListener('click', function () { saveRating(false); });
    $('#btn-rate-notags').addEventListener('click', function () { saveRating(true); });
    $('#btn-rate-cancel').addEventListener('click', function () { $('#modal-rate').hidden = true; });

    $('#input-min-year').addEventListener('change', function (e) {
      const raw = e.target.value.trim();
      const s = Store.get('settings', { platforms: [] });
      if (raw === '') { s.minYear = null; Store.set('settings', s); toast('Sin año mínimo'); return; }
      const y = Math.floor(Number(raw));
      const max = new Date().getFullYear();
      if (!(y >= 1900 && y <= max)) {
        toast('Poned un año entre 1900 y ' + max);
        e.target.value = s.minYear || '';
        return;
      }
      s.minYear = y; Store.set('settings', s);
      e.target.value = y;
      toast('Solo estrenos desde ' + y);
    });
    $('#input-min-year').addEventListener('input', function (e) {
      const raw = e.target.value.trim();
      if (!/^\d{4}$/.test(raw)) return;
      const y = Number(raw);
      if (y < 1900 || y > new Date().getFullYear()) return;
      const s = Store.get('settings', { platforms: [] });
      s.minYear = y; Store.set('settings', s);
    });
    $('#btn-add-taste').addEventListener('click', function () {
      Weights.setWeight($('#add-taste-genre').value, $('#add-taste-tag').value, QV.MANUAL_WEIGHT);
      renderWeights(); toast('Gusto añadido');
    });
    $('#btn-reset-weights').addEventListener('click', function () {
      if (confirm('¿Borrar todo lo aprendido de vuestros gustos? Las valoraciones pasadas se conservan, pero dejan de influir.')) {
        Weights.reset(); renderWeights(); toast('Gustos reiniciados');
      }
    });

    $('#btn-save-key').addEventListener('click', async function () {
      const err = $('#key-error'); err.hidden = true;
      const r = await applyKey($('#input-api-key').value);
      if (!r.ok) { err.textContent = r.msg; err.hidden = false; return; }
      $('#input-api-key').value = '';
      toast('Clave guardada');
      await initForm();
      show('settings');   // primer paso lógico: marcar plataformas
    });
    $('#btn-save-key-settings').addEventListener('click', async function () {
      const r = await applyKey($('#input-api-key-settings').value);
      toast(r.ok ? 'Clave actualizada' : r.msg);
      if (r.ok) renderSettings();
    });
  }

  async function boot() {
    Weights.decayIfNewDay();
    bindEvents();
    if (!Store.get('apiKey', '')) { show('onboarding', false); return; }
    await initForm();
  }

  boot();
})();
