# Relevo de la revisión trilingüe de Ragnarok Online LATAM

Los lotes 119 a 131 parten de `a71dd742`. La actualización del 10 de diciembre incorpora 4 artículos, 106 revisiones y 6 redirecciones. El PR [#7](https://github.com/cococov/browiki-translate/pull/7) se desplegó desde `64b65b4d` con 3.578 firmas. Se retomó la revisión en la rama local `fix/revision-trilingue-132`. Los lotes posteriores al despliegue permanecen sin publicar.

## Estado comprobado

| Medida | Avance |
|---|---:|
| Revisiones portuguesas cotejadas | 1.916 |
| Ediciones ES/EN cotejadas con el original | 3.832 |
| Lectura completa y firma válida para el contenido guardado | 3.832 |
| Lectura pendiente | 0 |
| Artículos pendientes | 0 |

El commit de relevo original, `deb215d7`, tenía 2.816 firmas. El registro durable de cobertura está en `data/editorial-review.tsv` y los hashes de cada lectura en `data/editorial-signoffs.json`. La cola vigente está en `.cache/editorial-audit/relevo/pendientes.tsv`, con ID, títulos, revisión e idioma. `.cache/editorial-audit/relevo/inventario.py` genera una vista ordenada por número de palabras en portugués.

La regeneración independiente reprodujo las 3.832 ediciones. La compilación final conservó 2.511 rutas y los enlaces históricos de 2.076 encabezados. Se comprobaron 166 mecánicas en el original, la edición guardada y el HTML compilado, además de 10.218 comandos de navegación y 17.830 cantidades o modificadores de objetos. Pasaron las 91 pruebas de Node, las 56 de Python y la comprobación de tipos.

## Navegación de Moscovia y Rachel

Se verificaron en cada idioma los botones `/navi mosk_in 131/92`, del zar en la misión 2202 (bROWiki 43891, Navi_Npc 17898), y `/navi rachel 106/134`, del encargado de mecas en la ficha 132 (bROWiki 47468, Navi_Npc 21585). El script local `.cache/editorial-audit/relevo/check-navi.py` comprueba las páginas compiladas, incluida la ausencia de las coordenadas anteriores.

La regeneración conserva la base original del registro y toma de `data/source-baselines.json` las revisiones portuguesas posteriores. Conserva el historial Git de esos commits. Al corregir coordenadas, sincroniza también `data/article-presentation.json` con los marcadores de la revisión.

```sh
audit=.cache/editorial-audit
py=.cache/review-env/bin/python
node scripts/article-paths.mjs update "$audit/relevo/rutas-publicadas.json"
node scripts/article-paths.mjs snapshot "$audit/routes142.json"
pnpm build
"$py" -B scripts/section-aliases.py update .next/server/app "$audit/routes142.json" "$audit/previous-sections.json"
pnpm build
"$py" -B scripts/section-aliases.py check .next/server/app "$audit/routes142.json" "$audit/previous-sections.json"
node scripts/article-paths.mjs check "$audit/relevo/rutas-publicadas.json"
"$py" -B scripts/check-rendered-mechanics.py .cache/browiki-source
"$py" -B "$audit/relevo/check-navi.py"
"$py" -B scripts/check-skill-sp.py .cache/browiki-source --client-manifest "$audit/relevo/manifest.json"
"$py" -B scripts/audit_editions.py .cache/browiki-source --require-reviewed
"$py" -B scripts/check-item-labels.py .cache/browiki-source
pnpm test
pnpm lint
"$py" -B -m unittest discover -s tests -p 'test_*.py'
"$py" -B -m unittest discover -s tests -p '*_test.py'
```

## Historial de revisión

- Las guías 124–130 quedaron firmadas. `ciudades87-final` reúne los textos cotejados y las pruebas cubren el equipo conservado al fallar un reinicio de Hugel y el equipo destruido al fallar un encantamiento del biolaboratorio. Se corrigió el destino de la Ilusión del laberinto en Prontera.
- Se firmaron las fichas 6839, 9806, 10546, 10558, 8563 y 6834 y las misiones 7647, 10109, 11898, 11039, 10377 y 10380. Se corrigió el enlace al Glaciar de Escamas Congeladas, la munición requerida por Mezcla de Sonidos y los pasos de la prueba de Inquisidor. Las referencias de cliente se guardaron por artículo y revisión.
- Se firmaron las ediciones de los artículos 11824, 10562, 6114, 6832, 8582, 8935, 11118, 9144, 10542, 10383, 6846 y 140. El cotejo corrigió las ubicaciones de la carpintería de Payon, del Sacerdote Yergus y de Est. También recuperó el arco como arma de Sonata de Kvasir y las duraciones del Altar Platino.
- Se firmaron Sala Final (6503), Pantano Venenoso (10560), Salón de Ymir (7227), Moscovia (146), El secreto del almacén (10101), Leer Libro de Hechizos (9603), Interludio Musical (10550), Lanzar Granada (6833), Lazo de Almas (8573), Disparo Rítmico (10544), Ruina de Glast Heim (10012) y Conflagración (10561). El alias `ymir-hall` se mantiene.
- Se firmaron 148, 8595, 10535, 11117, 9136, 9805, 9897, 10013, 10559, 8583, 6847 y 10551. Se comprobó la bala de escopeta de Tormenta Destructora, la ventana de combo de Explosión Solar, el grupo de una persona para Guerrillero y los nombres de sus NPC según el diálogo.
- Se firmaron 11114, 10553, 8592, 8371, 9976, 11219, 8383, 8580, 8590, 7890, 2502 y 10548. Las pruebas cubren las cinco marcas de la aguja en la misión de Emperador Celestial, el consumo de seis balas de Tiro en Espiral, el daño de Patada de Luna Nueva y Espa, y las cuatro Gran Naturaleza que pide Arivero al ir a Juno.
- Se firmaron 10340, 9142, 9146, 10552, 10543, 6851, 8937, 10538, 10545, 9157, 11031 y 7232. Se comprobó el coste decreciente de AP de Árbol del Infierno, la flecha equipada de Lluvia de Rosas y Furia Metálica, y las opciones del cliente para recolectar la Media Flor y preparar la salsa del castillo de Prontera.
- Se firmaron 8581, 10527, 6835, 6784 y 10547. Se comprobó el modo Luna nueva de Patada de Luna Llena, el consumo de tres balas de Baile de Fuego y que el daño en área alcanza trampas. El ATQM adicional de Botánica se conserva según la revisión portuguesa y queda documentado como provisional.
- Se firmaron Cardenal (10356), Meister (10308), Ejecutor (10300), Biólogo (10355) y Patrulla del Águila (11852). Se corrigieron las siglas de talentos, el nombre de los ABR, la penalización del hacha en la mano izquierda y los requisitos y opciones de la patrulla.
- Se firmaron Espacio Infinito (9285) y Gatchaman (10202) y se revalidaron los enlaces de Pharos (81). Se comprobó `/navi cmd_fild07 58/278`, el alias `infinite-space` en los tres idiomas y las dos cacerías distintas de Gatchaman. Las identidades de monstruos por ID están en `.cache/editorial-audit/relevo/monstruos107.json`.
- Se firmaron Rapsodia del Minero (10549), Puerto Malaya (147), la prueba de Archimago (10281), Diva (10359) y Recuerdos de Sarah (6359). Se comprobó la ubicación del comerciante de munición, los nombres del equipo Bayani y las condiciones para reiniciar la prueba de Archimago. El horario exacto de Recuerdos de Sarah queda pendiente por la discrepancia entre la noticia regional y la revisión de bROWiki.
- Se firmaron Coliseo de monstruos (93), Comisaría (6532), Gran Cruz (6795), El secreto de Torre de Thanatos (10217) y la prueba de Biólogo (10379). Se corrigieron el coste de HP de Gran Cruz, el enlace al Arquero Raydric, los cinco botones de la Torre de Thanatos y los pasos de la mandrágora.
- Se firmaron Martillo de Dios (6838), Cripta (9140), Elementalista (10353), Maestro (10358) y Festival Gastronómico de Prontera (11845). Se comprobó el consumo de monedas de la habilidad, el precio de la tienda de la Cripta y el uso de la Moneda Gourmet de Plata para degustaciones y compras.
- Se firmaron Jardín Oculto (10103), RODEX (6970), Inquisidor (10357), Cola de Dragón (6844) y Laboratorio Werner (8372). Se comprobaron los nombres de los especímenes, el orden rojo y azul, el límite del buzón y el consumo de un misil. La URL anterior `hidden-flower-garden` redirige en los tres idiomas.
- Se firmaron Inicio de sesión diario (7703), Festival de las Mascotas (8764), cambio a Rebelde (6808), Crear Guerrero de Madera (10534) y Perseguidor Abisal (10354). Se cotejaron los nombres de la prueba de tiro, las tres caminatas del festival y el coste de dos Frascos de Terrario. Se conservaron los alias `login-rewards`, `log-and-win` y `pet-festival`.
- Se firmaron Conflicto familiar (7236), los cambios a Diva (10382) y Maestro (10381), Alitea (11077) y Archimago (10277). Se cotejaron las respuestas de la bibliotecaria, los 12 altares y la obligación de asignar los puntos de habilidad. La ficha de Alitea presenta la información confirmada para Japón y conserva el material copiado de Maestro en un archivo plegado. Las pruebas confirmaron que sus tablas no salen del archivo en las dos páginas compiladas.
- Se firmaron Repetición (73), Guardia Imperial (10352), Emperador Celestial (11068), Shinkiro (11072) y Shiranui (11073). Se corrigieron la opción para elegir el nombre de un archivo de repetición y las tres clases previas con sus enlaces. La guía oficial coreana confirma Kagerou y Oboro, que aparecen intercambiados en la noticia LATAM 368.
- Se firmaron Ritual de coronación (7230), Misión OS (8936), Invocar Elemental: Diluvio (10565), Misión regional de Morroc (9147) y Laboratorio Central (6502). Se comprobaron los interruptores, las 04:00 de reinicio según la revisión original, el coste de una Piedra del Agua y los nombres de nueve monstruos por ID. El total de EXP de Morroc queda provisional por la diferencia entre la ficha y los pasos.
- Se firmaron 11897, 8591, 10566, 10567 y 8596. La Santa de la Purificación distingue la sala de la misión principal de la visita diaria de Friederike. Se verificó la redirección desde la URL anterior en los tres idiomas y los botones de cada ruta en español e inglés.
- Se firmaron 84, 8388, 11069, 9415 y 11071. Se cotejaron los nombres de los NPC de Ash Vacuum, tres destinos y los títulos de los libros de Gemelos Levedev, la clase previa de dos evoluciones y las recompensas de 2 o 6 anillos del evento de Sonic. Las dos URLs que cambiaron redirigen en los tres idiomas. Cada nombre oficial devuelve primero su ficha en los índices ES y EN.
- Se firmaron 11070, 11074, 11075, 11076 y 11115. Se comprobó la evolución desde Superprincipiante y se recuperaron dos destinos y los requisitos del cambio a Asceta de Almas. Las fichas de Druida y Karnos distinguen la información japonesa confirmada del material copiado. Los menús relacionados de Druida, Karnos y Alitea también quedan marcados como archivos cerrados.
- Se firmaron 2253, 9148, 6534, 2152 y 2295. La ruta histórica del Rey del veneno se distingue de los pasos del diario LATAM. En Payon sigue pendiente verificar la EXP base total en el servidor. Se conserva la ruta `registration-of-memories` y los dos encabezados anteriores.
- Se firmaron 10564 y 10568. Las descripciones de cliente 5375 y 5379 confirman los objetos y bonos. Los nombres de los modos siguen siendo provisionales. Se guardaron las anclas anteriores.
- Se firmó 8594 en ambos idiomas. Se verificaron las dos áreas de Estrellas Fugaces y el daño doble al objetivo marcado.
- El lote 122 cubrió las cuatro variantes de Zona Acidificada. La descripción regional distingue la celda en la que se genera la zona del área que recibe el ataque inicial.
- En el lote 123 se firmaron 7237, 10053, 10318, 9016, 9355, 10100, 10305, 11116, 7895, 10321 y 7235. La misión de Hiperprincipiante usa Grape y Deporte en la instancia. Se conservaron las rutas anteriores de Valor Sentimental y El Sueño Sombrío.
- En el lote 124 se firmaron 100, 6752, 6840, 8818, 9003, 9242, 9590, 9886, 9973 y 10102. Las fichas de eventos distinguen los textos del cliente y los datos históricos de bRO. El recuento de vales de 10102 sigue pendiente de verificación en el servidor.
- El lote 125 abarca las primeras 12 filas de `.cache/editorial-audit/inv125`. Se separaron los enlaces e iconos de Papa y Carne en Rockridge, se corrigieron las coordenadas de Payon y Verus y se cotejaron los requisitos de Lluvia de Fuego, Nudillos de Acero y Amenaza Mortal.
- El lote 126 cubre las filas 13 a 24. Se recuperaron los versos de la familia real, el destino de Claude y las dos variantes del Báculo del Sobreviviente. La tabla de monstruos del cliente confirmó los nombres de 2473, 3758, 3764, 3804 y 20260. Los destinos de 2209 y 9983 están preparados y su lectura queda para el lote 127.
- Los lotes 127 a 129 incluyen los versos del Bardo, la prueba de Perseguidor de Sombras, los Susurros de las valquirias, los destinos de Verus y las criaturas de cada dificultad de la Mansión de la Desilusión. Las contraseñas se cotejaron con los textos locales, sin comprobarlas en servidor.
- Los lotes 130 y 131 recuperan el coste de 1.000 fragmentos de Edda Arunafeltz, los tres juramentos de Touha, los materiales de OSC1127 y las variantes de las instancias de Thanatos y Charleston.
- El lote 132 cubre 12 artículos en ambos idiomas, entre ellos Lasagna, Lutie, Rockridge, las Familias Reales y el Banquete Real. Se corrigieron las ubicaciones del cliente y se conservaron los destinos de los enlaces anteriores.
- Los lotes 133 a 138 incluyen también Atributos, La Señal, Mercenarios y Efectos negativos. Se comprobaron las respuestas del cliente, los pasos de baile, las ubicaciones por NPC y los nombres de los monstruos por ID.
- Los lotes 139 y 140 cubren el Edén, mascotas, Mora, Guerra del Emperium, comandos y glosario. Se verificaron 158 mecánicas.
- Los lotes 141 y 142 completaron las 30 ediciones restantes. Se corrigieron los enlaces de los jefes del Sindicato de las Ciudades, la clase de Amenaza Mortal, los ingredientes de Presión de Escudo y la distinción entre los dos logros del capitán Ferlock.
- La lectura está completa. En 738 artículos, al menos una edición conserva referencias provisionales en `provisional_terms` del registro. Consulta `data/game-terms.json` y `data/editorial-uncertainties.json` para distinguir las fuentes del cliente, los alias y las decisiones editoriales.
- Sigue usando los nombres de navegación para localizar al personaje y los del diario al citar el texto del juego. Si difieren el cliente, la revisión portuguesa o los idiomas, registra el conflicto en `data/editorial-uncertainties.json`. Las correcciones persistentes se aplican durante la regeneración.

## Rutina para futuras actualizaciones

1. Trabaja con un lote corto, por ejemplo 3–5 artículos. Genera una vista con el original y ambas ediciones en paralelo. Cada tripleta repetida remite a su primera aparición. Lee también los títulos, los resúmenes y los atributos de imagen.
   ```sh
   .cache/review-env/bin/python -B .cache/editorial-audit/monster-pack.py 132 133
   ```
2. Resuelve nombres por ID del juego, código de mapa, coordenada o diario. `data/game-terms.json` conserva nombres y procedencia por idioma. El manifiesto del cliente está en `.cache/editorial-audit/relevo/manifest.json`. Los originales están en `.cache/browiki-source`, los catálogos de objetos en `.cache/client-items` y los nombres de navegación en `.cache/navigation-terms.json`. Para `data/context-missions.toml`, el generador de trabajo `context-regenerate.py` lee `extra-siblings` y las decisiones previas. Añade allí las correcciones si vuelves a usar ese generador.
3. Regenera en un directorio nuevo con `.cache/review-env/bin/python -B scripts/check-regeneration.py .cache/browiki-source --client-manifest .cache/editorial-audit/relevo/manifest.json --keep .cache/editorial-audit/clean-next`. Un informe de diferencias antes de importar es esperable. Compara los cambios de ediciones ya firmadas con `signed-delta.py` en la caché. Las correcciones y firmas exactas de los lotes anteriores están en los archivos `*complete.json`.
4. Importa mediante `pnpm content:import`. `import-approved.py` comprueba los cambios de ediciones que ya tenían firma. `collect-signatures.py --write` solo recoge firmas que coincidan con las ediciones importadas. Para aprobar una lectura nueva usa `scripts/sign_editions.py --record ID:en ID:es` tras comprobar el contenido completo. Actualiza el registro con `.cache/review-env/bin/python -B scripts/audit_editions.py .cache/browiki-source --write`.
5. Antes de publicar otro corte, contrasta la página compilada, ejecuta las pruebas y repite la regeneración desde la base histórica en un árbol limpio. `.cache/review-env/bin/python -B scripts/audit_editions.py .cache/browiki-source --require-reviewed` controla el cierre editorial. Su resultado debe seguir siendo negativo mientras falte una sola edición.

Si desaparece el entorno temporal `.cache/review-env`, crea un entorno Python 3.12 o superior e instala `ctranslate2`, `sentencepiece` y `lxml`. La copia local del manifiesto y la lista histórica de rutas se guardaron junto a la cola para que sobrevivan a la limpieza de los directorios temporales.
