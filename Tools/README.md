# Índice editorial opcional de Neko

**Solo para mantenedores.** Esta utilidad de preparación por lotes es independiente de [Mika en la app](../Mika.md). Las ejecuciones externas de la utilidad se facturan a la cuenta del operador y quedan fuera del [presupuesto del servicio](../Deploy/Mika.md). Quien usa Neko nunca necesita ejecutarla.

Esta herramienta procesa fichas de anime para público general. Genera una frase breve sobre el atractivo de cada obra y elige hasta cuatro temas del vocabulario de Neko. Ayuda a evaluar si una segunda lectura de las sinopsis aporta algo frente al análisis del Mac. La aplicación puede funcionar sin el archivo.

El proceso se ejecuta en una terminal con Node.js 22 o posterior, sin instalar paquetes ni iniciar un servidor. Los ejemplos parten de la carpeta del proyecto que contiene `Tools` y `Resources`. Mantén ambas carpetas juntas porque el vocabulario procede de `Resources/taste.js`.

## 1. Probar sin coste

```sh
node Tools/editorial.mjs --input Tools/ejemplo.json --output ./Editorial.json --limit 2
node --test Tools/editorial.test.mjs
```

La primera orden calcula la carga prevista sin leer claves, conectar a la red ni escribir en el disco. El segundo comando usa datos ficticios, respuestas simuladas de ambos proveedores y archivos temporales. Los títulos inventados de la muestra no deberían coincidir con fichas reales.

## 2. Preparar la entrada

Crea `fichas.json` a partir del [ejemplo](ejemplo.json). Usa descripciones públicas o propias para las que tengas permiso de procesamiento. El archivo debe ser UTF-8, de hasta 1 MB y con entre 1 y 300 registros. Cada objeto contiene exactamente estos campos.

| Campo | Valor |
| --- | --- |
| `title` | Título de catálogo, de 1 a 180 caracteres |
| `year` | Año entero desde 1900 hasta el próximo año |
| `type` | `serie` o `película`. Acepta también TV y Movie |
| `summary` | Sinopsis en texto plano de 30 a 1800 caracteres, en una sola línea |
| `genres` | Lista de 1 a 14 géneros, de hasta 50 caracteres cada uno |

El programa rechaza campos adicionales, posibles datos personales, enlaces y ciertos indicios de credenciales. Descarta fichas con marcas explícitas de contenido adulto. Son filtros orientativos y no sustituyen la revisión humana. Evita introducir historial, conversaciones, datos de cuentas, materiales +18 o comentarios de usuarios. El programa solo lee las fichas y el índice indicados. No extrae información de Atlas, Neko o las preferencias de macOS.

## 3. Evaluar un proveedor

Elige un modelo compatible con las salidas estructuradas y configura su ID en la variable de entorno `NEKO_MODEL`. Prueba una simulación con los mismos argumentos que usarías en producción.

```sh
node Tools/editorial.mjs --input fichas.json --output ./Editorial.json \
  --provider openai --model "$NEKO_MODEL" --limit 1
```

El proveedor se selecciona explícitamente. Para OpenAI, usa `--provider openai` y facilita `OPENAI_API_KEY` mediante el entorno del proceso. Para Anthropic, usa `--provider anthropic` y `ANTHROPIC_API_KEY`. Configura las credenciales únicamente en la máquina de procesamiento mediante tu gestor de secretos. Evita incluirlas en el código, la aplicación, el chat, la línea de comandos o el JSON.

**El siguiente ejemplo sí genera tráfico y puede generar cargos**. Elige un proveedor y añade `--send` solo después de revisar la entrada. Empieza con una ficha.

```sh
node Tools/editorial.mjs --input fichas.json --output ./Editorial.json \
  --provider anthropic --model "$NEKO_MODEL" --limit 1 --send
```

Cada ficha genera como máximo una solicitud individual por ejecución. El límite obligatorio de 1 a 20 restringe llamadas, no dinero. El lote se procesa en serie y se detiene ante el primer error de red, rechazo o salida inválida. No hay reintentos automáticos. Una llamada fallida o incompleta podría ser facturable. Cada petición limita la generación a 1024 tokens. El coste depende del proveedor, modelo, texto de entrada, instrucciones, esquema y salida. Revisa los [precios de OpenAI](https://developers.openai.com/api/docs/pricing) o [precios de Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) y configura controles de consumo en tu cuenta antes de ampliar el lote.

- **OpenAI** usa [Responses con salidas estructuradas](https://developers.openai.com/api/docs/guides/structured-outputs), `text.format`, esquema estricto y `store: false`. Este ajuste no garantiza retención cero. Consulta los [controles de datos de la API](https://developers.openai.com/api/docs/guides/your-data).
- **Anthropic** usa [Messages](https://platform.claude.com/docs/en/api/messages/create), [versión 2026-10-21](https://platform.claude.com/docs/en/api/migration-2026-10-21) y [output_config.format](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). Verifica las [condiciones de retención de la cuenta](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention).

En ambos casos se envían las instrucciones, el vocabulario y una ficha pública por petición. No se habilitan herramientas ni búsquedas web. Los modelos pueden equivocarse aunque el JSON sea correcto. En Neko 7.4 se verificó el envío real de una ficha pública de Frieren, por separado con `gpt-5.4-nano` y `claude-haiku-5-5`. Ambos devolvieron HTTP 200. El informe `respuestas` muestra el modelo efectivo, los tokens, el tiempo y una referencia abreviada si el proveedor los facilita. El índice mantiene el modelo solicitado para reconocer las consultas repetidas.

Para comprobar el envío real, ejecuta la orden con `--send`, una ficha autorizada y una ruta de salida nueva para cada proveedor. Repite exactamente la misma orden. Con una ficha sin cambios, el informe debe indicar `enCache` igual a 1 y `llamadas` igual a 0. La [prueba del servidor de escritorio](../README.md#verificación-con-servicios-reales) usa el mismo tipo de salida estructurada y funciona por separado.

## 4. Revisar el índice e incorporarlo

El índice contiene `version` igual a 1 y una lista `items`. Cada resultado incluye `title`, `year`, `type`, `themes`, `line`, `provider`, `model` y `fingerprint`. La frase ocupa entre 15 y 180 caracteres. Si falta evidencia, el modelo puede devolver una lista vacía de temas y una frase vacía. Neko omite esas entradas y el proceso recuerda la abstención. La salida descarta la sinopsis original, las respuestas completas y las credenciales.

El índice identifica una obra por título, año y formato. Cada combinación se conserva una sola vez. La huella SHA-256 tiene en cuenta la ficha normalizada, las instrucciones, el esquema, la versión del análisis, el proveedor y el modelo. Al repetir una orden solo se reprocesan entradas nuevas o modificadas. El índice admite hasta 300 registros y 1 MB. Para comparar modelos sin sobrescribir análisis anteriores, asigna un archivo de salida diferente a cada uno.

El proceso actualiza el archivo mediante sustitución atómica tras cada ficha válida. Si se detiene, los resultados anteriores siguen disponibles. Un archivo `.lock` evita dos escritores simultáneos. Si un cierre forzado deja un bloqueo, comprueba que no siga ejecutándose otro proceso antes de retirarlo.

Antes de publicar, se buscan indicios en la sinopsis y los géneros para dos temas que produjeron falsos positivos, «Vida escolar» y «Viajes en el tiempo». Si falta respaldo se descarta la etiqueta. Si la frase también contiene una de esas afirmaciones sin apoyo se omite la lectura. Con `--send` se aplica el mismo filtro a las entradas coincidentes de la caché local sin consultar de nuevo a la API. El informe cuenta las etiquetas retiradas en `temasDescartados`. El filtro usa expresiones de texto y puede omitir un tema expresado de otra forma.

Revisa la calidad editorial antes de usar el índice. Comprueba la fidelidad a la sinopsis, los spoilers, las etiquetas sin fundamento y las coincidencias entre temporadas. Compara las recomendaciones de los mismos perfiles con y sin el índice, al margen de su coste de producción. La utilidad se puede medir con títulos guardados y reproducciones que se continúan varios días después. Una salida temprana por un fallo de red no debería contarse como rechazo.

Para probar el índice revisado en este Mac, sitúalo en `~/Library/Application Support/Neko/Editorial.json` y vuelve a abrir Neko. Si ya tienes otro índice, conserva una copia antes de sustituirlo. La aplicación busca coincidencias por título, año y formato cuando está activada la asistencia de IA. Para retirar la prueba, aparta el archivo y reinicia la aplicación. El índice se puede generar en otra máquina y transferir después de revisarlo. La aplicación de escritorio no necesita las claves del proveedor.
