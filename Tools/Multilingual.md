# Recuperación multilingüe por sinopsis y etiquetas

[Multilingual.swift](../Sources/Multilingual.swift) busca obras por la cercanía entre la pregunta en español y los vectores de sus sinopsis y etiquetas en inglés. Es una señal para encontrar candidatos. El parecido temático por sí solo puede confundir obras y ediciones. El consumidor debe contrastar las pistas y admitir que faltan datos.

## Reproducción

Se usaron Python 3.14, NumPy 2.4.2, tokenizers 0.22.2 y safetensors 0.8.0 en macOS arm64. Desde la raíz del proyecto, con `Resources/NekoIndex.sqlite` y `Resources/story-tags.js` de la misma edición, prepara estas entradas locales.

* [potion-multilingual-128M de Minish Lab](https://huggingface.co/minishlab/potion-multilingual-128M/tree/73908c3438cf03b6a01bcb9611d62b23d0726f08), archivos `model.safetensors` y `tokenizer.json`.
* [FrequencyWords de Hermit Dave, español de OpenSubtitles 2018](https://github.com/hermitdave/FrequencyWords/blob/master/content/2018/es/es_50k.txt), archivo `es_50k.txt`.
* [Anime Dataset 2023 de Sajid, versión 5](https://www.kaggle.com/datasets/dbdmobile/myanimelist-dataset/versions/5), archivo `anime-dataset-2023.csv`. La [copia de himedesu04](https://huggingface.co/datasets/himedesu04/Animes/blob/203237067069bc1bf1b6399947f3d6d0c3d08efc/anime-dataset-2023.csv) es idéntica.

```sh
set -eu
src=/ruta/a/entradas
tmp=$(mktemp -d)
python3 -B Tools/Multilingual.py "$src/model.safetensors" "$src/tokenizer.json" \
  "$src/es_50k.txt" "$src/anime-dataset-2023.csv" "$tmp/NekoMulti.bin"
cmp "$tmp/NekoMulti.bin" Resources/NekoMulti.bin
```

El generador comprueba las cuatro huellas SHA-256 antes de codificar los textos. El último argumento permite generar una copia temporal. Si se omite, escribe en `Resources/NekoMulti.bin`. La salida revisada del 4 de julio de 2026 tiene 9.957.665 bytes y SHA-256 `ab0f6c63502df007eb32998d9b12580c520aeb9f7aeff423542e1d9d5cd7b05b`. La reproducción en el entorno indicado dio una copia idéntica. El redondeo puede variar con la implementación numérica.

Al distribuir el recurso se deben incluir [NekoMulti.LICENSE](../Resources/NekoMulti.LICENSE) y [NekoIndex.LICENSE](../Resources/NekoIndex.LICENSE). Se conservan las licencias de cada componente, MIT para los pesos, CC BY-SA 4.0 para la selección de subpalabras y ODbL 1.0 con DbCL 1.0 para la tabla de obras derivada.

## Qué contiene

* **Vocabulario de consulta.** El generador segmenta una lista general de palabras en español con el tokenizador original, agrega los signos y caracteres básicos y conserva hasta 34.500 piezas. Hay 29.015 en esta revisión. El generador funciona sin preguntas de evaluación, perfiles, historial o ejemplos por obra.
* **Obras.** [StoryTerms](StoryTerms.md) limita la selección a ediciones verificadas por identificador MAL, formato y año, con dos o más fuentes y clasificación admitida. Se excluyen las fichas adultas y los contenidos explícitos según los filtros compartidos. Tras la limpieza adicional se requieren 65 caracteres de descripción. Quedan 7.620 obras. Puede faltar una obra por antigüedad de las fuentes, por datos insuficientes o por restricciones del filtro.
* **Vectores.** Con el vocabulario completo del modelo se suman las representaciones de las piezas y se normalizan por separado la sinopsis y las etiquetas. Se almacena la suma de la sinopsis y 0,35 veces las etiquetas. Cada fila se cuantiza con su propio factor, el máximo absoluto dividido por 127. La aplicación necesita únicamente la selección española y la matriz precalculada. El binario prescinde del texto de las sinopsis.
* **Consulta.** Swift normaliza en NFKC, convierte a minúsculas, aísla puntuación ASCII y marca espacios con U+2581. La segmentación Unigram elige la secuencia de mayor logverosimilitud por programación dinámica. Omite caracteres sin cobertura. La suma de vectores se normaliza y Accelerate calcula los productos escalares con la matriz dividida por 1,35. La puntuación aproxima una media ponderada de similitudes de coseno. Las palabras raras pueden tener una segmentación distinta a la del modelo íntegro.
* **Ciclo de vida.** El propietario serializa las consultas. El archivo se abre en el primer uso y la matriz de obras se expande a Float32. `release()` libera el índice y permite recargarlo. Si falta el archivo, la fecha de catálogo difiere o falla la validación de estructura, se devuelven cero candidatos.

## Formato NEKOMUL1

Los campos numéricos se escriben en orden de bytes little endian, sin relleno entre campos.

| Sección | Campos en orden |
| --- | --- |
| Encabezado | 8 bytes ASCII NEKOMUL1, fecha AAAAMMDD, dimensión 256, cantidad de piezas y cantidad de obras en UInt32 |
| Por pieza | Longitud UTF-8 en UInt8, logverosimilitud y escala en Float32, bytes UTF-8 y 256 valores Int8 |
| Por obra | Identificador de Neko en UInt32 en orden ascendente, escala en Float32 y 256 valores Int8 |

## Comprobación del lector aislado

En 34 descripciones independientes con objetivo conocido, la representación mixta incluyó el título correcto en primer lugar en 6 casos, entre los 5 primeros en 14 y entre los 20 primeros en 17. Con el mismo lector, mismas obras y solo la sinopsis fueron 3, 8 y 14. Estas cifras miden recuperación de candidatos, antes de combinar las demás señales de Mika. La muestra es pequeña y no permite estimar la precisión general del asistente.
