# Recorrido real de Mika en WebKit

## Consultas de las capturas

Desde la raíz del proyecto, en un Mac con Apple Intelligence disponible, ejecuta el recorrido con una carpeta de resultados nueva.

```sh
python3 -B Tests/MikaScenarios/check.py --cases Tests/MikaScenarios/capturas.json --directory ../mika-capturas --runtime ../mika-runtime
```

Los seis turnos cubren dos recuerdos de tramas, un recuento de episodios, una clasificación según el perfil de prueba de Romance y Deportes, una búsqueda y una comparación con la obra del turno anterior. Los criterios comprueban la intención, la vista, las tarjetas y los datos que permiten identificar la obra, en ventanas de 1280 y 860 píxeles. Las puntuaciones y los títulos que encabezan la clasificación dependen de las fuentes consultadas. El comparador debe conservar la referencia incluso cuando ninguna serie con datos comparables la supera.

El informe separa el modelo que interpretó la pregunta del motor que obtuvo los datos. Esta batería funciona con Apple Intelligence y no recibe credenciales de los proveedores externos.

## Reconocimiento de relatos en Neko 8.4

En un Mac con el modelo local disponible, desde la raíz de Neko, ejecuta los tres bancos en directorios nuevos.

```sh
for banco in core holdout nuevas
do
  python3 -B Tests/MikaScenarios/check.py --cases "Tests/MikaScenarios/relatos/$banco.json" --directory "../ensayo-$banco" --runtime ../runtime-84
done
```

Los ocho casos iniciales incluyen las dos entradas de la captura. Los [48 casos de contraste](relatos/holdout.md) y [16 consultas adicionales](relatos/nuevas.md) tienen criterios separados. Se conservaron las preguntas y condiciones iniciales durante las correcciones. Los tres bancos pasaron a formar parte de las regresiones después de la primera ejecución. Los resultados posteriores a los cambios miden estas regresiones y no constituyen una estimación independiente sobre el público general.

Cada pregunta se introduce por el formulario. La aplicación solo recibe el texto, un identificador del turno e indicadores para la conversación y la captura. La comprobación aplica los oráculos fuera de la app. Un error de edición, intención, formato, año, portada o interfaz se registra aunque el modelo haya contestado. Una aclaración se considera fallo cuando se esperaba reconocer una obra concreta.

## Batería ampliada de Neko 8.3

Para reproducir los 626 casos distintos y los 171 turnos de regresión, ejecuta desde la carpeta del código en un Mac con Apple Intelligence disponible en español.

```sh
python3 -B Tests/MikaScenarios/campaign.py ../mika-83 --workers 4 --regression
```

Los 626 casos están en siete archivos de `sets/`. Comparten 77 temas y 47 continuaciones de conversación. La comparación de textos normaliza espacios, signos, acentos y mayúsculas. Una misma intención puede aparecer con obras y condiciones distintas. Entre preguntas independientes se borra el chat del perfil de prueba desde la interfaz. Las peticiones marcadas con `follow` conservan la conversación anterior.

| Batería | Preguntas | Comprobación principal |
| --- | ---: | --- |
| medidas | 171 | Edición, año, cantidad, estudio, duración, ritmo, filtros y ausencia de datos |
| descubrir | 157 | Géneros, exclusiones, temas, deportes, perfil, continuación, ajustes por duración y repreguntas |
| pistas | 124 | Título y año de la obra, descarte de secuelas y petición de más información |
| critica | 54 | Escala, fuente, valoración combinada, diferencias, muestras de reseñas y referencias |
| titulos | 46 | Alias, puntuación, títulos internacionales y coincidencias literales |
| ayuda | 44 | Ruta a los ajustes, estado, acceso y ausencia de modificaciones no solicitadas |
| dialogo | 30 | Personajes, definiciones, formatos y análisis abiertos sin tarjetas de relleno |

Cada caso entrega al proceso de WebKit el texto, un identificador técnico y las indicaciones de continuidad y captura. Los criterios esperados permanecen en el verificador Python. Se guardan los registros y la huella de la compilación en el destino elegido. El directorio debe ser nuevo y estar fuera del proyecto. El parámetro opcional `--runtime` permite reutilizar una compilación propia local del entorno de prueba. Las firmas se vuelven a crear al cambiar el identificador del perfil y se comprueba que todos los recorridos hayan usado los mismos recursos.

Cada pregunta nueva abre la vista a 1280 y 860 píxeles. Se comprueban la respuesta del perfil, la atribución, los límites del panel, las acciones con etiqueta, las portadas decodificadas tras el desplazamiento, el orden de las fichas y la integridad de la lista. Se guardan capturas de ambas ventanas en una muestra de 36 casos. La matriz de `Tests/Scenes` verifica aparte la composición de 26 vistas en 12 anchos de panel, incluidos los botones para abrir ajustes.

La cobertura de Apple Intelligence separa las consultas que obtuvieron una decisión de las que el modelo declinó procesar. En este último caso, solo se acepta la continuidad si hay consulta registrada, mensaje transparente, resultado de catálogo exacto y ausencia de envío a otro proveedor. No se simulan respuestas externas. Los datos compartidos por proveedores, la disponibilidad de red y el modelo del sistema pueden cambiar. Un fallo de red queda registrado y puede hacer fallar la prueba.

Para aislar una batería y repetir su control independiente, usa por ejemplo estas órdenes.

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../datos-83 --cases Tests/MikaScenarios/sets/medidas.json
python3 -B Tests/MikaScenarios/independent.py ../datos-83/report.jsonl
python3 -B Tests/MikaScenarios/scores.py ../mika-83/critica/report.jsonl
python3 -B Tests/MikaScenarios/editions.py ../mika-83/pistas/report.jsonl
```

En las pruebas de lenguaje abierto se revisan la ruta, la presencia de términos relevantes y la ausencia de respuestas de perfil sin relación. Hay que leer las explicaciones para evaluar la exactitud narrativa. El tiempo incluye el trabajo simultáneo de los procesos y los servicios.

## Recorridos de regresión

Desde la raíz del proyecto, en un Mac con Apple Silicon, las herramientas de desarrollo de Apple, Python 3.9 o posterior y conexión al catálogo, ejecuta esta orden. Los recorridos `quick`, `visual`, `all`, `router`, `identify` y `recall` requieren Apple Intelligence disponible en español. La ruta de salida debe ser nueva y estar fuera de la carpeta del código.

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-verificacion --suite all
```

El lanzador copia el proyecto a una carpeta temporal, sustituye únicamente el punto de entrada de la aplicación y asigna un identificador de paquete temporal. La compilación utiliza `./build.command` de producción. Se comprueba la existencia del servicio incluido en la app. Esta prueba no recibe claves de API. Las búsquedas sí usan los catálogos y algunos proveedores públicos de metadatos.

En el recorrido general, el primer perfil tiene preferencias y progreso de prueba asociados a títulos del catálogo de arranque. El segundo se crea desde la interfaz. La selección, las respuestas de la IA local, los datos del índice, las consultas de red y la presentación proceden de la app. La ventana aislada se mantiene fuera de pantalla. No se abre vídeo.

- **quick** recorre diez consultas, entre ellas una repregunta por posición, una comparación y una solicitud de tono. No guarda capturas.
- **visual** añade películas, referencias numéricas, un alias, búsqueda por similitud, tendencias y una petición sin coincidencias.
- **all** completa 45 consultas e incluye controles de privacidad, cancelación, reanudación, perfiles, exclusiones, historial, gustos, tiempo mínimo y máximo, manejo de Mi lista por instrucciones y por botones, repetición idempotente, negación y uso sin IA.
- **scores** comienza con un perfil de acción, fantasía y aventura con progreso de prueba en Frieren y termina con un perfil nuevo sin preferencias. Reproduce «Busca Sousou no Frieren» y «que series hay mejor calificadas que esa?». Comprueba también las referencias a la segunda temporada, la comparación al reabrir el chat, series con nota superior a Naruto, clasificaciones separadas de películas y series, una referencia ambigua, una conversación vacía y la desactivación de «Valoraciones en internet» desde Preferencias.
- **facts** verifica recuentos y comparaciones de episodios, años, duración y repreguntas.
- **router** prueba 18 mensajes en el perfil de deportes y romance. Verifica el uso de Apple Intelligence antes de resolver cada petición, incluso en saludos, repeticiones y cálculos exactos.
- **identify** comprueba 22 turnos de identificación por pistas, preguntas de seguimiento y controles de búsqueda, similitud y perfil.
- **recall** prueba en otra conversación qué ocurre al recordar un detalle, mezclar pistas ficticias, preguntar por un personaje o indicar un año.

Los recorridos `visual` y `all` guardan capturas de escritorio y compactas de Mi lista, búsquedas, títulos similares y tendencias. Cuando hay resultados, comprueban que el tipo de vista corresponda a cada consulta. El resumen de cada recorrido agrupa las vistas por separado en `views` y `compactViews`.

### Decisión del modelo y respuesta final

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-rutas --suite router
```

Todas las suites comprueban dos etapas distintas de cada turno.

1. Con la IA local del perfil encendida y Apple Intelligence disponible, el primer paso debe producir una decisión nueva. El recorrido exige `routing.status=ok`, un identificador de inferencia único en la sesión, intención, modelo, nivel de razonamiento, duración y proveedor efectivo. El entorno de prueba no incorpora claves externas. Debe figurar `used=apple`. Una inferencia fallida provoca un fallo aunque el catálogo haya conseguido responder. Si la IA está apagada o no está disponible, se espera `disabled` o `unavailable` sin modelo.
2. El campo `engine` indica quién terminó la respuesta. Una consulta de episodios puede pasar primero por Apple Intelligence y resolverse con el catálogo. El recorrido contrasta el texto, las tarjetas y los controles de WebKit con los datos guardados del turno. El resumen separa los tiempos del paso inicial en `routing.latency_ms` de los tiempos completos de respuesta en `engine`.

El recorrido `router` desactiva el aprendizaje y saluda con la IA todavía habilitada. Restablece el aprendizaje y pregunta dos veces seguidas por los episodios de Naruto. Las respuestas deben conservar la cifra y tener identificadores de inferencia diferentes. También comprueba el ritmo diario, el estudio de Frieren, películas de fantasía, una búsqueda con repregunta, calificaciones, lista, historial, géneros, una recomendación y una pregunta sin fuente de presupuesto.

La pregunta sobre OVA frente a TV combina la clasificación local con una definición revisada del glosario. La interpretación de la amistad en Frieren exige una respuesta generada por Apple Intelligence. Las comprobaciones automáticas revisan extensión y conceptos pertinentes. La calidad de la interpretación y la veracidad de cada afirmación requieren lectura humana. El último turno apaga solo la IA y confirma que el catálogo puede seguir informando de los 220 episodios de Naruto sin invocar al modelo. Las pruebas de mensajes privados y cancelación se mantienen en `all` fuera del recuento de respuestas.

Los seis recorridos `all`, `scores`, `facts`, `router`, `identify` y `recall` suman 171 turnos. Con el modelo disponible se esperan 167 decisiones nuevas y cuatro consultas con la IA desactivada. El límite por proceso reserva 15 segundos adicionales por turno para la decisión inicial.

### Cuando solo recuerdas la trama

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../mika-pistas --suite identify
```

La primera consulta reproduce «hay una serie de dos hermanos que son alquimistas, como se llama?». Deben aparecer las adaptaciones de 2003 y 2009 de Fullmetal Alchemist. La prueba pregunta por los capítulos de la segunda y comprueba el recuento según el orden que haya elegido Mika. Más adelante especifica 2003 y exige que se muestre solo esa adaptación.

El recorrido incluye películas, recuerdos descritos sin nombrar la obra, faltas de ortografía, una pregunta en inglés y una consulta demasiado vaga para identificar una serie. En esta última, Mika debe pedir otra pista y esperar a recibirla antes de mostrar resultados. Al terminar se comprueba que una búsqueda por título, una petición de obras similares y el análisis del perfil conservan sus propias vistas.

WebKit muestra las tarjetas y desplaza la lista para comprobar la carga de las portadas. Las fichas del índice deben ofrecer una búsqueda y las del catálogo deben permitir abrir el título. La prueba guarda 22 capturas de escritorio y siete en la ventana compacta.

Una segunda comprobación lee SQLite en modo de solo lectura tras cerrar la app. Para 17 consultas con pistas suficientes, usa identificadores de edición de MyAnimeList para recuperar el título, sus nombres alternativos y el año. Verifica qué edición encabeza cada resultado y contrasta los episodios de la repregunta. Las respuestas esperadas quedan en el verificador de Python. El apartado `identification` del resumen informa de los aciertos, los identificadores de las ediciones, las tarjetas que se mostraron y las portadas decodificadas. La disponibilidad de las imágenes depende de las fuentes externas.

### Confianza y límites de la identificación

```sh
python3 -B Tests/MikaScenarios/check.py --directory ../mika-recuerdos --suite recall
```

Esta segunda conversación empieza con un recuerdo vago sobre unos chicos. El asistente debe pedir una pista. Al mencionar el voleibol y dos personajes, la primera ficha debe corresponder a Haikyuu!!. Hay otras preguntas sobre objetos, personajes y años, además de dos descripciones inventadas. Ante las pistas insuficientes, la prueba exige una pregunta aclaratoria y comprueba que la aplicación evite proponer títulos sin respaldo.

Se comparan dos preguntas que empiezan por «¿Cómo se llama…?». La serie con más capítulos debe activar la clasificación de episodios y recuperar el recuento de Sazae-san. La pregunta por el protagonista de Naruto debe obtener una respuesta sobre el personaje. En los dos últimos turnos la prueba apaga la IA desde la interfaz, busca a los hermanos alquimistas y repite la consulta pidiendo solo la edición de 2003.

El recorrido consta de 12 turnos, siete identificaciones con edición esperada y cinco controles. Exige diez decisiones independientes y dos turnos con la IA desactivada. Genera doce capturas de escritorio y cinco compactas. En el resumen, `identification` recoge los aciertos por edición y una lista de fallos, incluidos los de abstención o pérdida de contexto.

### Valoraciones

Para comprobar las notas con las fuentes de internet disponibles en el momento de la prueba, usa otra carpeta.

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-notas --suite scores
```

Los 44 turnos de `scores` incluyen 35 consultas de valoraciones y nueve pasos de preparación. Todos pasan por NekoService. Las calificaciones proceden de datos reales. Además de la decisión inicial de cada turno, «¿Encaja conmigo según las reseñas?» pide a Apple Intelligence que interprete las reseñas cuando la IA local está disponible.

- Escribe «cual es la serie mejor calificada de los generos que me gusta?» en un chat vacío. Comprueba que aparezcan los tres géneros seleccionados y que cada título coincida con al menos uno. Exige ejemplos de coincidencia parcial, verifica la media pública en orden descendente y busca el nombre y la nota del primer título en el texto.
- Pregunta «¿Y en películas?» y «¿Y según MyAnimeList?». Deben mantenerse los géneros, y la segunda consulta debe conservar el formato película y utilizar únicamente MyAnimeList para calcular las notas. Tras la lista de películas se vuelve a consultar la serie mejor calificada para el perfil. La pregunta se repite más adelante con una conversación previa sobre un título concreto. En ambos casos se espera volver a series sin conservar el proveedor específico ni comparar con una edición.
- Usa «Nota de la primera» para comprobar la misma media y las mismas fuentes de la ganadora. Una consulta posterior sobre lo que falta por ver debe excluir la serie con progreso en el historial temporal.
- Al final crea un perfil, omite la introducción y repite la pregunta inicial. Mika debe explicar que faltan preferencias, sin mostrar resultados del perfil anterior. Al contestarle «Fantasía», el ranking se limita a ese género sin guardarlo como favorito. El resumen `profileGenres` recoge las clasificaciones, el número de géneros compartidos por ficha, los primeros puestos y la prueba del perfil vacío. Cada nueva consulta conserva capturas a 1280 y 860 píxeles.
- En Frieren contrasta la nota conjunta con las cifras de cada canal, delimita el conjunto de fuentes que comparten las ediciones, separa las notas estrictamente superiores de los empates y pulsa **Ver empates** si los hay. Al pulsar **Cómo se calcula**, exige que se conserven exactamente las mismas notas, canales y título. Comprueba que la explicación mencione la media y cada fuente incluida. Se verifica que las notas públicas de ambas temporadas no cambien al preguntar cuál encaja con el perfil.
- Pulsa **¿Encaja conmigo?** al consultar las reseñas de Frieren. Comprueba que Mika use la misma edición, nota y fuentes. Se exige que mencione al menos una preferencia concreta del perfil de prueba. Si el modelo local está disponible, exige que la respuesta muestre el texto elaborado por Apple Intelligence. Si no está disponible, exige que se muestre la lectura de catálogo. Para cada muestra disponible de reseñas de MyAnimeList se verifican la mediana, la dispersión y las menciones de temas contra los datos de la ficha.
- Abre cada desglose de fuentes en WebKit y coteja etiquetas, votos disponibles, inclusión en la media, escala y redondeo a centésimas. Exige al menos dos fuentes incluidas en la consulta original, la comparación de temporadas y la consulta de reseñas de Frieren. Verifica la portada, la accesibilidad de los botones y la ausencia de desbordamiento. Después de cerrar y reabrir Mika comprueba que se conserven las notas y el desglose.
- Solicita la nota individual de Frieren en MyAnimeList y repregunta «¿Y según AniList?». Compara Naruto con Frieren por nombre y pide repetir la comparación solo con MyAnimeList. Para Naruto solicita IMDb. Si IMDb no permite identificar el título, exige que Mika mencione la limitación y registre la fuente ausente. El resultado de esa consulta figura entonces en `reception.unavailable`. El caso no se contabiliza como una cifra recuperada.
- Pide las series de fantasía mejor calificadas para el perfil y comprueba el género, las razones de afinidad y cada media pública.
- Comprueba que «la primera» tras la clasificación de películas apunta a la misma película. En una selección de romance la petición ambigua debe pedir aclaración. Al pulsar **La primera**, la prueba coteja el título de referencia. Después borra el chat, comprueba que Mika no invente un título y desactiva las valoraciones externas en Preferencias.

El bloque `reception` de `summary.json` cuenta apariciones de fuentes, tarjetas y paneles. Un mismo título puede aparecer en varios turnos. `illustrated` registra la presencia de una imagen con origen válido y espacio visible en la tarjeta. `decoded_at_check` cuenta las portadas que ya habían terminado de cargarse al abrir los desgloses. Si quedan imágenes por cargar, la prueba desplaza la lista hacia ellas y comprueba la decodificación de todas las portadas en `decoded_after_scroll`.

`report.jsonl` detalla cada consulta con la respuesta visible, los títulos, el plan guardado en el perfil de prueba, la ruta, el motor y la presencia del servidor como proceso hijo. Se contrasta el resultado persistido con el que se muestra en WebKit. El tiempo es el intervalo desde el envío hasta observar la respuesta terminada en la vista. Incluye el coste del sondeo. La descarga final de imágenes y la espera adicional antes de guardar la captura quedan fuera de ese intervalo. `summary.json` agrega resultados y tiempos. `build.json` contiene las huellas SHA-256 de las fuentes originales, el ejecutable del servidor y el punto de entrada de la prueba. Las imágenes corresponden a las dimensiones reales de la ventana, 1280 × 805 y 860 × 550.

Los recorridos `quick`, `visual`, `all`, `router`, `identify` y `recall` exigen una inferencia local válida, uso del servidor, respuestas coherentes con las comprobaciones y ausencia de fallos detectados. El recorrido no reemplaza la revisión humana de la pertinencia de las propuestas, por ejemplo si una comedia es adecuada para el estado de ánimo solicitado. La cobertura de catálogo y la disponibilidad del modelo pueden cambiar entre ejecuciones.

### Datos de series y películas

```sh
python3 Tests/MikaScenarios/check.py --directory ../mika-datos --suite facts
```

Este recorrido usa un perfil de prueba con acción, fantasía y aventura. Incluye 30 turnos y empieza con «cual es la serie que mas capitulos tiene?». Exige una respuesta con título y recuento, comprueba la segunda posición tras reabrir el chat y amplía la consulta a todos los orígenes. Distingue emisiones con varias historias de episodios simples. Después compara Naruto con Frieren, confirma un recuento propuesto y calcula días a un ritmo indicado. Tras confirmar los 220 episodios de Naruto, «¿Qué series tienen más episodios que esa?» debe reconocer la referencia y mostrar únicamente series con más de 220 episodios. Al preguntar por la duración de un episodio de Frieren y luego «¿Y para Naruto?», se comprueban 24 y 23 minutos respectivamente. También se verifican temporadas, años, géneros, películas y tiempo de visionado completo. Una consulta sobre presupuestos debe indicar el límite sin rellenar la pantalla con recomendaciones.

Las capturas de escritorio y compactas cubren las siete vistas de datos.

- Las clasificaciones destacan la primera ficha. Las comparaciones muestran a Naruto y Frieren en un duelo y añaden Death Note en una tabla de tres títulos. Se verifican el orden, las barras proporcionales, la diferencia entre dos recuentos comparables y la ausencia de una diferencia numérica entre episodios y emisiones.
- El control de ritmo parte de 2 episodios de Naruto al día. La prueba pulsa el botón para subir a 3 y vuelve a 2. Exige que el plazo pase de 110 a 74 días y vuelva a 110. También comprueba los intervalos de episodios para la primera semana, el texto de respuesta y que el intercambio siga siendo el mismo. Las cifras quedan en `facts.pace`.
- La duración total de Naruto debe incluir el cálculo de 220 episodios por 23 minutos. La consulta del año de estreno muestra el calendario. Al preguntar por el estudio de Frieren se espera una ficha con Madhouse y el año 2023, contrastada con el registro del índice.

Además de la decisión inicial, la pregunta indirecta sobre qué serie ocuparía más horas exige una interpretación local si el modelo está disponible. Las cifras proceden del índice. Se verifica el proceso de NekoService en cada turno. Las referencias del índice deben ofrecer **Buscar en Neko** sin acciones de biblioteca ni enlaces de reproducción. Las fichas de catálogo conservan sus controles. Al comparar una referencia de Sazae-san con la ficha local de Naruto, «Guarda la primera en mi lista» debe dejar intacta la biblioteca. La prueba pulsa **Buscar en Neko** en la tarjeta de Sazae-san y comprueba que se busque ese título.

El campo `facts` del resumen registra la cobertura y cuántas tarjetas de referencia y catálogo aparecieron. `indexChecks` compara la fecha, el número de registros que cumplen el filtro y los primeros valores en pantalla con consultas independientes de la base SQLite de la compilación. `metadataMatches` cuenta las fichas cuyo título, año, duración, episodios, estructura de las emisiones y estado coinciden con un mismo registro del índice. El resultado describe la versión local del índice en su fecha, sin afirmar un récord mundial ni el número de episodios reproducibles. Se verifica la carga de las imágenes al recorrer la lista, además de revisar cortes horizontales, botones y unidades visibles en WebKit.

## Contrastar dos versiones

Para comparar dos ejecuciones completas de las siete baterías, usa `python3 -B Tests/MikaScenarios/compare.py ../primera ../segunda`. El verificador empareja por perfil de prueba, texto normalizado y secuencia de preguntas anteriores. Comprueba la integridad de los identificadores de consulta y distingue cambios en las decisiones del modelo, la herramienta final, los títulos y su orden, las cifras, las notas, la redacción y el tipo de vista. La comparación de versiones es descriptiva. Las fuentes en vivo y el modelo pueden variar. Revisa los identificadores señalados junto a los controles de cada respuesta.
