# ¿Qué vemos?

Recomendador de películas para decidir en un minuto qué ver esta noche. Funciona como app instalable (PWA) desde un enlace de GitHub Pages. Sin servidor, sin cuentas: todo vive en el móvil.

## 1. Sacar la clave de TMDB (gratis)

1. Regístrate en https://www.themoviedb.org/signup y confirma el email.
2. Entra en tu perfil → **Ajustes → API** (https://www.themoviedb.org/settings/api).
3. Pulsa **Solicitar clave de API**, elige uso **personal / no comercial** y rellena el formulario (nombre de la app: "¿Qué vemos?", URL: la de tu GitHub Pages o tu perfil de GitHub, descripción: "app personal para elegir películas").
4. Copia la **"API Key" (v3)**: son 32 caracteres. (También vale el "Access Token de lectura", el que empieza por `eyJ`.)

**La clave NO va en el código.** La pegas dentro de la app la primera vez que la abres y se guarda solo en ese navegador.

## 2. Subir a GitHub

1. Crea un repositorio nuevo (por ejemplo `que-vemos`). En cuentas gratuitas, GitHub Pages suele requerir que sea **público**; no pasa nada, no hay ningún secreto en el repo.
2. Descomprime el zip y sube **el contenido** (no la carpeta que lo contiene): `index.html` tiene que quedar en la raíz del repo. Arrastra los archivos en *Add file → Upload files*.
3. Sube también tus iconos a la carpeta `icons/` con estos nombres exactos:
   - `icons/icon-192.png` (192×192 px)
   - `icons/icon-512.png` (512×512 px)
4. En el repo: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**.
5. En 1-2 minutos tendrás el enlace: `https://TU-USUARIO.github.io/que-vemos/`

## 3. Instalarla en el móvil

- **Android (Chrome):** abre el enlace → menú ⋮ → *Instalar aplicación* / *Añadir a pantalla de inicio*.
- **iPhone (Safari, tiene que ser Safari):** abre el enlace → botón Compartir → *Añadir a pantalla de inicio*.

Ábrela **desde el icono instalado** y haz el primer arranque ahí: pega la clave de TMDB y marca vuestras plataformas. En iPhone, la app instalada guarda sus datos aparte de Safari, así que si la clave la pegaste en Safari tendrás que pegarla otra vez dentro de la app instalada.

## Diseño

Estilo claro (lavanda con manchas de color), tarjetas redondeadas, chips lilas, botón morado y tarjetas oscuras de película con la nota en amarillo. Navegación inferior con tres pestañas: **Inicio**, **Pendientes** (con contador) y **Ajustes**. La tipografía (Poppins) se descarga de Google Fonts: sin internet se ve con la del sistema.

## Cómo funciona

- **Valoración mínima:** nota de TMDB sobre 10. Por defecto 7+; también 6+, 8+ o cualquiera.
- **Origen:** salen más las americanas y después las europeas (España, Reino Unido, Francia, Alemania, Italia). "Resto del mundo" (Asia, Latinoamérica…) viene desmarcado; se cambia en Ajustes → Origen.
- **Formulario:** duración máxima, formato (película, serie o lo que sea) y temáticas (puedes elegir varias; sin elegir = cualquiera). Las plataformas están en Ajustes.
- **Año mínimo de estreno:** en Ajustes podéis poner, por ejemplo, 2000 para que no salga nada anterior (vacío = sin límite). Se aplica a películas y series, y se puede cambiar cuando queráis.
- **Series:** en series la duración es la de **cada capítulo** ("< 1 h" = capítulos de menos de una hora). Los gustos aprendidos valen para películas y series. Se descartan automáticamente noticias, reality, culebrones, tertulias y series infantiles (salvo que elijáis Familia).
- **8 propuestas** que cumplen los filtros duros: en streaming por suscripción en *vuestras* plataformas (España), dentro de la duración y la temática. Las de **animación solo salen si elegís la temática Animación**.
- **Sinopsis:** toca la tarjeta (o "Leer sinopsis completa") para desplegarla entera.
- **"Otras 8"** nunca repite lo ya mostrado en la búsqueda, ni lo ya elegido o puntuado. Además la app **recuerda 60 días lo que ya os ha enseñado** (aunque lo descartaseis) y no lo vuelve a sacar, salvo que no quede otra cosa con ese filtro. Se puede borrar en Ajustes → "Lo ya recomendado". El mismo título con dos ids distintos de TMDB tampoco sale dos veces.
- **Elegir → puntuar:** "Esta, la vemos" la guarda en *Pendientes*. Cuando la terminéis, la puntuáis de 1 a 5★ y, si queréis, con hasta 2 motivos.
- **Aprendizaje (no es machine learning, son pesos con tope):**
  - 4-5★ suma +1 a los motivos elegidos, 1-2★ resta 1, 3★ no mueve nada.
  - Se guarda **por temática**: "giro final" en Misterio no empuja en Comedia.
  - Tope: **máximo 2 de las 5 propuestas** pueden venir empujadas por vuestros gustos, y **mínimo 3 son "algo distinto"**.
  - Cada 5 días de uso, los pesos pierden un 10% para que el perfil no se fosilice.
  - El peso de cada motivo tiene tope (+5) por mucho que lo repitáis.
  - En **Ajustes → Gustos aprendidos** podéis quitar cualquier gusto con la × y añadir uno a mano (temática + etiqueta). Un gusto añadido a mano arranca con peso +2, y sigue sujeto al mismo tope de 2 de 5.

## Limitaciones conocidas

- La duración que filtra TMDB no es fiable (mira los tiempos de todas las traducciones): por eso la app comprueba la duración real de cada título antes de mostrarlo. En series la duración nunca se pide al servidor, porque a muchas series conocidas les falta ese dato.
- El filtro por país de origen está confirmado para películas; para series la documentación de TMDB es menos clara, así que la app además descarta por su cuenta lo que no sea del origen pedido.
- El origen "Europa" mira España, Reino Unido, Francia, Alemania e Italia; el español de Latinoamérica cuenta como "Resto del mundo".
- Los datos de plataformas vienen de JustWatch a través de TMDB: pueden ir con retraso y alguna película puede haber salido ya del catálogo.
- Películas de menos de 1 h hay muy pocas; con "< 1 h" y formato película saldrán pocas propuestas. Para eso están las series.
- En series **no existen** las temáticas Terror, Romance, Música ni Historia (TMDB no las tiene para series): salen apagadas al elegir "Serie". Con "Lo que sea" esas temáticas solo traen películas.
- Las temáticas de series son equivalencias: Acción y Aventura → Acción/Aventura; Ciencia ficción y Fantasía → Fantasía/Ciencia ficción; Suspense → Misterio.
- Los datos (clave, valoraciones, gustos) están **en cada dispositivo**: no se sincronizan entre vuestros móviles.
- Los motivos que restan (1-2★) se guardan pero de momento no se usan para descartar nada.
- Los motivos ("giro final", etc.) se buscan en las palabras clave de TMDB, que son colaborativas y no cubren todas las películas. Si un motivo no se encuentra, simplemente no empuja.

## Créditos

Esta app usa la API de TMDB pero no está respaldada ni certificada por TMDB. Los datos de disponibilidad por plataforma los aporta JustWatch.

## Si algo no funciona tras actualizar

La app se compone de varios archivos que **tienen que estar en sus carpetas**: `index.html`, `service-worker.js` y `manifest.json` en la raíz; `css/styles.css`; y `js/app.js`, `js/config.js`, `js/storage.js`, `js/tmdb.js`, `js/scoring.js`. Si subes un archivo de `js/` a la raíz del repo, la app sigue usando la copia vieja de `js/` y los botones nuevos no hacen nada.

Para evitarlo, la app comprueba al abrirse que todos sus archivos son de la misma versión. Si no lo son, muestra una franja roja abajo con el nombre del archivo desactualizado. Si la ves: súbelo a su carpeta correcta, borra los duplicados sueltos de la raíz y recarga (en el móvil, cierra la app del todo y ábrela otra vez).
