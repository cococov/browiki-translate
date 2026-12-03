# Relevo de la revisión trilingüe de Ragnarok Online LATAM

Pausa solicitada el 3 de diciembre de 2026. Trabaja en `/Users/cococov/code/browiki-translate`, rama `fix/revision-trilingue-wiki`. **La publicación debe esperar a que las 3.824 ediciones tengan lectura editorial completa.** El PR [#4](https://github.com/cococov/browiki-translate/pull/4) sigue como borrador. Su último commit remoto verificado es `9d26b73d`, con 2.358 ediciones firmadas. El avance posterior está guardado localmente.

## Estado comprobado

| Medida | Al detenerse |
|---|---:|
| Revisiones portuguesas cotejadas | 1.912 |
| Ediciones ES/EN con original cotejado | 3.824 |
| Lectura completa y firma válida para el contenido guardado | 2.816 |
| Lectura pendiente | 1.008 |
| Artículos pendientes | 504, en ambos idiomas |

Se verificaron las firmas individuales contra el título, el resumen y el HTML guardado. Hay 1.408 lecturas completas por idioma. El registro durable está en `data/editorial-review.tsv` y las firmas en `data/editorial-signoffs.json`. La cola de las 504 fichas pendientes está en `.cache/editorial-audit/relevo/pendientes.tsv`, con ID, títulos y revisión de bROWiki. El directorio de caché está fuera de Git y se conserva en este equipo.

## Primer paso al retomar

Termina la verificación del último lote importado antes de revisar otra ficha. La captura `.cache/editorial-audit/clean54` contiene la generación exacta de ese lote. El cotejo portugués y el de objetos quedaron registrados en `captured54.log` (8.973 IDs, cero discrepancias). La compilación anterior, correspondiente a `clean53`, pasó las 88 pruebas de aplicación pero reveló que el botón de navegación del zar desaparecía. El arreglo de `clean54` ya está en las ediciones guardadas. Falta comprobarlo en las páginas compiladas y actualizar las rutas y los anclajes para este lote.

Desde la raíz del proyecto, con el entorno local Python ya instalado:

```sh
audit=.cache/editorial-audit
py=/tmp/browiki-mt/bin/python
node scripts/article-paths.mjs update "$audit/relevo/rutas-publicadas.json"
node scripts/article-paths.mjs snapshot "$audit/routes54.json"
pnpm build
"$py" -B scripts/section-aliases.py update .next/server/app "$audit/routes54.json" "$audit/previous-sections.json"
pnpm build
"$py" -B scripts/section-aliases.py check .next/server/app "$audit/routes54.json" "$audit/previous-sections.json"
node scripts/article-paths.mjs check "$audit/relevo/rutas-publicadas.json"
"$py" -B scripts/check-rendered-mechanics.py .cache/browiki-source
"$py" -B scripts/check-skill-sp.py .cache/browiki-source --client-manifest "$audit/relevo/manifest.json"
pnpm test
pnpm lint
"$py" -B -m unittest discover -s tests -p 'test_*.py'
"$py" -B -m unittest discover -s tests -p '*_test.py'
```

Comprueba en ES y EN el botón del zar en la misión 2202, `/navi mosk_in 131/92`, y el del encargado de mecas en Rachel, ficha 132, `/navi rachel 106/134`. Los registros del cliente son Navi_Npc 17898 y 21585, respectivamente. Las revisiones portuguesas originales son 43891 y 47468. En Rachel y Veins (fichas 132 y 133) la lectura quedó avanzada en `ra54-final`, aún sin firma. Revisa esos dos textos completos y comprueba primero el resultado compilado.

## Lotes en curso

| Frente | Dónde retomar |
|---|---|
| Ciudades | 116–130. Los archivos `citya-ids` a `cityd-ids` agrupan las 14 ciudades, y `city*-ref-choices` recoge los nombres candidatos. Empieza por 116–118. Las otras ciudades pendientes están en la cola. Para Manuk, El Dicastes y Splendide, ya existe el cotejo `sapha-rows`. |
| Misiones | El lote 08 aportó 36 ediciones. El siguiente está preparado en `quest-batch09-brief.txt` y `quest-batch09-blocks.txt`. El diario del cliente puede dar un nombre de personaje distinto del rótulo de navegación. Conserva por separado ambas formas cuando proceda. |
| Habilidades | Se leyeron las 102 fichas de habilidades del intervalo 11000–12999. En el intervalo 10000–10999 hay lecturas completas hasta 10512 en los lotes trabajados. Retoma el lote de 10513 en adelante con `22a-final.txt` y `term-skills22a-edits.txt`. |
| Guías generales y fichas restantes | Consulta la cola por ID. Para las fichas ya firmadas solo hace falta releer lo que cambie si se comprueba que el resto coincide exactamente con la edición firmada. |

Los archivos de lote de esta tabla se encuentran en `.cache/editorial-audit/`. Dos archivos del repositorio contienen trabajo posterior a la captura 54: `data/context-guides.toml` y `scripts/translate_articles.py`. Incluyen ajustes del lote de habilidades en curso, entre ellos el enlace de 10517 del objeto 6124 al 1000311. **Está pendiente regenerar y comprobar estos cambios.**

## Rutina para un modelo de menor coste

1. Trabaja con un lote corto, por ejemplo 3–5 artículos. Genera una vista con el original y ambas ediciones en paralelo. Cada tripleta repetida remite a su primera aparición. Lee también los títulos, los resúmenes y los atributos de imagen.
   ```sh
   /tmp/browiki-mt/bin/python -B .cache/editorial-audit/monster-pack.py 132 133
   ```
2. Resuelve nombres por ID del juego, código de mapa, coordenada o diario. `data/game-terms.json` conserva nombres y procedencia por idioma. El manifiesto del cliente está en `.cache/editorial-audit/relevo/manifest.json`. Los originales están en `.cache/browiki-source`, los catálogos de objetos en `.cache/client-items` y los nombres de navegación en `.cache/navigation-terms.json`. Para `data/context-missions.toml`, el generador de trabajo `context-regenerate.py` lee `extra-siblings` y las decisiones previas. Añade allí las correcciones si vuelves a usar ese generador.
3. Regenera en un directorio nuevo con `scripts/check-regeneration.py .cache/browiki-source --client-manifest .cache/editorial-audit/relevo/manifest.json --keep .cache/editorial-audit/clean55`. Un informe de diferencias antes de importar es esperable. Compara los cambios de ediciones ya firmadas con `signed-delta.py` en la caché. Las correcciones y firmas exactas de los lotes anteriores están en los archivos `*complete.json`.
4. Importa mediante `pnpm content:import`. `import-approved.py` comprueba los cambios de ediciones que ya tenían firma. `collect-signatures.py --write` solo recoge firmas que coincidan con las ediciones importadas. Para aprobar una lectura nueva usa `scripts/sign_editions.py --record ID:en ID:es` tras comprobar el contenido completo. Actualiza el registro con `scripts/audit_editions.py .cache/browiki-source --write`.
5. Antes de actualizar el borrador, contrasta la página compilada, ejecuta las pruebas y repite la regeneración desde la base histórica en un árbol limpio. `scripts/audit_editions.py .cache/browiki-source --require-reviewed` controla el cierre editorial. Su resultado debe seguir siendo negativo mientras falte una sola edición.

Si desaparece el entorno temporal `/tmp/browiki-mt`, crea un entorno Python 3.12 o superior e instala `ctranslate2`, `sentencepiece` y `lxml`. La copia local del manifiesto y la lista histórica de rutas se guardaron junto a la cola para que sobrevivan a la limpieza de los directorios temporales.
