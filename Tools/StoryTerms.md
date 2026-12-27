# Índice de términos de tramas en inglés

Esta proyección usa palabras de sinopsis en inglés para buscar obras. Deriva de [Anime Dataset 2023 de Sajid (dbdmobile), versión 5 de Kaggle](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5), que recoge información de MyAnimeList. Se verificó que el archivo `anime-dataset-2023.csv` del paquete de Kaggle y la [copia de himedesu04/Animes](https://huggingface.co/datasets/himedesu04/Animes/blob/main/anime-dataset-2023.csv) tienen la misma huella SHA-256.

Los identificadores de Neko y las etiquetas de `story-tags.js` derivan de [anime-offline-database de manami-project, edición 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27). Estas bases derivadas se ofrecen bajo Open Database License 1.0 (ODbL) y sus contenidos bajo Database Contents License 1.0 (DbCL). Se incluyen las atribuciones y los textos de ambas licencias en [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE).

## Reproducción

Desde la raíz del código, con la edición correspondiente de `Resources/NekoIndex.sqlite` y `Resources/story-tags.js` ya instaladas, ejecuta lo siguiente con Python 3 y una copia local del CSV.

```sh
set -eu
source_csv=/ruta/a/anime-dataset-2023.csv
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StoryTerms.py "$source_csv" "$temp/story-terms.js"
node --check "$temp/story-terms.js"
cmp "$temp/story-terms.js" Resources/story-terms.js
```

El generador comprueba el SHA-256 del CSV, `60fbcd6772f0bdad1bad1824486a6a87d0df1e69a6323f8d9eca6c8bc7218115`. Si la edición cambia hay que examinar los campos, la cobertura y el vocabulario antes de actualizar la huella. Al omitir el último argumento, el script regenera directamente el recurso de la aplicación. La huella de la versión de referencia del recurso es `57a26207d88f2012fbfdf704106f86937ec7ea9c3770a42287a201302fe65263`.

## Condiciones de coincidencia y contenido

1. La obra debe existir en la proyección de [StoryTags](StoryTags.py). También se exige una fila de hechos verificada con dos o más vínculos, el mismo identificador MAL, año inicial y formato exacto, incluidos TV, ONA y película como tipos distintos. Se descartan ambigüedades, fechas ausentes y discrepancias con la temporada de estreno. Un título parecido no habilita la asociación.
2. La obra debe estar emitida o en emisión. La colección base de `RATINGS` incluye G, PG, PG-13 y R por violencia o lenguaje. Solo para términos y recuentos, `LEXICAL_RATINGS` añade la clasificación `R+ - Mild Nudity` si la ficha no figura como adulta y la sinopsis supera todos los filtros de términos. La selección multilingüe conserva la clasificación base. Se excluyen Rx, clasificaciones desconocidas, fichas adultas y marcadores explícitos en los metadatos o la descripción. Se aplican los filtros compartidos con StoryTags y se retiran términos sensibles adicionales. Esta proyección no controla el acceso al reproductor.
3. Se retiran atribuciones, enlaces, etiquetas, referencias bibliográficas y texto de relleno. Se pliegan los acentos, se separan las palabras latinas de dos a treinta letras y se filtran palabras funcionales y excesivamente frecuentes. Los nombres de personajes pueden contribuir a la recuperación igual que los lugares, objetos o acciones.
4. Cada entrada conserva entre 4 y 96 términos distintos. Para documentos largos se priorizan las palabras con menor frecuencia documental en la colección base y se resuelven empates por orden alfabético. La salida ordena cada conjunto alfabéticamente. Prescinde de repeticiones, puntuación, posiciones, frases, textos completos, imágenes y enlaces. La lematización y la puntuación de una pregunta pertenecen al lector de Neko.

## Contrato y cobertura

`globalThis.NekoStoryTerms()` devuelve pares de identificador numérico de Neko y una cadena de palabras en minúsculas separadas por espacios. Los identificadores están ordenados y son únicos. Las 24.905 filas del CSV dieron lugar a 8.326 documentos, 34.488 términos distintos y 295.763 relaciones. La mediana son 30 términos por documento. El recurso ocupa 2.265.999 bytes.

| Formato | Documentos |
| --- | ---: |
| TV | 3.754 |
| Película | 2.718 |
| ONA | 1.854 |

La unión con las 2.439 fichas en español comprende 8.959 identificadores. Hay 1.806 en ambas proyecciones y 6.520 que solo aporta el índice en inglés. Una consulta puede coincidir con un término usado de forma incidental. Los nombres, la presencia de temas y el parecido semántico se deben contrastar con la edición solicitada. Una sinopsis ausente o una serie posterior a la instantánea pueden requerir otras fuentes.

## Recuento histórico de miembros

`Resources/story-prior.js` es otra proyección de Anime Dataset 2023 de Sajid (dbdmobile), bajo las licencias y atribuciones indicadas arriba. `globalThis.NekoStoryPrior()` devuelve 10.823 pares de identificador de Neko y valor entero positivo del campo público `Members`. Los pares están ordenados por identificador y ocupan 134.896 bytes. El recurso contiene únicamente recuentos agregados.

La generación reutiliza la huella del CSV, la edición de StoryTags y la asociación por MAL, formato y año de estreno. Se aplican las mismas exclusiones por clasificación y contenido. La sinopsis es opcional en la colección base. Para las 149 altas de R+ se exige que la edición esté en el índice de términos. Entre los 8.326 documentos de términos, 8.316 cuentan con esta señal y los otros diez tienen un cero en origen.

La cifra histórica puede ayudar a desempatar hipótesis ya fundamentadas. No mide la calidad, la actividad actual ni las preferencias de una persona. Una obra posterior al corte o sin recuento válido no debería quedar penalizada por esa ausencia.

```sh
set -eu
source_csv=/ruta/a/anime-dataset-2023.csv
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StoryPrior.py "$source_csv" "$temp/story-prior.js"
node --check "$temp/story-prior.js"
cmp "$temp/story-prior.js" Resources/story-prior.js
```

La huella SHA-256 de esta proyección es `85853a58efcb871a2836d673286bd0661d3bf911bb970c1e675c558a3508bd93`.
