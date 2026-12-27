# Reproducción y rendimiento en Neko 10.5

En el reproductor, pulsa **I** para ver resolución, arranque, búfer y cortes. La barra puede mostrar varios tramos cargados. Un espacio vacío significa que el reproductor necesita volver a pedir datos. El valor del búfer representa cuánto puedes seguir viendo a la velocidad actual.

## Al adelantar

Las pulsaciones rápidas hacia una zona sin datos se agrupan. Los controles muestran la posición solicitada de inmediato. Si se interrumpe la reproducción, Neko detiene la precarga y da prioridad al episodio frente a las descargas automáticas. El ajuste **Fluidez** favorece la continuidad. **Calidad** concede más tiempo a las rutas de mayor resolución.

Al detectar un bloqueo, Neko consulta el historial de arranques, cortes, fallos y saltos de las alternativas del mismo idioma. Si nunca ha probado esas rutas, solo adelanta el cambio cuando la posición solicitada sigue sin recibir datos. Los plazos son umbrales de evaluación. Abrir la copia de respaldo lleva tiempo adicional.

| Prioridad | Salto explícito sin datos | Arranque sin imagen |
| --- | ---: | ---: |
| Fluidez | 6,5 s | 14 s |
| Auto | 8 s | 16 s |
| Calidad | 11 s | 20 s |

La última ruta conserva su plazo normal. Los cambios tempranos sin mediciones se omiten durante una pausa, una transmisión a otra pantalla o una sesión de Ver juntos. El historial de rendimiento guarda mediciones agregadas. No incluye posiciones de reproducción ni enlaces de los archivos.

## Archivos incompatibles

Se contrasta la duración conocida del catálogo con los metadatos del vídeo y se descartan muestras identificables. Los cortos, las obras divididas y los episodios fraccionarios tienen reglas propias. Al guardar se coteja la duración del archivo recibido con la del vídeo abierto. Esto no certifica la identidad de dos vídeos de igual duración.

## Cómo medir

El [banco reproducible](Tests/SeekBenchmark/README.md) genera vídeos sintéticos y usa un servidor HTTP local con latencia y ancho de banda configurables. En una descarga del proyecto sin el historial de versiones previas, ejecuta `bash Tests/SeekBenchmark/run.sh` sin indicar una referencia antigua.

# Archivo de Neko 6.1 · Reproducción y rendimiento

Este documento describe las mediciones de la versión 6.1. Las mediciones siguientes son históricas y no predicen el rendimiento actual.

## Comprobación en Neko 6.1

**Kanojo no Tomodachi · 12 de 12 episodios a 1080p.** La prueba se hizo en este Mac, en modo Auto, con sonido silenciado y sin historial inicial de servidores. Se abrió la serie desde Buscar y se pulsó Reproducir en su ficha. Los otros once episodios se eligieron por número. Todos avanzaron con los controles de Neko, sin abrir el selector de servidor.

La mediana desde la pulsación hasta superar 1,5 segundos de contenido fue de **5,55 s**. El intervalo observado fue de 4,54 a 6,07 s. Ese tiempo incluye la apertura, el arranque y el primer tramo de reproducción. Se leyó la posición cada 215 ms. Estos resultados verifican el inicio y la resolución en ese momento. La continuidad durante los episodios completos queda sin medir.

| Episodio | Servidor | Altura recibida | Tiempo hasta superar 1,5 s |
| --- | --- | ---: | ---: |
| 1 | Desu | 1080p | 5,47 s |
| 2 | Desu | 1080p | 5,86 s |
| 3 | Desu | 1080p | 4,76 s |
| 4 | Desu | 1080p | 5,63 s |
| 5 | Desu | 1080p | 5,63 s |
| 6 | Desu | 1080p | 4,78 s |
| 7 | Desu | 1080p | 5,85 s |
| 8 | Desu | 1080p | 5,65 s |
| 9 | Desu | 1080p | 4,99 s |
| 10 | Desu | 1080p | 4,54 s |
| 11 | Desu | 1080p | 4,54 s |
| 12 | Desu | 1080p | 6,07 s |

En una comparación previa del episodio 12, Tengu entregó 720p y Desu alcanzó 1080p. Tras la serie de pruebas, se simuló un error de vídeo en Desu y Neko recuperó el mismo episodio con Tengu a 720p. El reproductor conservó el control del vídeo. En otra prueba local se interrumpieron vídeos simulados en los segundos 51 y 86 y se verificó la posición tras el cambio.

## Comparativa previa de 5.1 y 6.0

En Neko 5.1, al pulsar una tarjeta de episodio, el cliente leía primero el HTML para averiguar el título y la navegación. Abría después la misma página en WebKit para iniciar la reproducción. Ahora el reproductor lee esos datos del documento que ya está abriendo. También se bloquean las miniaturas redundantes en la página interna de JKAnime y se detecta la carga de los marcos mediante eventos, con una comprobación periódica de respaldo.

Las fichas de serie y las listas de episodios comparten resultados ya procesados. Al mantener el puntero o el foco sobre Reproducir en un destacado de JKAnime, Neko puede preparar la primera página de episodios. El vídeo se solicita cuando el usuario decide verlo.

## Banco de pruebas anterior con Black Clover

Se pulsó la misma tarjeta de Black Clover, temporada 2, episodio 13, desde Últimos episodios. Cada intento arrancó en un proceso independiente, con el sonido desactivado, WKWebView temporal y preferencias de prueba vacías. Se midió hasta observar cinco segundos de contenido o agotar 73 segundos. Se usó Desu en JKAnime.

Las nueve reproducciones llegaron a 1920 × 1080. En la versión 6.0, el reproductor empezó a abrirse en una mediana de 4 ms. La página del episodio estuvo lista en 1,05 s, frente a 1,66 s y 2,55 s en las dos tandas de 5.1.

| Versión | Montaje (ms) | Página (s) | Vídeo (s) | Cortes | Espera por cortes (s) | Total (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5.1 inicial | 579 | 1,655 | 6,791 | 2 | 1,642 | 15,571 |
| 6.0 | 4 | 1,050 | 13,915 | 0 | 0,000 | 19,199 |
| 5.1 repetición | 710 | 2,549 | 7,439 | 2 | 11,865 | 24,733 |

La espera hasta que avanzó el vídeo fue mayor en la tanda de 6.0. La mediana fue de 13,92 s frente a 6,79 s y 7,44 s. La mayor parte de esa diferencia se produjo después de enlazar el vídeo y antes de recibir sus metadatos. La mediana de ese tramo fue de 12,03 s en 6.0 y de 4,23 s y 4,10 s en las tandas de 5.1. La prueba demuestra que la aplicación abre la página antes. No permite garantizar que el vídeo empiece antes.

En cinco segundos de contenido hubo cortes en una de las tres pruebas de 6.0 y en cinco de las seis de 5.1. La duración observada es insuficiente para extrapolar el resultado al episodio completo. La captura del reproductor procede de otra comprobación de interfaz, sin incluirla en estas nueve mediciones.

El montaje mide el tiempo entre pulsar la tarjeta y empezar a configurar el reproductor. La página está disponible cuando aparece el contenedor del vídeo. El primer avance exige que cambie la posición durante reproducción activa. Esta última cifra es la espera que más importa para ver el episodio. Las medianas se calculan por columna.

La muestra es pequeña, procede de una sola red y de un único episodio. Los lotes se ejecutaron en momentos distintos. Las diferencias entre ellos incluyen variaciones del servidor, de la red y de posibles cachés intermedias. Cada proceso parte sin historial de servidores, de modo que estos tiempos tampoco predicen la mejora de la selección tras varios episodios. Los cortes de la tabla cuentan todos los eventos de espera después del primer avance. El panel de uso diario filtra los de menos de 350 ms.

## Cómo se elige el servidor

**Auto** solo clasifica servidores candidatos a usar los controles de Neko. Separa catálogo e idioma. Si no hay muestras, en la pista original de JKAnime se prefiere Desu por los resultados de estas pruebas. Es una preferencia de inicio que cede ante fallos o mediciones mejores. Los demás empates respetan el orden de la fuente. Las opciones que ceden los controles al proveedor quedan en un desplegable de Manual.

Se combinan la altura recibida, el tiempo hasta el primer avance, los cortes y los fallos. Neko da más peso a la resolución de la misma serie durante la sesión. La asociación entre serie y altura se descarta al cerrar la aplicación. Los nombres de series y las direcciones de los vídeos no se guardan en las estadísticas de servidores.

**Calidad** pondera más la altura real de imagen. **Fluidez** penaliza con más fuerza cada segundo de arranque y la proporción del tiempo en espera. Ambas descartan de la primera posición un servidor con un fallo reciente si existe una alternativa mejor. Las muestras pierden la mitad de su peso cada dos días y caducan a los siete. Se conservan hasta seis por ruta, con un máximo de 80 rutas. El código de la puntuación está en `Resources/routing.js`.

El panel separa el inicio de los cortes posteriores, siguiendo la distinción entre [métricas de reproducción de Apple](https://developer.apple.com/videos/play/wwdc2024/10113/) y los eventos web [playing](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playing_event) y [waiting](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/waiting_event). Neko usa [videoHeight](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/videoHeight) para mostrar la altura recibida. La resolución por sí sola no mide la compresión, el detalle de la imagen ni la calidad del audio.

Neko calcula el búfer con el [intervalo continuo que contiene la posición del vídeo](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges). Esto evita contar como disponibles zonas separadas por un hueco después de un salto. Las pausas y las búsquedas manuales se excluyen del recuento de cortes.

## Recuperación y límites

Un ensayo con una penalización simulada de Desu activó Magi. Se detectó una imagen de 1080p, pero el vídeo no avanzó. La primera estrategia de recuperación pasó después a un reproductor externo. Se revisó esa decisión para conservar los controles integrados y evitar que una opción desconocida interrumpa prematuramente la reproducción.

Tras 14 segundos sin arranque o 12 de interrupción continua, el cambio anticipado exige una alternativa con arranque medio por debajo de 12 segundos, proporción de espera inferior al 8 %, menos de un 30 % de fallos ponderados y ningún fallo en la última muestra de los diez minutos previos. Tras 24 segundos sin arranque, un error directo o una espera de 42 segundos, Neko puede probar otra opción integrada sin historial. Durante la recuperación conserva la posición y descarta las rutas ya intentadas. Manual suspende los cambios automáticos. Al volver a Auto se inicia un ciclo nuevo.

## Decisión sobre caché y sondeos

El tiempo de respuesta de la web puede ser corto aunque el vídeo tarde en entregar datos. Por eso se usan muestras de reproducción del propio equipo. Lanzar un episodio en cada servidor para medirlos competiría con lo que se está viendo y enviaría solicitudes adicionales a terceros.

La caché local de metadatos procesados tiene 48 entradas y una vida útil de 150 segundos. Las solicitudes de lectura idénticas comparten trabajo. Las que fallan pueden reintentarse enseguida. El catálogo internacional conserva hasta ocho consultas en memoria durante cinco minutos y limita las consultas por minuto.

No se instaló un servidor intermediario de vídeo. En una primera reproducción seguiría siendo necesario obtener los datos del origen. Un proxy tendría que gestionar solicitudes por rangos, enlaces temporales, caducidad, sesiones y [directivas de caché HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching). En un único Mac no hay evidencia de reutilización suficiente para asumir ese coste. El reproductor conserva su gestión normal del búfer y no se archivan episodios.

## Catálogos y compatibilidad

**Buscar por otros nombres** consulta los títulos equivalentes en [AniList](https://github.com/AniList/docs) y busca en JKAnime. Compara el nombre, los alias, el año, la temporada, la parte y el formato cuando hay información disponible. Una coincidencia internacional solo se incorpora si tiene una ficha de JKAnime y una lista de episodios. La disponibilidad del vídeo se comprueba al reproducir.

Los enlaces de los sitios oficiales se consultan de forma explícita desde el icono de pantallas en la ficha. Una dirección que lleva a otra plataforma no recibe una puntuación de vídeo ni sustituye el botón Reproducir.
