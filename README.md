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

[bROWiki declara CC BY 3.0 para sus contribuciones](https://browiki.org/wiki/BROWiki%3ADireitos_de_autor). Su [robots.txt](https://browiki.org/robots.txt) declara `use=reference`. El catálogo usa esa fuente como referencia y enlaza a sus autores. Para ampliar la cobertura con artículos completos se necesita una exportación o fuente autorizada para su reproducción y, para material de terceros, los permisos correspondientes.

El proyecto incluye siete referencias breves propias en ambos idiomas. Las fichas distinguen estas referencias, las traducciones completas importadas y los artículos que solo tienen el original. Todas enlazan a bROWiki. Las traducciones también enlazan a la revisión de partida y al historial de colaboradores.

Para importar una edición revisada, usa un JSON con una entrada por par ID e idioma y ejecuta `pnpm content:import /ruta/ediciones.json`.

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

La compilación pregenera las fichas con contenido publicado en español e inglés. Las fichas en portugués y las fichas que todavía enlazan al original se generan y quedan en la caché de Next.js desde la primera visita. El buscador consulta el catálogo local en cada solicitud. Los cambios de catálogo o traducción se publican con un nuevo despliegue.

## Licencia del código

© 2026 Juan Carlos Lamas. El código fuente propio de ROLA Tools Wiki se distribuye bajo [Creative Commons Atribución 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). El [texto legal está en LICENSE](LICENSE).

El contenido atribuido a bROWiki y las dependencias se rigen por sus respectivas licencias. La tipografía Barlow se distribuye bajo la [SIL Open Font License 1.1](public/OFL.txt).
