# Pistas para identificar una obra

La búsqueda compara lo que recuerda una persona con los temas de anime-offline-database. Una etiqueta describe una característica de la obra y puede ser secundaria. Una pista breve como «hermanos» también aparece en historias muy distintas. Por eso Neko cruza las coincidencias con las palabras de la trama, el año, el formato y las hipótesis del asistente.

## Procedencia y alcance

La edición de anime-offline-database de manami-project del 4 de julio de 2026 aporta las etiquetas. La proyección se distribuye con las licencias ODbL 1.0 y DbCL 1.0 de [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE). Esta edición contiene 114 grupos de conceptos con 35.617 relaciones para 10.553 obras identificadas en el índice de Neko. El archivo ocupa 719.156 bytes. La cobertura varía según las etiquetas de cada edición. Las obras sin etiquetas compatibles aún pueden aparecer por otras vías del catálogo.

## Reproducción

Desde la carpeta de Neko, usa el mismo archivo comprimido de la distribución 2026-27 que en `Tools/prepare-index.command`. El generador lee la base de datos de Neko en modo de solo lectura y comprueba la fecha, la licencia, la cantidad de registros, el título, el año y el formato de cada ID antes de escribir.

```sh
set -eu
SOURCE=/ruta/al/anime-offline-database-minified.json.zst
test "$(shasum -a 256 "$SOURCE" | cut -d' ' -f1)" = 5672cef0fd729a7f7810fc9cf7d54007612aee83fbcf44dd370359c82db6373a
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
zstd -dq "$SOURCE" -o "$tmp/aod.json"
python3 -B Tools/clues.py "$tmp/aod.json" "$tmp/clues-data.js"
cmp "$tmp/clues-data.js" Resources/clues-data.js
node --test Tests/Clues.test.cjs
```

Para actualizar la proyección después de cambiar el vocabulario, genera el archivo de salida en `Resources/clues-data.js` y vuelve a ejecutar las pruebas. Para cambiar de distribución hay que regenerar también el índice y cualquier recurso que dependa de sus identificadores.

## Cómo se calcula la coincidencia

El recurso expone una función que construye los datos al recibir una primera consulta válida. Se pliegan las tildes y se detectan formas en español e inglés. Cada concepto suma como máximo una vez. Las frases compuestas tienen preferencia sobre sus fragmentos. Para palabras largas se admite un error de escritura cuando la corrección apunta a un solo grupo. Una negación próxima excluye el término tanto del conteo de palabras como de las etiquetas y la corrección de errores ortográficos. El resto del mensaje conserva sus pistas. La pregunta «¿te suena?» se elimina antes de comparar las formas de «soñar».

Cada grupo mantiene una lista de referencias a obras. Los dos bits inferiores codifican cuántas etiquetas equivalentes apoyan la relación, con un tope de cuatro. Los otros bits señalan la posición de la fila en la tabla de obras. Cada obra conserva su ID original. La puntuación favorece indicios poco frecuentes y combinaciones de varias pistas. La cobertura de fuentes, la calidad de la ficha y una coincidencia parcial del título contribuyen al orden.

`NekoClues.search(text, format, year)` entrega hasta diez candidatos. `NekoClues.match(text, id)` comprueba una hipótesis concreta incluso fuera de ese límite. Los resultados incluyen etiquetas legibles y una señal de respaldo fuerte que exige dos o más conceptos. Esta señal mide la correspondencia con las etiquetas, sin garantizar que una sola obra coincida con la descripción. Ningún resultado de este módulo inicia solicitudes de red o crea una ficha de reproducción.

## Palabras de las sinopsis en español

`python3 -B Tools/plot_words.py /ruta/a/paginas` regenera `Resources/plot-words.js`. Usa los listados públicos de JKAnime con la misma convención de `Tools/starters.py`. Esta versión utilizó 119 páginas de series y 16 de películas, ordenadas por popularidad. El generador valida las rutas del directorio, descarta fichas sin una coincidencia única en el índice para su formato y vincula cada resultado con un identificador local y una edición. Conserva conjuntos de palabras ordenados alfabéticamente. No se distribuyen páginas, cookies ni sinopsis íntegras.

En la primera consulta por descripción, `identify.js` normaliza términos, agrupa variantes y construye un índice invertido en memoria. Los términos presentes en pocas obras pesan más. El buscador cruza estas coincidencias con las etiquetas y con los títulos que sugiere Apple Intelligence. Solo el catálogo local de referencias puede resolver esos títulos. Si las pistas son débiles o contradictorias, Mika puede pedir otra pista. El recuento de episodios y el año se obtienen de la edición resultante. Las variables «fuerte» y «puntuación» son señales de ordenación, sin interpretación probabilística.


## Selección y comprobación de una obra

1. El índice de sinopsis descompone la petición en términos distintos y los contrasta con las palabras de cada obra. Expresiones de aspecto como «pelo azul» cuentan como una sola pista. Una descripción genérica de una o dos pistas da lugar a una pregunta de aclaración.
2. `NekoClues.select` calcula las etiquetas una sola vez. Devuelve las diez primeras coincidencias más las correspondencias de los ocho mejores resultados de sinopsis. Las candidaturas se unen por identificador. Se consultan hasta ocho títulos en el índice local, incluidas hasta tres propuestas del modelo.
3. `verified` comprueba los metadatos de las ediciones que devuelve el índice. `corroborates` comprueba si el título también tiene apoyo en las pistas y exige mayor cobertura cuando no hay sugerencia del modelo. La presencia del título en una respuesta del modelo no basta para crear una ficha.
4. `choose` contrasta las historias clasificadas. Cuando varias temporadas comparten la premisa principal se intenta mostrar la primera entrega corroborada. Un año explícito restringe las ediciones. Solo se muestran dos adaptaciones juntas con formato, familia, alias y estudio en común y años distintos. Estos criterios son conservadores y pueden omitir otras adaptaciones.
5. `card` convierte la edición seleccionada en una ficha de catálogo o en una referencia de búsqueda. Si las pistas resultan insuficientes, la aclaración se adapta al año, al aspecto descrito, a la cantidad de detalles o al formato.

Las pruebas de `Tests/Clues.test.cjs` y `Tests/Identify.test.cjs` aíslan recuperación, negación, privacidad y contexto. El conjunto `Tests/MikaScenarios/sets/pistas.json` comprueba 124 turnos del recorrido de la app. Incluye 112 identificaciones con el año y el título de la primera ficha, además de 12 solicitudes de aclaración sin fichas. Las preguntas se redactaron con obras presentes en los índices locales, de modo que el resultado no estima la precisión para obras ausentes del catálogo ni para cualquier descripción libre.
