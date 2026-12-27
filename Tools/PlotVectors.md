# Recuperación semántica de tramas en español

Mika busca argumentos por significado en un conjunto de sinopsis de los directorios públicos de JKAnime. La edición del índice es la misma que en [las pistas léxicas](Clues.md). La proyección usa los identificadores canónicos de Neko y las 2.439 sinopsis que pasaron los filtros de formato, edición y procedencia de `plot_words.py`. Los créditos de los metadatos están en [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE).

## Cómo se prepara

Ejecuta estas órdenes desde la raíz del código de Neko en macOS con las herramientas de Xcode. Necesitas los mismos listados de `animes1` a `animes119` y de `peliculas1` a `peliculas16` empleados en `plot-words.js`. El corpus temporal debe quedar fuera de la aplicación.

```sh
set -eu
umask 077
pages=/ruta/a/listados
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
python3 -B Tools/plot_words.py "$pages" --corpus "$temp/corpus.json"
xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library Tools/PlotVectors.swift -o "$temp/vectorizar"
"$temp/vectorizar" "$temp/corpus.json" "$temp/NekoPlots.bin"
shasum -a 256 "$temp/NekoPlots.bin"
cmp Resources/NekoPlots.bin "$temp/NekoPlots.bin"
```

La opción `--corpus` comprueba la proyección léxica completa antes de exportar las sinopsis de origen. Aborta si cambia la edición o si ya existe el destino. El modo normal sigue generando `Resources/plot-words.js`. Al renovar el catálogo, regenera primero los datos léxicos, comprueba las coincidencias y sustituye el binario y el índice en la misma compilación.

## Datos y cálculo

- `Tools/PlotVectors.swift` usa el modelo de oraciones en español de Natural Language. Cada vector se cuantiza por su máximo absoluto a 640 enteros con signo de ocho bits. El archivo mide 1.570.740 bytes. Contiene una cabecera de 24 bytes con la firma ASCII `NEKOPLT1` y cuatro enteros UInt32 en orden little-endian que indican la fecha de la base en formato AAAAMMDD, la revisión del modelo, el número de dimensiones y el número de filas. Cada fila incluye un identificador UInt32 y sus componentes. No se distribuyen los textos completos en el archivo ni se usan mensajes o preferencias de perfiles para prepararlo.
- `Sources/PlotVectors.swift` carga la matriz al recibir la primera consulta. Valida el tamaño, la revisión local del modelo, la dimensión y el orden de los identificadores. Si recibe `indexDate`, compara también la fecha con la de SQLite. Ante un archivo ausente, una revisión incompatible o una incoherencia estructural se conserva la búsqueda por otras vías. `release()` libera la matriz y permite recargarla. La instancia se usa desde el actor que atiende las consultas del índice.
- El texto para la búsqueda semántica omite fórmulas de petición al principio y al final. Esto evita que la frase interrogativa pese más que las pistas breves. El texto de la conversación se conserva.
- Las filas unitarias permiten calcular el coseno. Para reducir el efecto de las direcciones muy frecuentes, el motor estima la media y la dispersión de las filas del corpus al cargarlo. Si X es la matriz centrada y L el factor de Cholesky de XᵀX + 0,01 I, proyecta con L⁻¹ tanto las filas como la consulta centrada y vuelve a normalizar. La puntuación promedia el coseno inicial y el de la proyección. La regularización limita el peso de direcciones de varianza casi nula. Si esa proyección falla, queda el coseno inicial. La transformación se calcula con el corpus público y no ajusta los pesos del modelo de Apple.
- El resultado es una lista de pares de identificador y similitud. La similitud sirve para recuperar candidatos y no equivale a una probabilidad de acierto. La decisión debe contrastarse con títulos, etiquetas, formato, año y pistas de la sinopsis. El vector por sí solo no establece si una obra está disponible para reproducir.

## Contraste de la recuperación

En una prueba local de 180 consultas, 152 tenían un título esperado que coincidía con una obra del corpus. Se inspeccionó el puesto del primer título válido antes de cualquier verificación posterior. La tabla mide únicamente la recuperación semántica. Las variantes se compararon sobre la misma muestra de desarrollo, sin estimar precisión en usuarios nuevos.

| Variante | Primer puesto | Entre los primeros 24 |
| --- | ---: | ---: |
| Coseno del mensaje completo | 6 | 35 |
| Coseno de la descripción | 19 | 68 |
| Descripción y ambos cosenos | 50 | 96 |

La frase breve de la captura, con o sin la pregunta final, situó en primer lugar la edición de 1998 de *Serial Experiments Lain*. Las tres primeras similitudes fueron 0,4240, 0,3795 y 0,3778. En contraste, una descripción del cuaderno que mata al escribir un nombre obtuvo 0,4831 para otra historia. Por eso un umbral fijo de similitud es insuficiente.

Con el ejecutable optimizado, la primera consulta de diagnóstico tardó 56 ms y la mediana de las siguientes fue de 4 ms en el equipo de prueba. Esos tiempos incluyen el cálculo local con las 2.439 filas. El diálogo, la planificación y la red se miden por separado.
