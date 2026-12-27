# Índice local de Inicio, Explorar y el buscador

`Resources/explore-index.js` expone `NekoExploreIndex.asOf` y `NekoExploreIndex.rows()`.
Cada llamada materializa filas independientes. La aplicación comparte el índice entre vistas. No hay consultas de
red al construir las filas ni se guarda información de perfiles.

## Reproducción

Desde la raíz de Neko, con Python 3.10 o superior, usa la misma base de datos y el
mismo CSV que para `StoryTags.py` y `StoryTerms.py`. Los identificadores, las fechas
y las sumas de verificación deben corresponder a esos recursos y a `NekoIndex.sqlite`.

```sh
python3 -B Tools/ExploreIndex.py /ruta/listados /ruta/aod.json /ruta/anime-dataset-2023.csv 2026-12-27
```

El modo predeterminado lee los listados locales. Añade `--fetch` y usa una carpeta
nueva para consultar una nueva instantánea pública. Actualiza también la fecha del
comando. Se consulta el directorio ordenado por popularidad para cada tipo con
una pausa de un segundo y un máximo de 250 páginas por tipo. Se conservan solo
los campos de identificación y estado. Los archivos ya presentes se reutilizan.
Un error de descarga detiene la operación antes de sustituir el recurso.
`--output /ruta/prueba.js` permite verificar una regeneración sin tocar el original.

## Procedencia y decisiones

- [Directorio JKAnime](https://jkanime.net/directorio) para título, ruta, tipo y estado. La URL de la ficha y la ruta de portada anunciadas deben coincidir con el identificador. Se omiten los estrenos futuros y las marcas de contenido adulto. La generación del índice no requiere descargar imágenes ni vídeos. Una ruta publicada no garantiza la disponibilidad del reproductor.
- [Anime Offline Database, versión 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27), del 4 de julio de 2026, mediante `NekoIndex.sqlite` y el suplemento revisado. Se exige respaldo de al menos dos fuentes y un identificador de AniList o MyAnimeList. La unión usa el formato exacto y nombres normalizados. Primero se comprueba el título principal y después sus alias. Se descartan ambigüedades, años incompatibles y duplicados por ruta, edición o identificador. OVA y especiales recuperan los hechos directamente de la misma edición de la base porque no están en la tabla `facts`.
- [Anime Dataset 2023 v5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5) aporta géneros, grafías de estudios, clasificación de audiencia y alias contrastados por identificador, año, tipo y nombre. Una ficha todavía sin estrenar ni clasificar en 2023 no invalida una obra verificada en el corte posterior. Los filtros del índice general y de `StorySupplement` siguen vigentes.
- `reception.score` es la mediana pública de la edición en Anime Offline Database sobre diez. Se conserva la precisión de origen. `votes: 0` significa que falta el recuento de votos. Sin mediana se omite `reception`. El peso interno `quality` queda fuera del recurso.
- `total: 0` indica conteo ausente, discutido o en curso. `releaseSeason` es la estación de estreno. Los motivos son descriptores normalizados en español derivados de etiquetas, con cobertura desigual. No son sinopsis ni afirmaciones sobre el argumento central.
- Las bases derivadas se distribuyen bajo ODbL 1.0 y DbCL 1.0. Véanse los créditos y textos completos de [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE).

## Resolución de ediciones

[ExploreEvidence.json](ExploreEvidence.json) conserva 178 extractos de metadatos de fichas públicas de JKAnime consultadas el 27 de diciembre de 2026. Se guardó la URL indicada por la propia ficha junto con sus datos de identificación, emisión, duración y géneros. Se omitieron las sinopsis e imágenes. La revisión de fichas complementarias se detuvo al recibir el límite de solicitudes del sitio después de consultar 187 de 199 candidatas. Para una actualización, contrasta las fichas dudosas con el directorio y usa `--evidence /ruta/evidencia.json` con ese mismo formato y la fecha de la consulta.

La segunda pasada conserva las ediciones que ya pudieron verificarse. El nombre de la obra, formato, estado y ruta de cada ficha deben coincidir con el directorio. Para distinguir homónimos exige además el año de emisión exacto y descarta candidatas ambiguas. Puede normalizar la grafía de una temporada sin cambiar su número. Se conservan sufijos que formen parte del nombre de una película.

Para los títulos anunciados en julio se exige que la fecha de emisión ya haya pasado, que la ficha confirme episodios y géneros y que los identificadores de la edición satisfagan las mismas comprobaciones de fuentes. Esas fichas no usan una nota preliminar ni un número definitivo de episodios. El índice semántico de tramas tiene su propio corte y el alta de una ficha de catálogo no implica un nuevo vector de sinopsis.

## Cobertura de la instantánea de diciembre

Se combinaron 177 páginas locales con 5 224 entradas. El índice conserva las 3 623 rutas anteriores y suma 149 ediciones verificadas, para un total de 3 772. Incluye 2 634 series, 408 películas, 385 ONA, 193 OVA y 152 especiales. Hay 3 679 medianas y 3 620 conteos no nulos. El índice cubre 14 géneros, 17 temas, 52 motivos y 482 estudios. Dos ONA sin géneros confirmados siguen disponibles por nombre. La búsqueda en vivo complementa el catálogo instalado.

Para comprobarlo, ejecuta `python3 -B Tests/ExploreEvidence.py` y `node --test Tests/Typeahead.test.cjs Tests/Explore.test.cjs`. El primer recorrido contrasta los metadatos y las rutas. El segundo resuelve las ediciones y evalúa las combinaciones de filtros.
