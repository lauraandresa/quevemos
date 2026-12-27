/* Constantes de la app. Aquí NO hay ninguna clave: la API key la mete el usuario en la app. */
const QV = {
  VERSION: 6,               // si cambias esto, cambia también index.html y los demás sellos
  REGION: 'ES',
  LANGUAGE: 'es-ES',
  API_BASE: 'https://api.themoviedb.org/3',
  IMG_BASE: 'https://image.tmdb.org/t/p/w342',
  LOGO_BASE: 'https://image.tmdb.org/t/p/w92',

  // Filtros duros
  ANIMATION_GENRE: 16,      // solo sale si elegís "Animación"
  MIN_RUNTIME_TV: 15,       // en series la duración es la de cada capítulo

  // Las temáticas del formulario son géneros de PELÍCULA. Equivalencia con los géneros de SERIE de TMDB.
  // [] = esa temática no existe en series (terror, romance, música, historia).
  MOVIE_TO_TV: {
    28: [10759], 12: [10759], 16: [16], 35: [35], 80: [80], 99: [99], 18: [18], 10751: [10751],
    14: [10765], 878: [10765], 36: [], 27: [], 10402: [], 9648: [9648], 10749: [], 53: [9648],
    10752: [10768], 37: [37]
  },
  // Al revés, para que los gustos aprendidos de una serie cuenten en la temática equivalente de película.
  TV_TO_MOVIE: {
    10759: [28, 12], 16: [16], 35: [35], 80: [80], 99: [99], 18: [18], 10751: [10751],
    10765: [14, 878], 9648: [9648, 53], 10768: [10752], 37: [37]
  },
  // Géneros de serie que no son "algo para ver en pareja": noticias, reality, culebrones, tertulias.
  TV_EXCLUDED_GENRES: [10763, 10764, 10766, 10767],
  KIDS_GENRE: 10762,        // series infantiles: solo si elegís Familia
  FAMILY_GENRE: 10751,
  MIN_RUNTIME: 40,          // descarta cortos
  MIN_VOTES: 150,           // descarta películas casi desconocidas
  MIN_VOTES_RELAXED: 20,    // si no sale nada, se relaja una vez
  MIN_VOTES_TV: 300,        // las series conocidas tienen muchos votos; evita las rarezas
  MIN_VOTES_TV_RELAXED: 50,
  MAX_PAGES: 8,
  POOL_MIN: 40,             // candidatos disponibles que intentamos tener siempre a mano

  // Valoración mínima (nota de TMDB sobre 10)
  DEFAULT_MIN_RATING: 7,

  // Origen. Se muestran primero las americanas y después las europeas (el peso reparte las propuestas).
  ORIGINS: {
    us:    { label: 'Estados Unidos',   countries: ['US'],                          weight: 3 },
    eu:    { label: 'Europa',           countries: ['ES', 'GB', 'FR', 'DE', 'IT'],  weight: 1.2 },
    world: { label: 'Resto del mundo',  countries: [],                              weight: 0.4 }
  },
  EU_COUNTRIES: ['ES', 'GB', 'FR', 'DE', 'IT', 'PT', 'IE', 'NL', 'BE', 'SE', 'DK', 'NO', 'FI', 'PL', 'AT', 'CH', 'IS', 'CZ', 'GR', 'HU', 'RO', 'LU'],
  EU_LANGS: ['es', 'ca', 'eu', 'gl', 'fr', 'de', 'it', 'pt', 'nl', 'sv', 'da', 'no', 'nb', 'fi', 'pl', 'cs', 'el', 'hu', 'ro', 'is', 'ga', 'lb'],

  // Memoria: lo ya mostrado no vuelve a salir durante estos días
  SEEN_DAYS: 60,

  // Selección: siempre de 8 en 8
  RESULTS_PER_ROUND: 8,
  EXPLORE_MIN: 3,           // mínimo de propuestas "sin boost de gustos"
  MAX_BOOSTED: 3,           // máximo de propuestas empujadas por gustos (de 8)

  // Pesos de gustos
  W_MIN: -3,
  W_MAX: 5,
  W_ACTIVE: 0.5,            // peso mínimo para que un gusto empuje
  DECAY_EVERY: 5,           // cada 5 días de uso distintos...
  DECAY_FACTOR: 0.9,        // ...los pesos pierden un 10%
  MAX_TAGS_PER_RATING: 2,
  MANUAL_WEIGHT: 2,         // peso que se da a un gusto añadido a mano

  // Etiquetas de "por qué". kw = búsquedas en palabras clave de TMDB (en inglés).
  // Solo se usan las que coinciden EXACTAMENTE con el nombre de una keyword real.
  TAGS: [
    { id: 'twist',      label: 'Giro final',         kw: ['twist ending', 'plot twist', 'surprise ending'] },
    { id: 'slow',       label: 'Ritmo pausado',      kw: ['slow burn', 'slow paced'] },
    { id: 'fast',       label: 'Ritmo trepidante',   kw: ['fast paced', 'fast-paced'] },
    { id: 'happy',      label: 'Final feliz',        kw: ['happy ending', 'feel good'] },
    { id: 'bittersweet',label: 'Final agridulce',    kw: ['bittersweet', 'bittersweet ending'] },
    { id: 'darkhumor',  label: 'Humor negro',        kw: ['dark comedy', 'black comedy', 'dark humor'] },
    { id: 'true',       label: 'Hechos reales',      kw: ['based on true story', 'based on a true story', 'true story'] },
    { id: 'ensemble',   label: 'Reparto coral',      kw: ['ensemble cast'] },
    { id: 'tension',    label: 'Tensión constante',  kw: ['suspense', 'tension'] },
    { id: 'emotional',  label: 'Emotiva',            kw: ['tearjerker', 'heartwarming', 'emotional'] }
  ]
};
