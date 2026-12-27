# Mika en Neko 10.7

La selección de Inicio utiliza el catálogo compatible y las señales permitidas para cada perfil. Si falta la clasificación del proveedor, se puede ofrecer una selección identificada por nota del índice local. En el buscador, los cambios de año y formato invalidan los datos de otra edición. En las consultas por nombre, un alias secundario no debe desplazar una coincidencia del índice principal.

El planificador del servicio y el cliente limitan el análisis externo a consultas aptas, con las condiciones de permiso del perfil. Las preguntas privadas sobre la lista, los gustos o la continuidad quedan protegidas también cuando Apple Intelligence falla. Las fichas de archivos personales no se usan como referencias públicas.

## Análisis en línea y privacidad

Mika está lista desde la primera sesión, sin registro ni claves de API del usuario. **Análisis en línea** viene activo por defecto en los perfiles nuevos. Para que la IA trabaje solo en el dispositivo, abre **Mi perfil → Mika y mi privacidad**, conserva **Usar IA en Mika** y desactiva **Análisis en línea**. Apaga también **Usar IA en Mika** si prefieres el modo de catálogo. El acceso a fuentes de catálogo y vídeo tiene sus propios ajustes.

Cuando el modelo local no aporta un candidato para una búsqueda por pistas, Mika puede pedir un título al servidor. La app contrasta el resultado con el índice y las pistas de la trama antes de mostrar una ficha. Si el modelo rechaza explícitamente una petición, esa consulta se detiene. La etiqueta de cada respuesta ayuda a distinguir el catálogo, la IA local y el análisis en línea.

### Datos que salen del dispositivo

La conexión usa TLS. El servidor de Neko recibe en claro la pregunta apta del turno actual y, según la tarea, los datos públicos necesarios de una obra o episodio. El proveedor elegido también puede leer ese contenido. El cifrado de la copia de sincronización es independiente. La app no adjunta credenciales personales, chats anteriores, gustos, listas ni historial de reproducción al modelo. Las recomendaciones se ajustan al perfil en el dispositivo. Evita incluir información personal en la pregunta, incluso con los filtros de privacidad activos.

El servidor selecciona automáticamente un modelo de OpenAI o Anthropic según la tarea, su complejidad y la disponibilidad. Valida los campos y la estructura de la respuesta antes de entregarla. Una incidencia de acceso o disponibilidad puede provocar un segundo intento con el otro proveedor. Para los plazos de conservación, consulta [OpenAI](https://developers.openai.com/api/docs/guides/your-data) y [Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).

### Cupo y reutilización

| Acceso | Análisis en línea diarios |
| --- | --- |
| Invitado | Hasta 8 por instalación |
| Cuenta vinculada | Hasta 40 entre todos sus dispositivos |

Con el análisis en línea activo, revisa el saldo en **Mi perfil → Mika y mi privacidad**. Pulsa **Actualizar cupo de Mika** para consultar el uso más reciente. El cupo se renueva a medianoche, hora de Colombia. El servicio también aplica límites de frecuencia y presupuesto compartido. Si se agota el cupo o falla la red, puedes seguir usando el catálogo y las funciones locales disponibles.

El servidor agrupa solicitudes idénticas en curso y reutiliza respuestas validadas en memoria dentro de la misma cuenta o perfil invitado. La caché dura hasta cinco minutos para identificación y análisis de preguntas, y hasta treinta para fichas y resúmenes de episodios. Un acierto de caché evita una llamada al modelo. El índice de catálogo común se gestiona por separado. Consulta la [guía de operación de Mika](Deploy/Mika.md).

## Recordar sin spoilers

En **Ruta de saga**, la opción aparece al completar al menos el primer episodio de una serie. Se calcula la última secuencia continua de episodios completados. Al pedir el resumen, se vuelve a verificar ese tramo en el perfil actual. Solo una edición inequívoca con varias fuentes del índice permite consultar el episodio concreto en Tenrai. La consulta de metadatos utiliza el identificador de MyAnimeList y el número de episodio. Se comprueban su URL canónica, número, fecha de emisión y disponibilidad de la sinopsis.

El modelo recibe únicamente la sinopsis pública de ese episodio. No recibe el historial, la sinopsis general ni los episodios posteriores. Se exige una frase de respaldo presente en la fuente y se descartan referencias explícitas al futuro. La frase de respaldo se usa para validar la respuesta y se omite en la interfaz. La interpretación puede contener errores. Ante datos insuficientes o ajustes de red desactivados solo se indica el punto de reanudación.

## Primeros pasos

Puedes volver a un paso anterior para revisar tus géneros y favoritos. Los iconos y el color se ajustan al perfil. Al abrir una conversación nueva, las preguntas iniciales dependen de la información disponible. Las tarjetas de las respuestas conservan las portadas y los controles contextuales.

En Preferencias, General reúne el consejo de ajustes y el movimiento de la interfaz. Catálogo controla las valoraciones en internet. El apartado Privacidad gestiona el historial por tipo de contenido.

## Orden del Top

Inicio y Novedades comparten la misma vista de puestos. La clasificación respeta el orden de los datos de origen. `NekoHome.describe` añade los metadatos disponibles para la edición. El progreso del perfil determina la acción de reproducción y Mi lista conserva su estado. Recorrer las miniaturas no entrena las preferencias ni provoca llamadas a los modelos.

## Colecciones de Inicio

La portada y la colección comparten una petición opcional a Apple Intelligence. El Mac recibe un máximo de 16 candidatas compatibles y cuatro referencias públicas. Elige la portada, propone un tema y ordena otras candidatas. HomeModel valida el resultado y solo acepta tres identificadores distintos de la portada que compartan ese tema. Si el titular no pasa las reglas editoriales se conserva el nombre del tema.

El cliente reserva el trío antes de componer la portada y las filas personalizadas. Contrasta los identificadores con el lote, comprueba la intersección de etiquetas y excluye las mismas sagas en la selección. Los episodios recientes y los rankings son listados independientes. Cuando no hay modelo o propuesta válida, la variante «Según tus gustos» combina etiquetas de los primeros 48 títulos elegibles. En los perfiles sin señales no se atribuye una elección a Mika.

La ficha flotante usa los metadatos ya disponibles en el índice y las imágenes de la tarjeta. El puntero debe permanecer 300 ms y la vista aparece en la capa superior de WebKit. Al desplazarse, cambiar de perfil o salir de la tarjeta, la app retira la ficha. Las imágenes de la colección se solicitan de forma diferida. El fondo de azotea se creó una vez para Neko y se incluye en la aplicación.

## Buscador

El buscador global y el de Explorar comparten la interfaz de `autocomplete.js` y la resolución de títulos de `typeahead.js`. La consulta se clasifica con el índice de títulos y el intérprete local de filtros. Un nombre preciso se resuelve por texto. En una frase con pistas se usa la operación nativa `suggest` si la IA del perfil está activada. El chat solo se abre al pedirlo.

Para la trama, `Knowledge.swift` combina las similitudes de los índices español y multilingüe con términos de sinopsis y temas del catálogo. La aplicación exige una correspondencia de nombre, año y formato para enlazar las propuestas a fichas que se puedan abrir y vuelve a comprobar los filtros. La puntuación ordena candidatos y no representa una probabilidad. El orden puede cambiar según la cobertura de los índices locales y los metadatos de cada edición.

Tras 185 ms sin cambios se solicita la inferencia. Se mantiene una operación en curso y una pendiente que se sustituye al seguir escribiendo. Hasta doce consultas con resultados se reutilizan en memoria por texto normalizado y formato. Las respuestas se validan contra el campo, la vista y la petición actual. Un cambio de perfil invalida también la memoria de sugerencias.

Ejecuta `node --test Tests/Typeahead.test.cjs Tests/Autocomplete.test.cjs`, `Tests/SuggestVectors.command` y `Tests/Knowledge.command`. El recorrido de WebKit se explica en [Tests/Autocomplete](Tests/Autocomplete/README.md).

## Explorar

El canal `explorePlan` valida el origen, la sesión y el perfil. Comparte los controles de prioridad y cancelación con Inicio. `ExploreModel.swift` utiliza Foundation Models con un esquema acotado por los campos que admite la consulta. Recibe la frase junto a los géneros y temas disponibles. La evaluación de afinidad se ejecuta por separado en el Mac. Al escribir o cambiar de vista se descarta cualquier respuesta anterior.

`explore.js` cruza propuestas y condiciones expresas, conserva los filtros compatibles y corrige cotas estrictas. Mantiene separadas las selecciones en edición, aplicadas y guardadas. Si no hay modelo, indica el uso de las reglas locales. Las búsquedas literales por título pueden ampliarse en los catálogos en línea. La conversación de Mika no almacena consultas de Explorar.

El índice tiene fecha propia y las notas pueden diferir de las valoraciones actuales de una ficha. Las coincidencias aproximadas de escritura solo ofrecen sugerencias. No se relaja de forma automática ninguna condición. En una búsqueda que devuelve cero resultados, los recuentos alternativos usan el mismo motor y conservan las exclusiones.

## Inicio

El archivo local y las fuentes en vivo se resuelven por ruta, formato y año. El índice contiene 3.772 ediciones. Se aprovechan también las fichas de la selección inicial con rutas distintas. El conjunto estratificado para elegir favoritos tiene 574 títulos. La ausencia de novedades del proveedor se registra por separado de la disponibilidad de su adaptador. Las respuestas de portada tardías se aceptan dentro del plazo de la solicitud si la sesión sigue activa.

El orden de Inicio se calcula sobre el conjunto elegible antes del límite de las respuestas del chat. Las familias se agrupan en la presentación, con ayuda de los alias de la edición original. La selección mixta reserva espacio primero para los géneros con menos títulos. Las filas de un género se completan con grupos por formato, duración, año, nota y afinidad según los datos disponibles. El modelo trabaja con una selección acotada. Los carruseles cargan las tarjetas próximas a la pantalla.

Al solicitar otra selección se aplazan las familias ya mostradas hasta agotar las alternativas. La rotación dura la sesión y se descarta al cambiar de perfil o ajustar preferencias. Las pruebas incluyen `node --test Tests/HomeCoverage.test.cjs Tests/Feed.test.cjs` y el [recorrido de cobertura en WebKit](Tests/Home/README.md).

La selección de Inicio usa `home.js` y `HomeModel.swift`. Comparte la identidad de ediciones y el análisis de `taste.js` con el chat. Cruza las fichas de catálogo y directorio con los metadatos disponibles. La afinidad explícita, los intereses compartidos entre obras y el apoyo de las valoraciones intervienen en el orden. Se evita ofrecer una secuela de la misma familia mientras queda una temporada pendiente. La identificación de familias depende de los nombres y las etiquetas del catálogo.

La primera selección se puede utilizar durante el cálculo. El puente `homePlan` valida sesión y perfil. Apple Intelligence recibe hasta 16 candidatas y cuatro referencias generales, con géneros, temas, formato y títulos. El modelo elige identificadores bajo un esquema dinámico y el cliente conserva el control de los enlaces y las explicaciones. No se envían perfiles a proveedores externos. Se cancela la tarea al revocar el permiso, cambiar de perfil, consultar el chat o reproducir vídeo. Si ya se interactuó con la portada, una respuesta tardía se reserva en memoria para la próxima visita.

La selección local se mantiene si se desactiva la IA, si el Mac está en bajo consumo o si el modelo no responde. Los perfiles sin evidencia reciben el catálogo general y un acceso directo para configurar gustos.

## Recorrido de un mensaje

1. **Captura y privacidad.** `studio.js` captura el mensaje y guarda el estado del perfil activo. `taste.js` filtra texto privado y extrae condiciones explícitas. La conversación pertenece a un perfil. Cambiar de perfil invalida las operaciones pendientes.
2. **Planificación.** `curator.js` separa la preparación (`prepare`), la resolución (`ask`) y la presentación (`present`). `mika.js` construye la petición que procesa `Companion.swift` en el Mac. La decisión del modelo y el motor que produce la respuesta se registran por separado. Solo se acepta una ampliación externa con proveedor disponible, consentimiento y evidencia pública permitida.
3. **Selección de herramienta.** `Director.swift` decide el recorrido a partir de la solicitud, los indicadores estructurados y las referencias disponibles. Las acciones sobre Mi lista requieren una instrucción explícita. Los botones para consultar ajustes solo abren el panel correcto.
4. **Resolución.** Se separan las consultas medibles, el descubrimiento, la interpretación y las acciones. Cada módulo obtiene su propia evidencia y conserva los identificadores de edición. Los años y formatos incompatibles se descartan. Los datos de recepción y el progreso tienen controles distintos.
5. **Presentación.** NekoService devuelve un tipo de vista. `scenes.js` y `guide.js` seleccionan componentes nativos de la interfaz web y `studio.js` enlaza las acciones con el perfil activo. Los controles interactivos, los enlaces y las imágenes se construyen en la aplicación. El modelo no entrega HTML ejecutable.

## Identificación por memoria

El sistema separa cuatro decisiones.

1. **Intención.** Si el texto puede ser una escena o una petición de recomendaciones, `StoryModel.goal` usa una salida restringida de Apple Intelligence. No recibe gustos, nombres de la lista ni el historial. Para completar un recuerdo anterior se añade solo la pista de ese hilo. Una selección explícita de formato tiene prioridad sobre la extracción de filtros de recomendaciones.
2. **Recuperación.** Se buscan hipótesis por título y alias, términos y temas de la obra, vectores de frases en español y vectores multilingües. Cuando la propuesta y la búsqueda semántica no convergen, el modelo puede traducir el recuerdo y generar términos alternativos. Se consultan palabras y etiquetas en inglés mediante un índice invertido de frecuencia documental con normalización por longitud. Los datos de tramas se cargan bajo demanda. Los dos índices vectoriales se liberan junto con la memoria semántica.
3. **Contraste.** `story-match.js` combina posiciones de cada canal. Los parámetros de puntuación y los límites de memoria son reglas de ingeniería. El recuento histórico de miembros se aplica a candidatos ya presentes, nunca aporta por sí solo una obra. El conjunto de hasta ocho opciones conserva alternativas de canales distintos. Si hace falta comparar, la respuesta del modelo se limita a una posición o una abstención. Se controlan las ediciones, las discrepancias entre señales, el formato y las secuelas. Una coincidencia débil puede provocar una aclaración. Las ponderaciones no son probabilidades.
4. **Respuesta.** La ficha vuelve a validarse contra hechos del índice de Neko o contra el suplemento de ediciones con año, tipo y referencias cruzadas. Las búsquedas de reproducción aceptan solo nombres verificados. Cuando la propuesta y los índices coinciden se puede generar una pregunta de reconocimiento a partir de las palabras documentadas. El control de términos reduce invenciones pero no demuestra cada oración. Las explicaciones de conceptos y ajustes se generan a partir del glosario y de la configuración consultable. El modelo no puede cambiar opciones mediante esas respuestas.

Los componentes de la inferencia local y sus datos están documentados en [vectores de frases](Tools/PlotVectors.md), [vectores multilingües](Tools/Multilingual.md), [vocabularios](Tools/StoryTerms.md) y [ediciones suplementarias](Tools/StorySupplement.md). Las licencias están en `Resources/NekoIndex.LICENSE` y `Resources/NekoMulti.LICENSE`. El suplemento amplía el reconocimiento y los datos de una obra con nombre. No altera las clasificaciones globales del SQLite original ni da permisos de reproducción adicionales.

Si el modelo declina una petición, la interfaz registra la negativa y conserva la consulta a datos locales. No se reenvía ese texto a otro proveedor. Con IA desactivada se omite la generación y la búsqueda de vectores de historias. El modo de catálogo conserva textos operativos y las opciones que sí funcionan en ese estado.

## Criterios por tipo de pregunta

| Objetivo | Evidencia y control | Qué ocurre si faltan datos |
| --- | --- | --- |
| Identificar | `identify.js` pesa las palabras de la trama y los temas, descarta contradicciones y contrasta las propuestas con el índice de referencia. | Pedir otra pista o mostrar ediciones distintas cuando esté justificado. |
| Medir | `facts.js` separa la unidad, el intervalo, el año, el alcance y las referencias. El índice en SQLite proporciona los valores. | Indicar el límite y evitar cifras de relleno. |
| Recomendar | `taste.js` aplica exclusiones y filtros obligatorios antes de ordenar. Las coincidencias de catálogo y del índice compiten con obras conocidas. | Comunicar restricciones incompatibles o ausencia de resultados. |
| Contrastar notas | `scoreboard.js` conserva el objetivo. `reception.js` cruza las ediciones y fuentes. `Consensus.swift` opera en centésimas y evita duplicar señales. | Señalar la fuente que falta. Una nota disponible para la serie completa no se atribuye automáticamente a una temporada. |
| Localizar un ajuste | `guide.js` resuelve el destino entre Perfiles, Preferencias y Mi perfil. La aplicación consulta el estado al mostrar la ruta. | Solo se ofrecen destinos conocidos. Los cambios se hacen desde el panel. |
| Analizar | Las sinopsis, los géneros, los alias y el título ayudan a contextualizar la interpretación. El glosario incluye formatos y conceptos básicos. | Aclarar una referencia ambigua. Los análisis libres admiten errores y diferencias de interpretación. |

## Seguimientos y preferencias

Cuando se pregunta por una posición después de ampliar una tarjeta, la referencia se resuelve contra la selección anterior. Para explicar la trama, el motor busca una sinopsis en la ficha, en las copias ya cargadas y en los datos recientes del catálogo. Si faltan, la búsqueda adicional usa solo el título de la ficha seleccionada y espera como máximo 1,8 segundos. Antes de mostrar una frase comprueba identidad de edición, formato, año y posibles datos privados. Una referencia ambigua o sin sinopsis no debe terminar en una recomendación por afinidad. Si se cambia de perfil, la solicitud pierde vigencia.

Las explicaciones distinguen los géneros escogidos en el perfil de los que sugiere la actividad. Una pregunta por el nombre de un personaje admite nombres que no aparezcan en el mensaje. La instrucción de ceñirse a las situaciones de la premisa se reserva al análisis temático.

## Decisiones y alternativas evaluadas

- **Interpretación y cálculo.** Para una consulta cuantitativa, el modelo interpreta la petición y el índice determina la cifra. El verificador vuelve a calcular los resultados con una lectura independiente de SQLite, incluido el conjunto de candidatos antes de ordenarlo. Una comparación basada solo en el texto no detecta una cifra correcta asociada a otra edición.
- **Búsqueda y personalización.** Una búsqueda literal conserva la intención de encontrar una edición. Las recomendaciones sí admiten afinidad y variedad. El índice de pistas permite encontrar una obra aunque el modelo proponga una secuela. Un rechazo se conserva como tal y no inicia una consulta a otro proveedor.
- **Disponibilidad.** Las fichas del índice y las del catálogo tienen acciones distintas. Se puede identificar una obra sin que haya una edición reproducible comprobada. La comprobación de vídeo se hace en el reproductor.
- **Caché.** Se comparte una consulta en curso con la misma clave. La caché temporal de clasificaciones respeta los límites existentes y la directiva de no almacenar. Ante un fallo de red, solo se reutiliza una lista guardada del mismo formato y se marca como anterior. El emparejamiento de títulos exige una coincidencia antes de vincular notas. El resto del perfil permanece en el Mac.
- **Pruebas.** Las preguntas se envían por el formulario real. Solo los casos enlazados mantienen el hilo. Los oráculos se guardan fuera de los recursos de producción y se aplican después de obtener la respuesta. La prueba a dos tamaños detecta problemas provocados por datos reales. La matriz adicional fuerza textos largos, anchuras extremas, distintos conteos y controles interactivos.

## Límites de la verificación

El índice es una instantánea. Las calificaciones en línea, los títulos ofrecidos y los resultados del modelo pueden cambiar. El perfil de la batería nueva tiene deportes y romance, una exclusión de terror, tres títulos guardados y dos en curso. Las regresiones también prueban otros perfiles y la IA apagada. El historial de prueba, los registros detallados y las capturas nunca se usan como entrada de entrenamiento.

Las pruebas automáticas verifican estructura, datos y un conjunto de criterios semánticos. La calidad de opiniones, matices y ausencia de spoilers requiere lectura humana. Estos recorridos se ejecutan sin credenciales de nube y no certifican la disponibilidad de otros proveedores ni la reproducción de vídeo.
