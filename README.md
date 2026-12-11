# ROLA Tools Wiki

Proyecto Next.js independiente para `wiki.rolatools.com`. Español e inglés comparten un índice local de bROWiki LATAM y referencias breves de Ragnarok Online. En portugués, la portada y las fichas muestran el título original y su enlace dentro del layout de ROLA Tools.

## Desarrollo

Con Node y pnpm en las versiones de `.node-version` y `package.json`:

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm test
pnpm build
```

`pnpm catalog:sync` renueva el catálogo desde la API pública de MediaWiki. Recorre el espacio principal, incluidos sus redirects. Guarda IDs, títulos y destinos resolubles sin fragmento. La aplicación lee esa instantánea local y sirve las páginas sin consultar bROWiki en producción.

## Traducciones

[bROWiki declara CC BY 3.0 para sus contribuciones](https://browiki.org/wiki/BROWiki%3ADireitos_de_autor). Su [robots.txt](https://browiki.org/robots.txt) declara `use=reference`. La extracción masiva de artículos requiere autorización de bROWiki. Cada ficha enlaza al original y al historial de colaboradores.

Las fichas distinguen las referencias breves, las traducciones automáticas, las traducciones revisadas y los artículos que solo tienen el original. Las traducciones enlazan a la revisión de partida.

### Lotes autorizados

`pnpm content:extract .cache/browiki-source` guarda el HTML renderizado y la revisión de cada ficha del catálogo. Puede recibir IDs al final para extraer solo esas páginas. Mantén los originales en `.cache/`.

La traducción por lotes usa [M2M100 418M en CTranslate2](https://huggingface.co/auralmira/m2m100-418M-ct2-int8). Descarga `config.json`, `model.bin`, `sentencepiece.bpe.model` y `shared_vocabulary.json` del modelo. Con Python 3.12 o superior y las dependencias de `scripts/translation-requirements.txt`, ejecuta el siguiente comando para `es` y para `en`.

```sh
python scripts/translate_articles.py .cache/browiki-source .cache/browiki-editions /ruta/al/modelo es
python scripts/translate_articles.py .cache/browiki-source .cache/browiki-editions /ruta/al/modelo en
python scripts/audit_translations.py .cache/browiki-source .cache/browiki-editions
pnpm content:import .cache/browiki-editions
```

La traducción conserva las tablas y los enlaces internos, usa el glosario de ROLA Tools para nombres conocidos y mantiene las imágenes de `media.browiki.org` y los iconos de objetos de `static.divine-pride.net` como enlaces HTTPS directos. La auditoría coteja cada edición con la revisión de origen y conserva los fragmentos originales cuando cambiarían sus cifras. La importación guarda el HTML por edición y conserva las traducciones revisadas existentes. Para localizar nombres de habilidades, `data/terminology.json` usa los IDs de página y las revisiones que coinciden entre los catálogos de ROLA Tools y bROWiki.

Si necesitas recuperar los iconos en ediciones importadas antes de admitir el CDN de Divine Pride, ejecuta `python scripts/restore-item-icons.py .cache/browiki-source .cache/browiki-item-icons` y luego `pnpm content:import .cache/browiki-item-icons`. Usa un directorio de salida vacío para cada ejecución.

La revisión inicial de terminología abarca las guías de Clases, Habilidades e Instancias y las fichas relacionadas con nombres identificados. Los nombres de clases se cotejan con las tablas `pcjobnamegender` del cliente LATAM. Los de instancias se cruzan por ficha de origen con el catálogo del tracker de ROLA Tools y las [notas oficiales de Ragnarök Online LATAM](https://ro.gnjoyamericas.com/es/news/update/16). Para repetir esta revisión sobre la misma revisión de origen, ejecuta `python scripts/review_latam_names.py .cache/browiki-source .cache/latam-review` y luego `pnpm content:import .cache/latam-review`.

La revisión de prosa de las primeras 25 fichas individuales se guarda en `data/latam-prose.toml`. Cada par de correcciones está ordenado en inglés y español y se aplica al fragmento correspondiente de la revisión original. Para regenerar solo estas fichas, ejecuta `python scripts/review_latam_names.py .cache/browiki-source .cache/latam-prose-review --prose` y luego `pnpm content:import .cache/latam-prose-review`.

Para revisar las fichas de habilidades y sus menciones enlazadas en otras páginas, ejecuta `python scripts/review_latam_names.py .cache/browiki-source .cache/latam-skills --skills` e importa las ediciones generadas. `data/terminology.json` vincula los IDs del juego con las fichas de bROWiki. Los nombres se cotejan con el cliente LATAM y sus tooltips, con correcciones editoriales para casos como «Rain of Meteor» y «Lluvia de meteoros».

Para revisar los términos de atributos y los bonos numéricos, ejecuta `python scripts/review_latam_names.py .cache/browiki-source .cache/latam-stats --stats` e importa las ediciones generadas. Los rótulos de ROLA Tools se guardan en `data/stat-terminology.toml`, y los modificadores se conservan como aparecen en el original.

Para repetir la revisión bilingüe de términos, títulos y puntuación entre etiquetas, ejecuta `python scripts/review_article_language.py .cache/browiki-source .cache/article-language` sobre las revisiones publicadas. Importa las ediciones generadas con `pnpm content:import .cache/article-language`. Las correcciones por fragmento de origen se mantienen en `data/article-language.toml`. El catálogo de presentación conserva también los colores de énfasis del texto para los temas claro y oscuro.

Para cotejar los nombres de objetos, monstruos y habilidades con el cliente LATAM, genera el manifiesto desde el repositorio de ROLA Tools con `node scripts/build-client-assets.mjs --grf /ruta/data.grf --system-dir /ruta/System --no-images --out-dir /tmp/rola-client`. Añade `--client-manifest /tmp/rola-client/manifest.json` al comando de revisión. Las excepciones que dependen tanto del destino de un enlace como de su etiqueta portuguesa se guardan en `data/reviewed-link-labels.json`.


### Revisión editorial por edición

Las reglas de corrección usan el fragmento portugués de partida. `data/article-language.toml` contiene mecánicas y diálogos, `data/skill-prose.toml` contiene habilidades, `data/equipment-language.toml` contiene misiones y equipo, `data/clan-language.toml` recoge los encargos de clanes y `data/corpus-language.toml` reúne correcciones de prosa y tablas. Las misiones e instancias cotejadas con los diálogos del cliente se encuentran en `data/priority-quest-language.toml` y `data/instance-priority.toml`. `data/catalog-language.toml` vincula los cambios de título y resumen a una revisión concreta. Las decisiones sobre negaciones y repeticiones se pueden consultar en `data/semantic-review.json`. Las reglas de `data/context-*.toml` recogen las correcciones que surgieron al leer las frases con los enlaces contiguos. En `data/context-review.json` cada alerta de esa lectura identifica la revisión portuguesa, el idioma, la ubicación en el HTML y el texto traducido en el momento del cotejo. Cuando se conserva el texto, se documenta el motivo. La columna `context_decisions` del registro cuenta estas alertas por edición.

El glosario `data/game-terms.json` identifica cada entidad por tipo e ID. Para cada idioma guarda el nombre y la fuente. Los campos de alias conservan otras formas documentadas. Las fuentes, sus versiones y las tablas de navegación que el exportador no pudo leer se consignan en `provenance`. En `data/game-term-decisions.json` se mantienen las decisiones editoriales y los enlaces oficiales de Gravity. Los nombres pendientes en un artículo figuran en el registro de ediciones. Las excepciones que requieren leer el contexto completo se explican en `data/editorial-uncertainties.json`. Para los estados alterados, el ID de juego relaciona el nombre que muestra el icono con el de la habilidad o el objeto que aplica o cura el efecto. Por ejemplo, el icono inglés del estado 1214 muestra «Reading» y el objeto que lo cura lo llama «Severe Poison». Cuando el diario de misiones y el rótulo de navegación identifican a personajes distintos en español, `navigationLabels` conserva el rótulo y `journal` guarda el ID de la misión y el campo donde se encontró el nombre. Cada nota identifica el artículo, la revisión portuguesa y los idiomas a los que se aplica. En el TSV, `context_notes` enumera esas notas y `provisional_terms` enumera los nombres pendientes de confirmación.

Para reconstruir el glosario, genera primero el manifiesto del cliente con el exportador de ROLA Tools descrito arriba. Usa la misma instalación del cliente LATAM para exportar los nombres de navegación. Guarda las tres tablas de objetos `pt.json`, `es.json` y `en.json` en `.cache/client-items` y usa las revisiones portuguesas que corresponden a las ediciones guardadas.

```sh
node scripts/export-navigation-names.mjs --client /ruta/al/cliente --tools /ruta/a/rolatools-web --output .cache/navigation-terms.json
python scripts/build-game-terms.py .cache/client-terms/manifest.json .cache/navigation-terms.json .cache/browiki-source .cache/client-items
```

Antes de cambiar títulos o encabezados, compila la versión publicada y guarda sus rutas y secciones. Usa un directorio vacío para cada regeneración. El revisor exporta únicamente las ediciones que cambiaron. Si informa de cero cambios, se omite la importación.

```sh
node scripts/article-paths.mjs snapshot .cache/rutas-anteriores.json
python scripts/section-aliases.py snapshot .next/server/app .cache/rutas-anteriores.json .cache/secciones-anteriores.json
python scripts/review_article_language.py .cache/browiki-source .cache/revision-1 --client-manifest .cache/client-terms/manifest.json
pnpm content:import .cache/revision-1
python scripts/review_article_language.py .cache/browiki-source .cache/revision-2 --client-manifest .cache/client-terms/manifest.json
python scripts/sign_editions.py
python scripts/build-search-game-names.py
node scripts/article-paths.mjs update .cache/rutas-anteriores.json
python scripts/audit_editions.py .cache/browiki-source --write
pnpm test
pnpm lint
pnpm build
node scripts/article-paths.mjs snapshot .cache/rutas-actuales.json
python scripts/section-aliases.py update .next/server/app .cache/rutas-actuales.json .cache/secciones-anteriores.json
pnpm build
python scripts/section-aliases.py check .next/server/app .cache/rutas-actuales.json .cache/secciones-anteriores.json
node scripts/article-paths.mjs check .cache/rutas-anteriores.json
python scripts/check-rendered-mechanics.py .cache/browiki-source
python scripts/check-item-labels.py .cache/browiki-source
python scripts/check-skill-sp.py .cache/browiki-source --client-manifest .cache/client-terms/manifest.json
python scripts/audit_editions.py .cache/browiki-source
```

La comprobación de objetos coteja las cantidades, las ranuras y el refinamiento del original con la edición guardada. Después de compilar, `check-rendered-mechanics.py` comprueba que se sigan viendo esos datos y los comandos `/navi`, incluso cuando la lista muestra la cantidad en una columna separada.

El registro `data/editorial-review.tsv` tiene una fila por artículo e idioma. Coteja los elementos, enlaces y texto alternativo contra la revisión portuguesa, y cuenta los campos modificados desde el commit indicado en la primera línea. Para reproducir la comparación, ese commit debe estar disponible en Git. El estado `screened` indica que la edición pasó las comprobaciones automáticas. El estado `reviewed` corresponde a una lectura completa de la edición. Tras comprobar título, resumen, párrafos, tablas, diálogos, pies y textos alternativos frente al original, `python scripts/sign_editions.py --record 95:es` permite registrar la edición concreta. Su firma cubre también el idioma y la revisión. Solo una coincidencia exacta permite reutilizar la firma. Para ver el portugués junto al texto anterior y al corregido, usa `python scripts/audit_editions.py .cache/browiki-source --diff 180:en`.

Antes de publicar esta revisión, ejecuta `python scripts/audit_editions.py .cache/browiki-source --require-reviewed`. El comando informa cuántas ediciones quedan por leer y solo termina con éxito cuando cada firma coincide con el contenido actual.

La reconstrucción parte de un commit que ya contiene las traducciones de las mismas revisiones portuguesas. Cuando incorpores una revisión nueva, guarda sus traducciones en Git antes de aplicar las correcciones editoriales. Usa ese commit con `--baseline` en el auditor y en la reconstrucción. Para reconstruir todas las ediciones desde los cuerpos anteriores a la revisión en un directorio temporal y cotejar sus firmas, ejecuta `python scripts/check-regeneration.py .cache/browiki-source --client-manifest .cache/client-terms/manifest.json`.

### Fichas y revisiones del original

El índice general está en `/es/index` y `/en/index`. El índice de cada ficha usa los encabezados del artículo. Los enlaces y las redirecciones de bROWiki conservan la sección de destino. Los recuadros se detectan en el HTML original de bROWiki. Para regenerar el índice de recuadros y los nombres por ID, guarda las tablas del cliente LATAM en un directorio con los archivos `en.json` y `es.json`, y ejecuta `python scripts/sync-article-data.py .cache/browiki-source .cache/client-items`. Los [datos del cliente exportados por ragassets](https://github.com/adsonpleal/ragassets) ofrecen ambas tablas. Las fichas consultan solo el catálogo local al mostrar los nombres.

Para actualizar los colores de las tablas, los comandos `/navi`, los iconos reutilizables y la navegación relacionada, ejecuta `python scripts/sync-presentation.py .cache/browiki-source /ruta/al/modelo` con las revisiones de origen que corresponden a las fichas publicadas. La compilación usa los catálogos locales y el navegador descarga los iconos de sus fuentes originales.

`data/verified-item-icons.json` complementa el catálogo con IDs de objetos enlazados que tienen un icono confirmado en el CDN. El CDN devuelve un PNG genérico para algunos IDs sin icono. Comprueba que la respuesta corresponde a un icono propio del objeto antes de añadir el ID.

Ejecuta `pnpm content:revisions` para actualizar las fechas de las revisiones publicadas y comprobar si bROWiki tiene revisiones más recientes. La ficha muestra la fecha de la revisión que se tradujo y enlaza la revisión más reciente cuando la comprobación detecta una. El pie de página muestra cuándo se importó contenido nuevo de bROWiki. La fecha se actualiza al publicar una revisión de origen nueva o un artículo nuevo. Para traducir una revisión nueva, vuelve a extraer la ficha a un directorio de trabajo nuevo.

### Ediciones revisadas

Para importar una edición revisada, usa un JSON con una entrada por par ID e idioma y ejecuta `pnpm content:import /ruta/ediciones.json`. Registra la firma del contenido importado antes de publicar. Para el ejemplo siguiente, el comando es `python scripts/sign_editions.py --record 89:es`. La auditoría y las pruebas comprueban que esa firma corresponde al contenido y a la revisión publicados.

```json
[
  {
    "id": 89,
    "locale": "es",
    "sourceRevision": 51963,
    "title": "Instancias",
    "description": "Requisitos de entrada y tiempos de reutilización.",
    "markdown": "## Requisitos\n\nTexto de la traducción revisada."
  }
]
```

Markdown admite listas, tablas y enlaces. Para enlaces locales usa `/wiki/<id>`. Verifica nombres de clases, habilidades e ítems contra el cliente LATAM correspondiente. `data/terminology.json` conserva el glosario de habilidades de ROLA Tools para consultar términos y localizar títulos por ID.

Para ilustraciones de bROWiki, usa la URL HTTPS de `media.browiki.org` en Markdown y enlaza la ficha del archivo para conservar su atribución. El navegador descarga la imagen directamente. Las rutas locales `/media/…` siguen disponibles para archivos propios.

## Despliegue

El Dockerfile construye la salida standalone de Next.js con el catálogo local. Sirve por el puerto 3000. En Dokploy se puede usar una aplicación separada con el Dockerfile y configurar el dominio `wiki.rolatools.com` con HTTPS. El registro DNS debe dirigir el subdominio al destino de esa aplicación.

La compilación pregenera las fichas con contenido publicado en español e inglés. Las fichas en portugués y las fichas que todavía enlazan al original se generan y quedan en la caché de Next.js desde la primera visita. El buscador consulta el catálogo local en cada solicitud. Los cambios de catálogo o traducción se publican con un nuevo despliegue. La fecha local de cada edición se guarda como `localModifiedAt` en `data/translations.json`. Se recuperó inicialmente del historial de Git. La importación la actualiza si cambian el título, el resumen, el cuerpo, la revisión de origen asociada o el estado editorial. El pie general muestra la fecha más reciente entre las ediciones y la ficha portuguesa muestra la más reciente de sus dos traducciones. Las fechas de bROWiki se conservan por separado.

### Miniaturas al compartir enlaces

La compilación selecciona ilustraciones del contenido local. Si una página necesita otra imagen, agrega su ID numérico y la URL de la ilustración a [`data/social-image-overrides.json`](data/social-image-overrides.json). La misma selección se aplica a los idiomas de ese artículo. Usa una imagen de bROWiki, un icono de objeto de Divine Pride o un archivo del sitio bajo `/media/`.

Reinicia `pnpm dev` o ejecuta `pnpm build` después de cambiar la selección. Si la ilustración falla, la tarjeta conserva el título y la marca.

### Analítica de la wiki

En Dokploy, configura `UMAMI_INTERNAL_URL=http://rolatools-umami-ingest:8080` y `UMAMI_WEBSITE_ID` con el ID del sitio **ROLA Tools** en Umami. `UMAMI_PREVIOUS_WEBSITE_ID` admite el ID anterior de la wiki para recibir también las vistas de pestañas que aún tienen ese tracker cargado. La wiki lee las variables al ejecutar el contenedor. Si el origen público solo acepta tráfico a través de Cloudflare, configura `TRUSTED_PROXY_IP_HEADER=cf-connecting-ip` para que Umami pueda distinguir visitantes y países.

El navegador carga `/resources.js` y envía las vistas de página a `/api/pulse` en `wiki.rolatools.com`. Los eventos conservan ese dominio, excluyen los parámetros de búsqueda y los fragmentos, y respetan las señales Do Not Track y Global Privacy Control. Para ver solo la wiki en el sitio **ROLA Tools**, aplica el filtro **Hostname** con `wiki.rolatools.com`.

## Licencia del código

© 2026 Juan Carlos Lamas. El código fuente propio de ROLA Tools Wiki se distribuye bajo [Creative Commons Atribución 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). El [texto legal está en LICENSE](LICENSE).

El contenido atribuido a bROWiki y las dependencias se rigen por sus respectivas licencias. La tipografía Barlow se distribuye bajo la [SIL Open Font License 1.1](public/OFL.txt).

## Integración continua

La [tarea de la wiki en Jenkins](https://jenkins.juanlamas.dev/job/rolatools-wiki/) revisa el repositorio cada 15 minutos. Valida `main` y la combinación de cada PR del propio repositorio con su rama de destino. Para adelantar una revisión, usa **Scan Multibranch Pipeline Now** en Jenkins.

El agente `rolatools-ci` instala las dependencias con el lockfile y ejecuta `pnpm test`, `pnpm lint` y `pnpm build`. El resultado y los registros de cada etapa están en la tarea de la rama o del PR. El despliegue de producción se ejecuta por separado en Dokploy.

## Sugerencias de traducción

Las fichas siguen siendo estáticas. La edición de texto, la vista previa, la comparación y el borrador por pestaña funcionan sin cuenta en traducciones publicadas de ES y EN. El enlace «Mis sugerencias» lleva a `/es/suggestions` o `/en/suggestions`. Desde ahí los revisores pueden abrir la bandeja y las cuentas bloqueadas conservan acceso a sus propios envíos. El borrador usa `sessionStorage` y se conserva al regresar de Discord en la misma pestaña.

### Preparar el servicio

1. Usa una base PostgreSQL persistente propia de la wiki. Aplica `psql "$WIKI_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/suggestions.sql` con permisos de migración. El usuario de ejecución necesita lectura y escritura sobre estas tablas y acceso a la secuencia de eventos. Programa la limpieza de filas con `expires_at < now()` en `wiki_sessions`, `wiki_challenges` y `wiki_limits`.
2. Configura `WIKI_ORIGIN` (por defecto `https://wiki.rolatools.com`), `DISCORD_CLIENT_ID` y `DISCORD_CLIENT_SECRET`. Registra `https://wiki.rolatools.com/api/suggestions/callback` en Discord o su equivalente para el origen de pruebas. Se solicita solo el permiso `identify`. Usa HTTPS para las cookies seguras.
3. Crea un widget administrado de Turnstile para el dominio y define `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`. El servidor valida las acciones `login` y `submit`. Solo la clave pública llega al navegador. Mantén las credenciales fuera de Git, los argumentos de compilación y las variables `NEXT_PUBLIC_*`.
4. Configura `WIKI_REVIEWER_IDS` y `WIKI_ADMIN_IDS` con IDs de Discord separados por comas. Un administrador también puede revisar. La API comprueba permisos y sanciones en cada operación y mantiene las notas internas fuera del historial que recibe el autor.
5. Expón el servidor solo a través de un proxy que sobrescriba `CF-Connecting-IP` o especifica con `WIKI_IP_HEADER` una cabecera de IP única y de confianza. Las solicitudes sin IP válida comparten un límite. Los valores iniciales son 30 escrituras por IP y minuto (`WIKI_IP_PER_MINUTE`) y 10 intentos de envío por cuenta y hora (`WIKI_SUBMISSIONS_PER_HOUR`). La respuesta 429 indica los segundos de espera. Excluye `/api/suggestions/*` de la caché del proxy.

### Publicar correcciones aceptadas

Trabaja sobre la edición que está en producción con una copia limpia del repositorio y los insumos de la revisión editorial. Los IDs de las propuestas están en el historial del autor. La exportación agrupa una ficha e idioma por vez. Si dos propuestas afectan al mismo fragmento, selecciona una y revisa la otra contra la próxima edición. La bandeja marca como desactualizadas las propuestas cuya base cambió.

```sh
node scripts/suggestions.ts export "$ID" # admite más IDs del mismo lote
out=$(mktemp -d)
python scripts/review_article_language.py "$SOURCE" "$out" --client-manifest "$MANIFEST"
pnpm content:import "$out" "$ARTICLE"
git diff -- data
```

Revisa el archivo nuevo completo, incluidos los enlaces y la comparación con el portugués. Después de esa lectura registra la nueva firma y comprueba la reconstrucción.

```sh
python scripts/sign_editions.py --record "$ARTICLE:$LOCALE"
python scripts/audit_editions.py "$SOURCE" --write
python scripts/check-regeneration.py "$SOURCE" --client-manifest "$MANIFEST"
```

Incluye las reglas, cuerpo, índice, registro y firma en el PR editorial. Las reglas identifican el texto exacto y sus offsets UTF-16 dentro de la revisión. Si diverge el contenido, la regeneración se detiene. Tras desplegar ese PR ejecuta `node scripts/suggestions.ts confirm "$ID"` desde el commit desplegado. El comando compara la firma editorial y la huella del artículo público con las del lote antes de marcarlo publicado en una sola transacción.

### Repetir las pruebas

- `pnpm test` incluye el modelo de bloques, borradores, autenticación y validaciones de solicitudes. Con `WIKI_TEST_DATABASE_URL` apuntando a PostgreSQL de pruebas se ejercitan además las operaciones reales en un esquema temporal con permisos para crearlo y retirarlo. Discord y Siteverify se simulan. El test nunca elige automáticamente la base de producción.
- `python3 -B tests/test_suggestion_rules.py` comprueba la aplicación de reglas sobre una edición revisada, con texto repetido, entidades, otro idioma y cambios de revisión.
- `tests/e2e/suggestions.cjs` documenta cómo repetir en Chromium las pruebas de interacción en escritorio y móvil con respuestas simuladas. Antes de habilitar las contribuciones en producción valida el retorno de Discord y ambas acciones de Turnstile con las claves del entorno de pruebas.
