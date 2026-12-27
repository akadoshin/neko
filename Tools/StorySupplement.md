# Fichas complementarias para la búsqueda de Mika

`Resources/story-supplement.js` contiene únicamente metadatos públicos de ediciones que carecen de una ficha fiable en la base principal. La generación lee SQLite en modo inmutable. No renumera sus registros, modifica perfiles ni calcula recomendaciones. El recurso no acredita que un título se pueda reproducir en una región o en un proveedor determinado.

## Fuentes y atribución

La proyección combina [anime-offline-database de manami-project, versión 2026-27 del 4 de julio de 2026](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27) y [Anime Dataset 2023 de Sajid (dbdmobile), versión 5 de Kaggle](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5), que recoge datos de MyAnimeList. La [copia de himedesu04/Animes](https://huggingface.co/datasets/himedesu04/Animes/blob/main/anime-dataset-2023.csv) contiene el mismo archivo CSV. La base derivada se ofrece bajo Open Database License 1.0 (ODbL) y sus contenidos bajo Database Contents License 1.0 (DbCL). Los textos completos se encuentran en [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE).

## Reproducción

Con los archivos de ambas ediciones descomprimidos y los recursos de NekoIndex y StoryTags presentes, ejecuta desde la raíz del proyecto lo siguiente.

```sh
set -eu
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/StorySupplement.py /ruta/a/aod.json /ruta/a/anime-dataset-2023.csv "$temp/story-supplement.js"
node --check "$temp/story-supplement.js"
cmp "$temp/story-supplement.js" Resources/story-supplement.js
```

El script comprueba las huellas SHA-256 de entrada de [StoryTags](StoryTags.py) y [StoryTerms](StoryTerms.py), así como la edición y licencia de SQLite. Revisa el vocabulario y las condiciones de identidad al cambiar de fuente. Al omitir el destino se regenera el recurso distribuido. Su huella SHA-256 es `da2dc6f5e5a410d514b702ea378b8cce4eff698da9f35cca7fe98fa9b62e85ec`.

## Identidad y selección

* La ficha requiere coincidencia por MAL, año inicial, tipo y al menos un nombre normalizado, dos dominios de procedencia como mínimo, episodios conocidos y estado emitido o en emisión. Si las fuentes declaran recuentos de episodios distintos se descarta la edición.
* Se excluyen los identificadores MAL y AniList existentes. También se excluye el mismo título normalizado en el mismo año y formato de StoryTags o de una ficha con dos o más fuentes. Una referencia aislada sin identificadores puede coexistir en SQLite. Para resolverla, prioriza la edición con identidad confirmada y conserva su año, medio y proveedores de origen.
* El CSV debe acreditar género y clasificación G, PG, PG-13, R por violencia o lenguaje o R+ por desnudez leve. Se excluyen Rx y las clasificaciones desconocidas. Se descartan títulos, géneros y descripciones explícitos, así como marcadores de audiencia exclusivamente adulta.
* Las etiquetas de temas o escenas señaladas en `INCIDENTAL` no determinan por sí solas la clasificación de toda la obra. Nunca pasan al recurso. En la categoría R por violencia o lenguaje, se retiran también las menciones de problemas sociales como el acoso sexual y las etiquetas específicas de fetiches. Se conservan los filtros independientes de sinopsis, clasificación, título y género.
* Cada edición debe aportar un género reconocido, entre 1 y 24 etiquetas seguras y entre 4 y 96 palabras distintas. La frecuencia documental resuelve qué conservar en documentos largos. Las palabras se ordenan alfabéticamente, sin frases ni posiciones. No deben usarse como una sinopsis para mostrar.

## Contrato y cobertura

`globalThis.NekoStorySupplement()` devuelve una lista de fichas ordenadas por `id`. El identificador es 1.000.000 más el valor de `idMal` y pertenece a un espacio independiente de las claves de SQLite. `anilist` es el identificador de AniList. `title`, `aliases`, `year`, `type`, `genres`, `studios`, `minutes`, `episodes`, `status`, `origin`, `season`, `sources`, `picture` y `kind` describen la edición. `sources` cuenta dominios de metadatos, no servidores de vídeo. `picture` contiene una URL comprobada por patrón. `tags` es una lista de temas y `words` es un conjunto de palabras separado por espacios. `members` es el recuento histórico de miembros de la fuente, sin información personal.

La edición revisada contiene 481 fichas, de las cuales 369 son de televisión, 78 películas y 34 ONA. Abarca 8.950 palabras distintas y 1.401 etiquetas en 828.380 bytes. Hay 15 clasificaciones G, 2 PG, 292 PG-13, 106 R y 66 R+. De los campos opcionales faltan 3 identificadores de AniList, 4 estudios, una duración, 16 orígenes y una temporada de estreno. Las ausencias se representan con cero, lista vacía, `unknown` o `undefined` según el campo.
